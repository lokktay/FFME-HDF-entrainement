# Vidéos pour le coach : la mise en route, pas à pas

> **Astuce :** dans VS Code, appuie sur **Ctrl + Maj + V** pour voir ce guide en plus joli, avec les cases à cocher.

Ce guide se fait **une seule fois**. Compte environ **30 minutes**. Suis les parties **dans l'ordre**, sans en sauter.

---

## Les mots à connaître (juste 4)

- **Cloudflare R2** : un grand disque dur sur internet. C'est là que les vidéos seront rangées.
- **Bucket** : un dossier dans ce disque dur. On va en créer un pour les vidéos.
- **Worker** : le petit programme sur Cloudflare qui envoie déjà les notifications. Il va aussi garder la porte du dossier : il vérifie qui a le droit d'envoyer ou de regarder une vidéo.
- **Clé** : le mot de passe du dossier. Seul le Worker doit la connaître.

## Comment lire ce guide

- Cloudflare est en anglais. Le texte **en gras** est le texte exact du bouton sur lequel cliquer. La traduction est entre parenthèses.
- Le texte `dans un cadre gris` est à copier tel quel, sans rien changer.
- ✅ te dit ce que tu dois voir quand tout s'est bien passé.
- **Tu es bloqué ?** Un bouton n'a pas le même nom, ou tu ne trouves pas quelque chose ? Fais une capture d'écran (touches **Windows + Maj + S**) et envoie-la-moi.

## Ce qu'il te faut

- Ton ordinateur.
- Ton compte **Cloudflare** : celui qui sert déjà pour les notifications.
- Ton compte **Google** qui ouvre la console Firebase.
- **VS Code** ouvert sur le projet.
- Une carte bancaire : Cloudflare la demande même si c'est gratuit. Tu ne paies rien sous les limites gratuites.

## Liste de contrôle

Coche au fur et à mesure :

> **Le 5 décembre 2026, Claude a déjà fait les parties 1, 2, 3, 4 et 7, ainsi que la ligne `R2_S3_URL` de la partie 6.** Il te reste la partie 5, les 2 lignes « Secret » de la partie 6, puis les parties 8 à 10.

- [x] Partie 1 : créer le dossier des vidéos
- [x] Partie 2 : effacer les vidéos au bout de 30 jours
- [x] Partie 3 : autoriser l'appli à déposer des vidéos
- [x] Partie 4 : copier l'adresse du dossier
- [ ] Partie 5 : créer la clé du dossier
- [ ] Partie 6 : donner l'adresse et la clé au Worker (l'adresse est déjà faite : seulement les 2 lignes « Secret »)
- [x] Partie 7 : mettre le nouveau programme du Worker
- [ ] Partie 8 : mettre à jour les règles Firebase
- [ ] Partie 9 : mettre l'appli en ligne
- [ ] Partie 10 : tester

---

## Partie 1 : créer le dossier des vidéos

1. Va sur **https://dash.cloudflare.com** et connecte-toi.
2. Dans le menu de gauche, clique sur **R2 object storage**. Il est parfois rangé dans **Storage & databases** (stockage).
3. **Seulement la première fois :** Cloudflare te demande d'activer R2 et d'ajouter une carte bancaire ou PayPal. Suis les écrans. Le prix affiché est de **0 $ par mois**.
4. Clique sur le bouton **Create bucket** (créer un dossier).
5. Dans la case **Bucket name** (nom du dossier), écris :
   `top-training-videos`
6. Dans **Location** (emplacement), choisis **Specify jurisdiction** (choisir une zone), puis **European Union (EU)** (Union européenne).
   *Pourquoi :* les vidéos montrent parfois des enfants. Elles restent ainsi en Europe.
7. Si on te demande une **Default storage class** (type de stockage), laisse **Standard**.
8. Clique sur **Create bucket** (créer le dossier).

✅ Tu arrives sur la page du dossier `top-training-videos`. Il est vide et a des onglets en haut : **Objects**, **Metrics**, **Settings**.

## Partie 2 : effacer les vidéos au bout de 30 jours

Les vidéos s'effaceront toutes seules au bout de 30 jours. C'est ce qui garde le stockage gratuit.

