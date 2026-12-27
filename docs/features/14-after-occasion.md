# 14 — Après l'occasion

## Objectif
Ranger une Liste après la fête et réutiliser ce qui n'a pas été offert, sans jamais révéler qui avait prévu quoi.

## Règles métier
### Reçu
- Le Destinataire et ses Managers marquent un Souhait « Reçu », et peuvent revenir en arrière. C'est une information publique pour ceux qui voient la Liste.
- L'action est la même que le Souhait soit réservé ou non. Celui qui l'offrait est prévenu ([13](13-notifications.md)).
- Un Souhait reçu ne peut plus être réservé. Une Réservation en cours reste, et passe dans « Passés ».
- Annuler « Reçu » rend le Souhait disponible, ou de nouveau pris si une Réservation existait. Rien ne l'indique au Destinataire : le message est le même et ne parle pas de disponibilité.
- Les Surprises ne se marquent pas reçues : le Destinataire ne doit pas apprendre qu'elles existaient. Celui qui l'a offerte la retrouve dans « Passés » quand la Liste est archivée, avec la même exception que pour un Souhait.

### Rappel
Le lendemain de la date d'occasion, la Liste du Destinataire propose « Noël est passé. Note ce que tu as reçu, puis range la liste ». Elle ne dépend que de la date, et peut être écartée : elle ne revient alors plus, pour aucun de ceux qui gèrent la Liste, même si la date change.

### Archiver
- L'archivage est toujours manuel. La Liste devient en lecture seule, quitte l'accueil des autres (404 pour eux), et son lien de partage ne répond plus.
- Le Destinataire et ses Managers la retrouvent dans « Archivées » et peuvent la rouvrir : partages, lien (même adresse) et Réservations reviennent tels quels.
- Les Réservations restent lisibles dans « Passés » de ceux qui offraient, sauf s'ils avaient perdu l'accès à la Liste autrement que par l'archivage : leur cadeau est alors dans « À offrir » ([09](09-my-gifts.md#précisions)). Ils peuvent encore changer l'état et libérer, mais plus choisir une autre Variante, comme pour un Souhait reçu. « Mes cadeaux » n'y montre le nom et la date actuels de la Liste que si l'Acteur **et** la Personne qui offre y ont tous deux encore accès une fois la Liste archivée, par exemple comme Managers du Destinataire ; sinon, c'est la copie.
- En Vue neutre, un Manager ne peut ni noter « Reçu », ni archiver ou rouvrir, ni écarter le rappel, ni reprendre ([05](05-lists.md#vue-neutre)).
- **Le secret reste pour toujours**, archivée ou non.

### Reprendre les Souhaits
- « Reprendre dans une autre liste » : on coche des Souhaits (ceux qui ne sont pas reçus sont cochés d'avance), puis une Liste existante **de la même Personne** ou une nouvelle, qui est un Brouillon sans date.
- Sont copiés : titre, note, lien, prix, image, Variantes, coup de cœur. Jamais : l'état reçu, les Réservations, les Surprises.
- L'original ne change pas. Rien n'avertit qu'un Souhait copié était réservé dans l'ancienne Liste.
- On peut reprendre depuis une Liste archivée ou non. La Liste d'arrivée ne doit pas être archivée.

## Données
`wishes.received_at`, `lists.archived_at`. Rappel écarté : `lists.reminder_dismissed_at` (date, null).

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| PUT | `/wishes/:id/received` | `wishes.received` | — |
| PUT | `/lists/:id/archive` | `lists.archive` | — |
| PUT | `/lists/:id/reminder` | `lists.dismissReminder` | — |
| GET | `/lists/:id/copy` | `list_copies.create` | `lists/copy` |
| POST | `/lists/:id/copy` | `list_copies.store` | — |

## Critères d'acceptation
- **END-1** Marquer reçu et annuler sont réservés au Destinataire et à ses Managers ; la réponse est identique que le Souhait soit réservé ou non.
- **END-2** Un Souhait reçu ne peut pas être réservé ; annuler « Reçu » rend sa Réservation à celui qui l'avait.
- **END-3** Une Liste archivée répond 404 aux membres et par son lien, reste lisible pour le Destinataire et ses Managers, et refuse toute modification, par la route et pas seulement à l'écran.
- **END-4** Rouvrir une Liste rétablit partages, lien et Réservations.
- **END-5** Après archivage, le Destinataire ne voit toujours aucun secret ; celui qui offrait garde sa copie dans « Passés ».
- **END-6** Reprendre copie les champs et les Variantes cochés, vers une Liste de la même Personne, sans Réservation, Surprise ni état reçu. Une Liste d'une autre Personne ou archivée est refusée.
- **END-7** La page et le résultat de la reprise sont identiques que des Souhaits aient été réservés ou non.
- **END-8** Le rappel apparaît le lendemain de l'occasion dans le fuseau de l'instance, pour le Destinataire et ses Managers, et ne revient pas une fois écarté.
- **END-9** (e2e) Après Noël, Léa marque deux Souhaits reçus, reprend les autres dans « Anniversaire », puis archive.
