# 15 — Interface commune

## Objectif
Donner à tous les écrans les mêmes briques, pour que chacun s'y retrouve sans apprendre, au doigt, à la souris ou au clavier.

## User stories
- Sur mon téléphone, je trouve chaque page au même endroit, sous mon pouce.
- Sur mon ordinateur, l'écran est utilisé et je vois sur quoi je peux cliquer.
- Mamie agrandit le texte et rien ne disparaît.

## Règles métier
L'apparence est dans la [maquette](../mockups/README.md), les règles d'écriture et de composition dans [ui.md](../ui.md). Cette spec fixe ce qui se vérifie.

### Navigation
- Une barre en bas sur téléphone, une barre latérale à partir de 48 rem de large. Les deux viennent de la même liste de liens et signalent la page courante.
- Un lien n'apparaît que si sa page existe. Notifications est dans la barre latérale sur ordinateur ; sur téléphone, on y va par la cloche de l'en-tête, absente des pages d'administration.
- Personnes et Groupes sont dans la barre latérale, sous « Administration ». Sur téléphone, on y entre par Moi, puis deux onglets mènent de l'un à l'autre. Un Compte non Admin ne reçoit aucun de ces liens, même masqué.
- Le retour d'une fiche mène à sa liste, à la position de défilement d'avant.

### Actions
- Quatre styles de boutons : principal, secondaire, discret, destructif. Le rouge est réservé au destructif.
- Tout élément cliquable montre le curseur main, réagit au survol et à l'appui, et a un contour visible au clavier. Le texte d'un bouton ne se sélectionne pas. Un bouton désactivé se voit et ne réagit pas.
- Pendant un envoi, le bouton montre l'attente et un second appui n'envoie rien.
- Les actions secondaires sont dans un menu `⋯`.

### Panneaux
- Formulaire court ou confirmation : un panneau monté du bas sur téléphone, une fenêtre centrée sur ordinateur. C'est le même composant.
- Le focus y entre, y reste, et revient au bouton d'ouverture à la fermeture. Échap et « Fermer » le ferment. Une confirmation place le focus sur « Annuler », un formulaire dans son premier champ.
- Si le bouton d'ouverture a disparu, le focus va au titre de la section.
- Une erreur de validation ou de réseau garde le panneau ouvert et la saisie intacte.

### Confirmations brèves
- Après une action réussie, un message court s'affiche et est annoncé aux lecteurs d'écran, même si l'action a retiré l'élément touché.
- Il disparaît seul, sans voler le focus ni cacher une action.

### Choix multiple
- Pour ajouter plusieurs éléments : des cases à cocher, et un bouton qui compte, « Ajouter (3) ». Sans case cochée, il est désactivé.
- L'envoi est **tout ou rien** : si un seul choix est refusé, rien n'est ajouté et le panneau reste ouvert avec le message.

## Données
Aucune.

## Critères d'acceptation
- **UI-1** (e2e) Au format téléphone, la navigation est en bas de l'écran ; au format ordinateur, sur le côté. La page courante est annoncée. Un Admin atteint Personnes et Groupes dans les deux formats ; la page d'un Compte non Admin ne contient aucun lien d'administration.
- **UI-2** (e2e) À 360, 390, 800 et 1280 px de large, puis à 360 px avec le texte à 200 %, chaque écran existant s'affiche avec un nom de 60 caractères sans espace, sans défilement horizontal ni texte de bouton coupé.
- **UI-3** (e2e) Sur chaque écran existant, les boutons et les liens d'action mesurent au moins 48 × 48 px et montrent le curseur main. Le survol change l'apparence des boutons, et leur texte ne se sélectionne pas.
- **UI-4** (e2e) Au clavier seul, on ouvre un menu, puis un panneau ; le focus reste dans le panneau, Échap le ferme et le focus revient au bouton d'ouverture. L'élément qui a le focus a toujours un contour visible.
- **UI-5** (e2e) Annuler une invitation en attente affiche et annonce la confirmation, alors que la zone du lien a disparu.
- **UI-6** (e2e) Quand le serveur refuse un formulaire ou que le réseau est coupé, le panneau reste ouvert avec la saisie et un message. Deux appuis rapides n'envoient qu'une requête.

## Disponibilité
L06a pose ces briques et refait les écrans déjà livrés. Les écrans suivants les réutilisent dans leurs lots et étendent les tests de UI-2 et UI-3. Le choix multiple arrive avec L06b.
