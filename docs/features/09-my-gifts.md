# 09 — Mes cadeaux

## Objectif
Retrouver tout ce qu'on s'est engagé à offrir, et savoir ce qui a changé depuis.

## User stories
- Avant Noël, je vois ce qu'il me reste à acheter.
- Léa a retiré un livre que j'ai déjà acheté : je le sais, et je garde la description.

## Règles métier
### La page
- Mes Réservations, regroupées par Destinataire, la prochaine occasion d'abord. Deux onglets : **À offrir** et **Passés**.
- Passés, tant qu'on a [accès à la Liste](#précisions) : Souhait reçu, Liste archivée ; et, avec ou sans accès, ou Souhait retiré qu'on a choisi d'offrir quand même, une fois passée la date d'occasion copiée. Sans date, il reste dans À offrir jusqu'à ce qu'on le libère.
- Le total des prix connus est affiché par Destinataire, comme une estimation.
- Un onglet par Personne gérée ; sans Personne gérée, aucun. Seule la gestion en décide, jamais les cadeaux. Les cadeaux destinés à l'Acteur n'y figurent pas, et rien ne le signale. Le total est calculé sans eux.
- Depuis une ligne : ouvrir le Souhait s'il est encore visible, marquer acheté, libérer.

### La copie
- Réserver copie la description : titre, note, lien, prix, image, Variantes, nom de la Liste et date d'occasion, ainsi que le nom, la couleur et la forme du Destinataire.
- L'application compare la copie à l'état actuel. Comptent : titre, note, lien, prix, image et Variantes (la choisie en premier). Ne comptent pas : l'ordre, le coup de cœur, le nom de la Liste, la date, ni le nom et l'avatar du Destinataire, qui sont simplement mis à jour à l'affichage.
- **Modifié** : badge « Léa a modifié ce souhait », avec l'avant et l'après de chaque champ. Une Variante ajoutée ou retirée est montrée avec son nom, son prix, son lien et sa photo. « J'ai vu » remplace la copie par l'état actuel. La Réservation reste.
- **Variante choisie retirée** : signalé à part, car il faut en choisir une autre. Il suffit d'en choisir une nouvelle, ou « Je garde l'ancienne », si elle est déjà achetée : la Variante reste dans la copie avec `variantKept: true`, l'alerte disparaît, et « J'ai vu » ne l'efface pas. Tant que le cadeau est seulement réservé, garder l'ancienne n'est ni proposé ni accepté (409) : on choisit une autre Variante, on marque le cadeau acheté, ou on le libère. Repasser à Réservé fait revenir l'alerte. Enregistrer la Variante déjà choisie ne change ni la copie ni les alertes.
- **Retiré** : « Léa a retiré ce souhait. Léa ne sait pas que tu l'avais réservé. » La copie reste lisible, image comprise. On choisit « Je l'offre quand même » (remplit `acknowledged_at` : l'alerte disparaît, le cadeau reste dans À offrir) ou « Je ne l'offre plus » (supprime la Réservation).
- **Reçu** : « Léa a noté l'avoir reçu ». Va dans Passés.
- Si l'on n'a plus accès à la Liste, la ligne le dit et montre la copie, sans comparer. Un retrait est tout de même signalé.

### Précisions
- **Accès à la Liste** : celui qui offre la voit lui-même, et l'Acteur la voit aussi. Quand l'un des deux ne la voit plus, seule la copie est montrée, et rien ne dit que la Liste a changé, hors un retrait. Le nom et l'avatar du Destinataire viennent eux aussi de la copie. Une ancienne copie sans couleur ni forme montre un avatar neutre, jamais l'actuel.
- **Un seul état lu** : le droit de lire un cadeau, sa copie et l'état actuel sont lus dans une même transaction, avec l'état de la Vue neutre : ce qui est réservé ou modifié après l'entrée en Vue neutre ne sort jamais. Un accès perdu entre-temps ne laisse rien sortir de plus.
- **Trace d'un retrait** : une fois le cadeau ou sa Liste retirés, voir la page, acheter, libérer ou répondre donne 404 à tous, Admin compris, sauf à celui qui offre et à ses Managers.
- **Accepter ce qu'on a lu** : si le Souhait change entre l'affichage et « J'ai vu », la réponse est un 409 et la page montre le nouvel état.
- **Total** : la Variante choisie compte d'abord, sinon le Souhait. Un prix absent n'est pas compté. Sans aucun prix, aucun total n'est affiché.
- **Passés** ne compare plus la copie à l'état actuel.
- **Liste archivée ou Souhait reçu, sans accès** : quand celui qui offre ou l'Acteur ne voit plus la Liste pour une autre raison que l'archivage, le cadeau est dans « À offrir » avec « Tu n'as plus accès à cette liste », même si elle est archivée ou le Souhait reçu, et on peut toujours le libérer. Une Surprise aussi. Le classer dans « Passés » apprendrait un archivage postérieur au départ.
- **Vue neutre** : la page et l'adresse d'un cadeau ne montrent ni cadeau, ni nombre, ni total, qu'il y en ait ou non. « J'ai vu », changer de Variante ou d'état et libérer répondent le même 409 pour tout identifiant (réel, disparu, inconnu ou mal formé) et tout contenu envoyé, sans rien chercher.

- **Lien vers le Souhait ou la Surprise** : montré seulement si sa page répondrait 200 au même Acteur.
- **Surprise retirée** : elle reste annoncée comme une Surprise, que l'on ait retiré la Surprise, sa Liste ou son Destinataire.
- **Destinataire supprimé** : ses cadeaux restent ensemble, avec leur total, à part de ceux d'un autre Destinataire supprimé du même nom.

### Côté Destinataire
Rien ne change, et rien ne s'affiche. Les appels à `SecrecyService` ne rendent aucune valeur ([secrecy.md](../secrecy.md#garantie-dans-le-code)).

Les mêmes règles s'appliquent à une Surprise modifiée ou retirée par son auteur.

## Données
`reservations` (`snapshot`, `withdrawn_at`), et une colonne **`acknowledged_at`** (date, null) : prise de connaissance d'un retrait.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| GET | `/gifts` | `gifts.index` | `gifts/index` |
| GET | `/gifts/:reservationId` | `gifts.show` | `gifts/show` |
| POST | `/gifts/:reservationId/acknowledge` | `gifts.acknowledge` | — |

`?person=<id>` choisit une Personne gérée (404 si on ne la gère pas).

## Critères d'acceptation
- **GFT-1** « Mes cadeaux » montre mes Réservations par Destinataire, avec le total des prix connus.
- **GFT-2** Modifier le titre, la note, le lien, le prix, l'image ou une Variante d'un Souhait réservé montre l'avant et l'après à celui qui offre. Changer l'ordre ou le coup de cœur ne montre rien.
- **GFT-3** « J'ai vu » fait disparaître le signalement ; une nouvelle modification le fait revenir.
- **GFT-4** Retirer un Souhait réservé, ou supprimer sa Liste, garde la copie et son image pour celui qui offre, et la Réservation n'empêche pas le retrait.
- **GFT-5** Retirer la Variante choisie est signalé ; on peut en choisir une autre, ou garder l'ancienne, qui reste décrite et n'est plus signalée, même après une autre modification du Souhait.
- **GFT-6** Marie, Manager de Papy, ne voit pas dans les cadeaux de Papy celui qui lui est destiné, ni dans la liste, ni dans le total, ni par son adresse (404). Elle ne le voit pas non plus après avoir supprimé la Liste concernée.
- **GFT-7** Le second Manager de Papy, lui, le voit.
- **GFT-8** Sans accès à la Liste, celui qui offre voit la copie et non l'état actuel, et peut libérer.
- **GFT-9** La copie d'une Réservation répond 404 à toute autre Personne que celle qui offre et ses Managers.
- **GFT-10** « Je l'offre quand même » garde le cadeau dans À offrir ; « Je ne l'offre plus » supprime la trace.
- **GFT-11** (e2e) Paul réserve, Léa modifie puis retire le Souhait : Léa vit un parcours normal, Paul voit la modification puis le retrait.
