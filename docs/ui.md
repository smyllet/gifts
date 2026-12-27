# Interface

La [maquette interactive](mockups/README.md) validée fait foi pour l'apparence, ce document pour les règles, et la spec [15](features/15-interface.md) pour ce que les tests vérifient. En cas d'écart entre la maquette et une spec de feature, la spec l'emporte.

## Ton
Chaleureux et sobre : fond clair et doux, coins arrondis, une couleur pastel et une forme d'avatar par Personne, et un seul accent cobalt pour les actions. La couleur d'une Personne ne signale jamais un état. Quand une Liste a une date, elle est suivie de « dans N jours ». Les cadeaux servent toute l'année, donc ni sapin ni neige. Pas de thème sombre en v1.

L'application **tutoie**, avec des phrases courtes et des mots courants. On n'écrit jamais « passkey » sans l'expliquer : « Tu te connectes avec ton visage, ton empreinte ou le code de ton téléphone ».

## Lisible par tous
- Texte courant de 18 px, jamais moins de 15 px. La page reste utilisable avec le texte agrandi à 200 %.
- Zones tactiles d'au moins 48 × 48 px.
- Contraste AA (WCAG 2.2). Une information n'est jamais donnée par la couleur seule.
- Un bouton porte un texte. Une icône seule est réservée à `⋯`, à la cloche, au crayon de la page Moi, aux flèches « Monter » et « Descendre », au retour et à la fermeture, avec un libellé pour les lecteurs d'écran.
- Tout ce qui se fait en glissant se fait aussi avec des boutons.
- `prefers-reduced-motion` est respecté.

## Ossature
Conçue pour le téléphone d'abord, puis composée pour l'ordinateur : pas une colonne de téléphone au milieu d'un grand écran.

