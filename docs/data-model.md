# Modèle de données

## Noms dans le code
| Glossaire | Code | Table |
|---|---|---|
| Personne | `Person` | `people` |
| Compte | `Account` | `accounts` |
| Groupe | `Group` | `groups`, `group_people` |
| Manager | `Manager` | `managers` |
| Admin | `Account.isAdmin` | — |
| Invitation, lien de récupération, lien d'appareil | `OneTimeLink` (`invitation`, `recovery`, `device`) | `one_time_links` |
| Invité | `guest` | — |
| Liste | `List` | `lists`, `list_groups` |
| Destinataire | `recipient` | — |
| Brouillon | `draft` | — |
| Souhait | `Wish` | `wishes` |
| Variante | `Variant` | `wish_variants` |
| Coup de cœur | `isFavorite` | — |
| Réservation | `Reservation` | `reservations` |
| Surprise | `Surprise` | `surprises` |
| Lien de partage | `ShareLink` | `share_links` |
| Vue neutre | `neutral` | — |
| Mes cadeaux | `gifts` | — |
| Secret | `secrecy` | — |

## Conventions
- `id` : UUID v7 en texte. `created_at` et `updated_at` partout, sauf mention contraire.
- Booléens et énumérations contraints par `CHECK`. Textes bornés par les validators ; longueurs données ici.
- « cascade » : supprimé avec la ligne référencée. « null » : la référence passe à vide.

