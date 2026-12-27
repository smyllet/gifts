# 05 — Listes et visibilité

## Objectif
Créer une Liste, choisir qui la voit, et trouver facilement celles des autres.

## User stories
- Je crée « Noël » pour la famille et « Mes 30 ans » pour mes amis.
- Je prépare une Liste tranquillement avant de la montrer.
- J'ouvre l'application et je vois tout de suite les listes de ma famille.

## Règles métier
### Une Liste
- Un nom (1 à 80 caractères) et une date d'occasion facultative.
- Elle appartient à une Personne, et ne change jamais de Destinataire.
- Le Destinataire et ses Managers peuvent la modifier, la partager, l'archiver ([14](14-after-occasion.md)) et la supprimer.
- À la création, tous les Groupes du Destinataire sont cochés. On peut en décocher. Sans aucun Groupe, c'est un **Brouillon**, présenté comme tel (« Personne d'autre que toi ne la voit », et ses Managers s'il y en a).
- Seuls les Groupes du **Destinataire** peuvent être choisis, jamais ceux du Manager qui agit.
- **Supprimer** demande une confirmation au texte fixe : « La liste et ses souhaits seront supprimés. Si quelqu'un avait réservé un souhait, il sera prévenu. »

### Visibilité
Une Personne P voit une Liste dans l'un de ces cas :
1. P est le Destinataire, ou un Manager du Destinataire, quel que soit l'état de la Liste ;
2. la Liste n'est pas archivée et est partagée avec un Groupe auquel appartiennent P **et** le Destinataire.

Un Compte voit les Listes de sa Personne, et celles que voient **directement** les Personnes qu'il gère (cas 1 sans passer par leurs propres Managers, et cas 2).

Une Liste que l'on n'a pas le droit de voir répond **404**, comme une Liste qui n'existe pas. Une action interdite sur une Liste visible (la modifier sans être Destinataire ni Manager) répond 403.