- **Téléphone** : barre du bas avec **Accueil**, **Mes listes**, **Mes cadeaux**, **Moi**. Les quatre onglets tiennent sur une ligne à 360 px. Avec un texte agrandi à 200 %, elle passe sur deux lignes et ne reste plus collée en bas.
- **Ordinateur**, à partir de 48 rem : barre latérale de 16,5 rem avec les mêmes pages, **Notifications** et son compteur, puis **Administration** (Personnes, Groupes) pour les Admins.
- **Notifications** : la cloche et le lien portent le nombre des non lues, « 99+ » au-delà de 99, et rien quand il n'y en a pas. En **Vue neutre**, il n'est ni affiché ni envoyé, car une Notification peut venir d'une Réservation.
- **Push** : une carte « Être prévenu sur cet appareil ? » dans Moi et dans le centre, seulement si l'instance et le navigateur le permettent. Elle dit le texte exact du message.
- **En-tête** : titre, retour si nécessaire, action de la page, et `⋯` pour les actions secondaires. La cloche y est sur téléphone seulement, avant les actions, sauf sur les pages d'administration, où la place manque.
- **Administration sur téléphone** : la liste s’ouvre depuis Moi, qui reste repéré dans la barre du bas. Les onglets Personnes et Groupes restent sur les listes. Chaque fiche revient à sa liste.
- **Largeurs** : 42 rem au plus pour Moi, Notifications et Administration, qui sont des listes à lire. 70 rem au plus pour Accueil, Mes listes, Liste, Souhait et Mes cadeaux, qui se disposent en grille. L'en-tête et le contenu ont les mêmes marges.
- **Pages sans session** (connexion, Invitation, récupération, lien d'appareil) et **erreurs** : une colonne étroite, centrée, sans navigation.
- **Lien de partage** : la Liste sans navigation, avec le nom de l'application en petit.

Un onglet s'ajoute quand sa page existe. Chaque page a son titre de navigateur. Le nom accessible d'un lien reprend son texte visible dans l'ordre, sous-titres et badges compris.

## Couleur d'une Personne
- Son avatar (couleur, forme, initiale) accompagne son nom partout où elle est citée comme Personne. Il est décoratif : le nom est toujours écrit à côté.
- Le fond et l'en-tête d'une Liste prennent la couleur de son Destinataire, comme la tuile qui y mène.
- La palette est dans la [maquette](mockups/README.md#couleurs), l'attribution dans [03](features/03-admin.md#couleur-et-forme).

## Pages
| Page | Contenu |
|---|---|
| Accueil | Les gens de mes Groupes et leurs Listes, par Groupe ([05](features/05-lists.md#accueil)) |
| Liste, vue d'un autre | Les Souhaits et leur état, puis les Surprises. Action principale d'un Souhait : « Je l'offre » |
| Liste, vue du Destinataire | Les Souhaits sans aucun état. Action principale : « Ajouter un souhait » |
| Souhait | Grande image, prix, lien, note, Variantes, action principale. Deux colonnes sur ordinateur ; sur téléphone, l'action principale reste en bas de l'écran |
| Mes listes | Mes Listes, puis celles des Personnes que je gère, puis les archivées |
| Mes cadeaux | Ce que j'offre, par Destinataire ; un onglet par Personne gérée |
| Moi | Mon nom et mon avatar, mes appareils, mes Managers, les Personnes que je gère, notifications, déconnexion |
| Administration | Personnes, Groupes |

Les deux vues d'une Liste se distinguent au premier regard : la vue d'un autre porte un bandeau « Léa ne voit pas ces informations ». La vue du Destinataire ne porte **aucun** bandeau équivalent : elle ne dit pas que quelque chose est caché.

## États d'un Souhait, pour les autres
| État | Affichage |
|---|---|
| Libre | Aucun badge, bouton « Je l'offre » |
| Réservé | « Réservé par Papy » |
| Acheté | « Acheté par Papy » |
| Pris par moi | « Tu l'offres » et l'état, avec l'action suivante |
| Reçu | « Reçu » |

Un Souhait pris reste à sa place dans la Liste, atténué mais lisible.

## Actions
- Une seule action principale par écran. Les autres sont dans `⋯`.
- Une action qui retire quelque chose demande une confirmation, qui nomme ce qui est retiré. Son texte ne dépend jamais d'un secret. Quand plusieurs lignes portent la même action (« Retirer », « Renoncer »), le libellé accessible du bouton nomme la Personne ou l'appareil.
- Après une action, une notification brève dit ce qui a été fait. Sur une Liste et un Souhait, elle flotte en bas de la fenêtre, au-dessus de la navigation et de la barre d'action. Le bouton d'une action directe affiche « Un instant… » jusqu'à la page à jour. Ni la notification, ni la barre d'action, ni la navigation ne couvrent l'élément qui a le focus au clavier.
- Formulaire court dans un panneau qui monte du bas sur téléphone, dans une fenêtre sur ordinateur. Une saisie n'est pas perdue en cas d'erreur réseau ou de validation. Le focus va alors au champ refusé, sinon au message d'erreur, qui est visible et annoncé. Dans un panneau plus haut que l'écran, l'élément qui reçoit le focus au clavier est amené à la vue.
- Ajouter des gens ou des Groupes se fait par cases à cocher, plusieurs à la fois.
- Une page sans contenu dit quoi faire ensuite.
- Pour agir au nom de quelqu'un, le nom est écrit dans l'action elle-même : « Papy l'offre », pas un mode global facile à oublier.

Les menus présentent leurs actions en gras et séparent l’action destructive des autres par un trait.

## Composants
shadcn-vue d'abord (`Button`, `Dialog`, `DropdownMenu`, `Field`, `Checkbox`, `RadioGroup`, `Empty`, `Sonner`…), ajoutés avec `pnpm shadcn-vue add` dans `inertia/components/ui/`, puis habillés avec les couleurs et les tailles de la maquette. Un composant écrit à la main doit avoir une raison. Les pages n'écrivent pas leurs propres styles de bouton, de champ, de panneau ou de ligne.

- **CSP** : en production, les styles ne viennent que de fichiers de l'application. Un composant qui injecte une balise `<style>` est réglé pour charger sa feuille, ou remplacé. Aucun attribut `style` dans le HTML rendu par le serveur, qui serait refusé lui aussi : les couleurs et les formes des avatars sont des classes. La CSP n'est pas assouplie.
- **Panneau** : un seul composant, `Dialog`, placé en bas par le CSS sur téléphone. Pas de second paquet pour le tiroir.
- **Régions d'annonce** : présentes avant l'action et conservées après, hors des éléments qu'une action peut retirer. La confirmation d’annulation apparaît dans la section Accès de la fiche et disparaît après cinq secondes.
- **Fiche d’un Groupe** : la section Personnes conserve la région d’annonce après un retrait ou l’ajout du dernier candidat.
- **Réponse tardive** : elle laisse intact le panneau ouvert ensuite, mais actualise la page et annonce le résultat.

## Écrans livrés
- **Connexion, Invitation, récupération** : pendant la confirmation par l'appareil, le bouton indique l'attente. En cas d'échec, le message reçoit le focus et est annoncé. La consigne disparaît quand l'écran propose de copier l'adresse.
- **Navigation livrée** : Accueil, Mes listes, Mes cadeaux et Moi en bas sur téléphone. Aucun nombre n'accompagne Mes cadeaux. Sur ordinateur, les Admins trouvent aussi Personnes et Groupes dans la barre latérale. Sur téléphone, le lien Administration dans Moi ouvre les onglets Personnes et Groupes.
- **Accueil** : les Personnes par Groupe, leurs Listes sous leur nom. Sur téléphone, le nom de l'application reste au-dessus du titre. Sans Groupe, ou seul dans un Groupe, une phrase le dit. La déconnexion est dans Moi.
- **Mes listes** : les miennes, puis celles de chaque Personne gérée, puis « Archivées ». Chaque bouton « Créer » donne accès aux seuls Groupes de la Personne concernée.
- **Page d'une Liste** : le partage et le menu `⋯` n'apparaissent que pour le Destinataire et ses Managers. « Changer l'ordre » y apparaît à partir de deux Souhaits. Une Liste archivée n'y garde que « Reprendre des souhaits », « Rouvrir » et « Supprimer la liste ». Archiver et rouvrir demandent une confirmation qui en dit l'effet. Sans Souhait, une phrase le dit et invite ceux qui peuvent en ajouter.
- **Remplir depuis le lien** : le bouton n'apparaît sous le champ Lien d'un Souhait, d'une Variante ou d'une Surprise que quand ce champ est rempli. Il annonce la lecture, puis ce qu'il a fait. Le message d'échec reste sous le bouton, et rien d'autre du formulaire n'attend.
- **Rappel** : le lendemain de l'occasion, un encart discret au-dessus des Souhaits, avec un bouton pour l'écarter. Le focus va ensuite au contenu.
- **Souhait reçu** : « Reçu » remplace l'état de la Réservation et l'action principale, sur la carte comme sur sa page, pour tout lecteur. « Noter comme reçu » et son contraire sont dans le menu du Souhait.
- **Reprendre dans une autre liste** : une page, avec les Souhaits à cocher puis la Liste d'arrivée. La maquette montre les mêmes champs dans un panneau.
- **Lien de partage, panneau** : « Lien de partage » dans le menu `⋯` d'une Liste ouvre un panneau pour créer le lien, le copier ou le désactiver sans le fermer. Il s'ouvre sur son titre, qui prend le focus. « Désactiver » demande d'abord une confirmation. Le résultat d'une action s'affiche au-dessus des boutons, pour rester visible avec un grand texte ; le focus reste sur l'action principale.
- **Lien de partage, page** : la question, puis après « Non » le texte d'aide et « Cacher les réservations », sont dans la même carte, au-dessus des Souhaits. Une croix ferme la question sans répondre. Après une réponse, le focus va au bouton qui la remplace. Un Souhait s'ouvre dans un panneau et rend le focus à sa carte en se fermant. « Reçu » y remplace « Déjà réservé ».
- **Surprises** : une section après les Souhaits, avec « Proposer une surprise », pour tout lecteur sauf le Destinataire. Elle disparaît en Vue neutre et sur une Liste archivée sans Surprise ; archivée avec des Surprises, elle ne fait que les montrer. Après l'ajout, le focus va à la nouvelle carte.
- **Page d'une Surprise** : celle d'un Souhait, sans Variante ni coup de cœur, avec « Proposée par ». Elle n'a pas de version neutre.
- **Mes cadeaux** : les Personnes qui offrent (seulement si l'on en gère), puis « À offrir » et « Passés », puis une section par Destinataire avec son total. Dans « Passés », « Je l'ai acheté » n'est proposé que pour une Liste archivée dont le Souhait n'est pas reçu. Un cadeau qui a changé montre l'avant et l'après dans sa carte. « J'ai vu » et les autres réponses sont dans la même carte ; après l'une d'elles, le focus va au titre du cadeau, ou au contenu s'il a disparu.
- **Un cadeau** : la même carte seule sur sa page, avec la description gardée. En Vue neutre, les deux adresses mènent à un seul écran, sans cadeau ni nombre, qui propose « Quitter la vue neutre ».
- **Moi, appareils** : une carte regroupe les appareils et la fermeture des autres sessions. Après le retrait, le focus va au titre « Mes appareils » si le bouton a disparu. Le QR code et la saisie du code sont deux chemins pour ouvrir un lien d'appareil. Fermer le panneau efface le lien et l'erreur.
- **Aide à l'installation** : une carte numérotée, absente des maquettes, après « Mes appareils » dans Moi et une seule fois en tête de l'accueil. Elle n'est jamais affichée dans l'application installée.
- **Sans réseau** : un lien qui échoue laisse la page en place et l'annonce en bas de l'écran. Recharger mène à la page hors ligne, réduite à son titre et à « Réessayer ».
- **Moi, Managers** : le panneau d'ajout explique les droits donnés avant la validation.
- **Personnes** : les Groupes sont sous le nom. Les badges d’accès sont à droite sur ordinateur, sous le nom sur téléphone et dans le bandeau de la fiche.
- **Fiche d'une Personne** : après l'émission d'un lien, la fiche affiche son échéance et le panneau propose de le copier ou de le partager. Fermer le panneau efface l'adresse affichée.
- **Création d'une Personne** : la région d'annonce des noms proches est présente avant l'affichage des correspondances.

- **Avatars** : le panneau de modification affiche un aperçu et deux séries de choix, pour la couleur et pour la forme. Les noms des options sont accessibles au clavier et aux lecteurs d’écran.
- **Ajouts multiples** : les panneaux des Managers et des Groupes affichent les choix avec des cases à cocher. Le bouton indique le nombre sélectionné. La liste des Groupes affiche ses membres sous chaque nom de Groupe.
