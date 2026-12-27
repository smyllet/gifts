# 13 — Notifications

## Objectif
Prévenir de ce qui compte, sans jamais révéler un cadeau sur un écran posé sur la table.

## Règles métier
### Types
| Type | Reçue par | Quand |
|---|---|---|
| `wish_changed` | Celui qui offre | Un Souhait ou une Surprise qu'il a réservé est modifié ([09](09-my-gifts.md#la-copie)) |
| `wish_withdrawn` | Celui qui offre | Retiré, ou Liste supprimée |
| `wish_received` | Celui qui offre | Marqué reçu par le Destinataire ([14](14-after-occasion.md)) |
| `reservation_released` | Celui qui offrait | Libérée par un Admin |
| `manager_added` | La Personne gérée, si elle a un Compte, et le nouveau Manager | Nomination par un Admin ou par la Personne elle-même |

Rien d'autre en v1 : pas de notification pour une nouvelle Liste, un nouveau Souhait ou un cadeau pris par un autre.

### Qui reçoit
- La Personne concernée si elle a un Compte. Sinon, **ses Managers**.
- **Jamais le Destinataire du cadeau.** Si Papy offre un livre à Marie, seule Manager de Papy, et que Marie modifie ce Souhait, **personne** n'est prévenu. Aucune trace n'apparaît chez Marie. « Mes cadeaux » de Papy montrera le changement à un futur second Manager.
- `wish_changed` et `wish_received` ne sont pas créées si la Personne qui offre ne voit plus la Liste ([perte d'accès](07-reservations.md#perte-daccès)). `wish_withdrawn` l'est toujours.
- L'auteur de l'action n'est pas prévenu de sa propre action.
- La notification est créée dans la même transaction que l'action. Le push part après, et son échec ne change rien à l'action ni à sa réponse.
- Plusieurs modifications non lues du même Souhait n'en font qu'une, remise en haut. Il en va de même pour chaque type et pour une Surprise : une seule notification non lue par lecteur, par type et par cadeau, même si la Réservation a été libérée puis reprise. Elle mène à la Réservation actuelle. Un Manager en a une pour chaque Personne au nom de qui le cadeau a été réservé.
- `wish_changed` n'est créée que si ce que la copie compare a changé : enregistrer un formulaire sans rien changer, ou modifier un champ qui n'y figure pas, ne prévient personne.
- La réponse et son erreur éventuelle sont les mêmes que quelqu'un soit prévenu ou non. Les mesures de temps ne sont pas couvertes ([secret](../secrecy.md)). Personne à prévenir : aucune trace, ni en base ni au journal.

### Centre de notifications
- La cloche indique s'il y a du nouveau, avec le nombre. Les plus récentes d'abord, 30 par page. En ouvrir une la marque lue et mène au cadeau. « Tout marquer comme lu ».
- Dans l'application, le texte est complet : « Léa a modifié *Le Petit Prince* ». Au moment d'afficher, le droit de lire chaque notification est revérifié : celle d'une Réservation dont je suis le Destinataire est ignorée, même si elle existait par erreur. Le Destinataire écrit sur la notification et celui de la Réservation liée comptent chacun à lui seul.
- Une notification libérée par un Admin reste lisible après la disparition de la Réservation. L'ouvrir mène à la Liste, ou au cadeau si la même Personne l'a réservé de nouveau ; si la Liste n'est plus visible, on reste dans le centre dans les deux cas.
- Le droit de lire est revérifié à l'affichage, au comptage, à l'ouverture et à « Tout marquer comme lu », dans la même transaction que la lecture. Il porte aussi sur la Personne gérée : celui qui n'est plus son Manager ne lit plus ce qui la concerne, y compris l'annonce de sa nomination.
- Sans nouveauté, aucun nombre n'est envoyé : « rien de nouveau » et « Vue neutre » donnent les mêmes données.

### Vue neutre
Une Notification peut venir d'une Réservation : en [Vue neutre](05-lists.md#vue-neutre), le Destinataire peut regarder l'écran.

- Ni nombre, ni pastille, ni indication de nouveauté, sur aucune page, à l'écran comme dans les données envoyées. La cloche et le lien restent, comme s'il n'y avait rien.
- Le centre de notifications n'affiche ni ne lit aucune notification : c'est un écran neutre, avec « Quitter la vue neutre ». La carte du push n'y est pas, ni dans Moi.
- Ouvrir une notification, « Tout marquer comme lu », activer et désactiver le push reçoivent le même 409 que les autres actions, sans que l'identifiant soit cherché.
- Un onglet ouvert avant l'entrée, ou une page gardée dans l'historique, ne montre ni son nombre ni la carte du push : la page est demandée de nouveau avant d'être affichée.
- Aucun push n'est envoyé à une session en Vue neutre, au moment du fait comme au moment de l'envoi. Il est perdu, pas retardé, même si elle quitte la vue entre les deux : la notification attend dans le centre.

### Push
- Proposé dans Moi et dans le centre de notifications, jamais à l'ouverture. L'autorisation du navigateur n'est demandée qu'après un geste.
- Texte **toujours identique** : « Gifts : tu as du nouveau ». Ni nom, ni cadeau, ni Liste, dans le contenu envoyé comme dans l'affichage. Il ouvre le centre de notifications.
- Au plus un push par Compte toutes les 10 minutes (`@adonisjs/limiter`, clé par Compte).
- Un abonnement par appareil, supprimé à la déconnexion, à la fermeture de sa session, au retrait de l'appareil, à la suppression du Compte, et quand le service de push répond 404 ou 410. Un appareil qui change de Compte ne reçoit plus rien pour l'ancien.
- Le service worker affiche lui-même ce texte et ouvre cette adresse, sans lire le contenu reçu : un contenu illisible ou falsifié ne change rien.
- Chaque envoi dure 10 secondes au plus. 4 au plus partent en même temps, un seul par Compte : des appareils lents ne retardent pas les autres Comptes au-delà de leur part. Rien n'est renvoyé après un échec.
- Un envoi peut attendre sa place, puis la connexion au service de push. L'abonnement et sa session sont donc relus une fois connecté, juste avant d'écrire la requête : si l'appareil s'est déconnecté, a désactivé le push, a changé de Compte ou est en Vue neutre, rien n'est envoyé.
- Sans clés VAPID, tout fonctionne sauf le push, et l'interface ne le propose pas.
- L'adresse d'abonnement est fournie par le navigateur : elle n'est acceptée qu'en `https` et passe par les contrôles d'adresse de la feature [11](11-link-preview.md#sécurité), à l'inscription **et à chaque envoi**, avec le même agent HTTP.

## Données
`notifications`, `push_subscriptions`.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| GET | `/notifications` | `notifications.index` | `notifications/index` |
| POST | `/notifications/:id/open` | `notifications.open` | — |
| POST | `/notifications/read` | `notifications.readAll` | — |
| POST | `/push-subscriptions` | `push_subscriptions.store` | — |
| DELETE | `/push-subscriptions` | `push_subscriptions.destroy` | — |

## Critères d'acceptation
- **NTF-1** Modifier, retirer ou marquer reçu un Souhait réservé prévient celui qui offre, et lui seul.
- **NTF-2** Celui qui offre n'a pas de Compte : chacun de ses Managers est prévenu, sauf le Destinataire du cadeau.
- **NTF-3** Marie, seule Manager de Papy, modifie son Souhait réservé par Papy : aucune notification n'est créée et sa cloche ne change pas.
- **NTF-4** Trois modifications non lues donnent une seule notification ; après lecture, une nouvelle modification en crée une autre.
- **NTF-5** Le contenu chiffré remis au push, pour chaque type, est exactement le texte générique et l'adresse du centre.
- **NTF-6** L'échec d'un push ne change ni l'action ni sa réponse, et un abonnement périmé est supprimé.
- **NTF-7** Se déconnecter ou fermer les autres sessions supprime les abonnements correspondants.
- **NTF-8** On ne peut ni lire ni ouvrir la notification d'un autre Compte (404).
- **NTF-9** Une notification placée à la main en base chez le Destinataire n'est ni affichée ni comptée.
- **NTF-10** Sans clés VAPID, aucune proposition de push n'apparaît et rien n'échoue.
- **NTF-11** (e2e) Léa modifie un Souhait réservé par Paul ; la cloche de Paul l'indique et l'ouvre sur la comparaison ; celle de Léa reste vide.
- **NTF-12** Un abonnement en `http` ou vers une adresse privée est refusé ; un nom devenu privé après l'inscription n'est pas contacté à l'envoi.
- **NTF-13** Supprimer une Liste ou une Personne prévient ceux qui avaient réservé, et leur notification reste lisible après la suppression.
- **NTF-14** Celui qui offre et n'a plus accès à la Liste n'est pas prévenu d'une modification, mais l'est d'un retrait.