Ce que chacun voit des Réservations est dans [secrecy.md](../secrecy.md#qui-voit-quoi).

### Accueil
- Par Groupe : chaque Personne et ses Listes partagées avec ce Groupe, la prochaine occasion en premier, puis celles sans date, par nom.
- Les Groupes des Personnes gérées qui ne sont pas les miens suivent, sous l'intitulé « Groupes de Papy ».
- Une Liste partagée avec deux de mes Groupes apparaît dans les deux. C'est la même.
- Moi-même, je n'apparais pas dans les Groupes : mes Listes sont dans « Mes listes ».
- Une Personne dont aucune Liste non archivée n'est partagée avec ce Groupe apparaît à la fin du Groupe, sous « Pas encore de liste ». C'est le même affichage qu'elle n'ait aucune Liste, ou seulement un Brouillon, une Liste archivée ou une Liste partagée avec un autre Groupe : l'accueil ne dit pas qu'une Liste cachée existe.
- Une Liste montre les images de ses premiers Souhaits qui en ont une, trois au plus, dans l'ordre de la Liste. Sans image, une icône de cadeau. Ni une Surprise ni une Réservation n'y change rien, pour personne.
- Le nombre de Souhaits peut être montré. Aucun compteur de Réservations : « 3 déjà pris » n'apparaît nulle part, pour personne.

### Vue neutre
Un Manager du Destinataire, ou tout membre qui voit la Liste, peut choisir « Vue neutre » dans `⋯` : la Liste apparaît sans aucun secret, pour être parcourue avec un enfant. Elle est calculée par le serveur (`?view=neutral`), reste neutre en passant d'un Souhait à l'autre, et ne propose aucune action de réservation. « Quitter la vue neutre » demande une confirmation, pour éviter un geste accidentel de l'enfant.

- L'entrée aussi demande une confirmation, qui dit ce qui va disparaître. Quand le Destinataire n'a pas de Compte, le bandeau de la Liste propose le raccourci.
- La Vue neutre sert à parcourir : ni modifier, ni ajouter, ni partager, ni supprimer, même pour un Manager. Les seules actions restantes sont la lecture et « Quitter ». Le serveur refuse aussi toute écriture d'une Liste ou d'un Souhait existants par un Manager (409), avec le message commun des actions de réservation, après le contrôle d'accès.
- Le Destinataire n'a pas de Vue neutre : avec ou sans `view`, sa page est la même.
- Toute adresse qui contient `view`, même avec une valeur inconnue ou vide, est neutre : une faute de frappe ne montre jamais de secret.
- Tous les liens de l'écran gardent la vue. Un navigateur entré en Vue neutre y reste, dans tous ses onglets : adresse tapée, prélecture, rechargement même partiel, « Précédent », « Suivant », nouvel onglet ou page introuvable ramènent à la version neutre. Seuls « Quitter la vue neutre » et la fin de la session l'en font sortir.
- **Le serveur le sait** : il garde l'état avec la session du Compte. Toute page neutre de la Liste ou d'un Souhait d'un autre l'active. Tant qu'il dure, l'adresse ordinaire d'une Liste ou d'un Souhait répond par une redirection vers sa version neutre, avant toute lecture d'un secret. Pour le Destinataire, il ne change rien.
- Seul compte l'ordre dans lequel le serveur traite les demandes, pas celui où ses réponses arrivent. Dans le doute, par exemple si la session vient d'être fermée, la vue est neutre.
- Le navigateur en tient une copie dans un cookie, pour la garde du `<head>` seulement ; elle ne contient aucune donnée et n'ouvre aucun droit. Absente, périmée ou effacée, elle est corrigée à la demande suivante, par une redirection vers la même adresse.
- « Quitter » est une action (`DELETE /neutral-view`), jamais une adresse : ni lien, ni « Précédent », ni réponse en retard ne fait sortir, et une page neutre reçue en retard ne fait pas rentrer. L'action est proposée sur la Liste et sur chaque Souhait. Se déconnecter fait aussi sortir ; après une session expirée ou fermée à distance, la connexion suivante commence en vue ordinaire.
- La Vue neutre dure autant que la session, même si aucune Liste n'est ouverte pendant des mois : elle ne finit jamais d'elle-même. Un navigateur fermé sans « Quitter » se rouvre en Vue neutre, « Quitter » visible. Un autre navigateur du même Compte n'est pas concerné.
- L'historique est vidé à chaque page neutre d'une Liste ou d'un Souhait ([secrecy.md](../secrecy.md#les-chemins-détournés)). L'entrée et la sortie remplacent la page au lieu d'en ajouter une.
- Une action de réservation en cours au moment d'entrer se termine sur le serveur, mais ni sa réponse ni son message n'affichent un secret dans une page neutre. Une action envoyée après l'entrée, même depuis un onglet resté en vue ordinaire, est refusée ([07](07-reservations.md#affichage)).
- Un autre onglet déjà ouvert en vue ordinaire garde son écran jusqu'à ce qu'il reprenne le focus, redevienne visible ou change de page : il passe alors en Vue neutre.

## Données
`lists`, `list_groups`.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| GET | `/` | `home` | `home` |
| GET | `/my-lists` | `my_lists.index` | `lists/mine` |
| POST | `/lists` | `lists.store` | — |
| GET | `/lists/:id` | `lists.show` | `lists/show` |
| PUT | `/lists/:id` | `lists.update` | — |
| DELETE | `/lists/:id` | `lists.destroy` | — |
| DELETE | `/neutral-view` | `neutral_view.destroy` | — |

`lists.update` enregistre ensemble le nom, la date et les Groupes.

## Critères d'acceptation
- **LST-1** À la création, les Groupes du Destinataire sont proposés tous cochés ; n'en garder aucun crée un Brouillon.
- **LST-2** Un Brouillon répond 404 à un membre du même Groupe et à un Admin, et s'ouvre pour le Destinataire et ses Managers.
- **LST-3** Une Liste partagée avec un Groupe s'ouvre pour ses membres et répond 404 aux autres Comptes, Admin compris.
- **LST-4** Partager avec un Groupe dont le Destinataire ne fait pas partie est refusé, même si le Manager qui agit en fait partie.
- **LST-5** Quand le Destinataire ou le lecteur sort du Groupe, la Liste n'est plus visible par ce chemin, à la requête suivante.
- **LST-6** Le Manager de P voit les Listes partagées avec les Groupes de P.
- **LST-7** Un membre qui tente de modifier ou de supprimer la Liste d'un autre reçoit 403, et 404 s'il ne la voit pas.
- **LST-8** L'accueil montre les Personnes par Groupe, les prochaines occasions d'abord, sans compteur de Réservations, et sans mes propres Listes.
- **LST-9** La Vue neutre d'une Liste et de ses Souhaits ne contient aucun secret et n'offre aucune action de réservation.
- **LST-10** Supprimer une Liste supprime Souhaits, Surprises et lien de partage ; le texte de confirmation est toujours le même.
- **LST-11** (e2e) Léa crée une Liste partagée avec Famille ; Paul, de Famille, la voit sur son accueil ; Zoé, d'un autre Groupe, ne la voit pas.
- **LST-12** Une Personne qui obtient un Compte retrouve dans « Mes listes » celles que ses Managers avaient créées pour elle.
- **LST-13** Les vignettes d'une Liste sont celles de ses trois premiers Souhaits avec image. Ajouter une Surprise avec image ou réserver un Souhait ne change ni leur choix ni leur ordre, pour aucun lecteur.
- **LST-14** Sur l'accueil d'un membre du Groupe, une Personne qui n'a qu'un Brouillon, une Liste archivée ou une Liste partagée avec un autre Groupe apparaît sous « Pas encore de liste », exactement comme une Personne qui n'a aucune Liste.
