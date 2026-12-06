# Top Training — Plateforme d'entraînement escalade

Appli web installable sur téléphone (PWA) pour les clubs d'escalade et les coachs indépendants : séances d'entraînement, groupes, école d'escalade, cycles, calendrier des compétitions, bibliothèque commune de séances, notifications push et espace admin.

Nom provisoire : **Top Training**. Le projet est né pour les clubs FFME des Hauts-de-France et s'en détache progressivement pour avoir sa propre identité. Ne pas ajouter de nouvelles références à la FFME (nom, logo, bleu FFME). Les dossiers et identifiants techniques existants (projet Firebase `ffme-plateforme-entrainement`, Worker, dépôt GitHub) ne doivent pas être renommés sans accord.

## Règle n°1 du design : clarté et interface épurée
L'appli doit rester claire, lisible et épurée. Les utilisateurs ne doivent jamais se sentir saturés, perdus ou intimidés par trop d'informations.
- Une idée principale par écran, avec une action principale bien visible.
- Afficher d'abord l'essentiel. Le détail vient ensuite (repli, « voir plus », écran suivant).
- Pas de surcharge : peu de couleurs vives à la fois, de l'espace autour des éléments, des textes courts.
- Avant d'ajouter un élément à un écran, se demander s'il est vraiment utile ici. Sinon le déplacer ou le retirer.
- En cas de doute entre « plus complet » et « plus simple », choisir le plus simple et me proposer l'autre option.

## Charte graphique
Toujours suivre [DESIGN.md](DESIGN.md) (couleurs, polices, formes) pour tout écran nouveau ou modifié. L'appli est **uniquement en mode sombre** : les couleurs de la charte sont dans la section « IDENTITÉ TOP TRAINING » à la fin de [styles.css](styles.css).

## Accueil
L'onglet « Accueil » (identifiant technique `athlete-sessions`, conservé pour ne pas casser les tutoriels et onglets mémorisés) affiche :
- pour un athlète : prochaine séance, prochain cours, « Ma semaine », séances à faire, historique ;
- pour un encadrant (initiateur et plus, `canCreateSessions`) : un bouton « Coach / Grimpeur » choisit l'écran (mémorisé sur l'appareil). Vue Coach = à traiter, mes prochains cours (14 jours), suivi des groupes cochés « Afficher le suivi sur l'accueil » (`group.track`) : liste photo · nom · séances en attente / jours d'entraînement prévus (`countUpcomingTrainingDays`). Pas de boutons de création sur l'accueil.
- Chaque bloc de l'accueil répond à une question simple, avec une phrase d'aide sous le titre.

## Le porteur du projet n'est pas développeur
- Explique en français simple, sans jargon (ou en le définissant en une phrase).
- Avant une modification importante, résume ce que tu vas faire et pourquoi.
- Après une modification, dis concrètement ce qui change pour l'utilisateur de l'appli et ce qu'il faut tester.
- Code le minimum nécessaire : pas de refonte ni de « petit plus » non demandés.

