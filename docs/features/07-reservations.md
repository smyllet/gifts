# 07 — Réservations

## Objectif
Dire « je l'offre », pour que personne d'autre ne l'achète, sans que le Destinataire le sache.

**Lire [secrecy.md](../secrecy.md) avant cette spec.**

## User stories
- Je réserve le livre de Léa, et ma sœur voit que je m'en occupe.
- Je l'ai acheté : je le note.
- Je change d'avis : je le libère.

## Règles métier
### Réserver
- « Je l'offre » sur un Souhait libre. Il passe à **Réservé par** la Personne.
- Si l'Acteur gère des Personnes, il choisit au nom de qui : « Moi » ou l'une d'elles. Ne sont proposées que les Personnes qui voient elles-mêmes la Liste, sans le Destinataire. S'il n'y a qu'un choix possible, il n'est pas demandé, mais il est écrit sur le bouton (« Papy l'offre »). « Moi » est en tête, puis les autres par nom, aucun coché d'avance ; une Personne que l'Acteur ne gère pas ou qui ne voit pas la Liste est refusée avec le même message (422), qui ne dit pas laquelle des deux raisons vaut.
- Si le Souhait a des Variantes, il faut en choisir une. La préférée est signalée, pas choisie d'avance. La Réservation porte sur le Souhait **entier**.
- La description actuelle est copiée dans la Réservation ([09](09-my-gifts.md)).
- Deux demandes en même temps : la première gagne, la seconde lit « Papy vient de le réserver ».
- Impossible sur un Souhait reçu ou une Liste archivée.

### Réservé, puis acheté
- « Je l'ai acheté » fait passer à **Acheté**. On peut revenir à Réservé.
- Les autres voient l'état et le nom. Ils voient aussi la Variante choisie.
- On peut changer la Variante tant que le Souhait existe.

