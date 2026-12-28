# 10 — Liens de partage

## Objectif
Montrer une Liste à quelqu'un sans Compte, sans que le Destinataire se gâche la surprise s'il ouvre le lien.

**Lire [secrecy.md](../secrecy.md) avant cette spec.**

## User stories
- J'envoie la liste de Léo à une amie qui n'a pas l'application.
- Léa clique sur le lien de sa propre liste dans le groupe WhatsApp : elle ne voit rien de gênant.

## Règles métier
### Créer et révoquer
- Seuls le Destinataire et ses Managers créent le lien, un par Liste. Il reste valable jusqu'à sa révocation ; on peut le recopier à tout moment. En créer un nouveau après révocation donne une autre adresse.
- Un Brouillon peut avoir un lien. Une Liste archivée ou supprimée répond comme un lien révoqué.
- Créer un lien qui existe déjà rend le même. Reprendre des Souhaits dans une autre Liste n'y copie pas le lien. Une page déjà affichée quand le lien est révoqué reste à l'écran jusqu'à la prochaine action ou au prochain chargement.
- Désactiver le lien demande une confirmation, qui nomme la Liste et dit que l'adresse ne marchera plus. Son texte ne dépend de rien d'autre.
- Le Destinataire et ses Managers voient que le lien existe, sauf en Vue neutre. Un Manager en Vue neutre ne peut ni le créer ni le révoquer, même depuis un panneau déjà ouvert : il reçoit le refus 409 des [Réservations](07-reservations.md), après le contrôle d'accès. Le Destinataire n'est jamais refusé. Aucune statistique de visite.

### Ce que voit un Invité
- D'abord la **Vue neutre**, avec la question, toujours posée : « Cette liste est pour Léa. C'est toi ? »
  - **« Oui, c'est moi »** : la Vue neutre reste, et la question disparaît.
  - **« Non »** : les Souhaits pris portent « Déjà réservé ». Pas de nom, pas de différence entre réservé et acheté.
