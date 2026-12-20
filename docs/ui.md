# Interface

Les maquettes validées sont dans `docs/mockups/`. Elles font foi pour l'apparence, ce document pour les règles. Tant qu'elles ne sont pas validées, aucun lot d'interface ne commence.

## Ton
Chaleureux et sobre : fond clair et doux, coins arrondis, une couleur pastel et une forme d'avatar par Personne, et un seul accent cobalt pour les actions. La couleur d'une Personne ne signale jamais un état. Quand une Liste a une date, elle est suivie de « dans N jours ». Les cadeaux servent toute l'année, donc ni sapin ni neige. Pas de thème sombre en v1.

L'application **tutoie**, avec des phrases courtes et des mots courants. On n'écrit jamais « passkey » sans l'expliquer : « Tu te connectes avec ton visage, ton empreinte ou le code de ton téléphone ».

## Lisible par tous
- Texte courant de 18 px, jamais moins de 15 px. La page reste utilisable avec le texte agrandi à 200 %.
- Zones tactiles d'au moins 48 × 48 px.
- Contraste AA (WCAG 2.2). Une information n'est jamais donnée par la couleur seule.
- Un bouton porte un texte. Une icône seule est réservée à `⋯`, à la cloche, au retour et à la fermeture, avec un libellé pour les lecteurs d'écran.
- Tout ce qui se fait en glissant se fait aussi avec des boutons.
- `prefers-reduced-motion` est respecté.

## Ossature
Conçue pour le téléphone d'abord.

- **Barre du bas** sur téléphone, barre latérale sur ordinateur : **Accueil**, **Mes listes**, **Mes cadeaux**, **Moi**. Les quatre onglets tiennent sur une ligne à 360 px. Avec un texte agrandi à 200 % sur téléphone, elle passe sur deux lignes et ne reste plus collée en bas de l'écran.
- **En-tête** : titre, retour si nécessaire, cloche des notifications, et `⋯` pour les actions secondaires. L’en-tête et le contenu ont les mêmes marges horizontales et partagent une colonne centrée de 42 rem maximum. Les titres utilisent 1,875 rem, un interlignage de 1,15 et un espacement de −0,02 em.
- « Administration » se trouve dans **Moi**, pour les Admins seulement.
- Pages sans session (connexion, invitation, récupération, lien d'appareil) : une colonne étroite, centrée, sans navigation.
- Lien de partage : la Liste sans navigation, avec le nom de l'application en petit.

La connexion et l’Invitation reprennent la colonne étroite de la maquette. L’accueil connecté de L03 salue la Personne et donne accès à la déconnexion. Les onglets s’ajoutent quand leurs pages deviennent disponibles. Les pages d’erreur reprennent la colonne de l’Invitation. Les pages de connexion, d’Invitation et d’accueil ont chacune un titre de navigateur. Pendant une confirmation, le bouton indique l’attente. En cas d’échec, le message reçoit le focus et est annoncé. La consigne de confirmation disparaît quand l’écran propose de copier l’adresse.

L’onglet Moi présente le nom de la Personne et ses appareils. Le QR code et la saisie manuelle donnent deux chemins pour ouvrir un lien d’appareil. Les confirmations de retrait et de déconnexion sont dans un panneau en bas sur téléphone et une fenêtre centrée sur ordinateur. Au clavier, le renommage place le focus dans le champ et les confirmations sur « Annuler ». À la fermeture du panneau et après le retrait d’un appareil, si le focus est perdu, il revient au bouton d’ouverture ou à « Ajouter un appareil » si ce bouton a disparu. La fermeture efface le lien d’appareil et l’erreur. Une réponse tardive laisse intact le panneau ouvert ensuite. Une modification réussie actualise tout de même la liste et annonce le résultat. La confirmation de retrait nomme l’appareil sélectionné. Les régions d’annonce restent montées entre les mises à jour des messages.

## Pages
| Page | Contenu |
|---|---|
| Accueil | Les gens de mes Groupes et leurs Listes, par Groupe ([05](features/05-lists.md#accueil)) |
| Liste, vue d'un autre | Les Souhaits et leur état, puis les Surprises. Action principale d'un Souhait : « Je l'offre » |
| Liste, vue du Destinataire | Les Souhaits sans aucun état. Action principale : « Ajouter un souhait » |
| Souhait | Grande image, prix, lien, note, Variantes, action principale |
| Mes listes | Mes Listes, puis celles des Personnes que je gère, puis les archivées |
| Mes cadeaux | Ce que j'offre, par Destinataire ; un onglet par Personne gérée |
| Moi | Mon nom, mes appareils, mes Managers, notifications, déconnexion |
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
- Une action qui retire quelque chose demande une confirmation. Son texte ne dépend jamais d'un secret.
- Après une action, une notification brève dit ce qui a été fait.
- Formulaire court dans un panneau qui monte du bas sur téléphone, dans une fenêtre sur ordinateur. Une saisie n'est pas perdue en cas d'erreur réseau ou de validation.
- Une page sans contenu dit quoi faire ensuite.
- Pour agir au nom de quelqu'un, le nom est écrit dans l'action elle-même : « Papy l'offre », pas un mode global facile à oublier.

## Composants
shadcn-vue d'abord (`Button`, `Dialog`, `Drawer`, `DropdownMenu`, `AlertDialog`, `Field`, `Empty`, `Sonner`…), ajoutés avec `pnpm shadcn-vue add`. Un composant écrit à la main doit avoir une raison.

Les Admins accèdent à Personnes et Groupes depuis Moi. Les liens d’administration sont soulignés. Sur la page Personnes ou Groupes, le lien courant est signalé visuellement et annoncé comme page active. Chaque fiche permet de revenir à ces deux pages. Les formulaires et confirmations utilisent les panneaux de Moi. Après l’émission d’un lien, la fiche affiche son échéance et le panneau propose de le copier ou de le partager. Fermer le panneau efface l’adresse affichée.

Dans une fiche Groupe, le bouton et la confirmation de retrait nomment la Personne sélectionnée. Le sélecteur d’ajout tient dans le panneau à 360 px, même avec un nom long sans espace et le texte agrandi à 200 %. La région d’annonce des noms proches est présente avant l’affichage des correspondances.

Dans Moi et sur une fiche Personne, un espace sépare le nom du bouton d’action dans les listes de Managers et de Personnes gérées, même quand le bouton passe à la ligne. Les sections annoncent les ajouts, les retraits et les renoncements dans une région présente avant l’action et conservée après la mise à jour de la liste.

Moi présente « Mes Managers » et « Les Personnes que je gère ». Le panneau d’ajout de Moi explique les droits de la Personne sélectionnée avant validation. Les boutons de retrait et de renoncement nomment la Personne. Si le bouton disparaît après l’action, le focus revient au titre de sa section.
