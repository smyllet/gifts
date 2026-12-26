# 03 — Administration

## Objectif
Faire entrer les gens et les ranger dans des Groupes. Un Admin gère les personnes, pas les cadeaux.

## User stories
- Je crée Papy et Léo, qui n'utiliseront pas l'application.
- J'invite Léa et lui envoie son lien sur WhatsApp.
- Je rends son accès à quelqu'un qui a perdu son téléphone.

## Règles métier
### Accès
- Pages réservées aux Admins (403 sinon). Un Admin voit toutes les Personnes et tous les Groupes.
- Il n'y voit **aucune** Liste, ni nombre de Listes, de Souhaits ou de Réservations. Pour voir une Liste, il suit les mêmes règles que tous ([05](05-lists.md#visibilité)).
- Le secret s'applique à lui comme aux autres.

### Personnes
- Créer : un nom, et les Groupes où l'ajouter. Si une Personne porte un nom proche (sans tenir compte de la casse, des accents et des espaces), l'application avertit : « Une Léa existe déjà, dans Famille », avec un lien vers elle. On peut créer quand même.
- Modifier : nom, couleur et forme d'avatar. Une Personne modifie aussi les siens depuis Moi.
- Une Personne sans Compte et sans Manager est signalée : personne ne peut gérer ses Listes.
- **Supprimer** : le nom doit être saisi. Le texte est toujours le même : « Ses listes, son accès et ce que cette personne s'était engagée à offrir seront supprimés ». Un Admin ne peut pas se supprimer lui-même.
  - Ses Réservations disparaissent : les Souhaits redeviennent libres.
  - Ceux qui avaient réservé sur ses Listes sont prévenus du retrait et gardent leur trace ([09](09-my-gifts.md)).
  - Les Surprises qu'elle avait proposées restent, sans auteur (« proposée par quelqu'un »).

