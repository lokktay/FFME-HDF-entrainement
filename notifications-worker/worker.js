/**
 * Worker Cloudflare — envoi des notifications push de Top Training.
 *
 * Toutes les routes : POST, en-tête Authorization: Bearer <jeton Firebase de l'utilisateur connecté>
 *
 *   /notify-assignments    { assignmentIds: [...] }  (coach)   séances attribuées -> athlètes
 *   /notify-message        { messageId }             (tous)    message reçu       -> destinataire
 *   /notify-session-done   { assignmentId }          (athlète) séance validée     -> coachs qui suivent
 *                                                     l'athlète (cloche) : « plus de séance à faire »
 *                                                     et « ressenti d'effort élevé » (3 des 6 dernières à 8+)
 *   /notify-video-added    { assignmentId, videoId } (athlète) vidéo envoyée      -> coach qui a attribué la séance
 *   /notify-video-comment  { assignmentId, videoId } (coach)   vidéo commentée    -> athlète
 *
 * Vidéos (stockées dans Cloudflare R2) : le Worker vérifie les droits puis donne des liens signés,
 * valables quelques heures. Le fichier va directement du téléphone à R2, sans passer par le Worker.
 *   /video-upload-url      { assignmentId, size }       (athlète ou parent lié) -> { videoId, uploadUrl }
 *   /video-url             { assignmentId, videoIds }   (qui peut lire la séance) -> { urls: { id: lien } }
 *   /video-delete          { assignmentId, videoIds }   (qui peut supprimer la séance) -> { deleted }
 *
 * Sécurité :
 *   - Le jeton Firebase de l'utilisateur est réutilisé pour lire Firestore : les règles de sécurité
 *     s'appliquent exactement comme dans l'app (un jeton invalide = lecture refusée).
 *   - Chaque envoi s'appuie sur une action réelle et récente de CET utilisateur (attribution créée,
 *     message envoyé, séance validée) : impossible d'envoyer une notification arbitraire.
 *   - La clé privée VAPID (qui signe les envois) n'existe que dans les secrets du Worker.
 *
 * Variables à définir dans Cloudflare (Settings → Variables and Secrets) :
 *   FIREBASE_PROJECT_ID  (texte)   ex. ffme-plateforme-entrainement
 *   ALLOWED_ORIGINS      (texte)   adresses autorisées à appeler le Worker, séparées par des virgules
 *   VAPID_PUBLIC_KEY     (texte)   clé publique (format base64url)
 *   VAPID_PRIVATE_JWK    (secret)  clé privée (format JSON / JWK)
 *   VAPID_SUBJECT        (texte)   contact de l'expéditeur, ex. mailto:contact@monclub.fr
 *   R2_S3_URL            (texte)   adresse « S3 API » du bucket, ex. https://<compte>.eu.r2.cloudflarestorage.com/<bucket>
 *   R2_ACCESS_KEY_ID     (secret)  identifiant de la clé d'accès R2 (« Access Key ID »)
 *   R2_SECRET_ACCESS_KEY (secret)  clé secrète R2 (« Secret Access Key »)
 */

const MAX_ASSIGNMENTS_PER_CALL = 50;
const MAX_ASSIGNMENT_AGE_MS = 30 * 60 * 1000;
const MAX_EVENT_AGE_MS = 10 * 60 * 1000;
const MESSAGE_PREVIEW_LENGTH = 80;
const HIGH_RPE_THRESHOLD = 8;
const HIGH_RPE_WINDOW = 6;
const HIGH_RPE_MIN_COUNT = 3;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const encoder = new TextEncoder();
const VIDEO_MAX_PER_SESSION = 3;
const VIDEO_MAX_BYTES = 500 * 1024 * 1024;
const VIDEO_UPLOAD_URL_SECONDS = 2 * 60 * 60;
const VIDEO_READ_URL_SECONDS = 6 * 60 * 60;

const ROUTES = {
    '/notify-assignments': handleNotifyAssignments,
    '/notify-message': handleNotifyMessage,
    '/notify-session-done': handleNotifySessionDone,
    '/notify-video-added': handleNotifyVideoAdded,
    '/notify-video-comment': handleNotifyVideoComment,
    '/video-upload-url': handleVideoUploadUrl,
    '/video-url': handleVideoUrl,
    '/video-delete': handleVideoDelete
};

