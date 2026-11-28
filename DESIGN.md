# Top Training — charte graphique

Style « **Podium menthe** » : esprit sport et compétition (chiffres mis en avant, effort, progression), mais chaleureux et épuré.
Maquettes de référence : planche « Top Training — pistes de direction artistique », rangée « Style retenu ».

La règle n°1 du [CLAUDE.md](CLAUDE.md) passe avant tout : **clarté et interface épurée**.

## Couleurs

Thème principal : **sombre, bleu nuit**.

| Rôle | Couleur | Usage |
|---|---|---|
| Fond | `#071526` | Fond des pages, barre de navigation |
| Surface | `#0F2140` | Cartes, champs, fenêtres |
| Trait / piste | `#1C3358` | Bordures, séparations, barres vides, boutons secondaires |
| Texte | `#F2F6FC` | Texte principal |
| Texte secondaire | `#9FB2CC` | Dates, légendes, libellés de chiffres |
| **Bleu action** | `#1F6FEB` | Boutons principaux (texte blanc), barre d'accent en haut des cartes importantes |
| **Menthe** | `#2EE6A6` | Accent : « Demain », « En cours », onglet actif, valeur choisie, bouton flottant « Créer ». **Texte foncé `#071526` dessus, jamais blanc.** |
| Erreur / suppression | `#FF6B6B` | Uniquement pour les erreurs et les actions destructrices |

Règles :
- **Une seule couleur d'accent (menthe) par zone.** Pas plus de deux couleurs vives visibles en même temps.
- Le menthe signale ce qui est **important ou actif**, pas une simple décoration.
- Le bleu action est réservé à **l'action principale** de l'écran (un seul gros bouton bleu par écran).
- Contraste minimum 4,5:1 pour le texte (vérifié pour les couples ci-dessus).
- Couleurs des catégories de blocs : versions claires lisibles sur fond sombre (ex. `#8FB8FF` bleu, `#FFB27A` orange), sur pastille `#1C3358`.

## Polices (Google Fonts, gratuites)

| Rôle | Police | Graisses |
|---|---|---|
| Titres, chiffres, nom de l'appli | **Saira Semi Condensed** | 600, 700, 800 |
| Texte, boutons, formulaires | **Nunito Sans** | 400, 600, 700, 800 |

- Les **chiffres clés** (heure, durée, intensité, séries, temps grimpé) sont en Saira, gros (24–28 px), avec leur libellé en petit texte secondaire en dessous.
- Le nom « Top Training » est en Saira 800, en majuscules.
- Petites étiquettes (« Prochaine séance », catégories) : 12 px, gras, majuscules, léger espacement.
- Texte courant : 15 px minimum sur téléphone, interligne 1,5.

## Formes et espacements

- Cartes : coins arrondis **16 px**, fond surface, pas d'ombre. La carte la plus importante de l'écran porte une **barre bleue de 4 px en haut**.
- Boutons : coins **10–12 px**, hauteur **46 px minimum** (52 px pour le bouton principal en bas d'écran).
- Pastilles / étiquettes : coins 6 px.
- Zones touchables : **44 × 44 px minimum**.
- Marges de page : 20 px sur téléphone. Espace entre blocs : 14–18 px.
- Icônes : traits fins arrondis (épaisseur 2), jamais d'émojis.

## Composants types

- **Carte « prochaine séance »** : étiquette, titre, 3 chiffres clés en grille, un bouton bleu.
- **Ma semaine** : 2 chiffres + mini graphique 7 jours (barres bleues, jour en cours en menthe, jours vides en piste `#1C3358`).
- **Progression d'une séance** : segments horizontaux (fait = menthe, en cours = bleu, à venir = piste).
- **Effort ressenti** : rangée de 10 cases, la valeur choisie en menthe.
- **Onglets** : contrôle segmenté sur surface, onglet actif en bleu action.
- **Navigation du bas** : 4 onglets maximum, actif en menthe.

## À éviter

- Dégradés décoratifs, ombres lourdes, bordures colorées sur le côté des cartes.
- Plusieurs boutons principaux sur le même écran.
- Texte blanc sur le menthe.
- Le rouge pour autre chose qu'une erreur ou une suppression.
- Toute référence visuelle à la FFME (logo, bleu `#0055A4` comme couleur de marque).

## Décisions

- **Mode sombre uniquement** : le choix clair / sombre a été retiré des paramètres.
- **Logo** : `icon-192.png` / `icon-512.png` (même image), affiché rond dans l'en-tête à côté de « TOP TRAINING ».
- Couleurs de texte proposées dans l'éditeur de blocs : blanc, rouge `#FF6B6B`, orange `#FFA94D`, menthe, bleu `#5B9BFF`, violet `#C792FF` (toutes lisibles sur fond sombre).
