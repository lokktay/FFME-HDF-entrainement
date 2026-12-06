// === CONFIGURATION FIREBASE ===
const firebaseConfig = {
    apiKey: "AIzaSyDBRZEZR75WZz4tC0TU0uuc0pDag2r59-Y",
    authDomain: "ffme-plateforme-entrainement.firebaseapp.com",
    projectId: "ffme-plateforme-entrainement",
    storageBucket: "ffme-plateforme-entrainement.firebasestorage.app",
    messagingSenderId: "370389306607",
    appId: "1:370389306607:web:7928e1a19d7db824235f1a"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

// === CONFIGURATION DES NOTIFICATIONS PUSH (Worker Cloudflare) ===
// À remplir après la mise en ligne du Worker (voir notifications-worker/README.md).
// Tant que ces deux valeurs sont vides, les notifications sont simplement désactivées.
const PUSH_CONFIG = {
    workerUrl: 'https://ffme-hdf-entrainement.pierre-kadri59.workers.dev',
    vapidPublicKey: 'BGqDTg1tHGMWQruHyu2-a5ja98SZdLOsbnx4HivLZ_ls4ismuFCKUJtPL1P1IW68RO-cfmqevGwkHQsigFGXBtI' // clé publique VAPID (non secrète)
};

const defaultCategories = ['Échauffement', 'Physique', 'Volume', 'Rési', 'Force', 'Agrès', 'Lecture', 'Mental', 'Débrief'];

// Couleur associée à chaque thème (pastille + liseré latéral des blocs)
const DEFAULT_CATEGORY_COLORS = {
    'Échauffement': '#F59E0B',
    'Physique': '#EF4444',
    'Volume': '#0EA5E9',
    'Rési': '#8B5CF6',
    'Force': '#DB2777',
    'Agrès': '#14B8A6',
    'Lecture': '#10B981',
    'Mental': '#6366F1',
    'Débrief': '#64748B'
};
// Palette proposée à la création d'un thème
const CATEGORY_COLOR_PALETTE = [
    '#EF4444', '#F97316', '#F59E0B', '#84CC16', '#10B981', '#14B8A6',
    '#0EA5E9', '#3B82F6', '#6366F1', '#8B5CF6', '#DB2777', '#64748B'
];
function getCategoryColor(category, club = null) {
    if(!category) return null;
    const sourceClub = club || (typeof getMyClubObj === 'function' && currentUser ? getMyClubObj() : null);
    const saved = sourceClub && sourceClub.categoryColors && sourceClub.categoryColors[category];
    if(saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
    if(DEFAULT_CATEGORY_COLORS[category]) return DEFAULT_CATEGORY_COLORS[category];
    // Thème sans couleur enregistrée : couleur stable déduite de son nom
    let hash = 0;
    for(const char of String(category)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return CATEGORY_COLOR_PALETTE[hash % CATEGORY_COLOR_PALETTE.length];
}
// Attribut style à poser sur un bloc ou une pastille : style="--cat-color:#xxxxxx"
function categoryColorStyle(category) {
    const color = getCategoryColor(category);
    return color ? ` style="--cat-color:${color};"` : '';
}
const themes1 = ["Dynamiques", "Statiques", "Talon", "Contre-Pointe", "Equilibre", "Gestes en dévers", "Opposition", "Compression", "Bacs", "Réglettes", "Pinces", "Bi-doigt"];
const themes2 = ["Force bras", "Force doigts", "Endurance Phys.", "Souplesse", "Position pieds", "Position corps", "Coordination", "Gestion mentale", "Lecture", "En tête", "Endu. mentale"];

// VARIABLES GLOBALES
let allClubs = [];
let clubMembers = [];
let clubBlocks = [];
let clubSessions = [];
let clubAssignments = [];
let clubMessages = [];
let clubNotifications = []; 
let clubRoleRequests = [];

let currentUser = null; 
let originalParentUser = null; 
let chartInstances = {}; 
let adminUsageChart = null;
let adminMetricsGeneration = 0;
let adminManagedClubId = null;
let adminReturnClubId = null;

let currentMonth = new Date().getMonth(); let currentYear = new Date().getFullYear();
let selectedDateForNote = null; let selectedUserIdForCalendar = null;
let editingBlockId = null; let editingSessionId = null; let builderBlocks = [];
let builderRests = [];
let builderIntensity = 0; // intensité prévue de la séance en construction (1 à 10, 0 = non précisée)
function getSessionIntensity(session) {
    const value = Math.round(Number(session && session.intensity));
    return value >= 1 && value <= 10 ? value : 0;
}
function renderSessionIntensityScale() {
    const scale = document.getElementById('session-intensity-scale');
    if(!scale) return;
    scale.innerHTML = Array.from({ length: 10 }, (_, index) => index + 1).map(value =>
        `<button type="button" class="sv-effort-value${value === builderIntensity ? ' is-selected' : ''}" aria-pressed="${value === builderIntensity}" aria-label="Intensité ${value} sur 10" onclick="setBuilderIntensity(${value})">${value}</button>`
    ).join('');
}
// Toucher la valeur déjà choisie la retire
function setBuilderIntensity(value) {
    builderIntensity = builderIntensity === value ? 0 : value;
    renderSessionIntensityScale();
} // repos (secondes) APRÈS chaque bloc de la séance en construction, aligné sur builderBlocks
let currentSessionBlocks = []; // blocs de la séance ouverte par l'athlète (chrono pré-rempli)
let isSavingSession = false;
let viewedAssignmentId = null; // Déclarée UNE SEULE FOIS ici
let currentSessionFilter = 'Toutes'; let coachBlockSearch = ''; let coachSessionSearch = ''; 
let coachBlockFilter = 'Toutes'; let currentSessionLibraryTab = 'personal'; 
let activeChatUserId = null; let editingGroupId = null; let editingCompIndex = null;
let groupEditorSelectedIds = new Set();
let groupEditorAvatar = null;
let assignmentSelectedIds = new Set();
let assignmentPendingAthleteIds = new Map();
let viewedBlockId = null;
let linkedChildIds = [];
let linkedParentIds = [];
let currentUserParentCode = null;
const parentLinkCodeCache = new Map();
let authBootstrapInProgress = false;
const parentLinkCodeAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let groupAlertsUpdating = new Set();
let viewedGroupId = null;
let isRegistering = false; 
let athleteClubMemberSearch = '';
let athleteClubSessionSearch = '';
let globalLibraryEntries = [];

function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));
}

// === ICÔNES (même style trait que les onglets ; remplacent les émojis) ===
const UI_ICON_PATHS = {
    clock: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M10 2.5h4M18.5 6.5l1.5-1.5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4c2.1.7 3.5 2.8 3.5 5.6"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>',
    'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    'chevron-left': '<path d="M15 18l-6-6 6-6"/>',
    'chevron-right': '<path d="M9 18l6-6-6-6"/>',
    'arrow-left': '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    'arrow-up': '<path d="M12 19V5M5 12l7-7 7 7"/>',
    'arrow-down': '<path d="M12 5v14M19 12l-7 7-7-7"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    switch: '<path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.8A8 8 0 1 1 21 12z"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.01"/>',
    sort: '<path d="M3 6h18M6 12h12M10 18h4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.7c0 1.7-2.4 2.3-2.4 3.8M12 17v.01"/>',
    video: '<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5l6-3.5v10l-6-3.5"/>',
    logout: '<path d="M12 3v9"/><path d="M6.3 7a8 8 0 1 0 11.4 0"/>'
};
function uiIcon(name, extraClass = '') {
    const paths = UI_ICON_PATHS[name];
    if(!paths) return '';
    return `<svg class="ui-icon${extraClass ? ' ' + extraClass : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;
}

const appDialogQueue = [];
let activeAppDialog = null;
let appDialogPreviousFocus = null;

// options (facultatif) : { title, icon: 'mail', note } — note = encart mis en avant sous le message
function alert(message, options = {}) {
    appDialogQueue.push({ type: 'alert', message: String(message), options });
    showNextAppDialog();
}

const APP_DIALOG_ICONS = {
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></svg>'
};

function showAppConfirm(message) {
    return new Promise(resolve => {
        appDialogQueue.push({ type: 'confirm', message: String(message), resolve });
        showNextAppDialog();
    });
}

function showAppChoice(message, choices) {
    return new Promise(resolve => {
        appDialogQueue.push({ type: 'choice', message: String(message), choices, resolve });
        showNextAppDialog();
    });
}

function showAppPrompt(message, defaultValue = '') {
    return new Promise(resolve => {
        appDialogQueue.push({ type: 'prompt', message: String(message), defaultValue: String(defaultValue), resolve });
        showNextAppDialog();
    });
}

function finishAppDialogChoice(index) {
    if(!activeAppDialog || !activeAppDialog.choices || !activeAppDialog.choices[index]) return;
    finishAppDialog(activeAppDialog.choices[index].value);
}

function submitAppDialogPrompt() {
    const input = document.getElementById('app-dialog-input');
    finishAppDialog(input ? input.value : '');
}

function showNextAppDialog() {
    if(activeAppDialog || appDialogQueue.length === 0) return;
    const overlay = document.getElementById('app-dialog-overlay');
    if(!overlay) {
        const dialog = appDialogQueue.shift();
        if(dialog.resolve) dialog.resolve(false);
        else console.error("La fenêtre de notification n'est pas disponible.");
        showNextAppDialog();
        return;
    }

    activeAppDialog = appDialogQueue.shift();
    appDialogPreviousFocus = document.activeElement;
    const type = activeAppDialog.type;
    const isQuestion = type !== 'alert';
    const options = activeAppDialog.options || {};
    document.getElementById('app-dialog-title').textContent = options.title || (type === 'choice' ? 'Choisir' : isQuestion ? 'Confirmation' : 'Information');
    const iconEl = document.getElementById('app-dialog-icon');
    if(options.icon && APP_DIALOG_ICONS[options.icon]) iconEl.innerHTML = APP_DIALOG_ICONS[options.icon];
    else iconEl.innerHTML = uiIcon(isQuestion ? 'help' : 'info');
    document.getElementById('app-dialog-message').textContent = activeAppDialog.message;
    const noteEl = document.getElementById('app-dialog-note');
    if(noteEl) {
        noteEl.textContent = options.note || '';
        noteEl.hidden = !options.note;
    }
    const input = document.getElementById('app-dialog-input');
    if(input) {
        input.hidden = type !== 'prompt';
        input.value = type === 'prompt' ? activeAppDialog.defaultValue : '';
    }
    const cancelButton = '<button class="btn-outline" type="button" onclick="finishAppDialog(false)">Annuler</button>';
    let actionsHtml;
    if(type === 'confirm') {
        actionsHtml = cancelButton + '<button class="btn-primary" type="button" onclick="finishAppDialog(true)">Confirmer</button>';
    } else if(type === 'choice') {
        actionsHtml = '<div class="app-dialog-choices">' + activeAppDialog.choices.map((choice, index) =>
            `<button class="btn-primary" type="button" onclick="finishAppDialogChoice(${index})">${escapeHtml(choice.label)}</button>`
        ).join('') + '</div>' + cancelButton;
    } else if(type === 'prompt') {
        actionsHtml = cancelButton + '<button class="btn-primary" type="button" onclick="submitAppDialogPrompt()">Valider</button>';
    } else {
        actionsHtml = '<button class="btn-primary" type="button" onclick="finishAppDialog(true)">OK</button>';
    }
    const actions = document.getElementById('app-dialog-actions');
    actions.innerHTML = actionsHtml;
    actions.classList.toggle('app-dialog-actions-choice', type === 'choice');
    overlay.style.display = 'flex';
    if(type === 'prompt' && input) {
        input.focus();
        input.select();
    } else {
        document.getElementById('app-dialog-actions').querySelector('button').focus();
    }
}

function finishAppDialog(result) {
    if(!activeAppDialog) return;
    const completedDialog = activeAppDialog;
    activeAppDialog = null;
    document.getElementById('app-dialog-overlay').style.display = 'none';
    if(completedDialog.resolve) {
        if(completedDialog.type === 'choice' || completedDialog.type === 'prompt') {
            completedDialog.resolve(result === false ? null : result);
        } else {
            completedDialog.resolve(Boolean(result));
        }
    }
    if(appDialogPreviousFocus && typeof appDialogPreviousFocus.focus === 'function') appDialogPreviousFocus.focus();
    appDialogPreviousFocus = null;
    showNextAppDialog();
}

// Sur ordinateur (souris), un clic en dehors d'une fenêtre la ferme.
// Sur mobile, seules les notifications simples se ferment ainsi, pour éviter les fermetures accidentelles.
const canCloseByClickOutside = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
let backdropPressTarget = null;

document.addEventListener('mousedown', event => {
    backdropPressTarget = event.target;
}, true);

function isBackdropClick(event) {
    // Le clic doit commencer ET finir sur le fond : une sélection de texte qui déborde ne ferme pas la fenêtre.
    return event.target === event.currentTarget && backdropPressTarget === event.currentTarget;
}

function handleAppDialogBackdrop(event) {
    if(!activeAppDialog || !isBackdropClick(event)) return;
    if(activeAppDialog.type === 'alert') return finishAppDialog(true);
    if(canCloseByClickOutside()) finishAppDialog(false);
}

document.addEventListener('click', event => {
    const overlay = event.target;
    if(!overlay.classList || !overlay.classList.contains('modal-overlay') || !overlay.id) return;
    if(backdropPressTarget !== overlay || !canCloseByClickOutside()) return;
    closeModal(overlay.id);
});

document.addEventListener('keydown', event => {
    if(event.key === 'Escape' && activeAppDialog) {
        event.preventDefault();
        finishAppDialog(activeAppDialog.type === 'alert');
    }
});

function getUserClubIds(user = currentUser) {
    if(!user) return [];
    const clubIds = Array.isArray(user.clubIds) ? [...user.clubIds] : [];
    if(user.clubId && !clubIds.includes(user.clubId)) clubIds.unshift(user.clubId);
    return [...new Set(clubIds)];
}

function isCurrentUserMemberOfClub(clubId) {
    if(adminManagedClubId && currentUser && currentUser.id === auth.currentUser?.uid) {
        const clubIds = Array.isArray(currentUser.clubIds) ? [...currentUser.clubIds] : [];
        if(adminReturnClubId && !clubIds.includes(adminReturnClubId)) clubIds.push(adminReturnClubId);
        return clubIds.includes(clubId);
    }
    return getUserClubIds().includes(clubId);
}

async function recordLoginUsageEvent() {
    if(!currentUser || isPlatformAdmin()) return;
    try {
        await db.collection('usageEvents').add({
            type: 'login',
            actorId: currentUser.id,
            clubIds: Array.isArray(currentUser.clubIds)
                ? [...new Set(currentUser.clubIds)]
                : (currentUser.clubId ? [currentUser.clubId] : []),
            occurredAt: firebase.firestore.FieldValue.serverTimestamp()
        });
    } catch(error) {
        console.error("Échec de l'enregistrement de l'activité de connexion pour les statistiques de la plateforme:", error);
    }
}

function addSessionCreationUsageEvent(batch, session) {
    batch.set(db.collection('usageEvents').doc(), {
        type: 'session_created',
        actorId: currentUser.id,
        clubId: session.clubId,
        sourceId: session.id,
        occurredAt: firebase.firestore.FieldValue.serverTimestamp()
    });
}

function getPrivateProfileRef(userId) {
    return db.collection('users').doc(userId).collection('private').doc('profile');
}

function getClubDirectoryRef(clubId, userId) {
    return db.collection('clubs').doc(clubId).collection('members').doc(userId);
}

function getClubRoleForUser(user, clubId) {
    const club = allClubs.find(item => item.id === clubId);
    if(club && Array.isArray(club.managerIds) && club.managerIds.includes(user.id)) return 'gerant';
    if(user.clubRoles && user.clubRoles[clubId]) return user.clubRoles[clubId];
    const legacyCoachClubId = user.primaryClubId || user.clubId;
    return user.role === 'coach' && legacyCoachClubId === clubId ? 'coach' : 'athlete';
}

function getDirectoryRoleFromUser(user, clubId) {
    if(user.clubRoles && user.clubRoles[clubId]) return user.clubRoles[clubId];
    const legacyCoachClubId = user.primaryClubId || user.clubId;
    return user.role === 'coach' && legacyCoachClubId === clubId ? 'coach' : 'athlete';
}

function getDirectoryEntry(user, clubId, role = getClubRoleForUser(user, clubId)) {
    return {
        userId: user.id,
        username: user.username || '',
        avatar: user.avatar || null,
        role,
        clubId
    };
}

async function loadPrivateProfile(userId) {
    const snapshot = await getPrivateProfileRef(userId).get();
    return snapshot.exists ? snapshot.data() : null;
}

// Empreinte d'une fiche membre (users/<id>) pour savoir si elle a changé depuis la dernière lecture.
// La photo (longue) est résumée par sa taille et sa fin.
function getMemberDocSignature(data) {
    const { avatar, ...rest } = data || {};
    const photo = avatar ? `${String(avatar).length}:${String(avatar).slice(-32)}` : '';
    return JSON.stringify(rest) + '|' + photo;
}

// Fiches privées des membres lues par un coach pendant la connexion (id du membre → { signature, promise }).
// Vidé à chaque démarrage des écoutes (startRealtimeListeners).
const memberPrivateDataCache = new Map();

// Applique des modifications « profile.calendar »… à une fiche déjà en mémoire
function applyDottedUpdates(target, updates) {
    Object.entries(updates).forEach(([key, value]) => {
        const path = key.split('.');
        let node = target;
        path.slice(0, -1).forEach(part => {
            if(!node[part] || typeof node[part] !== 'object') node[part] = {};
            node = node[part];
        });
        node[path[path.length - 1]] = value;
    });
}

async function savePrivateProfile(userId, updates) {
    await getPrivateProfileRef(userId).update(updates);
    // La copie gardée en mémoire est mise à jour aussi : sinon la modification (ex. note de calendrier
    // ajoutée par le coach) disparaîtrait de l'écran à la prochaine mise à jour de la liste des membres
    const cached = memberPrivateDataCache.get(userId);
    if(cached) cached.promise.then(data => { if(data) applyDottedUpdates(data, updates); }).catch(() => {});
}

async function migrateLegacyPrivateData(user) {
    const userRef = db.collection('users').doc(user.id);
    const privateRef = getPrivateProfileRef(user.id);
    const privateSnapshot = await privateRef.get();
    const legacyProfile = user.profile && typeof user.profile === 'object' ? user.profile : null;
    const needsProfileMigration = !privateSnapshot.exists ||
        !privateSnapshot.data().profile || user.email || user.dob || legacyProfile || user.parentCode;
    if(!needsProfileMigration) {
        const privateData = privateSnapshot.data() || {};
        return {
            ...user,
            ...privateData,
            profile: { ...getEmptyProfile(), ...(privateData.profile || {}) }
        };
    }

    const existingPrivate = privateSnapshot.exists ? privateSnapshot.data() : {};
    const profile = existingPrivate.profile || legacyProfile || getEmptyProfile();
    const privateData = {
        email: existingPrivate.email || user.email || (auth.currentUser && auth.currentUser.email) || '',
        dob: existingPrivate.dob || user.dob || '',
        profile
    };
    const updates = {};
    ['email', 'dob', 'profile', 'parentCode'].forEach(field => {
        if(field in user) updates[field] = firebase.firestore.FieldValue.delete();
    });
    if(!user.avatar && profile.avatar) updates.avatar = profile.avatar;

    const batch = db.batch();
    batch.set(privateRef, privateData);
    if(Object.keys(updates).length) batch.update(userRef, updates);
    await batch.commit();
    const migratedUser = { ...user, avatar: user.avatar || profile.avatar };
    delete migratedUser.email;
    delete migratedUser.dob;
    delete migratedUser.profile;
    delete migratedUser.parentCode;
    return {
        ...migratedUser,
        ...privateData,
        profile: { ...getEmptyProfile(), ...privateData.profile }
    };
}

async function syncClubDirectory(user, clubIds = getUserClubIds(user)) {
    if(!user || !user.id) return;
    const uniqueClubIds = [...new Set(clubIds.filter(Boolean))];
    const batch = db.batch();
    const entries = await Promise.all(uniqueClubIds.map(async clubId => {
        const clubSnapshot = await db.collection('clubs').doc(clubId).get();
        const isManager = clubSnapshot.exists && (clubSnapshot.data().managerIds || []).includes(user.id);
        const entry = getDirectoryEntry(user, clubId, isManager ? 'gerant' : getDirectoryRoleFromUser(user, clubId));
        return { clubId, entry };
    }));
    entries.forEach(({ clubId, entry }) => batch.set(getClubDirectoryRef(clubId, user.id), entry));
    if(uniqueClubIds.length) await batch.commit();
}

// options.directoryEntry : fiche d'annuaire déjà en mémoire (null = absente) ; options.getManagerIds : gérants déjà lus.
// Sans ces options, les deux sont relus dans la base.
async function backfillClubDirectory(clubId, member, legacyPrivateData = null, options = {}) {
    if(!member || !member.id || !getUserClubIds(member).includes(clubId)) return;
    const directoryRef = getClubDirectoryRef(clubId, member.id);
    const directoryData = options.directoryEntry !== undefined
        ? options.directoryEntry
        : await directoryRef.get().then(snapshot => snapshot.exists ? snapshot.data() : null);
    const managerIds = options.getManagerIds
        ? await options.getManagerIds()
        : await db.collection('clubs').doc(clubId).get().then(snapshot => snapshot.exists ? (snapshot.data().managerIds || []) : []);
    const isManager = managerIds.includes(member.id);
    const entry = getDirectoryEntry(
        member,
        clubId,
        isManager ? 'gerant' : getDirectoryRoleFromUser(member, clubId)
    );
    if(!directoryData ||
        directoryData.username !== entry.username ||
        directoryData.avatar !== entry.avatar ||
        directoryData.role !== entry.role) {
        await directoryRef.set(entry);
    }

    const hasLegacyPrivateData = legacyPrivateData &&
        ['email', 'dob', 'profile'].some(field => Object.prototype.hasOwnProperty.call(legacyPrivateData, field));
    if(hasLegacyPrivateData && !(await getPrivateProfileRef(member.id).get()).exists) {
        await getPrivateProfileRef(member.id).set({
            email: legacyPrivateData.email || '',
            dob: legacyPrivateData.dob || '',
            profile: legacyPrivateData.profile && typeof legacyPrivateData.profile === 'object'
                ? legacyPrivateData.profile
                : {}
        });
    }
}

function createParentLinkCode() {
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    return [...bytes].map(byte => parentLinkCodeAlphabet[byte & 31]).join('');
}

function isValidParentLinkCode(code) {
    return typeof code === 'string' && /^[0-9A-HJKMNPQRSTVWXYZ]{10}$/.test(code);
}

async function ensureParentLinkCode(userId, legacyParentCode = null) {
    const userRef = db.collection('users').doc(userId);
    const privateCodeRef = userRef.collection('private').doc('parentLinkCode');
    let code = await db.runTransaction(async transaction => {
        const codeSnapshot = await transaction.get(privateCodeRef);
        const existingCode = codeSnapshot.exists ? codeSnapshot.data().code : null;
        const existingCodeRef = isValidParentLinkCode(existingCode) ||
            (typeof existingCode === 'string' && /^[a-f0-9]{64}$/.test(existingCode))
            ? db.collection('parentLinkCodes').doc(existingCode)
            : null;
        const existingCodeSnapshot = existingCodeRef
            ? await transaction.get(existingCodeRef)
            : null;
        if(isValidParentLinkCode(existingCode) &&
            existingCodeSnapshot && existingCodeSnapshot.exists &&
            existingCodeSnapshot.data().childId === userId &&
            !existingCodeSnapshot.data().usedBy) return existingCode;

        const legacyCodeRef = legacyParentCode &&
            (isValidParentLinkCode(legacyParentCode) || /^[a-f0-9]{64}$/.test(legacyParentCode)) &&
            legacyParentCode !== existingCode
            ? db.collection('parentLinkCodes').doc(legacyParentCode)
            : null;
        const legacyCodeSnapshot = legacyCodeRef
            ? await transaction.get(legacyCodeRef)
            : null;

        const newCode = createParentLinkCode();
        const codeRef = db.collection('parentLinkCodes').doc(newCode);
        const newCodeSnapshot = await transaction.get(codeRef);
        if(newCodeSnapshot.exists) throw new Error("Collision de code parent, veuillez réessayer.");

        transaction.set(codeRef, { childId: userId, createdAt: Date.now() });
        transaction.set(privateCodeRef, { code: newCode });
        if(existingCodeRef && existingCodeSnapshot && existingCodeSnapshot.exists &&
            existingCodeSnapshot.data().childId === userId &&
            !existingCodeSnapshot.data().usedBy) {
            transaction.delete(existingCodeRef);
        }
        if(legacyCodeRef && legacyCodeSnapshot && legacyCodeSnapshot.exists &&
            legacyCodeSnapshot.data().childId === userId &&
            !legacyCodeSnapshot.data().usedBy) {
            transaction.delete(legacyCodeRef);
        }
        return newCode;
    });

    if(legacyParentCode) {
        await userRef.update({ parentCode: firebase.firestore.FieldValue.delete() });
    }
    parentLinkCodeCache.set(userId, code);
    return code;
}

async function loadLinkedChildIds(parentId) {
    const snapshot = await db.collection('users').doc(parentId).collection('linkedChildren').get();
    return loadVerifiedParentLinks(snapshot.docs, parentId, true);
}

async function loadLinkedParentIds(childId) {
    const snapshot = await db.collection('users').doc(childId).collection('linkedParents').get();
    return loadVerifiedParentLinks(snapshot.docs, childId, false);
}

async function loadVerifiedParentLinks(documents, ownerId, isParent) {
    const verifiedIds = await Promise.all(documents.map(async doc => {
        const link = doc.data();
        const parentId = isParent ? ownerId : doc.id;
        const childId = isParent ? doc.id : ownerId;
        if(link.parentId !== parentId || link.childId !== childId ||
            typeof link.codeId !== 'string' ||
            !(isValidParentLinkCode(link.codeId) || /^[a-f0-9]{64}$/.test(link.codeId))) return null;

        const counterpartRef = isParent
            ? db.collection('users').doc(childId).collection('linkedParents').doc(parentId)
            : db.collection('users').doc(parentId).collection('linkedChildren').doc(childId);
        const [counterpartSnapshot, codeSnapshot] = await Promise.all([
            counterpartRef.get(),
            db.collection('parentLinkCodes').doc(link.codeId).get()
        ]);
        if(!counterpartSnapshot.exists || !codeSnapshot.exists) return null;
        const counterpart = counterpartSnapshot.data();
        const code = codeSnapshot.data();
        return counterpart.parentId === parentId &&
            counterpart.childId === childId &&
            counterpart.codeId === link.codeId &&
            code.childId === childId &&
            code.usedBy === parentId
            ? (isParent ? childId : parentId)
            : null;
    }));
    return verifiedIds.filter(Boolean);
}

async function createParentChildLink(parentId, code, requiredClubId) {
    code = String(code || '').trim().toUpperCase();
    if(!isValidParentLinkCode(code)) {
        throw new Error("Le code de liaison doit comporter 10 caractères.");
    }

    const codeSnapshot = await db.collection('parentLinkCodes').doc(code).get();
    if(!codeSnapshot.exists || codeSnapshot.data().usedBy) throw new Error("Code invalide ou déjà utilisé.");
    const childId = codeSnapshot.data().childId;
    if(!childId || childId === parentId) throw new Error("Ce code ne peut pas être utilisé pour ce compte.");

    const directorySnapshot = requiredClubId
        ? await getClubDirectoryRef(requiredClubId, childId).get()
        : null;
    if(!directorySnapshot || !directorySnapshot.exists) {
        throw new Error("L'enfant doit également être membre de votre club actif.");
    }

    const parentLinkRef = db.collection('users').doc(parentId).collection('linkedChildren').doc(childId);
    const childLinkRef = db.collection('users').doc(childId).collection('linkedParents').doc(parentId);
    const [existingParentLink, existingChildLink] = await Promise.all([
        parentLinkRef.get(),
        childLinkRef.get()
    ]);
    if(existingParentLink.exists && existingChildLink.exists) {
        const parentLink = existingParentLink.data();
        const childLink = existingChildLink.data();
        if(typeof parentLink.codeId === 'string' &&
            (isValidParentLinkCode(parentLink.codeId) || /^[a-f0-9]{64}$/.test(parentLink.codeId)) &&
            parentLink.parentId === parentId && parentLink.childId === childId &&
            parentLink.codeId === childLink.codeId && childLink.parentId === parentId &&
            childLink.childId === childId) {
            const existingCodeSnapshot = await db.collection('parentLinkCodes').doc(parentLink.codeId).get();
            if(existingCodeSnapshot.exists &&
                existingCodeSnapshot.data().childId === childId &&
                existingCodeSnapshot.data().usedBy === parentId) return childId;
        }
    }
    if(existingParentLink.exists || existingChildLink.exists) {
        await removeParentChildLink(parentId, childId);
    }

    const linkData = { parentId, childId, codeId: code, createdAt: Date.now() };
    const batch = db.batch();
    batch.update(db.collection('parentLinkCodes').doc(code), { usedBy: parentId });
    batch.set(parentLinkRef, linkData);
    batch.set(childLinkRef, linkData);
    await batch.commit();
    return childId;
}

async function removeParentChildLink(parentId, childId) {
    const parentLinkRef = db.collection('users').doc(parentId).collection('linkedChildren').doc(childId);
    const childLinkRef = db.collection('users').doc(childId).collection('linkedParents').doc(parentId);
    if(auth.currentUser && auth.currentUser.uid === childId) {
        const childLinkSnapshot = await childLinkRef.get();
        if(!childLinkSnapshot.exists) return;
        const childBatch = db.batch();
        childBatch.delete(childLinkRef);
        childBatch.delete(parentLinkRef);
        await childBatch.commit();
        return;
    }

    const [parentLinkSnapshot, childLinkSnapshot] = await Promise.all([
        parentLinkRef.get(),
        childLinkRef.get()
    ]);
    const batch = db.batch();
    if(parentLinkSnapshot.exists) batch.delete(parentLinkRef);
    if(childLinkSnapshot.exists) batch.delete(childLinkRef);
    if(parentLinkSnapshot.exists || childLinkSnapshot.exists) await batch.commit();
}

function getClubRole(user = currentUser, clubId = currentUser && currentUser.clubId) {
    if(!user || !clubId) return 'athlete';
    if(isVirtualAdminManager(user, clubId)) return 'gerant';
    if(originalParentUser && user.id === currentUser.id) return 'athlete';
    const club = allClubs.find(item => item.id === clubId);
    if(club && Array.isArray(club.managerIds) && club.managerIds.includes(user.id)) return 'gerant';
    if(user.clubRoles && user.clubRoles[clubId]) return user.clubRoles[clubId];
    const legacyCoachClubId = user.primaryClubId || user.clubId;
    return user.role === 'coach' && legacyCoachClubId === clubId ? 'coach' : 'athlete';
}

// Rôles du club, du moins au plus étendu : chaque rôle a les droits de ceux en dessous.
//   athlete    : ses séances, son profil
//   initiateur : + crée des séances, encadre l'école d'escalade (pas d'accès aux profils des membres)
//   coach      : + profils des membres, attribution de séances aux membres
//   entraineur : + cycles d'entraînement des membres
//   gerant     : + gestion du club, des rôles et de l'école d'escalade
const CLUB_ROLE_RANK = { athlete: 0, initiateur: 1, coach: 2, entraineur: 3, gerant: 4 };
const CLUB_ROLES = Object.keys(CLUB_ROLE_RANK);
const REQUESTABLE_ROLES = ['initiateur', 'coach', 'entraineur', 'gerant'];

function getClubRoleRank(user = currentUser, clubId = currentUser && currentUser.clubId) {
    return CLUB_ROLE_RANK[getClubRole(user, clubId)] || 0;
}

// --- Activités du club : « Entraînement » et/ou « École d'escalade » ---
// Clubs existants (sans réglage) : les deux activités sont actives.
function getClubModules(clubId = currentUser && currentUser.clubId) {
    const club = allClubs.find(item => item.id === clubId);
    const modules = club && club.modules;
    if(!modules || (modules.training === false && modules.school === false)) return { training: true, school: true };
    return { training: modules.training !== false, school: modules.school !== false };
}
function isTrainingEnabled(clubId = currentUser && currentUser.clubId) {
    return getClubModules(clubId).training;
}
function isSchoolEnabled(clubId = currentUser && currentUser.clubId) {
    return getClubModules(clubId).school;
}

// Club « école seule » : les fonctions d'entraînement (profils des membres, attributions, cycles)
// n'existent pas ; chacun, gérant compris, a au plus les droits d'un initiateur.
function hasCoachRights(user = currentUser, clubId = currentUser && currentUser.clubId) {
    return isTrainingEnabled(clubId) && getClubRoleRank(user, clubId) >= CLUB_ROLE_RANK.coach;
}

// Initiateur et plus : création de séances / blocs, encadrement de l'école d'escalade
function canCreateSessions(user = currentUser, clubId = currentUser && currentUser.clubId) {
    return getClubRoleRank(user, clubId) >= CLUB_ROLE_RANK.initiateur;
}

// Entraîneur et gérant : cycles d'entraînement de tous les membres
function canManageCycles(user = currentUser, clubId = currentUser && currentUser.clubId) {
    return isTrainingEnabled(clubId) && getClubRoleRank(user, clubId) >= CLUB_ROLE_RANK.entraineur;
}

function isPlatformAdmin(user = currentUser) {
    return Boolean(user && user.isPlatformAdmin);
}

function isVirtualAdminManager(user = currentUser, clubId = currentUser && currentUser.clubId) {
    return Boolean(isPlatformAdmin(user) && adminManagedClubId && adminManagedClubId === clubId);
}

function isClubManager(user = currentUser, clubId = currentUser && currentUser.clubId) {
    return isVirtualAdminManager(user, clubId) || getClubRole(user, clubId) === 'gerant';
}

function canManageClubSession(session) {
    if(!currentUser || !session || session.clubId !== currentUser.clubId) return false;
    return isClubManager(currentUser, session.clubId) ||
        (canCreateSessions(currentUser, session.clubId) && session.authorId === currentUser.id);
}

function getRoleLabel(role) {
    return {
        gerant: 'Gérant du club',
        entraineur: 'Entraîneur',
        coach: 'Coach',
        initiateur: 'Initiateur'
    }[role] || 'Athlète';
}

function getEmptyProfile() {
    let p = { objectives: '', avatar: null, skillsT1: {}, skillsT2: {}, calendar: {}, competitions: [], settings: { autoMessageDisabled: false }, groups: [] };
    themes1.forEach(t => p.skillsT1[t] = 0); themes2.forEach(t => p.skillsT2[t] = 0);
    return p;
}

function renderProfileClubs() {
    const clubsList = document.getElementById('profile-clubs-list');
    const clubSelect = document.getElementById('available-clubs-select');
    if(!clubsList || !clubSelect) return;

    const selectedClubId = clubSelect.value;
    const clubIds = getUserClubIds();
    const myClubs = clubIds.map(id => allClubs.find(club => club.id === id)).filter(Boolean);
    const isViewingChild = Boolean(originalParentUser);
    clubsList.innerHTML = myClubs.map(club => `
        <div class="club-membership-item">
            <div><strong>${escapeHtml(club.name)}</strong>${currentUser.clubId === club.id ? '<span class="club-current-badge">Club actif</span>' : ''}</div>
            ${isViewingChild ? '' : `<div class="club-membership-actions">
                ${currentUser.clubId === club.id && isClubManager() ? `<button class="btn-outline" onclick="openClubSettings()">${CLUB_SETTINGS_ICON}Paramètres du club</button>` : ''}
                ${currentUser.clubId !== club.id ? `<button class="btn-outline" onclick="setActiveClub('${escapeHtml(club.id)}')">Utiliser ce club</button>` : ''}
                <button class="btn-outline" style="color:var(--danger);" onclick="leaveClub('${escapeHtml(club.id)}')">Quitter</button>
            </div>`}
        </div>
    `).join('') || '<p style="color:var(--text-muted);">Vous n’êtes membre d’aucun club.</p>';

    const clubManagementPanel = clubSelect.closest('.club-management-panel');
    if(clubManagementPanel) clubManagementPanel.style.display = isViewingChild ? 'none' : '';
    const availableClubs = allClubs.filter(club => !clubIds.includes(club.id));
    clubSelect.innerHTML = '<option value="">Choisir un club à rejoindre</option>' +
        availableClubs.map(club => `<option value="${escapeHtml(club.id)}">${escapeHtml(club.name)}</option>`).join('');
    if(availableClubs.some(club => club.id === selectedClubId)) {
        clubSelect.value = selectedClubId;
    }
    enhanceClubSelect(clubSelect);
}

function renderMyRoleRequests() {
    const section = document.getElementById('role-request-section');
    const status = document.getElementById('role-request-status');
    const submit = document.getElementById('role-request-submit');
    if(!section || !status || !submit) return;

    section.style.display = isClubManager() || !currentUser.clubId ? 'none' : 'block';
    enhanceRoleChoices(document.getElementById('role-request-select'));
    const pending = clubRoleRequests.find(request => request.status === 'pending');
    if(pending) {
        status.textContent = `Demande en attente pour le rôle « ${getRoleLabel(pending.requestedRole)} ».`;
        submit.disabled = true;
    } else {
        const latest = [...clubRoleRequests].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
        status.textContent = latest
            ? `Dernière demande : ${getRoleLabel(latest.requestedRole)} — ${latest.status === 'approved' ? 'acceptée' : latest.status === 'rejected' ? 'refusée' : 'en attente'}.`
            : '';
        submit.disabled = false;
    }
}

async function submitRoleRequest() {
    if(!currentUser.clubId || isClubManager()) return;
    const requestedRole = document.getElementById('role-request-select').value;
    if(!REQUESTABLE_ROLES.includes(requestedRole)) return alert("Sélectionnez un rôle valide.");
    if(clubRoleRequests.some(request => request.status === 'pending')) {
        return alert("Vous avez déjà une demande de rôle en attente pour ce club.");
    }

    try {
        await db.collection('roleRequests').add({
            clubId: currentUser.clubId,
            requesterId: currentUser.id,
            requesterName: currentUser.username,
            requestedRole,
            status: 'pending',
            createdAt: Date.now()
        });
        alert("Votre demande a été envoyée aux gérants du club.");
    } catch(error) {
        console.error("Erreur d'envoi de demande de rôle:", error);
        alert("Impossible d'envoyer votre demande : " + error.message);
    }
}

async function updateClubMemberRole(memberId, selectId = 'view-athlete-role') {
    if(!isClubManager()) return alert("Seul un gérant peut modifier les rôles du club.");
    memberId = memberId || viewedAthleteId;
    const member = clubMembers.find(user => user.id === memberId);
    const select = document.getElementById(selectId);
    const role = select && select.value;
    if(!member || !CLUB_ROLES.includes(role)) return alert("Membre ou rôle invalide.");

    const oldRole = getClubRole(member, currentUser.clubId);
    if(memberId === currentUser.id && oldRole === 'gerant' && role !== 'gerant') {
        return alert("Vous ne pouvez pas retirer votre propre rôle de gérant ici.");
    }
    if(oldRole === 'gerant' && role !== 'gerant') {
        const managers = clubMembers.filter(user => getClubRole(user, currentUser.clubId) === 'gerant');
        if(managers.length <= 1) return alert("Le club doit conserver au moins un gérant.");
    }

    try {
        const batch = db.batch();
        const userRef = db.collection('users').doc(memberId);
        batch.update(userRef, { [`clubRoles.${currentUser.clubId}`]: role });
        const updatedMember = {
            ...member,
            clubRoles: { ...(member.clubRoles || {}), [currentUser.clubId]: role }
        };
        batch.set(getClubDirectoryRef(currentUser.clubId, memberId), {
            ...getDirectoryEntry(updatedMember, currentUser.clubId),
            role
        });
        if(role === 'gerant') {
            const managerIdsToAdd = isVirtualAdminManager() ? [memberId] : [currentUser.id, memberId];
            batch.update(db.collection('clubs').doc(currentUser.clubId), {
                managerIds: firebase.firestore.FieldValue.arrayUnion(...managerIdsToAdd)
            });
        } else if(oldRole === 'gerant') {
            const managerIds = [...new Set([
                ...(getMyClubObj().managerIds || []),
                ...(!isVirtualAdminManager() ? [currentUser.id] : [])
            ])]
                .filter(id => id !== memberId);
            batch.update(db.collection('clubs').doc(currentUser.clubId), {
                managerIds
            });
        }
        await batch.commit();
        if(selectId === 'member-role-select') closeModal('modal-member-role');
        alert(`Rôle de ${member.username} mis à jour : ${getRoleLabel(role)}.`);
    } catch(error) {
        console.error("Erreur de modification du rôle:", error);
        alert("Impossible de modifier ce rôle : " + error.message);
    }
}

async function resolveRoleRequest(requestId, status) {
    if(!isClubManager() || !['approved', 'rejected'].includes(status)) return;
    const request = clubRoleRequests.find(item => item.id === requestId && item.status === 'pending');
    if(!request) return alert("Cette demande n'est plus en attente.");

    try {
        const batch = db.batch();
        if(status === 'approved') {
            if(!REQUESTABLE_ROLES.includes(request.requestedRole)) return alert("Le rôle demandé n'est pas valide.");
            const member = clubMembers.find(user => user.id === request.requesterId);
            if(!member || !getUserClubIds(member).includes(currentUser.clubId)) {
                return alert("Ce membre ne fait plus partie du club.");
            }
            batch.update(db.collection('users').doc(member.id), {
                [`clubRoles.${currentUser.clubId}`]: request.requestedRole
            });
            const updatedMember = {
                ...member,
                clubRoles: { ...(member.clubRoles || {}), [currentUser.clubId]: request.requestedRole }
            };
            batch.set(getClubDirectoryRef(currentUser.clubId, member.id), {
                ...getDirectoryEntry(updatedMember, currentUser.clubId),
                role: request.requestedRole
            });
            if(request.requestedRole === 'gerant') {
                const managerIdsToAdd = isVirtualAdminManager() ? [member.id] : [currentUser.id, member.id];
                batch.update(db.collection('clubs').doc(currentUser.clubId), {
                    managerIds: firebase.firestore.FieldValue.arrayUnion(...managerIdsToAdd)
                });
            }
        }
        batch.update(db.collection('roleRequests').doc(requestId), {
            status,
            resolvedAt: Date.now(),
            resolvedBy: currentUser.id
        });
        await batch.commit();
    } catch(error) {
        console.error("Erreur de traitement de demande de rôle:", error);
        alert("Impossible de traiter la demande : " + error.message);
    }
}

async function setActiveClub(clubId) {
    if(originalParentUser) return alert("Revenez au compte parent pour modifier l'adhésion à un club.");
    if(!getUserClubIds().includes(clubId)) return alert("Vous n'êtes pas membre de ce club.");
    try {
        await db.collection('users').doc(currentUser.id).update({ clubId });
        currentUser.clubId = clubId;
        startRealtimeListeners(clubId);
        showApp();
    } catch(error) {
        console.error("Erreur changement de club actif:", error);
        alert("Impossible de changer de club : " + error.message);
    }
}

async function joinClub() {
    if(originalParentUser) return alert("Revenez au compte parent pour modifier l'adhésion à un club.");
    const clubId = document.getElementById('available-clubs-select').value;
    if(!clubId) return alert("Sélectionnez un club.");
    if(clubId === '_new_') return;
    const clubIds = getUserClubIds();
    if(clubIds.includes(clubId)) return alert("Vous êtes déjà membre de ce club.");
    clubIds.push(clubId);
    const updates = { clubIds };
    if(!currentUser.clubId) updates.clubId = clubId;
    try {
        const batch = db.batch();
        batch.update(db.collection('users').doc(currentUser.id), updates);
        const updatedUser = { ...currentUser, ...updates };
        batch.set(getClubDirectoryRef(clubId, currentUser.id), getDirectoryEntry(updatedUser, clubId));
        await batch.commit();
        currentUser.clubIds = clubIds;
        if(!currentUser.clubId) {
            currentUser.clubId = clubId;
            startRealtimeListeners(clubId);
            showApp();
        } else {
            renderProfileClubs();
        }
        document.getElementById('available-clubs-select').value = '';
    } catch(error) {
        console.error("Erreur adhésion au club:", error);
        alert("Impossible de rejoindre ce club : " + error.message);
    }
}

// excludeClubId : le club renommé (son nom actuel ne compte pas comme un doublon)
function validateNewClubName(name, excludeClubId = null) {
    if(!name) return "Saisissez le nom du club.";
    if(name.length > 80) return "Le nom du club ne peut pas dépasser 80 caractères.";
    const normalizedName = name.toLocaleLowerCase('fr-FR');
    if(allClubs.some(club => club.id !== excludeClubId && String(club.name || '').trim().toLocaleLowerCase('fr-FR') === normalizedName)) {
        return "Un club portant ce nom existe déjà.";
    }
    return '';
}

// « Créer le club » ouvre la fenêtre des paramètres (photo, villes, activités) ;
// la création elle-même a lieu à l'enregistrement de cette fenêtre.
async function createClub(settings = null) {
    if(originalParentUser) return alert("Revenez au compte parent pour créer un club.");
    // Ouverture de la fenêtre de création (nom, photo, villes, activités) : possible pour tout compte,
    // qu'il soit déjà membre d'un ou plusieurs clubs ou non.
    if(!settings) return openClubSettings('create', '');
    const name = settings.name;
    const error = validateNewClubName(name);
    if(error) return alert(error);

    const submitButton = document.getElementById('club-settings-save');
    if(submitButton.disabled) return;
    submitButton.disabled = true;
    try {
        const clubRef = db.collection('clubs').doc();
        const club = {
            id: clubRef.id,
            name,
            categories: defaultCategories,
            managerIds: [currentUser.id],
            cities: settings.cities,
            modules: settings.modules,
            ...(settings.avatar ? { avatar: settings.avatar } : {})
        };
        const clubIds = [...new Set([...getUserClubIds(), club.id])];
        const batch = db.batch();
        batch.set(clubRef, club);
        batch.update(db.collection('users').doc(currentUser.id), { clubIds, clubId: club.id });
        const updatedUser = { ...currentUser, clubIds, clubId: club.id };
        batch.set(getClubDirectoryRef(club.id, currentUser.id), {
            ...getDirectoryEntry(updatedUser, club.id),
            role: 'gerant'
        });
        await batch.commit();
        allClubs = [...allClubs.filter(item => item.id !== club.id), club];
        currentUser.clubIds = clubIds;
        currentUser.clubId = club.id;
        closeModal('modal-club-settings');
        startRealtimeListeners(club.id);
        showApp();
        alert(`Le club « ${name} » a été créé. Vous en êtes le gérant.`);
    } catch(error) {
        console.error("Erreur de création du club:", error);
        alert("Impossible de créer le club : " + error.message);
    } finally {
        submitButton.disabled = false;
    }
}

async function leaveClub(clubId) {
    if(originalParentUser) return alert("Revenez au compte parent pour modifier l'adhésion à un club.");
    const club = allClubs.find(item => item.id === clubId);
    const managers = clubMembers.filter(user => isClubManager(user, clubId));
    if(isClubManager(currentUser, clubId) && managers.length <= 1) {
        return alert("Vous êtes le seul gérant de ce club. Nommez d'abord un autre gérant avant de le quitter.");
    }
    if(!await showAppConfirm(`Quitter le club « ${club ? club.name : 'sélectionné'} » ? Vos séances et votre historique dans ce club ne seront plus accessibles.`)) return;
    const wasActiveClub = currentUser.clubId === clubId;
    const clubIds = getUserClubIds().filter(id => id !== clubId);
    const nextClubId = wasActiveClub ? (clubIds[0] || null) : currentUser.clubId;
    try {
        const batch = db.batch();
        batch.update(db.collection('users').doc(currentUser.id), { clubIds, clubId: nextClubId });
        batch.delete(getClubDirectoryRef(clubId, currentUser.id));
        await batch.commit();
        currentUser.clubIds = clubIds;
        currentUser.clubId = nextClubId;
        if(wasActiveClub) {
            startRealtimeListeners(nextClubId);
        }
        if(wasActiveClub && nextClubId) showApp();
        else if(wasActiveClub) switchTab('settings');
        renderProfileClubs();
    } catch(error) {
        console.error("Erreur départ du club:", error);
        alert("Impossible de quitter ce club : " + error.message);
    }
}

// Ancien format de compte (un seul « clubId », sans la liste « clubIds ») : la fiche passe au nouveau format
// à la connexion. Les coachs ne cherchent plus les membres que par cette liste.
async function migrateLegacyClubIds() {
    if(!currentUser || !currentUser.clubId) return;
    if(Array.isArray(currentUser.clubIds) && currentUser.clubIds.includes(currentUser.clubId)) return;
    const clubIds = getUserClubIds(currentUser);
    try {
        await db.collection('users').doc(currentUser.id).update({ clubIds });
        currentUser.clubIds = clubIds;
    } catch(error) {
        console.error("Passage du compte au nouveau format impossible:", error);
    }
}

async function startAuthenticatedSession(user) {
    if(authBootstrapInProgress) return;
    authBootstrapInProgress = true;
    document.getElementById('loader-screen').style.display = 'flex';

    try {
        if(!user.emailVerified) {
            document.getElementById('loader-screen').style.display = 'none';
            await auth.signOut();
            showEmailSentDialog("Veuillez valider votre adresse e-mail en cliquant sur le lien reçu, puis reconnectez-vous.", 'Adresse e-mail à confirmer');
            initAuthUI();
            return;
        }

        // Requêtes indépendantes lancées en parallèle (chaque aller-retour réseau compte sur mobile)
        const [tokenResult, userSnapshot] = await Promise.all([
            user.getIdTokenResult(true),
            db.collection('users').doc(user.uid).get()
        ]);
        if(!userSnapshot.exists) {
            document.getElementById('loader-screen').style.display = 'none';
            await auth.signOut();
            alert("Profil introuvable. Votre compte a été mal créé. Veuillez vous réinscrire.");
            initAuthUI();
            return;
        }

        currentUser = await migrateLegacyPrivateData({ ...userSnapshot.data(), id: userSnapshot.id });
        currentUser.isPlatformAdmin = tokenResult.claims.admin === true;
        if(user.email && currentUser.email !== user.email) {
            // L'adresse a été changée (lien de confirmation cliqué) : on met à jour le profil privé
            currentUser.email = user.email;
            savePrivateProfile(user.uid, { email: user.email })
                .catch(error => console.error("Synchronisation de l'adresse e-mail impossible:", error));
        }
        // L'annuaire du club se met à jour pendant le chargement des liens parent-enfant ;
        // la statistique de connexion part en arrière-plan (elle gère déjà ses erreurs).
        const directorySync = syncClubDirectory(currentUser).then(() => null, error => error);
        recordLoginUsageEvent();
        currentUserParentCode = null;
        originalParentUser = null;
        let parentLinkRulesAvailable = true;
        try {
            [linkedChildIds, linkedParentIds] = await Promise.all([
                loadLinkedChildIds(user.uid),
                loadLinkedParentIds(user.uid)
            ]);
        } catch(error) {
            if(error.code !== 'permission-denied') throw error;
            linkedChildIds = [];
            linkedParentIds = [];
            parentLinkRulesAvailable = false;
            console.error("Les règles Firestore de liaison parent-enfant ne sont pas encore publiées.", error);
            alert("La liaison parent-enfant sécurisée sera disponible après la publication des nouvelles règles Firebase. Le reste du compte reste accessible.");
        }
        const age = currentUser.dob
            ? (new Date() - new Date(currentUser.dob)) / (1000*60*60*24*365.25)
            : 18;
        if(parentLinkRulesAvailable && (age < 18 || currentUser.parentCode || linkedParentIds.length > 0)) {
            try {
                currentUserParentCode = await ensureParentLinkCode(user.uid, currentUser.parentCode);
            } catch(error) {
                if(error.code !== 'permission-denied') throw error;
                console.error("Les règles Firestore empêchent la création du code parent sécurisé.", error);
                alert("La génération du code parent sera disponible après la publication des nouvelles règles Firebase.");
            }
        }

        const directoryError = await directorySync;
        if(directoryError) throw directoryError;

        const activeClubId = currentUser.clubId || getUserClubIds(currentUser)[0] || null;
        if(currentUser.clubId && !currentUser.primaryClubId) {
            currentUser.primaryClubId = currentUser.clubId;
            await db.collection('users').doc(currentUser.id).update({ primaryClubId: currentUser.clubId });
        }
        if(activeClubId && currentUser.clubId !== activeClubId) {
            currentUser.clubId = activeClubId;
            await db.collection('users').doc(currentUser.id).update({ clubId: activeClubId });
        }
        await migrateLegacyClubIds();
        startRealtimeListeners(activeClubId);
        document.getElementById('loader-screen').style.display = 'none';
        showApp();
    } catch(error) {
        document.getElementById('loader-screen').style.display = 'none';
        stopRealtimeListeners();
        currentUser = null;
        adminManagedClubId = null;
        adminReturnClubId = null;
        originalParentUser = null;
        linkedChildIds = [];
        linkedParentIds = [];
        currentUserParentCode = null;
        const rulesHint = error.code === 'permission-denied'
            ? " Les règles Firestore déployées ne correspondent peut-être pas à cette version du site."
            : "";
        console.error("Erreur d'initialisation de la session Firebase:", error);
        alert("Impossible de charger votre compte : " + error.message + rulesHint +
            " Votre session reste active ; réessayez avec « Se connecter » après vérification de la connexion ou des règles.");
        initAuthUI();
    } finally {
        authBootstrapInProgress = false;
    }
}

// === INITIALISATION ET ÉCOUTEURS TEMPS RÉEL ===
function initApp() {
    db.collection('clubs').onSnapshot(snap => {
        const modulesBefore = currentUser ? JSON.stringify(getClubModules(currentUser.clubId)) : null;
        allClubs = snap.docs.map(d => ({ ...d.data(), id: d.id }));
        if(document.getElementById('auth-screen').style.display !== 'none') updateAuthClubList();
        else if(currentUser && !authBootstrapInProgress && currentUser.clubId &&
                modulesBefore !== JSON.stringify(getClubModules(currentUser.clubId))) {
            // Les activités du club ont changé : on recharge les droits et les onglets
            startRealtimeListeners(currentUser.clubId);
            showApp();
        }
        else refreshCurrentTab();
    }, error => {
        console.error("Erreur de chargement des clubs:", error);
    });

    auth.onAuthStateChanged(user => {
        if(isRegistering) return;

        if(user) {
            startAuthenticatedSession(user);
            return;
        }

        stopRealtimeListeners();
        currentUser = null;
        originalParentUser = null;
        linkedChildIds = [];
        linkedParentIds = [];
        currentUserParentCode = null;
        document.getElementById('loader-screen').style.display = 'none';
        initAuthUI();
    });
}

let listeners = [];
let realtimeListenerGeneration = 0;
const sessionAccessSyncInFlight = new Set();
// Séances déjà vérifiées pendant cette connexion (clé → état des attributions au moment de la vérification) :
// évite de relire à chaque mise à jour les séances supprimées citées par d'anciennes attributions.
const sessionAccessSyncDone = new Map();
// Séances lues une à une, hors des listes en temps réel (séances supprimées ou d'anciennes attributions) :
// une seule lecture par séance et par connexion, au lieu d'une à chaque rafraîchissement de l'écran.
const singleSessionCache = new Map();
function loadSessionOnce(sessionId) {
    if(!singleSessionCache.has(sessionId)) {
        const promise = db.collection('sessions').doc(sessionId).get()
            .then(snapshot => snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null);
        promise.catch(() => {
            if(singleSessionCache.get(sessionId) === promise) singleSessionCache.delete(sessionId);
        });
        singleSessionCache.set(sessionId, promise);
    }
    return singleSessionCache.get(sessionId);
}

// Séances attribuées vues par un coach : toutes celles à faire + celles terminées depuis moins de
// ASSIGNMENT_RECENT_DAYS jours + les siennes. L'historique plus ancien d'un athlète est chargé à la demande
// (« Voir plus ancien », calendrier ou cycles qui en ont besoin). Un athlète charge toujours tout le sien.
const ASSIGNMENT_RECENT_DAYS = 14;
let assignmentsWindowStart = 0; // 0 = liste complète (athlète, ou index Firestore manquant)
let assignmentSources = {};     // listes reçues en temps réel, par écoute
const olderAssignmentsById = new Map();
const fullAssignmentHistory = new Map(); // id de l'athlète → chargement en cours ou fait
const fullAssignmentHistoryLoaded = new Set();

function rebuildClubAssignments() {
    const byId = new Map(olderAssignmentsById);
    Object.values(assignmentSources).forEach(list => list.forEach(assignment => byId.set(assignment.id, assignment)));
    clubAssignments = [...byId.values()];
}

function isAssignmentHistoryComplete(athleteId) {
    return !assignmentsWindowStart || !currentUser || athleteId === currentUser.id || fullAssignmentHistoryLoaded.has(athleteId);
}

function loadFullAssignmentHistory(athleteId) {
    if(isAssignmentHistoryComplete(athleteId)) return Promise.resolve();
    if(fullAssignmentHistory.has(athleteId)) return fullAssignmentHistory.get(athleteId);
    const generation = realtimeListenerGeneration;
    const windowStart = assignmentsWindowStart;
    const promise = db.collection('assignments')
        .where('clubId', '==', currentUser.clubId)
        .where('athleteId', '==', athleteId)
        .get()
        .then(snapshot => {
            if(generation !== realtimeListenerGeneration) return;
            // Seules les séances terminées avant la période récente sont gardées ici : les autres
            // sont déjà suivies en temps réel
            snapshot.docs.forEach(doc => {
                const data = doc.data();
                const recent = typeof data.doneAt === 'number' && data.doneAt >= windowStart;
                if(data.isDone && !recent) olderAssignmentsById.set(doc.id, { id: doc.id, ...data });
            });
            fullAssignmentHistoryLoaded.add(athleteId);
            rebuildClubAssignments();
        });
    promise.catch(() => {
        if(fullAssignmentHistory.get(athleteId) === promise) fullAssignmentHistory.delete(athleteId);
    });
    fullAssignmentHistory.set(athleteId, promise);
    return promise;
}

const reportedRealtimeErrors = new Set();
let sessionAccessSyncFailedGeneration = null;

function stopRealtimeListeners() {
    realtimeListenerGeneration++;
    listeners.forEach(unsubscribe => unsubscribe());
    listeners = [];
}

function handleRealtimeListenerError(label, generation, error) {
    if(generation !== realtimeListenerGeneration || !auth.currentUser) return;
    console.error(`Erreur de synchronisation ${label}:`, error);
    const errorKey = `${generation}:${error.code || error.name || 'unknown'}`;
    if(reportedRealtimeErrors.has(errorKey)) return;
    reportedRealtimeErrors.add(errorKey);

    const reason = error.code === 'permission-denied' && label === "les accès aux séances attribuées"
        ? "Firebase a refusé la synchronisation des anciennes attributions. Vérifiez que les règles Firestore publiées correspondent à cette version du site."
        : error.code === 'permission-denied'
            ? "Firebase a refusé l'accès. Vérifiez que les règles Firestore publiées correspondent à cette version du site."
        : error.message;
    alert(`La synchronisation de ${label} a rencontré une erreur : ${reason} Les détails sont disponibles dans la console du navigateur.`);
}

async function loadAssignedAthleteSessions(assignments, clubId, generation) {
    if(!currentUser || originalParentUser || hasCoachRights(currentUser, clubId)) return;
    const loadedIds = new Set(clubSessions.map(session => session.id));
    const missingIds = [...new Set(assignments
        .filter(assignment => assignment.athleteId === currentUser.id && !assignment.sessionSnapshot)
        .map(assignment => assignment.sessionId)
        .filter(sessionId => sessionId && !loadedIds.has(sessionId)))];
    if(missingIds.length === 0) return;

    try {
        const sessions = await Promise.all(missingIds.map(loadSessionOnce));
        if(generation !== realtimeListenerGeneration || !auth.currentUser) return;
        const byId = new Map(clubSessions.map(session => [session.id, session]));
        sessions.filter(session => session && session.clubId === clubId)
            .forEach(session => byId.set(session.id, session));
        clubSessions = [...byId.values()];
        scheduleRefreshCurrentTab();
    } catch(error) {
        handleRealtimeListenerError("les détails de vos séances attribuées", generation, error);
    }
}

async function syncAssignedSessionAccess(assignments, clubId, generation) {
    if(!currentUser || !hasCoachRights(currentUser, clubId) ||
        sessionAccessSyncFailedGeneration === generation) return;
    const athletesBySession = new Map();
    const assignmentsBySession = new Map();
    assignments.filter(assignment =>
        assignment.clubId === clubId && assignment.sessionId && assignment.athleteId
    ).forEach(assignment => {
        if(!athletesBySession.has(assignment.sessionId)) athletesBySession.set(assignment.sessionId, new Set());
        athletesBySession.get(assignment.sessionId).add(assignment.athleteId);
        if(!assignmentsBySession.has(assignment.sessionId)) assignmentsBySession.set(assignment.sessionId, []);
        assignmentsBySession.get(assignment.sessionId).push(assignment);
    });

    const loadedSessionIds = new Set(clubSessions.map(session => session.id));
    const getSyncSignature = sessionId => [...athletesBySession.get(sessionId)].sort().join(',') + '|' +
        assignmentsBySession.get(sessionId).filter(assignment => !assignment.sessionSnapshot).length;
    const sessionsToSync = [...athletesBySession.entries()].filter(([sessionId]) => {
        if(!isClubManager(currentUser, clubId) && !loadedSessionIds.has(sessionId)) return false;
        const key = `${clubId}:${sessionId}`;
        if(sessionAccessSyncInFlight.has(key)) return false;
        // Séance absente de la liste (supprimée) déjà vérifiée avec les mêmes attributions : rien à relire
        if(!loadedSessionIds.has(sessionId) && sessionAccessSyncDone.get(key) === getSyncSignature(sessionId)) return false;
        sessionAccessSyncInFlight.add(key);
        return true;
    });
    if(sessionsToSync.length === 0) return;

    try {
        const snapshots = await Promise.all(sessionsToSync.map(async ([sessionId]) => {
            const cachedSession = clubSessions.find(session => session.id === sessionId);
            if(cachedSession) return { ref: db.collection('sessions').doc(sessionId), data: cachedSession };
            const data = await loadSessionOnce(sessionId);
            return data ? { ref: db.collection('sessions').doc(sessionId), data } : null;
        }));
        if(generation !== realtimeListenerGeneration || !auth.currentUser) return;

        const updates = snapshots.map((session, index) => {
            if(!session || session.data.clubId !== clubId) return null;
            const [sessionId, athleteIds] = sessionsToSync[index];
            const existingIds = new Set(session.data.assignedAthleteIds || []);
            const missingIds = [...athleteIds].filter(athleteId => !existingIds.has(athleteId));
            return { key: `${clubId}:${sessionId}`, ref: session.ref, missingIds, data: session.data };
        }).filter(Boolean);

        for(const update of updates) {
            const writes = [];
            if(update.missingIds.length) {
                writes.push({ ref: update.ref, data: {
                    assignedAthleteIds: firebase.firestore.FieldValue.arrayUnion(...update.missingIds)
                }});
            }
            const missingSnapshots = assignmentsBySession.get(update.data.id)
                .filter(assignment => !assignment.sessionSnapshot);
            if(missingSnapshots.length) {
                const sessionSnapshot = await createAssignedSessionSnapshot(update.data);
                missingSnapshots.forEach(assignment => {
                    writes.push({
                        ref: db.collection('assignments').doc(assignment.id),
                        data: { sessionSnapshot }
                    });
                });
            }

            for(let index = 0; index < writes.length; index += 450) {
                const batch = db.batch();
                writes.slice(index, index + 450).forEach(write => batch.update(write.ref, write.data));
                await batch.commit();
            }
        }
        if(generation === realtimeListenerGeneration) {
            sessionsToSync.forEach(([sessionId]) => {
                if(!loadedSessionIds.has(sessionId)) sessionAccessSyncDone.set(`${clubId}:${sessionId}`, getSyncSignature(sessionId));
            });
        }
    } catch(error) {
        if(error.code === 'permission-denied') {
            sessionAccessSyncFailedGeneration = generation;
        }
        handleRealtimeListenerError("les accès aux séances attribuées", generation, error);
    } finally {
        sessionsToSync.forEach(([sessionId]) => sessionAccessSyncInFlight.delete(`${clubId}:${sessionId}`));
    }
}

function startRealtimeListeners(clubId) {
    stopRealtimeListeners();
    const listenerGeneration = realtimeListenerGeneration;
    reportedRealtimeErrors.clear();
    sessionAccessSyncFailedGeneration = null;
    sessionAccessSyncDone.clear();
    singleSessionCache.clear();
    memberPrivateDataCache.clear();
    // Bibliothèque commune : chargée seulement à l'ouverture de son onglet (ensureGlobalLibraryListener)
    globalLibraryEntries = [];
    globalLibraryReady = null;
    globalLibraryLoaded = false;
    clubMembers = [];
    clubBlocks = [];
    clubSessions = [];
    clubAssignments = [];
    assignmentsWindowStart = 0;
    assignmentSources = {};
    olderAssignmentsById.clear();
    fullAssignmentHistory.clear();
    fullAssignmentHistoryLoaded.clear();
    clubMessages = [];
    clubNotifications = [];
    clubRoleRequests = [];

    if(!clubId) {
        clubMembers = [];
        refreshCurrentTab();
        return;
    }

    let directoryMembers = [];
    let multiClubMembers = [];
    let fullMembersLoaded = false; // coach : fiches complètes des membres reçues
    let managerSessions = [];
    let coachSessions = [];
    let sharedSessions = [];
    const updateClubSessions = () => {
        if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
        const sessionsById = new Map([...managerSessions, ...coachSessions, ...sharedSessions].map(session => [session.id, session]));
        clubSessions = [...sessionsById.values()];
        scheduleRefreshCurrentTab();
        syncAssignedSessionAccess(clubAssignments, clubId, listenerGeneration);
    };
    const updateClubMembers = () => {
        if(listenerGeneration !== realtimeListenerGeneration || !currentUser || !auth.currentUser) return;
        // Coach : un membre présent seulement dans l'annuaire est un compte à l'ancien format qui ne s'est pas
        // reconnecté depuis (sa fiche passe au nouveau format à sa prochaine connexion). Il reste masqué jusque-là :
        // sans sa fiche complète, son profil et son calendrier seraient vides (et une note l'effacerait).
        const fullIds = new Set(multiClubMembers.map(member => member.id));
        const directory = fullMembersLoaded ? directoryMembers.filter(member => fullIds.has(member.id)) : directoryMembers;
        const membersById = new Map(directory.map(member => [member.id, member]));
        multiClubMembers.forEach(member => {
            membersById.set(member.id, { ...membersById.get(member.id), ...member });
        });
        if(currentUser && isCurrentUserMemberOfClub(clubId)) {
            membersById.set(currentUser.id, { ...membersById.get(currentUser.id), ...currentUser });
        }
        clubMembers = [...membersById.values()];
        const updatedMe = clubMembers.find(u => u.id === currentUser.id);
        if(updatedMe && !originalParentUser) {
            currentUser = {
                ...currentUser,
                ...updatedMe,
                email: currentUser.email,
                dob: currentUser.dob,
                profile: currentUser.profile
            };
            const currentMemberIndex = clubMembers.findIndex(member => member.id === currentUser.id);
            clubMembers[currentMemberIndex] = currentUser;
        }
        scheduleRefreshCurrentTab();
    };

    let directoryLoaded = false;
    listeners.push(db.collection('clubs').doc(clubId).collection('members').onSnapshot(snap => {
        if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
        directoryMembers = snap.docs.map(doc => ({ ...doc.data(), id: doc.id }));
        directoryLoaded = true;
        updateClubMembers();
    }, error => handleRealtimeListenerError("les membres du club", listenerGeneration, error)));

    if(hasCoachRights(currentUser, clubId)) {
        // Fiches privées (e-mail, naissance, profil) : lues une fois par membre pendant la connexion, puis relues
        // seulement quand la fiche de CE membre change. Avant, tout le club était relu à chaque changement.
        let hydrationRun = 0;
        const getCachedPrivateData = (memberId, signature) => {
            const cached = memberPrivateDataCache.get(memberId);
            if(cached && cached.signature === signature) return { promise: cached.promise, fresh: false };
            const entry = { signature, promise: loadPrivateProfile(memberId) };
            entry.promise.catch(() => {
                if(memberPrivateDataCache.get(memberId) === entry) memberPrivateDataCache.delete(memberId);
            });
            memberPrivateDataCache.set(memberId, entry);
            return { promise: entry.promise, fresh: true };
        };
        const hydrateMembers = async documents => {
            const run = ++hydrationRun;
            // Gérants du club : lus une fois pour toute la liste (avant : une fois par membre)
            let managerIdsPromise = null;
            const getManagerIds = () => managerIdsPromise || (managerIdsPromise = db.collection('clubs').doc(clubId).get()
                .then(snapshot => snapshot.exists ? (snapshot.data().managerIds || []) : []));
            try {
                const members = await Promise.all(documents.map(async doc => {
                    const data = doc.data();
                    const member = { ...data, id: doc.id };
                    const legacyPrivateData = {};
                    ['email', 'dob', 'profile'].forEach(field => {
                        if(Object.prototype.hasOwnProperty.call(member, field)) {
                            legacyPrivateData[field] = member[field];
                        }
                    });
                    const { promise, fresh } = getCachedPrivateData(member.id, getMemberDocSignature(data));
                    const privateData = await promise;
                    const storedProfileAvatar = privateData && privateData.profile && privateData.profile.avatar ||
                        legacyPrivateData.profile && legacyPrivateData.profile.avatar;
                    // Copie en mémoire (relue seulement si la fiche du membre a changé), tenue à jour
                    // par savePrivateProfile pour les modifications faites pendant la session
                    if(privateData && privateData.profile) member.profile = privateData.profile;
                    else if(!member.profile) member.profile = getEmptyProfile();
                    member.email = privateData ? privateData.email : member.email;
                    member.dob = privateData ? privateData.dob : member.dob;
                    // Annuaire du club : vérifié seulement pour un membre nouveau ou modifié
                    if(fresh) {
                        await backfillClubDirectory(clubId, member, privateData ? null : legacyPrivateData, {
                            getManagerIds,
                            directoryEntry: directoryLoaded
                                ? (directoryMembers.find(entry => entry.id === member.id) || null)
                                : undefined
                        });
                    }
                    if(!member.avatar && storedProfileAvatar) member.avatar = storedProfileAvatar;
                    return member;
                }));
                // Une liste plus récente est peut-être déjà arrivée : on ne la remplace pas par celle-ci
                if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser || run !== hydrationRun) return;
                multiClubMembers = members;
                fullMembersLoaded = true;
                updateClubMembers();
            } catch(error) {
                handleRealtimeListenerError("les profils privés des membres", listenerGeneration, error);
            }
        };
        // Une seule recherche, par la liste des clubs (« clubIds ») : les comptes à l'ancien format (un seul
        // « clubId ») passent au nouveau format à leur connexion (voir migrateLegacyClubIds)
        listeners.push(db.collection('users').where('clubIds', 'array-contains', clubId).onSnapshot(
            snap => hydrateMembers(snap.docs),
            error => handleRealtimeListenerError("les membres du club", listenerGeneration, error)
        ));
    }

    if(canCreateSessions(currentUser, clubId)) {
        listeners.push(db.collection('blocks').where('clubId', '==', clubId).onSnapshot(snap => {
            if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
            clubBlocks = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            scheduleRefreshCurrentTab();
        }, error => handleRealtimeListenerError("les exercices du club", listenerGeneration, error)));
    }

    const sessionsCollection = db.collection('sessions');
    const handleSessionsSnapshot = (snap, source) => {
        if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
        const sessions = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        if(source === 'manager') managerSessions = sessions;
        else if(source === 'coach') coachSessions = sessions;
        else sharedSessions = sessions;
        updateClubSessions();
    };
    if(isClubManager(currentUser, clubId)) {
        listeners.push(sessionsCollection.where('clubId', '==', clubId).onSnapshot(
            snap => handleSessionsSnapshot(snap, 'manager'),
            error => handleRealtimeListenerError("les séances du club", listenerGeneration, error)
        ));
    } else if(canCreateSessions(currentUser, clubId)) {
        listeners.push(sessionsCollection.where('clubId', '==', clubId)
            .where('authorId', '==', currentUser.id).onSnapshot(
                snap => handleSessionsSnapshot(snap, 'coach'),
                error => handleRealtimeListenerError("vos séances", listenerGeneration, error)
            ));
        listeners.push(sessionsCollection.where('clubId', '==', clubId)
            .where('isShared', '==', true).onSnapshot(
                snap => handleSessionsSnapshot(snap, 'shared'),
                error => handleRealtimeListenerError("les séances partagées du club", listenerGeneration, error)
            ));
    } else {
        listeners.push(sessionsCollection.where('clubId', '==', clubId)
            .where('isShared', '==', true).onSnapshot(
                snap => handleSessionsSnapshot(snap, 'shared'),
                error => handleRealtimeListenerError("les séances partagées du club", listenerGeneration, error)
            ));
    }

    // École d'escalade (gérant : tous les cours ; encadrants : leurs cours) et cycles personnels
    startSchoolListeners(clubId, listenerGeneration);
    startOwnCyclesListener(listenerGeneration);

    const listenAssignments = (query, source, onError) => {
        listeners.push(query.onSnapshot(snap => {
            if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
            assignmentSources[source] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            rebuildClubAssignments();
            scheduleRefreshCurrentTab();
            loadAssignedAthleteSessions(clubAssignments, clubId, listenerGeneration);
            syncAssignedSessionAccess(clubAssignments, clubId, listenerGeneration);
        }, error => {
            if(onError && onError(error)) return;
            handleRealtimeListenerError("vos attributions de séances", listenerGeneration, error);
        }));
    };
    const clubAssignmentsQuery = db.collection('assignments').where('clubId', '==', clubId);
    if(!hasCoachRights(currentUser, clubId)) {
        listenAssignments(clubAssignmentsQuery.where('athleteId', '==', currentUser.id), 'all');
    } else {
        assignmentsWindowStart = Date.now() - ASSIGNMENT_RECENT_DAYS * 24 * 3600 * 1000;
        listenAssignments(clubAssignmentsQuery.where('isDone', '==', false), 'pending');
        listenAssignments(clubAssignmentsQuery.where('athleteId', '==', currentUser.id), 'own');
        listenAssignments(clubAssignmentsQuery.where('doneAt', '>=', assignmentsWindowStart), 'recent', error => {
            // Index Firestore (clubId + doneAt) pas encore créé : on revient au chargement complet d'avant
            if(error.code !== 'failed-precondition' || listenerGeneration !== realtimeListenerGeneration) return false;
            console.warn("Index Firestore manquant pour les séances récentes : chargement complet en attendant.", error);
            assignmentsWindowStart = 0;
            listenAssignments(clubAssignmentsQuery, 'all');
            return true;
        });
    }

    let sentMessages = [];
    let receivedMessages = [];
    const updateClubMessages = () => {
        if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
        const messagesById = new Map([...sentMessages, ...receivedMessages].map(message => [message.id, message]));
        clubMessages = [...messagesById.values()];
        if(document.getElementById('global-chat-panel').style.display === 'flex') {
            if(document.getElementById('chat-view-list').style.display === 'flex') showChatList();
            else loadMessages();
        }
    };
    listeners.push(db.collection('messages').where('clubId', '==', clubId)
        .where('senderId', '==', currentUser.id).onSnapshot(snap => {
            sentMessages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            updateClubMessages();
        }, error => handleRealtimeListenerError("vos messages envoyés", listenerGeneration, error)));
    listeners.push(db.collection('messages').where('clubId', '==', clubId)
        .where('receiverId', '==', currentUser.id).onSnapshot(snap => {
            receivedMessages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            updateClubMessages();
        }, error => handleRealtimeListenerError("vos messages reçus", listenerGeneration, error)));

    if(hasCoachRights(currentUser, clubId)) {
        listeners.push(db.collection('notifications').where('clubId', '==', clubId)
            .orderBy('timestamp', 'desc').limit(50).onSnapshot(snap => {
                if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
                clubNotifications = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                scheduleRefreshCurrentTab();
            }, error => handleRealtimeListenerError("les notifications du club", listenerGeneration, error)));
    }

    const roleRequestQuery = isClubManager(currentUser, clubId)
        ? db.collection('roleRequests').where('clubId', '==', clubId)
        : db.collection('roleRequests').where('requesterId', '==', currentUser.id);
    listeners.push(roleRequestQuery.onSnapshot(snap => {
        if(listenerGeneration !== realtimeListenerGeneration || !auth.currentUser) return;
        clubRoleRequests = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .filter(request => request.clubId === clubId);
        scheduleRefreshCurrentTab();
    }, error => {
        handleRealtimeListenerError("les demandes de rôle", listenerGeneration, error);
    }));
}

// Données reçues en temps réel : au démarrage, une dizaine d'écoutes répondent coup sur coup.
// On redessine l'écran une seule fois pour toutes (à la prochaine image affichée) au lieu d'une fois par réponse.
let refreshCurrentTabScheduled = false;
function scheduleRefreshCurrentTab() {
    if(refreshCurrentTabScheduled) return;
    refreshCurrentTabScheduled = true;
    const run = () => {
        refreshCurrentTabScheduled = false;
        if(currentUser && auth.currentUser) refreshCurrentTab();
    };
    if(typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
}

function refreshCurrentTab() {
    // Cloche du bandeau (et liste ouverte) toujours à jour
    if(currentUser) renderNotifications();
    if(document.getElementById('platform-admin-space').classList.contains('active')) return;
    if(document.getElementById('coach-dashboard-space').classList.contains('active')) renderCoachDashboard();
    if(document.getElementById('coach-athletes-space').classList.contains('active')) renderCoachAthletes();
    if(document.getElementById('athlete-sessions-space').classList.contains('active')) renderAthleteSessions();
    if(document.getElementById('athlete-club-members-space').classList.contains('active')) renderAthleteClubMembers();
    if(document.getElementById('athlete-club-sessions-space').classList.contains('active')) renderAthleteClubSessions();
    if(document.getElementById('athlete-profile-space').classList.contains('active')) renderAthleteProfile();
    if(document.getElementById('settings-space').classList.contains('active')) renderSettings();
    if(document.getElementById('school-space').classList.contains('active')) renderSchool();
    const athleteProfileModal = document.getElementById('modal-view-athlete');
    if(athleteProfileModal && athleteProfileModal.style.display === 'flex' &&
       document.getElementById('coach-ath-view-historique').style.display !== 'none') {
        renderCoachAthleteHistory();
    }
    if(athleteProfileModal && athleteProfileModal.style.display === 'flex') refreshVisibleCalendars();
}

// La bibliothèque commune (séances de tous les clubs) n'est téléchargée que lorsqu'un encadrant
// ouvre son onglet ou y publie : elle grossit avec la plateforme et ne sert pas aux athlètes.
// Ensuite elle reste à jour en temps réel jusqu'à la déconnexion ou au changement de club.
let globalLibraryReady = null;
let globalLibraryLoaded = false;
function ensureGlobalLibraryListener() {
    if(globalLibraryReady) return globalLibraryReady;
    const generation = realtimeListenerGeneration;
    globalLibraryReady = new Promise(resolve => {
        listeners.push(db.collection('globalLibrary').onSnapshot(snap => {
            if(generation !== realtimeListenerGeneration || !auth.currentUser) return resolve();
            globalLibraryEntries = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            globalLibraryLoaded = true;
            resolve();
            scheduleRefreshCurrentTab();
        }, error => {
            resolve();
            if(generation !== realtimeListenerGeneration) return;
            globalLibraryLoaded = true; // affiche la liste (vide) plutôt qu'un chargement sans fin
            handleRealtimeListenerError("la bibliothèque globale", generation, error);
            scheduleRefreshCurrentTab();
        }));
    });
    return globalLibraryReady;
}

function getGlobalLibrarySessions() {
    return globalLibraryEntries
        .filter(entry => entry.kind === 'session' && Array.isArray(entry.blocks))
        .sort((a, b) => (b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0) -
                         (a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0));
}

function canManageGlobalLibraryEntry(entry) {
    return Boolean(currentUser && entry && (entry.authorId === currentUser.id || isPlatformAdmin()));
}

function toGlobalLibraryBlocks(blockSnapshots) {
    return blockSnapshots.slice(0, 100).map(block => ({
        category: String(block.category || '').slice(0, 80),
        title: String(block.title || '').slice(0, 200),
        description: String(block.description || '').slice(0, 5000),
        // Les photos restent réservées au club : la bibliothèque commune ne reprend que le texte mis en forme
        descriptionHtml: String(block.descriptionHtml || '').slice(0, BLOCK_DESCRIPTION_HTML_MAX),
        timing: getBlockTiming(block),
        duration: getBlockDurationInput(block) || null,
        categories: getBlockCategories(block),
        restAfter: getRestSeconds(block.restAfter)
    }));
}

async function shareSession(id) {
    const destination = await showAppChoice("Où voulez-vous partager cette séance ?", [
        { label: 'Bibliothèque du Club', value: 'club' },
        { label: 'Bibliothèque (tous)', value: 'global' }
    ]);
    if(destination === 'club') return publishToClub(id);
    if(destination === 'global') return publishToGlobalLibrary(id);
}

async function publishToGlobalLibrary(id) {
    const session = clubSessions.find(item => item.id === id && item.authorId === currentUser.id && !item.archived);
    if(!session || !hasCoachRights()) return alert("Seul le coach propriétaire peut partager cette séance dans la bibliothèque.");
    await ensureGlobalLibraryListener();
    const alreadyShared = globalLibraryEntries.some(entry => entry.authorId === currentUser.id && entry.sourceSessionId === session.id);
    if(alreadyShared && !await showAppConfirm("Cette séance est déjà dans la bibliothèque commune. La publier à nouveau ?")) return;
    try {
        const blockSnapshots = await getClubSessionBlockSnapshots(session);
        await db.collection('globalLibrary').add({
            kind: 'session',
            name: String(session.name || 'Séance').slice(0, 120),
            blocks: toGlobalLibraryBlocks(blockSnapshots),
            sourceSessionId: session.id,
            authorId: currentUser.id,
            authorName: String(currentUser.username || 'Coach').slice(0, 120),
            clubName: String(getMyClubObj().name || '').slice(0, 120),
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        setSessionLibraryTab('global');
    } catch(error) {
        console.error("Erreur de partage dans la bibliothèque commune :", error);
        alert("Impossible de partager cette séance : " + error.message);
    }
}

async function importGlobalLibrarySession(entryId) {
    const entry = globalLibraryEntries.find(item => item.id === entryId);
    if(!entry) return alert("Cette séance n'est plus disponible.");
    if(!canCreateSessions()) return alert("Seuls les encadrants peuvent importer une séance.");
    try {
        const stamp = Date.now();
        const batch = db.batch();
        const blockIds = (entry.blocks || []).map((block, index) => {
            const blockId = `blk_${stamp}_${index}`;
            batch.set(db.collection('blocks').doc(blockId), {
                id: blockId,
                title: block.title || 'Exercice',
                category: block.category || 'Autre',
                ...getBlockContentFields(block, { withPhotos: false }),
                clubId: currentUser.clubId,
                userId: currentUser.id,
                authorId: currentUser.id
            });
            return blockId;
        });
        const newSession = {
            id: 'sess_' + stamp,
            name: makeUniqueSessionName(entry.name || 'Séance importée', '', false),
            blocks: blockIds,
            blockRests: (entry.blocks || []).map(block => getRestSeconds(block.restAfter)),
            clubId: currentUser.clubId,
            authorId: currentUser.id,
            isShared: false,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        batch.set(db.collection('sessions').doc(newSession.id), newSession);
        addSessionCreationUsageEvent(batch, newSession);
        await batch.commit();
        setSessionLibraryTab('personal');
    } catch(error) {
        console.error("Erreur d'import depuis la bibliothèque commune :", error);
        alert("Impossible d'importer cette séance : " + error.message);
    }
}

async function deleteGlobalLibraryEntry(entryId) {
    const entry = globalLibraryEntries.find(item => item.id === entryId);
    if(!entry) return;
    if(!canManageGlobalLibraryEntry(entry)) return alert("Seuls l'auteur de la séance et les administrateurs peuvent la retirer.");
    if(!await showAppConfirm('Retirer cette séance de la bibliothèque commune ?')) return;
    try {
        await db.collection('globalLibrary').doc(entryId).delete();
    } catch(error) {
        console.error("Erreur de suppression de la bibliothèque commune :", error);
        alert("Impossible de retirer cette séance : " + error.message);
    }
}

async function editGlobalLibraryEntry(entryId) {
    const entry = globalLibraryEntries.find(item => item.id === entryId);
    if(!entry) return alert("Cette séance n'est plus disponible.");
    if(!canManageGlobalLibraryEntry(entry)) return alert("Seuls l'auteur de la séance et les administrateurs peuvent la modifier.");

    const sourceSession = entry.authorId === currentUser.id
        ? clubSessions.find(session => session.id === entry.sourceSessionId && !session.archived)
        : null;
    const choices = [{ label: 'Renommer', value: 'rename' }];
    if(sourceSession) choices.push({ label: 'Mettre à jour depuis ma séance', value: 'sync' });
    const action = choices.length === 1 ? 'rename' : await showAppChoice(`Modifier « ${entry.name || 'Séance'} »`, choices);
    if(!action) return;

    try {
        const ref = db.collection('globalLibrary').doc(entryId);
        if(action === 'rename') {
            const name = await showAppPrompt('Nouveau nom de la séance :', entry.name || '');
            if(name === null) return;
            const trimmed = name.trim().slice(0, 120);
            if(!trimmed) return alert("Le nom ne peut pas être vide.");
            await ref.update({ name: trimmed });
        } else {
            if(!await showAppConfirm("Remplacer les exercices publiés par la version actuelle de votre séance « " + sourceSession.name + " » ?")) return;
            const blockSnapshots = await getClubSessionBlockSnapshots(sourceSession);
            await ref.update({
                name: String(sourceSession.name || entry.name || 'Séance').slice(0, 120),
                blocks: toGlobalLibraryBlocks(blockSnapshots)
            });
        }
    } catch(error) {
        console.error("Erreur de modification de la bibliothèque commune :", error);
        alert("Impossible de modifier cette séance : " + error.message);
    }
}

function toggleGlobalLibraryDetails(entryId) {
    const details = document.getElementById('global-lib-details-' + entryId);
    if(details) details.hidden = !details.hidden;
}

function renderGlobalLibrarySessions() {
    if(!globalLibraryLoaded) {
        ensureGlobalLibraryListener();
        return `<p style='color:var(--text-muted); grid-column:1/-1; padding:2rem; text-align:center;'>Chargement de la bibliothèque commune…</p>`;
    }
    let entries = getGlobalLibrarySessions();
    if(coachSessionSearch) {
        const query = coachSessionSearch.toLowerCase();
        entries = entries.filter(entry => `${entry.name || ''} ${entry.authorName || ''} ${entry.clubName || ''}`.toLowerCase().includes(query));
    }
    return entries.map(entry => {
        const safeId = escapeHtml(entry.id);
        const deleteButton = canManageGlobalLibraryEntry(entry)
            ? `<button class="btn-icon" title="Modifier" onclick="editGlobalLibraryEntry('${safeId}')">${uiIcon('edit')}</button><button class="btn-icon" title="Retirer de la bibliothèque" style="color:var(--danger);" onclick="deleteGlobalLibraryEntry('${safeId}')">${uiIcon('trash')}</button>`
            : '';
        const author = [entry.authorName, entry.clubName].filter(Boolean).map(escapeHtml).join(' · ');
        const blocksList = (entry.blocks || []).map(block =>
            `<li><strong>${escapeHtml(block.title || 'Exercice')}</strong>${block.category ? ` <span class="global-library-block-cat">${escapeHtml(block.category)}</span>` : ''}${block.description ? `<div class="global-library-block-desc">${renderBlockContent(block, { withPhotos: false })}</div>` : ''}</li>`
        ).join('');
        return `<div class="card">
                    <div class="card-header" style="align-items:flex-start;">
                        <div class="card-title" style="flex:1;">${escapeHtml(entry.name || 'Séance')}</div>
                        <div style="display:flex; gap:0.25rem;">${deleteButton}</div>
                    </div>
                    <p style="font-size:0.95rem; color:var(--text-muted); font-weight:600; margin-bottom:0.5rem; margin-top:0;">${(entry.blocks || []).length} exercices</p>
                    <p class="global-library-author">Publié par ${author || 'un coach'}</p>
                    <button class="btn-outline" style="width:100%; margin-bottom:0.75rem;" onclick="toggleGlobalLibraryDetails('${safeId}')">Voir les exercices</button>
                    <ol id="global-lib-details-${safeId}" class="global-library-blocks" hidden>${blocksList}</ol>
                    <button class="btn-primary" style="width:100%; margin-top:auto;" onclick="importGlobalLibrarySession('${safeId}')">Copier dans mes séances</button>
                </div>`;
    }).join('') || `<p style='color:var(--text-muted); grid-column:1/-1; padding:2rem; text-align:center;'>${coachSessionSearch ? 'Aucune séance ne correspond à votre recherche.' : 'La bibliothèque commune est encore vide. Partagez une de vos séances depuis « Mes Séances (Privées) ».'}</p>`;
}

function updateAdminPeriodMode() {
    if(!isPlatformAdmin()) return;
    const mode = document.getElementById('admin-period-mode').value;
    document.getElementById('admin-period-month').style.display = mode === 'month' ? '' : 'none';
    document.getElementById('admin-period-year').style.display = mode === 'year' ? '' : 'none';
    loadAdminMetrics();
}

function getAdminPeriodRange() {
    const mode = document.getElementById('admin-period-mode').value;
    if(mode === 'year') {
        const year = Number(document.getElementById('admin-period-year').value);
        if(!Number.isInteger(year) || year < 2020 || year > 2100) {
            throw new Error("Sélectionnez une année valide.");
        }
        return {
            mode,
            year,
            start: new Date(Date.UTC(year, 0, 1)),
            end: new Date(Date.UTC(year + 1, 0, 1))
        };
    }

    const value = document.getElementById('admin-period-month').value;
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    if(!match) throw new Error("Sélectionnez un mois valide.");
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    return {
        mode: 'month',
        year,
        month,
        start: new Date(Date.UTC(year, month, 1)),
        end: new Date(Date.UTC(year, month + 1, 1))
    };
}

async function getAdminUsageEvents(start, end) {
    const startTimestamp = firebase.firestore.Timestamp.fromDate(start);
    const endTimestamp = firebase.firestore.Timestamp.fromDate(end);
    const events = [];
    let query = db.collection('usageEvents')
        .where('occurredAt', '>=', startTimestamp)
        .where('occurredAt', '<', endTimestamp)
        .orderBy('occurredAt')
        .limit(1000);
    while(true) {
        const snapshot = await query.get();
        events.push(...snapshot.docs.map(doc => doc.data()));
        if(snapshot.docs.length < 1000) break;
        query = query.startAfter(snapshot.docs[snapshot.docs.length - 1]);
    }
    return events;
}

function renderAdminMetrics(period, events, recentEvents) {
    const clubsById = new Map(allClubs.map(club => [club.id, {
        name: club.name || 'Club sans nom',
        activeAccounts: new Set(),
        sessionsCreated: 0,
        sessionsCompleted: 0
    }]));
    const activeAccounts = new Set();
    const recentActiveAccounts = new Set();
    const trends = new Map();
    const bucketCount = period.mode === 'year' ? 12 : new Date(Date.UTC(period.year, period.month + 1, 0)).getUTCDate();
    const bucketLabels = period.mode === 'year'
        ? Array.from({ length: 12 }, (_, index) => new Date(Date.UTC(period.year, index, 1))
            .toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' }))
        : Array.from({ length: bucketCount }, (_, index) => String(index + 1));
    for(let index = 0; index < bucketCount; index++) {
        trends.set(index, { activeAccounts: new Set(), sessionsCreated: 0, sessionsCompleted: 0 });
    }

    const getEventBucket = event => {
        if(!event.occurredAt || typeof event.occurredAt.toDate !== 'function') return null;
        const date = event.occurredAt.toDate();
        return period.mode === 'year' ? date.getUTCMonth() : date.getUTCDate() - 1;
    };
    events.forEach(event => {
        const bucket = getEventBucket(event);
        const trend = trends.get(bucket);
        if(event.type === 'login' && event.actorId) {
            activeAccounts.add(event.actorId);
            if(trend) trend.activeAccounts.add(event.actorId);
            (event.clubIds || []).forEach(clubId => {
                if(clubsById.has(clubId)) clubsById.get(clubId).activeAccounts.add(event.actorId);
            });
        } else if(event.type === 'session_created') {
            if(clubsById.has(event.clubId)) clubsById.get(event.clubId).sessionsCreated++;
            if(trend) trend.sessionsCreated++;
        } else if(event.type === 'assignment_completed') {
            if(clubsById.has(event.clubId)) clubsById.get(event.clubId).sessionsCompleted++;
            if(trend) trend.sessionsCompleted++;
        }
    });
    recentEvents.forEach(event => {
        if(event.type === 'login' && event.actorId) recentActiveAccounts.add(event.actorId);
    });

    document.getElementById('admin-metrics-cards').innerHTML = `
        <article class="admin-metric-card"><span>Comptes actifs sur la période</span><strong>${activeAccounts.size}</strong></article>
        <article class="admin-metric-card"><span>Séances créées sur la période</span><strong>${events.filter(event => event.type === 'session_created').length}</strong></article>
        <article class="admin-metric-card"><span>Séances réalisées sur la période</span><strong>${events.filter(event => event.type === 'assignment_completed').length}</strong></article>
        <article class="admin-metric-card"><span>Comptes actifs sur 14 jours</span><strong>${recentActiveAccounts.size}</strong></article>
    `;

    const rows = [...clubsById.entries()].sort((first, second) =>
        first[1].name.localeCompare(second[1].name, 'fr')
    );
    document.getElementById('admin-clubs-table-body').innerHTML = rows.map(([clubId, metrics]) => `
        <tr>
            <th scope="row">${escapeHtml(metrics.name)}</th>
            <td>${metrics.activeAccounts.size}</td>
            <td>${metrics.sessionsCreated}</td>
            <td>${metrics.sessionsCompleted}</td>
        </tr>
    `).join('') || '<tr><td colspan="4">Aucun club disponible.</td></tr>';

    document.getElementById('admin-chart-title').textContent = period.mode === 'year'
        ? `Évolution mensuelle — ${period.year}`
        : `Évolution quotidienne — ${period.year}-${String(period.month + 1).padStart(2, '0')}`;
    if(adminUsageChart) adminUsageChart.destroy();
    adminUsageChart = null;
    const canvas = document.getElementById('admin-usage-chart');
    if(typeof Chart === 'undefined') {
        // Chart.js est chargé à la demande : on redessine une fois arrivé
        loadChartJs()
            .then(() => renderAdminMetrics(period, events, recentEvents))
            .catch(error => console.warn("Graphique indisponible :", error));
        return;
    }
    adminUsageChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: bucketLabels,
            datasets: [
                { label: 'Comptes actifs', data: [...trends.values()].map(item => item.activeAccounts.size), borderColor: '#5B9BFF', backgroundColor: 'rgba(91, 155, 255, 0.12)', tension: 0.25 },
                { label: 'Séances créées', data: [...trends.values()].map(item => item.sessionsCreated), borderColor: '#FFA94D', backgroundColor: 'rgba(255, 169, 77, 0.12)', tension: 0.25 },
                { label: 'Séances réalisées', data: [...trends.values()].map(item => item.sessionsCompleted), borderColor: '#2EE6A6', backgroundColor: 'rgba(46, 230, 166, 0.12)', tension: 0.25 }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
        }
    });
}

async function loadAdminMetrics() {
    if(!isPlatformAdmin()) return;
    const generation = ++adminMetricsGeneration;
    const status = document.getElementById('admin-metrics-status');
    const refreshButton = document.getElementById('admin-refresh');
    status.textContent = "Chargement des statistiques…";
    refreshButton.disabled = true;
    try {
        const period = getAdminPeriodRange();
        const recentStart = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
        const recentEnd = new Date();
        const [clubsSnapshot, events] = await Promise.all([
            db.collection('clubs').get(),
            getAdminUsageEvents(period.start, period.end)
        ]);
        const recentEvents = period.start <= recentStart && period.end >= recentEnd
            ? events.filter(event => event.occurredAt.toDate() >= recentStart)
            : await getAdminUsageEvents(recentStart, recentEnd);
        if(generation !== adminMetricsGeneration || !isPlatformAdmin()) return;
        allClubs = clubsSnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
        renderAdminClubSelect();
        renderAdminMetrics(period, events, recentEvents);
        status.textContent = `${events.length} événements agrégés chargés. Historique suivi à partir du déploiement.` +
            (typeof Chart === 'undefined' ? " Le graphique est indisponible (bibliothèque non chargée)." : '');
    } catch(error) {
        if(generation !== adminMetricsGeneration) return;
        console.error("Erreur de chargement des statistiques administrateur:", error);
        status.textContent = `Impossible de charger les statistiques : ${error.message}`;
    } finally {
        if(generation === adminMetricsGeneration) refreshButton.disabled = false;
    }
}

function renderAdminClubSelect() {
    const select = document.getElementById('admin-club-select');
    if(!select) return;
    const previousValue = select.value;
    select.replaceChildren(new Option('Choisir un club', ''));
    [...allClubs].sort((first, second) => (first.name || '').localeCompare(second.name || '', 'fr'))
        .forEach(club => select.add(new Option(club.name || 'Club sans nom', club.id)));
    if(allClubs.some(club => club.id === previousValue)) select.value = previousValue;
}

function openAdminManagedClub() {
    if(!isPlatformAdmin() || !currentUser || adminManagedClubId) return;
    const clubId = document.getElementById('admin-club-select').value;
    if(!allClubs.some(club => club.id === clubId)) return alert('Sélectionnez un club valide.');
    adminReturnClubId = currentUser.clubId || null;
    adminManagedClubId = clubId;
    currentUser = { ...currentUser, clubId };
    startRealtimeListeners(clubId);
    showApp();
}

function leaveAdminManagedClub() {
    if(!adminManagedClubId || !currentUser) return;
    const returnClubId = adminReturnClubId;
    adminManagedClubId = null;
    adminReturnClubId = null;
    currentUser = { ...currentUser, clubId: returnClubId };
    startRealtimeListeners(returnClubId);
}

function updateAuthClubList() {
    const select = document.getElementById('reg-club');
    const currentVal = select.value;
    select.innerHTML = '<option value="">-- Choisir un club --</option>';
    allClubs.forEach(c => select.innerHTML += `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`);
    select.innerHTML += `<option value="_new_" style="font-weight:700; color:var(--ffme-blue-dark);">Créer un nouveau club…</option>`;
    if(currentVal) select.value = currentVal;
    enhanceClubSelect(select);
}

// === SÉLECTEUR DE CLUB AVEC PHOTOS ===
// Remplace visuellement un <select> de clubs par une liste avec la photo de chaque club.
// Le <select> d'origine reste la source de vérité (caché) : son événement « change » est déclenché à chaque choix.
function getClubPickerAvatarHtml(value) {
    if(value === '_new_') return '<span class="club-picker-avatar club-picker-avatar-new" aria-hidden="true">' + uiIcon('plus') + '</span>';
    const club = allClubs.find(item => item.id === value);
    if(!club) return '<span class="club-picker-avatar club-picker-avatar-empty" aria-hidden="true"></span>';
    if(club.avatar) return `<img class="club-picker-avatar" src="${escapeHtml(club.avatar)}" alt="">`;
    return `<span class="club-picker-avatar" aria-hidden="true">${escapeHtml((club.name || '?').charAt(0).toUpperCase())}</span>`;
}

function getClubPickerLabel(option) {
    // Retire les symboles décoratifs en tête (« ➕ », « ＋ »…) : l'avatar les remplace
    return option.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

function enhanceClubSelect(select) {
    if(!select) return;
    let picker = select.nextElementSibling;
    if(!picker || !picker.classList.contains('club-picker')) {
        picker = document.createElement('div');
        picker.className = 'club-picker';
        select.insertAdjacentElement('afterend', picker);
    }
    select.classList.add('club-picker-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const options = [...select.options];
    const selected = options.find(option => option.value === select.value) || options[0];
    const placeholder = selected && selected.value ? getClubPickerLabel(selected) : (options[0] ? getClubPickerLabel(options[0]) : 'Choisir un club');
    const choices = options.filter(option => option.value);

    picker.innerHTML = `
        <button type="button" class="club-picker-toggle" aria-haspopup="listbox" aria-expanded="false">
            ${getClubPickerAvatarHtml(selected ? selected.value : '')}
            <span class="club-picker-label${selected && selected.value ? '' : ' is-placeholder'}">${escapeHtml(placeholder)}</span>
            <span class="club-picker-caret" aria-hidden="true">${uiIcon('chevron-down')}</span>
        </button>
        <div class="club-picker-list" role="listbox" hidden>
            ${choices.map(option => `
                <button type="button" role="option" class="club-picker-option${option.value === select.value ? ' selected' : ''}${option.value === '_new_' ? ' is-create' : ''}" aria-selected="${option.value === select.value}" data-value="${escapeHtml(option.value)}">
                    ${getClubPickerAvatarHtml(option.value)}
                    <span>${escapeHtml(getClubPickerLabel(option))}</span>
                </button>`).join('') || '<p class="club-picker-empty">Aucun club disponible.</p>'}
        </div>`;

    const toggle = picker.querySelector('.club-picker-toggle');
    const list = picker.querySelector('.club-picker-list');
    toggle.addEventListener('click', event => {
        event.stopPropagation();
        const willOpen = list.hidden;
        closeAllClubPickers();
        list.hidden = !willOpen;
        toggle.setAttribute('aria-expanded', String(willOpen));
        if(willOpen) {
            const current = list.querySelector('.club-picker-option.selected') || list.querySelector('.club-picker-option');
            if(current) current.focus();
        }
    });
    list.querySelectorAll('.club-picker-option').forEach(optionButton => {
        optionButton.addEventListener('click', event => {
            event.stopPropagation();
            select.value = optionButton.dataset.value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            enhanceClubSelect(select);
            const newToggle = picker.querySelector('.club-picker-toggle');
            if(newToggle) newToggle.focus();
        });
    });
}

function closeAllClubPickers() {
    document.querySelectorAll('.club-picker-list').forEach(list => {
        list.hidden = true;
        const toggle = list.parentElement && list.parentElement.querySelector('.club-picker-toggle');
        if(toggle) toggle.setAttribute('aria-expanded', 'false');
    });
}

document.addEventListener('click', event => {
    if(!event.target.closest || !event.target.closest('.club-picker')) closeAllClubPickers();
});
document.addEventListener('keydown', event => {
    if(event.key === 'Escape') closeAllClubPickers();
});


// === SÉLECTEURS « MAISON » (remplacent visuellement les menus déroulants natifs) ===
// Le <select> d'origine reste caché et sert de source de vérité : chaque choix met à jour sa valeur
// et déclenche son événement « change », donc les onchange="…" existants continuent de fonctionner.
// Après avoir modifié le <select> par le code (options ou valeur), il suffit de rappeler la fonction.

// Panneau qui s'ouvre sous un bouton, avec recherche facultative.
// options : { search, searchPlaceholder, placeholder, avatar(value), detail(value), keepPlaceholder, emptyText }
function enhanceSelect(select, options) {
    if(!select) return;
    if(options === undefined) options = select._pickerOptions || {};
    select._pickerOptions = options;
    let picker = select.nextElementSibling;
    if(!picker || !picker.classList.contains('ui-picker')) {
        picker = document.createElement('div');
        picker.className = 'club-picker ui-picker';
        select.insertAdjacentElement('afterend', picker);
    }
    select.classList.add('club-picker-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const all = [...select.options];
    const selected = options.keepPlaceholder ? null : all.find(option => option.value && option.value === select.value);
    const placeholder = options.placeholder || (all[0] && !all[0].value ? all[0].textContent.trim() : 'Choisir…');
    // allowEmpty : propose aussi la valeur vide (ex. « Aucune séance ») avec ce libellé
    const choices = all.filter(option => option.value || options.allowEmpty);
    const avatar = value => options.avatar ? options.avatar(value) : '';
    const detail = value => options.detail ? options.detail(value) : '';

    picker.innerHTML = `
        <button type="button" class="club-picker-toggle" aria-haspopup="listbox" aria-expanded="false"${select.disabled ? ' disabled' : ''}>
            ${selected ? avatar(selected.value) : (options.keepPlaceholder ? `<span class="ui-picker-lead">${uiIcon('plus')}</span>` : '')}
            <span class="club-picker-label${selected ? '' : ' is-placeholder'}">${escapeHtml(selected ? selected.textContent.trim() : (options.allowEmpty && !select.value ? options.allowEmpty : placeholder))}</span>
            <span class="club-picker-caret" aria-hidden="true">${uiIcon('chevron-down')}</span>
        </button>
        <div class="club-picker-list" role="listbox" hidden>
            ${options.search ? `<div class="ui-picker-search"><input type="search" class="form-control" placeholder="${escapeHtml(options.searchPlaceholder || 'Rechercher…')}" aria-label="${escapeHtml(options.searchPlaceholder || 'Rechercher')}"></div>` : ''}
            ${choices.map(option => {
                const extra = detail(option.value);
                return `<button type="button" role="option" class="club-picker-option${option.value === select.value && !options.keepPlaceholder ? ' selected' : ''}${option.value === '_new_' ? ' is-create' : ''}" aria-selected="${option.value === select.value}" data-value="${escapeHtml(option.value)}" data-search="${escapeHtml(option.textContent.trim().toLowerCase())}">
                    ${option.value === '_new_' ? `<span class="club-picker-avatar club-picker-avatar-new" aria-hidden="true">${uiIcon('plus')}</span>` : avatar(option.value)}
                    <span class="ui-picker-text"><span>${escapeHtml(option.value ? option.textContent.trim() : (options.allowEmpty || option.textContent.trim()))}</span>${extra ? `<small>${escapeHtml(extra)}</small>` : ''}</span>
                    ${option.value === select.value && !options.keepPlaceholder ? `<span class="ui-picker-check">${uiIcon('check')}</span>` : ''}
                </button>`;
            }).join('')}
            <p class="club-picker-empty"${choices.length ? ' hidden' : ''}>${escapeHtml(options.emptyText || 'Aucun choix disponible.')}</p>
        </div>`;

    const toggle = picker.querySelector('.club-picker-toggle');
    const list = picker.querySelector('.club-picker-list');
    const searchInput = picker.querySelector('.ui-picker-search input');
    toggle.addEventListener('click', event => {
        event.stopPropagation();
        const willOpen = list.hidden;
        closeAllClubPickers();
        list.hidden = !willOpen;
        toggle.setAttribute('aria-expanded', String(willOpen));
        if(willOpen) {
            if(searchInput) searchInput.focus();
            else {
                const current = list.querySelector('.club-picker-option.selected') || list.querySelector('.club-picker-option');
                if(current) current.focus();
            }
        }
    });
    list.addEventListener('click', event => event.stopPropagation());
    if(searchInput) {
        searchInput.addEventListener('input', () => {
            const query = searchInput.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            let visible = 0;
            list.querySelectorAll('.club-picker-option').forEach(button => {
                const text = button.dataset.search.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                const match = !query || text.includes(query);
                button.hidden = !match;
                if(match) visible++;
            });
            list.querySelector('.club-picker-empty').hidden = visible > 0;
        });
        searchInput.addEventListener('keydown', event => {
            if(event.key === 'Enter') {
                event.preventDefault();
                const first = [...list.querySelectorAll('.club-picker-option')].find(button => !button.hidden);
                if(first) first.click();
            }
        });
    }
    list.querySelectorAll('.club-picker-option').forEach(optionButton => {
        optionButton.addEventListener('click', event => {
            event.stopPropagation();
            select.value = optionButton.dataset.value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            enhanceSelect(select);
            const newToggle = picker.querySelector('.club-picker-toggle');
            if(newToggle) newToggle.focus();
        });
    });
}

// Choix affichés directement : boutons segmentés (variant « pills ») ou cartes (variant « cards »).
// options : { variant, label, detail(value), icon(value) }
function enhanceChoices(select, options) {
    if(!select) return;
    if(options === undefined) options = select._choiceOptions || {};
    select._choiceOptions = options;
    let group = select.nextElementSibling;
    if(!group || !group.classList.contains('choice-group')) {
        group = document.createElement('div');
        select.insertAdjacentElement('afterend', group);
    }
    group.className = `choice-group choice-${options.variant || 'pills'}${select.disabled ? ' is-disabled' : ''}`;
    group.setAttribute('role', 'radiogroup');
    if(options.label) group.setAttribute('aria-label', options.label);
    select.classList.add('club-picker-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const choices = [...select.options].filter(option => option.value !== '' && !option.hidden);
    group.innerHTML = choices.map(option => {
        const extra = options.detail ? options.detail(option.value) : '';
        const isSelected = option.value === select.value;
        return `<button type="button" role="radio" class="choice-option${isSelected ? ' selected' : ''}" aria-checked="${isSelected}" data-value="${escapeHtml(option.value)}"${select.disabled ? ' disabled' : ''}>
            ${options.icon ? options.icon(option.value) : ''}
            <span class="choice-label">${escapeHtml(option.textContent.trim())}</span>
            ${extra ? `<small class="choice-detail">${escapeHtml(extra)}</small>` : ''}
        </button>`;
    }).join('') || '<p class="club-picker-empty">Aucun choix disponible.</p>';
    group.querySelectorAll('.choice-option').forEach(button => {
        button.addEventListener('click', () => {
            if(select.disabled || select.value === button.dataset.value) return;
            select.value = button.dataset.value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            enhanceChoices(select);
        });
    });
}

// Pastille d'un membre (photo ou initiale) et pastille de couleur d'un thème, pour les sélecteurs
function memberPickerAvatar(userId) {
    const member = clubMembers.find(user => user.id === userId);
    if(member && member.avatar) return `<img class="club-picker-avatar" src="${escapeHtml(member.avatar)}" alt="">`;
    return `<span class="club-picker-avatar" aria-hidden="true">${escapeHtml(((member && member.username) || '?').charAt(0).toUpperCase())}</span>`;
}
function categoryPickerDot(category) {
    const color = getCategoryColor(category);
    return `<span class="ui-picker-dot" style="--cat-color:${color || 'var(--primary)'};" aria-hidden="true"></span>`;
}

const ROLE_DESCRIPTIONS = {
    athlete: 'Ses séances et son profil',
    initiateur: "Crée des séances, encadre l'école d'escalade",
    coach: 'Profils des membres, attribution des séances',
    entraineur: "Comme le coach, plus les cycles d'entraînement",
    gerant: "Gestion du club, des rôles et de l'école"
};
function enhanceRoleChoices(select) {
    if(!select) return;
    // Club « école seule » : les rôles d'entraînement (coach, entraîneur) ne sont pas proposés
    const training = isTrainingEnabled();
    [...select.options].forEach(option => {
        option.hidden = !training && ['coach', 'entraineur'].includes(option.value);
    });
    enhanceChoices(select, { variant: 'cards', label: 'Rôle', detail: role => ROLE_DESCRIPTIONS[role] || '' });
}

function renderFilterTags(containerId, categories, activeCategory, onSelect) {
    const container = document.getElementById(containerId);
    if(!container) return;
    container.replaceChildren();
    ['Toutes', ...categories].forEach(category => {
        const tag = document.createElement('button');
        tag.type = 'button';
        tag.className = `filter-tag${activeCategory === category ? ' active' : ''}`;
        tag.textContent = category;
        tag.addEventListener('click', () => onSelect(category));
        container.appendChild(tag);
    });
}

// === AUTHENTIFICATION ===
// Fenêtre « e-mail envoyé » avec le rappel de vérifier les spams bien en évidence
function showEmailSentDialog(message, title = 'Vérifiez vos e-mails') {
    alert(message, {
        title,
        icon: 'mail',
        note: "Vous ne trouvez pas l'e-mail ? Regardez dans vos spams / courriers indésirables : il arrive parfois là."
    });
}

// Case « voir le mot de passe » : affiche / masque un ou plusieurs champs (ids séparés par des virgules)
function togglePasswordVisibility(inputIds, checkbox) {
    const show = Boolean(checkbox && checkbox.checked);
    inputIds.split(',').forEach(id => {
        const input = document.getElementById(id.trim());
        if(input) input.type = show ? 'text' : 'password';
    });
}

function initAuthUI() {
    document.getElementById('app-content').style.display = 'none';
    document.getElementById('auth-screen').style.display = 'flex';
    updateAuthClubList();
}

function switchAuthTab(tab) {
    document.querySelectorAll('.auth-tab').forEach(el => el.classList.remove('active'));
    document.getElementById('form-login').style.display = tab === 'login' ? 'block' : 'none';
    document.getElementById('form-register').style.display = tab === 'register' ? 'block' : 'none';
    document.querySelector('.auth-tabs').children[tab==='login'?0:1].classList.add('active');
}
function checkNewClubAuth(s) { document.getElementById('reg-new-club-group').style.display = s.value === '_new_' ? 'block' : 'none'; }
function checkDobForParentCode() {
    const dobStr = document.getElementById('reg-dob').value; if(!dobStr) return;
    const age = (new Date() - new Date(dobStr)) / (1000*60*60*24*365.25);
    document.getElementById('reg-parent-code-group').style.display = age >= 18 ? 'block' : 'none';
}

async function register() {
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const passwordConfirm = document.getElementById('reg-password-confirm').value;
    const username = document.getElementById('reg-username').value.trim();
    const dob = document.getElementById('reg-dob').value;
    const role = 'athlete';
    let clubId = document.getElementById('reg-club').value;

    if (!email || !password || !passwordConfirm || !username || !dob) return alert("Veuillez remplir tous les champs.");
    if (password.length < 6) return alert("Le mot de passe doit contenir au moins 6 caractères.");
    if (password !== passwordConfirm) return alert("Les deux mots de passe ne correspondent pas. Vérifiez votre saisie.");
    
    let newClubName = '';
    let newClubCities = [];
    let newClubModules = { training: true, school: false };
    if (clubId === '_new_') {
        newClubName = document.getElementById('reg-new-club').value.trim();
        if (!newClubName) return alert("Nom du club requis.");
        newClubCities = document.getElementById('reg-new-club-cities').value
            .split(',').map(city => city.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 10);
        if (!newClubCities.length) return alert("Renseignez la ville du club.");
        newClubModules = {
            training: document.getElementById('reg-new-club-training').checked,
            school: document.getElementById('reg-new-club-school').checked
        };
        if (!newClubModules.training && !newClubModules.school) return alert("Cochez au moins une activité pour le club : entraînement ou école d'escalade.");
        clubId = 'club_' + Date.now();
    } else if (!clubId) return alert("Sélectionnez un club.");

    document.getElementById('loader-screen').style.display = 'flex';
    isRegistering = true; 
    let parentLinkFailed = false;

    try {
        const userCredential = await auth.createUserWithEmailAndPassword(email, password);
        const user = userCredential.user;

        const isCreatingClub = document.getElementById('reg-club').value === '_new_';
        if (isCreatingClub) {
            await db.collection('clubs').doc(clubId).set({
                id: clubId,
                name: newClubName,
                cities: newClubCities,
                modules: newClubModules,
                categories: defaultCategories,
                managerIds: [user.uid]
            });
        }

        const age = (new Date() - new Date(dob)) / (1000*60*60*24*365.25);

        const newUser = {
            id: user.uid,
            username,
            role,
            clubId,
            clubIds: [clubId],
            primaryClubId: clubId,
            clubRoles: { [clubId]: isCreatingClub ? 'gerant' : 'athlete' },
            avatar: null
        };
        
        const createBatch = db.batch();
        createBatch.set(db.collection('users').doc(newUser.id), newUser);
        createBatch.set(getPrivateProfileRef(newUser.id), { email, dob, profile: getEmptyProfile() });
        createBatch.set(getClubDirectoryRef(clubId, newUser.id), getDirectoryEntry(newUser, clubId));
        await createBatch.commit();
        if(age < 18) {
            currentUserParentCode = await ensureParentLinkCode(user.uid);
        }
        if(age >= 18) {
            const code = document.getElementById('reg-link-code').value.trim();
            if(code) {
                try {
                    await createParentChildLink(user.uid, code, clubId);
                } catch(error) {
                    console.error("Erreur de liaison du compte enfant pendant l'inscription:", error);
                    parentLinkFailed = true;
                }
            }
        }
        
        // Pseudo transmis à Firebase : le texte imposé du mail de confirmation commence par « Bonjour <pseudo> »
        try {
            await user.updateProfile({ displayName: username });
        } catch(error) {
            console.warn("Pseudo non transmis au mail de confirmation:", error);
        }
        await user.sendEmailVerification();
        await auth.signOut();
        isRegistering = false;
        
        document.getElementById('loader-screen').style.display = 'none';
        showEmailSentDialog(parentLinkFailed
            ? "Compte créé ! Un e-mail de vérification a été envoyé à " + email + ". Cliquez sur le lien avant de vous connecter.\n\nLa liaison du compte enfant a échoué : vous pourrez réessayer depuis les Paramètres après connexion."
            : "Compte créé ! Un e-mail de vérification a été envoyé à " + email + ". Cliquez sur le lien qu'il contient avant de vous connecter.", 'Compte créé');
        document.getElementById('reg-password').value = '';
        document.getElementById('reg-password-confirm').value = '';
        document.getElementById('login-email').value = email;
        switchAuthTab('login');
    } catch (error) {
        isRegistering = false; 
        document.getElementById('loader-screen').style.display = 'none';
        if (error.code === 'auth/email-already-in-use') alert("Cette adresse email est déjà utilisée.");
        else if (error.code === 'auth/weak-password') alert("Le mot de passe doit contenir au moins 6 caractères.");
        else alert("Erreur lors de l'inscription : " + error.message);
    }
}
async function login() {
    if(auth.currentUser) {
        await startAuthenticatedSession(auth.currentUser);
        return;
    }

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    if (!email || !password) return alert("Veuillez remplir tous les champs.");

    document.getElementById('loader-screen').style.display = 'flex';
    try {
        await auth.signInWithEmailAndPassword(email, password);
    } catch (error) {
        document.getElementById('loader-screen').style.display = 'none';
        const message = error.code === 'auth/network-request-failed'
            ? "Connexion Firebase impossible. Vérifiez votre accès internet, puis réessayez."
            : error.code === 'auth/too-many-requests'
                ? "Trop de tentatives. Patientez avant de réessayer."
                : "Email ou mot de passe incorrect.";
        alert(message);
    }
}

async function resetPassword() {
    const email = document.getElementById('login-email').value.trim();
    if (!email) return alert("Veuillez saisir votre adresse email dans le champ pour réinitialiser le mot de passe.");
    try {
        await auth.sendPasswordResetEmail(email);
        showEmailSentDialog("Un e-mail de réinitialisation a été envoyé à " + email + ". Suivez le lien qu'il contient pour choisir un nouveau mot de passe.", 'Mot de passe oublié');
    } catch (error) {
        alert("Erreur ou email introuvable.");
    }
}

async function logout() {
    stopRealtimeListeners();
    try {
        await auth.signOut();
        currentUser = null;
        adminManagedClubId = null;
        adminReturnClubId = null;
        originalParentUser = null;
        linkedChildIds = [];
        linkedParentIds = [];
        currentUserParentCode = null;
        initAuthUI();
    } catch(error) {
        console.error("Erreur de déconnexion:", error);
        if(currentUser && currentUser.clubId) startRealtimeListeners(currentUser.clubId);
        alert("Impossible de vous déconnecter : " + error.message);
    }
}

// === COMPTES LIES ===
// Menu du compte (photo / nom du bandeau) : comptes liés, puis déconnexion
// (sur téléphone, c'est le seul accès à la déconnexion : le bouton du bandeau y est masqué)
function toggleAccountMenu() {
    const dd = document.getElementById('account-dropdown');
    if(dd.style.display === 'block') { dd.style.display = 'none'; return; }
    let html = '';
    if(originalParentUser) html += `<button onclick="switchAccount('${escapeHtml(originalParentUser.id)}')">${uiIcon('undo')} Retour Parent (${escapeHtml(originalParentUser.username)})</button>`;
    linkedChildIds.forEach(cId => {
        const c = clubMembers.find(u=>u.id===cId);
        if(c && c.id !== currentUser.id) html += `<button onclick="switchAccount('${escapeHtml(c.id)}')">${uiIcon('switch')} Basculer vers ${escapeHtml(c.username)}</button>`;
    });
    html += `<button onclick="logout()">${uiIcon('logout')} Se déconnecter</button>`;
    dd.innerHTML = html; dd.style.display = 'block';
}
document.addEventListener('click', event => {
    const dd = document.getElementById('account-dropdown');
    if(!dd || dd.style.display !== 'block') return;
    if(!event.target.closest || !event.target.closest('.user-info')) dd.style.display = 'none';
});
async function switchAccount(targetId) {
    if(adminManagedClubId) leaveAdminManagedClub();
    const parentUser = originalParentUser || currentUser;
    if(targetId === parentUser.id) {
        if(!originalParentUser) return;
        currentUser = originalParentUser;
        originalParentUser = null;
        currentUserParentCode = parentLinkCodeCache.get(currentUser.id) || null;
    } else {
        if(!linkedChildIds.includes(targetId)) return alert("Ce compte n'est pas lié de manière vérifiée à votre compte.");
        const target = clubMembers.find(user => user.id === targetId);
        if(!target) return alert("Le compte enfant n'est pas disponible dans ce club.");
        const sharedClubId = getUserClubIds(parentUser).find(id => getUserClubIds(target).includes(id));
        if(!sharedClubId) return alert("Vous et cet enfant devez avoir au moins un club en commun.");
        originalParentUser = parentUser;
        currentUser = { ...target, clubId: getUserClubIds(parentUser).includes(parentUser.clubId) &&
            getUserClubIds(target).includes(parentUser.clubId) ? parentUser.clubId : sharedClubId };
        try {
            const privateData = await loadPrivateProfile(targetId);
            if(!privateData) throw new Error("Le profil privé de l'enfant n'est pas encore migré.");
            currentUser.email = privateData.email;
            currentUser.dob = privateData.dob;
            currentUser.profile = privateData.profile;
        } catch(error) {
            originalParentUser = null;
            currentUser = parentUser;
            console.error("Erreur de chargement du profil privé de l'enfant:", error);
            return alert("Impossible d'ouvrir le compte enfant : " + error.message);
        }
        currentUserParentCode = null;
    }
    document.getElementById('account-dropdown').style.display = 'none';
    startRealtimeListeners(currentUser.clubId || null);
    showApp();
}
function openLinkChildModal() { document.getElementById('input-link-child').value = ''; openModal('modal-link-child'); }
async function linkChildAccount() {
    const code = document.getElementById('input-link-child').value.trim().toUpperCase();
    if(originalParentUser || !auth.currentUser || auth.currentUser.uid !== currentUser.id) {
        return alert("Revenez au compte parent pour lier un enfant.");
    }
    if(!isValidParentLinkCode(code)) return alert("Saisissez le code privé de 10 caractères communiqué par l'enfant.");
    try {
        const childId = await createParentChildLink(currentUser.id, code, currentUser.clubId);
        if(!linkedChildIds.includes(childId)) linkedChildIds.push(childId);
        alert("Compte lié !");
        closeModal('modal-link-child');
        showApp();
    } catch(error) {
        console.error("Erreur de liaison du compte enfant:", error);
        const rulesHint = error.code === 'permission-denied'
            ? " Les règles Firestore doivent être publiées à jour pour activer la liaison parent-enfant."
            : "";
        alert("Impossible de lier le compte : " + error.message + rulesHint);
    }
}

// === NAVIGATION ===
// Bandeau supérieur : photo de profil (ou silhouette), pseudo et rôle
function renderHeaderUser() {
    const target = document.getElementById('header-user-info-text');
    if(!target || !currentUser) return;
    const avatar = currentUser.avatar || (currentUser.profile && currentUser.profile.avatar);
    const avatarHtml = avatar
        ? `<img class="header-avatar" src="${escapeHtml(avatar)}" alt="">`
        : `<span class="header-avatar header-avatar-placeholder" aria-hidden="true">${uiIcon('user')}</span>`;
    let userText = `${avatarHtml}<span class="header-user-name">${escapeHtml(currentUser.username)}</span> <span class="header-user-role">(${getRoleLabel(getClubRole())})</span>`;
    if(originalParentUser) userText += ` <span class="header-child-badge">Vue Enfant</span>`;
    target.innerHTML = userText;
    // Sur téléphone, seule la photo est visible : un anneau menthe signale la vue enfant
    const userBox = target.closest('.user-info');
    if(userBox) userBox.classList.toggle('is-child-view', Boolean(originalParentUser));
}

// Onglet ouvert, mémorisé pour la session du navigateur : une actualisation ramène au même endroit
const ACTIVE_TAB_STORAGE_KEY = 'ffme-active-tab';
function getSavedActiveTab() {
    try { return sessionStorage.getItem(ACTIVE_TAB_STORAGE_KEY); } catch(error) { return null; }
}
function saveActiveTab(tab) {
    try { sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, tab); } catch(error) { /* stockage indisponible */ }
}
// L'onglet n'est rouvert que s'il est accessible (bouton visible) avec le club et le rôle actuels
function canRestoreTab(tab) {
    if(!tab || !document.getElementById(tab + '-space')) return false;
    if(tab === 'settings') return true;
    if(tab === 'platform-admin') return isPlatformAdmin();
    const navButton = document.getElementById('nav-' + tab);
    return Boolean(navButton && navButton.style.display !== 'none' && getComputedStyle(navButton).display !== 'none');
}

function showApp() {
    const tabToRestore = getSavedActiveTab();
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('app-content').style.display = 'block';
    const adminNav = document.getElementById('nav-platform-admin');
    const chatButton = document.querySelector('.chat-btn-float');
    if(chatButton) chatButton.style.display = '';
    document.querySelectorAll('#main-nav button:not(#btn-logout)').forEach(button => button.style.display = '');
    // Après la réinitialisation ci-dessus : seul un administrateur de la plateforme voit ce bouton.
    adminNav.style.display = isPlatformAdmin() ? 'inline-block' : 'none';
    const activeRole = getClubRole();
    renderHeaderUser();
    
    const coachTabs = document.querySelectorAll('.coach-only');
    if (hasCoachRights()) {
        coachTabs.forEach(el => el.style.display = 'inline-block');
        document.querySelectorAll('.athlete-only').forEach(el => el.style.display = 'none');
        switchTab('athlete-sessions');
        updateCategorySelect();
    } else {
        coachTabs.forEach(el => el.style.display = 'none');
        document.querySelectorAll('.athlete-only').forEach(el => el.style.display = 'inline-block');
        // Initiateur : vue athlète + bibliothèque de séances (sans les profils des membres)
        if(canCreateSessions()) {
            const sessionsNav = document.getElementById('nav-coach-dashboard');
            if(sessionsNav) sessionsNav.style.display = 'inline-block';
            updateCategorySelect();
        }
        switchTab('athlete-sessions');
    }
    updateSchoolNavVisibility();
    if(!currentUser.clubId) switchTab('settings');
    else if(canRestoreTab(tabToRestore)) switchTab(tabToRestore);
    refreshPushState();
    handleChatDeepLink();
    const age = (new Date() - new Date(currentUser.dob)) / (1000*60*60*24*365.25);
    const btnLink = document.getElementById('btn-link-child');
    if(btnLink) btnLink.style.display = age >= 18 && !originalParentUser ? 'inline-block' : 'none';
}
function switchTab(tab) {
    if(tab === 'platform-admin' && !isPlatformAdmin()) return;
    if(adminManagedClubId && !['coach-dashboard', 'coach-athletes'].includes(tab)) {
        leaveAdminManagedClub();
    }
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('nav button').forEach(el => el.classList.remove('active'));
    const target = document.getElementById(tab + '-space');
    // Permet d'adapter l'écran à l'onglet (ex. pas de bulle de messagerie dans « Séances & blocs »)
    document.body.dataset.tab = tab;
    if(!target) return;
    target.classList.add('active');
    saveActiveTab(tab);
    // Premier passage sur cet onglet (ou nouveautés) : petit tutoriel (tutorials.js)
    if(typeof maybeShowTutorials === 'function') maybeShowTutorials();
    const navBtn = document.getElementById('nav-' + tab); if(navBtn) navBtn.classList.add('active');
    if(tab === 'platform-admin') {
        const now = new Date();
        if(!document.getElementById('admin-period-month').value) {
            document.getElementById('admin-period-month').value =
                `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        }
        if(!document.getElementById('admin-period-year').value) {
            document.getElementById('admin-period-year').value = String(now.getFullYear());
        }
        document.getElementById('admin-period-mode').value = 'month';
        document.getElementById('admin-period-month').style.display = '';
        document.getElementById('admin-period-year').style.display = 'none';
        loadAdminMetrics();
        return;
    }
    refreshCurrentTab();
}
function openModal(id) {
    document.getElementById(id).style.display = 'flex';
    document.body.classList.add('has-modal');
    if(id === 'modal-view-session') {
        // Pas de messagerie pendant la visualisation d'une séance
        document.body.classList.add('session-view-open');
        const chatPanel = document.getElementById('global-chat-panel');
        if(chatPanel) chatPanel.style.display = 'none';
    }
}
function closeModal(id) {
    document.getElementById(id).style.display = 'none';
    if(![...document.querySelectorAll('.modal-overlay')].some(overlay => overlay.style.display === 'flex')) {
        document.body.classList.remove('has-modal');
    }
    if(id === 'modal-view-session') {
        document.body.classList.remove('session-view-open');
        resetTimer();
        setChronoAvailable(false);
        // Une vidéo en cours de lecture ne doit pas continuer en fond (le son resterait audible)
        document.querySelectorAll('#modal-view-session video').forEach(player => player.pause());
        // Réponses du coach lues : l'accueil retire le rappel
        if(videoCommentsSeenChanged) {
            videoCommentsSeenChanged = false;
            refreshCurrentTab();
        }
    }
}

// === NOTIFICATIONS ===
async function pushNotification(text) {
    const notif = {
        id: 'notif_' + Date.now(),
        clubId: currentUser.clubId,
        createdBy: currentUser.id,
        text,
        date: new Date().toLocaleDateString('fr-FR', { hour: '2-digit', minute:'2-digit' }),
        timestamp: Date.now()
    };
    try {
        await db.collection('notifications').doc(notif.id).set(notif);
    } catch(error) {
        console.error("Erreur d'enregistrement de la notification:", error);
        alert("Impossible d'enregistrer la notification : " + error.message);
    }
}
// === NOTIFICATIONS ET NOUVEAUTÉS (cloche du bandeau) ===
// « Activité » : demandes de rôle et historique des notifications du club (encadrants).
// « Nouveautés » : le journal des changements de l'appli, pour tout le monde.
// À chaque mise en ligne qui change quelque chose pour les utilisateurs : ajouter une entrée EN TÊTE de PATCH_NOTES
// (id unique et croissant, ex. '2026-12-05'). Types : 'added' (ajout), 'changed' (modification), 'removed' (retrait).
const PATCH_NOTES = [
    {
        id: '2026-12-06b',
        date: '6 décembre 2026',
        title: 'Appli plus rapide et plus légère',
        changes: [
            { type: 'changed', text: "L'appli s'ouvre plus vite, surtout avec une connexion faible, et consomme moins de données." },
            { type: 'changed', text: "La bibliothèque commune se charge seulement quand vous ouvrez son onglet." },
            { type: 'changed', text: "Coachs : l'historique d'un athlète montre les 2 dernières semaines. Touchez « Voir plus ancien » pour afficher le reste." }
        ]
    },
    {
        id: '2026-12-06',
        date: '6 décembre 2026',
        title: 'Bandeau plus clair sur téléphone',
        changes: [
            { type: 'changed', text: "Sur téléphone, votre photo de profil est en haut à droite, à côté de la cloche et des paramètres. Plus rien ne se chevauche." },
            { type: 'changed', text: "Pour vous déconnecter sur téléphone : touchez votre photo de profil, puis « Se déconnecter »." },
            { type: 'changed', text: "Nouvel écran de chargement aux couleurs de Top Training." }
        ]
    },
    {
        id: '2026-12-04',
        date: '4 décembre 2026',
        title: 'Vidéos pour votre coach',
        changes: [
            { type: 'added', text: "Dans le bilan d'une séance, ajoutez jusqu'à 3 vidéos pour votre coach. Elles sont allégées automatiquement avant l'envoi et gardées 30 jours." },
            { type: 'added', text: "Les coachs regardent les vidéos dans le bilan de l'athlète et répondent par un commentaire sous chacune." },
            { type: 'added', text: "Accueil : les vidéos à regarder pour les coachs, et les réponses du coach pour les athlètes." }
        ]
    },
    {
        id: '2026-11-28',
        date: '28 novembre 2026',
        title: 'Bienvenue sur Top Training',
        changes: [
            { type: 'added', text: "Nouveau nom et nouveau look : Top Training, en bleu nuit et menthe." },
            { type: 'added', text: "Onglet « Accueil » : votre prochaine séance et votre semaine. Pour les encadrants, un tableau de bord : cours à préparer et suivi des groupes (séances à planifier pour chaque membre)." },
            { type: 'added', text: "Les encadrants qui grimpent aussi choisissent leur accueil : « Coach » ou « Grimpeur »." },
            { type: 'added', text: "Suivi des groupes sur l'accueil : cochez « Afficher le suivi sur l'accueil » dans « Gérer mes groupes »." },
            { type: 'added', text: "Cette cloche : l'historique des notifications et les nouveautés de l'appli." },
            { type: 'added', text: "Dans la vue d'un groupe : « Ajouter à l'écran d'accueil » pour suivre ses séances à planifier." },
            { type: 'changed', text: "Blocs : consignes en gras, italique, couleur ou autre police, et jusqu'à 4 photos par bloc." },
            { type: 'added', text: "Blocs chronométrés : séries, répétitions, temps d'effort et de repos, repos entre les séries. Le chrono de la séance est prêt à lancer." },
            { type: 'added', text: "Création de séance : choisissez le temps de repos entre deux blocs ; l'athlète le lance d'un geste." },
            { type: 'changed', text: "Faire une séance : exercice par exercice, avec la progression, les chiffres clés, l'effort de 1 à 10 en un toucher et « Exercice suivant »." },
            { type: 'changed', text: "Onglet « Séances & blocs » repensé : Séances ou Blocs, cartes plus lisibles avec la durée estimée, bouton « Créer »." },
            { type: 'added', text: "Nouvelle catégorie « Agrès », et un bloc peut maintenant avoir plusieurs catégories." },
            { type: 'added', text: "Intensité prévue (1 à 10) choisie par le coach pour chaque séance ; avec la durée estimée, elle s'affiche sur l'accueil de l'athlète." },
            { type: 'changed', text: "« Ma semaine » montre les jours où une séance est prévue, et passe en menthe quand elle est faite." },
            { type: 'changed', text: "Bilan de la séance : plaisir, difficulté et fatigue se notent de 1 à 10 d'un toucher." },
            { type: 'added', text: "Chaque bloc a maintenant une durée (estimée ou calculée avec le chrono) : la durée de la séance s'affiche toujours. Les anciens blocs sans durée sont signalés « Durée à compléter »." },
            { type: 'changed', text: "Toute l'appli aux couleurs Top Training : calendrier, école d'escalade, graphiques, badges et boutons." },
            { type: 'changed', text: "Le gérant du club peut supprimer un cours de l'école d'escalade." },
            { type: 'changed', text: "La messagerie passe aux couleurs de Top Training." },
            { type: 'removed', text: "Le mode clair : l'appli est désormais uniquement en mode sombre." },
            { type: 'removed', text: "Les boutons de création sur l'accueil : créez vos séances et blocs depuis l'onglet « Séances »." }
        ]
    }
];
const PATCH_NOTE_LABELS = { added: 'Ajout', changed: 'Modifié', removed: 'Retiré' };
let notificationCenterTab = 'news';

function getNotificationSeenKey(kind) {
    return `tt-${kind}-seen:${currentUser ? currentUser.id : ''}`;
}
function getNotificationSeen(kind) {
    try { return localStorage.getItem(getNotificationSeenKey(kind)) || ''; } catch(error) { return ''; }
}
function markNotificationSeen(kind, value) {
    try { localStorage.setItem(getNotificationSeenKey(kind), String(value)); } catch(error) { /* stockage indisponible */ }
}
function canSeeActivity() {
    return hasCoachRights() || isClubManager();
}
function getPendingRoleRequests() {
    return isClubManager() ? clubRoleRequests.filter(request => request.status === 'pending') : [];
}
function hasUnreadNews() {
    return Boolean(PATCH_NOTES.length && getNotificationSeen('news') < PATCH_NOTES[0].id);
}
function hasUnreadActivity() {
    if(!canSeeActivity()) return false;
    if(getPendingRoleRequests().length) return true;
    const seenAt = Number(getNotificationSeen('activity')) || 0;
    return clubNotifications.some(notification => Number(notification.timestamp) > seenAt);
}
function updateNotificationBell() {
    const dot = document.getElementById('notif-dot');
    if(!dot || !currentUser) return;
    const unread = hasUnreadNews() || hasUnreadActivity();
    dot.hidden = !unread;
    document.getElementById('nav-notifications').setAttribute('aria-label', unread ? 'Notifications et nouveautés (non lues)' : 'Notifications et nouveautés');
}

function renderNotifications() {
    const allList = document.getElementById('all-notifications-list');
    const requestHtml = getPendingRoleRequests().map(request => `
        <div class="notif-item role-request-item">
            <div><strong>Demande de rôle de ${escapeHtml(request.requesterName)}</strong><br>
                <span>${getRoleLabel(request.requestedRole)} · ${new Date(request.createdAt || Date.now()).toLocaleString('fr-FR')}</span>
            </div>
            <div class="club-membership-actions">
                <button class="btn-primary" onclick="resolveRoleRequest('${escapeHtml(request.id)}', 'approved')">Accorder</button>
                <button class="btn-outline" onclick="resolveRoleRequest('${escapeHtml(request.id)}', 'rejected')">Refuser</button>
            </div>
        </div>
    `).join('');
    const notificationsHtml = clubNotifications.map(n => `<div class="notif-item"><span class="notif-date">${escapeHtml(n.date)}</span> <span>${escapeHtml(n.text)}</span></div>`).join('');
    if(allList) allList.innerHTML = requestHtml + notificationsHtml || '<p class="home-muted">Aucune notification pour le moment.</p>';
    updateNotificationBell();
}

function renderPatchNotes() {
    const list = document.getElementById('patch-notes-list');
    if(!list) return;
    list.innerHTML = PATCH_NOTES.map(note => `
        <article class="patch-note">
            <div class="patch-note-head"><strong>${escapeHtml(note.title)}</strong><span>${escapeHtml(note.date)}</span></div>
            <ul>${note.changes.map(change => `<li><span class="patch-tag patch-tag-${escapeHtml(change.type)}">${escapeHtml(PATCH_NOTE_LABELS[change.type] || 'Info')}</span><span>${escapeHtml(change.text)}</span></li>`).join('')}</ul>
        </article>`).join('') || '<p class="home-muted">Aucune nouveauté pour le moment.</p>';
}

function setNotificationTab(tab) {
    notificationCenterTab = tab === 'activity' && canSeeActivity() ? 'activity' : 'news';
    const activity = notificationCenterTab === 'activity';
    document.getElementById('all-notifications-list').hidden = !activity;
    document.getElementById('patch-notes-list').hidden = activity;
    document.querySelectorAll('#notif-center-tabs button').forEach(button => {
        const selected = button.dataset.tab === notificationCenterTab;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
    if(activity) {
        renderNotifications();
        markNotificationSeen('activity', Date.now());
    } else {
        renderPatchNotes();
        if(PATCH_NOTES.length) markNotificationSeen('news', PATCH_NOTES[0].id);
    }
    updateNotificationBell();
}

function openNotificationCenter(tab) {
    const activityAllowed = canSeeActivity();
    document.getElementById('notif-center-tabs').hidden = !activityAllowed;
    const defaultTab = tab || (activityAllowed && (hasUnreadActivity() || !hasUnreadNews()) ? 'activity' : 'news');
    renderNotifications();
    setNotificationTab(defaultTab);
    openModal('modal-all-notifications');
}

// === COACH : DASHBOARD / BUILDER ===
function getMyClubObj() { return allClubs.find(c => c.id === currentUser.clubId) || { id: currentUser.clubId, name: currentUser.clubId ? 'Mon club' : 'Aucun club', categories: defaultCategories }; }

// Catégories proposées au club : les siennes + les nouvelles catégories par défaut (ex. « Agrès »),
// pour que les clubs créés avant leur ajout les voient aussi.
const ADDED_DEFAULT_CATEGORIES = ['Agrès'];
function getClubCategories(club = getMyClubObj()) {
    const own = Array.isArray(club.categories) ? club.categories : defaultCategories;
    return [...own, ...ADDED_DEFAULT_CATEGORIES.filter(category => !own.includes(category))];
}
// Un bloc peut avoir plusieurs catégories ; `category` (la première) reste pour les anciennes versions.
function getBlockCategories(block) {
    if(!block) return [];
    const list = Array.isArray(block.categories) && block.categories.length ? block.categories : [block.category];
    return [...new Set(list.filter(category => typeof category === 'string' && category.trim()))].slice(0, 6);
}
function blockHasCategory(block, category) {
    return category === 'Toutes' || getBlockCategories(block).includes(category);
}

// --- Choix des catégories dans la fenêtre du bloc (plusieurs possibles) ---
let blockEditorCategories = [];
function updateCategorySelect() {
    renderBlockCategoryChips();
}
function renderBlockCategoryChips() {
    const container = document.getElementById('block-category-chips');
    if(!container) return;
    const club = getMyClubObj();
    const chips = getClubCategories(club).map(category => {
        const selected = blockEditorCategories.includes(category);
        return `<button type="button" class="category-chip${selected ? ' is-selected' : ''}" style="--cat-color:${getCategoryColor(category, club)};" aria-pressed="${selected}" data-category="${escapeHtml(category)}" onclick="toggleBlockCategory(this.dataset.category)"><span class="category-chip-dot" aria-hidden="true"></span>${escapeHtml(category)}</button>`;
    }).join('');
    // Créer un thème modifie le club : réservé aux coachs et plus
    const add = hasCoachRights() || isClubManager()
        ? `<button type="button" class="category-chip category-chip-add" onclick="openNewCategory()">${uiIcon('plus')}Nouvelle catégorie</button>`
        : '';
    container.innerHTML = chips + add;
}
function toggleBlockCategory(category) {
    if(blockEditorCategories.includes(category)) blockEditorCategories = blockEditorCategories.filter(item => item !== category);
    else if(blockEditorCategories.length < 6) blockEditorCategories = [...blockEditorCategories, category];
    renderBlockCategoryChips();
}
let newCategoryColor = CATEGORY_COLOR_PALETTE[0];
function openNewCategory() {
    document.getElementById('new-category-name').value = '';
    // Couleur proposée par défaut : la première de la palette pas encore utilisée par le club
    const club = getMyClubObj();
    const used = new Set(getClubCategories(club).map(cat => getCategoryColor(cat, club)));
    selectNewCategoryColor(CATEGORY_COLOR_PALETTE.find(color => !used.has(color)) || CATEGORY_COLOR_PALETTE[0]);
    openModal('modal-new-category');
}
function selectNewCategoryColor(color) {
    if(!/^#[0-9a-fA-F]{6}$/.test(color)) return;
    newCategoryColor = color.toUpperCase();
    const swatches = document.getElementById('new-category-swatches');
    if(swatches) {
        swatches.innerHTML = CATEGORY_COLOR_PALETTE.map(swatch => `<button type="button" class="color-swatch${swatch === newCategoryColor ? ' active' : ''}" style="--swatch:${swatch};" aria-label="Couleur ${swatch}" aria-pressed="${swatch === newCategoryColor}" onclick="selectNewCategoryColor('${swatch}')"></button>`).join('');
    }
    const custom = document.getElementById('new-category-color-custom');
    if(custom) custom.value = newCategoryColor.toLowerCase();
    const preview = document.getElementById('new-category-preview');
    if(preview) {
        preview.style.setProperty('--cat-color', newCategoryColor);
        preview.textContent = document.getElementById('new-category-name').value.trim() || 'Aperçu';
    }
}
async function saveNewCategory() {
    const c = document.getElementById('new-category-name').value.trim();
    const club = getMyClubObj();
    if(!c) return alert("Saisissez un nom de catégorie.");
    if(getClubCategories(club).includes(c)) return alert("Cette catégorie existe déjà.");

    const categories = [...getClubCategories(club), c];
    const categoryColors = { ...(club.categoryColors || {}), [c]: newCategoryColor };
    try {
        await db.collection('clubs').doc(club.id).update({ categories, categoryColors });
        club.categories = categories;
        club.categoryColors = categoryColors;
        if(!blockEditorCategories.includes(c)) blockEditorCategories = [...blockEditorCategories, c];
        renderBlockCategoryChips();
        closeModal('modal-new-category');
    } catch(error) {
        console.error("Erreur d'enregistrement de la catégorie:", error);
        alert("Impossible d'ajouter la catégorie : " + error.message);
    }
}

// === CONTENU DES BLOCS : texte mis en forme + photos ===
// Le texte mis en forme est enregistré dans `descriptionHtml` (toujours nettoyé avant affichage) ;
// `description` garde la version texte brut (aperçus, anciennes versions de l'appli).
// Les photos sont compressées sur l'appareil puis rangées dans la collection `blockPhotos`
// (une photo par document, lisible par les membres du club) ; le bloc ne garde que leurs identifiants.
const BLOCK_PHOTO_MAX = 4;
const BLOCK_PHOTO_MAX_CHARS = 280000;          // ≈ 200 Ko par photo une fois compressée
const BLOCK_DESCRIPTION_HTML_MAX = 20000;
const BLOCK_TEXT_COLORS = ['#F2F6FC', '#FF6B6B', '#FFA94D', '#2EE6A6', '#5B9BFF', '#C792FF']; // lisibles sur le fond sombre
const BLOCK_FONTS = {
    default: { label: 'Police standard', css: '' },
    serif: { label: 'Classique', css: 'Georgia, "Times New Roman", serif', match: ['georgia', 'times'] },
    round: { label: 'Arrondie', css: '"Trebuchet MS", "Segoe UI", sans-serif', match: ['trebuchet'] },
    mono: { label: 'Machine à écrire', css: '"Courier New", Courier, monospace', match: ['courier'] },
    hand: { label: 'Manuscrite', css: '"Comic Sans MS", "Chalkboard SE", "Segoe Print", cursive', match: ['comic', 'chalkboard', 'segoe print'] }
};

function getSafeTextColor(value) {
    const color = String(value || '').trim().toLowerCase();
    if(/^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(color)) return color;
    if(/^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/.test(color)) return color;
    return '';
}
function getSafeFontCss(value) {
    const family = String(value || '').toLowerCase();
    const font = Object.values(BLOCK_FONTS).find(item => item.match && item.match.some(word => family.includes(word)));
    return font ? font.css : '';
}

// Ne garde que gras, italique, souligné, couleur, police et retours à la ligne : tout le reste est retiré.
const richTextCache = new Map();
function sanitizeRichText(html) {
    const source = String(html || '').slice(0, BLOCK_DESCRIPTION_HTML_MAX);
    if(richTextCache.has(source)) return richTextCache.get(source);
    const parsed = new DOMParser().parseFromString(`<div>${source}</div>`, 'text/html').body.firstChild;
    const output = document.createElement('div');
    const dropped = new Set(['script', 'style', 'iframe', 'object', 'embed', 'img', 'svg', 'math', 'template', 'noscript', 'video', 'audio', 'link', 'meta', 'input', 'textarea', 'select', 'button', 'form']);
    const copyChildren = (from, to) => {
        from.childNodes.forEach(node => {
            if(node.nodeType === Node.TEXT_NODE) { to.appendChild(document.createTextNode(node.textContent)); return; }
            if(node.nodeType !== Node.ELEMENT_NODE) return;
            const tag = node.tagName.toLowerCase();
            if(dropped.has(tag)) return;
            if(tag === 'br') { to.appendChild(document.createElement('br')); return; }
            let target = to;
            const wrap = name => { const el = document.createElement(name); target.appendChild(el); target = el; };
            if(tag === 'div' || tag === 'p') wrap('div');
            const style = node.style || {};
            const weight = String(style.fontWeight || '');
            if(tag === 'b' || tag === 'strong' || weight === 'bold' || Number(weight) >= 600) wrap('b');
            if(tag === 'i' || tag === 'em' || style.fontStyle === 'italic') wrap('i');
            if(tag === 'u') wrap('u');
            const color = getSafeTextColor(tag === 'font' ? node.getAttribute('color') : '') || getSafeTextColor(style.color);
            const font = getSafeFontCss(tag === 'font' ? node.getAttribute('face') : '') || getSafeFontCss(style.fontFamily);
            if(color || font) {
                wrap('span');
                if(color) target.style.color = color;
                if(font) target.style.fontFamily = font;
            }
            copyChildren(node, target);
        });
    };
    if(parsed) copyChildren(parsed, output);
    const clean = output.innerHTML;
    if(richTextCache.size > 300) richTextCache.clear();
    richTextCache.set(source, clean);
    return clean;
}

function getValidPhotoIds(value) {
    return Array.isArray(value)
        ? value.filter(id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id)).slice(0, BLOCK_PHOTO_MAX)
        : [];
}

// Champs de contenu à recopier quand un bloc est figé dans une séance, une attribution ou un cours
function getBlockContentFields(block, { withPhotos = true } = {}) {
    const fields = {
        description: String((block && block.description) || ''),
        descriptionHtml: String((block && block.descriptionHtml) || '').slice(0, BLOCK_DESCRIPTION_HTML_MAX),
        timing: getBlockTiming(block),
        duration: getBlockDurationInput(block) || null,
        categories: getBlockCategories(block)
    };
    if(withPhotos) fields.photoIds = getValidPhotoIds(block && block.photoIds);
    return fields;
}

// Consignes d'un bloc prêtes à afficher (texte mis en forme ou texte brut) suivies de ses photos
function renderBlockContent(block, { emptyText = '', withPhotos = true, withTiming = true } = {}) {
    const rich = block && block.descriptionHtml ? sanitizeRichText(block.descriptionHtml) : '';
    const text = rich
        ? `<div class="rich-text">${rich}</div>`
        : escapeHtml((block && block.description) || emptyText);
    // Séries, répétitions, efforts et repos du bloc en grands chiffres, avant les consignes
    const timing = withTiming ? renderTimingStats(getBlockTiming(block)) : '';
    return timing + text + (withPhotos ? renderBlockPhotos(block) : '');
}
function renderBlockPhotos(block) {
    const ids = getValidPhotoIds(block && block.photoIds);
    if(!ids.length) return '';
    return `<div class="block-photos block-photos-${Math.min(ids.length, 2)}">${ids.map(id =>
        `<button type="button" class="block-photo" onclick="openBlockPhotoViewer(this)" aria-label="Agrandir la photo"><img data-block-photo-id="${id}" alt="Photo de l'exercice"></button>`
    ).join('')}</div>`;
}

// Chargement des photos à la demande : toute image `data-block-photo-id` ajoutée à la page est remplie automatiquement
const blockPhotoCache = new Map();
function loadBlockPhoto(id) {
    if(!blockPhotoCache.has(id)) {
        blockPhotoCache.set(id, db.collection('blockPhotos').doc(id).get()
            .then(snap => {
                const data = snap.exists ? String(snap.data().data || '') : '';
                return data.startsWith('data:image/jpeg;base64,') ? data : null;
            })
            .catch(error => { console.warn("Photo d'exercice indisponible :", id, error); blockPhotoCache.delete(id); return null; }));
    }
    return blockPhotoCache.get(id);
}
function hydrateBlockPhotos(root = document) {
    root.querySelectorAll('img[data-block-photo-id]:not([data-photo-state])').forEach(img => {
        img.dataset.photoState = 'loading';
        loadBlockPhoto(img.dataset.blockPhotoId).then(src => {
            if(src) { img.src = src; img.dataset.photoState = 'ready'; }
            else { img.dataset.photoState = 'missing'; img.alt = 'Photo indisponible'; }
        });
    });
}
let blockPhotoHydrateScheduled = false;
new MutationObserver(() => {
    if(blockPhotoHydrateScheduled) return;
    blockPhotoHydrateScheduled = true;
    requestAnimationFrame(() => { blockPhotoHydrateScheduled = false; hydrateBlockPhotos(); });
}).observe(document.documentElement, { childList: true, subtree: true });

function openBlockPhotoViewer(button) {
    const img = button && button.querySelector('img');
    if(!img || !img.src) return;
    const viewer = document.createElement('div');
    viewer.className = 'block-photo-viewer';
    viewer.setAttribute('role', 'dialog');
    viewer.setAttribute('aria-modal', 'true');
    viewer.setAttribute('aria-label', 'Photo agrandie');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'block-photo-viewer-close';
    close.setAttribute('aria-label', 'Fermer la photo');
    close.textContent = '×';
    const large = document.createElement('img');
    large.src = img.src;
    large.alt = img.alt;
    viewer.append(close, large);
    const remove = () => { viewer.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = event => { if(event.key === 'Escape') remove(); };
    viewer.addEventListener('click', event => { if(event.target !== large) remove(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(viewer);
    close.focus();
}

// Compression : 1280 px au plus grand côté, JPEG, qualité réduite si besoin pour rester sous ≈ 200 Ko
function compressBlockPhoto(file) {
    return new Promise((resolve, reject) => {
        if(!file || !String(file.type || '').startsWith('image/')) return reject(new Error("Ce fichier n'est pas une image."));
        if(file.size > 25 * 1024 * 1024) return reject(new Error("La photo est trop lourde (25 Mo maximum)."));
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Impossible de lire cette photo.")); };
        image.onload = () => {
            URL.revokeObjectURL(url);
            let maxSide = 1280;
            for(let attempt = 0; attempt < 4; attempt++) {
                const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(image.width * scale));
                canvas.height = Math.max(1, Math.round(image.height * scale));
                const context = canvas.getContext('2d');
                context.fillStyle = '#FFFFFF';
                context.fillRect(0, 0, canvas.width, canvas.height);
                context.drawImage(image, 0, 0, canvas.width, canvas.height);
                for(const quality of [0.75, 0.65, 0.55, 0.45]) {
                    const data = canvas.toDataURL('image/jpeg', quality);
                    if(data.length <= BLOCK_PHOTO_MAX_CHARS) return resolve(data);
                }
                maxSide = Math.round(maxSide * 0.75);
            }
            reject(new Error("Impossible de compresser suffisamment cette photo."));
        };
        image.src = url;
    });
}

// === CHRONOMÉTRAGE DES BLOCS ===
// block.timing = { sets, reps, work, rest, setRest } (secondes pour les durées ; 0 = non renseigné).
// Exemple « poutre » : 6 s de suspension, 4 s de repos, 6 fois = une série ; 4 séries ; 5 min entre les séries
//   → { sets: 4, reps: 6, work: 6, rest: 4, setRest: 300 }.
// Le temps de repos entre deux blocs d'une séance est rangé dans session.blockRests[i] (repos APRÈS le bloc i),
// puis recopié dans chaque bloc figé (block.restAfter) pour les athlètes.
const TIMING_LIMITS = { sets: 50, reps: 100, work: 3600, rest: 3600, setRest: 3600 };
const SESSION_REST_CHOICES = [0, 30, 60, 90, 120, 180, 240, 300, 420, 600];

function getBlockTiming(block) {
    const timing = block && block.timing;
    if(!timing || typeof timing !== 'object') return null;
    const clean = {};
    Object.entries(TIMING_LIMITS).forEach(([key, max]) => {
        const value = Math.round(Number(timing[key]));
        clean[key] = Number.isFinite(value) && value > 0 ? Math.min(value, max) : 0;
    });
    return Object.values(clean).some(value => value > 0) ? clean : null;
}
function getRestSeconds(value) {
    const seconds = Math.round(Number(value));
    return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) : 0;
}
function getSessionRest(session, index) {
    return getRestSeconds(session && Array.isArray(session.blockRests) ? session.blockRests[index] : 0);
}
// Saisie libre d'une durée : « 45 », « 45 s », « 1:30 », « 5 min », « 5min30 » → secondes (NaN si incompréhensible)
function parseDuration(text) {
    const value = String(text || '').trim().toLowerCase().replace(',', '.').replace(/\s+/g, ' ');
    if(!value) return 0;
    let match = value.match(/^(\d+)\s*:\s*(\d{1,2})$/);
    if(match) return Number(match[1]) * 60 + Number(match[2]);
    match = value.match(/^(\d+(?:\.\d+)?)\s*(?:min|mn|m)$/);
    if(match) return Math.round(parseFloat(match[1]) * 60);
    match = value.match(/^(\d+)\s*(?:min|mn|m)\s*(\d{1,2})\s*(?:s|sec)?$/);
    if(match) return Number(match[1]) * 60 + Number(match[2]);
    match = value.match(/^(\d+)\s*(?:s|sec|secondes?)?$/);
    if(match) return Number(match[1]);
    return NaN;
}
function formatDuration(seconds) {
    if(!seconds) return '';
    if(seconds < 60) return `${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    // Au-delà d'une heure : « 1h49 », « 2h »
    if(minutes >= 60) {
        const hours = Math.floor(minutes / 60);
        const left = minutes % 60;
        return left ? `${hours}h${String(left).padStart(2, '0')}` : `${hours}h`;
    }
    return rest ? `${minutes} min ${String(rest).padStart(2, '0')}` : `${minutes} min`;
}
// --- Champs de durée avec unité « s » / « min » changeable d'un toucher ---
const DURATION_UNIT_SECONDS = { s: 1, min: 60 };
function getDurationUnitButton(id) {
    return document.querySelector(`.unit-toggle[data-for="${id}"]`);
}
function setDurationUnit(button, unit) {
    if(!button) return;
    button.dataset.unit = unit;
    button.textContent = unit === 'min' ? 'min' : 's';
    button.setAttribute('aria-label', `Unité : ${unit === 'min' ? 'minutes' : 'secondes'} (toucher pour changer)`);
}
function toggleDurationUnit(button) {
    setDurationUnit(button, button.dataset.unit === 'min' ? 's' : 'min');
    const input = document.getElementById(button.dataset.for);
    if(input) input.dispatchEvent(new Event('input', { bubbles: true }));
}
// Remplit un champ : minutes si la durée tombe juste, sinon secondes ; vide → unité par défaut
function setDurationField(id, seconds) {
    const input = document.getElementById(id);
    const button = getDurationUnitButton(id);
    if(!input) return;
    if(!seconds) {
        input.value = '';
        if(button) setDurationUnit(button, button.dataset.defaultUnit || 's');
        return;
    }
    const unit = seconds >= 60 && seconds % 60 === 0 ? 'min' : (seconds >= 60 && seconds % 30 === 0 ? 'min' : 's');
    setDurationUnit(button, unit);
    input.value = String(Math.round(seconds / DURATION_UNIT_SECONDS[unit] * 10) / 10).replace('.', ',');
}
// Lit un champ en secondes (0 si vide, NaN si ce n'est pas un nombre) ; « 5:00 » reste compris
function readDurationField(id) {
    const input = document.getElementById(id);
    const text = String(input ? input.value : '').trim().replace(',', '.');
    if(!text) return 0;
    if(text.includes(':')) return parseDuration(text);
    if(!/^\d+(\.\d+)?$/.test(text)) return NaN;
    const button = getDurationUnitButton(id);
    return Math.round(parseFloat(text) * DURATION_UNIT_SECONDS[button ? button.dataset.unit : 's']);
}
// Valeur affichée dans un champ de durée : « 45 » (secondes) ou « 5:00 »
function formatDurationInput(seconds) {
    if(!seconds) return '';
    if(seconds < 60) return String(seconds);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
// Durée totale estimée d'un bloc (null si on ne peut pas l'estimer)
function estimateTimingSeconds(timing) {
    if(!timing || !timing.work) return null;
    const reps = timing.reps || 1;
    const sets = timing.sets || 1;
    const oneSet = reps * timing.work + (reps - 1) * timing.rest;
    return sets * oneSet + (sets - 1) * timing.setRest;
}
// Phrase claire : « 4 séries de 6 × (6 s d'effort / 4 s de repos) · 5 min entre les séries »
// Durée courte d'un bloc pour les listes et cartes : « ≈ 19 min » (vide si inconnue)
function formatBlockDurationShort(block) {
    const seconds = getBlockDuration(block);
    return seconds ? `≈ ${formatDuration(Math.max(60, Math.round(seconds / 60) * 60))}` : '';
}
function describeTiming(timing) {
    if(!timing) return '';
    const parts = [];
    const reps = timing.reps;
    let inner = '';
    if(timing.work) {
        const effort = `${formatDuration(timing.work)} d'effort${timing.rest ? ` / ${formatDuration(timing.rest)} de repos` : ''}`;
        inner = reps > 1 ? `${reps} × (${effort})` : effort;
    } else if(reps) {
        inner = `${reps} répétition${reps > 1 ? 's' : ''}`;
    }
    if(timing.sets > 1) parts.push(`${timing.sets} séries${inner ? ' de ' + inner : ''}`);
    else if(inner) parts.push(inner);
    else if(timing.sets === 1) parts.push('1 série');
    if(timing.setRest && timing.sets !== 1) parts.push(`${formatDuration(timing.setRest)} entre les séries`);
    const total = estimateTimingSeconds(timing);
    if(total) parts.push(`≈ ${formatDuration(Math.round(total / 60) * 60 || total)}`);
    return parts.join(' · ');
}
// Chiffres clés à afficher en grand dans une séance
function getTimingStats(timing) {
    if(!timing) return [];
    const stats = [];
    if(timing.sets) stats.push({ value: String(timing.sets), label: timing.sets > 1 ? 'séries' : 'série' });
    if(timing.work && timing.reps > 1) stats.push({ value: `${timing.reps} × ${formatDuration(timing.work)}`, label: 'répétitions' });
    else if(timing.work) stats.push({ value: formatDuration(timing.work), label: 'effort' });
    else if(timing.reps) stats.push({ value: String(timing.reps), label: 'répétitions' });
    if(timing.rest) stats.push({ value: formatDuration(timing.rest), label: 'repos entre répétitions' });
    if(timing.setRest) stats.push({ value: formatDuration(timing.setRest), label: 'repos entre séries' });
    return stats;
}
function renderTimingStats(timing) {
    const stats = getTimingStats(timing);
    if(!stats.length) return '';
    return `<div class="timing-stats">${stats.map(stat => `<div class="timing-stat"><strong>${escapeHtml(stat.value)}</strong><span>${escapeHtml(stat.label)}</span></div>`).join('')}</div>`;
}
// Durée globale saisie pour un bloc (secondes, 0 si absente) ; 4 h au maximum
function getBlockDurationInput(block) {
    const seconds = Math.round(Number(block && block.duration));
    return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 14400) : 0;
}
// Durée d'un bloc : calculée avec le chronométrage précis, sinon la durée globale (null si inconnue)
function getBlockDuration(block) {
    return estimateTimingSeconds(getBlockTiming(block)) || getBlockDurationInput(block) || null;
}
// Saisie en minutes : « 15 » = 15 min ; « 1:30 », « 90 s », « 1 h » aussi compris
function parseMinutes(text) {
    const value = String(text || '').trim().toLowerCase().replace(',', '.');
    if(!value) return 0;
    if(/^\d+(\.\d+)?$/.test(value)) return Math.round(parseFloat(value) * 60);
    const hours = value.match(/^(\d+(?:\.\d+)?)\s*h(?:\s*(\d{1,2}))?$/);
    if(hours) return Math.round(parseFloat(hours[1]) * 3600 + (hours[2] ? Number(hours[2]) * 60 : 0));
    return parseDuration(value);
}
// Durée d'une séance : somme des durées des blocs + repos entre blocs (null si aucune durée connue)
function estimateSessionSeconds(blocks, rests) {
    let total = 0;
    let known = false;
    (blocks || []).forEach((block, index) => {
        const seconds = getBlockDuration(block);
        if(seconds) { total += seconds; known = true; }
        if(index < blocks.length - 1) total += getRestSeconds(rests ? rests[index] : block && block.restAfter);
    });
    return known ? total : null;
}

// --- Saisie du chronométrage dans la fenêtre du bloc ---
const TIMING_INPUTS = { sets: 'timing-sets', setRest: 'timing-set-rest', reps: 'timing-reps', work: 'timing-work', rest: 'timing-rest' };
function setTimingInputs(timing) {
    const value = timing || {};
    document.getElementById('timing-sets').value = value.sets || '';
    document.getElementById('timing-reps').value = value.reps || '';
    setDurationField('timing-work', value.work);
    setDurationField('timing-rest', value.rest);
    setDurationField('timing-set-rest', value.setRest);
    updateTimingSummary();
}
// Lit les champs ; { error } si une durée n'est pas comprise
function readTimingInputs() {
    const raw = {};
    for(const [key, id] of Object.entries(TIMING_INPUTS)) {
        const text = document.getElementById(id).value;
        const value = key === 'sets' || key === 'reps' ? (text.trim() ? Number(text) : 0) : readDurationField(id);
        if(!Number.isFinite(value) || value < 0) {
            return { error: `« ${text} » n'est pas un nombre. Écrivez par exemple 45, puis choisissez l'unité (s ou min).` };
        }
        raw[key] = Math.round(value);
    }
    return { timing: getBlockTiming({ timing: raw }) };
}
function updateBlockDurationHint(timing) {
    const hint = document.getElementById('block-duration-hint');
    const required = document.getElementById('block-duration-required');
    if(!hint || !required) return;
    const computed = estimateTimingSeconds(timing);
    required.textContent = computed ? 'facultatif' : 'obligatoire';
    hint.textContent = computed
        ? `Calculée avec le chronométrage : ≈ ${formatDuration(Math.max(60, Math.round(computed / 60) * 60))}. Vous pouvez laisser ce champ vide.`
        : "Une durée globale suffit. Pour un exercice minuté, remplissez plutôt le chronométrage précis : la durée sera calculée.";
}
function updateTimingSummary() {
    const summary = document.getElementById('timing-summary');
    const preview = document.getElementById('timing-preview');
    if(!summary || !preview) return;
    const { timing, error } = readTimingInputs();
    updateBlockDurationHint(error ? null : timing);
    if(error) {
        summary.textContent = error;
        summary.classList.add('is-error');
        preview.innerHTML = '';
        return;
    }
    summary.classList.remove('is-error');
    summary.textContent = timing ? describeTiming(timing) : "Rien à chronométrer pour ce bloc.";
    // Petit schéma d'une série : effort (bleu) et repos (piste), puis le nombre de séries
    if(timing && timing.work) {
        const reps = Math.min(timing.reps || 1, 20);
        const cells = [];
        for(let index = 0; index < reps; index++) {
            cells.push('<span class="timing-cell is-work"></span>');
            if(index < reps - 1 && timing.rest) cells.push('<span class="timing-cell is-rest"></span>');
        }
        preview.innerHTML = `<span class="timing-preview-label">1 série</span><span class="timing-cells">${cells.join('')}${(timing.reps || 1) > 20 ? '<span class="timing-more">…</span>' : ''}</span>${timing.sets > 1 ? `<span class="timing-preview-sets">× ${timing.sets}</span>` : ''}`;
    } else {
        preview.innerHTML = '';
    }
}

// --- Chrono de la séance pré-rempli ---
function prefillBlockChrono(index) {
    const block = currentSessionBlocks[index];
    const timing = getBlockTiming(block);
    if(!timing || !timing.work) return;
    if(timerEl() && timerEl().dataset.state === 'running') {
        alert("Un chrono est déjà en cours : arrêtez-le avant d'en préparer un autre.");
        return;
    }
    resetTimer();
    document.getElementById('timer-work').value = timing.work;
    document.getElementById('timer-rest').value = timing.rest || 0;
    document.getElementById('timer-rounds').value = timing.reps || 1;
    document.getElementById('timer-sets').value = timing.sets || 1;
    setDurationField('timer-set-rest', timing.setRest);
    const status = document.getElementById('timer-status');
    if(status) status.textContent = `Prêt pour « ${block.title || 'l’exercice'} »`;
    toggleChrono(true);
}
// Repos seul (entre deux blocs, ou entre les séries d'un bloc sans chrono d'effort) : démarre tout de suite
function startRestCountdown(seconds, label) {
    const duration = getRestSeconds(seconds);
    if(!duration) return;
    if(timerEl() && timerEl().dataset.state === 'running') {
        alert("Un chrono est déjà en cours : arrêtez-le avant de lancer ce repos.");
        return;
    }
    resetTimer();
    ensureTimerAudio();
    timerConfig = { mode: 'break', work: 0, rest: 0, reps: 1, sets: 1, setRest: 0, label: label || 'Repos' };
    timerPhase = 'break';
    timeRemaining = duration;
    currentRound = 1;
    currentSet = 1;
    toggleChrono(true);
    setTimerState('running');
    updateTimerDisplay();
    runTimerInterval();
}

// --- Éditeur de bloc ---
let blockEditorPhotos = [];        // [{ id, data (photo nouvellement ajoutée) ou null (déjà enregistrée) }]
let blockEditorSelection = null;

function getBlockEditor() { return document.getElementById('block-desc'); }
const BLOCK_COLOR_NAMES = ['Blanc', 'Rouge', 'Orange', 'Menthe', 'Bleu', 'Violet'];
function initBlockEditorToolbar() {
    const colors = document.getElementById('block-color-panel');
    if(colors && !colors.childElementCount) {
        colors.innerHTML = BLOCK_TEXT_COLORS.map((color, index) =>
            `<button type="button" class="color-swatch" style="--swatch:${color};" aria-label="${BLOCK_COLOR_NAMES[index]}" title="${BLOCK_COLOR_NAMES[index]}" onpointerdown="event.preventDefault()" onclick="applyBlockColor('${color}')"></button>`
        ).join('');
    }
    const fonts = document.getElementById('block-font-panel');
    if(fonts && !fonts.childElementCount) {
        fonts.innerHTML = Object.entries(BLOCK_FONTS).map(([id, font]) =>
            `<button type="button" class="rich-font-option"${font.css ? ` style="font-family:${escapeHtml(font.css)};"` : ''} onpointerdown="event.preventDefault()" onclick="applyBlockFont('${id}')">${escapeHtml(font.label)}</button>`
        ).join('');
    }
    toggleRichPanel(null);
}
// Téléphone : couleurs et polices rangées dans des panneaux qui s'ouvrent un par un (sur PC tout reste affiché)
function toggleRichPanel(name) {
    ['color', 'font'].forEach(panelName => {
        const panel = document.getElementById(`block-${panelName}-panel`);
        const toggle = document.getElementById(`block-${panelName}-toggle`);
        const open = panelName === name && panel && panel.hidden;
        if(panel) panel.hidden = !open;
        if(toggle) toggle.setAttribute('aria-expanded', String(Boolean(open)));
    });
}
function applyBlockColor(color) {
    formatBlockText('foreColor', color);
    const dot = document.getElementById('block-color-dot');
    if(dot) dot.style.background = color;
    toggleRichPanel(null);
}
// Sans texte sélectionné, la police s'applique à toutes les consignes (sinon rien ne changerait à l'écran)
function applyBlockFont(fontId) {
    const editor = getBlockEditor();
    const hasSelection = blockEditorSelection && !blockEditorSelection.collapsed && editor.contains(blockEditorSelection.commonAncestorContainer);
    if(!hasSelection && editor.textContent.trim()) {
        const range = document.createRange();
        range.selectNodeContents(editor);
        blockEditorSelection = range;
    }
    formatBlockText('fontName', fontId);
    if(!hasSelection) {
        const selection = window.getSelection();
        if(selection.rangeCount) selection.collapseToEnd();
    }
    toggleRichPanel(null);
}
document.addEventListener('selectionchange', () => {
    const editor = getBlockEditor();
    const selection = window.getSelection();
    if(!editor || !selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if(!editor.contains(range.commonAncestorContainer)) return;
    blockEditorSelection = range.cloneRange();
    ['bold', 'italic'].forEach(command => {
        const button = document.getElementById(`block-format-${command}`);
        if(button) button.setAttribute('aria-pressed', String(document.queryCommandState(command)));
    });
});
function restoreBlockEditorSelection() {
    const editor = getBlockEditor();
    editor.focus();
    if(!blockEditorSelection) return;
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(blockEditorSelection);
}
function formatBlockText(command, value = null) {
    restoreBlockEditorSelection();
    // Mise en forme en style CSS (et non en balises <font>) pour que la police choisie s'affiche bien
    document.execCommand('styleWithCSS', false, true);
    if(command === 'foreColor' && value === BLOCK_TEXT_COLORS[0]) {
        document.execCommand('foreColor', false, BLOCK_TEXT_COLORS[0]);
    } else if(command === 'fontName') {
        const font = BLOCK_FONTS[value] || BLOCK_FONTS.default;
        // Police standard = police de l'appli (ce style n'est pas conservé à l'enregistrement : le texte reprend la police normale)
        document.execCommand('fontName', false, font.css || "Inter, -apple-system, 'Segoe UI', Roboto, sans-serif");
    } else {
        document.execCommand(command, false, value);
    }
    document.dispatchEvent(new Event('selectionchange'));
}
function setBlockEditorContent(block) {
    const editor = getBlockEditor();
    initBlockEditorToolbar();
    if(block && block.descriptionHtml) editor.innerHTML = sanitizeRichText(block.descriptionHtml);
    else editor.textContent = (block && block.description) || '';
    blockEditorSelection = null;
    const dot = document.getElementById('block-color-dot');
    if(dot) dot.style.background = '';
    blockEditorPhotos = getValidPhotoIds(block && block.photoIds).map(id => ({ id, data: null }));
    const durationInput = getBlockDurationInput(block);
    setDurationField('block-duration', durationInput);
    // Une durée globale s'exprime d'abord en minutes
    if(!durationInput) setDurationUnit(getDurationUnitButton('block-duration'), 'min');
    setTimingInputs(getBlockTiming(block));
    renderBlockEditorPhotos();
}
function renderBlockEditorPhotos() {
    const list = document.getElementById('block-photos-editor');
    const addButton = document.getElementById('block-photo-add');
    if(addButton) addButton.hidden = blockEditorPhotos.length >= BLOCK_PHOTO_MAX;
    if(!list) return;
    list.innerHTML = blockEditorPhotos.map((photo, index) => `
        <div class="block-photo-thumb">
            <img ${photo.data ? `src="${photo.data}"` : `data-block-photo-id="${escapeHtml(photo.id)}"`} alt="Photo ${index + 1} de l'exercice">
            <button type="button" class="block-photo-remove" aria-label="Retirer la photo ${index + 1}" onclick="removeBlockEditorPhoto(${index})">×</button>
        </div>`).join('');
}
function removeBlockEditorPhoto(index) {
    blockEditorPhotos.splice(index, 1);
    renderBlockEditorPhotos();
}
async function handleBlockPhotos(event) {
    const input = event.target;
    const files = Array.from(input.files || []);
    input.value = '';
    const room = BLOCK_PHOTO_MAX - blockEditorPhotos.length;
    if(files.length > room) alert(`Un bloc peut contenir ${BLOCK_PHOTO_MAX} photos au maximum. Seules les ${room} première(s) seront ajoutées.`);
    const status = document.getElementById('block-photo-status');
    if(status) status.textContent = 'Compression des photos…';
    for(const file of files.slice(0, Math.max(0, room))) {
        try {
            const data = await compressBlockPhoto(file);
            blockEditorPhotos.push({ id: `bph_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, data });
            renderBlockEditorPhotos();
        } catch(error) {
            alert(error.message);
        }
    }
    if(status) status.textContent = '';
}
async function uploadNewBlockPhotos() {
    const newPhotos = blockEditorPhotos.filter(photo => photo.data);
    await Promise.all(newPhotos.map(photo => db.collection('blockPhotos').doc(photo.id).set({
        clubId: currentUser.clubId,
        authorId: currentUser.id,
        data: photo.data,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    })));
    newPhotos.forEach(photo => {
        blockPhotoCache.set(photo.id, Promise.resolve(photo.data));
        photo.data = null;
    });
    return blockEditorPhotos.map(photo => photo.id);
}

function getMyBlocks() {
    return clubBlocks.filter(b => b.userId === currentUser.id || b.authorId === currentUser.id || (!b.userId && !b.authorId));
}

function openCreateBlock() {
    editingBlockId = null;
    document.getElementById('modal-block-title-text').textContent = "Créer un Bloc";
    document.getElementById('block-title').value = '';
    setBlockEditorContent(null);
    blockEditorCategories = [];
    renderBlockCategoryChips();
    openModal('modal-create-block');
}
function openEditBlock(id) {
    editingBlockId = id; const b = clubBlocks.find(x => x.id === id);
    document.getElementById('modal-block-title-text').textContent = "Modifier le Bloc";
    document.getElementById('block-title').value = b.title; setBlockEditorContent(b);
    blockEditorCategories = getBlockCategories(b);
    renderBlockCategoryChips();
    openModal('modal-create-block');
}
async function deleteBlock(id) {
    if(!id) return;
    if(!await showAppConfirm("Êtes-vous sûr de vouloir supprimer ce bloc définitivement ?")) return;
    try {
        await db.collection('blocks').doc(id).delete();
        clubBlocks = clubBlocks.filter(b => b.id !== id);
        renderCoachDashboard();
        if (document.getElementById('modal-create-session').style.display === 'flex') updateBuilderBlocksList();
    } catch(e) {
        console.error("Erreur suppression bloc:", e);
        alert("Impossible de supprimer le bloc : " + e.message);
    }
}

async function saveBlock() {
    const title = document.getElementById('block-title').value.trim(); 
    const editor = getBlockEditor();
    const desc = editor.innerText.replace(/ /g, ' ').trim();
    const descHtml = desc ? sanitizeRichText(editor.innerHTML) : '';
    const categories = [...blockEditorCategories];
    const cat = categories[0];
    if (!title || !cat) return alert("Donnez un titre au bloc et choisissez au moins une catégorie.");
    if (descHtml.length > BLOCK_DESCRIPTION_HTML_MAX) return alert("Les consignes sont trop longues. Raccourcissez le texte ou retirez un peu de mise en forme.");
    const timingInput = readTimingInputs();
    if (timingInput.error) return alert("Chronométrage : " + timingInput.error);
    const durationText = document.getElementById('block-duration').value;
    const durationSeconds = readDurationField('block-duration');
    if (!Number.isFinite(durationSeconds) || durationSeconds < 0) return alert(`Durée : « ${durationText} » n'est pas un nombre. Écrivez par exemple 15, puis choisissez l'unité (s ou min).`);
    if (!durationSeconds && !estimateTimingSeconds(timingInput.timing)) {
        document.getElementById('block-duration').focus();
        return alert("Indiquez la durée estimée de l'exercice (en minutes), ou remplissez le chronométrage précis avec un temps d'effort.");
    }

    const saveButton = document.getElementById('save-block-button');
    if (saveButton) { saveButton.disabled = true; saveButton.textContent = 'Enregistrement…'; }
    try {
        const photoIds = await uploadNewBlockPhotos();
        let blockData = {
            title,
            category: cat,
            categories,
            description: desc,
            descriptionHtml: descHtml,
            photoIds,
            timing: timingInput.timing || null,
            duration: Math.min(durationSeconds, 14400) || null,
            clubId: currentUser.clubId,
            userId: currentUser.id,
            authorId: currentUser.id
        };
        if (editingBlockId) {
            await db.collection('blocks').doc(editingBlockId).update(blockData);
        } else {
            blockData.id = 'blk_' + Date.now();
            await db.collection('blocks').doc(blockData.id).set(blockData);
        }
        closeModal('modal-create-block');
        if (document.getElementById('modal-create-session').style.display === 'flex') updateBuilderBlocksList();
        renderCoachDashboard();
    } catch(e) {
        console.error("Erreur sauvegarde bloc:", e);
        alert("Erreur lors de l'enregistrement du bloc : " + e.message);
    } finally {
        if (saveButton) { saveButton.disabled = false; saveButton.textContent = 'Enregistrer'; }
    }
}

// BUILDER SÉANCE
function openSessionBuilder() { editingSessionId = null; builderBlocks = []; builderRests = []; builderIntensity = 0; renderSessionIntensityScale(); currentSessionFilter = 'Toutes'; document.getElementById('modal-session-title-text').textContent = "Créer une Séance"; document.getElementById('session-name').value = ''; buildFilters(); updateBuilderBlocksList(); updateBuilderSeq(); openModal('modal-create-session'); }
function buildFilters() {
    renderFilterTags('builder-filters', getClubCategories(), currentSessionFilter, setBuilderFilter);
}
function setBuilderFilter(cat) { currentSessionFilter = cat; buildFilters(); updateBuilderBlocksList(); }
function updateBuilderBlocksList() {
    const myBlocks = getMyBlocks();
    const filtered = myBlocks.filter(b => blockHasCategory(b, currentSessionFilter));
    document.getElementById('builder-blocks-list').innerHTML = filtered.map(b => {
        const firstLines = String(b.description || '').split(/\r?\n/).slice(0, 2).join('\n');
        return `<div class="builder-block-card"${categoryColorStyle(b.category)}>
            <button type="button" class="builder-block-preview-button" onclick="openBlockPreview('${escapeHtml(b.id)}')">
                <span class="builder-block-category">${escapeHtml(getBlockCategories(b).join(' · '))}</span>${getBlockDuration(b) ? '' : '<em class="duration-missing-text">Durée à compléter</em>'}
                <strong>${escapeHtml(b.title)}</strong>
                <span class="builder-block-description-preview">${escapeHtml(firstLines) || 'Aucune consigne renseignée.'}</span>
            </button>
            <button type="button" class="btn-outline builder-block-add-button" aria-label="Ajouter ${escapeHtml(b.title)} à la séance" onclick="addBlockToBuilder('${escapeHtml(b.id)}')">+</button>
        </div>`;
    }).join('') || "<p style='color:var(--text-muted); font-size:0.85rem; padding:1rem;'>Aucun bloc personnel disponible.</p>";
}
function openBlockPreview(blockId) {
    const block = getMyBlocks().find(item => item.id === blockId);
    if(!block) {
        alert("Ce bloc n'est plus disponible. Actualisez la liste et réessayez.");
        updateBuilderBlocksList();
        return;
    }
    viewedBlockId = block.id;
    document.getElementById('block-preview-category').textContent = block.category || 'Exercice';
    document.getElementById('block-preview-title').textContent = block.title || 'Exercice sans titre';
    document.getElementById('block-preview-description').innerHTML = renderBlockContent(block, { emptyText: 'Aucune consigne renseignée.' });
    openModal('modal-block-preview');
}
function addPreviewedBlockToBuilder() {
    if(!viewedBlockId) return;
    addBlockToBuilder(viewedBlockId);
    closeModal('modal-block-preview');
    viewedBlockId = null;
}
function addBlockToBuilder(blockId) {
    const block = getMyBlocks().find(item => item.id === blockId);
    if(!block) {
        alert("Ce bloc n'est plus disponible. Actualisez la liste et réessayez.");
        updateBuilderBlocksList();
        return;
    }
    builderBlocks.push(block.id);
    builderRests.push(0);
    updateBuilderSeq();
}
// Repos enregistrés avec la séance : un par bloc, le dernier toujours à 0
function getBuilderRests() {
    return builderBlocks.map((_, index) => index < builderBlocks.length - 1 ? getRestSeconds(builderRests[index]) : 0);
}
function setBuilderRest(index, value) {
    builderRests[index] = getRestSeconds(value);
}
function moveBuilderBlock(fromIndex, toIndex) {
    if(fromIndex < 0 || fromIndex >= builderBlocks.length || toIndex < 0 || toIndex > builderBlocks.length) return;
    const [blockId] = builderBlocks.splice(fromIndex, 1);
    const [rest] = builderRests.splice(fromIndex, 1);
    const insertIndex = fromIndex < toIndex ? toIndex - 1 : toIndex;
    builderBlocks.splice(insertIndex, 0, blockId);
    builderRests.splice(insertIndex, 0, rest || 0);
    updateBuilderSeq();
}
function updateBuilderSeq() {
    const sequence = document.getElementById('session-sequence');
    if(!sequence) return;
    sequence.replaceChildren();
    if(builderBlocks.length === 0) {
        const emptyMessage = document.createElement('p');
        emptyMessage.style.color = 'var(--text-muted)';
        emptyMessage.textContent = 'Ajoutez des blocs depuis la liste des ressources.';
        sequence.appendChild(emptyMessage);
        return;
    }

    builderBlocks.forEach((blockReference, index) => {
        const blockId = typeof blockReference === 'string' ? blockReference : blockReference && blockReference.id;
        const block = clubBlocks.find(item => item.id === blockId);
        const item = document.createElement('div');
        item.className = 'draggable-item';
        if(block && block.category) item.style.setProperty('--cat-color', getCategoryColor(block.category));
        item.draggable = true;
        item.addEventListener('dragstart', event => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(index));
        });
        item.addEventListener('dragover', event => event.preventDefault());
        item.addEventListener('drop', event => {
            event.preventDefault();
            const fromIndex = Number(event.dataTransfer.getData('text/plain'));
            if(!Number.isInteger(fromIndex)) return;
            const dropAfter = event.clientY > item.getBoundingClientRect().top + item.offsetHeight / 2;
            moveBuilderBlock(fromIndex, index + (dropAfter ? 1 : 0));
        });

        const details = document.createElement('div');
        const category = document.createElement('div');
        category.className = 'card-category';
        category.textContent = block ? getBlockCategories(block).join(' · ') : 'Bloc indisponible';
        const title = document.createElement('div');
        title.textContent = block ? block.title || '' : `Bloc introuvable (${blockId || 'sans identifiant'})`;
        details.append(category, title);

        const controls = document.createElement('div');
        controls.style.display = 'flex';
        controls.style.gap = '0.25rem';
        const upButton = document.createElement('button');
        upButton.type = 'button';
        upButton.className = 'btn-icon';
        upButton.innerHTML = uiIcon('arrow-up');
        upButton.setAttribute('aria-label', `Déplacer ${block ? block.title : 'le bloc'} vers le haut`);
        upButton.disabled = index === 0;
        upButton.addEventListener('click', () => moveBuilderBlock(index, index - 1));
        const downButton = document.createElement('button');
        downButton.type = 'button';
        downButton.className = 'btn-icon';
        downButton.innerHTML = uiIcon('arrow-down');
        downButton.setAttribute('aria-label', `Déplacer ${block ? block.title : 'le bloc'} vers le bas`);
        downButton.disabled = index === builderBlocks.length - 1;
        downButton.addEventListener('click', () => moveBuilderBlock(index, index + 2));
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'btn-icon';
        removeButton.textContent = '×';
        removeButton.setAttribute('aria-label', `Retirer ${block ? block.title : 'le bloc'} de la séance`);
        removeButton.addEventListener('click', () => {
            builderBlocks.splice(index, 1);
            builderRests.splice(index, 1);
            updateBuilderSeq();
        });
        controls.append(upButton, downButton, removeButton);
        // Chronométrage du bloc, en une ligne sous son titre
        const timing = getBlockTiming(block);
        const blockDuration = getBlockDuration(block);
        if(timing || blockDuration) {
            const timingLine = document.createElement('div');
            timingLine.className = 'builder-timing-line';
            timingLine.textContent = formatBlockDurationShort(block);
            details.appendChild(timingLine);
        }
        item.append(details, controls);
        sequence.appendChild(item);
        // Entre deux blocs : temps de repos (le chrono de l'athlète sera pré-rempli avec)
        if(index < builderBlocks.length - 1) {
            const restRow = document.createElement('label');
            restRow.className = 'builder-rest';
            const restLabel = document.createElement('span');
            restLabel.textContent = 'Repos avant le bloc suivant';
            const select = document.createElement('select');
            select.className = 'builder-rest-select';
            const current = getRestSeconds(builderRests[index]);
            const choices = SESSION_REST_CHOICES.includes(current) ? SESSION_REST_CHOICES : [...SESSION_REST_CHOICES, current].sort((a, b) => a - b);
            choices.forEach(seconds => {
                const option = document.createElement('option');
                option.value = String(seconds);
                option.textContent = seconds ? formatDuration(seconds) : 'Aucun';
                option.selected = seconds === current;
                select.appendChild(option);
            });
            select.addEventListener('change', () => setBuilderRest(index, select.value));
            restRow.append(restLabel, select);
            sequence.appendChild(restRow);
        }
    });
}
// --- Noms de séances uniques ---
// Un nom ne peut servir qu'une fois par bibliothèque : les séances personnelles d'un coach d'un côté,
// la bibliothèque du club de l'autre (sans tenir compte des majuscules, accents et espaces en trop).
function normalizeSessionName(name) {
    return String(name || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/\s+/g, ' ').trim();
}
function getSessionNameScope(shared) {
    return clubSessions.filter(session =>
        !session.archived &&
        session.clubId === currentUser.clubId &&
        (shared ? session.isShared : (!session.isShared && session.authorId === currentUser.id))
    );
}
function isSessionNameTaken(name, shared, excludeId = null) {
    const wanted = normalizeSessionName(name);
    return getSessionNameScope(shared).some(session => session.id !== excludeId && normalizeSessionName(session.name) === wanted);
}
// « Nom (Copie) », puis « Nom (Copie 2) », « Nom (Copie 3) »… jusqu'à trouver un nom libre
function makeUniqueSessionName(baseName, suffix, shared) {
    const base = String(baseName || 'Séance').trim() || 'Séance';
    let candidate = suffix ? `${base} (${suffix})` : base;
    let counter = 2;
    while(isSessionNameTaken(candidate, shared)) {
        candidate = `${base} (${suffix ? suffix + ' ' : ''}${counter})`;
        counter++;
    }
    return candidate;
}

async function saveSession() {
    const name = document.getElementById('session-name').value.trim().replace(/\s+/g, ' ');
    if(!name) return alert("Veuillez donner un nom à la séance.");
    if(builderBlocks.length === 0) return alert("Ajoutez au moins un bloc à la séance.");
    if(isSavingSession) return;
    const editedSession = editingSessionId ? clubSessions.find(session => session.id === editingSessionId) : null;
    const targetShared = Boolean(editedSession && editedSession.isShared);
    if(isSessionNameTaken(name, targetShared, editingSessionId)) {
        return alert(targetShared
            ? `La bibliothèque du club contient déjà une séance nommée « ${name} ». Choisissez un autre nom.`
            : `Vous avez déjà une séance nommée « ${name} ». Choisissez un autre nom.`);
    }

    const saveButton = document.getElementById('save-session-button');
    isSavingSession = true;
    if(saveButton) {
        saveButton.disabled = true;
        saveButton.textContent = "Enregistrement…";
    }
    try {
        const sessionData = { name, blocks: [...builderBlocks], blockRests: getBuilderRests(), intensity: builderIntensity || null, clubId: currentUser.clubId };
        if(editingSessionId) {
            const existingSession = clubSessions.find(session => session.id === editingSessionId);
            if(!canManageClubSession(existingSession)) {
                alert("Seul le coach qui a partagé cette séance ou un gérant du club peut la modifier.");
                return;
            }
            if(existingSession.isShared) {
                sessionData.blockSnapshots = await getClubSessionBlockSnapshots({
                    ...existingSession,
                    blocks: builderBlocks,
                    blockRests: sessionData.blockRests,
                    blockSnapshots: null
                });
            }
            await db.collection('sessions').doc(editingSessionId).update(sessionData);
        } else {
            sessionData.id = 'sess_' + Date.now();
            sessionData.authorId = currentUser.id;
            sessionData.isShared = false;
            sessionData.createdAt = firebase.firestore.FieldValue.serverTimestamp();
            const batch = db.batch();
            batch.set(db.collection('sessions').doc(sessionData.id), sessionData);
            addSessionCreationUsageEvent(batch, sessionData);
            await batch.commit();
        }
        closeModal('modal-create-session');
        setSessionLibraryTab('personal');
    } catch(error) {
        console.error("Erreur d'enregistrement de la séance:", error);
        alert("Impossible d'enregistrer la séance : " + error.message);
    } finally {
        isSavingSession = false;
        if(saveButton) {
            saveButton.disabled = false;
            saveButton.textContent = "Enregistrer la séance";
        }
    }
}

function createUnavailableBlockSnapshot(blockId, index) {
    return {
        id: blockId || `block-${index}`,
        category: 'Indisponible',
        title: 'Exercice indisponible',
        description: "Cet exercice a été supprimé ou n'est plus disponible dans le club."
    };
}

async function createAssignedSessionSnapshot(session) {
    const blocks = await Promise.all((session.blocks || []).map(async (blockId, index) => {
        let block = clubBlocks.find(item => item.id === blockId);
        if(!block) {
            const blockSnap = await db.collection('blocks').doc(blockId).get();
            if(blockSnap.exists) block = { id: blockSnap.id, ...blockSnap.data() };
        }
        if(!block) return { ...createUnavailableBlockSnapshot(blockId, index), restAfter: getSessionRest(session, index) };
        return {
            id: block.id,
            category: block.category || '',
            title: block.title || '',
            ...getBlockContentFields(block),
            restAfter: getSessionRest(session, index)
        };
    }));

    const snapshot = {
        id: session.id,
        name: session.name || '',
        clubId: session.clubId || currentUser.clubId,
        authorId: session.authorId || '',
        isShared: Boolean(session.isShared),
        blocks
    };
    if(getSessionIntensity(session)) snapshot.intensity = getSessionIntensity(session);
    return snapshot;
}

function getAssignmentSession(assignment) {
    if(!assignment) return null;
    return assignment.sessionSnapshot ||
        clubSessions.find(session => session.id === assignment.sessionId) || null;
}

function getAssignmentBlocks(assignment, session) {
    if(assignment && assignment.sessionSnapshot && Array.isArray(assignment.sessionSnapshot.blocks)) {
        return assignment.sessionSnapshot.blocks;
    }
    return session && Array.isArray(session.blocks)
        ? session.blocks.map((blockId, index) => {
            const block = clubBlocks.find(item => item.id === blockId);
            return block ? { ...block, restAfter: getSessionRest(session, index) } : null;
        }).filter(Boolean)
        : [];
}

async function getClubSessionBlockSnapshots(session) {
    if(Array.isArray(session.blockSnapshots) && session.blockSnapshots.length === (session.blocks || []).length) {
        return session.blockSnapshots;
    }
    return Promise.all((session.blocks || []).map(async (blockReference, index) => {
        if(blockReference && typeof blockReference === 'object') {
            return {
                id: blockReference.id || `block-${index}`,
                category: blockReference.category || '',
                title: blockReference.title || '',
                ...getBlockContentFields(blockReference),
                restAfter: getRestSeconds(blockReference.restAfter) || getSessionRest(session, index)
            };
        }

        const blockId = blockReference;
        const cachedBlock = clubBlocks.find(block => block.id === blockId);
        let block = cachedBlock || null;
        if(!block) {
            const assignment = clubAssignments.find(item =>
                item.sessionId === session.id &&
                item.sessionSnapshot &&
                Array.isArray(item.sessionSnapshot.blocks) &&
                item.sessionSnapshot.blocks[index]
            );
            block = assignment && assignment.sessionSnapshot.blocks[index];
        }
        if(!block && blockId && !canCreateSessions(currentUser, session.clubId)) {
            throw new Error("Cette ancienne séance ne contient pas encore le détail de ses exercices. Demandez au coach de la modifier et de l'enregistrer.");
        }
        if(!block && blockId) {
            const blockSnap = await db.collection('blocks').doc(blockId).get();
            if(blockSnap.exists) block = { id: blockSnap.id, ...blockSnap.data() };
        }
        if(!block) return { ...createUnavailableBlockSnapshot(blockId, index), restAfter: getSessionRest(session, index) };
        return {
            id: block.id || blockId || `block-${index}`,
            category: block.category || '',
            title: block.title || '',
            ...getBlockContentFields(block),
            restAfter: getSessionRest(session, index)
        };
    }));
}

async function duplicateSession(id) {
    const s = clubSessions.find(x => x.id === id);
    if(!s) return alert("Cette séance n'est plus disponible.");
    const newSession = {
        id: 'sess_' + Date.now(),
        name: makeUniqueSessionName(s.name, 'Copie', false),
        blocks: [...(s.blocks || [])],
        blockRests: [...(s.blockRests || [])],
        intensity: getSessionIntensity(s) || null,
        clubId: currentUser.clubId,
        authorId: currentUser.id,
        isShared: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    try {
        const batch = db.batch();
        batch.set(db.collection('sessions').doc(newSession.id), newSession);
        addSessionCreationUsageEvent(batch, newSession);
        await batch.commit();
        setSessionLibraryTab('personal');
    } catch(error) {
        console.error("Erreur de duplication de la séance:", error);
        alert("Impossible de dupliquer la séance : " + error.message);
    }
}
async function deleteSession(id) {
    if(!id || id === 'undefined') return alert("Erreur: identifiant de séance introuvable.");
    const session = clubSessions.find(item => item.id === id);
    if(!canManageClubSession(session)) {
        return alert("Seul le coach qui a partagé cette séance ou un gérant du club peut la supprimer.");
    }
    if(!await showAppConfirm("Retirer cette séance de la banque ? Les séances déjà attribuées resteront accessibles aux élèves et dans leur historique.")) return;
    try {
        // Une seule lecture suffit pour savoir si la séance a déjà été attribuée (avant : toutes celles du club)
        const sessionAssignmentSnapshot = await db.collection('assignments')
            .where('clubId', '==', currentUser.clubId)
            .where('sessionId', '==', id)
            .limit(1)
            .get();
        const hasAssignments = !sessionAssignmentSnapshot.empty;
        const sessionRef = db.collection('sessions').doc(id);
        if(!hasAssignments) {
            await sessionRef.delete();
        } else {
            await sessionRef.update({ archived: true });
        }
        clubSessions = clubSessions.filter(session => session.id !== id || hasAssignments);
        const archivedSession = clubSessions.find(session => session.id === id);
        if(archivedSession) archivedSession.archived = true;
        renderCoachDashboard();
    } catch(err) {
        console.error("Erreur suppression séance:", err);
        alert("Erreur lors du retrait de la séance : " + err.message);
    }
}
function openEditSession(id) {
    editingSessionId = id; const s = clubSessions.find(x => x.id === id);
    if(!canManageClubSession(s)) {
        editingSessionId = null;
        return alert("Seul le coach qui a partagé cette séance ou un gérant du club peut la modifier.");
    }
    document.getElementById('modal-session-title-text').textContent = "Modifier la Séance"; document.getElementById('session-name').value = s.name;
    builderBlocks = (s.blocks || []).map(block => typeof block === 'string' ? block : block && block.id).filter(Boolean); currentSessionFilter = 'Toutes';
    builderRests = builderBlocks.map((_, index) => getSessionRest(s, index));
    builderIntensity = getSessionIntensity(s);
    renderSessionIntensityScale();
    buildFilters(); updateBuilderBlocksList(); updateBuilderSeq(); openModal('modal-create-session');
}

// COACH DASHBOARD UI
function setCoachBlockFilter(cat) { coachBlockFilter = cat; renderCoachDashboard(); }
function updateCoachBlockSearch(val) { coachBlockSearch = val; renderCoachDashboard(); }
function updateCoachSessionSearch(val) { coachSessionSearch = val; coachSessionsExpanded = false; renderCoachDashboard(); }

// --- Tri des séances et affichage progressif (12 d'abord, puis « Afficher plus ») ---
const COACH_SESSIONS_PAGE_SIZE = 12;
const SESSION_SORT_STORAGE_KEY = 'hdf-session-sort';
let coachSessionsExpanded = false;
let coachSessionSort = (() => {
    try {
        const saved = localStorage.getItem(SESSION_SORT_STORAGE_KEY);
        return ['recent', 'alpha', 'assigned'].includes(saved) ? saved : 'recent';
    } catch(e) { return 'recent'; }
})();
function setCoachSessionSort(value) {
    coachSessionSort = ['recent', 'alpha', 'assigned'].includes(value) ? value : 'recent';
    try { localStorage.setItem(SESSION_SORT_STORAGE_KEY, coachSessionSort); } catch(e) {}
    coachSessionsExpanded = false;
    renderCoachDashboard();
}
function showAllCoachSessions() {
    coachSessionsExpanded = true;
    renderCoachDashboard();
}
function getSessionCreatedTime(session) {
    const created = session.createdAt;
    if(created && typeof created.toMillis === 'function') return created.toMillis();
    if(typeof created === 'number') return created;
    const match = /^sess_(\d+)/.exec(session.id || '');
    return match ? Number(match[1]) : 0;
}
function sortCoachSessions(sessions) {
    const sorted = [...sessions];
    if(coachSessionSort === 'alpha') {
        sorted.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base', numeric: true }));
    } else if(coachSessionSort === 'assigned') {
        // Nombre d'athlètes qui ont reçu la séance (tenu à jour sur la séance : pas besoin de tout l'historique)
        const count = session => Array.isArray(session.assignedAthleteIds) ? session.assignedAthleteIds.length : 0;
        sorted.sort((a, b) => count(b) - count(a) || getSessionCreatedTime(b) - getSessionCreatedTime(a));
    } else {
        sorted.sort((a, b) => getSessionCreatedTime(b) - getSessionCreatedTime(a));
    }
    return sorted;
}
function renderCoachSessionsMore(total, shown) {
    const more = document.getElementById('coach-sessions-more');
    if(!more) return;
    const remaining = total - shown;
    more.innerHTML = remaining > 0
        ? `<button type="button" class="btn-outline show-more-button" onclick="showAllCoachSessions()">${uiIcon('chevron-down')}Afficher ${remaining > 1 ? `les ${remaining} autres séances` : "l'autre séance"}</button>`
        : '';
}
// --- Onglet « Séances & blocs » : un seul sujet affiché à la fois ---
let libraryView = 'sessions';
function setLibraryView(view) {
    libraryView = view === 'blocks' ? 'blocks' : 'sessions';
    document.getElementById('library-sessions').hidden = libraryView !== 'sessions';
    document.getElementById('library-blocks').hidden = libraryView !== 'blocks';
    document.querySelectorAll('#library-switch button').forEach(button => {
        const selected = button.dataset.lib === libraryView;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
    document.getElementById('library-create-label').textContent = libraryView === 'blocks' ? 'Créer un bloc' : 'Créer une séance';
}
function createFromLibrary() {
    if(libraryView === 'blocks') openCreateBlock();
    else openSessionBuilder();
}
// Blocs d'une séance (bibliothèque locale), pour la durée et les catégories des cartes
function getSessionLibraryBlocks(session) {
    if(Array.isArray(session.blockSnapshots) && session.blockSnapshots.length) return session.blockSnapshots;
    return (session.blocks || []).map(id => clubBlocks.find(block => block.id === id)).filter(Boolean);
}
function renderLibraryBlockCard(block) {
    const timing = getBlockTiming(block);
    const preview = String(block.description || '').split(/\r?\n/).filter(Boolean).slice(0, 2).join(' · ');
    const photos = getValidPhotoIds(block.photoIds).length;
    return `<article class="library-card block-card"${categoryColorStyle(block.category)}>
        <div class="library-card-top">
            <div class="library-tags">${(getBlockCategories(block).length ? getBlockCategories(block) : ['Exercice']).map(category => `<span class="card-category"${categoryColorStyle(category)}>${escapeHtml(category)}</span>`).join('')}</div>
            <div class="library-card-icons">
                <button class="btn-icon" title="Modifier" aria-label="Modifier ${escapeHtml(block.title || 'le bloc')}" onclick="openEditBlock('${escapeHtml(block.id)}')">${uiIcon('edit')}</button>
                <button class="btn-icon library-danger" title="Supprimer" aria-label="Supprimer ${escapeHtml(block.title || 'le bloc')}" onclick="deleteBlock('${escapeHtml(block.id)}')">${uiIcon('trash')}</button>
            </div>
        </div>
        <h3 class="card-title">${escapeHtml(block.title || 'Exercice')}</h3>
        ${getBlockDuration(block) ? `<p class="library-timing">${uiIcon('clock')}${escapeHtml(formatBlockDurationShort(block))}</p>` : `<button type="button" class="duration-missing" onclick="openEditBlock('${escapeHtml(block.id)}')">${uiIcon('clock')}Durée à compléter</button>`}
        ${preview ? `<p class="library-meta library-preview">${escapeHtml(preview)}</p>` : ''}
        ${photos ? `<p class="library-meta">${photos} photo${photos > 1 ? 's' : ''}</p>` : ''}
    </article>`;
}

function setSessionLibraryTab(tab) { currentSessionLibraryTab = tab; coachSessionsExpanded = false; document.getElementById('tab-btn-perso').classList.toggle('active', tab === 'personal'); document.getElementById('tab-btn-club').classList.toggle('active', tab === 'club'); document.getElementById('tab-btn-global').classList.toggle('active', tab === 'global'); renderCoachDashboard(); }

function renderCoachDashboard() {
    renderNotifications();
    const clubCats = getClubCategories();
    renderFilterTags('coach-dashboard-filters', clubCats, coachBlockFilter, setCoachBlockFilter);
    
    const myBlocks = getMyBlocks();
    let fBlocks = myBlocks.filter(b => blockHasCategory(b, coachBlockFilter));
    if (coachBlockSearch) fBlocks = fBlocks.filter(b => (b.title || '').toLowerCase().includes(coachBlockSearch.toLowerCase()));
    document.getElementById('coach-blocks-grid').innerHTML = fBlocks.map(renderLibraryBlockCard).join('') || "<p class='home-muted library-empty'>Aucun bloc pour le moment : touchez « Créer un bloc ».</p>";
    
    const sortSelect = document.getElementById('sort-sessions');
    if(sortSelect) {
        sortSelect.value = coachSessionSort;
        // Menu déroulant stylisé, compact, à côté de la recherche
        enhanceSelect(sortSelect, {
            avatar: () => `<span class="ui-picker-lead">${uiIcon('sort')}</span>`
        });
        // Le tri ne s'applique qu'aux séances du coach et du club
        sortSelect.closest('.session-sort').style.display = currentSessionLibraryTab === 'global' ? 'none' : '';
    }
    if (currentSessionLibraryTab === 'global') {
        document.getElementById('coach-sessions-grid').innerHTML = renderGlobalLibrarySessions();
        renderCoachSessionsMore(0, 0);
        return;
    }
    let tSessions = currentSessionLibraryTab === 'personal'
        ? clubSessions.filter(s => !s.archived && s.authorId === currentUser.id && !s.isShared)
        : clubSessions.filter(s => !s.archived && s.isShared);
    if (coachSessionSearch) tSessions = tSessions.filter(s => (s.name || '').toLowerCase().includes(coachSessionSearch.toLowerCase()));
    tSessions = sortCoachSessions(tSessions);
    const totalSessions = tSessions.length;
    // Une recherche affiche toujours tous les résultats
    if(!coachSessionsExpanded && !coachSessionSearch) tSessions = tSessions.slice(0, COACH_SESSIONS_PAGE_SIZE);
    renderCoachSessionsMore(totalSessions, tSessions.length);
    document.getElementById('coach-sessions-grid').innerHTML = tSessions.map(s => {
        // Le partage au club / à la bibliothèque commune reste réservé aux coachs et plus
        let shareBtn = currentSessionLibraryTab === 'personal' && hasCoachRights() ? `<button class="btn-outline" onclick="shareSession('${escapeHtml(s.id)}')">Partager</button>` : '';
        let actions = `<button class="btn-icon" title="Dupliquer" onclick="duplicateSession('${escapeHtml(s.id)}')">${uiIcon('copy')}</button>`;
        if(canManageClubSession(s)) {
            actions += ` <button class="btn-icon" title="Modifier" onclick="openEditSession('${escapeHtml(s.id)}')">${uiIcon('edit')}</button> <button class="btn-icon" style="color:var(--danger);" title="Supprimer" onclick="deleteSession('${escapeHtml(s.id)}')">${uiIcon('trash')}</button>`;
        }

        const pendingAssigns = clubAssignments.filter(a => a.sessionId === s.id && !a.isDone);

        // Carte façon maquette : nom, exercices et durée estimée, catégories, nombre en cours, Attribuer
        const sessionBlocks = getSessionLibraryBlocks(s);
        const count = (s.blocks || []).length;
        const duration = estimateSessionSeconds(sessionBlocks, s.blockRests);
        const categories = [...new Set(sessionBlocks.flatMap(block => getBlockCategories(block)))].slice(0, 5);
        return `<article class="library-card library-session-card">
                    <div class="library-card-top">
                        <div class="library-card-heading">
                            <h3 class="card-title">${escapeHtml(s.name)}</h3>
                            <span class="library-meta">${count} exercice${count > 1 ? 's' : ''}${duration ? ' · ≈ ' + escapeHtml(formatDuration(Math.max(60, Math.round(duration / 60) * 60))) : ''}${getSessionIntensity(s) ? ' · intensité ' + getSessionIntensity(s) + '/10' : ''}</span>
                        </div>
                        ${pendingAssigns.length ? `<span class="home-badge">${pendingAssigns.length} en cours</span>` : ''}
                    </div>
                    ${categories.length ? `<div class="library-tags">${categories.map(category => `<span class="card-category"${categoryColorStyle(category)}>${escapeHtml(category)}</span>`).join('')}</div>` : ''}
                    <div class="session-card-actions">
                        <div class="library-card-icons">${actions}</div>
                        ${shareBtn}
                        <button class="btn-primary" onclick="startSessionAssignment('${escapeHtml(s.id)}')">Attribuer</button>
                    </div>
                </article>`;
    }).join('');
}

async function publishToClub(id) {
    const session = clubSessions.find(item =>
        item.id === id &&
        item.clubId === currentUser.clubId &&
        item.authorId === currentUser.id &&
        !item.isShared
    );
    if(!session || !hasCoachRights()) {
        return alert("Seul le coach propriétaire peut partager cette séance au club.");
    }
    if(isSessionNameTaken(session.name, true)) {
        return alert(`La bibliothèque du club contient déjà une séance nommée « ${session.name} ». Renommez votre séance avant de la partager.`);
    }

    try {
        const blockSnapshots = await getClubSessionBlockSnapshots(session);
        const sharedSession = {
            id: 'sess_' + Date.now(),
            name: session.name,
            blocks: [...session.blocks],
            blockRests: [...(session.blockRests || [])],
            intensity: getSessionIntensity(session) || null,
            blockSnapshots,
            clubId: currentUser.clubId,
            authorId: currentUser.id,
            isShared: true,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        const batch = db.batch();
        batch.set(db.collection('sessions').doc(sharedSession.id), sharedSession);
        addSessionCreationUsageEvent(batch, sharedSession);
        await batch.commit();
        setSessionLibraryTab('club');
    } catch(error) {
        console.error("Erreur de partage de la séance:", error);
        alert("Impossible de partager cette séance : " + error.message);
    }
}

// --- ATTRIBUTION AVEC GROUPES ---
function openAssignModal(sessId) {
    sessionToAssignId = sessId; 
    // Nombre d'attributions encore à faire par membre : la même séance peut être donnée plusieurs fois
    const pendingAthleteIds = new Map();
    clubAssignments.filter(a => a.sessionId === sessId && !a.isDone)
        .forEach(a => pendingAthleteIds.set(a.athleteId, (pendingAthleteIds.get(a.athleteId) || 0) + 1));
    assignmentPendingAthleteIds = pendingAthleteIds;
    assignmentSelectedIds = new Set();
    setAssignmentRepeat(1);
    
    const grpContainer = document.getElementById('assign-groups-container');
    grpContainer.innerHTML = '';
    const groups = (currentUser.profile.groups || []).filter(g => !g.clubId || g.clubId === currentUser.clubId);
    if(groups.length > 0) {
        let html = `<h3 class="assignment-section-title">Attribuer à un groupe</h3>`;
        groups.forEach(g => {
            html += `
            <section class="assignment-group-card">
                <div class="assignment-group-heading">
                    <strong>${escapeHtml(g.name)}</strong>
                    <button type="button" class="btn-outline" onclick="checkGroupAthletes('${escapeHtml(g.id)}')">Tout sélectionner</button>
                </div>
                <div class="group-member-picker assignment-group-members" data-group-id="${escapeHtml(g.id)}">
                    ${(g.athletes || []).map(aId => renderAssignmentMemberOption(clubMembers.find(member => member.id === aId), pendingAthleteIds)).filter(Boolean).join('') || '<p class="group-member-empty">Aucun membre de ce groupe dans le club.</p>'}
                </div>
            </section>`;
        });
        grpContainer.innerHTML = html;
    }

    document.getElementById('assignment-member-search').value = '';
    document.getElementById('athlete-checklist').innerHTML = '';
    renderAssignmentMemberPicker(pendingAthleteIds);
    renderAssignmentSelection();
    openModal('modal-assign-session');
}

function renderAssignmentMemberOption(member, pendingAthleteIds) {
    if(!member) return '';
    const pendingCount = pendingAthleteIds.get(member.id) || 0;
    const avatar = member.avatar
        ? `<img src="${escapeHtml(member.avatar)}" alt="" class="group-member-avatar">`
        : '<span class="group-member-avatar group-member-avatar-placeholder" aria-hidden="true">' + uiIcon('user') + '</span>';
    return `<label class="group-member-option assignment-member-option ${assignmentSelectedIds.has(member.id) ? 'selected' : ''}" data-member-name="${escapeHtml(member.username || '')}">
        <input type="checkbox" class="athlete-checkbox" value="${escapeHtml(member.id)}" ${assignmentSelectedIds.has(member.id) ? 'checked' : ''} onchange="updateAssignmentSelection(this)">
        ${avatar}
        <span class="group-member-details"><strong>${escapeHtml(member.username || 'Membre')}</strong><small>${escapeHtml(getRoleLabel(getClubRole(member, currentUser.clubId)))}${pendingCount ? ` · <span class="assignment-member-pending-tag">déjà à faire${pendingCount > 1 ? ` ${pendingCount}×` : ''}</span>` : ''}</small></span>
        <span class="group-member-checkmark" aria-hidden="true">${uiIcon('check')}</span>
    </label>`;
}

function renderAssignmentMemberPicker(pendingAthleteIds = assignmentPendingAthleteIds) {
    const container = document.getElementById('athlete-checklist');
    const search = document.getElementById('assignment-member-search');
    if(!container || !search) return;
    const query = search.value.trim().toLocaleLowerCase('fr-FR');
    const visibleMembers = clubMembers.filter(member =>
        String(member.username || '').toLocaleLowerCase('fr-FR').includes(query)
    );
    container.innerHTML = visibleMembers.map(member => renderAssignmentMemberOption(member, pendingAthleteIds)).join('') ||
        '<p class="group-member-empty">Aucun membre ne correspond à cette recherche.</p>';
}

function renderAssignmentSelection() {
    document.querySelectorAll('#modal-assign-session .athlete-checkbox').forEach(checkbox => {
        if(checkbox.disabled) return;
        checkbox.checked = assignmentSelectedIds.has(checkbox.value);
        checkbox.closest('.assignment-member-option').classList.toggle('selected', checkbox.checked);
    });
    const count = document.getElementById('assignment-member-count');
    if(count) {
        const selectedCount = assignmentSelectedIds.size;
        count.textContent = `${selectedCount} sélectionné${selectedCount > 1 ? 's' : ''}`;
    }
}

// Nombre de fois que la séance est attribuée à chaque membre sélectionné (ex. « 2× dans la semaine »)
let assignmentRepeat = 1;
function setAssignmentRepeat(value) {
    assignmentRepeat = Math.min(5, Math.max(1, Number(value) || 1));
    const output = document.getElementById('assignment-repeat-value');
    if(output) output.textContent = `${assignmentRepeat}×`;
    const minus = document.getElementById('assignment-repeat-minus');
    const plus = document.getElementById('assignment-repeat-plus');
    if(minus) minus.disabled = assignmentRepeat <= 1;
    if(plus) plus.disabled = assignmentRepeat >= 5;
}
function changeAssignmentRepeat(delta) {
    setAssignmentRepeat(assignmentRepeat + delta);
}

function updateAssignmentSelection(checkbox) {
    if(checkbox.checked) assignmentSelectedIds.add(checkbox.value);
    else assignmentSelectedIds.delete(checkbox.value);
    renderAssignmentSelection();
}

function checkGroupAthletes(gId) {
    const groupPicker = [...document.querySelectorAll('.assignment-group-members')]
        .find(container => container.dataset.groupId === gId);
    if(!groupPicker) return;
    groupPicker.querySelectorAll('.athlete-checkbox:not(:disabled)').forEach(checkbox => assignmentSelectedIds.add(checkbox.value));
    renderAssignmentSelection();
}

function selectAllAthletes() {
    document.querySelectorAll('#athlete-checklist .athlete-checkbox:not(:disabled)').forEach(checkbox => assignmentSelectedIds.add(checkbox.value));
    renderAssignmentSelection();
}

async function saveAssignments() { 
    const selectedIds = assignmentSelectedIds;
    if(selectedIds.size === 0) return alert("Sélectionnez au moins un membre.");
    const session = clubSessions.find(item => item.id === sessionToAssignId);
    if(!session) return alert("Cette séance n'est plus disponible dans la banque.");

    try {
        const sessionSnapshot = await createAssignedSessionSnapshot(session);
        const batch = db.batch();
        batch.update(db.collection('sessions').doc(sessionToAssignId), {
            assignedAthleteIds: firebase.firestore.FieldValue.arrayUnion(...selectedIds)
        });
        const createdAssignmentIds = [];
        const repeat = assignmentRepeat;
        const now = Date.now();
        selectedIds.forEach(id => { for(let copy = 0; copy < repeat; copy++) {
            const assRef = db.collection('assignments').doc();
            // Une seule notification par membre, même si la séance est donnée plusieurs fois
            if(copy === 0) createdAssignmentIds.push(assRef.id);
            batch.set(assRef, {
                clubId: currentUser.clubId,
                sessionId: sessionToAssignId,
                sessionSnapshot,
                athleteId: id,
                assignerId: currentUser.id,
                isDone: false,
                annotation: '',
                blockRpes: {},
                avgRpe: null,
                plaisir: null,
                difficulte: null,
                fatigue: null,
                doneAt: null,
                // +copy ms : ordre stable entre les exemplaires d'une même attribution
                assignedAt: now + copy
            });
        } });
        await batch.commit();
        closeModal('modal-assign-session');
        notifyAssignedAthletes(createdAssignmentIds); // en arrière-plan : n'empêche jamais l'attribution
    } catch(error) {
        console.error("Erreur d'attribution de la séance:", error);
        alert("Impossible d'attribuer la séance : " + error.message);
    }
}

// --- GESTION DES GROUPES (COACH) ---
function openManageGroupsModal() {
    resetGroupEditor();
    renderManageGroupsList();
    openModal('modal-manage-groups');
}

function renderGroupMemberPicker() {
    const container = document.getElementById('new-group-athletes');
    const search = document.getElementById('group-member-search');
    const count = document.getElementById('group-member-count');
    if(!container || !search || !count) return;

    const query = search.value.trim().toLocaleLowerCase('fr-FR');
    const visibleMembers = clubMembers.filter(member =>
        String(member.username || '').toLocaleLowerCase('fr-FR').includes(query)
    );
    count.textContent = `${groupEditorSelectedIds.size} sélectionné${groupEditorSelectedIds.size > 1 ? 's' : ''}`;
    container.innerHTML = visibleMembers.map(member => {
        const avatar = member.avatar
            ? `<img src="${escapeHtml(member.avatar)}" alt="" class="group-member-avatar">`
            : `<span class="group-member-avatar group-member-avatar-placeholder" aria-hidden="true">${uiIcon('user')}</span>`;
        return `<label class="group-member-option ${groupEditorSelectedIds.has(member.id) ? 'selected' : ''}">
            <input type="checkbox" class="new-grp-cb" value="${escapeHtml(member.id)}" ${groupEditorSelectedIds.has(member.id) ? 'checked' : ''} onchange="updateGroupMemberSelection(this)">
            ${avatar}
            <span class="group-member-details"><strong>${escapeHtml(member.username || 'Membre')}</strong><small>${escapeHtml(getRoleLabel(getClubRole(member, currentUser.clubId)))}</small></span>
            <span class="group-member-checkmark" aria-hidden="true">${uiIcon('check')}</span>
        </label>`;
    }).join('') || '<p class="group-member-empty">Aucun membre ne correspond à cette recherche.</p>';
}

function updateGroupMemberSelection(checkbox) {
    if(checkbox.checked) groupEditorSelectedIds.add(checkbox.value);
    else groupEditorSelectedIds.delete(checkbox.value);
    checkbox.closest('.group-member-option').classList.toggle('selected', checkbox.checked);
    renderGroupMemberPickerCount();
}

function renderGroupMemberPickerCount() {
    const count = document.getElementById('group-member-count');
    if(!count) return;
    const selectedCount = groupEditorSelectedIds.size;
    count.textContent = `${selectedCount} sélectionné${selectedCount > 1 ? 's' : ''}`;
}

function resetGroupEditor() {
    editingGroupId = null;
    groupEditorSelectedIds = new Set();
    groupEditorAvatar = null;
    document.getElementById('new-group-name').value = '';
    document.getElementById('new-group-notify').checked = false;
    document.getElementById('new-group-track').checked = false;
    document.getElementById('group-avatar-input').value = '';
    document.getElementById('group-member-search').value = '';
    document.getElementById('group-editing-banner').style.display = 'none';
    document.getElementById('btn-cancel-group-edit').style.display = 'none';
    document.getElementById('group-editor-panel').classList.remove('editing');
    document.getElementById('group-editor-title').textContent = 'Créer un groupe';
    document.getElementById('btn-save-group').textContent = 'Créer le groupe';
    renderGroupAvatarPreview();
    renderGroupMemberPicker();
}

function renderGroupAvatarPreview() {
    const preview = document.getElementById('group-avatar-preview');
    const removeButton = document.getElementById('group-avatar-remove');
    if(!preview || !removeButton) return;
    preview.innerHTML = groupEditorAvatar
        ? `<img src="${escapeHtml(groupEditorAvatar)}" alt="Photo du groupe">`
        : '<span aria-hidden="true">' + uiIcon('users') + '</span>';
    removeButton.style.display = groupEditorAvatar ? 'inline-block' : 'none';
}

function handleGroupAvatarUpload(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if(!file) return;
    if(!file.type.startsWith('image/')) return alert("Sélectionnez un fichier image.");
    if(file.size > 5 * 1024 * 1024) return alert("La photo ne peut pas dépasser 5 Mo.");

    const reader = new FileReader();
    reader.onerror = () => alert("Impossible de lire la photo sélectionnée.");
    reader.onload = () => {
        const image = new Image();
        image.onerror = () => alert("Le fichier sélectionné n'est pas une image valide.");
        image.onload = () => {
            const canvas = document.createElement('canvas');
            const size = 250;
            canvas.width = size;
            canvas.height = size;
            const context = canvas.getContext('2d');
            if(!context) return alert("Impossible de traiter cette image.");
            context.fillStyle = '#FFFFFF';
            context.fillRect(0, 0, size, size);
            const minDimension = Math.min(image.width, image.height);
            context.drawImage(
                image,
                (image.width - minDimension) / 2,
                (image.height - minDimension) / 2,
                minDimension,
                minDimension,
                0,
                0,
                size,
                size
            );
            groupEditorAvatar = canvas.toDataURL('image/jpeg', 0.8);
            renderGroupAvatarPreview();
        };
        image.src = reader.result;
    };
    reader.readAsDataURL(file);
}

function removeGroupAvatar() {
    groupEditorAvatar = null;
    renderGroupAvatarPreview();
}

function editGroup(id) {
    const g = (currentUser.profile.groups || []).find(x => x.id === id && (!x.clubId || x.clubId === currentUser.clubId));
    if(!g) return;
    editingGroupId = id;
    groupEditorSelectedIds = new Set(g.athletes || []);
    groupEditorAvatar = g.avatar || null;
    document.getElementById('new-group-name').value = g.name;
    document.getElementById('new-group-notify').checked = g.notify || false;
    document.getElementById('new-group-track').checked = Boolean(g.track);
    document.getElementById('group-member-search').value = '';
    document.getElementById('group-editing-name').textContent = g.name;
    document.getElementById('group-editing-banner').style.display = 'flex';
    document.getElementById('btn-cancel-group-edit').style.display = 'inline-flex';
    document.getElementById('group-editor-panel').classList.add('editing');
    document.getElementById('group-editor-title').textContent = 'Modifier le groupe';
    document.getElementById('btn-save-group').textContent = 'Enregistrer les modifications';
    renderGroupAvatarPreview();
    renderGroupMemberPicker();
    renderManageGroupsList();
    document.getElementById('group-editor-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function cancelGroupEdit() {
    resetGroupEditor();
    renderManageGroupsList();
}

async function deleteGroup(gId) {
    if(!await showAppConfirm("Supprimer ce groupe ?")) return;
    const groups = (currentUser.profile.groups || []).filter(group => group.id !== gId);
    try {
        await savePrivateProfile(currentUser.id, { 'profile.groups': groups });
        currentUser.profile.groups = groups;
        if(editingGroupId === gId) resetGroupEditor();
        renderManageGroupsList();
        renderCoachAthletes();
    } catch(error) {
        console.error("Erreur de suppression du groupe:", error);
        alert("Impossible de supprimer le groupe : " + error.message);
    }
}

async function saveNewGroup() {
    const name = document.getElementById('new-group-name').value.trim();
    const notify = document.getElementById('new-group-notify').checked;
    const track = document.getElementById('new-group-track').checked;
    if(!name) return alert("Saisissez un nom pour le groupe.");
    const ids = [...groupEditorSelectedIds];
    const groups = [...(currentUser.profile.groups || [])];
    const groupIndex = groups.findIndex(group => group.id === editingGroupId);

    if(editingGroupId && groupIndex === -1) {
        resetGroupEditor();
        renderManageGroupsList();
        return alert("Ce groupe n'existe plus. Vous pouvez en créer un nouveau.");
    }

    if(groupIndex !== -1) {
        groups[groupIndex] = { ...groups[groupIndex], name, athletes: ids, notify, track, avatar: groupEditorAvatar, clubId: currentUser.clubId };
    } else {
        groups.push({ id: 'grp_' + Date.now(), name, athletes: ids, notify, track, avatar: groupEditorAvatar, clubId: currentUser.clubId });
    }

    const saveButton = document.getElementById('btn-save-group');
    saveButton.disabled = true;
    try {
        await savePrivateProfile(currentUser.id, { 'profile.groups': groups });
        currentUser.profile.groups = groups;
        resetGroupEditor();
        renderManageGroupsList();
        renderCoachAthletes();
    } catch(error) {
        console.error("Erreur d'enregistrement du groupe:", error);
        alert("Impossible d'enregistrer le groupe : " + error.message);
    } finally {
        saveButton.disabled = false;
    }
}

function renderManageGroupsList() {
    const groups = (currentUser.profile.groups || []).filter(g => !g.clubId || g.clubId === currentUser.clubId);
    document.getElementById('existing-groups-list').innerHTML = groups.map(g => `
        <div class="existing-group-item ${g.id === editingGroupId ? 'active' : ''}">
            ${g.avatar
                ? `<img class="existing-group-avatar" src="${escapeHtml(g.avatar)}" alt="">`
                : '<span class="existing-group-avatar existing-group-avatar-placeholder" aria-hidden="true">' + uiIcon('users') + '</span>'}
            <div class="existing-group-info"><strong>${escapeHtml(g.name)}</strong><span>${(g.athletes || []).length} membres${g.notify ? ' · ' + uiIcon('bell') + ' Alertes' : ''}${g.track ? ' · Suivi sur l\x27accueil' : ''}</span></div>
            <div class="existing-group-actions">
                <button class="btn-icon" title="Modifier ${escapeHtml(g.name)}" aria-label="Modifier ${escapeHtml(g.name)}" onclick="editGroup('${escapeHtml(g.id)}')">${uiIcon('edit')}</button>
                <button class="btn-icon" title="Supprimer ${escapeHtml(g.name)}" aria-label="Supprimer ${escapeHtml(g.name)}" onclick="deleteGroup('${escapeHtml(g.id)}')">${uiIcon('trash')}</button>
            </div>
        </div>
    `).join('') || "<p class='group-member-empty'>Aucun groupe créé pour ce club.</p>";
}

async function toggleGroupAlerts(groupId) {
    if(!groupId || groupAlertsUpdating.has(groupId)) return;
    const groups = [...(currentUser.profile.groups || [])];
    const groupIndex = groups.findIndex(group => group.id === groupId && (!group.clubId || group.clubId === currentUser.clubId));
    if(groupIndex === -1) return alert("Ce groupe n'existe plus.");

    const groupViewIsOpen = document.getElementById('coach-athletes-view').style.display !== 'none';
    groupAlertsUpdating.add(groupId);
    const notifyCheckbox = document.getElementById('group-view-notify-checkbox');
    if(notifyCheckbox) notifyCheckbox.disabled = true;
    const updatedGroup = { ...groups[groupIndex], notify: !groups[groupIndex].notify };
    groups[groupIndex] = updatedGroup;
    try {
        await savePrivateProfile(currentUser.id, { 'profile.groups': groups });
        currentUser.profile.groups = groups;
        renderCoachAthletes();
        if(document.getElementById('modal-manage-groups').style.display === 'flex') renderManageGroupsList();
        if(groupViewIsOpen) showAthletesGrid(groupId);
    } catch(error) {
        console.error("Erreur de mise à jour des alertes du groupe:", error);
        alert("Impossible de modifier les alertes du groupe : " + error.message);
        if(groupViewIsOpen) showAthletesGrid(groupId);
    } finally {
        groupAlertsUpdating.delete(groupId);
        if(notifyCheckbox) notifyCheckbox.disabled = false;
    }
}

async function handleGroupHomeToggle(checkbox) {
    const groups = [...(currentUser.profile.groups || [])];
    const index = groups.findIndex(group => group.id === viewedGroupId);
    if(index === -1) return;
    const track = checkbox.checked;
    checkbox.disabled = true;
    groups[index] = { ...groups[index], track };
    try {
        await savePrivateProfile(currentUser.id, { 'profile.groups': groups });
        currentUser.profile.groups = groups;
        checkbox.closest('.group-view-notify').classList.toggle('active', track);
    } catch(error) {
        console.error("Erreur d'ajout du groupe à l'accueil :", error);
        checkbox.checked = !track;
        alert("Impossible de modifier l'affichage sur l'accueil : " + error.message);
    } finally {
        checkbox.disabled = false;
    }
}

function handleGroupNotificationToggle(checkbox) {
    checkbox.closest('.group-view-notify').classList.toggle('active', checkbox.checked);
    toggleGroupAlerts(viewedGroupId);
}

// --- COACH ATHLETES VIEW ---
function renderCoachAthletes() {
    document.getElementById('coach-groups-view').style.display = 'grid';
    document.getElementById('coach-athletes-view').style.display = 'none';

    let html = `<div class="card interactive" style="align-items:center; text-align:center; background: var(--action, #1F6FEB); color: white; border:none;" onclick="showAthletesGrid('all')">
                    <div style="width:76px;height:76px;border-radius:50%;overflow:hidden;margin-bottom:0.5rem;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;font-size:1.7rem;font-weight:800;">${getMyClubObj().avatar ? `<img src="${escapeHtml(getMyClubObj().avatar)}" alt="" style="width:100%;height:100%;object-fit:cover;">` : escapeHtml((getMyClubObj().name || 'C').charAt(0).toUpperCase())}</div>
                    <div class="card-title" style="color:white;">${escapeHtml(getMyClubObj().name || 'Mon club')}</div>
                    <div style="font-size:0.9rem; opacity:0.9;">${clubMembers.length} membres</div>
                    ${isClubManager() && currentUser.clubId ? `<button type="button" class="club-card-settings" title="Paramètres du club" aria-label="Paramètres du club" onclick="event.stopPropagation(); openClubSettings()">${CLUB_SETTINGS_ICON}</button>` : ''}
                </div>`;
                
    const currentClubGroups = (currentUser.profile.groups || []).filter(g => !g.clubId || g.clubId === currentUser.clubId);
    if(currentClubGroups.length > 0) {
        currentClubGroups.forEach(g => {
            html += `<div class="card interactive coach-group-card" onclick="showAthletesGrid('${escapeHtml(g.id)}')">
                        ${g.avatar
                            ? `<img class="coach-group-avatar" src="${escapeHtml(g.avatar)}" alt="">`
                            : '<div class="coach-group-icon" aria-hidden="true">' + uiIcon('users') + '</div>'}
                        <div class="card-title">${escapeHtml(g.name)}</div>
                        <div style="font-size:0.9rem; color:var(--text-muted); font-weight:600;">${(g.athletes || []).length} membres</div>
                     </div>`;
        });
    }
    document.getElementById('coach-groups-view').innerHTML = html;
}

function showAthletesGrid(groupId) {
    document.getElementById('coach-groups-view').style.display = 'none';
    document.getElementById('coach-athletes-view').style.display = 'block';
    viewedGroupId = groupId === 'all' ? null : groupId;
    
    let targetAthletes = [];
    let title = "";
    let group = null;

    if(groupId === 'all') {
        targetAthletes = clubMembers;
        title = getMyClubObj().name || "Tous les membres";
    } else {
        group = (currentUser.profile.groups || []).find(x => x.id === groupId && (!x.clubId || x.clubId === currentUser.clubId));
        if(group) {
            title = "Groupe : " + group.name;
            targetAthletes = (group.athletes || []).map(id => clubMembers.find(u => u.id === id)).filter(Boolean);
        }
    }
    
    document.getElementById('current-group-title').textContent = title;
    const notifyControl = document.getElementById('group-view-notify-control');
    const notifyCheckbox = document.getElementById('group-view-notify-checkbox');
    if(notifyControl && notifyCheckbox) {
        notifyControl.style.display = group ? 'inline-flex' : 'none';
        notifyControl.classList.toggle('active', Boolean(group && group.notify));
        notifyCheckbox.checked = Boolean(group && group.notify);
        notifyCheckbox.disabled = Boolean(group && groupAlertsUpdating.has(group.id));
    }
    // « Ajouter à l'écran d'accueil » : le groupe apparaît dans « Suivi de mes groupes » sur l'accueil
    const homeControl = document.getElementById('group-view-home-control');
    const homeCheckbox = document.getElementById('group-view-home-checkbox');
    if(homeControl && homeCheckbox) {
        homeControl.style.display = group ? 'inline-flex' : 'none';
        homeControl.classList.toggle('active', Boolean(group && group.track));
        homeCheckbox.checked = Boolean(group && group.track);
    }

    document.getElementById('coach-athletes-grid').innerHTML = targetAthletes.map(ath => {
        const pending = clubAssignments.filter(a => a.athleteId === ath.id && !a.isDone).length;
        let badge = pending > 0 ? `<span class="status-badge status-done">${pending} attente</span>` : `<span class="status-badge status-alert">0 séance</span>`;
        // Séances en attente / jours d'entraînement annoncés à venir
        const plannedDays = countUpcomingTrainingDays(ath);
        const coverageOk = pending >= plannedDays;
        badge += ` <span class="status-badge training-coverage ${coverageOk ? 'coverage-ok' : 'coverage-low'}" title="${pending} séance${pending > 1 ? 's' : ''} en attente pour ${plannedDays} jour${plannedDays > 1 ? 's' : ''} d'entraînement à venir">${pending}/${plannedDays}</span>`;
        let avatarHtml = `<div style="font-size:2rem; margin-bottom:0.5rem; width:60px; height:60px; display:flex; align-items:center; justify-content:center; background:var(--bg-color); border-radius:50%;">${uiIcon('user')}</div>`;
        if(ath.avatar) avatarHtml = `<img src="${escapeHtml(ath.avatar)}" style="width:60px; height:60px; border-radius:50%; object-fit:cover; margin-bottom:0.5rem;">`;
        return `<div class="card interactive" style="align-items:center; text-align:center;" onclick="openAthleteProfileCoach('${escapeHtml(ath.id)}')">${avatarHtml}<div class="card-title">${escapeHtml(ath.username)} <span style="font-size:0.8rem; opacity:0.7;">(${escapeHtml(getRoleLabel(getClubRole(ath, currentUser.clubId)))})</span></div><div>${badge}</div></div>`;
    }).join('') || "<p style='color:var(--text-muted); grid-column:1/-1; text-align:center;'>Aucun membre dans cette liste.</p>";
}

// Nombre de jours marqués « Entraînement » dans le calendrier du membre, à partir d'aujourd'hui (sans limite).
function countUpcomingTrainingDays(member) {
    const calendar = (member && member.profile && member.profile.calendar) || {};
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    // Les clés sont au format AAAA-MM-JJ : la comparaison de chaînes suit l'ordre chronologique
    return Object.entries(calendar).filter(([key, day]) => key >= todayKey && day && day.active).length;
}

function backToGroupsView() { renderCoachAthletes(); }

let viewedAthleteId = null;
function openAthleteProfileCoach(athId) {
    viewedAthleteId = athId;
    const ath = clubMembers.find(u => u.id === athId);
    if(!ath) return;
    document.getElementById('view-athlete-name').textContent = "Profil de " + ath.username;
    const roleControl = document.getElementById('view-athlete-role-control');
    const roleSelect = document.getElementById('view-athlete-role');
    if(roleControl && roleSelect) {
        roleControl.style.display = isClubManager() ? 'block' : 'none';
        roleSelect.value = getClubRole(ath, currentUser.clubId);
        enhanceRoleChoices(roleSelect);
    }
    document.getElementById('view-athlete-objectives').textContent = ath.profile.objectives || "Aucun objectif.";
    document.getElementById('view-athlete-comps').innerHTML = ath.profile.competitions.map(c => `<div class="comp-item"><b>${escapeHtml(c.type)}</b> - ${escapeHtml(c.place)}<br><span style="font-size:0.9rem; color:var(--text-muted);">${escapeHtml(c.feeling)}</span></div>`).join('') || "<p style='color:var(--text-muted);'>Aucune compétition.</p>";

    renderRadarChart('chart-t1-coach', ath.profile.skillsT1, "Technique & Gestuelle", 'rgba(91, 155, 255, 0.5)');
    renderRadarChart('chart-t2-coach', ath.profile.skillsT2, 'Physique & Mental', 'rgba(46, 230, 166, 0.5)');
    selectedUserIdForCalendar = ath.id; renderCalendar('coach-view-calendar-container');
    renderMemberCycles(ath.id);
    renderAthleteBell(ath.id);

    switchAthleteViewTab('profil');
    openModal('modal-view-athlete');
}

function switchAthleteViewTab(tab) {
    document.getElementById('btn-tab-ath-profil').classList.toggle('active', tab === 'profil');
    document.getElementById('btn-tab-ath-hist').classList.toggle('active', tab === 'historique');
    document.getElementById('coach-ath-view-profil').style.display = tab === 'profil' ? 'block' : 'none';
    document.getElementById('coach-ath-view-historique').style.display = tab === 'historique' ? 'block' : 'none';
    
    if(tab === 'historique') {
        renderCoachAthleteHistory();
    }
}

function canCoachViewAssignedSession(assignment, session) {
    if(!assignment) return false;
    if(isClubManager(currentUser, currentUser.clubId)) return true;
    if(!session) return false;
    if(assignment.clubId !== currentUser.clubId || session.clubId !== currentUser.clubId) return false;
    return session.authorId === currentUser.id ||
        session.isShared === true;
}

async function renderCoachAthleteHistory() {
    const assignments = clubAssignments.filter(assignment => assignment.athleteId === viewedAthleteId);
    let historySessions = clubSessions;
    if(isClubManager(currentUser, currentUser.clubId)) {
        const loadedSessionIds = new Set(clubSessions.map(session => session.id));
        const missingSessionIds = [...new Set(assignments
            .filter(assignment => !assignment.sessionSnapshot)
            .map(assignment => assignment.sessionId))]
            .filter(sessionId => !loadedSessionIds.has(sessionId));
        try {
            const extraSessions = await Promise.all(missingSessionIds.map(loadSessionOnce));
            historySessions = [...clubSessions, ...extraSessions.filter(Boolean)];
        } catch(error) {
            console.error("Erreur de chargement des séances attribuées:", error);
            alert("Impossible de charger certaines séances de l'historique : " + error.message);
        }
    }

    const current = assignments
        .filter(assignment => !assignment.isDone)
        .sort((a, b) => (b.assignedAt || b.createdAt || 0) - (a.assignedAt || a.createdAt || 0));
    const done = assignments
        .filter(assignment => assignment.isDone)
        .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

    const renderCard = (assignment, isDone) => {
        const session = assignment.sessionSnapshot || historySessions.find(item => item.id === assignment.sessionId);
        const canView = canCoachViewAssignedSession(assignment, session);
        const rpeWarning = isDone && assignment.avgRpe >= 8 ? 'alert-rpe' : '';
        const cardClass = canView ? 'card interactive' : 'card coach-session-locked';
        const openHandler = canView ? `onclick="viewSessionReadonly('${escapeHtml(assignment.id)}')"` : 'aria-disabled="true"';
        const sessionTitle = session ? session.name : 'Séance indisponible';
        const deleteButton = hasCoachRights() && assignment.clubId === currentUser.clubId
            ? `<button class="btn-icon coach-history-delete" type="button" title="Supprimer cette attribution" aria-label="Supprimer l’attribution de ${escapeHtml(sessionTitle)}" onclick="event.stopPropagation(); deleteAssignment('${escapeHtml(assignment.id)}', true)">${uiIcon('trash')}</button>`
            : '';
        return `<div class="${cardClass} ${rpeWarning}" ${openHandler}>
                    <div class="card-header">
                        <span class="card-category">${isDone ? `RPE Moyen : ${assignment.avgRpe ? assignment.avgRpe.toFixed(1) : '-'}` : 'En cours'}</span>
                        <div class="coach-session-card-status">
                            ${renderVideoBadge(assignment)}
                            ${isDone ? '<span class="status-badge status-done">Terminée</span>' : '<span class="status-badge status-alert">À réaliser</span>'}
                            ${canView ? '' : '<span class="session-access-lock" title="Détail non accessible" aria-label="Détail non accessible">' + uiIcon('lock') + '</span>'}
                            ${deleteButton}
                        </div>
                    </div>
                    <div class="card-title">${escapeHtml(sessionTitle)}</div>
                    ${canView ? '' : '<div class="session-access-note">Le détail de cette séance n’est pas accessible.</div>'}
                    <div style="font-size:0.85rem; color:var(--text-muted); margin-top:0.5rem;">${isDone && assignment.doneAt ? new Date(assignment.doneAt).toLocaleDateString('fr-FR') : ''}</div>
                </div>`;
    };

    document.getElementById('coach-ath-current-sessions').innerHTML = current.map(assignment => renderCard(assignment, false)).join('') ||
        "<p class='coach-history-empty'>Aucune séance en cours.</p>";
    const complete = isAssignmentHistoryComplete(viewedAthleteId);
    document.getElementById('coach-ath-history-list').innerHTML = done.map(assignment => renderCard(assignment, true)).join('') ||
        `<p class='coach-history-empty'>${complete ? 'Aucune séance réalisée.' : 'Aucune séance réalisée ces 2 dernières semaines.'}</p>`;
    // Séances terminées depuis plus de 2 semaines : chargées seulement si le coach les demande
    const more = document.getElementById('coach-ath-history-more');
    if(more) more.innerHTML = complete ? ''
        : `<button type="button" class="btn-outline show-more-button" onclick="showOlderAssignments(this)">${uiIcon('chevron-down')}Voir plus ancien</button>`;
}

async function showOlderAssignments(button) {
    const athleteId = viewedAthleteId;
    if(button) {
        button.disabled = true;
        button.textContent = 'Chargement…';
    }
    try {
        await loadFullAssignmentHistory(athleteId);
    } catch(error) {
        console.error("Erreur de chargement de l'historique:", error);
        alert("Impossible de charger les séances plus anciennes : " + error.message);
    }
    if(viewedAthleteId === athleteId) renderCoachAthleteHistory();
}

async function viewSessionReadonly(assId) {
    const a = clubAssignments.find(x => x.id === assId);
    if(!a) {
        alert("Cette séance n'est plus disponible.");
        return;
    }
    const isManager = isClubManager(currentUser, currentUser.clubId);
    let s = a.sessionSnapshot || clubSessions.find(x => x.id === a.sessionId);
    if(!s && isManager) {
        try {
            s = await loadSessionOnce(a.sessionId);
        } catch(error) {
            console.error("Erreur de chargement de la séance:", error);
            alert("Impossible de charger le détail de la séance : " + error.message);
            return;
        }
    }
    if(!canCoachViewAssignedSession(a, s)) {
        alert("Accès refusé : cette séance n'est ni personnelle, ni partagée dans le club.");
        return;
    }
    if(!s) {
        alert("Le détail de cette séance n'est plus disponible.");
        return;
    }

    document.getElementById('view-session-title').textContent = s.name + " (Lecture Seule)";
    document.getElementById('view-session-athlete-form').style.display = 'none';
    document.getElementById('view-session-coach-readonly').style.display = 'block';
    document.getElementById('view-session-coach-report').style.display = 'block';

    let sessionBlocks = getAssignmentBlocks(a, s);
    if(isManager && (!a.sessionSnapshot || sessionBlocks.length < (s.blocks || []).length)) {
        try {
            const blockIds = (s.blocks || []).map(block => typeof block === 'string' ? block : block.id);
            sessionBlocks = await Promise.all(blockIds.map(async (blockId, index) => {
                const snapshotBlock = a.sessionSnapshot && a.sessionSnapshot.blocks[index];
                if(snapshotBlock) return snapshotBlock;
                const cachedBlock = clubBlocks.find(block => block.id === blockId);
                if(cachedBlock) return cachedBlock;
                if(!blockId) return null;
                const blockSnap = await db.collection('blocks').doc(blockId).get();
                return blockSnap.exists ? { id: blockSnap.id, ...blockSnap.data() } : null;
            }));
        } catch(error) {
            console.error("Erreur de chargement des blocs de la séance:", error);
            alert("Impossible de charger les exercices de la séance : " + error.message);
            return;
        }
    }

    document.getElementById('view-session-content-coach').innerHTML = sessionBlocks.map((b, i) => {
        let rpeHtml = '';
        if(b && b.category !== 'Débrief') {
            const blockRpeVal = (a.blockRpes && a.blockRpes[b.id]) ? a.blockRpes[b.id] : '-';
            rpeHtml = `<div class="block-effort-given">Effort ressenti : <strong>${blockRpeVal}${blockRpeVal === '-' ? '' : '/10'}</strong></div>`;
        }
        return b ? `<div class="session-view-block"${categoryColorStyle(b.category)}>
                    <div class="card-category" style="margin-bottom:0.5rem;">${escapeHtml(b.category)}</div>
                    <div style="font-weight:800; font-size:1.1rem; margin-bottom:0.5rem;">${i+1}. ${escapeHtml(b.title)}</div>
                    <div style="white-space:pre-wrap; font-size:0.95rem; color:var(--text-muted);">${renderBlockContent(b)}</div>
                    ${rpeHtml}
                </div>` : '';
    }).join('');
    
    document.getElementById('ro-val-plaisir').textContent = a.plaisir || '-';
    document.getElementById('ro-val-diff').textContent = a.difficulte || '-';
    document.getElementById('ro-val-fatigue').textContent = a.fatigue || '-';
    document.getElementById('ro-val-note').textContent = a.annotation || 'Aucune note renseignée.';
    renderCoachSessionVideos(a);
    openModal('modal-view-session');
}

// --- ATHLETE : SESSIONS & EXECUTION ---

// Couleur unie qui glisse du vert (effort faible) au rouge (effort maximal).
function getRPEColor(val) {
    const v = Math.min(10, Math.max(1, parseInt(val, 10) || 1));
    // 1 → menthe, 5 → orange doux, 10 → rouge (lisibles sur fond sombre, texte foncé dessus)
    const scale = ['#2EE6A6', '#4FE0A0', '#7AD98F', '#A6D27F', '#D2C46F', '#FFB25E', '#FF9A5A', '#FF8259', '#FF6F62', '#FF6B6B'];
    return scale[v - 1];
}

function getRPEInfo(val) {
    const v = parseInt(val);
    const color = getRPEColor(v);
    // Libellés courts : l'étiquette a une largeur fixe pour que la carte ne change pas de taille.
    if (v <= 3) return { text: `${v}/10 · Très facile`, color };
    if (v <= 5) return { text: `${v}/10 · Modéré`, color };
    if (v <= 7) return { text: `${v}/10 · Difficile`, color };
    if (v <= 9) return { text: `${v}/10 · Très dur`, color };
    return { text: '10/10 · Maximal', color };
}

// Bilan de la séance (plaisir, difficulté, fatigue) : échelle de 1 à 10 en cases, comme l'effort ressenti.
// La valeur reste dans le champ caché (#session-plaisir…) lu à la validation.
function updateReviewSlider(input, valueId) {
    if(!input) return;
    const value = Math.min(10, Math.max(1, parseInt(input.value, 10) || 5));
    input.value = value;
    const valueEl = document.getElementById(valueId);
    if(valueEl) valueEl.textContent = value;
    const scale = document.querySelector(`.review-scale[data-for="${input.id}"]`);
    if(!scale) return;
    scale.innerHTML = Array.from({ length: 10 }, (_, index) => index + 1).map(item =>
        `<button type="button" class="sv-effort-value${item === value ? ' is-selected' : ''}" aria-pressed="${item === value}" aria-label="${item} sur 10" onclick="setReviewValue('${input.id}', '${valueId}', ${item})">${item}</button>`
    ).join('');
}
function setReviewValue(inputId, valueId, value) {
    const input = document.getElementById(inputId);
    if(!input) return;
    input.value = value;
    updateReviewSlider(input, valueId);
}

// Affiche/masque le chronomètre (placé dans l'en-tête collant de la séance). Sans argument : bascule.
function toggleChrono(show) {
    const container = document.getElementById('chrono-container');
    const button = document.getElementById('btn-show-chrono');
    if(!container) return;
    const visible = typeof show === 'boolean' ? show : container.style.display !== 'block';
    container.style.display = visible ? 'block' : 'none';
    if(button) {
        button.setAttribute('aria-label', visible ? 'Masquer le chronomètre' : 'Afficher le chronomètre');
        button.setAttribute('aria-expanded', String(visible));
        button.classList.toggle('active', visible);
    }
}

function setChronoAvailable(available) {
    const button = document.getElementById('btn-show-chrono');
    if(button) button.style.display = available ? '' : 'none';
    toggleChrono(false);
}

function updateRPEBadgeUI(inputEl) {
    const info = getRPEInfo(inputEl.value);
    inputEl.style.setProperty('--rpe-color', info.color);
    const badge = inputEl.previousElementSibling.querySelector('.rpe-badge');
    if (badge) {
        badge.textContent = info.text;
        badge.style.backgroundColor = info.color;
    }
}

// === ACCUEIL ===
// Athlète : sa prochaine séance, sa semaine, ses séances à faire et son historique.
// Encadrant (initiateur et plus) : tableau de bord pour anticiper (cours à préparer, séances en cours, retours).
const HOME_DAY_MS = 24 * 60 * 60 * 1000;
const HOME_WEEK_DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
let homeShowAllHistory = false;

function getHomeWeekStart() {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return date.getTime();
}
function formatHomeNumber(value) {
    return Number.isFinite(value) ? value.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : '–';
}
function formatHomeDay(iso) {
    const today = schoolToday();
    const tomorrow = schoolIsoDate(new Date(Date.now() + HOME_DAY_MS));
    if(iso === today) return "Aujourd'hui";
    if(iso === tomorrow) return 'Demain';
    const label = formatSchoolDate(iso);
    return label.charAt(0).toUpperCase() + label.slice(1);
}
function formatHomeAgo(timestamp) {
    const minutes = Math.max(1, Math.round((Date.now() - (timestamp || 0)) / 60000));
    if(minutes < 60) return `il y a ${minutes} min`;
    const hours = Math.round(minutes / 60);
    if(hours < 24) return `il y a ${hours} h`;
    const days = Math.round(hours / 24);
    return `il y a ${days} j`;
}
function getHomeGreeting() {
    const name = String(currentUser.username || '').trim().split(/\s+/)[0];
    const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    return `<div class="home-greeting"><p>${escapeHtml(date.charAt(0).toUpperCase() + date.slice(1))}</p><h2>Bonjour${name ? ' ' + escapeHtml(name) : ''}</h2></div>`;
}
function renderHomeStat(value, label) {
    return `<div class="home-stat"><strong>${escapeHtml(String(value))}</strong><span>${escapeHtml(label)}</span></div>`;
}
// Mini graphique : séances terminées chaque jour de la semaine en cours
function renderHomeWeekBars(doneThisWeek, ariaLabel) {
    const weekStart = getHomeWeekStart();
    const todayIndex = (new Date().getDay() + 6) % 7;
    const counts = HOME_WEEK_DAYS.map((_, index) => doneThisWeek.filter(a => {
        const day = Math.floor(((a.doneAt || 0) - weekStart) / HOME_DAY_MS);
        return day === index;
    }).length);
    const max = Math.max(1, ...counts);
    return `<div class="home-week-bars" role="img" aria-label="${escapeHtml(ariaLabel)}">${counts.map((count, index) =>
        `<div class="home-week-bar${index === todayIndex ? ' is-today' : ''}"><span style="height:${count ? Math.max(18, Math.round(count / max * 100)) : 6}%"${count ? '' : ' class="is-empty"'}></span><small>${HOME_WEEK_DAYS[index]}</small></div>`
    ).join('')}</div>`;
}
// Semaine de l'athlète, du lundi au dimanche : jours où une séance est prévue (calendrier rempli par
// le coach, cours de l'école) et jours où une séance a été faite (menthe, avec une coche).
function renderHomeWeekPlan(doneAssignments) {
    const weekStart = getHomeWeekStart();
    const today = schoolToday();
    const calendar = (currentUser.profile && currentUser.profile.calendar) || {};
    const courseDates = new Set((typeof schoolStudentViews !== 'undefined' ? schoolStudentViews : []).flatMap(view => view.dates || []));
    let doneCount = 0;
    let plannedCount = 0;
    const days = HOME_WEEK_DAYS.map((letter, index) => {
        const date = new Date(weekStart);
        date.setDate(date.getDate() + index);
        const iso = schoolIsoDate(date);
        const entry = calendar[iso];
        const competition = entry && entry.status === 'competition';
        const planned = Boolean(entry && (entry.status === 'training' || entry.active)) || courseDates.has(iso);
        const dayStart = date.getTime();
        const done = doneAssignments.some(a => (a.doneAt || 0) >= dayStart && (a.doneAt || 0) < dayStart + HOME_DAY_MS);
        if(done) doneCount++;
        if(planned || competition) plannedCount++;
        const state = done ? 'done' : competition ? 'competition' : planned ? (iso < today ? 'missed' : 'planned') : 'free';
        const label = { done: 'séance faite', competition: 'compétition', planned: 'séance prévue', missed: 'séance prévue non faite', free: 'pas de séance prévue' }[state];
        return `<div class="week-day is-${state}${iso === today ? ' is-today' : ''}" title="${escapeHtml(formatSchoolDate(iso))} : ${label}">
            <span class="week-day-letter">${letter}</span>
            <span class="week-day-dot" aria-hidden="true">${state === 'done' ? uiIcon('check') : date.getDate()}</span>
            <span class="sr-only">${escapeHtml(formatSchoolDate(iso))} : ${label}</span>
        </div>`;
    }).join('');
    const summary = plannedCount
        ? `${doneCount} faite${doneCount > 1 ? 's' : ''} · ${plannedCount} prévue${plannedCount > 1 ? 's' : ''}`
        : `${doneCount} séance${doneCount > 1 ? 's' : ''} faite${doneCount > 1 ? 's' : ''}`;
    return `<section class="home-section">
            <div class="home-section-head"><h3>Ma semaine</h3><span>${summary}</span></div>
            <div class="week-plan">${days}</div>
            <p class="week-legend"><span class="week-legend-item is-planned">Séance prévue</span><span class="week-legend-item is-done">Séance faite</span></p>
        </section>`;
}

function getAssignerName(assignment) {
    const member = assignment && assignment.assignerId && clubMembers.find(user => user.id === assignment.assignerId);
    return member ? member.username || '' : '';
}

// Un encadrant choisit son écran d'accueil : « Coach » (tableau de bord) ou « Grimpeur » (ses propres séances).
// Le choix est mémorisé sur l'appareil, par compte.
function getHomeViewStorageKey() {
    return 'tt-home-view:' + (currentUser ? currentUser.id : '');
}
function getHomeView() {
    if(!currentUser || !canCreateSessions()) return 'athlete';
    try { return localStorage.getItem(getHomeViewStorageKey()) === 'athlete' ? 'athlete' : 'coach'; } catch(error) { return 'coach'; }
}
function isHomeCoachView() {
    return getHomeView() === 'coach';
}
function setHomeView(view) {
    try { localStorage.setItem(getHomeViewStorageKey(), view === 'athlete' ? 'athlete' : 'coach'); } catch(error) { /* stockage indisponible */ }
    renderAthleteSessions();
}

function renderAthleteSessions() {
    const canCoach = canCreateSessions();
    const coachView = isHomeCoachView();
    const viewSwitch = document.getElementById('home-view-switch');
    viewSwitch.hidden = !canCoach;
    viewSwitch.querySelectorAll('button').forEach(button => {
        const selected = button.dataset.view === (coachView ? 'coach' : 'athlete');
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
    document.getElementById('home-coach').hidden = !coachView;
    document.getElementById('home-athlete').hidden = coachView;
    if(coachView) {
        renderHomeCoach();
        return;
    }
    renderHomeAthlete();
}

function renderHomeAthlete() {
    const myAss = clubAssignments.filter(a => a.athleteId === currentUser.id);
    const todo = myAss.filter(a => !a.isDone).sort((a, b) => (a.assignedAt || 0) - (b.assignedAt || 0));
    const done = myAss.filter(a => a.isDone).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
    const next = todo.find(a => getAssignmentSession(a));

    // Prochaine séance : la plus ancienne séance à faire
    let hero;
    if(next) {
        const session = getAssignmentSession(next);
        const nextBlocks = getAssignmentBlocks(next, session);
        const blockCount = nextBlocks.length;
        const assigner = getAssignerName(next);
        const duration = estimateSessionSeconds(nextBlocks);
        const intensity = getSessionIntensity(session);
        hero = `<section class="home-hero">
            <div class="home-hero-top"><span class="home-eyebrow">Prochaine séance</span><span class="home-badge">À faire</span></div>
            <h3>${escapeHtml(session.name || 'Séance')}</h3>
            <div class="home-stats">
                ${duration ? renderHomeStat(formatDuration(Math.max(60, Math.round(duration / 60) * 60)), 'durée estimée') : ''}
                ${intensity ? renderHomeStat(intensity + '/10', 'intensité') : ''}
                ${renderHomeStat(blockCount, blockCount > 1 ? 'exercices' : 'exercice')}
            </div>
            ${assigner ? `<p class="home-muted">Proposée par ${escapeHtml(assigner)}</p>` : ''}
            <button type="button" class="btn-primary home-hero-button" onclick="openSessionAthlete('${escapeHtml(next.id)}')">Commencer la séance</button>
        </section>`;
    } else {
        hero = `<section class="home-hero home-hero-empty">
            <span class="home-eyebrow">Prochaine séance</span>
            <h3>Rien à faire pour le moment</h3>
            <p class="home-muted">Vos coachs ne vous ont pas encore attribué de nouvelle séance.</p>
        </section>`;
    }

    // Prochain cours de l'école d'escalade (élève inscrit)
    const today = schoolToday();
    const nextCourse = (typeof schoolStudentViews !== 'undefined' ? schoolStudentViews : [])
        .map(view => ({ view, date: (view.dates || []).find(date => date >= today) }))
        .filter(item => item.date)
        .sort((a, b) => a.date.localeCompare(b.date))[0];
    const courseCard = nextCourse ? `<section class="home-row-card">
            <span class="home-dot" style="--dot:${getCourseColor(nextCourse.view)};"></span>
            <div class="home-row-main"><strong>${escapeHtml(nextCourse.view.courseName || 'Cours')}</strong><span>Prochain cours · ${escapeHtml(formatHomeDay(nextCourse.date))}${nextCourse.view.startTime ? ' · ' + escapeHtml(nextCourse.view.startTime) : ''}</span></div>
        </section>` : '';

    // Réponses du coach à mes vidéos, pas encore lues sur cet appareil
    const answered = myAss.filter(hasUnseenVideoComment);
    const answersCard = answered.length ? `<section class="home-section">
            <div class="home-section-head"><h3>Réponse de votre coach</h3></div>
            <div class="home-list">${answered.slice(0, 3).map(a => {
                const session = getAssignmentSession(a);
                return `<button type="button" class="home-row-card home-row-link" onclick="openSessionAthlete('${escapeHtml(a.id)}')">
                    <span class="home-row-main"><strong>${escapeHtml((session && session.name) || 'Séance')}</strong><span>Votre coach a commenté votre vidéo.</span></span>
                    <span class="home-row-chevron" aria-hidden="true">›</span>
                </button>`;
            }).join('')}</div>
        </section>` : '';

    const week = renderHomeWeekPlan(done);

    document.getElementById('home-athlete-summary').innerHTML = getHomeGreeting() + hero + answersCard + courseCard + week;
    renderAthleteSessionLists(todo.filter(a => a !== next), done);
}

function renderAthleteSessionLists(todo, done) {
    const renderCard = (a) => {
        const s = getAssignmentSession(a); if(!s) return '';
        const blockCount = getAssignmentBlocks(a, s).length;
        let assignerStr = '';
        if(a.assignerId) {
            const c = clubMembers.find(u=>u.id===a.assignerId);
            if(c) assignerStr = `<span style="font-size:0.75rem; background:var(--surface-subtle); color:var(--text-muted); padding:2px 6px; border-radius:4px; margin-left:8px;">Attribué par ${escapeHtml(c.username)}</span>`;
        }
        const deleteTitle = a.isDone ? "Supprimer de l'historique" : "Supprimer de mes séances";
        return `<div class="card interactive" onclick="openSessionAthlete('${escapeHtml(a.id)}')"><div class="card-header" style="align-items:center;"><span class="card-category">Entraînement</span><div style="display:flex; align-items:center; gap:0.5rem; margin-left:auto;">${renderVideoBadge(a)}${a.isDone ? '<span class="status-badge status-done">' + uiIcon('check') + ' Fait</span>' : ''}<button class="btn-icon" style="color:var(--danger); padding:2px;" title="${deleteTitle}" onclick="event.stopPropagation(); deleteAssignment('${escapeHtml(a.id)}')">${uiIcon('trash')}</button></div></div><div class="card-title">${escapeHtml(s.name)}</div><p style="font-size:0.95rem; color:var(--text-muted); margin:0;">${blockCount} exercices ${assignerStr}</p></div>`;
    };
    
    const todoGrid = document.getElementById('classic-sessions-grid');
    todoGrid.innerHTML = todo.map(renderCard).join('');
    // Titre « à réaliser » masqué quand la prochaine séance (en haut) est la seule
    todoGrid.previousElementSibling.hidden = todo.length === 0;
    todoGrid.hidden = todo.length === 0;
    const visibleDone = homeShowAllHistory ? done : done.slice(0, 4);
    document.getElementById('done-sessions-grid').innerHTML = (visibleDone.map(renderCard).join('') || "<p class='home-muted'>Aucune séance réalisée pour le moment.</p>") +
        (done.length > 4 ? `<button type="button" class="btn-text home-more" onclick="homeShowAllHistory = !homeShowAllHistory; renderAthleteSessions();">${homeShowAllHistory ? "Réduire l'historique" : `Voir tout l'historique (${done.length})`}</button>` : '');
}

// Tableau de bord du coach : une question par bloc, des phrases simples, une seule action par ligne.
function renderHomeCoach() {
    const container = document.getElementById('home-coach');
    const me = currentUser.id;
    const coach = hasCoachRights();
    const today = schoolToday();
    const parts = [getHomeGreeting()];

    // 1. À traiter : ce qui attend une réponse du coach (demandes de rôle, vidéos des athlètes)
    const roleRequests = isClubManager() ? clubRoleRequests.filter(request => request.status === 'pending') : [];
    // Vidéos envoyées pour les séances que j'ai attribuées, pas encore commentées (les plus récentes d'abord)
    const lastVideoAt = a => Math.max(0, ...getVideosAwaitingComment(a).map(video => Number(video.uploadedAt) || 0));
    const videoAssignments = coach
        ? clubAssignments.filter(a => a.assignerId === me && getVideosAwaitingComment(a).length).sort((a, b) => lastVideoAt(b) - lastVideoAt(a))
        : [];
    if(roleRequests.length || videoAssignments.length) {
        const roleRow = roleRequests.length ? `<button type="button" class="home-row-card home-row-link" onclick="openNotificationCenter('activity')">
                <span class="home-row-main"><strong>${roleRequests.length} demande${roleRequests.length > 1 ? 's' : ''} de rôle en attente</strong><span>Un membre souhaite devenir encadrant : acceptez ou refusez.</span></span>
                <span class="home-row-chevron" aria-hidden="true">›</span>
            </button>` : '';
        const videoRows = videoAssignments.slice(0, 4).map(a => {
            const athlete = clubMembers.find(member => member.id === a.athleteId);
            const session = a.sessionSnapshot || clubSessions.find(item => item.id === a.sessionId);
            const count = getVideosAwaitingComment(a).length;
            return `<button type="button" class="home-row-card home-row-link" onclick="viewSessionReadonly('${escapeHtml(a.id)}')">
                <span class="home-row-main"><strong>${escapeHtml((athlete && athlete.username) || 'Athlète')} · ${escapeHtml((session && session.name) || 'Séance')}</strong><span>${count} vidéo${count > 1 ? 's' : ''} à regarder · ${escapeHtml(formatHomeAgo(lastVideoAt(a)))}</span></span>
                <span class="home-row-chevron" aria-hidden="true">›</span>
            </button>`;
        }).join('');
        parts.push(`<section class="home-section">
            <div class="home-section-head"><h3>À traiter</h3>${videoAssignments.length > 4 ? `<span>${videoAssignments.length} séances avec vidéos</span>` : ''}</div>
            ${videoAssignments.length ? '<p class="home-hint">Vos athlètes attendent votre avis : regardez leurs vidéos et répondez sous chacune.</p>' : ''}
            <div class="home-list">${roleRow}${videoRows}</div>
        </section>`);
    }

    // 2. Mes prochains cours : la séance de chaque cours des 14 prochains jours est-elle prévue ?
    const courses = typeof getMyCourses === 'function' && isSchoolEnabled() ? getMyCourses() : [];
    const horizon = schoolIsoDate(new Date(Date.now() + 13 * HOME_DAY_MS));
    const upcoming = courses.flatMap(course => (course.dates || [])
        .filter(date => date >= today && date <= horizon)
        .map(date => ({ course, date, entry: course.sessionByDate && course.sessionByDate[date] })))
        .sort((a, b) => a.date.localeCompare(b.date) || String(a.course.startTime || '').localeCompare(String(b.course.startTime || '')));
    if(upcoming.length) {
        const missing = upcoming.filter(item => !item.entry).length;
        parts.push(`<section class="home-section">
            <div class="home-section-head"><h3>Mes prochains cours</h3>${missing ? `<span class="home-badge">${missing} à préparer</span>` : '<span>Tout est prêt</span>'}</div>
            <p class="home-hint">Choisissez à l'avance la séance de chaque cours.</p>
            <div class="home-list">${upcoming.slice(0, 4).map(({ course, date, entry }) => {
                const courseId = escapeHtml(course.id);
                const action = entry
                    ? `<button type="button" class="btn-outline home-row-button" onclick="viewCourseSession('${courseId}', '${escapeHtml(date)}')">Voir</button>`
                    : (canRunCourse(course) ? `<button type="button" class="btn-primary home-row-button" onclick="openCourseSessionPicker('${courseId}', '${escapeHtml(date)}')">Choisir</button>` : '');
                return `<div class="home-row-card${entry ? '' : ' is-missing'}">
                    <span class="home-dot" style="--dot:${getCourseColor(course)};"></span>
                    <div class="home-row-main">
                        <strong>${escapeHtml(course.name || 'Cours')}</strong>
                        <span class="home-row-when">${escapeHtml(formatHomeDay(date))}${course.startTime ? ' · ' + escapeHtml(course.startTime) : ''}</span>
                        <span class="home-row-status">${entry ? 'Séance : ' + escapeHtml(entry.name || 'prévue') : 'Pas encore de séance'}</span>
                    </div>
                    ${action}
                </div>`;
            }).join('')}</div>
            ${upcoming.length > 4 ? `<button type="button" class="btn-text home-more" onclick="switchTab('school')">Voir tous mes cours (${upcoming.length})</button>` : ''}
        </section>`);
    }

    if(coach) {
        // 3. Suivi de mes groupes : pour chaque membre, séances en attente / jours d'entraînement à venir
        //    (même calcul que dans la vue du groupe). Les membres à qui il manque des séances passent en premier.
        const groups = (currentUser.profile.groups || []).filter(group => !group.clubId || group.clubId === currentUser.clubId);
        const tracked = groups.filter(group => group.track);
        if(tracked.length) {
            parts.push(`<section class="home-section">
                <div class="home-section-head"><h3>Suivi de mes groupes</h3></div>
                <p class="home-hint">Séances en attente / jours d'entraînement prévus. En menthe : il manque des séances à planifier.</p>
                ${tracked.map(group => {
                    const members = (group.athletes || []).map(id => clubMembers.find(member => member.id === id)).filter(Boolean)
                        .map(member => {
                            const pending = clubAssignments.filter(a => a.athleteId === member.id && !a.isDone).length;
                            const planned = countUpcomingTrainingDays(member);
                            return { member, pending, planned, missing: Math.max(0, planned - pending) };
                        })
                        .sort((a, b) => b.missing - a.missing || String(a.member.username || '').localeCompare(String(b.member.username || ''), 'fr'));
                    const toPlan = members.reduce((sum, item) => sum + item.missing, 0);
                    return `<div class="home-group">
                        <div class="home-group-head">
                            <strong>${escapeHtml(group.name || 'Groupe')}</strong>
                            ${toPlan ? `<span class="home-badge">${toPlan} à planifier</span>` : '<span class="home-group-ok">À jour</span>'}
                        </div>
                        <div class="home-member-list">${members.map(({ member, pending, planned, missing }) => {
                            const name = member.username || 'Membre';
                            const avatar = member.avatar
                                ? `<img src="${escapeHtml(member.avatar)}" alt="" class="home-avatar">`
                                : `<span class="home-avatar" aria-hidden="true">${escapeHtml(name.slice(0, 2).toUpperCase())}</span>`;
                            return `<button type="button" class="home-member${missing ? ' is-short' : ''}" onclick="openAthleteProfileCoach('${escapeHtml(member.id)}')" aria-label="${escapeHtml(name)} : ${pending} séance${pending > 1 ? 's' : ''} en attente pour ${planned} jour${planned > 1 ? 's' : ''} d'entraînement">
                                ${avatar}
                                <span class="home-member-name">${escapeHtml(name)}</span>
                                <span class="home-member-count">${pending}/${planned}</span>
                            </button>`;
                        }).join('') || '<p class="home-muted">Aucun membre dans ce groupe.</p>'}</div>
                    </div>`;
                }).join('')}
            </section>`);
        } else if(groups.length) {
            parts.push(`<section class="home-section">
                <div class="home-section-head"><h3>Suivi de mes groupes</h3></div>
                <div class="home-row-card"><span class="home-row-main"><strong>Suivez vos groupes d'ici</strong><span>Dans « Membres du club › Gérer mes groupes », cochez « Afficher le suivi sur l'accueil ».</span></span></div>
            </section>`);
        }
    }

    // 5. Rappel discret : le coach a lui-même des séances à faire (vue « Grimpeur »)
    const myTodo = clubAssignments.filter(a => a.athleteId === me && !a.isDone && getAssignmentSession(a)).length;
    if(myTodo) {
        parts.push(`<button type="button" class="home-row-card home-row-link" onclick="setHomeView('athlete')">
            <span class="home-row-main"><strong>Vous avez ${myTodo} séance${myTodo > 1 ? 's' : ''} à faire</strong><span>Passez en vue « Grimpeur » pour les voir.</span></span>
            <span class="home-row-chevron" aria-hidden="true">›</span>
        </button>`);
    }

    if(parts.length === 1) {
        parts.push(`<section class="home-hero home-hero-empty"><h3>Rien d'urgent</h3><p class="home-muted">Vos prochains cours et le suivi de vos groupes apparaîtront ici.</p></section>`);
    }
    container.innerHTML = parts.join('');
}

// Depuis l'accueil : ouvre le groupe dans l'onglet « Membres du club »
function openTrackedGroup(groupId) {
    switchTab('coach-athletes');
    showAthletesGrid(groupId);
}

function updateAthleteClubMemberSearch(value) {
    athleteClubMemberSearch = value.trim().toLocaleLowerCase('fr');
    renderAthleteClubMembers();
}

function renderAthleteClubMembers() {
    const title = document.getElementById('athlete-club-members-title');
    const grid = document.getElementById('athlete-club-members-grid');
    if(!title || !grid) return;
    title.textContent = getMyClubObj().name || 'mon club';

    const members = clubMembers
        .filter(member => (member.username || '').toLocaleLowerCase('fr').includes(athleteClubMemberSearch))
        .sort((a, b) => (a.username || '').localeCompare(b.username || '', 'fr'));
    grid.innerHTML = members.map(member => {
        const avatar = member.avatar
            ? `<img src="${escapeHtml(member.avatar)}" alt="" class="athlete-club-member-avatar">`
            : `<div class="athlete-club-member-avatar athlete-club-member-placeholder" aria-hidden="true">${uiIcon('user')}</div>`;
        return `<article class="card athlete-club-member-card">
                    ${avatar}
                    <div class="card-title">${escapeHtml(member.username || 'Membre')}</div>
                    <span class="card-category">${escapeHtml(getRoleLabel(getClubRole(member, currentUser.clubId)))}</span>
                    ${isClubManager() ? `<button type="button" class="btn-outline athlete-club-member-role" onclick="openMemberRoleModal('${escapeHtml(member.id)}')">${uiIcon('users')}Rôle</button>` : ''}
                </article>`;
    }).join('') || `<p class="athlete-club-empty">${athleteClubMemberSearch ? 'Aucun membre ne correspond à cette recherche.' : 'Aucun membre trouvé dans ce club.'}</p>`;
}

function updateAthleteClubSessionSearch(value) {
    athleteClubSessionSearch = value.trim().toLocaleLowerCase('fr');
    renderAthleteClubSessions();
}

function renderAthleteClubSessions() {
    const grid = document.getElementById('athlete-club-sessions-grid');
    if(!grid) return;
    const sessions = clubSessions
        .filter(session => session.clubId === currentUser.clubId && session.isShared === true && !session.archived)
        .filter(session => (session.name || '').toLocaleLowerCase('fr').includes(athleteClubSessionSearch))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'));
    grid.innerHTML = sessions.map(session => {
        const blockCount = Array.isArray(session.blocks) ? session.blocks.length : 0;
        return `<article class="card">
                    <div class="card-header"><span class="card-category">Séance partagée</span></div>
                    <div class="card-title">${escapeHtml(session.name || 'Séance sans titre')}</div>
                    <p class="athlete-club-session-meta">${blockCount} exercice${blockCount > 1 ? 's' : ''}</p>
                    <button class="btn-outline" type="button" onclick="openAthleteClubSession('${escapeHtml(session.id)}')">Voir le détail</button>
                </article>`;
    }).join('') || `<p class="athlete-club-empty">${athleteClubSessionSearch ? 'Aucune séance ne correspond à cette recherche.' : 'Aucune séance n’a été partagée dans votre club pour le moment.'}</p>`;
}

async function openAthleteClubSession(sessionId) {
    const session = clubSessions.find(item =>
        item.id === sessionId &&
        item.clubId === currentUser.clubId &&
        item.isShared === true &&
        !item.archived
    );
    if(!session) {
        alert("Cette séance n'est plus disponible dans la bibliothèque du club.");
        return;
    }

    let sessionBlocks;
    try {
        sessionBlocks = await getClubSessionBlockSnapshots(session);
    } catch(error) {
        console.error("Erreur de chargement des exercices de la séance:", error);
        alert("Impossible de charger le détail de cette séance : " + error.message);
        return;
    }

    document.getElementById('view-session-title').textContent = `${session.name || 'Séance'} (Bibliothèque du club)`;
    document.getElementById('view-session-athlete-form').style.display = 'none';
    document.getElementById('view-session-coach-readonly').style.display = 'block';
    document.getElementById('view-session-coach-report').style.display = 'none';
    document.getElementById('view-session-content-coach').innerHTML = sessionBlocks.map((block, index) => block
        ? `<div class="club-session-detail-block"${categoryColorStyle(block.category)}>
                <div class="card-category">${escapeHtml(block.category || 'Exercice')}</div>
                <div class="club-session-detail-title">${index + 1}. ${escapeHtml(block.title || 'Exercice sans titre')}</div>
                <div class="club-session-detail-description">${renderBlockContent(block)}</div>
            </div>`
        : `<div class="club-session-detail-block"><div class="club-session-detail-description">Cet exercice n’est plus disponible.</div></div>`
    ).join('') || '<p class="athlete-club-empty">Cette séance ne contient aucun exercice.</p>';
    openModal('modal-view-session');
}

async function deleteAssignment(assId, fromCoachHistory = false) {
    if(!assId) return;
    const assignment = clubAssignments.find(x => x.id === assId);
    if(!assignment) return alert("Cette attribution n'est plus disponible.");
    if(fromCoachHistory &&
        (!hasCoachRights() || assignment.clubId !== currentUser.clubId ||
         assignment.athleteId !== viewedAthleteId)) {
        return alert("Vous n'avez pas l'autorisation de supprimer cette attribution.");
    }
    const assignedSession = getAssignmentSession(assignment);
    const confirmation = fromCoachHistory
        ? `Supprimer l'attribution « ${assignedSession ? assignedSession.name : 'Séance'} » de cet élève ?${assignment.isDone ? " Son historique de réalisation sera également supprimé." : ''}`
        : assignment.isDone
            ? "Supprimer définitivement cette séance de votre historique ?"
            : "Supprimer cette séance de votre liste ?";
    if(!await showAppConfirm(confirmation)) return;
    try {
        // Ses vidéos partent avec elle : on les efface tant que la séance existe (le Worker la lit pour vérifier
        // les droits). En cas d'échec, le stockage les efface de toute façon au bout de 30 jours.
        await deleteVideoFiles(assignment, getAssignmentVideos(assignment).map(video => video.id));
        let remainingAssignments = clubAssignments.some(item =>
            item.id !== assId &&
            item.sessionId === assignment.sessionId &&
            item.athleteId === assignment.athleteId
        );
        // Historique ancien de l'athlète pas chargé : on vérifie dans la base qu'il n'a pas reçu
        // cette séance une autre fois, avant de lui en retirer l'accès
        if(!remainingAssignments && !isAssignmentHistoryComplete(assignment.athleteId)) {
            const sameSession = await db.collection('assignments')
                .where('clubId', '==', assignment.clubId)
                .where('athleteId', '==', assignment.athleteId)
                .where('sessionId', '==', assignment.sessionId)
                .limit(2)
                .get();
            remainingAssignments = sameSession.docs.some(doc => doc.id !== assId);
        }
        const batch = db.batch();
        batch.delete(db.collection('assignments').doc(assId));
        const revokeSessionAccess = !remainingAssignments && (hasCoachRights() || assignment.sessionSnapshot);
        if(revokeSessionAccess) {
            const sessionRef = db.collection('sessions').doc(assignment.sessionId);
            batch.update(sessionRef, {
                assignedAthleteIds: firebase.firestore.FieldValue.arrayRemove(assignment.athleteId)
            });
        }
        try {
            await batch.commit();
        } catch(error) {
            if(!revokeSessionAccess || !['permission-denied', 'not-found'].includes(error.code)) throw error;
            console.warn("L'accès à la séance n'a pas pu être retiré ; suppression de l'attribution seule.", error);
            await db.collection('assignments').doc(assId).delete();
        }
        olderAssignmentsById.delete(assId);
        clubAssignments = clubAssignments.filter(x => x.id !== assId);
        renderAthleteSessions();
        if(fromCoachHistory) renderCoachAthleteHistory();
    } catch(err) {
        console.error("Erreur suppression attribution:", err);
        alert("Impossible de supprimer la séance : " + err.message);
    }
}

function openSessionAthlete(assId) {
    viewedAssignmentId = assId; 
    const a = clubAssignments.find(x => x.id === assId); 
    if(!a) return;
    const s = getAssignmentSession(a);
    if(!s) return;
    const sessionBlocks = getAssignmentBlocks(a, s);
    
    document.getElementById('view-session-title').textContent = s.name;
    document.getElementById('view-session-athlete-form').style.display = 'block';
    document.getElementById('view-session-coach-readonly').style.display = 'none';

    document.getElementById('session-annotation').value = a.annotation || '';
    [['session-plaisir', 'val-plaisir', a.plaisir], ['session-difficulte', 'val-diff', a.difficulte], ['session-fatigue', 'val-fatigue', a.fatigue]]
        .forEach(([inputId, valueId, value]) => {
            const input = document.getElementById(inputId);
            input.value = value || 5;
            updateReviewSlider(input, valueId);
        });

    resetTimer();
    setChronoAvailable(true);

    currentSessionBlocks = sessionBlocks.filter(Boolean);
    sessionStepsDone = new Set(a.isDone ? currentSessionBlocks.map((_, index) => index) : []);
    sessionStepOpen = a.isDone ? -1 : 0;
    sessionPendingRestIndex = -1;
    renderSessionSteps(a);
    renderSessionVideos();

    const btn = document.getElementById('btn-validate-session');
    if (btn) {
        btn.textContent = a.isDone ? "Mettre à jour mon retour" : "Marquer la séance comme terminée";
    }
    openModal('modal-view-session');
}

// --- Séance de l'athlète, exercice par exercice (maquette « Détail d'une séance ») ---
// Un seul exercice ouvert à la fois ; « Exercice suivant » le marque fait et ouvre le suivant.
// L'effort (1 à 10) de chaque exercice est gardé dans un champ caché .block-rpe-slider (lu à la validation).
let sessionStepsDone = new Set();
let sessionStepOpen = 0;
let sessionStepEfforts = {};
let sessionPendingRestIndex = -1; // repos à proposer juste après l'exercice qui vient d'être fini

function renderSessionSteps(assignment) {
    const container = document.getElementById('view-session-content-athlete');
    const blocks = currentSessionBlocks;
    if(assignment) {
        sessionStepEfforts = {};
        blocks.forEach(block => {
            sessionStepEfforts[block.id] = (assignment.blockRpes && assignment.blockRpes[block.id]) || 5;
        });
    }
    if(!blocks.length) {
        container.innerHTML = '<p class="home-muted">Cette séance ne contient aucun exercice.</p>';
        return;
    }
    const total = blocks.length;
    const position = sessionStepOpen >= 0 ? sessionStepOpen + 1 : Math.min(sessionStepsDone.size, total);
    const progress = blocks.map((_, index) => {
        const state = sessionStepsDone.has(index) ? 'done' : index === sessionStepOpen ? 'current' : 'todo';
        return `<span class="sv-segment is-${state}"></span>`;
    }).join('');

    const items = blocks.map((block, index) => {
        const done = sessionStepsDone.has(index);
        const open = index === sessionStepOpen;
        const timing = getBlockTiming(block);
        const isLast = index === total - 1;
        let body = '';
        if(open) {
            let chronoButton = '';
            if(timing && timing.work) {
                chronoButton = `<button type="button" class="btn-outline sv-chrono-button" onclick="prefillBlockChrono(${index})">${uiIcon('clock')}Préparer le chrono</button>`;
            } else if(timing && timing.setRest) {
                chronoButton = `<button type="button" class="btn-outline sv-chrono-button" onclick="startRestCountdown(${timing.setRest}, 'Repos entre séries')">${uiIcon('clock')}Lancer le repos entre séries (${escapeHtml(formatDuration(timing.setRest))})</button>`;
            }
            const effort = sessionStepEfforts[block.id] || 5;
            const effortPicker = block.category !== 'Débrief' ? `
                <div class="sv-effort">
                    <span class="sv-effort-title" id="sv-effort-label-${index}">Effort ressenti</span>
                    <div class="sv-effort-scale" role="group" aria-labelledby="sv-effort-label-${index}">
                        ${Array.from({ length: 10 }, (_, value) => value + 1).map(value =>
                            `<button type="button" class="sv-effort-value${value === effort ? ' is-selected' : ''}" aria-pressed="${value === effort}" aria-label="Effort ${value} sur 10" onclick="setSessionEffort(${index}, ${value})">${value}</button>`
                        ).join('')}
                    </div>
                    <div class="sv-effort-legend"><span>1 · très facile</span><span>10 · maximal</span></div>
                </div>` : '';
            body = `<div class="sv-step-body">
                ${renderTimingStats(timing)}
                <div class="sv-instructions">${renderBlockContent(block, { withTiming: false })}</div>
                ${chronoButton}
                ${effortPicker}
                <button type="button" class="btn-primary sv-next" onclick="nextSessionStep(${index})">${isLast ? 'Terminer : faire le bilan' : 'Exercice suivant'}</button>
            </div>`;
        }
        const rest = !isLast ? getRestSeconds(block.restAfter) : 0;
        const nextBlock = currentSessionBlocks[index + 1];
        const restRow = rest && index === sessionPendingRestIndex ? `<section class="sv-rest-card" id="sv-rest-pending" aria-live="polite">
                <div class="sv-rest-card-text">
                    <span class="home-eyebrow">C'est l'heure du repos</span>
                    <strong>${escapeHtml(formatDuration(rest))}</strong>
                    <span>avant « ${escapeHtml((nextBlock && nextBlock.title) || 'l\u2019exercice suivant')} »</span>
                </div>
                <button type="button" class="sv-rest-start" onclick="launchSessionRest(${index})">${uiIcon('clock')}Lancer le repos</button>
            </section>` : rest ? `<div class="sv-rest">
                <span>${uiIcon('clock')}Repos ${escapeHtml(formatDuration(rest))} avant l'exercice suivant</span>
                <button type="button" class="btn-text" onclick="startRestCountdown(${rest}, 'Repos avant l\\u2019exercice suivant')">Lancer</button>
            </div>` : '';
        return `<article class="sv-step${open ? ' is-open' : ''}${done ? ' is-done' : ''}"${categoryColorStyle(block.category)}>
                <button type="button" class="sv-step-head" aria-expanded="${open}" onclick="openSessionStep(${index})">
                    <span class="sv-step-number" aria-hidden="true">${done ? uiIcon('check') : index + 1}</span>
                    <span class="sv-step-title"><strong>${escapeHtml(block.title || 'Exercice')}</strong>${!open && getBlockDuration(block) ? `<small>${escapeHtml(formatBlockDurationShort(block))}</small>` : ''}</span>
                    <span class="sv-step-cats">${getBlockCategories(block).map(category => `<span class="card-category"${categoryColorStyle(category)}>${escapeHtml(category)}</span>`).join('')}</span>
                </button>
                ${body}
                ${block.category !== 'Débrief' ? `<input type="hidden" class="block-rpe-slider" data-blockid="${escapeHtml(block.id)}" value="${sessionStepEfforts[block.id] || 5}">` : ''}
            </article>${restRow}`;
    }).join('');

    container.innerHTML = `<div class="sv-progress">
            <div class="sv-progress-label"><span>${sessionStepsDone.size === total ? 'Tous les exercices sont faits' : `Exercice ${position} sur ${total}`}</span></div>
            <div class="sv-segments" role="img" aria-label="${sessionStepsDone.size} exercice(s) fait(s) sur ${total}">${progress}</div>
        </div>${items}`;
}

function launchSessionRest(index) {
    const block = currentSessionBlocks[index];
    const rest = getRestSeconds(block && block.restAfter);
    sessionPendingRestIndex = -1;
    renderSessionSteps();
    startRestCountdown(rest, 'Repos avant l\u2019exercice suivant');
}
function openSessionStep(index) {
    sessionStepOpen = sessionStepOpen === index ? -1 : index;
    renderSessionSteps();
}
function setSessionEffort(index, value) {
    const block = currentSessionBlocks[index];
    if(!block) return;
    sessionStepEfforts[block.id] = value;
    renderSessionSteps();
}
function nextSessionStep(index) {
    sessionStepsDone.add(index);
    const next = currentSessionBlocks.findIndex((_, item) => item > index && !sessionStepsDone.has(item));
    sessionStepOpen = next;
    // Un repos est prévu après cet exercice : on l'affiche en grand, prêt à lancer
    sessionPendingRestIndex = next !== -1 && getRestSeconds(currentSessionBlocks[index] && currentSessionBlocks[index].restAfter) ? index : -1;
    renderSessionSteps();
    // Dernier exercice : on descend au bilan ; sinon au repos (s'il y en a un) puis à l'exercice suivant
    const target = next === -1
        ? document.getElementById('session-review')
        : document.getElementById('sv-rest-pending') || document.querySelector('#view-session-content-athlete .sv-step.is-open');
    if(target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Fonction de validation (Maintenant sécurisée et liée au bouton)
document.getElementById('btn-validate-session').onclick = async function() {
    if (!viewedAssignmentId) return;
    const a = clubAssignments.find(x => x.id === viewedAssignmentId);
    if (!a) return;

    const annotation = document.getElementById('session-annotation').value.trim();
    const plaisir = parseInt(document.getElementById('session-plaisir').value) || 5;
    const difficulte = parseInt(document.getElementById('session-difficulte').value) || 5;
    const fatigue = parseInt(document.getElementById('session-fatigue').value) || 5;

    let blockRpes = {};
    let rpeSum = 0;
    let rpeCount = 0;

    document.querySelectorAll('.block-rpe-slider').forEach(input => {
        const bId = input.dataset.blockid;
        const val = parseInt(input.value) || 5;
        blockRpes[bId] = val;
        rpeSum += val;
        rpeCount++;
    });

    const avgRpe = rpeCount > 0 ? (rpeSum / rpeCount) : difficulte;

    try {
        const batch = db.batch();
        batch.update(db.collection('assignments').doc(a.id), {
            isDone: true,
            doneAt: Date.now(),
            annotation: annotation,
            plaisir: plaisir,
            difficulte: difficulte,
            fatigue: fatigue,
            blockRpes: blockRpes,
            avgRpe: avgRpe
        });
        if(!a.isDone) {
            batch.set(db.collection('usageEvents').doc(), {
                type: 'assignment_completed',
                actorId: currentUser.id,
                clubId: a.clubId,
                sourceId: a.id,
                occurredAt: firebase.firestore.FieldValue.serverTimestamp()
            });
        }
        await batch.commit();
        // Première validation seulement : prévient les coachs qui suivent l'athlète (cloche), si besoin
        if(!a.isDone) notifySessionDone(a.id);

        closeModal('modal-view-session');
        refreshCurrentTab();
        alert("Séance enregistrée avec succès !");
    } catch(error) {
        console.error("Erreur d'enregistrement du bilan de séance:", error);
        alert("Impossible d'enregistrer le bilan de séance : " + error.message);
    }
};

// --- VIDÉOS DE L'ATHLÈTE POUR SON COACH ---
// Fichiers dans Cloudflare R2 : assignmentVideos/<club>/<athlète>/<attribution>/<vidéo>. Le Worker des notifications
// vérifie les droits (en lisant la séance avec le compte connecté) puis donne des liens signés pour envoyer,
// lire ou effacer un fichier (voir VIDEOS_SETUP.md). Le fichier va directement du téléphone à R2.
// L'attribution garde la liste (`videos`) et le commentaire du coach sur chaque vidéo (`videoComments`).
// Le stockage efface les fichiers au bout de 30 jours (règle « cycle de vie ») :
// passé ce délai, l'appli affiche « vidéo supprimée » sans essayer de la charger.
const VIDEO_MAX_PER_SESSION = 3;
const VIDEO_MAX_BYTES = 500 * 1024 * 1024; // même limite dans le Worker
const VIDEO_KEEP_DAYS = 30;
let videoUpload = null; // envoi en cours : { assignmentId, ratio, step: 'prepare' (compression) | 'send' } (un seul à la fois)
let videoCommentsSeenChanged = false;

// La liste est écrite par l'athlète : on n'accepte que des identifiants simples et le chemin attendu
// (l'identifiant est réutilisé dans les boutons de la page, il ne doit rien contenir d'autre).
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
function getVideoPath(assignment, videoId) {
    return `assignmentVideos/${assignment.clubId}/${assignment.athleteId}/${assignment.id}/${videoId}`;
}
function getAssignmentVideos(assignment) {
    return Array.isArray(assignment && assignment.videos)
        ? assignment.videos.filter(video => video && VIDEO_ID_PATTERN.test(video.id) && video.path === getVideoPath(assignment, video.id))
        : [];
}
function isVideoExpired(video) {
    return Date.now() - (Number(video.uploadedAt) || 0) > VIDEO_KEEP_DAYS * HOME_DAY_MS;
}
function getVideoComment(assignment, videoId) {
    const comment = assignment && assignment.videoComments && assignment.videoComments[videoId];
    return comment && typeof comment.text === 'string' && comment.text.trim() ? comment : null;
}
// Vidéos encore visibles et sans réponse : ce que le coach doit regarder
function getVideosAwaitingComment(assignment) {
    return getAssignmentVideos(assignment).filter(video => !isVideoExpired(video) && !getVideoComment(assignment, video.id));
}
function formatVideoDate(timestamp) {
    return new Date(Number(timestamp) || Date.now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
}
function renderVideoBadge(assignment) {
    const count = getAssignmentVideos(assignment).filter(video => !isVideoExpired(video)).length;
    return count ? `<span class="video-badge" title="${count} vidéo${count > 1 ? 's' : ''}">${uiIcon('video')}${count}<span class="sr-only"> vidéo${count > 1 ? 's' : ''}</span></span>` : '';
}
function renderVideoMedia(video) {
    if(isVideoExpired(video)) return `<p class="video-item-missing">Vidéo supprimée automatiquement après ${VIDEO_KEEP_DAYS} jours.</p>`;
    return `<video class="video-item-player" controls playsinline preload="metadata" data-video-id="${escapeHtml(video.id)}"></video>`;
}
function renderVideoComment(comment) {
    return `<div class="video-comment">
            <span class="video-comment-author">${escapeHtml(comment.authorName || 'Coach')} · ${escapeHtml(formatVideoDate(comment.at))}</span>
            <p>${escapeHtml(comment.text)}</p>
        </div>`;
}
// Appel au Worker qui garde les vidéos : renvoie sa réponse, ou une erreur avec un message lisible
async function callVideoWorker(path, body) {
    if(!PUSH_CONFIG.workerUrl || !auth.currentUser) throw new Error('service vidéo indisponible.');
    const token = await auth.currentUser.getIdToken();
    const response = await fetch(PUSH_CONFIG.workerUrl.replace(/\/+$/, '') + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if(!response.ok) throw new Error(data.error || `service vidéo indisponible (erreur ${response.status}).`);
    return data;
}

// Les lecteurs reçoivent leur adresse après coup : le Worker vérifie d'abord que l'on a le droit de voir la séance,
// puis donne des liens de lecture valables quelques heures.
async function loadVideoPlayers(container, assignment) {
    const players = [...container.querySelectorAll('video[data-video-id]')];
    if(players.length === 0) return;
    const showMissing = player => {
        const box = player.closest('.video-item-media');
        if(box) box.innerHTML = '<p class="video-item-missing">Vidéo indisponible (supprimée ou expirée).</p>';
    };
    let urls = {};
    try {
        const data = await callVideoWorker('/video-url', { assignmentId: assignment.id, videoIds: players.map(player => player.dataset.videoId) });
        urls = data.urls || {};
    } catch(error) {
        console.warn('Vidéos indisponibles :', error);
    }
    players.forEach(player => {
        const url = urls[player.dataset.videoId];
        if(!url) return showMissing(player);
        player.addEventListener('error', () => showMissing(player), { once: true });
        player.src = url;
    });
}

// Réponses du coach déjà lues, par séance (sur cet appareil) : { attribution: date du dernier commentaire vu }
function getVideoCommentsSeen() {
    try { return JSON.parse(localStorage.getItem(getNotificationSeenKey('video-comments')) || '{}') || {}; } catch(error) { return {}; }
}
function getLatestVideoCommentAt(assignment) {
    return Math.max(0, ...getAssignmentVideos(assignment).map(video => {
        const comment = getVideoComment(assignment, video.id);
        return comment ? Number(comment.at) || 0 : 0;
    }));
}
function hasUnseenVideoComment(assignment) {
    const latest = getLatestVideoCommentAt(assignment);
    return latest > 0 && latest > (Number(getVideoCommentsSeen()[assignment.id]) || 0);
}
function markVideoCommentsSeen(assignment) {
    if(!hasUnseenVideoComment(assignment)) return;
    const seen = getVideoCommentsSeen();
    seen[assignment.id] = getLatestVideoCommentAt(assignment);
    try { localStorage.setItem(getNotificationSeenKey('video-comments'), JSON.stringify(seen)); } catch(error) { /* stockage indisponible */ }
    videoCommentsSeenChanged = true;
}

// Bilan de l'athlète : ses vidéos, la réponse du coach sous chacune, et le bouton d'ajout
function renderSessionVideos() {
    const list = document.getElementById('session-videos-list');
    const assignment = clubAssignments.find(item => item.id === viewedAssignmentId);
    if(!list || !assignment) return;
    const videos = getAssignmentVideos(assignment);
    list.innerHTML = videos.map((video, index) => {
        const comment = getVideoComment(assignment, video.id);
        return `<article class="video-item">
            <div class="video-item-head">
                <div><strong>Vidéo ${index + 1}</strong><span>Envoyée le ${escapeHtml(formatVideoDate(video.uploadedAt))}</span></div>
                <button type="button" class="btn-icon video-item-delete" title="Supprimer cette vidéo" aria-label="Supprimer la vidéo ${index + 1}" onclick="deleteSessionVideo('${escapeHtml(video.id)}')">${uiIcon('trash')}</button>
            </div>
            <div class="video-item-media">${renderVideoMedia(video)}</div>
            ${comment ? renderVideoComment(comment) : '<p class="video-item-waiting">Ton coach n’a pas encore répondu.</p>'}
        </article>`;
    }).join('');
    document.getElementById('session-videos-count').textContent = videos.length ? `${videos.length}/${VIDEO_MAX_PER_SESSION}` : '';
    const uploadingHere = Boolean(videoUpload && videoUpload.assignmentId === assignment.id);
    document.getElementById('session-video-add').hidden = Boolean(videoUpload) || videos.length >= VIDEO_MAX_PER_SESSION;
    document.getElementById('session-video-progress').hidden = !uploadingHere;
    if(uploadingHere) setVideoUploadProgress(videoUpload.ratio);
    loadVideoPlayers(list, assignment);
    markVideoCommentsSeen(assignment);
}

function setVideoUploadProgress(ratio) {
    if(videoUpload) videoUpload.ratio = ratio;
    if(!videoUpload || videoUpload.assignmentId !== viewedAssignmentId) return;
    const percent = Math.round((ratio || 0) * 100);
    const step = videoUpload.step === 'prepare' ? 'Préparation' : 'Envoi';
    document.getElementById('session-video-progress-fill').style.width = percent + '%';
    document.getElementById('session-video-progress-label').textContent = `${step} de la vidéo… ${percent} % (garde l'appli ouverte)`;
}

// Compression sur le téléphone avant l'envoi : 1080p maximum, 5 Mbit/s, format MP4 H.264 (lisible partout,
// y compris les vidéos HEVC des iPhone). Une vidéo de 2 min passe d'environ 260 Mo à environ 75 Mo.
// Bibliothèque Mediabunny (licence MPL-2.0), chargée seulement au premier envoi ; mêmes réglages que le
// préréglage « Recommandée » de outils/test-compression-video.html.
// Renvoie la vidéo compressée, ou null s'il vaut mieux envoyer l'originale (déjà légère, ou téléphone incapable).
const VIDEO_COMPRESSION_LIBRARY = 'https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/dist/bundles/mediabunny.min.mjs';
const VIDEO_TARGET_BITRATE = 5000000;
const VIDEO_TARGET_SHORT_SIDE = 1080;
let mediabunnyLoading = null;

async function compressVideo(file, onProgress) {
    if(!('VideoEncoder' in window && 'VideoDecoder' in window)) return null;
    if(!mediabunnyLoading) {
        mediabunnyLoading = import(VIDEO_COMPRESSION_LIBRARY).catch(error => { mediabunnyLoading = null; throw error; });
    }
    const MB = await mediabunnyLoading;
    const input = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.BlobSource(file) });
    try {
        const track = await input.getPrimaryVideoTrack();
        if(!track || !(await track.canDecode())) return null;
        const width = await track.getDisplayWidth();
        const height = await track.getDisplayHeight();
        const shortSide = Math.min(width, height);
        const duration = await input.computeDuration();
        // Déjà légère et lisible partout : inutile de la recompresser
        const sourceBitrate = duration > 0 ? file.size * 8 / duration : Infinity;
        if(shortSide <= VIDEO_TARGET_SHORT_SIDE && sourceBitrate <= VIDEO_TARGET_BITRATE * 1.3 && (await track.getCodec()) === 'avc') return null;

        const quality = new MB.Quality({ bitrate: VIDEO_TARGET_BITRATE, bitrateMode: 'variable' });
        const video = { codec: 'avc', quality, forceTranscode: true };
        let outWidth = width;
        let outHeight = height;
        if(shortSide > VIDEO_TARGET_SHORT_SIDE) {
            const scale = VIDEO_TARGET_SHORT_SIDE / shortSide;
            outWidth = Math.round(width * scale / 2) * 2; // dimensions paires, exigées par l'encodeur
            outHeight = Math.round(height * scale / 2) * 2;
            Object.assign(video, { width: outWidth, height: outHeight, fit: 'fill' });
        }
        if(!(await MB.canEncodeVideo('avc', { width: outWidth, height: outHeight, quality }))) return null;
        const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget() });
        const conversion = await MB.Conversion.init({ input, output, tracks: 'primary', video });
        // Image illisible par ce téléphone : on ne garde surtout pas une vidéo sans image
        if(!conversion.isValid || conversion.discardedTracks.some(item => item.track.type === 'video')) return null;
        conversion.onProgress = onProgress;
        await conversion.execute();
        const compressed = new Blob([output.target.buffer], { type: 'video/mp4' });
        return compressed.size < file.size ? compressed : null;
    } finally {
        input.dispose();
    }
}

// La vidéo part tout de suite (inutile de valider la séance) ; le coach qui a attribué la séance est prévenu.
async function uploadSessionVideo(input) {
    const file = input.files && input.files[0];
    input.value = '';
    const assignment = clubAssignments.find(item => item.id === viewedAssignmentId);
    if(!file || !assignment || videoUpload) return;
    if(!String(file.type || '').startsWith('video/')) return alert("Ce fichier n'est pas une vidéo.");
    if(getAssignmentVideos(assignment).length >= VIDEO_MAX_PER_SESSION) {
        return alert(`${VIDEO_MAX_PER_SESSION} vidéos maximum par séance : supprimes-en une pour en ajouter une autre.`);
    }

    videoUpload = { assignmentId: assignment.id, ratio: 0, step: 'prepare' };
    renderSessionVideos();
    try {
        // 1. La vidéo est allégée sur le téléphone (sinon on envoie l'originale)
        let upload = file;
        try {
            upload = (await compressVideo(file, setVideoUploadProgress)) || file;
        } catch(error) {
            console.warn("Compression impossible, envoi de la vidéo d'origine :", error);
        }
        if(upload.size > VIDEO_MAX_BYTES) {
            throw new Error(`cette vidéo est trop lourde (${Math.round(upload.size / 1048576)} Mo, maximum ${VIDEO_MAX_BYTES / 1048576} Mo). Filme un passage plus court.`);
        }
        videoUpload.step = 'send';
        setVideoUploadProgress(0);
        // 2. Le Worker vérifie les droits et donne un lien d'envoi ; 3. le fichier part directement vers le stockage
        const { videoId, uploadUrl } = await callVideoWorker('/video-upload-url', { assignmentId: assignment.id, size: upload.size });
        if(!VIDEO_ID_PATTERN.test(String(videoId)) || !uploadUrl) throw new Error('réponse inattendue du service vidéo.');
        await putVideoFile(uploadUrl, upload);
        const video = { id: videoId, path: getVideoPath(assignment, videoId), size: upload.size, contentType: upload.type || file.type, uploadedAt: Date.now() };
        try {
            await db.collection('assignments').doc(assignment.id).update({
                videos: firebase.firestore.FieldValue.arrayUnion(video)
            });
        } catch(error) {
            deleteVideoFiles(assignment, [videoId]); // pas de fichier sans fiche
            throw error;
        }
        assignment.videos = [...getAssignmentVideos(assignment), video];
        callNotificationWorker('/notify-video-added', { assignmentId: assignment.id, videoId });
    } catch(error) {
        console.error("Erreur d'envoi de la vidéo:", error);
        alert("Impossible d'envoyer la vidéo : " + error.message);
    } finally {
        videoUpload = null;
        renderSessionVideos();
    }
}

// Envoi du fichier vers le stockage avec le lien signé, en suivant la progression
function putVideoFile(url, file) {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('PUT', url);
        request.setRequestHeader('Content-Type', file.type);
        request.upload.onprogress = event => {
            if(event.lengthComputable) setVideoUploadProgress(event.loaded / event.total);
        };
        request.onload = () => (request.status >= 200 && request.status < 300)
            ? resolve()
            : reject(new Error(`le stockage a refusé le fichier (erreur ${request.status}).`));
        request.onerror = () => reject(new Error('connexion interrompue. Réessaie avec une meilleure connexion (Wi-Fi).'));
        request.send(file);
    });
}

// Efface des fichiers vidéo du stockage. En cas d'échec, ils seront effacés de toute façon au bout de 30 jours.
async function deleteVideoFiles(assignment, videoIds) {
    if(!assignment || !videoIds.length) return;
    try {
        await callVideoWorker('/video-delete', { assignmentId: assignment.id, videoIds });
    } catch(error) {
        console.warn(`Fichiers vidéo non supprimés (ils le seront au bout de ${VIDEO_KEEP_DAYS} jours) :`, error);
    }
}

async function deleteSessionVideo(videoId) {
    const assignment = clubAssignments.find(item => item.id === viewedAssignmentId);
    const video = getAssignmentVideos(assignment).find(item => item.id === videoId);
    if(!video || !confirm('Supprimer cette vidéo ? Ton coach ne pourra plus la voir.')) return;
    try {
        const videos = getAssignmentVideos(assignment).filter(item => item.id !== videoId);
        await db.collection('assignments').doc(assignment.id).update({ videos });
        assignment.videos = videos;
        deleteVideoFiles(assignment, [videoId]);
        renderSessionVideos();
    } catch(error) {
        console.error('Erreur de suppression de la vidéo:', error);
        alert('Impossible de supprimer la vidéo : ' + error.message);
    }
}

// Bilan vu par le coach : les vidéos et, sous chacune, son commentaire (à écrire ou à modifier)
function renderCoachSessionVideos(assignment) {
    const box = document.getElementById('ro-videos');
    if(!box) return;
    const videos = getAssignmentVideos(assignment);
    box.hidden = videos.length === 0;
    box.innerHTML = videos.length ? `<h4 class="ro-videos-title">Vidéos de l'athlète</h4>` + videos.map((video, index) => {
        const comment = getVideoComment(assignment, video.id);
        const id = escapeHtml(video.id);
        return `<article class="video-item">
            <div class="video-item-head"><div><strong>Vidéo ${index + 1}</strong><span>Envoyée le ${escapeHtml(formatVideoDate(video.uploadedAt))}</span></div></div>
            <div class="video-item-media">${renderVideoMedia(video)}</div>
            ${comment ? renderVideoComment(comment) : ''}
            ${comment ? `<button type="button" class="btn-text video-comment-edit" onclick="this.hidden = true; document.getElementById('video-comment-form-${id}').hidden = false;">Modifier le commentaire</button>` : ''}
            <div class="video-comment-form" id="video-comment-form-${id}"${comment ? ' hidden' : ''}>
                <label class="sr-only" for="video-comment-${id}">Commentaire sur la vidéo ${index + 1}</label>
                <textarea id="video-comment-${id}" class="form-control video-comment-input" maxlength="2000" placeholder="Votre analyse : placement, gestuelle, conseils…">${comment ? escapeHtml(comment.text) : ''}</textarea>
                <button type="button" class="btn-outline video-comment-send" onclick="saveVideoComment('${escapeHtml(assignment.id)}', '${id}', this)">${comment ? 'Enregistrer' : 'Envoyer le commentaire'}</button>
            </div>
        </article>`;
    }).join('') : '';
    loadVideoPlayers(box, assignment);
}

async function saveVideoComment(assignmentId, videoId, button) {
    const assignment = clubAssignments.find(item => item.id === assignmentId);
    const input = document.getElementById(`video-comment-${videoId}`);
    if(!assignment || !input) return;
    const text = input.value.trim().slice(0, 2000);
    if(!text) return alert("Écrivez votre commentaire avant de l'envoyer.");
    const comment = { text, authorId: auth.currentUser.uid, authorName: currentUser.username || '', at: Date.now() };
    // On ne garde que les commentaires des vidéos encore présentes
    const videoComments = {};
    getAssignmentVideos(assignment).forEach(video => {
        const existing = getVideoComment(assignment, video.id);
        if(existing) videoComments[video.id] = existing;
    });
    videoComments[videoId] = comment;
    button.disabled = true;
    try {
        await db.collection('assignments').doc(assignment.id).update({ videoComments });
        assignment.videoComments = videoComments;
        renderCoachSessionVideos(assignment);
        callNotificationWorker('/notify-video-comment', { assignmentId: assignment.id, videoId });
    } catch(error) {
        button.disabled = false;
        console.error("Erreur d'enregistrement du commentaire:", error);
        alert("Impossible d'enregistrer le commentaire : " + error.message);
    }
}

// --- NOTIFICATIONS PUSH ---
const PUSH_SESSIONS_TAG = 'sessions-assigned';

function isPushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function isPushConfigured() {
    return Boolean(PUSH_CONFIG.workerUrl && PUSH_CONFIG.vapidPublicKey) && isPushSupported();
}

function getPushOwner() {
    // L'appareil appartient au compte réellement connecté (un parent qui consulte le compte d'un enfant reste le parent)
    return originalParentUser || currentUser;
}

function base64UrlToUint8Array(value) {
    let base64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
    while(base64.length % 4) base64 += '=';
    return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}

async function getPushDeviceKey(endpoint) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
    return 'd' + [...new Uint8Array(digest)].slice(0, 12).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// Appareils déjà vérifiés pendant cette ouverture de l'appli (« <compte>:<appareil> » → empreinte de l'abonnement).
// Évite une lecture et une écriture dans la base à chaque retour dans l'appli.
const pushRegisteredDevices = new Map();
// Un abonnement inchangé n'est réécrit qu'une fois par semaine (la date sert à garder les 6 appareils les plus récents)
const PUSH_DEVICE_REFRESH_MS = 7 * 24 * 3600 * 1000;

async function savePushSubscription(subscription) {
    const owner = getPushOwner();
    if(!subscription || !owner || !auth.currentUser || auth.currentUser.uid !== owner.id) return;
    const data = subscription.toJSON();
    if(!data.endpoint || !data.keys || !data.keys.p256dh || !data.keys.auth) return;
    const deviceKey = await getPushDeviceKey(data.endpoint);
    const clubIds = getUserClubIds(owner);
    const cacheKey = `${owner.id}:${deviceKey}`;
    const fingerprint = [data.endpoint, data.keys.p256dh, data.keys.auth, [...clubIds].sort().join(',')].join('|');
    if(pushRegisteredDevices.get(cacheKey) === fingerprint) return;
    const ref = db.collection('pushSubscriptions').doc(owner.id);
    const snapshot = await ref.get();
    const existing = (snapshot.exists && snapshot.data().devices) || {};
    const stored = existing[deviceKey];
    const storedClubIds = snapshot.exists && Array.isArray(snapshot.data().clubIds) ? snapshot.data().clubIds : [];
    const upToDate = stored && stored.endpoint === data.endpoint && stored.p256dh === data.keys.p256dh &&
        stored.auth === data.keys.auth && Date.now() - (stored.updatedAt || 0) < PUSH_DEVICE_REFRESH_MS &&
        [...storedClubIds].sort().join(',') === [...clubIds].sort().join(',');
    if(!upToDate) {
        const devices = {
            [deviceKey]: { endpoint: data.endpoint, p256dh: data.keys.p256dh, auth: data.keys.auth, updatedAt: Date.now() }
        };
        // Garde au plus 6 appareils : les plus anciens (souvent des navigateurs plus utilisés) sont retirés
        Object.entries(existing)
            .filter(([key]) => key !== deviceKey)
            .sort(([, a], [, b]) => (b.updatedAt || 0) - (a.updatedAt || 0))
            .slice(5)
            .forEach(([key]) => { devices[key] = firebase.firestore.FieldValue.delete(); });
        await ref.set({ clubIds, devices, updatedAt: Date.now() }, { merge: true });
    }
    pushRegisteredDevices.set(cacheKey, fingerprint);
}

async function enablePushNotifications() {
    if(!isPushConfigured()) return alert("Les notifications ne sont pas encore disponibles.");
    if(isIosDevice() && !isAppInstalled()) {
        return alert("Sur iPhone, installez d'abord l'application sur l'écran d'accueil (lien juste en dessous), puis activez les notifications depuis l'application installée.");
    }
    try {
        const permission = await Notification.requestPermission();
        if(permission !== 'granted') {
            renderPushEntry();
            return alert("Les notifications sont bloquées. Vous pouvez les autoriser dans les réglages de votre navigateur ou de votre téléphone.");
        }
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription() ||
            await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: base64UrlToUint8Array(PUSH_CONFIG.vapidPublicKey)
            });
        await savePushSubscription(subscription);
        renderPushEntry();
    } catch(error) {
        console.error("Erreur d'activation des notifications :", error);
        alert("Impossible d'activer les notifications : " + error.message);
    }
}

async function disablePushNotifications() {
    try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        const owner = getPushOwner();
        if(subscription) {
            const deviceKey = await getPushDeviceKey(subscription.endpoint);
            if(owner) pushRegisteredDevices.delete(`${owner.id}:${deviceKey}`);
            await subscription.unsubscribe();
            if(owner && auth.currentUser && auth.currentUser.uid === owner.id) {
                await db.collection('pushSubscriptions').doc(owner.id).set({
                    devices: { [deviceKey]: firebase.firestore.FieldValue.delete() },
                    updatedAt: Date.now()
                }, { merge: true });
            }
        }
    } catch(error) {
        console.error("Erreur de désactivation des notifications :", error);
    }
    renderPushEntry();
}

// À chaque ouverture : met à jour l'abonnement de l'appareil et remet le compteur de séances à zéro
async function refreshPushState() {
    if(!isPushConfigured()) return;
    try {
        const registration = await navigator.serviceWorker.ready;
        registration.getNotifications({ tag: PUSH_SESSIONS_TAG })
            .then(list => list.forEach(notification => notification.close()))
            .catch(() => {});
        if(Notification.permission !== 'granted') return;
        const subscription = await registration.pushManager.getSubscription();
        if(subscription) await savePushSubscription(subscription);
    } catch(error) {
        console.warn("Mise à jour de l'abonnement aux notifications impossible :", error);
    }
    renderPushEntry();
}

document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'visible' && currentUser) refreshPushState();
});

async function renderPushEntry() {
    const entry = document.getElementById('push-entry');
    const button = document.getElementById('push-toggle');
    const status = document.getElementById('push-status');
    if(!entry || !button || !status) return;
    if(!isPushConfigured()) { entry.style.display = 'none'; return; }
    entry.style.display = '';

    let subscribed = false;
    let registeredInFirebase = false;
    try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = Notification.permission === 'granted' ? await registration.pushManager.getSubscription() : null;
        subscribed = Boolean(subscription);
        // Vérifie aussi que l'appareil est bien enregistré dans Firebase : c'est là que le Worker le cherche
        const owner = getPushOwner();
        if(subscription && owner && auth.currentUser && auth.currentUser.uid === owner.id) {
            const deviceKey = await getPushDeviceKey(subscription.endpoint);
            // Déjà vérifié (ou enregistré) pendant cette ouverture : pas besoin de relire la base
            if(pushRegisteredDevices.has(`${owner.id}:${deviceKey}`)) {
                registeredInFirebase = true;
            } else {
                const snapshot = await db.collection('pushSubscriptions').doc(owner.id).get();
                registeredInFirebase = Boolean(snapshot.exists && snapshot.data().devices && snapshot.data().devices[deviceKey]);
                if(registeredInFirebase) pushRegisteredDevices.set(`${owner.id}:${deviceKey}`, 'vérifié');
            }
        }
    } catch(error) {
        console.warn("Vérification de l'abonnement aux notifications impossible :", error);
    }
    if(Notification.permission === 'denied') {
        button.style.display = 'none';
        status.textContent = "Notifications bloquées dans les réglages de cet appareil.";
    } else if(subscribed && !registeredInFirebase) {
        // Autorisé sur le téléphone mais pas enregistré côté serveur : on propose de réessayer
        button.style.display = '';
        button.textContent = "Terminer l'activation des notifications";
        button.onclick = enablePushNotifications;
        status.textContent = "Autorisées sur ce téléphone, mais pas encore enregistrées : touchez le bouton pour finaliser.";
    } else {
        button.style.display = '';
        button.textContent = subscribed ? 'Désactiver les notifications' : 'Activer les notifications';
        button.onclick = subscribed ? disablePushNotifications : enablePushNotifications;
        status.textContent = subscribed ? 'Notifications activées sur cet appareil.' : '';
    }
}

// Appelé après une attribution : le Worker vérifie les attributions puis notifie les athlètes
// Appel générique au Worker : toujours en arrière-plan, n'empêche jamais l'action de l'utilisateur
async function callNotificationWorker(path, body) {
    if(!PUSH_CONFIG.workerUrl || !auth.currentUser) return;
    try {
        const token = await auth.currentUser.getIdToken();
        const response = await fetch(PUSH_CONFIG.workerUrl.replace(/\/+$/, '') + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(body)
        });
        if(!response.ok) console.warn("Notification non envoyée :", response.status, await response.text());
    } catch(error) {
        console.warn("Notification non envoyée :", error);
    }
}

function notifyAssignedAthletes(assignmentIds) {
    if(!assignmentIds || assignmentIds.length === 0) return;
    callNotificationWorker('/notify-assignments', { assignmentIds });
}

function notifyMessageSent(messageId) {
    if(messageId) callNotificationWorker('/notify-message', { messageId });
}

function notifySessionDone(assignmentId) {
    if(assignmentId) callNotificationWorker('/notify-session-done', { assignmentId });
}

// Ferme les notifications déjà affichées pour un sujet (ex. une conversation qu'on vient d'ouvrir)
async function clearPushNotifications(tag) {
    if(!isPushSupported()) return;
    try {
        const registration = await navigator.serviceWorker.ready;
        const list = await registration.getNotifications({ tag });
        list.forEach(notification => notification.close());
    } catch(error) {
        // Sans importance : la notification disparaîtra d'elle-même
    }
}

// Ouverture d'une conversation depuis une notification de message (#chat=<id> ou message du service worker)
function openChatFromNotification(userId) {
    if(!userId || !currentUser || !clubMembers.some(member => member.id === userId)) return false;
    const panel = document.getElementById('global-chat-panel');
    if(panel && panel.style.display !== 'flex') toggleChat();
    openConversation(userId);
    return true;
}

function handleChatDeepLink() {
    const match = window.location.hash.match(/^#chat=([A-Za-z0-9_-]{1,128})$/);
    if(!match) return;
    // Les membres du club arrivent en temps réel : on réessaie quelques secondes si besoin
    let attempts = 0;
    const tryOpen = () => {
        if(openChatFromNotification(match[1]) || ++attempts > 20) {
            history.replaceState(null, '', window.location.pathname + window.location.search);
            return;
        }
        setTimeout(tryOpen, 300);
    };
    tryOpen();
}

if('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
        if(event.data && event.data.type === 'open-chat') openChatFromNotification(event.data.userId);
    });
}

// --- CLOCHE DE SUIVI D'UN ATHLÈTE (coachs / entraîneurs / gérants) ---
let viewedAthleteFollowed = false;

async function renderAthleteBell(athleteId) {
    const bell = document.getElementById('view-athlete-bell');
    if(!bell) return;
    const canFollow = hasCoachRights() && athleteId && athleteId !== currentUser.id;
    bell.style.display = canFollow ? '' : 'none';
    if(!canFollow) return;
    bell.disabled = true;
    try {
        const snapshot = await db.collection('pushFollowers').doc(athleteId).get();
        const coachIds = (snapshot.exists && snapshot.data().coachIds) || [];
        viewedAthleteFollowed = coachIds.includes(currentUser.id);
    } catch(error) {
        console.warn("Lecture de la cloche impossible :", error);
        viewedAthleteFollowed = false;
    }
    if(viewedAthleteId !== athleteId) return; // un autre profil a été ouvert entre-temps
    updateAthleteBellButton();
    bell.disabled = false;
}

function updateAthleteBellButton() {
    const bell = document.getElementById('view-athlete-bell');
    if(!bell) return;
    bell.classList.toggle('active', viewedAthleteFollowed);
    bell.setAttribute('aria-pressed', String(viewedAthleteFollowed));
    const label = viewedAthleteFollowed
        ? 'Alertes activées pour ce membre (toucher pour les couper)'
        : 'Alertes coupées pour ce membre (toucher pour les activer)';
    bell.setAttribute('aria-label', label);
    bell.title = label;
}

async function toggleAthleteBell() {
    const athleteId = viewedAthleteId;
    const bell = document.getElementById('view-athlete-bell');
    if(!athleteId || !bell || bell.disabled) return;
    const follow = !viewedAthleteFollowed;
    bell.disabled = true;
    try {
        await db.collection('pushFollowers').doc(athleteId).set({
            coachIds: follow
                ? firebase.firestore.FieldValue.arrayUnion(currentUser.id)
                : firebase.firestore.FieldValue.arrayRemove(currentUser.id),
            updatedAt: Date.now()
        }, { merge: true });
        viewedAthleteFollowed = follow;
        updateAthleteBellButton();
        if(follow && isPushConfigured() && Notification.permission !== 'granted') {
            alert("Alertes activées pour ce membre. Pour les recevoir sur cet appareil, activez aussi les notifications en bas de « Mon profil ».");
        }
    } catch(error) {
        console.error("Erreur de mise à jour de la cloche :", error);
        alert("Impossible de modifier les alertes de ce membre : " + error.message);
    } finally {
        bell.disabled = false;
    }
}

// --- INSTALLATION DE L'APPLICATION (PWA) ---
// Chrome / Edge / Android proposent une installation programmable ; iPhone/iPad passent par le menu Partager de Safari.
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); // pas de bandeau automatique : l'installation se fait depuis le profil
    deferredInstallPrompt = event;
    renderInstallAppEntry();
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    renderInstallAppEntry();
});

function isAppInstalled() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function renderInstallAppEntry() {
    const entry = document.getElementById('install-app-entry');
    if(!entry) return;
    // Visible seulement si l'installation est possible et pas déjà faite
    entry.style.display = !isAppInstalled() && (deferredInstallPrompt || isIosDevice()) ? '' : 'none';
}

async function installApp() {
    const help = document.getElementById('install-app-help');
    if(deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => null);
        deferredInstallPrompt = null;
        renderInstallAppEntry();
        return;
    }
    if(help) {
        help.textContent = isIosDevice()
            ? "Dans Safari, touchez le bouton Partager (carré avec une flèche), puis « Sur l'écran d'accueil »."
            : "Ouvrez le menu de votre navigateur, puis choisissez « Installer l'application ».";
        help.hidden = false;
    }
}

// --- ATHLETE PROFIL & AVATAR ---
// Paramètres > Comptes parent / enfant (code parent, liaison d'un enfant, comptes liés)
function renderSettingsFamily() {
    if(!currentUser) return;
    const pCode = document.getElementById('profile-parent-code-display');
    const isOwnAccount = !originalParentUser && auth.currentUser && auth.currentUser.uid === currentUser.id;
    const age = currentUser.dob
        ? (new Date() - new Date(currentUser.dob)) / (1000*60*60*24*365.25)
        : 18;
    if(isOwnAccount && (age < 18 || currentUserParentCode)) {
        pCode.innerHTML = currentUserParentCode
            ? `<div class="parent-code-badge">Code parent (10 caractères) : <code>${escapeHtml(currentUserParentCode)}</code></div><button class="btn-outline" style="margin-top:0.4rem;" onclick="copyParentLinkCode()">Copier le code</button><small class="form-hint">Code à usage unique. Après son utilisation, reconnectez-vous pour en générer un nouveau.</small>`
            : '<button class="btn-outline" onclick="generateParentLinkCode()">Créer mon code parent</button>';
        pCode.style.display = 'block';
    } else {
        pCode.style.display = 'none';
    }
    
    const childrenList = document.getElementById('profile-linked-children-list');
    const linkedChildrenMarkup = !originalParentUser && linkedChildIds.length > 0
        ? "Enfants liés : " + linkedChildIds.map(childId => {
            const child = clubMembers.find(user => user.id === childId);
            return `<span style="background:var(--bg-color); padding:2px 6px; border-radius:4px; font-weight:600;">${escapeHtml(child ? child.username : 'Enfant')} <button class="btn-icon" title="Délier ce compte" aria-label="Délier ce compte" onclick="unlinkChildAccount('${escapeHtml(childId)}')">×</button></span>`;
        }).join('')
        : '';
    const linkedParentsMarkup = isOwnAccount && linkedParentIds.length > 0
        ? "Parents liés : " + linkedParentIds.map(parentId => {
            const parent = clubMembers.find(user => user.id === parentId);
            return `<span style="background:var(--bg-color); padding:2px 6px; border-radius:4px; font-weight:600;">${escapeHtml(parent ? parent.username : 'Parent')} <button class="btn-icon" title="Délier ce compte parent" aria-label="Délier ce compte parent" onclick="unlinkParentAccount('${escapeHtml(parentId)}')">×</button></span>`;
        }).join('')
        : '';
    const hasUnverifiedLegacyLinks = !originalParentUser &&
        Array.isArray(currentUser.linkedChildren) &&
        currentUser.linkedChildren.some(childId => !linkedChildIds.includes(childId));
    const revalidationNotice = hasUnverifiedLegacyLinks
        ? '<p class="form-hint">Pour protéger les comptes, les anciennes liaisons doivent être renouvelées : demandez à chaque enfant de se connecter et de vous transmettre son nouveau code privé.</p>'
        : '';
    childrenList.innerHTML = linkedChildrenMarkup + linkedParentsMarkup + revalidationNotice;
    const btnLink = document.getElementById('btn-link-child');
    const canLinkChild = age >= 18 && !originalParentUser;
    if(btnLink) btnLink.style.display = canLinkChild ? 'inline-flex' : 'none';
    const emptyNotice = document.getElementById('settings-family-empty');
    if(emptyNotice) emptyNotice.style.display = (pCode.style.display === 'none' && !canLinkChild && !childrenList.innerHTML) ? '' : 'none';
}

function renderAthleteProfile() {
    document.getElementById('profile-display-name').textContent = currentUser.username;
    document.getElementById('profile-objectives').value = currentUser.profile.objectives || '';
    renderInstallAppEntry();
    renderPushEntry();
    
    const pre = document.getElementById('profile-avatar-preview');
    const pla = document.getElementById('profile-avatar-placeholder');
    const avatar = currentUser.avatar || currentUser.profile.avatar;
    if (avatar) {
        pre.src = avatar; pre.style.display = 'block'; pla.style.display = 'none';
    } else { pre.style.display = 'none'; pla.style.display = 'block'; }

    renderSettingsFamily();
    renderProfileClubs();
    renderMyRoleRequests();
    renderOwnCycles();

    document.getElementById('athlete-competitions-list').innerHTML = (currentUser.profile.competitions && currentUser.profile.competitions.length > 0) ? currentUser.profile.competitions.map((c, idx) => `
        <div class="comp-item" style="display:flex; justify-content:space-between; align-items:flex-start; gap:1rem;">
            <div style="flex:1;">
                <b>${escapeHtml(c.type)}</b> - ${escapeHtml(c.place)}<br>
                <span style="font-size:0.9rem; color:var(--text-muted);">${escapeHtml(c.feeling)}</span>
            </div>
            <div style="display:flex; gap:0.25rem; align-items:center;">
                <button class="btn-icon" title="Modifier" onclick="openEditCompetition(${idx})">${uiIcon('edit')}</button>
                <button class="btn-icon" style="color:var(--danger);" title="Supprimer" onclick="deleteCompetition(${idx})">${uiIcon('trash')}</button>
            </div>
        </div>
    `).join('') : "<p style='color:var(--text-muted);'>Aucune compétition enregistrée.</p>";

    renderRadarChart('chart-t1-athlete', currentUser.profile.skillsT1, "Technique & Gestuelle", 'rgba(91, 155, 255, 0.5)');
    renderRadarChart('chart-t2-athlete', currentUser.profile.skillsT2, 'Physique & Mental', 'rgba(46, 230, 166, 0.5)');
    selectedUserIdForCalendar = currentUser.id; renderCalendar('athlete-calendar-container');
}

async function generateParentLinkCode() {
    if(originalParentUser || !auth.currentUser || auth.currentUser.uid !== currentUser.id) {
        return alert("Seul le titulaire du compte enfant peut créer son code privé.");
    }
    try {
        currentUserParentCode = await ensureParentLinkCode(currentUser.id, currentUser.parentCode);
        renderAthleteProfile();
    } catch(error) {
        console.error("Erreur de création du code parent:", error);
        const rulesHint = error.code === 'permission-denied'
            ? " Les nouvelles règles Firestore doivent être publiées avant de générer un code."
            : "";
        alert("Impossible de créer le code parent : " + error.message + rulesHint);
    }
}

async function copyParentLinkCode() {
    if(!currentUserParentCode) return;
    try {
        await navigator.clipboard.writeText(currentUserParentCode);
        alert("Code de 10 caractères copié. Transmettez-le uniquement au parent concerné.");
    } catch(error) {
        console.error("Erreur de copie du code parent:", error);
        alert("Copie impossible. Sélectionnez et copiez le code affiché.");
    }
}

async function unlinkChildAccount(childId) {
    if(originalParentUser || !auth.currentUser || auth.currentUser.uid !== currentUser.id ||
        !linkedChildIds.includes(childId)) {
        return alert("Cette liaison ne peut pas être retirée depuis le compte actuel.");
    }
    if(!await showAppConfirm("Retirer l'accès parent à ce compte enfant ?")) return;
    try {
        await removeParentChildLink(currentUser.id, childId);
        linkedChildIds = linkedChildIds.filter(id => id !== childId);
        renderAthleteProfile();
    } catch(error) {
        console.error("Erreur de suppression de la liaison parent-enfant:", error);
        alert("Impossible de délier ce compte : " + error.message);
    }
}

async function unlinkParentAccount(parentId) {
    if(originalParentUser || !auth.currentUser || auth.currentUser.uid !== currentUser.id ||
        !linkedParentIds.includes(parentId)) {
        return alert("Cette liaison ne peut pas être retirée depuis le compte actuel.");
    }
    if(!await showAppConfirm("Retirer l'accès de ce parent à votre compte ?")) return;
    try {
        await removeParentChildLink(parentId, currentUser.id);
        linkedParentIds = linkedParentIds.filter(id => id !== parentId);
        renderAthleteProfile();
    } catch(error) {
        console.error("Erreur de suppression de la liaison parent-enfant:", error);
        alert("Impossible de délier ce parent : " + error.message);
    }
}

async function saveProfileObjectives() {
    const objectives = document.getElementById('profile-objectives').value.trim();
    try {
        await savePrivateProfile(currentUser.id, { 'profile.objectives': objectives });
        currentUser.profile.objectives = objectives;
        alert("Objectifs sauvegardés.");
    } catch(error) {
        console.error("Erreur d'enregistrement des objectifs:", error);
        alert("Impossible d'enregistrer les objectifs : " + error.message);
    }
}
        
async function handleAvatarUpload(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = '';
    if(!file) return;
    if(!file.type.startsWith('image/')) return alert("Sélectionnez un fichier image.");
    if(file.size > 5 * 1024 * 1024) return alert("La photo ne peut pas dépasser 5 Mo.");

    try {
        const avatar = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error("Impossible de lire l'image."));
            reader.onload = () => {
                const image = new Image();
                image.onerror = () => reject(new Error("Le fichier sélectionné n'est pas une image valide."));
                image.onload = () => {
                    const canvas = document.createElement('canvas');
                    const size = 250;
                    canvas.width = size;
                    canvas.height = size;
                    const context = canvas.getContext('2d');
                    if(!context) {
                        reject(new Error("Impossible de traiter cette image."));
                        return;
                    }
                    context.fillStyle = '#FFFFFF';
                    context.fillRect(0, 0, size, size);
                    const minDimension = Math.min(image.width, image.height);
                    context.drawImage(
                        image,
                        (image.width - minDimension) / 2,
                        (image.height - minDimension) / 2,
                        minDimension,
                        minDimension,
                        0,
                        0,
                        size,
                        size
                    );
                    resolve(canvas.toDataURL('image/jpeg', 0.8));
                };
                image.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
        const batch = db.batch();
        batch.update(db.collection('users').doc(currentUser.id), { avatar });
        batch.update(getPrivateProfileRef(currentUser.id), { 'profile.avatar': avatar });
        getUserClubIds(currentUser).forEach(clubId => {
            batch.set(getClubDirectoryRef(clubId, currentUser.id), {
                ...getDirectoryEntry({ ...currentUser, avatar }, clubId),
                avatar
            });
        });
        await batch.commit();
        currentUser.avatar = avatar;
        currentUser.profile.avatar = avatar;
        renderAthleteProfile();
        renderHeaderUser();
    } catch(error) {
        console.error("Erreur de mise à jour de la photo de profil:", error);
        alert("Impossible de modifier la photo de profil : " + error.message);
    }
}

async function handleClubAvatarUpload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if(!file || !currentUser.clubId) return;

    try {
        const avatar = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error("Impossible de lire l'image."));
            reader.onload = () => {
                const img = new Image();
                img.onerror = () => reject(new Error("Le fichier sélectionné n'est pas une image valide."));
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const size = 250;
                    canvas.width = size;
                    canvas.height = size;
                    const ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, size, size);
                    const minDim = Math.min(img.width, img.height);
                    ctx.drawImage(img, (img.width - minDim) / 2, (img.height - minDim) / 2, minDim, minDim, 0, 0, size, size);
                    resolve(canvas.toDataURL('image/jpeg', 0.8));
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });

        await db.collection('clubs').doc(currentUser.clubId).update({ avatar });
        const club = allClubs.find(item => item.id === currentUser.clubId);
        if(club) club.avatar = avatar;
        renderCoachAthletes();
    } catch(error) {
        console.error("Erreur mise à jour de la photo du club:", error);
        alert("Impossible de modifier la photo du club : " + error.message);
    }
}

function openCompModal() {
    editingCompIndex = null;
    const titleEl = document.getElementById('modal-comp-title-text');
    if(titleEl) titleEl.textContent = "Ajouter une compétition";
    document.getElementById('comp-type').value = '';
    document.getElementById('comp-place').value = '';
    document.getElementById('comp-feeling').value = '';
    openModal('modal-competition');
}

function openEditCompetition(idx) {
    editingCompIndex = idx;
    const c = currentUser.profile.competitions[idx];
    if(!c) return;
    const titleEl = document.getElementById('modal-comp-title-text');
    if(titleEl) titleEl.textContent = "Modifier la compétition";
    document.getElementById('comp-type').value = c.type || '';
    document.getElementById('comp-place').value = c.place || '';
    document.getElementById('comp-feeling').value = c.feeling || '';
    openModal('modal-competition');
}
async function saveCompetition() {
    const type = document.getElementById('comp-type').value.trim(); 
    const place = document.getElementById('comp-place').value.trim(); 
    const feeling = document.getElementById('comp-feeling').value.trim();
    if(!type) return alert("Veuillez indiquer le type de compétition.");
    
    const competitions = [...(currentUser.profile.competitions || [])];
    if(editingCompIndex !== null && competitions[editingCompIndex]) {
        competitions[editingCompIndex] = { ...competitions[editingCompIndex], type, place, feeling };
    } else {
        competitions.push({ type, place, feeling, date: Date.now() });
    }

    try {
        await savePrivateProfile(currentUser.id, { 'profile.competitions': competitions });
        currentUser.profile.competitions = competitions;
        closeModal('modal-competition');
        renderAthleteProfile();
    } catch(error) {
        console.error("Erreur d'enregistrement de la compétition:", error);
        alert("Impossible d'enregistrer la compétition : " + error.message);
    }
}

async function deleteCompetition(idx) {
    if(!await showAppConfirm("Êtes-vous sûr de vouloir supprimer cette compétition ?")) return;
    const competitions = [...(currentUser.profile.competitions || [])];
    if(idx < 0 || idx >= competitions.length) return alert("Cette compétition n'est plus disponible.");
    competitions.splice(idx, 1);
    try {
        await savePrivateProfile(currentUser.id, { 'profile.competitions': competitions });
        currentUser.profile.competitions = competitions;
        renderAthleteProfile();
    } catch(error) {
        console.error("Erreur de suppression de la compétition:", error);
        alert("Impossible de supprimer la compétition : " + error.message);
    }
}

// SKILLS
function openSkillsModal() {
    const buildRange = (themes, obj, containerId) => { document.getElementById(containerId).innerHTML = themes.map(t => `<div style="display:flex; flex-direction:column;"><label style="font-size:0.85rem; font-weight:600;">${t} (<b>${obj[t]||0}</b>)</label><input type="range" class="rpe-slider" min="0" max="10" value="${obj[t]||0}" oninput="this.previousElementSibling.querySelector('b').textContent = this.value" data-theme="${t}"></div>`).join(''); };
    buildRange(themes1, currentUser.profile.skillsT1, 'skills-form-t1'); buildRange(themes2, currentUser.profile.skillsT2, 'skills-form-t2'); openModal('modal-skills');
}
async function saveSkills() {
    const skillsT1 = { ...currentUser.profile.skillsT1 };
    const skillsT2 = { ...currentUser.profile.skillsT2 };
    document.querySelectorAll('#skills-form-t1 input').forEach(input => skillsT1[input.dataset.theme] = parseInt(input.value));
    document.querySelectorAll('#skills-form-t2 input').forEach(input => skillsT2[input.dataset.theme] = parseInt(input.value));
    try {
        await savePrivateProfile(currentUser.id, { 'profile.skillsT1': skillsT1, 'profile.skillsT2': skillsT2 });
        currentUser.profile.skillsT1 = skillsT1;
        currentUser.profile.skillsT2 = skillsT2;
        closeModal('modal-skills');
    } catch(error) {
        console.error("Erreur d'enregistrement des compétences:", error);
        alert("Impossible d'enregistrer les compétences : " + error.message);
    }
}
function renderRadarChart(canvasId, dataObj, label, color) {
    if(!window.Chart) {
        loadChartJs()
            .then(() => renderRadarChart(canvasId, dataObj, label, color))
            .catch(error => console.warn("Graphique indisponible :", error));
        return;
    }
    const canvas = document.getElementById(canvasId);
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    if(chartInstances[canvasId]) chartInstances[canvasId].destroy();
    chartInstances[canvasId] = new Chart(ctx, { 
        type: 'radar', 
        data: { 
            labels: Object.keys(dataObj), 
            datasets: [{ 
                label, 
                data: Object.values(dataObj), 
                backgroundColor: color, 
                borderColor: color.replace('0.5', '1'), 
                borderWidth: 2,
                pointBackgroundColor: color.replace('0.5', '1'),
                pointBorderColor: '#071526',
                pointRadius: 3
            }] 
        }, 
        options: { 
            scales: { 
                r: { 
                    min: 0, 
                    max: 10, 
                    ticks: { display: false, stepSize: 2 },
                    grid: { color: 'rgba(159, 178, 204, 0.25)' },
                    angleLines: { color: 'rgba(159, 178, 204, 0.25)' },
                    pointLabels: {
                        font: { size: 11, weight: '600', family: "'Nunito Sans', sans-serif" },
                        color: '#9FB2CC'
                    }
                } 
            }, 
            plugins: {
                legend: {
                    labels: {
                        font: { size: 12, weight: '700', family: "'Nunito Sans', sans-serif" },
                        color: '#F2F6FC'
                    }
                }
            },
            maintainAspectRatio: false 
        }
    });
}

// CALENDAR
// Statut d'un jour : 'rest' (repos), 'training' (entraînement, rouge) ou 'competition' (or pastel, avec le nom).
// Les anciens jours n'ont que « active » : true = entraînement, false = repos.
const CALENDAR_STATUS_LABELS = { rest: 'Repos', training: 'Entraînement', competition: 'Compétition' };
function getCalendarDayStatus(data) {
    if(!data) return 'rest';
    if(CALENDAR_STATUS_LABELS[data.status]) return data.status;
    return data.active ? 'training' : 'rest';
}

// Chaque calendrier affiché retient son membre (data-calendar-user-id) : on peut ainsi le redessiner
// tout seul après un enregistrement ou une mise à jour en temps réel.
function renderCalendar(containerId, userId = selectedUserIdForCalendar) {
    const container = document.getElementById(containerId);
    const targetUser = clubMembers.find(x => x.id === userId);
    if(!container || !targetUser) return;
    selectedUserIdForCalendar = userId;
    container.dataset.calendarUserId = userId;
    const safeUserId = escapeHtml(userId);
    const cal = (targetUser.profile && targetUser.profile.calendar) || {};
    const dStr = (d) => `${currentYear}-${String(currentMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const days = new Date(currentYear, currentMonth + 1, 0).getDate();
    let start = new Date(currentYear, currentMonth, 1).getDay(); start = start === 0 ? 6 : start - 1; 
    const today = new Date(); const isCurr = today.getMonth() === currentMonth && today.getFullYear() === currentYear;
    const months = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

    let html = `<div class="calendar-header"><button class="btn-icon" style="background:var(--bg-color); border:1px solid var(--border-color);" onclick="changeMonth(-1, '${containerId}')">&lt;</button><h3 style="margin:0;">${months[currentMonth]} ${currentYear}</h3><button class="btn-icon" style="background:var(--bg-color); border:1px solid var(--border-color);" onclick="changeMonth(1, '${containerId}')">&gt;</button></div><div class="calendar-grid">` + ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(d => `<div class="calendar-day-name">${d}</div>`).join('');
    
    const weekdays = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    let agendaHtml = '';
    for(let i=0; i<start; i++) html += `<div></div>`;
    for(let d=1; d<=days; d++) {
        const data = cal[dStr(d)]; let cls = "calendar-day";
        if(isCurr && today.getDate() === d) cls += " today";
        const dayStatus = getCalendarDayStatus(data);
        if(dayStatus === 'training') cls += " active-day";
        if(dayStatus === 'competition') cls += " competition-day";
        const competitionName = dayStatus === 'competition' ? String(data.competitionName || '').trim() : '';
        let sessionName = '';
        let sessionDone = false;
        if(data && data.assignmentId) {
            const assign = clubAssignments.find(a => a.id === data.assignmentId);
            if(assign) {
                const sess = getAssignmentSession(assign);
                if(sess) sessionName = sess.name || '';
                sessionDone = Boolean(assign.isDone);
            }
        }
        if(sessionName) cls += " has-session";
        if(sessionName && sessionDone) cls += " session-done";
        if(data && data.note) cls += " has-note";
        const safeAssignmentId = sessionName ? escapeHtml(data.assignmentId) : '';
        // Clic sur l'étiquette de séance : ouvre directement la séance liée (sans ouvrir la note du jour)
        const sHtml = sessionName
            ? `<button type="button" class="cal-session-indicator" title="Ouvrir la séance « ${escapeHtml(sessionName)} »" onclick="event.stopPropagation(); openCalendarLinkedSession('${safeAssignmentId}')">${escapeHtml(sessionName)}</button>`
            : '';
        const compHtml = dayStatus === 'competition'
            ? `<div class="cal-competition-indicator" title="${escapeHtml(competitionName || 'Compétition')}">${escapeHtml(competitionName || 'Compétition')}</div>`
            : '';
        html += `<div class="${cls}" onclick="openCalNote('${dStr(d)}', '${safeUserId}')"><span class="day-number">${d}</span>${compHtml}${sHtml}${data?.note ? `<div class="cal-note-indicator">${escapeHtml(data.note)}</div>` : ''}<span class="cal-dots" aria-hidden="true"></span></div>`;

        // Liste du mois (affichée sur téléphone, où les cases sont trop étroites pour le texte)
        if(data && (dayStatus !== 'rest' || sessionName || data.note)) {
            const weekday = weekdays[new Date(currentYear, currentMonth, d).getDay()];
            // Jour avec séance liée : on va directement à la séance. Sinon : fenêtre du jour.
            // (La note d'un jour avec séance reste modifiable en touchant la case dans le calendrier.)
            const agendaAction = sessionName
                ? `openCalendarLinkedSession('${safeAssignmentId}')`
                : `openCalNote('${dStr(d)}', '${safeUserId}')`;
            agendaHtml += `<button type="button" class="calendar-agenda-item${dayStatus === 'training' ? ' active-day' : ''}${dayStatus === 'competition' ? ' competition-day' : ''}${sessionName ? ' has-session' : ''}${sessionName && sessionDone ? ' session-done' : ''}" onclick="${agendaAction}">
                <span class="calendar-agenda-date"><small>${weekday}</small><strong>${d}</strong></span>
                <span class="calendar-agenda-body">
                    <span class="calendar-agenda-status">${CALENDAR_STATUS_LABELS[dayStatus]}${sessionName && sessionDone ? ' · Réalisée' : ''}</span>
                    ${competitionName ? `<span class="calendar-agenda-competition">${escapeHtml(competitionName)}</span>` : ''}
                    ${sessionName ? `<span class="calendar-agenda-session">${escapeHtml(sessionName)}</span>` : ''}
                    ${data.note ? `<span class="calendar-agenda-note">${escapeHtml(data.note)}</span>` : ''}
                </span>
                ${sessionName ? '<span class="calendar-agenda-chevron" aria-hidden="true">›</span>' : ''}
            </button>`;
        }
    }
    html += `</div>`;
    html += `<div class="calendar-agenda">${agendaHtml || '<p class="calendar-agenda-empty">Rien de prévu ce mois-ci. Touchez un jour pour ajouter un entraînement, une compétition ou une note.</p>'}</div>`;
    container.innerHTML = html;

    // Vue coach : un jour lié à une séance terminée il y a plus de 2 semaines → on charge l'historique du membre
    if(!isAssignmentHistoryComplete(userId)) {
        const missingLink = Array.from({ length: days }, (_, index) => cal[dStr(index + 1)])
            .some(day => day && day.assignmentId && !clubAssignments.some(assignment => assignment.id === day.assignmentId));
        if(missingLink) {
            loadFullAssignmentHistory(userId).then(() => {
                if(container.dataset.calendarUserId === userId) renderCalendar(containerId, userId);
            }).catch(error => console.error("Erreur de chargement de l'historique:", error));
        }
    }
}
function changeMonth(delta, cid) {
    currentMonth += delta;
    if(currentMonth < 0) { currentMonth = 11; currentYear--; }
    if(currentMonth > 11) { currentMonth = 0; currentYear++; }
    const container = document.getElementById(cid);
    renderCalendar(cid, (container && container.dataset.calendarUserId) || selectedUserIdForCalendar);
}

// Redessine les calendriers visibles (onglet profil et fenêtre de profil d'un membre)
function refreshVisibleCalendars() {
    ['athlete-calendar-container', 'coach-view-calendar-container'].forEach(containerId => {
        const container = document.getElementById(containerId);
        if(!container || !container.dataset.calendarUserId || !container.offsetParent) return;
        renderCalendar(containerId, container.dataset.calendarUserId);
    });
}

function openCalNote(dateStr, userId = selectedUserIdForCalendar) {
    selectedUserIdForCalendar = userId;
    selectedDateForNote = dateStr; const targetUser = clubMembers.find(u => u.id === selectedUserIdForCalendar);
    if(!targetUser) return alert("Le membre concerné n'est plus disponible.");
    const data = (targetUser.profile && targetUser.profile.calendar && targetUser.profile.calendar[dateStr]) || {};
    // Séance liée plus ancienne que 2 semaines : chargée d'abord, sinon elle manquerait dans la liste
    // et le lien serait perdu à l'enregistrement
    if(data.assignmentId && !isAssignmentHistoryComplete(targetUser.id) &&
        !clubAssignments.some(assignment => assignment.id === data.assignmentId)) {
        loadFullAssignmentHistory(targetUser.id)
            .then(() => openCalNote(dateStr, userId))
            .catch(error => alert("Impossible de charger la séance liée à ce jour : " + error.message));
        return;
    }
    document.getElementById('cal-note-status').value = getCalendarDayStatus(data);
    document.getElementById('cal-note-competition').value = data.competitionName || '';
    document.getElementById('cal-note-text').value = data.note || '';
    const select = document.getElementById('cal-note-session'); 
    select.innerHTML = '<option value="">-- Aucune séance --</option>';
    const userAssignments = clubAssignments.filter(a => a.athleteId === targetUser.id);
    userAssignments.forEach(a => {
        if (a.isDone && a.id !== data.assignmentId) return; 
        const s = getAssignmentSession(a);
        if(s) select.innerHTML += `<option value="${escapeHtml(a.id)}" ${a.id === data.assignmentId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`;
    });
    // Choix de la séance : panneau avec recherche ; statut du jour : deux boutons
    enhanceSelect(select, {
        allowEmpty: 'Aucune séance',
        search: select.options.length > 8,
        searchPlaceholder: 'Rechercher une séance…',
        detail: assignmentId => {
            const assignment = clubAssignments.find(item => item.id === assignmentId);
            return assignment ? (assignment.isDone ? 'Séance validée' : 'À réaliser') : '';
        }
    });
    enhanceChoices(document.getElementById('cal-note-status'), { variant: 'pills', label: 'Statut du jour' });
    updateCalNoteStatus();
    updateCalNoteSessionButton();
    openModal('modal-calendar-note');
}

// Le nom de la compétition n'est demandé que pour le statut « Compétition »
function updateCalNoteStatus() {
    const isCompetition = document.getElementById('cal-note-status').value === 'competition';
    document.getElementById('cal-note-competition-group').style.display = isCompetition ? '' : 'none';
}

// Bouton « Voir la séance » de la fenêtre du jour : visible dès qu'une séance est choisie
function updateCalNoteSessionButton() {
    const select = document.getElementById('cal-note-session');
    const button = document.getElementById('cal-note-open-session');
    if(select && button) button.style.display = select.value ? '' : 'none';
}

function openCalendarLinkedSession(assignmentId) {
    const id = assignmentId || (document.getElementById('cal-note-session') || {}).value;
    const assignment = clubAssignments.find(item => item.id === id);
    if(!assignment) return alert("Cette séance n'est plus disponible.");
    closeModal('modal-calendar-note');
    // L'athlète ouvre sa séance à faire ; un coach (ou un parent) la consulte en lecture seule
    if(assignment.athleteId === currentUser.id) openSessionAthlete(assignment.id);
    else viewSessionReadonly(assignment.id);
}
async function saveCalendarNote() {
    const u = clubMembers.find(x => x.id === selectedUserIdForCalendar);
    if(!u) return alert("Le membre concerné n'est plus disponible.");
    const status = document.getElementById('cal-note-status').value;
    const note = document.getElementById('cal-note-text').value.trim();
    const assignId = document.getElementById('cal-note-session').value;
    const competitionName = document.getElementById('cal-note-competition').value.trim().replace(/\s+/g, ' ');
    if(status === 'competition' && !competitionName) return alert("Indiquez le nom de la compétition.");
    const calendar = { ...((u.profile && u.profile.calendar) || {}) };
    if(status === 'rest' && !note && !assignId) delete calendar[selectedDateForNote];
    else calendar[selectedDateForNote] = {
        status,
        // « active » conservé pour les anciennes versions de l'application
        active: status === 'training',
        note,
        assignmentId: assignId || null,
        ...(status === 'competition' ? { competitionName } : {})
    };

    try {
        await savePrivateProfile(u.id, { 'profile.calendar': calendar });
        u.profile = { ...(u.profile || {}), calendar };
        if(currentUser.id === u.id) currentUser.profile = { ...(currentUser.profile || {}), calendar };
        closeModal('modal-calendar-note');
        refreshCurrentTab();
        // Mise à jour immédiate des jours (rouge / or), y compris dans la fenêtre de profil d'un membre
        refreshVisibleCalendars();
    } catch(error) {
        console.error("Erreur d'enregistrement de la note du calendrier:", error);
        alert("Impossible d'enregistrer cette note : " + error.message);
    }
}

// TIMER
// Déroulé : mise en place (5 s, fond orange) → travail → repos → travail … (pas de repos après la dernière série).
// Bips : courts à 3, 2, 1 s de la fin d'un temps de travail (et de la mise en place), long à chaque transition.
const TIMER_PREP_SECONDS = 5;
const TIMER_PHASE_LABELS = { prep: 'Mise en place', work: 'Effort', rest: 'Repos', setRest: 'Repos entre séries', break: 'Repos' };
// Chrono : séries de répétitions (effort / repos), repos entre séries, ou repos seul (mode « break »).
// currentRound = répétition en cours dans la série, currentSet = série en cours.
let timerInterval = null; let timeRemaining = 0; let timerPhase = 'prep'; let currentRound = 1; let currentSet = 1;
let timerConfig = { mode: 'interval', work: 10, rest: 20, reps: 5, sets: 1, setRest: 0 };
let timerAudioCtx = null; let timerWakeLock = null; let timerNativeFullscreen = false;

function timerEl() { return document.getElementById('chrono-container'); }

// --- Son (Web Audio : aucun fichier à charger) ---
function ensureTimerAudio() {
    try {
        if(!timerAudioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if(!Ctx) return;
            timerAudioCtx = new Ctx();
        }
        // Doit être appelé pendant un geste de l'utilisateur (iOS/Chrome bloquent sinon le son)
        if(timerAudioCtx.state === 'suspended') timerAudioCtx.resume();
    } catch(e) { timerAudioCtx = null; }
}
function playTimerBeep(duration, frequency, delay = 0) {
    if(!timerAudioCtx) return;
    try {
        const start = timerAudioCtx.currentTime + delay;
        const osc = timerAudioCtx.createOscillator();
        const gain = timerAudioCtx.createGain();
        osc.type = 'square';
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.25, start + 0.01);
        gain.gain.setValueAtTime(0.25, start + duration - 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain).connect(timerAudioCtx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
    } catch(e) { /* son indisponible : le chrono continue */ }
}
const timerShortBeep = () => playTimerBeep(0.15, 880);
const timerLongBeep = () => playTimerBeep(0.7, 1320);

// --- Écran allumé pendant le chrono (si le navigateur le permet) ---
async function requestTimerWakeLock() {
    try { if('wakeLock' in navigator && !timerWakeLock) timerWakeLock = await navigator.wakeLock.request('screen'); }
    catch(e) { timerWakeLock = null; }
}
function releaseTimerWakeLock() {
    if(timerWakeLock) { timerWakeLock.release().catch(() => {}); timerWakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'visible' && timerInterval) { timerWakeLock = null; requestTimerWakeLock(); }
});

// --- Affichage ---
function setTimerState(state) {
    const timer = timerEl();
    if(timer) timer.dataset.state = state;
}
function updateTimerDisplay() {
    const m = Math.floor(timeRemaining/60).toString().padStart(2,'0');
    const s = (timeRemaining%60).toString().padStart(2,'0');
    document.getElementById('timer-display').textContent = `${m}:${s}`;
    const timer = timerEl();
    // Les repos (entre répétitions, entre séries, entre blocs) partagent la couleur « repos »
    if(timer) timer.dataset.phase = timerPhase === 'setRest' || timerPhase === 'break' ? 'rest' : timerPhase;
    const phaseLabel = document.getElementById('timer-phase');
    if(phaseLabel) phaseLabel.textContent = timerPhase === 'break' ? (timerConfig.label || TIMER_PHASE_LABELS.break) : TIMER_PHASE_LABELS[timerPhase];
    const roundLabel = document.getElementById('timer-round');
    if(roundLabel) {
        const parts = [];
        if(timerConfig.mode !== 'break') {
            if(timerConfig.reps > 1) parts.push(`Répétition ${Math.min(currentRound, timerConfig.reps)}/${timerConfig.reps}`);
            if(timerConfig.sets > 1) parts.push(`Série ${Math.min(currentSet, timerConfig.sets)}/${timerConfig.sets}`);
        }
        roundLabel.textContent = parts.join(' · ');
    }
}

// --- Déroulé ---
function advanceTimerPhase() {
    if(timerPhase === 'break') { finishTimer(); return false; }
    if(timerPhase === 'prep') { timerPhase = 'work'; timeRemaining = timerConfig.work; }
    else if(timerPhase === 'work') {
        if(currentRound < timerConfig.reps) {
            if(timerConfig.rest > 0) { timerPhase = 'rest'; timeRemaining = timerConfig.rest; }
            else { currentRound++; timeRemaining = timerConfig.work; }
        } else if(currentSet < timerConfig.sets) {
            if(timerConfig.setRest > 0) { timerPhase = 'setRest'; timeRemaining = timerConfig.setRest; }
            else { currentSet++; currentRound = 1; timeRemaining = timerConfig.work; }
        } else { finishTimer(); return false; }
    } else if(timerPhase === 'rest') { timerPhase = 'work'; currentRound++; timeRemaining = timerConfig.work; }
    else { timerPhase = 'work'; currentSet++; currentRound = 1; timeRemaining = timerConfig.work; }
    timerLongBeep();
    return true;
}
function timerTick() {
    timeRemaining--;
    if(timeRemaining <= 0) {
        if(!advanceTimerPhase()) return;
    } else if(timeRemaining <= 3 && timerPhase !== 'rest') { // pas de bips sur les courts repos entre répétitions
        timerShortBeep();
    }
    updateTimerDisplay();
}
function runTimerInterval() {
    if(timerInterval) return;
    timerInterval = setInterval(timerTick, 1000);
    requestTimerWakeLock();
    const pauseBtn = document.getElementById('timer-pause-btn');
    if(pauseBtn) pauseBtn.textContent = 'Pause';
    const timer = timerEl();
    if(timer) delete timer.dataset.paused;
}
function startTimer() {
    if(timerInterval) return;
    ensureTimerAudio();
    const setRest = readDurationField('timer-set-rest');
    timerConfig = {
        mode: 'interval',
        work: Math.max(1, parseInt(document.getElementById('timer-work').value) || 10),
        rest: Math.max(0, parseInt(document.getElementById('timer-rest').value) || 0),
        reps: Math.max(1, parseInt(document.getElementById('timer-rounds').value) || 1),
        sets: Math.max(1, parseInt(document.getElementById('timer-sets').value) || 1),
        setRest: Number.isFinite(setRest) ? Math.max(0, setRest) : 0
    };
    timerPhase = 'prep';
    timeRemaining = TIMER_PREP_SECONDS;
    currentRound = 1;
    currentSet = 1;
    const status = document.getElementById('timer-status');
    if(status) status.textContent = '';
    setTimerState('running');
    updateTimerDisplay();
    runTimerInterval();
}
function pauseTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
    releaseTimerWakeLock();
}
function togglePauseTimer() {
    const timer = timerEl();
    if(!timer || timer.dataset.state !== 'running') return;
    if(timerInterval) {
        pauseTimer();
        timer.dataset.paused = 'true';
        const pauseBtn = document.getElementById('timer-pause-btn');
        if(pauseBtn) pauseBtn.textContent = 'Reprendre';
    } else {
        ensureTimerAudio();
        runTimerInterval();
    }
}
function finishTimer() {
    playTimerBeep(0.35, 1320);
    playTimerBeep(0.35, 1320, 0.45);
    playTimerBeep(0.8, 1760, 0.9);
    resetTimer();
    const status = document.getElementById('timer-status');
    if(status) status.textContent = 'Terminé !';
}
// Stop : arrête le chrono et réaffiche la configuration
function resetTimer() {
    pauseTimer();
    exitTimerFullscreen();
    timerPhase = 'prep';
    timeRemaining = TIMER_PREP_SECONDS;
    currentRound = 1;
    currentSet = 1;
    const timer = timerEl();
    if(timer) { timer.dataset.phase = 'work'; delete timer.dataset.paused; }
    setTimerState('idle');
    const status = document.getElementById('timer-status');
    if(status) status.textContent = '';
}

// --- Plein écran (API native si disponible, sinon superposition CSS, ex. iPhone) ---
function toggleTimerFullscreen() {
    const timer = timerEl();
    if(!timer) return;
    if(timer.classList.contains('is-fullscreen')) { exitTimerFullscreen(); return; }
    timer.classList.add('is-fullscreen');
    document.body.classList.add('timer-fullscreen-open');
    const request = timer.requestFullscreen || timer.webkitRequestFullscreen;
    if(request) {
        try {
            const result = request.call(timer);
            timerNativeFullscreen = true;
            if(result && result.catch) result.catch(() => { timerNativeFullscreen = false; });
        } catch(e) { timerNativeFullscreen = false; }
    }
    updateTimerFullscreenButton();
}
function exitTimerFullscreen() {
    const timer = timerEl();
    if(timer) timer.classList.remove('is-fullscreen');
    document.body.classList.remove('timer-fullscreen-open');
    const fsElement = document.fullscreenElement || document.webkitFullscreenElement;
    if(timerNativeFullscreen && fsElement) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if(exit) { try { const r = exit.call(document); if(r && r.catch) r.catch(() => {}); } catch(e) {} }
    }
    timerNativeFullscreen = false;
    updateTimerFullscreenButton();
}
function updateTimerFullscreenButton() {
    const timer = timerEl();
    const btn = document.getElementById('timer-fullscreen-btn');
    if(!timer || !btn) return;
    const on = timer.classList.contains('is-fullscreen');
    btn.setAttribute('aria-label', on ? 'Quitter le plein écran' : 'Plein écran');
    btn.title = on ? 'Quitter le plein écran' : 'Plein écran';
}
// Sortie du plein écran natif via la touche Échap / le geste système
['fullscreenchange', 'webkitfullscreenchange'].forEach(evt => document.addEventListener(evt, () => {
    if(timerNativeFullscreen && !(document.fullscreenElement || document.webkitFullscreenElement)) {
        timerNativeFullscreen = false;
        exitTimerFullscreen();
    }
}));

// --- MESSAGERIE CHAT ---
function toggleChatFullscreen() { document.getElementById('global-chat-panel').classList.toggle('fullscreen'); }
function toggleChat() {
    const p = document.getElementById('global-chat-panel');
    if(p.style.display === 'flex') { p.style.display = 'none'; return; }
    p.style.display = 'flex';
    showChatList();
}

function showChatList() {
    document.getElementById('chat-view-list').style.display = 'flex';
    document.getElementById('chat-view-conversation').style.display = 'none';
    document.getElementById('chat-back-btn').style.display = 'none';
    document.getElementById('chat-header-title').textContent = "Messagerie";

    const allUsers = clubMembers.filter(u => u.id !== currentUser.id);
    
    const annuaire = [...allUsers].sort((a,b) => {
        const aCoach = hasCoachRights(a);
        const bCoach = hasCoachRights(b);
        if(aCoach && !bCoach) return -1;
        if(!aCoach && bCoach) return 1;
        return a.username.localeCompare(b.username);
    });

    let recentsObj = {};
    clubMessages.forEach(m => {
        if(m.senderId === currentUser.id || m.receiverId === currentUser.id) {
            const otherId = m.senderId === currentUser.id ? m.receiverId : m.senderId;
            if(!recentsObj[otherId] || recentsObj[otherId].date < m.date) { recentsObj[otherId] = m; }
        }
    });
    const recentsArray = Object.values(recentsObj).sort((a,b) => b.date - a.date);

    const renderUser = (uId, lastMsgStr = '') => {
        const u = clubMembers.find(x=>x.id===uId); if(!u) return '';
        let avatar = u.avatar ? `<img src="${escapeHtml(u.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">` : uiIcon('user');
        return `<div class="chat-user-item" onclick="openConversation('${escapeHtml(u.id)}')">
                    <div class="avatar">${avatar}</div>
                    <div class="details"><span class="name">${escapeHtml(u.username)}</span><span class="role">${escapeHtml(getRoleLabel(getClubRole(u)))}</span>${lastMsgStr ? `<span class="last-msg">${escapeHtml(lastMsgStr)}</span>` : ''}</div>
                </div>`;
    };

    document.getElementById('chat-recent-list').innerHTML = recentsArray.length ? recentsArray.map(m => {
        const otherId = m.senderId === currentUser.id ? m.receiverId : m.senderId;
        return renderUser(otherId, m.text);
    }).join('') : "<p style='padding:1rem; font-size:0.85rem; color:var(--text-muted); margin:0;'>Aucune conversation récente.</p>";

    document.getElementById('chat-annuaire-list').innerHTML = annuaire.map(u => renderUser(u.id)).join('');
}

function openConversation(targetId) {
    activeChatUserId = targetId; const targetUser = clubMembers.find(u=>u.id===targetId);
    document.getElementById('chat-view-list').style.display = 'none';
    document.getElementById('chat-view-conversation').style.display = 'flex';
    document.getElementById('chat-back-btn').style.display = 'block';
    document.getElementById('chat-header-title').textContent = targetUser.username;
    loadMessages();
    clearPushNotifications(`message-${targetId}`); // conversation lue : sa notification disparaît
}
        
function loadMessages() {
    if(!activeChatUserId) return;
    const container = document.getElementById('chat-messages-container'); 
    const msgs = clubMessages.filter(m => (m.senderId === currentUser.id && m.receiverId === activeChatUserId) || (m.senderId === activeChatUserId && m.receiverId === currentUser.id))
                             .sort((a,b) => a.date - b.date);
                             
    container.innerHTML = msgs.map(m => {
        const isMe = m.senderId === currentUser.id; const dateStr = new Date(m.date).toLocaleDateString('fr-FR', {hour:'2-digit', minute:'2-digit'});
        return `<div class="chat-msg ${isMe ? 'msg-me' : 'msg-them'}">${escapeHtml(m.text)}<span class="date">${escapeHtml(dateStr)}</span></div>`;
    }).join('');
    container.scrollTop = container.scrollHeight;
}

async function sendMessage() {
    const text = document.getElementById('chat-input-text').value.trim();
    if(!text || !activeChatUserId) return;
    if(text.length > 10000) return alert("Le message ne peut pas dépasser 10 000 caractères.");
    try {
        const messageRef = await db.collection('messages').add({ clubId: currentUser.clubId, senderId: currentUser.id, receiverId: activeChatUserId, text, date: Date.now() });
        document.getElementById('chat-input-text').value = '';
        notifyMessageSent(messageRef.id); // en arrière-plan
    } catch(error) {
        console.error("Erreur d'envoi du message:", error);
        alert("Impossible d'envoyer le message : " + error.message);
    }
}

// === PARAMÈTRES ===
function renderSettings() {
    if(!currentUser) return;
    renderThemeChoice();
    renderSettingsAccount();
    renderProfileClubs();
    renderSettingsFamily();
    if(typeof renderSettingsTutorials === 'function') renderSettingsTutorials();
    const coachSection = document.getElementById('settings-coach-section');
    if(coachSection) coachSection.style.display = hasCoachRights() ? '' : 'none';
    const autoMessage = document.getElementById('coach-setting-automessage');
    if(autoMessage) autoMessage.checked = Boolean(currentUser.profile && currentUser.profile.settings && currentUser.profile.settings.autoMessageDisabled);
}

async function saveCoachSettings() {
    const checkbox = document.getElementById('coach-setting-automessage');
    const status = document.getElementById('coach-settings-status');
    const settings = {
        ...(currentUser.profile.settings || {}),
        autoMessageDisabled: checkbox.checked
    };
    if(status) status.textContent = 'Enregistrement…';
    try {
        await savePrivateProfile(currentUser.id, { 'profile.settings': settings });
        currentUser.profile.settings = settings;
        if(status) status.textContent = 'Enregistré';
    } catch(error) {
        checkbox.checked = !checkbox.checked;
        if(status) status.textContent = '';
        console.error("Erreur d'enregistrement des paramètres du coach:", error);
        alert("Impossible d'enregistrer les paramètres : " + error.message);
    }
}

// --- Mon compte : changement d'adresse e-mail et de mot de passe ---
function renderSettingsAccount() {
    const section = document.getElementById('settings-account-section');
    if(!section) return;
    const authUser = auth.currentUser;
    // En vue enfant, on ne modifie pas les identifiants du compte connecté
    const isOwnAccount = !originalParentUser && authUser && authUser.uid === currentUser.id;
    section.style.display = isOwnAccount ? '' : 'none';
    const emailLabel = document.getElementById('settings-current-email');
    if(emailLabel && authUser) emailLabel.textContent = authUser.email || '';
}

async function reauthenticateCurrentUser(password) {
    const user = auth.currentUser;
    if(!user || !user.email) throw new Error("Session expirée, reconnectez-vous.");
    const credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
    await user.reauthenticateWithCredential(credential);
    return user;
}

function getAccountErrorMessage(error) {
    switch(error && error.code) {
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
        case 'auth/invalid-login-credentials':
            return "Mot de passe actuel incorrect.";
        case 'auth/too-many-requests':
            return "Trop de tentatives. Patientez quelques minutes avant de réessayer.";
        case 'auth/invalid-email':
            return "Cette adresse e-mail n'est pas valide.";
        case 'auth/email-already-in-use':
            return "Cette adresse e-mail est déjà utilisée par un autre compte.";
        case 'auth/weak-password':
            return "Le nouveau mot de passe doit contenir au moins 6 caractères.";
        case 'auth/network-request-failed':
            return "Connexion impossible. Vérifiez votre accès internet, puis réessayez.";
        default:
            return (error && error.message) || "Une erreur est survenue.";
    }
}

async function changeAccountEmail() {
    const newEmailInput = document.getElementById('settings-new-email');
    const passwordInput = document.getElementById('settings-email-password');
    const submit = document.getElementById('settings-email-submit');
    const newEmail = newEmailInput.value.trim();
    const password = passwordInput.value;
    if(!newEmail || !password) return alert("Saisissez la nouvelle adresse e-mail et votre mot de passe actuel.");
    if(auth.currentUser && newEmail.toLowerCase() === (auth.currentUser.email || '').toLowerCase()) {
        return alert("C'est déjà votre adresse e-mail actuelle.");
    }
    submit.disabled = true;
    try {
        const user = await reauthenticateCurrentUser(password);
        await user.verifyBeforeUpdateEmail(newEmail);
        newEmailInput.value = '';
        passwordInput.value = '';
        showEmailSentDialog("Un lien de confirmation a été envoyé à " + newEmail + ". Votre adresse sera modifiée dès que vous aurez cliqué dessus ; vous devrez alors vous reconnecter avec la nouvelle adresse.", 'Confirmez la nouvelle adresse');
    } catch(error) {
        console.error("Erreur de changement d'adresse e-mail:", error);
        alert("Impossible de changer l'adresse e-mail : " + getAccountErrorMessage(error));
    } finally {
        submit.disabled = false;
    }
}

async function changeAccountPassword() {
    const currentInput = document.getElementById('settings-current-password');
    const newInput = document.getElementById('settings-new-password');
    const confirmInput = document.getElementById('settings-new-password-confirm');
    const submit = document.getElementById('settings-password-submit');
    const currentPassword = currentInput.value;
    const newPassword = newInput.value;
    if(!currentPassword || !newPassword || !confirmInput.value) return alert("Veuillez remplir les trois champs.");
    if(newPassword.length < 6) return alert("Le nouveau mot de passe doit contenir au moins 6 caractères.");
    if(newPassword !== confirmInput.value) return alert("Les deux nouveaux mots de passe ne correspondent pas.");
    if(newPassword === currentPassword) return alert("Le nouveau mot de passe doit être différent de l'actuel.");
    submit.disabled = true;
    try {
        const user = await reauthenticateCurrentUser(currentPassword);
        await user.updatePassword(newPassword);
        currentInput.value = '';
        newInput.value = '';
        confirmInput.value = '';
        alert("Votre mot de passe a été modifié.");
    } catch(error) {
        console.error("Erreur de changement de mot de passe:", error);
        alert("Impossible de changer le mot de passe : " + getAccountErrorMessage(error));
    } finally {
        submit.disabled = false;
    }
}

// --- Thème : l'appli n'existe plus qu'en mode sombre (charte DESIGN.md) ---
const THEME_STORAGE_KEY = 'hdf-theme';
function getThemePreference() {
    return 'dark';
}
function applyTheme() {
    document.documentElement.dataset.theme = 'dark';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if(metaTheme) metaTheme.setAttribute('content', '#071526');
    applyChartDefaults();
}
function applyChartDefaults() {
    if(!window.Chart) return;
    const styles = getComputedStyle(document.documentElement);
    Chart.defaults.color = styles.getPropertyValue('--text-muted').trim() || '#64748B';
    Chart.defaults.borderColor = styles.getPropertyValue('--border-color').trim() || '#E2E8F0';
}

// Chart.js (graphiques : radar des compétences, statistiques admin) n'est téléchargé qu'au premier
// graphique affiché, et non plus à chaque ouverture de l'appli.
let chartJsPromise = null;
function loadChartJs() {
    if(window.Chart) return Promise.resolve(window.Chart);
    if(!chartJsPromise) {
        chartJsPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/chart.js@4';
            script.async = true;
            script.onload = () => {
                if(!window.Chart) {
                    chartJsPromise = null;
                    return reject(new Error("Chart.js n'a pas pu démarrer."));
                }
                applyChartDefaults();
                resolve(window.Chart);
            };
            script.onerror = () => {
                chartJsPromise = null; // nouvel essai au prochain graphique
                script.remove();
                reject(new Error("Chart.js indisponible (connexion ?)."));
            };
            document.head.appendChild(script);
        });
    }
    return chartJsPromise;
}
function setThemePreference(pref) {
    try { localStorage.setItem(THEME_STORAGE_KEY, pref); } catch(e) {}
    applyTheme();
    renderThemeChoice();
    // Les graphiques déjà dessinés gardent leurs couleurs : on redessine l'onglet courant
    refreshCurrentTab();
}
function renderThemeChoice() {
    const pref = getThemePreference();
    document.querySelectorAll('.theme-option').forEach(button => {
        const selected = button.dataset.themeChoice === pref;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-checked', String(selected));
    });
}
applyTheme();

// === PARAMÈTRES DU CLUB (photo, villes, activités) — sert aussi à la création d'un club ===
const CLUB_SETTINGS_ICON = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
let clubSettingsState = null; // { mode: 'create' | 'edit', clubId, name, avatar, avatarChanged, cities }

// Photo carrée 250 × 250 (JPEG), comme les photos de profil
function readImageAsSquareDataUrl(file, size = 250) {
    return new Promise((resolve, reject) => {
        if(!file || !file.type.startsWith('image/')) return reject(new Error("Sélectionnez un fichier image."));
        if(file.size > 5 * 1024 * 1024) return reject(new Error("La photo ne peut pas dépasser 5 Mo."));
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Impossible de lire l'image."));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error("Le fichier sélectionné n'est pas une image valide."));
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, size, size);
                const minDim = Math.min(img.width, img.height);
                ctx.drawImage(img, (img.width - minDim) / 2, (img.height - minDim) / 2, minDim, minDim, 0, 0, size, size);
                resolve(canvas.toDataURL('image/jpeg', 0.8));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

function openClubSettings(mode = 'edit', newName = '') {
    if(mode === 'edit' && !isClubManager()) return alert("Seul un gérant peut modifier les paramètres du club.");
    const club = mode === 'edit' ? getMyClubObj() : null;
    const modules = mode === 'edit' ? getClubModules(club.id) : { training: true, school: false };
    clubSettingsState = {
        mode,
        clubId: club ? club.id : null,
        name: club ? club.name || '' : newName,
        avatar: club ? club.avatar || null : null,
        avatarChanged: false,
        cities: [...((club && club.cities) || [])]
    };
    document.getElementById('club-settings-title').textContent = mode === 'create' ? 'Créer un club' : 'Paramètres du club';
    const nameInput = document.getElementById('club-settings-name');
    nameInput.value = clubSettingsState.name;
    // Le gérant peut renommer son club
    nameInput.readOnly = false;
    document.getElementById('club-settings-name-hint').hidden = mode !== 'edit';
    document.getElementById('club-settings-training').checked = modules.training;
    document.getElementById('club-settings-school').checked = modules.school;
    document.getElementById('club-settings-city-input').value = '';
    document.getElementById('club-settings-save').textContent = mode === 'create' ? 'Créer le club' : 'Enregistrer';
    renderClubSettingsAvatar();
    renderClubSettingsCities();
    renderClubSettingsModules();
    openModal('modal-club-settings');
}

function renderClubSettingsAvatar() {
    const state = clubSettingsState;
    const preview = document.getElementById('club-settings-avatar');
    if(!state || !preview) return;
    const initial = escapeHtml((document.getElementById('club-settings-name').value.trim() || 'C').charAt(0).toUpperCase());
    preview.innerHTML = state.avatar ? `<img src="${escapeHtml(state.avatar)}" alt="">` : `<span>${initial}</span>`;
    document.getElementById('club-settings-avatar-remove').hidden = !state.avatar;
    document.getElementById('club-settings-avatar-pick').textContent = state.avatar ? 'Changer la photo' : 'Ajouter une photo';
}
async function handleClubSettingsAvatar(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if(!file || !clubSettingsState) return;
    try {
        clubSettingsState.avatar = await readImageAsSquareDataUrl(file);
        clubSettingsState.avatarChanged = true;
        renderClubSettingsAvatar();
    } catch(error) {
        alert(error.message);
    }
}
function removeClubSettingsAvatar() {
    if(!clubSettingsState) return;
    clubSettingsState.avatar = null;
    clubSettingsState.avatarChanged = true;
    renderClubSettingsAvatar();
}

function renderClubSettingsCities() {
    const state = clubSettingsState;
    const list = document.getElementById('club-settings-cities');
    if(!state || !list) return;
    list.innerHTML = state.cities.map((city, index) => `
        <span class="club-city-chip">${escapeHtml(city)}
            <button type="button" title="Retirer ${escapeHtml(city)}" aria-label="Retirer ${escapeHtml(city)}" onclick="removeClubSettingsCity(${index})">${uiIcon('close')}</button>
        </span>`).join('') || '<span class="school-muted">Aucune ville renseignée.</span>';
}
function addClubSettingsCity() {
    const state = clubSettingsState;
    const input = document.getElementById('club-settings-city-input');
    const city = input.value.trim().replace(/\s+/g, ' ');
    if(!state || !city) return;
    if(city.length > 60) return alert("Le nom de la ville ne peut pas dépasser 60 caractères.");
    if(state.cities.some(item => item.toLocaleLowerCase('fr') === city.toLocaleLowerCase('fr'))) return alert("Cette ville est déjà dans la liste.");
    if(state.cities.length >= 10) return alert("10 villes au maximum.");
    state.cities.push(city);
    input.value = '';
    input.focus();
    renderClubSettingsCities();
}
function removeClubSettingsCity(index) {
    if(!clubSettingsState) return;
    clubSettingsState.cities.splice(index, 1);
    renderClubSettingsCities();
}

// Cartes « Entraînement » / « École d'escalade » : l'apparence suit l'état des cases
function renderClubSettingsModules() {
    document.querySelectorAll('.club-activity-option').forEach(option => {
        const input = option.querySelector('input');
        option.classList.toggle('selected', input.checked);
    });
    const training = document.getElementById('club-settings-training').checked;
    const school = document.getElementById('club-settings-school').checked;
    const hint = document.getElementById('club-settings-modules-hint');
    hint.textContent = !training && !school
        ? "Cochez au moins une activité."
        : !training
            ? "École seule : chacun, gérant compris, a au plus les droits d'un initiateur. Les profils d'entraînement des membres ne sont pas accessibles."
            : !school
                ? "Entraînement seul : l'onglet École d'escalade n'est pas affiché."
                : "Les deux activités sont actives.";
    hint.classList.toggle('is-error', !training && !school);
}

async function saveClubSettings() {
    const state = clubSettingsState;
    if(!state) return;
    const modules = {
        training: document.getElementById('club-settings-training').checked,
        school: document.getElementById('club-settings-school').checked
    };
    if(!modules.training && !modules.school) return alert("Cochez au moins une activité : entraînement ou école d'escalade.");
    // Une ville saisie mais pas encore ajoutée est prise en compte
    if(document.getElementById('club-settings-city-input').value.trim()) addClubSettingsCity();
    if(state.mode === 'create') {
        if(!state.cities.length) return alert("Renseignez au moins une ville.");
        return createClub({
            name: document.getElementById('club-settings-name').value.trim(),
            avatar: state.avatar,
            cities: state.cities,
            modules
        });
    }

    const button = document.getElementById('club-settings-save');
    button.disabled = true;
    try {
        const updates = { cities: state.cities, modules };
        const newName = document.getElementById('club-settings-name').value.trim().replace(/\s+/g, ' ');
        const club0 = allClubs.find(item => item.id === state.clubId);
        if(club0 && newName !== (club0.name || '')) {
            const nameError = validateNewClubName(newName, state.clubId);
            if(nameError) {
                button.disabled = false;
                return alert(nameError);
            }
            updates.name = newName;
        }
        if(state.avatarChanged) updates.avatar = state.avatar || firebase.firestore.FieldValue.delete();
        await db.collection('clubs').doc(state.clubId).update(updates);
        const club = allClubs.find(item => item.id === state.clubId);
        const modulesChanged = club && JSON.stringify(getClubModules(state.clubId)) !== JSON.stringify(modules);
        if(club) {
            club.cities = state.cities;
            club.modules = modules;
            if(updates.name) club.name = updates.name;
            if(state.avatarChanged) club.avatar = state.avatar || null;
        }
        closeModal('modal-club-settings');
        clubSettingsState = null;
        if(modulesChanged) {
            // Les droits et les onglets dépendent des activités du club
            startRealtimeListeners(currentUser.clubId);
            showApp();
        } else {
            refreshCurrentTab();
        }
    } catch(error) {
        console.error("Erreur d'enregistrement des paramètres du club:", error);
        alert("Impossible d'enregistrer les paramètres du club : " + error.message);
    } finally {
        button.disabled = false;
    }
}

// Rôle d'un membre depuis la liste « Membres du club » (utile quand l'onglet coach n'existe pas : club école seule)
let roleModalMemberId = null;
function openMemberRoleModal(memberId) {
    if(!isClubManager()) return;
    const member = clubMembers.find(user => user.id === memberId);
    if(!member) return;
    roleModalMemberId = memberId;
    document.getElementById('member-role-title').textContent = member.username || 'Membre';
    const select = document.getElementById('member-role-select');
    select.value = getClubRole(member, currentUser.clubId);
    enhanceRoleChoices(select);
    openModal('modal-member-role');
}
function saveMemberRole() {
    if(roleModalMemberId) updateClubMemberRole(roleModalMemberId, 'member-role-select');
}

// Lancement Initial
initApp();