## Les gens
### `people`
| Colonne | Type | Notes |
|---|---|---|
| `name` | texte, 1–60 | Prénom ou nom d'usage. Non unique |
| `color` | texte, `NOT NULL`, `CHECK` | Une des douze [couleurs](mockups/README.md#couleurs), attribuée selon [03](features/03-admin.md#couleur-et-forme) |
| `shape` | texte, `NOT NULL`, `CHECK` | Une des douze [formes](mockups/README.md#formes), indépendante de la couleur |

### `accounts`
| Colonne | Type | Notes |
|---|---|---|
| `person_id` | → `people`, **unique**, cascade | Une Personne a au plus un Compte |
| `is_admin` | booléen, faux | |
| `webauthn_user_id` | texte, unique | Aléatoire, donné au navigateur |
| `last_seen_at` | date, null | Mise à jour au plus une fois par heure |

### `passkeys`
| Colonne | Type | Notes |
|---|---|---|
| `account_id` | → `accounts`, cascade | |
| `credential_id` | texte, unique | |
| `public_key` | binaire | |
| `counter` | entier | |
| `transports` | JSON | |
| `label` | texte, 1–60 | Déduit du navigateur (« iPhone »), modifiable |
| `last_used_at` | date, null | |

### `one_time_links`
| Colonne | Type | Notes |
|---|---|---|
| `kind` | `invitation`, `recovery`, `device` | |
| `person_id` | → `people`, cascade | |
| `token_hash` | texte, unique | Le jeton n'est jamais stocké |
| `grants_admin` | booléen, faux | Invitation du premier Admin |
| `created_by_id` | → `people`, null | Personne à l’origine du lien. Pour un lien d’appareil, c’est la Personne du Compte connecté. Vide si créé par une commande ou si la Personne a été supprimée. |
| `expires_at` | date | |

Unique (`kind`, `person_id`) : un nouveau lien remplace le précédent. Un lien utilisé est supprimé.

### Défis et liens de démo
- Le défi en attente n’a pas de ligne : la session garde sa valeur, son contexte (connexion ou identifiant du lien à usage unique), l’identifiant WebAuthn pour l’inscription (nouveau pour une Invitation, celui du Compte sinon) et sa date d’expiration.
- `used_challenges` conserve la valeur (clé primaire) d’un défi utilisé et sa date d’expiration en millisecondes. L’insertion précède la vérification et ne réussit que pour une seule requête.
- `dev_login_links` conserve le hachage du jeton, l’identifiant du Compte (cascade) et la date d’expiration en millisecondes. Seuls les environnements de développement et de test utilisent ces lignes.

### `sent_forms`
Formulaires de création déjà enregistrés, pour ne rien créer deux fois quand la réponse s'est perdue. Clé (`account_id`, cascade ; `id`, tiré par le navigateur) et `expires_at` en millisecondes, 7 jours après l'envoi. La ligne ne dit ni ce qui a été créé, ni où. Elle n'est lue qu'après les contrôles de droit, refaits à chaque envoi dans la même transaction.

### `groups`, `group_people`
`groups` : `name` (1–60) et `name_key` (**unique**), le nom en minuscules et en forme Unicode NFC, calculé en JavaScript : SQLite ne sait pas rapprocher « Noël » et « NOËL ». `group_people` : (`group_id`, `person_id`) unique, cascade des deux côtés.

### `managers`
| Colonne | Type | Notes |
|---|---|---|
| `manager_person_id` | → `people`, cascade | Doit avoir un Compte, vérifié par le service |
| `managed_person_id` | → `people`, cascade | |

Unique (`manager_person_id`, `managed_person_id`). Index sur `managed_person_id`. `CHECK` : les deux sont différentes.

## Les listes
### `lists`
| Colonne | Type | Notes |
|---|---|---|
| `person_id` | → `people`, cascade | Le Destinataire. Ne change jamais |
| `name` | texte, 1–80 | |
| `occasion_on` | jour, null | |
| `archived_at` | date, null | |
| `reminder_dismissed_at` | date, null | Écarté une fois pour toutes, [14](features/14-after-occasion.md#rappel) |

### `list_groups`
(`list_id`, `group_id`) unique, cascade des deux côtés. Le Destinataire doit appartenir au Groupe : quand il en sort, ses lignes pour ce Groupe sont supprimées dans la même transaction.

### `wishes`
| Colonne | Type | Notes |
|---|---|---|
| `list_id` | → `lists`, cascade | |
| `title` | texte, 1–140 | |
| `note` | texte, 0–1000, null | |
| `url` | texte, 0–2000, null | `https` seulement |
| `price_cents` | entier ≥ 0, null | Euros, indicatif |
| `image_id` | → `images`, null | Une image envoyée ne sert qu'à un emplacement ; un Souhait repris partage celle de l'original |
| `is_favorite` | booléen, faux | |
| `position` | entier | Dans la Liste. Les trous sont permis |
| `received_at` | date, null | |

Rien ici ne dépend des Réservations ([secrecy.md](secrecy.md#les-chemins-détournés)).

### `wish_variants`
`wish_id` (cascade), `name` (1–80), `price_cents`, `url`, `image_id`, `is_preferred`, `position`. Un Souhait a **aucune** Variante, ou de 2 à 10. Au plus une préférée (index unique partiel).

### `images`
| Colonne | Type | Notes |
|---|---|---|
| `uploaded_by_id` | → `people`, null | |
| `width`, `height` | entiers | Évite que la page bouge au chargement |
| `attached_at` | date, null | Premier rattachement. **Jamais effacée** : sans elle, « plus aucune référence » révélerait au Destinataire si une Réservation garde l'image |
| `unreferenced_at` | date, null | Posée par l'entretien quand plus rien ne la référence, effacée si une référence revient |

Fichiers `images/<id>-1200.webp` et `images/<id>-400.webp`. Une image est gardée tant qu'un Souhait, une Variante, une Surprise ou la copie d'une Réservation la référence.

### `share_links`
`list_id` (**unique**, cascade), `token` (unique). Le jeton est stocké en clair pour pouvoir recopier le lien ; il ne donne accès qu'à des données de cette même base. Jeton de 32 octets tirés au hasard.

## Le secret
Ces deux tables ne sont lues que par `app/secrecy/`.

### `surprises`
| Colonne | Type | Notes |
|---|---|---|
| `list_id` | → `lists`, cascade | |
| `author_person_id` | → `people`, null | Au nom de qui l'idée est proposée |
| `title`, `note`, `url`, `price_cents`, `image_id` | comme `wishes` | Pas de Variantes |

### `reservations`
| Colonne | Type | Notes |
|---|---|---|
| `giver_person_id` | → `people`, cascade | Celui qui offre |
| `recipient_person_id` | → `people`, null | Le Destinataire. Conservé après suppression de la Liste : il sert à garder le secret dans « Mes cadeaux » |
| `list_id` | → `lists`, null | |
| `wish_id` | → `wishes`, **unique**, null | |
| `surprise_id` | → `surprises`, **unique**, null | |
| `variant_id` | → `wish_variants`, null | |
| `status` | `reserved`, `bought` | |
| `snapshot` | JSON | Description au moment de la Réservation, ou à la dernière prise de connaissance |
| `withdrawn_at` | date, null | Le Souhait ou la Surprise n'existe plus |
| `acknowledged_at` | date, null | Retrait dont celui qui offre a pris connaissance ([09](features/09-my-gifts.md)) |

- `CHECK` : au plus un de `wish_id` et `surprise_id` ; les deux sont vides seulement si `withdrawn_at` est rempli.
- `CHECK` : `giver_person_id` différent de `recipient_person_id`.
- Les contraintes uniques garantissent une seule Réservation par Souhait ou Surprise. SQLite accepte plusieurs valeurs vides dans un index unique.
- `withdrawn_at` est écrit dans la même transaction, **avant** la suppression du Souhait ou de la Surprise, sinon le `CHECK` échouerait quand la référence passe à vide. Même règle pour la suppression d'une Liste ou d'une Personne. `SecrecyService` offre pour cela `withdrawWish`, `withdrawList` et `withdrawPerson`, à appeler avant chaque suppression ; ils traitent aussi les Surprises de la Liste et ne rendent rien. `removeSurprise` fait les deux dans l'ordre.
- `snapshot` : `{ recipientName, recipientColor, recipientShape, listName, occasionOn, title, note, url, priceCents, imageId, variant: { id, name, priceCents, url, imageId } | null, variantKept, variants: [{ id, name, priceCents, url, imageId }] }`. La copie d'une Surprise porte en plus `surprise: true` : une fois retirée, rien d'autre ne dit ce qu'elle était ; le retrait l'écrit aussi. `recipientGone`, tiré au hasard à la suppression du Destinataire, est le même sur tous ses cadeaux et les garde ensemble ; il n'est jamais envoyé à une page. L'`id` d'une Variante manque dans les copies faites avant L12 ; elles se comparent alors par le contenu, puis par le nom. `recipientColor` et `recipientShape` y manquent aussi : sans accès à la Liste, l'avatar est alors neutre. Ces deux champs et le nom ne sont jamais comparés.

## Notifications
### `notifications`
| Colonne | Type | Notes |
|---|---|---|
| `account_id` | → `accounts`, cascade | Qui la reçoit |
| `type` | énumération | [13](features/13-notifications.md#types) |
| `about_person_id` | → `people`, cascade, null | La Personne gérée concernée, si ce n'est pas soi : celle qui offre, ou celle dont le lecteur devient Manager |
| `reservation_id` | → `reservations`, null | Passe à vide si la Réservation disparaît : la notification reste lisible |
| `gift_id` | identifiant, null | Le Souhait ou la Surprise, sans clé étrangère : la notification leur survit. Sert à regrouper les non lues et à retrouver la Réservation actuelle |
| `recipient_person_id` | → `people`, null | Le Destinataire du cadeau. Sert à revérifier le secret à l'affichage, même sans Réservation |
| `list_id` | → `lists`, null | Jamais en cascade : supprimer une Liste ou une Personne effacerait la notification de retrait qu'on vient de créer |
| `data` | JSON | Ce qu'il faut pour l'afficher, noms compris |
| `read_at` | date, null | |

### `push_subscriptions`
`account_id` (cascade), `session_id` (sans clé étrangère : la table `sessions` est celle du paquet ; un déclencheur, `push_subscriptions_end`, supprime l'abonnement avec la session, quel que soit le chemin qui la ferme), `endpoint` (unique), `p256dh`, `auth`.

## Tables des paquets
`sessions` (`@adonisjs/session`) et `rate_limits` (`@adonisjs/limiter`), selon leurs migrations.

L'application ajoute à `sessions` la colonne `neutral_entry` (texte, null), l'identifiant de l'entrée en [Vue neutre](features/05-lists.md#vue-neutre) en cours, null en vue ordinaire. Elle disparaît avec la session.

La réponse d'un Invité à la question d'un [lien de partage](features/10-share-links.md) est une ligne de `sessions` à part, nommée `<lien>.<navigateur>`, avec deux colonnes de plus :
- `share_link_id` (→ `share_links`, cascade, null) : le lien ; null pour toute autre session. Révoquer le lien efface ses réponses ;
- `revealed_entry` (texte, null) : tiré au hasard à chaque « Non », null après « Oui ».

Un navigateur peut porter plusieurs identifiants pour un lien ; le serveur les lit tous.