### Couleur et forme
- Une couleur parmi douze et une forme parmi douze, choisies séparément ([palette](../mockups/README.md#couleurs)).
- À la création, l'application tire au hasard une couleur que personne ne porte dans les Groupes de la Personne, et une forme de même. Quand toutes sont prises, elle choisit parmi les moins portées, en évitant une combinaison déjà prise tant qu'il en reste une. Sans Groupe, elle compare à toute l'instance.
- Ajouter une Personne à un Groupe ne change pas son avatar.
- Deux Personnes peuvent choisir la même combinaison. L'application ne le signale pas : elle dirait à l'une qu'une Personne d'un autre Groupe existe.

### Invitations et récupération
- « Inviter » : Personne **sans** Compte. « Redonner l'accès » : Personne **avec** Compte, après une confirmation qui précise que ses appareils actuels seront déconnectés quand elle utilisera le lien.
- Le lien est affiché une seule fois, avec « Copier » et « Partager » (partage du téléphone, si disponible). On peut en créer un nouveau, qui remplace le précédent, ou l'annuler.
- La fiche indique si un lien est en attente et jusqu'à quand.

### Admins
- Un Admin peut donner ou retirer les droits d'un Compte, jamais les siens. Il reste donc toujours un Admin. Les droits de l'Acteur sont vérifiés à nouveau dans la transaction.

### Groupes
- Créer, renommer, ajouter et retirer des Personnes.
- **Ajouter** : plusieurs Personnes à un Groupe, ou une Personne à plusieurs Groupes depuis sa fiche. C'est [tout ou rien](15-interface.md#choix-multiple). Une Personne déjà dans le Groupe y reste, sans erreur.
- **Retirer** une Personne : ses Listes ne sont plus partagées avec ce Groupe. Ce qu'elle avait réservé reste réservé, pour éviter un doublon ([07](07-reservations.md#perte-daccès)).
- **Supprimer** un Groupe : après confirmation. Les Personnes et les Listes restent ; une Liste qui n'a plus aucun Groupe devient un Brouillon.

## Données
`people`, `accounts`, `groups`, `group_people`, `list_groups`, `one_time_links`.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| GET | `/admin/people` | `admin/people.index` | `admin/people/index` |
| POST | `/admin/people` | `admin/people.store` | — |
| GET | `/admin/people/:id` | `admin/people.show` | `admin/people/show` |
| PUT | `/admin/people/:id` | `admin/people.update` | — |
| DELETE | `/admin/people/:id` | `admin/people.destroy` | — |
| POST | `/admin/people/:id/groups` | `admin/person_groups.store` | — |
| POST | `/admin/people/:id/link` | `admin/links.store` | — |
| DELETE | `/admin/people/:id/link` | `admin/links.destroy` | — |
| PUT | `/admin/people/:id/admin` | `admin/admins.update` | — |
| GET | `/admin/groups` | `admin/groups.index` | `admin/groups/index` |
| POST | `/admin/groups` | `admin/groups.store` | — |
| GET | `/admin/groups/:id` | `admin/groups.show` | `admin/groups/show` |
| PUT | `/admin/groups/:id` | `admin/groups.update` | — |
| DELETE | `/admin/groups/:id` | `admin/groups.destroy` | — |
| POST | `/admin/groups/:id/people` | `admin/group_people.store` | — |
| DELETE | `/admin/groups/:id/people/:personId` | `admin/group_people.destroy` | — |
| PUT | `/me` | `me.update` | — |

`admin/people.update` et `me.update` enregistrent ensemble `name`, `color` et `shape`. `admin/group_people.store` reçoit `personIds`, et `admin/person_groups.store` reçoit `groupIds` : de 1 à 100 identifiants distincts.

La recherche de noms proches se fait à l'envoi : le formulaire revient avec l'avertissement et un bouton « Créer quand même ».

## Critères d'acceptation
- **ADM-1** Un Compte non Admin reçoit 403 sur chaque route `/admin/*`, en lecture comme en écriture.
- **ADM-2** Créer une Personne avec un nom proche d'une autre (« lea » / « Léa ») avertit sans créer ; confirmer la crée.
- **ADM-3** Les pages d'administration ne contiennent ni nom ni nombre de Listes, de Souhaits, de Réservations ou de Surprises.
- **ADM-4** Inviter une Personne sans Compte affiche un lien utilisable ; un second lien invalide le premier ; l'annuler l'invalide.
- **ADM-5** Inviter une Personne qui a un Compte, ou redonner l'accès à une Personne qui n'en a pas, est refusé.
- **ADM-6** Créer un lien de récupération ne déconnecte personne tant qu'il n'est pas utilisé.
- **ADM-7** Un Admin ne peut ni se retirer ses droits, ni se supprimer. Deux Admins qui se retirent leurs droits en même temps laissent un Admin.
- **ADM-8** Supprimer une Personne demande son nom exact, supprime son Compte, ses Listes et ses Réservations, et ferme ses sessions.
- **ADM-9** Après la suppression d'une Personne qui avait réservé un Souhait, ce Souhait est libre pour les autres. Le texte de confirmation est identique qu'elle ait réservé ou non.
- **ADM-10** Retirer une Personne d'un Groupe retire ses Listes de ce Groupe, pas des autres, et garde ses Réservations.
- **ADM-11** Supprimer un Groupe garde Personnes et Listes ; une Liste sans autre Groupe devient un Brouillon.
- **ADM-12** Une Personne dans deux Groupes est une seule Personne, avec les mêmes Listes ; l'ajouter à un Groupe n'y partage aucune Liste.
- **ADM-13** Deux Groupes ne peuvent pas porter le même nom, sans tenir compte de la casse.
- **ADM-14** (e2e) Un Admin crée un Groupe et une Personne, l'invite, et cette Personne entre avec le lien affiché.
- **ADM-15** Une Personne créée dans un Groupe reçoit une couleur et une forme que personne n'y porte, tant qu'il en reste. Quand les douze couleurs et les douze formes sont prises, sa combinaison est encore différente de celles du Groupe. `admin:invite` attribue aussi une couleur et une forme de la palette.
- **ADM-16** Une Personne change son nom, sa couleur et sa forme depuis Moi ; un Admin, ceux de n'importe qui. Une valeur hors de la palette est refusée et ne change rien. Reprendre la combinaison d'un autre est accepté, avec la même réponse qu'une combinaison libre.
- **ADM-17** Ajouter plusieurs Personnes à un Groupe, ou une Personne à plusieurs Groupes, les ajoute toutes. Avec un seul identifiant inconnu, la réponse est 404 et rien n'est ajouté. Une sélection vide est refusée.
- **ADM-18** La mise à jour d'une instance existante donne à chaque Personne une couleur et une forme de la palette, en combinaisons distinctes jusqu'à 144 Personnes, et conserve les Comptes, les Groupes et les Managers.
- **ADM-19** (e2e) Un Admin coche deux Personnes, voit « Ajouter (2) », valide, et les deux apparaissent dans le Groupe avec leur avatar. Sans case cochée, le bouton est désactivé. Une Personne change sa couleur et sa forme dans Moi, et son nouvel avatar s'affiche sans recharger la page.

## Disponibilité

L05 fournit les Personnes, les Groupes, les Comptes et leurs liens. L06 ajoute les Managers. L06b ajoute la couleur, la forme et les ajouts multiples. L07 ajoute les effets sur les Listes et leur partage. L09 et L10 ajoutent les effets sur les Réservations, L11 ceux sur les Surprises. Les notifications arrivent avec leur lot.