export default {
    async fetch(request, env) {
        const cors = buildCorsHeaders(request, env);

        if(request.method === 'OPTIONS') {
            return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
        }
        if(!cors) return json({ error: 'Origine non autorisée.' }, 403);

        const handler = ROUTES[new URL(request.url).pathname];
        if(request.method !== 'POST' || !handler) {
            return json({ error: 'Route inconnue.' }, 404, cors);
        }

        try {
            const token = getBearerToken(request);
            const uid = getTokenUid(token, env);
            const body = await readJsonBody(request);
            const stats = createStats();
            // Les routes vidéo renvoient leur réponse ; les notifications renvoient le bilan des envois
            const result = await handler({ env, token, uid, body, stats });
            return json(result || finishStats(stats, env, new URL(request.url).pathname), 200, cors);
        } catch(error) {
            const status = error.status || 500;
            if(status === 500) console.error(error);
            return json({ error: error.publicMessage || 'Erreur interne.' }, status, cors);
        }
    }
};

// ---------------------------------------------------------------------------
// Séances attribuées (coach -> athlètes)
// ---------------------------------------------------------------------------

async function handleNotifyAssignments({ env, token, uid, body, stats }) {
    const assignmentIds = [...new Set(Array.isArray(body.assignmentIds) ? body.assignmentIds : [])]
        .filter(isValidId)
        .slice(0, MAX_ASSIGNMENTS_PER_CALL);
    if(assignmentIds.length === 0) throw httpError(400, 'Aucune attribution valide.');

    // Vérifie chaque attribution avec les droits du coach, et regroupe par athlète
    const now = Date.now();
    const perAthlete = new Map(); // athleteId -> { count, sessionName }
    for(const assignmentId of assignmentIds) {
        const assignment = await getFirestoreDoc(env, token, `assignments/${assignmentId}`);
        const isValid = assignment &&
            assignment.assignerId === uid &&
            assignment.isDone === false &&
            isValidId(assignment.athleteId) &&
            typeof assignment.assignedAt === 'number' &&
            Math.abs(now - assignment.assignedAt) <= MAX_ASSIGNMENT_AGE_MS;
        if(!isValid) {
            stats.skipped++;
            console.warn(`Attribution ${assignmentId} ignorée : ` + (!assignment
                ? 'introuvable ou non lisible avec les droits du coach'
                : 'auteur différent, déjà réalisée ou trop ancienne'));
            continue;
        }
        const entry = perAthlete.get(assignment.athleteId) || { count: 0, sessionName: '' };
        entry.count++;
        entry.sessionName = (assignment.sessionSnapshot && assignment.sessionSnapshot.name) || entry.sessionName;
        perAthlete.set(assignment.athleteId, entry);
    }

    for(const [athleteId, entry] of perAthlete) {
        await sendToUser(env, token, athleteId, {
            type: 'sessions_assigned',
            count: entry.count,
            sessionName: String(entry.sessionName || '').slice(0, 120),
            url: './index.html'
        }, stats);
    }
}

// ---------------------------------------------------------------------------
// Message reçu (expéditeur -> destinataire)
// ---------------------------------------------------------------------------

async function handleNotifyMessage({ env, token, uid, body, stats }) {
    if(!isValidId(body.messageId)) throw httpError(400, 'Message invalide.');
    const message = await getFirestoreDoc(env, token, `messages/${body.messageId}`);
    const isValid = message &&
        message.senderId === uid &&
        isValidId(message.receiverId) &&
        message.receiverId !== uid &&
        typeof message.date === 'number' &&
        Math.abs(Date.now() - message.date) <= MAX_EVENT_AGE_MS;
    if(!isValid) {
        stats.skipped++;
        console.warn(`Message ${body.messageId} ignoré : introuvable, autre expéditeur ou trop ancien`);
        return;
    }

    const sender = await getFirestoreDoc(env, token, `users/${uid}`);
    const text = String(message.text || '').replace(/\s+/g, ' ').trim();
    await sendToUser(env, token, message.receiverId, {
        type: 'message',
        senderId: uid,
        senderName: String((sender && sender.username) || 'Nouveau message').slice(0, 60),
        preview: text.length > MESSAGE_PREVIEW_LENGTH ? `${text.slice(0, MESSAGE_PREVIEW_LENGTH).trim()}…` : text,
        url: `./index.html#chat=${uid}`
    }, stats);
}