- Les réponses ont le même poids à l'écran. Fermer la question équivaut à ne pas répondre : rien n'est envoyé, et elle revient au chargement suivant.
- La réponse est donnée au serveur, gardée dans la session de l'Invité **pour ce lien seulement**, et oubliée après **une heure** : la tablette familiale peut changer de mains. « Cacher les réservations » ramène tout de suite à la Vue neutre et vide l'historique de navigation.
- L'heure part de la réponse ; les visites ne la prolongent pas. Une page révélée porte l'échéance fixée par le serveur : livrée en retard ou restée ouverte, elle est masquée dès qu'elle est passée, même si l'horloge de l'appareil recule, et la question revient. « Cacher les réservations » agit de même dans les autres onglets du lien.
- La réponse la plus prudente l'emporte. Pendant l'heure qui suit un « Oui », un « Non » envoyé d'un ancien onglet ne change rien. Un second « Non » ne prolonge pas le premier, un second « Oui » non plus. Deux premières visites simultanées comptent pour un seul navigateur : la réponse donnée dans l'une vaut pour l'autre.
- « Cacher les réservations » masque l'écran avant la réponse du serveur, et le laisse masqué en cas d'échec. Même sans réseau, ce « Non » n'ouvre plus rien dans ce navigateur, ni par « Précédent », ni à la visite suivante. Un « Oui » reste : il cache déjà.
- Un Souhait [reçu](14-after-occasion.md#reçu) porte « Reçu », avant comme après la réponse, à la place de « Déjà réservé » : c'est une information publique, la même qu'il ait été réservé ou non. La réponse du serveur ne les distingue pas non plus.
- Sans réseau, une réponse affiche le message des [actions qui échouent faute de réseau](12-pwa.md#règles-métier). La question reste posée et rien n'est révélé. Il en va de même, avec « L'action a échoué », si le serveur enregistre la réponse mais n'arrive pas à relire la page.
- L'Invité ne voit jamais : les Surprises, le nom de qui que ce soit d'autre que le Destinataire, les Groupes, ni qu'il existe d'autres Listes.
- Il ne peut rien faire d'autre que lire. Le texte l'invite à prévenir la personne qui lui a envoyé le lien s'il veut offrir quelque chose.

### Membre connecté
Son identité est connue, on ne lui pose pas la question :
- Destinataire, ou Compte qui voit déjà la Liste : envoyé vers la page normale de la Liste. Le Destinataire y trouve donc toujours sa propre vue ;
- autre Compte : vue d'un Invité qui a répondu « Non », sans « Cacher les réservations », puisqu'il n'a pas donné de réponse.

La même règle vaut pour les images. Si la Vue neutre est active dans ce navigateur, l'autre Compte lit la page neutre, sans question. Une réponse envoyée par un Compte n'est pas gardée. Quand un Compte ouvre un lien, le « Non » que ce navigateur gardait pour ce lien est oublié : la question revient après la déconnexion. Un « Oui » reste. Se connecter dans un autre onglet retire la page révélée à un Invité.

L'envoi vers la page normale garde la [demande de Vue neutre](05-lists.md#vue-neutre) : si l'adresse contient `view`, quelle que soit sa valeur, celle de la Liste aussi. L'autre Compte lit alors la page neutre.

### Lien mort
Un lien révoqué, inconnu, mal formé, ou d'une Liste archivée ou supprimée donne la même réponse 404 sur les trois routes, en-têtes et cookies compris, pour un même navigateur.

### Aperçus et recherche
L'aperçu dans une messagerie contient le nom de la Liste et celui du Destinataire, sans image ni nombre. La page n'est jamais indexée. `Referrer-Policy: no-referrer` : l'adresse du lien n'est pas transmise aux sites marchands.

## Données
`share_links`. La réponse de l'Invité n'est pas en base, hors de sa session.

Cette session est une ligne de `sessions` propre au lien et au navigateur, qui disparaît avec le lien. Elle est séparée de la session ordinaire de l'Invité, gardée dans un cookie : une demande lente réécrirait ce cookie après « Cacher les réservations ».

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| POST | `/lists/:id/share-link` | `share_links.store` | — |
| DELETE | `/lists/:id/share-link` | `share_links.destroy` | — |
| GET | `/p/:token` | `shared_lists.show` | `shared/show` |
| POST | `/p/:token/answer` | `shared_lists.answer` | — |
| GET | `/p/:token/images/:id/:size` | `shared_images.show` | — |

Les Souhaits s'ouvrent dans la page elle-même, sans autre route.

## Critères d'acceptation
- **SHR-1** Seuls le Destinataire et ses Managers créent, voient et révoquent le lien ; un autre membre reçoit 403.
- **SHR-2** Avant la réponse, la page ne contient aucun secret, ni dans le HTML ni dans les props.
- **SHR-3** Après « Non », un Souhait réservé et un Souhait acheté portent tous deux « Déjà réservé », sans aucun nom dans la réponse.
- **SHR-4** Après « Oui », la page reste identique à la Vue neutre.
- **SHR-5** La réponse expire après une heure et ne vaut pas pour un autre lien.
- **SHR-6** Le Destinataire connecté est envoyé vers sa propre vue ; un membre qui voit la Liste, vers la page normale ; un autre Compte voit « Déjà réservé » sans question.
- **SHR-7** Un lien révoqué, inconnu, ou d'une Liste archivée donne la même page 404.
- **SHR-8** Aucune route d'écriture n'est accessible à un Invité, hors la réponse à la question.
- **SHR-9** Les images passent par le lien : seules celles des Souhaits de cette Liste répondent, et plus aucune après révocation.
- **SHR-10** L'aperçu pour messagerie ne contient que les deux noms, et la page porte `no-referrer` et `noindex`.
- **SHR-11** (e2e) Un Invité ouvre le lien, répond « Non », voit « Déjà réservé », choisit « Cacher les réservations », puis revient en arrière : rien n'est révélé.
