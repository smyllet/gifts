# 08 — Surprises

## Objectif
Noter sur la Liste de quelqu'un une idée à laquelle il n'a pas pensé, visible de tous sauf de lui.

**Lire [secrecy.md](../secrecy.md) avant cette spec.**

## Règles métier
- Toute Personne qui voit une Liste peut y proposer une Surprise, sauf le Destinataire. Mêmes conditions que pour réserver : ni le Bénéficiaire de l'action ni l'Acteur ne sont le Destinataire. Un Manager choisit au nom de qui il la propose.
- Titre obligatoire ; note, lien, prix et image facultatifs, avec les limites d'un Souhait (lien en `https` seulement). Ni Variante, ni coup de cœur, ni ordre : les plus anciennes d'abord.
- Valider de nouveau après une réponse perdue ne crée pas de seconde Surprise, comme pour un [Souhait](06-wishes.md#règles-métier).
- Les Surprises sont dans une section à part, après les Souhaits : « Surprises : Léa ne les voit pas ». Chacune indique qui l'a proposée.
- Une Surprise se réserve comme un Souhait ([07](07-reservations.md)). Le formulaire propose « Je l'offre moi-même », décoché.
- L'auteur et ses Managers peuvent la modifier et la retirer. Si quelqu'un d'autre l'a réservée, il est prévenu et garde une trace, comme pour un Souhait. Un Admin qui voit la Liste peut la retirer, sauf s'il en est le Destinataire.
- Elle disparaît avec la Liste. Elle n'est jamais copiée ([14](14-after-occasion.md)) et n'apparaît jamais par un lien de partage.
- Impossible d'en ajouter sur une Liste archivée.
- Proposer au nom du Destinataire répond 404 à son Manager, dans les deux vues, avant tout contrôle d'état ou du formulaire. Réserver en son nom aussi, mais hors Vue neutre seulement : en Vue neutre, le 409 commun passe avant (voir plus bas). Qui ne le gère pas reçoit la réponse faite pour une Personne inconnue.
- Un auteur qui ne voit plus la Liste ne voit plus sa Surprise et reçoit 404 (hors Vue neutre pour une action). Ses Managers qui voient la Liste peuvent encore la modifier et la retirer.
- Une Surprise n'a pas de page en [Vue neutre](05-lists.md) : son adresse et son image y répondent 404. Proposer, modifier, retirer ou réserver y reçoit le même refus 409 que pour un Souhait. Pour modifier, retirer ou réserver, ce refus passe avant tout : l'identifiant n'est pas cherché, et un 404 ne dit donc jamais quelle Surprise a existé. Le Destinataire y reçoit ce 409 pour une Surprise réelle comme pour un identifiant inventé, et 404 pour les deux hors Vue neutre. Proposer désigne une Liste, qui n'est pas un secret : son 404 passe avant.
- Pour le Destinataire, l'adresse d'une Surprise répond 404, et rien n'indique que la fonction existe sur sa Liste.

## Données
`surprises`, lue et écrite par `SecrecyService` seulement.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| POST | `/lists/:id/surprises` | `surprises.store` | — |
| GET | `/surprises/:id` | `surprises.show` | `surprises/show` |
| PUT | `/surprises/:id` | `surprises.update` | — |
| DELETE | `/surprises/:id` | `surprises.destroy` | — |
| POST | `/surprises/:id/reservation` | `surprise_reservations.store` | — |

## Critères d'acceptation
- **SUR-1** Un membre propose une Surprise : les autres membres et les Managers du Destinataire la voient avec son auteur.
- **SUR-2** Le Destinataire reçoit 404 sur chacune des routes de Surprise, la même que pour un identifiant inconnu.
- **SUR-3** Marie, Manager de Papy, ne peut pas proposer de Surprise au nom de Papy sur sa propre Liste, et ne voit pas celle que Papy y a proposée avec son Compte.
- **SUR-4** Réserver une Surprise suit les règles RSV-1, RSV-5 et RSV-7.
- **SUR-5** « Je l'offre moi-même » crée la Surprise et sa Réservation ensemble, ou rien.
- **SUR-6** Seuls l'auteur, ses Managers et un Admin qui voit la Liste peuvent la retirer ; seuls les deux premiers la modifient.
- **SUR-7** L'image d'une Surprise répond 404 au Destinataire.
- **SUR-8** Une Surprise n'apparaît jamais dans la page d'un lien de partage, quelle que soit la réponse de l'Invité.
- **SUR-9** (e2e) Sophie propose une Surprise pour Léa, Paul la réserve, Léa ne voit rien.