// ---------------------------------------------------------------------------
// Séance validée (athlète -> coachs qui ont activé la cloche sur son profil)
// ---------------------------------------------------------------------------

async function handleNotifySessionDone({ env, token, uid, body, stats }) {
    if(!isValidId(body.assignmentId)) throw httpError(400, 'Séance invalide.');
    const assignment = await getFirestoreDoc(env, token, `assignments/${body.assignmentId}`);
    const isValid = assignment &&
        assignment.athleteId === uid &&
        assignment.isDone === true &&
        typeof assignment.doneAt === 'number' &&
        Math.abs(Date.now() - assignment.doneAt) <= MAX_EVENT_AGE_MS &&
        typeof assignment.clubId === 'string';
    if(!isValid) {
        stats.skipped++;
        console.warn(`Validation ${body.assignmentId} ignorée : introuvable, autre athlète, non réalisée ou trop ancienne`);
        return;
    }

    // Coachs qui suivent cet athlète (cloche allumée sur son profil)
    const followers = await getFirestoreDoc(env, token, `pushFollowers/${uid}`);
    const coachIds = [...new Set(Array.isArray(followers && followers.coachIds) ? followers.coachIds : [])]
        .filter(id => isValidId(id) && id !== uid);
    if(coachIds.length === 0) {
        console.log('Aucun coach ne suit cet athlète : rien à envoyer.');
        return;
    }

    // Toutes les séances de l'athlète dans ce club (lecture autorisée : ce sont les siennes)
    const assignments = await runFirestoreQuery(env, token, 'assignments', [
        ['clubId', assignment.clubId],
        ['athleteId', uid]
    ]);
    const pendingCount = assignments.filter(item => item.isDone === false).length;

    const done = assignments
        .filter(item => item.isDone === true && typeof item.doneAt === 'number')
        .sort((a, b) => b.doneAt - a.doneAt);
    const isHigh = item => typeof item.avgRpe === 'number' && item.avgRpe >= HIGH_RPE_THRESHOLD;
    const currentWindow = done.slice(0, HIGH_RPE_WINDOW);
    const previousWindow = done.filter(item => item.id !== body.assignmentId).slice(0, HIGH_RPE_WINDOW);
    const highCount = currentWindow.filter(isHigh).length;
    // Une seule alerte quand le seuil est FRANCHI (pas à chaque séance suivante)
    const crossedHighRpe = isHigh(assignment) &&
        highCount >= HIGH_RPE_MIN_COUNT &&
        previousWindow.filter(isHigh).length < HIGH_RPE_MIN_COUNT;

    const athlete = await getFirestoreDoc(env, token, `users/${uid}`);
    const athleteName = String((athlete && athlete.username) || 'Un athlète').slice(0, 60);

    const payloads = [];
    if(pendingCount === 0) {
        payloads.push({ type: 'athlete_no_sessions', athleteId: uid, athleteName, url: './index.html' });
    }
    if(crossedHighRpe) {
        payloads.push({ type: 'athlete_high_rpe', athleteId: uid, athleteName, count: highCount, window: HIGH_RPE_WINDOW, url: './index.html' });
    }
    if(payloads.length === 0) return;

    for(const coachId of coachIds) {
        for(const payload of payloads) await sendToUser(env, token, coachId, payload, stats);
    }
}

// ---------------------------------------------------------------------------
// Vidéos : envoyée par l'athlète (-> coach qui a attribué la séance), commentée par un coach (-> athlète)
// ---------------------------------------------------------------------------

