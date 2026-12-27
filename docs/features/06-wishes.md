# 06 — Souhaits, variantes, images

## Objectif
Décrire ce qui ferait plaisir, assez précisément pour qu'on ne se trompe pas en l'achetant.

## User stories
- J'ajoute un jeu avec son lien, son prix et une photo.
- J'accepte l'édition standard ou la collector, et je préfère la collector.
- Je mets en avant ce qui me ferait le plus plaisir.

## Règles métier
### Souhait
- Titre obligatoire (140 caractères). Facultatifs : note (1000), lien, prix, image.
- Lien : **`https` seulement**. Sans protocole (« fnac.com/… »), `https://` est ajouté. En `http://`, il est refusé : « Le lien doit commencer par https:// ». Même règle pour les Variantes et les Surprises. Affiché par son nom de domaine (« fnac.com »), ouvert dans un nouvel onglet.
- Prix : en euros, de 0 à 100 000, saisi avec une virgule ou un point. Affiché comme indicatif (« environ 49,90 € »).
- Ajouté en fin de Liste. Modifiable par le Destinataire et ses Managers.
- **Un Souhait attend un seul cadeau.** Pour trois tomes, on crée trois Souhaits. Pas de quantité.
- Retirer demande une confirmation au texte fixe : « Si quelqu'un l'avait réservé, il sera prévenu. »
- Modifier, retirer et réordonner réussissent toujours de la même façon, que le Souhait soit réservé ou non ([ADR 0005](../adr/0005-ne-jamais-bloquer-le-destinataire.md)).
- Un Manager qui ajoute un Souhait pour une Personne **avec Compte** lit : « Papy verra ce souhait. Pour une surprise, utilise *Proposer une surprise*. »
- Si la réponse à une création se perd, valider de nouveau le même formulaire ne crée pas de second Souhait, même si les deux envois arrivent ensemble. Un contenu modifié entre-temps est un autre Souhait.

### Variantes
- Aucune, ou de 2 à 10. Un nom obligatoire (80) ; prix, lien et image facultatifs ; au plus une préférée.
- Elles sont enregistrées avec le Souhait, en un seul envoi. Une Variante gardée conserve son identifiant, même renommée ou déplacée.
- Le prix du Souhait s'affiche comme une fourchette quand les Variantes en ont un.

### Coup de cœur et ordre
- Coup de cœur : un cœur, sans limite de nombre. Il ne change pas l'ordre.
- L'ordre est choisi par le Destinataire ou ses Managers, dans un panneau « Changer l'ordre », en glissant ou avec « Monter » et « Descendre ». Tout le monde voit le même.
- Un envoi d'ordre qui ne contient pas exactement les Souhaits actuels de la Liste est refusé (409), avec « La liste a changé, recharge la page ».

### Images
- Une par Souhait et une par Variante, depuis le téléphone (photo ou fichier) ou le pré-remplissage ([11](11-link-preview.md)). Formats et traitement : [architecture](../architecture.md#images).
- Elle est envoyée dès qu'on la choisit, avec un aperçu, puis rattachée à l'enregistrement du formulaire. Si le réseau l'arrête, elle repart à la validation ([12](12-pwa.md)). Si trop de photos arrivent en même temps, un message le dit et demande de réessayer. On ne peut rattacher que l'image qu'on a envoyée soi-même, ou celle déjà en place. Une image sert à un seul emplacement. Le refus est le même pour une image inexistante, déjà rattachée ou envoyée par un autre.
- **Droit de la voir** : il se déduit de ce qui la référence *pour ce lecteur* : un Souhait ou une Variante d'une Liste qu'il voit, une Surprise qu'il a le droit de voir, la copie d'une Réservation qu'il peut lire, ou un envoi qu'il a fait et qui n'a **jamais** été rattaché (`attached_at` vide). Sinon, 404.
- Pour le Destinataire, seuls les Souhaits et Variantes actuels comptent. Après avoir retiré un Souhait, il reçoit 404 pour son image, réservée ou non, même s'il l'avait envoyée.
- Un Invité voit les images par une adresse liée au lien de partage ([10](10-share-links.md)).

## Données
`wishes`, `wish_variants`, `images`.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| POST | `/lists/:id/wishes` | `wishes.store` | — |
| GET | `/wishes/:id` | `wishes.show` | `wishes/show` |
| PUT | `/wishes/:id` | `wishes.update` | — |
| DELETE | `/wishes/:id` | `wishes.destroy` | — |
| PUT | `/wishes/:id/favorite` | `wishes.favorite` | — |
| PUT | `/lists/:id/order` | `list_orders.update` | — |
| POST | `/images` | `images.store` | — |
| GET | `/images/:id/:size` | `images.show` | — |

## Critères d'acceptation
- **WSH-1** Créer un Souhait avec seulement un titre suffit ; les limites de longueur, de prix et de protocole du lien sont refusées avec un message sur le champ, et la saisie est conservée.
- **WSH-2** « 49,90 » et « 49.90 » donnent 49,90 € ; un prix négatif ou illisible est refusé.
- **WSH-3** Un lien `http:`, `javascript:` ou `data:` est refusé, sur un Souhait comme sur une Variante ; « fnac.com/x » devient « https://fnac.com/x ». Les liens affichés portent `noopener noreferrer`.
- **WSH-4** Une seule Variante, plus de 10, ou deux préférées sont refusées.
- **WSH-5** Modifier un Souhait conserve l'identifiant des Variantes gardées, en ajoute et en retire.
- **WSH-6** Seuls le Destinataire et ses Managers ajoutent, modifient, retirent, réordonnent et marquent un coup de cœur : 403 pour un autre membre, 404 pour qui ne voit pas la Liste.
- **WSH-7** Un ordre incomplet, avec un doublon ou un Souhait d'une autre Liste est refusé et ne change rien.
- **WSH-8** Une image envoyée est redressée, réduite, sans métadonnées. Un fichier d'un autre type renommé en `.jpg`, trop lourd, ou de dimensions démesurées est refusé, et aucun fichier temporaire ne reste.
- **WSH-9** Une image répond 404 à un Compte qui ne voit aucun objet qui la référence. On ne peut pas rattacher l'image d'un autre.
- **WSH-10** Le Destinataire reçoit 404 pour l'image d'un Souhait qu'il a retiré, que ce Souhait ait été réservé ou non. Même résultat s'il a remplacé l'image, et s'il l'avait envoyée lui-même.
- **WSH-11** L'entretien supprime une image sans référence depuis plus de 24 heures, et garde celle qu'une Réservation conserve.
- **WSH-12** (e2e) Ajouter un Souhait avec photo et deux Variantes, le déplacer avec « Monter », puis le retirer.
- **WSH-13** (e2e) Le glisser-déposer change l'ordre, qui est conservé après rechargement.