## Organisation technique
- **Aucun outil de build** : HTML/CSS/JavaScript « à la main », sans framework ni npm. Les fichiers sont servis tels quels.
- [index.html](index.html) : la page unique (tous les écrans et fenêtres).
- [app.js](app.js) : le cœur de l'appli (comptes, clubs, rôles, séances, groupes, admin, notifications côté appli). Très gros fichier : cherche avec Grep plutôt que de tout lire.
- [school.js](school.js) : école d'escalade (cours, élèves, appel) et cycles. Utilise les variables globales de app.js.
- [tutorials.js](tutorials.js) : tutoriels affichés à la première ouverture d'un onglet et après les grosses mises à jour (mode d'emploi en tête du fichier).
- [styles.css](styles.css) : tout le style.
- [service-worker.js](service-worker.js) : cache hors connexion et réception des notifications.
- **Firebase** (projet `ffme-plateforme-entrainement`) : connexion des comptes (Auth) et base de données (Firestore), chargés depuis le CDN en version « compat » 10.13.
- [firestore.rules.txt](firestore.rules.txt) : règles de sécurité Firestore (qui peut lire ou écrire quoi). Elles sont publiées **à la main** en copiant tout le fichier dans la console Firebase (voir [ADMIN_SETUP.md](ADMIN_SETUP.md)).
- **Séances attribuées côté coach** : seulement celles à faire, celles terminées depuis 14 jours et les siennes ; l'historique plus ancien d'un athlète est chargé à la demande (`loadFullAssignmentHistory`, bouton « Voir plus ancien », calendrier, cycles). Ne jamais conclure qu'un athlète n'a pas de séance sans vérifier `isAssignmentHistoryComplete`. Index Firestore composite `assignments` (clubId, doneAt) créé à la main dans la console (voir [ADMIN_SETUP.md](ADMIN_SETUP.md)) ; sans lui, l'appli recharge tout comme avant.
- [notifications-worker/](notifications-worker/) : petit serveur Cloudflare Worker qui envoie les notifications push (voir son README).
- **E-mails de connexion** (validation d'adresse, mot de passe oublié, changement d'adresse) : envoyés par Firebase et réglés dans la console, pas dans le code : [EMAILS_SETUP.md](EMAILS_SETUP.md). Le pseudo est transmis à Firebase à l'inscription (`displayName`) pour le « Bonjour … » du texte imposé.
- **Cloudflare R2** (bucket en Europe, sortie de données gratuite) : vidéos des athlètes. Pas de règles à publier : c'est le Worker qui vérifie les droits. Mise en route : [VIDEOS_SETUP.md](VIDEOS_SETUP.md).

## Vidéos pour le coach
- L'athlète (ou son parent lié) ajoute jusqu'à 3 vidéos (500 Mo max) dans le bilan d'une séance ; envoi immédiat, sans valider la séance.
- Compression sur le téléphone avant l'envoi (`compressVideo`) : bibliothèque Mediabunny chargée depuis jsDelivr (version figée), 1080p max, 5 Mbit/s, MP4 H.264. Si elle échoue ou si la vidéo est déjà légère (H.264, ≤ 1080p, ≤ 6,5 Mbit/s), l'originale est envoyée. Réglages comparables avec [outils/test-compression-video.html](outils/test-compression-video.html) (préréglage « Recommandée »).
- Fichiers : `assignmentVideos/<club>/<athlète>/<attribution>/<vidéo>`. L'attribution garde `videos` = `[{ id, path, size, contentType, uploadedAt }]` et `videoComments` = `{ <id vidéo>: { text, authorId, authorName, at } }` (écrits par les coachs seulement). Toujours lire via `getAssignmentVideos` (filtre les identifiants et chemins anormaux : la liste est écrite par l'athlète).
- Effacement après 30 jours par une règle « cycle de vie » du bucket (pas de code) ; l'appli affiche « vidéo supprimée » passé ce délai (`isVideoExpired`).
- Accès aux fichiers : le Worker (routes `/video-upload-url`, `/video-url`, `/video-delete`) lit la séance avec le jeton de l'utilisateur (donc les règles Firestore s'appliquent), puis donne des liens signés valables quelques heures. Le fichier va directement du téléphone à R2 (`putVideoFile`). Le chemin est recalculé par le Worker, jamais repris de la liste. Envoi réservé à l'athlète et à ses parents liés (`users/<athlète>/linkedParents/<uid>`).
- Les clés R2 (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) restent uniquement dans les secrets du Worker Cloudflare.