async function handleNotifyVideoAdded({ env, token, uid, body, stats }) {
    if(!isValidId(body.assignmentId) || !isValidId(body.videoId)) throw httpError(400, 'Vidéo invalide.');
    // Lecture avec les droits de l'appelant : seuls l'athlète, ses parents et les coachs du club y arrivent
    const assignment = await getFirestoreDoc(env, token, `assignments/${body.assignmentId}`);
    const video = assignment && Array.isArray(assignment.videos)
        ? assignment.videos.find(item => item && item.id === body.videoId)
        : null;
    const isValid = video &&
        typeof video.uploadedAt === 'number' &&
        Math.abs(Date.now() - video.uploadedAt) <= MAX_EVENT_AGE_MS &&
        isValidId(assignment.assignerId) &&
        assignment.assignerId !== uid;
    if(!isValid) {
        stats.skipped++;
        console.warn(`Vidéo ${body.videoId} ignorée : introuvable, trop ancienne ou envoyée par le coach lui-même`);
        return;
    }
    const athlete = isValidId(assignment.athleteId) ? await getFirestoreDoc(env, token, `users/${assignment.athleteId}`) : null;
    await sendToUser(env, token, assignment.assignerId, {
        type: 'athlete_video',
        athleteId: assignment.athleteId,
        athleteName: String((athlete && athlete.username) || 'Un athlète').slice(0, 60),
        sessionName: String((assignment.sessionSnapshot && assignment.sessionSnapshot.name) || '').slice(0, 120),
        url: './index.html'
    }, stats);
}

async function handleNotifyVideoComment({ env, token, uid, body, stats }) {
    if(!isValidId(body.assignmentId) || !isValidId(body.videoId)) throw httpError(400, 'Commentaire invalide.');
    const assignment = await getFirestoreDoc(env, token, `assignments/${body.assignmentId}`);
    const comment = assignment && assignment.videoComments && assignment.videoComments[body.videoId];
    const isValid = comment &&
        comment.authorId === uid &&
        typeof comment.at === 'number' &&
        Math.abs(Date.now() - comment.at) <= MAX_EVENT_AGE_MS &&
        isValidId(assignment.athleteId) &&
        assignment.athleteId !== uid;
    if(!isValid) {
        stats.skipped++;
        console.warn(`Commentaire ${body.videoId} ignoré : introuvable, autre auteur ou trop ancien`);
        return;
    }
    await sendToUser(env, token, assignment.athleteId, {
        type: 'video_comment',
        coachName: String(comment.authorName || 'Ton coach').slice(0, 60),
        sessionName: String((assignment.sessionSnapshot && assignment.sessionSnapshot.name) || '').slice(0, 120),
        url: './index.html'
    }, stats);
}

// ---------------------------------------------------------------------------
// Fichiers vidéo dans Cloudflare R2 : <bucket>/assignmentVideos/<club>/<athlète>/<attribution>/<vidéo>
// Le chemin est toujours recalculé ici à partir de la séance, jamais repris de la liste écrite par l'athlète.
// ---------------------------------------------------------------------------

// Lit la séance avec les droits de l'appelant : les règles Firestore décident qui y a accès
// (l'athlète, ses parents liés, les coachs du club). Séance illisible = refus.
async function getVideoAssignment(env, token, assignmentId) {
    getR2Bucket(env); // stockage mal configuré : on s'arrête tout de suite avec un message clair
    if(!isValidId(assignmentId)) throw httpError(400, 'Séance invalide.');
    const assignment = await getFirestoreDoc(env, token, `assignments/${assignmentId}`);
    if(!assignment || !isValidId(assignment.clubId) || !isValidId(assignment.athleteId)) {
        throw httpError(403, 'Accès refusé à cette séance.');
    }
    assignment.id = assignmentId;
    return assignment;
}

function getVideoKey(assignment, videoId) {
    return `assignmentVideos/${assignment.clubId}/${assignment.athleteId}/${assignment.id}/${videoId}`;
}

function getRequestedVideoIds(body) {
    const ids = Array.isArray(body.videoIds) ? body.videoIds : [];
    if(ids.length === 0 || ids.length > VIDEO_MAX_PER_SESSION || !ids.every(isValidId)) throw httpError(400, 'Vidéos invalides.');
    return [...new Set(ids)];
}