### Libérer
- « Je ne l'offre plus », après confirmation, depuis Réservé ou Acheté. Le Souhait redevient libre. Personne n'est prévenu.
- Peuvent changer l'état ou libérer : la Personne qui offre et ses Managers.
- **Un Admin** peut libérer la Réservation d'un autre sur une Liste **qu'il voit par les règles ordinaires**, sauf s'il en est le Destinataire, et seulement tant que le Souhait existe : après le retrait, la trace n'appartient plus qu'à celui qui offre. La Personne concernée est prévenue ([13](13-notifications.md)).
- La confirmation dit « Personne n'est prévenu » à celui qui offre et à ses Managers, jamais à un Admin qui libère pour un autre.
- Un Manager du Destinataire ou un simple lecteur qui n'est ni celui qui offre, ni son Manager, ni Admin reçoit 403. Une Personne qui ne voit pas la Liste reçoit 404.
- Ces réponses valent hors Vue neutre, où un même refus passe avant ([Affichage](#affichage)).
- Une fois le Souhait ou la Surprise retiré, ou la Liste supprimée, seuls la Personne qui offre et ses Managers ont accès à la trace. Tous les autres, même Admin, reçoivent le 404 d'un identifiant inconnu : un 403 leur dirait qu'elle existe.

### Interdictions
- Nul ne réserve sur sa propre Liste, même par un Manager, et nul ne réserve pour un autre sur **sa** propre Liste ([qui peut réserver](../secrecy.md#qui-peut-réserver-ou-proposer-une-surprise)). Réponse : 404.
- Ce contrôle passe avant « déjà réservé », « reçu » et « archivée », et avant la validation du formulaire. Un Manager du Destinataire qui réserve au nom de celui-ci reçoit donc le 404 d'un Souhait inconnu, quel que soit l'état du Souhait.
- Qui nomme le Destinataire **sans le gérer** reçoit exactement la réponse faite pour toute Personne qu'il ne gère pas (422 sur un Souhait libre) : un 404 à part lui dirait qu'il a deviné juste.

### Perte d'accès
- Quand la Personne qui offre ne voit plus la Liste (sortie d'un Groupe, partage retiré, Liste archivée), sa Réservation reste. Elle la retrouve dans « Mes cadeaux », peut la marquer achetée ou la libérer, mais ne voit plus les changements de la Liste.
- Les autres voient toujours « Réservé par Paul ».
- Changer de Variante demande que la Personne qui offre voie **encore elle-même** la Liste : la réponse et la copie lui apprendraient sinon une donnée nouvelle. Un Manager qui voit la Liste par un autre chemin ne peut donc pas non plus la changer pour elle.
- Un Manager qui perd son rôle perd aussitôt ses droits sur les Réservations de la Personne ; celles qu'il avait faites restent.

### Affichage
- États : [ui.md](../ui.md#états-dun-souhait-pour-les-autres).
- Bandeau en haut de la Liste d'un autre : « Léa ne voit pas ces informations ». Pour une Personne sans Compte : « Léo ne doit pas voir cet écran », avec le raccourci « Vue neutre ».
- Dans un navigateur en [Vue neutre](05-lists.md#vue-neutre), réserver, acheter, changer de Variante ou libérer est refusé (409) par un message unique, avant le formulaire, les droits et l'état : il ne nomme personne et ne dit pas si le Souhait est réservé. Pour un Souhait, qui n'est pas un secret, le 404 du Destinataire et d'un identifiant inconnu passe avant. Pour une Réservation, la Vue neutre passe la première : tout identifiant, réel, disparu, inconnu ou mal formé, reçoit ce même 409 sans être cherché. Le 404 du Destinataire vaut donc hors Vue neutre ; dans les deux vues, il reçoit la réponse d'un identifiant inventé.

## Données
`reservations`, lue et écrite par `SecrecyService` seulement.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| POST | `/wishes/:id/reservation` | `wish_reservations.store` | — |
| PUT | `/reservations/:id` | `reservations.update` | — |
| DELETE | `/reservations/:id` | `reservations.destroy` | — |

## Critères d'acceptation
- **RSV-1** Réserver un Souhait libre affiche aux autres membres le nom et « Réservé », puis « Acheté » après le changement d'état ; on peut revenir en arrière.
- **RSV-2** Le Destinataire ne peut pas réserver sur sa Liste : 404, identique que le Souhait soit libre, réservé ou reçu.
- **RSV-3** Marie, Manager de Papy, ne peut pas réserver pour Papy sur sa propre Liste à elle (404). Elle ne peut pas réserver pour Papy sur une Liste de Papy.
- **RSV-4** Marie réserve pour Papy sur la Liste de Mamie : les autres voient « Réservé par Papy ». C'est refusé si Papy ne voit pas cette Liste.
- **RSV-5** Deux Réservations simultanées du même Souhait : une seule existe, l'autre reçoit un message qui nomme la Personne.
- **RSV-6** Avec des Variantes, n'en choisir aucune ou choisir celle d'un autre Souhait est refusé ; la Variante choisie est visible des autres.
- **RSV-7** Seuls la Personne qui offre, ses Managers et un Admin qui voit la Liste peuvent libérer ; seuls les deux premiers changent l'état. Les autres membres reçoivent 403, le Destinataire 404.
- **RSV-8** Un Admin qui ne voit pas la Liste, ou qui en est le Destinataire, reçoit 404.
- **RSV-9** La Réservation survit à la sortie du Groupe de celui qui offre ; il peut encore la libérer.
- **RSV-10** Réserver un Souhait reçu ou sur une Liste archivée est refusé aux membres.
- **RSV-11** Réserver, acheter ou libérer ne modifie aucune ligne de `lists`, `wishes` ni `wish_variants`.
- **RSV-12** Marie, Manager de Léo, voit les Réservations sur la Liste de Léo, et n'en voit aucune sur les siennes.
- **RSV-13** (e2e) Paul réserve un Souhait de Léa ; Sophie voit « Réservé par Paul » ; Léa, dans un troisième navigateur, ne voit aucune différence.
- **RSV-14** (e2e) Marie, qui gère Papy, choisit au nom de qui elle réserve.

Les critères **SEC** de [secrecy.md](../secrecy.md#critères-dacceptation) font partie de cette feature.
