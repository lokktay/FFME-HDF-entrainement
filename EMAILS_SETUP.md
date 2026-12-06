# E-mails de connexion : les régler dans Firebase, pas à pas

> **Astuce :** dans VS Code, appuie sur **Ctrl + Maj + V** pour voir ce guide en plus joli, avec les cases à cocher.

Ce guide se fait **une seule fois**. Compte environ **15 minutes**. Tout se passe dans la console Firebase : il n'y a rien à publier, les changements comptent tout de suite.

> ⚠️ **Ce fichier est public** (il est sur GitHub). N'y écris jamais d'adresse e-mail personnelle.

---

## De quoi on parle

L'appli envoie 3 e-mails. Ce n'est pas elle qui les écrit : c'est **Firebase**, le service de Google qui gère les comptes. On les règle donc dans la console Firebase.

| E-mail | Quand il part | Ce qu'on peut changer |
|---|---|---|
| Validation de l'adresse e-mail | À l'inscription | Expéditeur, objet, adresse de réponse. Le texte est imposé par Google (contre le spam). |
| Réinitialisation du mot de passe | « Mot de passe oublié ? » | Tout, y compris le texte |
| Modification de l'adresse e-mail | Quand quelqu'un change son adresse dans l'appli : prévient l'ancienne adresse | Expéditeur, objet, adresse de réponse |

**Ce que ce guide ne change pas :** l'adresse d'expédition reste `noreply@ffme-plateforme-entrainement.firebaseapp.com`. Dans la boîte de réception, on verra « Top Training » comme nom d'expéditeur, mais pour sortir vraiment des spams il faudra un nom de domaine (voir « Plus tard » à la fin).

## Comment lire ce guide

- La console Firebase s'affiche en français ou en anglais selon ton compte Google. Le texte **en gras** est le nom du bouton en français, l'anglais est entre parenthèses.
- Le texte `dans un cadre gris` est à copier tel quel.
- `%APP_NAME%`, `%LINK%` et `%EMAIL%` sont à laisser tels quels : Firebase les remplace par le nom de l'appli, le lien à cliquer et l'adresse de la personne.
- ✅ te dit ce que tu dois voir quand tout s'est bien passé.
- **Tu es bloqué ?** Fais une capture d'écran (touches **Windows + Maj + S**) et envoie-la-moi.

## Liste de contrôle

- [ ] Partie 1 : le nom de l'appli dans les e-mails
- [ ] Partie 2 : les e-mails en français
- [ ] Partie 3 : choisir l'adresse de réponse
- [ ] Partie 4 : l'e-mail de validation d'adresse
- [ ] Partie 5 : l'e-mail « mot de passe oublié »
- [ ] Partie 6 : l'e-mail de changement d'adresse
- [ ] Partie 7 : tester

---

## Partie 1 : le nom de l'appli dans les e-mails

Ce nom remplace `%APP_NAME%` dans tous les e-mails, **y compris dans le texte imposé** de l'e-mail de validation (« L'équipe … »). Aujourd'hui, c'est sans doute un nom technique peu engageant.

1. Ouvre la console Firebase : https://console.firebase.google.com, puis le projet **ffme-plateforme-entrainement**.
2. En haut à gauche, clique sur la **roue dentée** à côté de **Vue d'ensemble du projet** (Project Overview), puis sur **Paramètres du projet** (Project settings).
3. Onglet **Général** (General), ligne **Nom public** (Public-facing name) : clique sur le **crayon**.
4. Écris `Top Training`, puis **Enregistrer** (Save).
   - Si Firebase demande une **adresse e-mail d'assistance** (Support email), choisis ton adresse Google : elle n'apparaît pas dans ces e-mails.

✅ La ligne **Nom public** affiche « Top Training ».

Ne touche pas à **l'ID du projet** (Project ID) : il ne peut pas changer et l'appli en a besoin.

> Le jour où le nom définitif de l'appli est choisi : change ce **Nom public**, puis le **nom de l'expéditeur** des parties 4 à 6. Les objets et le texte suivent tout seuls.

## Partie 2 : les e-mails en français

1. Dans le menu de gauche, ouvre **Authentication** (rubrique **Créer** / Build), puis l'onglet **Modèles** (Templates).
2. En haut de la page : **Langue du modèle** (Template language), clique sur le **crayon**, choisis **Français**, puis **Enregistrer** (Save).

✅ Les modèles affichés sont en français.

## Partie 3 : choisir l'adresse de réponse

Si quelqu'un répond à un e-mail (« je n'arrive pas à me connecter »), sa réponse arrive à cette adresse. Une vraie adresse de réponse inspire aussi un peu plus confiance aux boîtes mail.