// Envoi : réservé à l'athlète et à ses parents liés, 3 vidéos maximum par séance.
// La taille annoncée n'est pas imposée par le lien ; R2 efface de toute façon chaque fichier au bout de 30 jours.
async function handleVideoUploadUrl({ env, token, uid, body }) {
    const assignment = await getVideoAssignment(env, token, body.assignmentId);
    const isAthleteSide = assignment.athleteId === uid ||
        Boolean(await getFirestoreDoc(env, token, `users/${assignment.athleteId}/linkedParents/${uid}`));
    if(!isAthleteSide) throw httpError(403, "Seuls l'athlète et ses parents peuvent envoyer une vidéo.");
    const size = Number(body.size);
    if(!Number.isFinite(size) || size <= 0 || size > VIDEO_MAX_BYTES) throw httpError(400, 'Vidéo trop lourde.');
    const videoCount = Array.isArray(assignment.videos) ? assignment.videos.length : 0;
    if(videoCount >= VIDEO_MAX_PER_SESSION) throw httpError(400, `${VIDEO_MAX_PER_SESSION} vidéos maximum par séance.`);
    const videoId = createRandomId(20);
    const uploadUrl = await presignR2Url(env, 'PUT', getVideoKey(assignment, videoId), VIDEO_UPLOAD_URL_SECONDS);
    return { videoId, uploadUrl };
}

// Lecture : tous ceux qui peuvent lire la séance, pour les vidéos encore dans sa liste
async function handleVideoUrl({ env, token, body }) {
    const assignment = await getVideoAssignment(env, token, body.assignmentId);
    const listed = new Set((Array.isArray(assignment.videos) ? assignment.videos : []).map(video => video && video.id));
    const urls = {};
    for(const videoId of getRequestedVideoIds(body)) {
        if(listed.has(videoId)) {
            urls[videoId] = await presignR2Url(env, 'GET', getVideoKey(assignment, videoId), VIDEO_READ_URL_SECONDS);
        }
    }
    return { urls };
}

// Suppression : les règles Firestore donnent la lecture d'une séance aux mêmes personnes que sa suppression
async function handleVideoDelete({ env, token, body }) {
    const assignment = await getVideoAssignment(env, token, body.assignmentId);
    let deleted = 0;
    for(const videoId of getRequestedVideoIds(body)) {
        const url = await presignR2Url(env, 'DELETE', getVideoKey(assignment, videoId), 60);
        const response = await fetch(url, { method: 'DELETE' });
        if(response.ok || response.status === 404) deleted++;
        else console.warn(`Vidéo ${videoId} non supprimée : R2 ${response.status} ${await response.text()}`);
    }
    return { deleted };
}

// ---------------------------------------------------------------------------
// Envoi commun
// ---------------------------------------------------------------------------

function createStats() {
    return { sent: 0, failed: 0, skipped: 0, recipients: 0, recipientsWithoutDevice: 0, errors: [] };
}

function finishStats(stats, env, route) {
    const result = { ...stats, keyPairOk: checkVapidKeyPair(env), errors: stats.errors.slice(0, 5) };
    // Résumé lisible dans l'onglet « Logs » du Worker
    console.log(
        `Bilan ${route} : ${stats.sent} notification(s) envoyée(s), ${stats.failed} échec(s), ` +
        `${stats.skipped} demande(s) refusée(s), ${stats.recipients} destinataire(s), ` +
        `${stats.recipientsWithoutDevice} sans appareil abonné`
    );
    return result;
}

async function sendToUser(env, token, userId, data, stats) {
    stats.recipients++;
    const record = await getFirestoreDoc(env, token, `pushSubscriptions/${userId}`);
    const devices = record && record.devices && typeof record.devices === 'object' ? Object.values(record.devices) : [];
    if(devices.length === 0) {
        stats.recipientsWithoutDevice++;
        return;
    }
    const payload = encoder.encode(JSON.stringify(data));
    for(const device of devices) {
        if(!device || !device.endpoint || !device.p256dh || !device.auth) continue;
        try {
            const outcome = await sendWebPush(device, payload, env);
            if(outcome.ok) stats.sent++;
            else {
                stats.failed++;
                stats.errors.push({ service: outcome.service, status: outcome.status, detail: outcome.detail });
            }
        } catch(error) {
            console.error('Échec d’envoi push :', error);
            stats.failed++;
            stats.errors.push({ service: 'worker', status: 0, detail: String(error && error.message || error).slice(0, 300) });
        }
    }
}

