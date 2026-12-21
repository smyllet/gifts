# 04 — Managers

## Objectif
Permettre à quelqu'un d'agir pour une Personne qui n'utilise pas l'application, ou qui a besoin d'aide.

## User stories
- Je gère les listes de Léo, 4 ans.
- Papy me dit qu'il offrira l'écharpe à Mamie : je l'enregistre pour lui.
- Papy a maintenant son Compte : il voit qui l'aide, peut ajouter sa fille et retirer quelqu'un.

## Règles métier
- **Qui nomme** : un Admin, pour n'importe quelle Personne ; et toute Personne qui a un Compte, **pour elle-même seulement**. Un Manager n'en nomme pas pour la Personne qu'il gère.
- Un Manager doit avoir un Compte. Une Personne peut en avoir plusieurs et en gérer plusieurs. Personne n'est son propre Manager.
- On peut en nommer plusieurs à la fois. C'est [tout ou rien](15-interface.md#choix-multiple) : si une seule personne choisie est refusée, aucune n'est nommée.
- Un seul rôle. Un Manager peut, pour la Personne gérée :
  - créer et modifier ses Listes et ses Souhaits, les partager avec **ses** Groupes à elle, créer un lien de partage ;
  - réserver et proposer des Surprises en son nom ;
  - voir « Mes cadeaux » de cette Personne, et recevoir ses notifications si elle n'a pas de Compte.
- Il voit les Listes visibles par la Personne gérée, en plus des siennes.
- Il voit les Réservations et les Surprises sur les Listes de la Personne gérée. **Jamais celles qui le concernent lui-même** ([secrecy.md](../secrecy.md)).
- **Pas de transitivité** : gérer Papy, qui gère Mamie, ne donne aucun droit sur Mamie.
- Le Manager reste quand la Personne obtient un Compte. Celle-ci voit ses Managers dans Moi, avec ce qu'ils peuvent faire, et peut en ajouter et les retirer.
- **Choisir soi-même son Manager** : Moi propose les Personnes qui ont un Compte et partagent au moins un Groupe avec moi, sauf celles qui le sont déjà. Le rôle prend effet tout de suite, et la personne choisie est prévenue ([13](13-notifications.md#types)) ; elle peut y renoncer. Avant de valider, l'écran dit ce que cela permet : « Un Manager peut modifier tes listes, voir les listes que tu vois et ce que tu offres, et réserver en ton nom. » Le texte est affiché dès l'ouverture et ne dépend pas des personnes cochées : il ne dit pas que les cadeaux destinés à un Manager lui restent cachés, ni s'il y en a.
- Un Manager peut renoncer à son rôle depuis Moi.
- Retirer un Manager ne change rien aux Réservations ni aux Surprises faites au nom de la Personne.

### Un seul Manager
Une Personne **sans Compte** qui n'a qu'un Manager affiche un avertissement, sur sa fiche d'administration et dans « Mes listes » de ce Manager : « Tu gères Papy sans personne d'autre. Si Papy veut t'offrir quelque chose, personne ne pourra l'enregistrer. Demande à un admin d'ajouter quelqu'un. » Il ne dépend que du nombre de Managers et s'affiche toujours dans ce cas.

### Interface
Pas de mode « agir en tant que ». Les Listes de Papy sont dans « Mes listes », sous son nom ; ses cadeaux dans un onglet de « Mes cadeaux » ; et au moment de réserver, on choisit « Moi » ou « Papy » ([07](07-reservations.md#réserver)).

## Données
`managers`.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| POST | `/admin/people/:id/managers` | `admin/managers.store` | — |
| DELETE | `/admin/people/:id/managers/:managerId` | `admin/managers.destroy` | — |
| POST | `/me/managers` | `me/managers.store` | — |
| DELETE | `/me/managers/:managerId` | `me/managers.destroy` | — |
| DELETE | `/me/managed/:personId` | `me/managed.destroy` | — |

Les deux routes d'ajout reçoivent `personIds`, de 1 à 100 identifiants distincts. Un refus annule toute la transaction. Si la sélection cumule plusieurs refus, la réponse 404 l'emporte sur les autres.

## Critères d'acceptation
- **MGR-1** Un Admin nomme un Manager pour n'importe quelle Personne ; un Compte non Admin, seulement pour lui-même. Un Manager ne peut pas en nommer pour la Personne qu'il gère. Nommer une Personne sans Compte, soi-même pour soi-même, ou deux fois la même est refusé.
- **MGR-2** Les droits d'un Manager cessent à la requête suivante après son retrait.
- **MGR-3** Gérer Papy, qui gère Mamie, ne donne accès ni aux Brouillons de Mamie ni à ses cadeaux.
- **MGR-4** Une Personne avec Compte voit ses Managers dans Moi et peut en ajouter et les retirer.
- **MGR-5** L'avertissement apparaît avec exactement un Manager et sans Compte, et disparaît avec un second Manager ou un Compte.
- **MGR-6** Quand la Personne gérée obtient un Compte, ses Managers restent.
- **MGR-7** Un Manager peut renoncer à son rôle ; il ne peut pas retirer les autres Managers.
- **MGR-8** Supprimer la Personne d'un Manager retire son rôle et laisse la Personne gérée intacte.
- **MGR-9** En choisissant soi-même, seules les Personnes d'un Groupe commun ayant un Compte sont proposées. Envoyer l'identifiant d'une autre Personne répond 404, et celui d'une Personne sans Compte est refusé.
- **MGR-10** La liste des Personnes proposées et le texte de confirmation sont identiques, qu'elles aient ou non réservé pour moi, et que j'aie ou non réservé pour elles.
- **MGR-11** Nommer plusieurs Managers les ajoute tous, par un Admin comme dans Moi. Si l'un d'eux est refusé pour une raison de MGR-1 ou de MGR-9, la réponse est celle de ce refus et aucun n'est ajouté, même si un choix valide le précède dans l'envoi. Une sélection vide est refusée.
- **MGR-12** (e2e) Dans Moi, une Personne coche deux Managers parmi ceux proposés, lit ce que cela leur permet, valide, et les deux apparaissent avec leur avatar.

## Disponibilité

L06b permet d’en nommer plusieurs à la fois. L06 gère les nominations, le retrait et le renoncement dans Moi et sur la fiche d’administration. L07 ajoute les Listes des Personnes gérées. Les effets sur les cadeaux et les notifications arrivent avec leurs lots. L’avertissement « un seul Manager » est déjà visible sur la fiche d’administration.