- Choisis une adresse que tu consultes.
- Elle sera **visible par toutes les personnes qui reçoivent un e-mail** : de préférence une adresse créée pour l'appli (par exemple une nouvelle boîte Gmail), pas ton adresse personnelle.
- Ne l'écris pas dans ce fichier.

## Partie 4 : l'e-mail de validation d'adresse

1. Dans l'onglet **Modèles** (Templates), clique sur **Validation de l'adresse e-mail** (Email address verification), puis sur le **crayon**.
2. Remplis :

   | Champ | À mettre |
   |---|---|
   | **Nom de l'expéditeur** (Sender name) | `Top Training` |
   | **De** (From) | laisse `noreply` |
   | **Répondre à** (Reply to) | l'adresse choisie en partie 3 |
   | **Objet** (Subject) | `Confirmez votre adresse e-mail pour %APP_NAME%` |

3. Le **Message** est grisé : c'est normal, Google ne permet pas de le modifier.
4. **Enregistrer** (Save).

✅ L'aperçu affiche « Top Training » comme expéditeur.

Ne clique pas sur **Personnaliser le domaine** (Customize domain) ni sur **Personnaliser l'URL d'action** (Customize action URL) : c'est pour plus tard.

## Partie 5 : l'e-mail « mot de passe oublié »

1. Clique sur **Réinitialisation du mot de passe** (Password reset), puis sur le **crayon**.
2. **Nom de l'expéditeur**, **De** et **Répondre à** : comme en partie 4.
3. **Objet** (Subject) :

   ```
   Choisissez un nouveau mot de passe pour %APP_NAME%
   ```

4. **Message** : efface tout le texte du champ, puis colle celui-ci :

   ```html
   <p>Bonjour,</p>
   <p>Vous avez demandé à changer le mot de passe de votre compte %APP_NAME% (%EMAIL%).</p>
   <p>Pour choisir un nouveau mot de passe, ouvrez ce lien :</p>
   <p><a href='%LINK%'>%LINK%</a></p>
   <p>Ce lien ne fonctionne qu'une seule fois. S'il ne marche plus, refaites « Mot de passe oublié ? » dans l'appli.</p>
   <p>Vous n'êtes pas à l'origine de cette demande ? Ignorez simplement cet e-mail : votre mot de passe actuel reste valable.</p>
   <p>Bonnes séances,<br>L'équipe %APP_NAME%</p>
   ```

5. **Enregistrer** (Save).

✅ L'aperçu montre le nouveau texte.

Le texte est volontairement simple : pas d'image, pas de majuscules partout, pas de « !!! », un seul lien affiché en entier. Les filtres anti-spam se méfient de tout cela.

## Partie 6 : l'e-mail de changement d'adresse

Il part vers l'**ancienne** adresse quand quelqu'un change son adresse e-mail dans l'appli, pour qu'il puisse annuler si ce n'est pas lui.

1. Clique sur **Modification de l'adresse e-mail** (Email address change), puis sur le **crayon**.
2. **Nom de l'expéditeur**, **De** et **Répondre à** : comme en partie 4.
3. **Objet** (Subject) :

   ```
   Votre adresse e-mail %APP_NAME% a été modifiée
   ```

4. Le **Message** n'est pas modifiable. **Enregistrer** (Save).

Les autres modèles (SMS, authentification multifacteur) ne servent pas dans l'appli : laisse-les tels quels.

## Partie 7 : tester

1. **Mot de passe oublié** : sur l'écran de connexion de l'appli, tape l'adresse de ton compte, puis **Mot de passe oublié ?**.
   ✅ L'e-mail arrive en français, de la part de « Top Training », avec le nouveau texte.
2. **Inscription** (après la mise en ligne de la version 27) : la prochaine fois que tu crées un compte de test, regarde l'e-mail de validation.
   ✅ Il commence par « Bonjour » suivi du pseudo, et se termine par « L'équipe Top Training ».
3. Si un e-mail arrive dans les spams : clique sur **Non spam** (ou « Ce n'est pas du courrier indésirable »). Cela n'aide que ta propre boîte ; la vraie solution est le nom de domaine, ci-dessous.

---

## Plus tard : le nom de domaine (étape 2)

Quand le nom définitif de l'appli sera choisi :

1. Acheter le nom de domaine (par exemple `nomdelappli.fr`, environ 10 € par an).
2. Dans chaque modèle : **Personnaliser le domaine** (Customize domain). Firebase donne quelques lignes à recopier chez le vendeur du domaine ; elles prouvent aux boîtes mail que les e-mails viennent bien de nous. La vérification peut prendre jusqu'à 24 heures.
3. Les e-mails partiront alors de `noreply@nomdelappli.fr` : c'est ce qui les sort vraiment des spams.

Claude t'accompagnera pour cette étape.