1. Sur la page du dossier, clique sur l'onglet **Settings** (réglages).
2. Descends jusqu'à **Object lifecycle rules** (règles de durée de vie).
   Une règle nommée « Default Multipart Abort Rule » existe peut-être déjà : **ne la touche pas**.
3. Clique sur **Add rule** (ajouter une règle).
4. Dans **Rule name** (nom de la règle), écris :
   `effacer-apres-30-jours`
5. Pour la portée de la règle, choisis **Apply to all objects in your bucket** (s'applique à tous les fichiers du dossier).
6. Coche ou active **Delete objects** / **Delete uploaded objects** (effacer les fichiers). Écris `30` et choisis **Days** (jours).
7. Ne coche rien d'autre. Clique sur **Add rule** ou **Save** (enregistrer).

✅ La règle `effacer-apres-30-jours` apparaît dans la liste, avec « 30 days ».

## Partie 3 : autoriser l'appli à déposer des vidéos

Pour se protéger, le dossier refuse les vidéos qui viennent d'un site internet. On va lui dire d'accepter celles de ton appli.

1. Reste dans l'onglet **Settings** du dossier.
2. Trouve **CORS policy**, puis clique sur **Add CORS policy** ou **Edit** (modifier).
3. Une case avec du texte s'ouvre. Clique dedans, appuie sur **Ctrl + A** (tout sélectionner), puis sur **Suppr** pour tout effacer.
4. Copie le bloc ci-dessous **en entier**, du premier `[` au dernier `]`, puis colle-le dans la case avec **Ctrl + V** :

```json
[
  {
    "AllowedOrigins": ["https://lokktay.github.io"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

5. Clique sur **Save** (enregistrer).

✅ La page affiche la règle enregistrée, avec `https://lokktay.github.io` dedans.

## Partie 4 : copier l'adresse du dossier

1. Reste dans l'onglet **Settings** du dossier.
2. Tout en haut, cherche la ligne **S3 API**. À côté, il y a une adresse qui commence par `https://`.
3. Clique sur la petite icône de copie (deux carrés) à côté de l'adresse.
4. Ouvre le **Bloc-notes** de Windows : touche **Windows**, tape `bloc-notes`, puis **Entrée**.
5. Écris `ADRESSE :` puis colle l'adresse avec **Ctrl + V**.

✅ L'adresse ressemble à ceci, avec des chiffres et des lettres à la place des `xxxx` :
`https://xxxxxxxxxxxx.eu.r2.cloudflarestorage.com/top-training-videos`

Vérifie deux choses :
- elle contient bien `.eu.` ;
- elle **finit** bien par `/top-training-videos`. S'il manque cette fin, ajoute-la à la main.

## Partie 5 : créer la clé du dossier

1. Retourne sur la page d'accueil de R2 : menu de gauche, **R2 object storage**.
2. Clique sur **Manage API tokens** (gérer les clés).
   Si tu ne le vois pas, regarde dans l'encadré **Account details** à droite : ligne **API Tokens**, puis **Manage**.
3. Clique sur **Create Account API token** (créer une clé). Si on te propose deux choix, prends celui avec **Account**.
4. Remplis :
   - **Token name** (nom de la clé) : `worker-videos`
   - **Permissions** (droits) : choisis **Object Read & Write** (lire et écrire des fichiers)
   - **Specify bucket(s)** (quels dossiers) : choisis **Apply to specific buckets only** (seulement certains dossiers), puis sélectionne `top-training-videos`
   - **TTL** (durée de validité) : **Forever** (pour toujours)
   - Ne touche à rien d'autre.
5. Clique sur **Create Account API Token** (créer la clé).
6. Une page s'affiche avec plusieurs codes. **Elle ne s'affichera qu'une seule fois.** Dans ton Bloc-notes, recopie ces deux codes :
   - écris `ID :` puis colle le code de la ligne **Access Key ID** ;
   - écris `SECRET :` puis colle le code de la ligne **Secret Access Key**.
   Ignore les autres lignes (« Token value » et les adresses).

✅ Ton Bloc-notes contient 3 lignes : `ADRESSE :`, `ID :` et `SECRET :`.

> ⚠️ **Ces codes sont le mot de passe de toutes les vidéos.**
> Ne les colle **nulle part ailleurs** que dans Cloudflare à la partie 6.
> Ne les mets pas dans le projet, ni dans un e-mail. **Ne me les envoie pas non plus.**
> Tu as fermé la page trop vite ? Pas grave : supprime la clé `worker-videos` et recommence la partie 5.

## Partie 6 : donner l'adresse et la clé au Worker

1. Dans Cloudflare, menu de gauche, clique sur **Workers & Pages**. Il est parfois rangé dans **Compute**.
2. Clique sur ton Worker : `ffme-hdf-entrainement`.
3. Clique sur l'onglet **Settings** (réglages).
4. Trouve **Variables and Secrets** (variables et secrets).
   Tu y vois déjà les réglages des notifications, comme `VAPID_PUBLIC_KEY`. **Ne les touche pas.**
5. Clique sur **Add** (ajouter) et remplis la **1re ligne** :
   - **Type** : **Text**
   - **Variable name** (nom) : `R2_S3_URL`
   - **Value** (valeur) : colle l'**ADRESSE** de ton Bloc-notes
6. Clique encore sur **Add** pour la **2e ligne** :
   - **Type** : **Secret**
   - **Variable name** : `R2_ACCESS_KEY_ID`
   - **Value** : colle le code **ID** de ton Bloc-notes
7. Clique encore sur **Add** pour la **3e ligne** :
   - **Type** : **Secret**
   - **Variable name** : `R2_SECRET_ACCESS_KEY`
   - **Value** : colle le code **SECRET** de ton Bloc-notes
8. Clique sur **Deploy** (enregistrer et mettre en service).

Attention, les noms doivent être écrits **exactement** comme ici : en majuscules, avec les `_`. Le plus sûr est de les copier depuis ce guide.

✅ Les 3 nouvelles lignes apparaissent dans la liste. Les deux « Secret » affichent « Value encrypted » (valeur cachée) : c'est normal.

👉 **Maintenant, ferme le Bloc-notes et clique sur « Ne pas enregistrer ».** Les codes ne doivent rester nulle part sur ton ordinateur.

## Partie 7 : mettre le nouveau programme du Worker

1. Dans **VS Code**, colonne de gauche, ouvre le dossier `notifications-worker`, puis clique sur `worker.js`.
2. Clique dans le texte du fichier, puis appuie sur **Ctrl + A** (tout sélectionner) et **Ctrl + C** (copier).
3. Dans Cloudflare, sur la page de ton Worker, clique sur le bouton **Edit code** (modifier le code), en haut à droite.
4. Un éditeur s'ouvre avec du code. Clique dans ce code, puis appuie sur **Ctrl + A**, **Suppr**, et enfin **Ctrl + V** (coller).
5. Clique sur **Deploy** (mettre en service) en haut à droite. Si une fenêtre te demande de confirmer, clique encore sur **Deploy** ou **Save and deploy**.

✅ Un message vert confirme que c'est déployé (« Deployed » ou « Version deployed »).

## Partie 8 : mettre à jour les règles Firebase

Les règles Firebase décident qui a le droit de lire ou modifier quoi dans la base. Il y a de nouvelles règles pour les vidéos et les commentaires.

1. Dans **VS Code**, ouvre le fichier `firestore.rules.txt` (colonne de gauche).
2. Clique dans le texte, puis **Ctrl + A** et **Ctrl + C**.
3. Va sur **https://console.firebase.google.com** et clique sur le projet `ffme-plateforme-entrainement`.
4. Dans le menu de gauche, clique sur **Firestore Database**. Il est parfois rangé dans **Créer** ou **Build**.
5. Clique sur l'onglet **Règles**.
6. Clique dans le texte des règles, puis **Ctrl + A**, **Suppr** et **Ctrl + V**.
7. Clique sur **Publier**.

✅ Un message confirme que les règles sont publiées. S'il y a une erreur en rouge, ne publie pas et envoie-moi une capture d'écran.

## Partie 9 : mettre l'appli en ligne

Écris-moi simplement : **« La configuration des vidéos est faite, tu peux publier. »**
Je m'occupe d'envoyer la nouvelle version sur internet (version 26).

Ensuite :
1. Attends **5 minutes**, le temps que le site se mette à jour.
2. Sur ton téléphone, ferme complètement l'appli, puis rouvre-la. Si rien n'a changé, refais-le une deuxième fois.

✅ Dans l'appli, la cloche > **Nouveautés** affiche « Vidéos pour votre coach ».

## Partie 10 : tester

Il te faut deux comptes : un **athlète** et le **coach** qui lui a attribué une séance. Tu peux utiliser deux téléphones, ou un téléphone et un ordinateur.

- [ ] **Athlète, sur le téléphone :** ouvre une séance et descends jusqu'au bilan. Touche **Ajouter une vidéo**, puis choisis une vidéo d'1 à 2 minutes.
  ✅ La barre affiche d'abord « Préparation de la vidéo… », qui allège la vidéo. Elle affiche ensuite « Envoi de la vidéo… ». À la fin, la vidéo apparaît et se lit.
  Note combien de temps prend la « Préparation » et dis-le-moi.
- [ ] **Coach :** l'accueil affiche **À traiter**, avec « 1 vidéo à regarder ». Ouvre la séance et regarde la vidéo.
  ✅ La vidéo se lit, et les prises sont assez nettes pour bien les voir.
- [ ] **Coach :** écris un commentaire sous la vidéo, puis touche **Envoyer le commentaire**.
- [ ] **Athlète :** il reçoit la notification « Ton coach a répondu ».
  ✅ Son accueil affiche **Réponse de votre coach**, et le commentaire est sous la vidéo.
- [ ] **Parent** connecté sur le compte de son enfant : il peut ajouter et regarder une vidéo.
- [ ] **Athlète :** il supprime une vidéo.
  ✅ Dans Cloudflare, le dossier `top-training-videos`, onglet **Objects**, ne la contient plus.
- [ ] **Poids :** dans le même onglet **Objects**, une vidéo d'une minute pèse environ **35 à 40 Mo**.

---

## Si quelque chose ne marche pas

| Ce que tu vois dans l'appli | Ce qu'il faut faire |
|---|---|
| « Le stockage des vidéos n'est pas encore configuré » | Refais la **partie 6** : vérifie les 3 noms (majuscules, `_`) et que l'adresse finit par `/top-training-videos`. |
| « connexion interrompue », dès 0 % | Refais la **partie 3** : le bloc de texte doit être collé en entier et enregistré. |
| « le stockage a refusé le fichier (erreur 403) » | La clé est mal copiée. Supprime la clé `worker-videos`, puis refais les **parties 5 et 6**. |
| « Accès refusé à cette séance » | Refais la **partie 8**, ou bien ce compte n'a pas le droit de voir cette séance. |
| La « Préparation » est très longue | C'est le téléphone qui allège la vidéo : compte à peu près la durée de la vidéo, parfois plus sur un vieux téléphone. L'appli doit rester ouverte. |
| La vidéo ne se lit pas sur l'ordinateur du coach | Envoie-moi le modèle du téléphone de l'athlète. En attendant, sur iPhone : **Réglages > Appareil photo > Formats > Le plus compatible**. |

Rien de tout ça ? Envoie-moi une capture d'écran du message.

---

## À savoir

**Combien ça coûte ?**
- Tu as droit à **10 Go gratuits** par mois, pour toute l'appli (tous les clubs ensemble). Regarder les vidéos est **toujours gratuit**.
- Une vidéo de 2 minutes, une fois allégée, pèse environ 75 Mo. Elles sont effacées au bout de 30 jours, donc environ **130 vidéos de 2 minutes par mois restent gratuites**.
- Au-delà, ça coûte environ **0,1 centime par vidéo**. Par exemple, 30 grimpeurs qui envoient 2 vidéos par séance, 3 fois par semaine, coûtent environ **0,75 $ par mois**.
- **Facultatif :** pour être prévenu par e-mail en cas de dépense, va dans Cloudflare, menu **Notifications**, puis **Add** (ajouter). Choisis **Usage Based Billing** (facturation à l'usage) et indique un petit montant, par exemple 1 $.

**Vie privée**
- Les vidéos peuvent montrer des enfants. Elles sont rangées en Europe.
- Seuls l'athlète, ses parents liés et les coachs de son club peuvent les voir.
- Les liens vers les vidéos ne marchent que quelques heures.
- Pense à prévenir les familles, par exemple dans le règlement du club ou l'autorisation de droit à l'image.