function isValidId(value) {
    return typeof value === 'string' && ID_PATTERN.test(value);
}

async function readJsonBody(request) {
    try {
        const body = await request.json();
        return body && typeof body === 'object' ? body : {};
    } catch {
        throw httpError(400, 'Corps de requête invalide.');
    }
}

// ---------------------------------------------------------------------------
// Authentification & Firestore
// ---------------------------------------------------------------------------

function getBearerToken(request) {
    const header = request.headers.get('Authorization') || '';
    const match = header.match(/^Bearer\s+([A-Za-z0-9._-]+)$/);
    if(!match) throw httpError(401, 'Authentification requise.');
    return match[1];
}

/**
 * Lit l'identifiant de l'utilisateur dans le jeton. La signature n'est pas vérifiée ici :
 * c'est Firestore qui la vérifie à chaque lecture (un jeton falsifié est refusé), et les
 * lectures sont la condition de tout envoi. On contrôle tout de même le projet et l'expiration.
 */
function getTokenUid(token, env) {
    let claims;
    try {
        claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(token.split('.')[1] || '')));
    } catch {
        throw httpError(401, 'Jeton invalide.');
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    if(claims.aud !== env.FIREBASE_PROJECT_ID ||
       claims.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` ||
       typeof claims.exp !== 'number' || claims.exp < nowSeconds ||
       typeof claims.sub !== 'string' || !claims.sub) {
        throw httpError(401, 'Jeton invalide ou expiré.');
    }
    return claims.sub;
}

async function getFirestoreDoc(env, token, path) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}` +
        `/databases/(default)/documents/${path}`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if(response.status === 404 || response.status === 403) return null;
    if(response.status === 401) throw httpError(401, 'Jeton refusé par Firebase.');
    if(!response.ok) throw new Error(`Firestore ${response.status} : ${await response.text()}`);
    const doc = await response.json();
    return decodeFirestoreFields(doc.fields || {});
}

// Requête simple « champ == valeur » (filtres combinés par ET). Renvoie les documents décodés, avec leur id.
async function runFirestoreQuery(env, token, collectionId, equalities) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}` +
        '/databases/(default)/documents:runQuery';
    const filters = equalities.map(([field, value]) => ({
        fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: String(value) } }
    }));
    const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            structuredQuery: {
                from: [{ collectionId }],
                where: filters.length === 1 ? filters[0] : { compositeFilter: { op: 'AND', filters } }
            }
        })
    });
    if(response.status === 401) throw httpError(401, 'Jeton refusé par Firebase.');
    if(!response.ok) throw new Error(`Firestore (requête) ${response.status} : ${await response.text()}`);
    const rows = await response.json();
    return (Array.isArray(rows) ? rows : [])
        .filter(row => row && row.document)
        .map(row => ({ id: row.document.name.split('/').pop(), ...decodeFirestoreFields(row.document.fields || {}) }));
}

function decodeFirestoreFields(fields) {
    const result = {};
    for(const [key, value] of Object.entries(fields)) result[key] = decodeFirestoreValue(value);
    return result;
}

function decodeFirestoreValue(value) {
    if(!value || typeof value !== 'object') return null;
    if('stringValue' in value) return value.stringValue;
    if('integerValue' in value) return Number(value.integerValue);
    if('doubleValue' in value) return Number(value.doubleValue);
    if('booleanValue' in value) return value.booleanValue;
    if('timestampValue' in value) return Date.parse(value.timestampValue);
    if('mapValue' in value) return decodeFirestoreFields(value.mapValue.fields || {});
    if('arrayValue' in value) return (value.arrayValue.values || []).map(decodeFirestoreValue);
    return null;
}

// ---------------------------------------------------------------------------
// Web Push (RFC 8291 : chiffrement aes128gcm, RFC 8292 : authentification VAPID)
// ---------------------------------------------------------------------------

// Vérifie que la clé publique (VAPID_PUBLIC_KEY) correspond bien à la clé privée (VAPID_PRIVATE_JWK).
// Si elles viennent de deux générations différentes, Apple et Google refusent tous les envois.
// Lit la clé privée, même si elle a été collée sans ses accolades { } ou avec le libellé
// « VAPID_PRIVATE_JWK = » copié depuis la console.
function parseVapidPrivateJwk(env) {
    let raw = String(env.VAPID_PRIVATE_JWK || '').trim().replace(/^VAPID_PRIVATE_JWK\s*=\s*/, '');
    if(!raw.startsWith('{')) raw = `{${raw}`;
    if(!raw.endsWith('}')) raw = `${raw}}`;
    return JSON.parse(raw);
}

function checkVapidKeyPair(env) {
    try {
        const jwk = parseVapidPrivateJwk(env);
        const derivedPublic = concatBytes(new Uint8Array([4]), base64UrlToBytes(jwk.x), base64UrlToBytes(jwk.y));
        return bytesToBase64Url(derivedPublic) === String(env.VAPID_PUBLIC_KEY || '').trim();
    } catch {
        return false;
    }
}

async function sendWebPush(device, payloadBytes, env) {
    const body = await encryptPayload(device, payloadBytes);
    const response = await fetch(device.endpoint, {
        method: 'POST',
        headers: {
            Authorization: await buildVapidAuthorization(device.endpoint, env),
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '86400',
            Urgency: 'normal'
        },
        body
    });
    // 404 / 410 : l'appareil s'est désabonné. L'app nettoie ses abonnements à la prochaine ouverture.
    const service = new URL(device.endpoint).host;
    if(response.ok) return { ok: true, service, status: response.status };
    const detail = (await response.text()).slice(0, 300);
    console.warn(`Refus du service de notification ${service} : ${response.status} ${detail}`);
    return { ok: false, service, status: response.status, detail };
}

async function encryptPayload(device, payloadBytes) {
    const uaPublic = base64UrlToBytes(device.p256dh);   // clé publique du navigateur (65 octets)
    const authSecret = base64UrlToBytes(device.auth);   // secret d'authentification (16 octets)

    // Clé éphémère du serveur
    const serverKeys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const serverPublic = new Uint8Array(await crypto.subtle.exportKey('raw', serverKeys.publicKey));
    const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, serverKeys.privateKey, 256));

    // Dérivation des clés (HKDF avec HMAC-SHA-256)
    const prkKey = await hmacSha256(authSecret, ecdhSecret);
    const keyInfo = concatBytes(encoder.encode('WebPush: info\0'), uaPublic, serverPublic);
    const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([1])));
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const prk = await hmacSha256(salt, ikm);
    const contentKey = (await hmacSha256(prk, concatBytes(encoder.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
    const nonce = (await hmacSha256(prk, concatBytes(encoder.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);

    // Chiffrement (un seul enregistrement, délimiteur 0x02)
    const aesKey = await crypto.subtle.importKey('raw', contentKey, { name: 'AES-GCM' }, false, ['encrypt']);
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce },
        aesKey,
        concatBytes(payloadBytes, new Uint8Array([2]))
    ));

    // En-tête : sel (16) | taille d'enregistrement (4, = 4096) | longueur de clé (1) | clé publique serveur (65)
    const recordSize = new Uint8Array([0x00, 0x00, 0x10, 0x00]);
    return concatBytes(salt, recordSize, new Uint8Array([serverPublic.length]), serverPublic, ciphertext);
}

async function buildVapidAuthorization(endpoint, env) {
    const header = bytesToBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const claims = bytesToBase64Url(encoder.encode(JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: normalizeVapidSubject(env.VAPID_SUBJECT)
    })));
    const unsigned = `${header}.${claims}`;
    const privateJwk = parseVapidPrivateJwk(env);
    delete privateJwk.key_ops; // évite un conflit d'usages selon l'outil qui a exporté la clé
    const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned)));
    return `vapid t=${unsigned}.${bytesToBase64Url(signature)}, k=${env.VAPID_PUBLIC_KEY}`;
}

// Apple et Google exigent « mailto:adresse » ou une adresse https : on complète si besoin.
function normalizeVapidSubject(value) {
    const subject = String(value || '').trim();
    if(/^(mailto:|https:\/\/)/i.test(subject)) return subject;
    if(subject.includes('@')) return `mailto:${subject}`;
    return subject;
}

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

async function hmacSha256(keyBytes, data) {
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
}

function concatBytes(...parts) {
    const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let offset = 0;
    for(const part of parts) {
        output.set(part, offset);
        offset += part.length;
    }
    return output;
}

function base64UrlToBytes(value) {
    let base64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
    while(base64.length % 4) base64 += '=';
    const binary = atob(base64);
    return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function bytesToBase64Url(bytes) {
    let binary = '';
    for(const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Adresse du bucket R2, ex. https://<compte>.eu.r2.cloudflarestorage.com/<bucket>
function getR2Bucket(env) {
    let base = null;
    try { base = new URL(env.R2_S3_URL); } catch { base = null; }
    if(!base || base.protocol !== 'https:' || !/^\/[a-z0-9-]{3,63}\/?$/.test(base.pathname) ||
       !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
        console.error('R2 mal configuré : vérifier R2_S3_URL (https://<compte>.r2.cloudflarestorage.com/<bucket>), R2_ACCESS_KEY_ID et R2_SECRET_ACCESS_KEY');
        throw httpError(503, "Le stockage des vidéos n'est pas encore configuré.");
    }
    return { origin: base.origin, host: base.host, path: base.pathname.replace(/\/+$/, '') };
}

// Lien signé « AWS Signature V4 » (format S3, compris par R2), valable `expiresSeconds` secondes.
// Seul l'en-tête « host » est signé : le navigateur peut envoyer ou lire le fichier sans autre réglage.
async function presignR2Url(env, method, key, expiresSeconds) {
    const bucket = getR2Bucket(env);
    const path = `${bucket.path}/${key}`; // clé faite de lettres, chiffres, « _ », « - » et « / » : rien à encoder
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const day = amzDate.slice(0, 8);
    const scope = `${day}/auto/s3/aws4_request`;
    const query = [
        ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
        ['X-Amz-Credential', `${env.R2_ACCESS_KEY_ID}/${scope}`],
        ['X-Amz-Date', amzDate],
        ['X-Amz-Expires', String(expiresSeconds)],
        ['X-Amz-SignedHeaders', 'host']
    ].map(([name, value]) => `${encodeRfc3986(name)}=${encodeRfc3986(value)}`).join('&');
    const canonicalRequest = [method, path, query, `host:${bucket.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = [
        'AWS4-HMAC-SHA256', amzDate, scope,
        bytesToHex(await crypto.subtle.digest('SHA-256', encoder.encode(canonicalRequest)))
    ].join('\n');
    let signingKey = encoder.encode(`AWS4${env.R2_SECRET_ACCESS_KEY}`);
    for(const part of [day, 'auto', 's3', 'aws4_request']) signingKey = await hmacSha256(signingKey, encoder.encode(part));
    const signature = bytesToHex(await hmacSha256(signingKey, encoder.encode(stringToSign)));
    return `${bucket.origin}${path}?${query}&X-Amz-Signature=${signature}`;
}

function encodeRfc3986(value) {
    return encodeURIComponent(value).replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
}

function bytesToHex(bytes) {
    return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// Identifiant aléatoire impossible à deviner (lettres et chiffres)
function createRandomId(length) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    return [...crypto.getRandomValues(new Uint8Array(length))].map(byte => alphabet[byte % alphabet.length]).join('');
}

function buildCorsHeaders(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(item => item.trim()).filter(Boolean);
    if(!origin || !allowed.includes(origin)) return null;
    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin'
    };
}

function httpError(status, publicMessage) {
    const error = new Error(publicMessage);
    error.status = status;
    error.publicMessage = publicMessage;
    return error;
}

function json(data, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders }
    });
}