## Contenu des blocs
- `description` = texte brut (aperçus, anciennes versions) ; `descriptionHtml` = texte mis en forme, **toujours** affiché via `renderBlockContent` / `sanitizeRichText` (jamais directement en `innerHTML`).
- Photos : compressées sur l'appareil, une par document dans la collection `blockPhotos` (lisible par le club). Le bloc ne garde que `photoIds`. La bibliothèque commune ne reprend pas les photos (autres clubs).
- Quand un bloc est recopié (séance, attribution, cours, bibliothèque), utiliser `getBlockContentFields`.
- Catégories : un bloc a `categories` (liste, lue via `getBlockCategories`) et garde `category` = la première pour les anciennes versions. Liste du club via `getClubCategories` (ajoute « Agrès » aux clubs existants).
- Intensité prévue d'une séance : `session.intensity` (1 à 10, `getSessionIntensity`), recopiée dans `sessionSnapshot.intensity`.
- Durée d'un bloc : obligatoire à la création / modification. `block.duration` (secondes) = durée globale saisie en minutes ; `getBlockDuration` prend le calcul du chronométrage s'il existe, sinon cette durée. Les blocs créés avant n'en ont pas.
- Chronométrage d'un bloc : `block.timing = { sets, reps, work, rest, setRest }` (secondes, 0 = vide), lu via `getBlockTiming`. Repos entre deux blocs d'une séance : `session.blockRests[i]` (repos APRÈS le bloc i), recopié en `block.restAfter` dans les blocs figés. Le chrono (`startTimer`) enchaîne effort / repos × répétitions, puis repos entre séries × séries ; `startRestCountdown` lance un repos seul.

## Rôles
Clubs d'un compte : la liste `clubIds` (lue via `getUserClubIds`) ; `clubId` = club ouvert en ce moment. Un ancien compte (seulement `clubId`) passe au nouveau format à sa connexion (`migrateLegacyClubIds`). Le coach ne cherche les membres que par `clubIds` : un membre présent seulement dans l'annuaire lui est masqué jusqu'à cette mise à jour.

Rôles dans un club, du plus bas au plus haut : `athlete` < `initiateur` < `coach` < `entraineur` < `gerant`. Il existe aussi un admin de plateforme (claim Firebase `admin`) et des liens parent ↔ enfant. Toute nouvelle fonction qui touche aux données doit respecter ces droits **dans l'appli ET dans firestore.rules.txt**.

## Mise en ligne
- Le site est publié sur GitHub Pages (`lokktay.github.io`) à partir de la branche `main`.
- **À chaque mise en ligne** : incrémenter `ASSET_VERSION` dans [service-worker.js](service-worker.js) **et** tous les `?v=…` dans [index.html](index.html) (même numéro). Sinon les téléphones gardent l'ancienne version en cache.
- Si les règles Firestore ont changé, rappeler de les republier dans la console Firebase **avant** de publier le site.
- Si [notifications-worker/worker.js](notifications-worker/worker.js) a changé, rappeler qu'il faut aussi redéployer le Worker Cloudflare.
- Grosse nouveauté visible : proposer d'ajouter un tutoriel « nouveautés » dans [tutorials.js](tutorials.js).
- **À chaque mise en ligne qui change quelque chose pour les utilisateurs** : ajouter une entrée en tête de `PATCH_NOTES` dans [app.js](app.js) (onglet « Nouveautés » de la cloche), en phrases simples : ajouts, modifications, retraits.

## Sécurité
- **Le dépôt GitHub est public** : ne jamais y mettre de clé privée, mot de passe, clé de compte de service ni adresse e-mail personnelle. La clé privée des notifications (`VAPID_PRIVATE_JWK`) reste uniquement dans Cloudflare.
- La config Firebase présente dans app.js est publique par nature : la vraie protection, ce sont les règles Firestore.
- Toujours échapper le texte saisi par les utilisateurs avant de l'afficher (`escapeHtml`).

## Outils installés
- **Playwright** (déclaré dans [.mcp.json](.mcp.json)) : ouvrir l'appli dans un vrai navigateur, cliquer, faire des captures, notamment en taille téléphone.
- **Cloudflare** (déclaré dans [.mcp.json](.mcp.json), connexion par `/mcp`) : consulter et régler le Worker et R2 directement. Ne jamais lire ni écrire les secrets du Worker (clés R2, clé VAPID) : c'est le porteur du projet qui les saisit dans le tableau de bord.
- **Skill `web-design-guidelines`** (Vercel) : checklist d'interface et d'accessibilité. L'appli est en français : ignorer ses règles de rédaction propres à l'anglais (Title Case, guillemets anglais).

## Vérifier avant de dire « c'est fini »
- L'appli est utilisée surtout **sur mobile** : vérifier l'affichage en petit écran.
- Vérifier selon les rôles concernés (athlète, coach, gérant, parent…).
- Ne pas faire de commit ni de push sans que je le demande.
