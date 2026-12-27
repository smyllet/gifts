# Le secret

Ce document l'emporte sur toutes les autres specs. En cas de contradiction, c'est lui qui a raison et l'autre qui est corrigée.

## Règle d'or
**Le serveur n'envoie jamais à quelqu'un une information sur une Réservation ou une Surprise dont il est le Destinataire, quel que soit le chemin.**

Masquer à l'écran ne suffit pas : l'information ne doit figurer ni dans le HTML, ni dans les props, ni dans une erreur, un compteur ou une notification.

## Vocabulaire de ce document
- **D** : le Destinataire, la Personne à qui appartient la Liste.
- **Acteur** : la Personne du Compte connecté.
- **Bénéficiaire de l'action** : la Personne au nom de qui l'Acteur réserve ou propose une Surprise. C'est lui-même, ou une Personne dont il est Manager.

## Qui voit quoi
Pour une Liste que l'on a le droit de voir ([règles de visibilité](features/05-lists.md#visibilité)) :

| Qui regarde | Souhaits | Réservations | Surprises |
|---|---|---|---|
| D, connecté, par n'importe quel chemin | oui | **rien** | **rien** |
| Manager de D | oui | état et nom | oui |
| Membre d'un Groupe où la Liste est partagée | oui | état et nom | oui |
| Manager d'un tel membre | oui | état et nom | oui |
| Vue neutre, quel que soit le lecteur | oui | **rien** | **rien** |
| Lien de partage, avant la réponse ou après « c'est moi » | oui | **rien** | **rien** |
| Lien de partage, après « ce n'est pas moi » | oui | « Déjà réservé », sans nom ni état | **rien** |
| Lien de partage, membre connecté sans autre accès à la Liste, et qui n'est pas D | oui | « Déjà réservé », sans nom ni état | **rien** |
| Admin | comme s'il n'était pas Admin | idem | idem |

La condition porte sur **l'Acteur**, jamais sur la Personne pour qui il agit : Marie, Manager de Papy, ne voit rien des secrets de ses propres Listes, même en agissant pour Papy.

## Qui peut réserver ou proposer une Surprise
Les deux conditions sont nécessaires :
1. le Bénéficiaire de l'action n'est pas D ;
2. l'Acteur n'est pas D.

La seconde crée un **angle mort** : si Marie est la seule Manager de Papy, personne ne peut enregistrer un cadeau de Papy pour Marie. L'application avertit quand une Personne sans Compte n'a qu'un Manager ([04](features/04-managers.md)).

## Les chemins détournés
| Chemin | Règle |
|---|---|
| Souhait réservé modifié, retiré ou marqué reçu par D | L'action se passe **exactement** comme pour un Souhait libre : même réponse, même message, même durée d'affichage. Aucun refus, aucun avertissement particulier |
| Texte de confirmation | Toujours le même, réservé ou non. « Si quelqu'un l'avait réservé, il sera prévenu » est permis parce qu'il s'affiche toujours |
| Dates de modification | Réserver ne modifie aucune colonne de la Liste, du Souhait ni de la Variante |
| Compteurs et totaux | Aucun compteur calculé avec des Réservations ou des Surprises n'est envoyé à D, même à zéro ou sous la forme « 3 masqués » |
| Ordre des Souhaits | Ne dépend jamais des Réservations |
| Identifiants | UUID partout, jamais de numéro qui se suit : un trou révélerait une Surprise |
| Ressource secrète appelée par D (URL d'une Surprise, d'une Réservation, de son image) | 404, identique à celle d'un identifiant qui n'existe pas. En Vue neutre, toute action sur une Surprise ou une Réservation reçoit le même 409, pour tout lecteur et tout identifiant, sans que celui-ci soit cherché |
| D, ou son Manager en son nom, essaie de réserver sur la Liste de D | 404, **avant** de regarder si le Souhait ou la Surprise est déjà réservé. En Vue neutre, réserver une Surprise reçoit le 409 de la ligne précédente ; proposer une Surprise ou réserver un Souhait garde ce 404 |
| Image d'un Souhait retiré par D | 404 pour D, même si elle est conservée pour la personne qui avait réservé |
| « Mes cadeaux » de Papy, lus par sa Manager Marie | Les cadeaux destinés à Marie n'y figurent pas, et rien ne signale leur absence |
| Notifications | Jamais créées pour D si elles portent sur un cadeau qui lui est destiné, même quand D est Manager de la personne qui offre |
| Notification push | Texte générique : ni nom, ni cadeau, ni Liste. Rien n'est envoyé à une session en Vue neutre |
| Nombre de notifications non lues | En Vue neutre, ni nombre ni indication de nouveauté, sur aucune page ([13](features/13-notifications.md#vue-neutre)) |
| Suppression d'une Personne, d'un Groupe, retrait d'un Manager | Le texte n'indique jamais « elle avait réservé quelque chose » |
| Lien copié dans une messagerie | L'aperçu ne contient que le nom de la Liste et celui de D |
| Historique du navigateur | Chiffré, et vidé à la déconnexion et par chaque page neutre d'une Liste ou d'un Souhait, donc dès l'entrée en Vue neutre (Inertia `encryptHistory` et `clearHistory`). Un navigateur en Vue neutre ne **reçoit** plus aucune page ordinaire d'une Liste ou d'un Souhait avant « Quitter » : le serveur le sait par sa session et n'en calcule pas. Une page ordinaire faite avant l'entrée (réponse en retard, historique, onglet voisin) n'est pas affichée ([Vue neutre](features/05-lists.md#vue-neutre)). Chaque page porte le repère de sa session : un onglet resté ouvert sous un autre Compte vide son historique avant de rien afficher, et n'affiche pas une réponse arrivée trop tard ([Session](features/02-auth.md#session)) |
| Image | Lisible par qui voit ce qui la porte. Celle d'une Surprise ou d'une copie passe par `SecrecyService` : 404 pour D, et pour tous en Vue neutre |
| Cache | Toutes les pages et les images protégées répondent `Cache-Control: private, no-store`. Le service worker ne garde que `/assets/*` et `/offline`, aucune page |
| Journaux du serveur | Ni titre, ni nom, ni contenu de Réservation ou de Surprise |

Les mesures de temps de réponse ne sont pas couvertes : elles relèvent de la triche volontaire.

## Garantie dans le code
Le secret ne repose pas sur l'attention de celui qui écrit une page.

- Les modèles `Reservation` et `Surprise` vivent dans `app/secrecy/`. **Aucun autre dossier du dépôt ne les importe**, sauf `tests/` ; les règles ESLint `no-restricted-imports`, `no-restricted-syntax` et `vue/no-restricted-syntax` le refusent, imports dynamiques, `require` et gabarits Vue compris. Un chemin calculé à l'exécution leur échappe : la relecture le contrôle. Les relations Lucid vers eux ne sont pas déclarées sur `Wish` ni `List`.
- Toute lecture passe par `SecrecyService`, qui reçoit obligatoirement un **lecteur** (`Viewer`) :
  - `{ kind: 'person', personId }` ;
  - `{ kind: 'guest', confirmedNotRecipient: boolean }`.

  Il n'existe aucune méthode de lecture sans lecteur.
- Un Invité n'a qu'une méthode, `takenWishes`. Elle rend des identifiants de Souhaits (`string[] | null`) : ce type ne laisse aucune place à un nom, un état, une Variante ou une Surprise. Un Souhait reçu n'y figure jamais.
- Pour une Liste, il rend `null` quand le lecteur n'a droit à rien. Le transformer envoie alors `secrets: null`, la même valeur pour D, pour la Vue neutre et pour l'Invité qui n'a pas répondu.
- Les actions de D qui touchent une Réservation (modifier, retirer, marquer reçu, supprimer la Liste) appellent `SecrecyService` dans leur transaction. Ces méthodes ne rendent **rien** (`Promise<void>`) : l'appelant ne peut donc pas laisser fuir une différence.
- Le contrôle d'accès et la lecture du Secret voient le **même état** de la base : une seule requête, ou une seule transaction, celle de l'appelant s'il en a une. Sinon un lecteur qui perd la Liste entre les deux recevrait ce qui a été réservé ou proposé ensuite. Une méthode de lecture qui ne sert qu'aux écritures exige une transaction par son type.
- Le contrôle du secret a lieu avant tout contrôle d'état (« déjà réservé », « archivée »).

## Suite anti-spoil
Dossier `tests/secrecy/`. Elle est une **porte de fusion** : voir le [protocole](protocol.md#portes-de-fusion).

### Principe : deux mondes
Chaque scénario est joué deux fois à partir de la même base, avec la même horloge. Quand D crée quelque chose, les identifiants, codes et jetons tirés pendant le scénario, ainsi que le repère de session, sont eux aussi les mêmes dans les deux mondes, et les bornes de chaque tirage sont comparées :
- **monde A** : aucun secret ;
- **monde B** : les mêmes données, plus des Réservations (réservé, acheté), des Surprises (libres, réservées) et les notifications correspondantes chez les autres, dont une non lue chez le membre qui demande la Vue neutre.

Les réponses reçues par D doivent être **identiques** : statut, en-têtes, corps. Seules les valeurs aléatoires par nature sont neutralisées avant la comparaison (jeton CSRF, nonce CSP, valeur des cookies `gifts-session` et `XSRF-TOKEN`, date, identifiant de requête). Le nom, la présence et les attributs des cookies restent comparés. Cette liste est fermée, dans un seul fichier (`tests/secrecy/neutralized_values.ts`) ; l'allonger demande une entrée au [journal des décisions](decisions.md) et un accord en relecture.

### Lecteurs essayés
1. D connecté ;
2. D connecté, Admin ;
3. D connecté, Manager de la personne qui a réservé (avec et sans Compte) ;
4. D connecté, ouvrant son propre lien de partage ;
5. Invité qui n'a pas répondu, puis qui a répondu « c'est moi » ;
6. un membre qui demande la Vue neutre.

### Couverture obligatoire des routes
`tests/secrecy/routes.ts` associe **chaque** route de l’application à un scénario ou à une exemption motivée. Une route sans nom, une route sans entrée, une entrée obsolète ou un motif d’exemption vide fait échouer la suite. Renseigner `scenario` avec le titre Japa exact et unique du test qui exerce la route dans la suite `secrecy`. À la fin de la suite, ce test doit avoir été exécuté avec succès. Ce registre existe depuis L02, avant la première Réservation. La relecture signale tout scénario remplacé par une exemption.

Pour une route qui écrit, le scénario exécute l'action de D dans les deux mondes, compare les réponses, puis relit toutes les pages de D et les compare aussi.

Un scénario doit avoir **réellement appelé** la route qu'il couvre : le serveur de test note les routes atteintes par chaque test, et la suite échoue si l'une manque. Chaque observation déclare aussi le **statut attendu**, avec la destination d'une redirection : deux erreurs identiques ne prouvent rien.

### Preuves que la suite détecte
- **Contrôle positif** : pour un autre membre, les réponses des deux mondes doivent être différentes.
- **Témoins** : dans le monde B, les noms, titres et notes secrets contiennent un texte reconnaissable (`CANARY-…`). Aucune réponse à D ne le contient ; celle d'un autre membre le contient.
- **Fuite volontaire** : une route de test qui laisse fuir un compteur doit faire échouer la comparaison.

## Critères d'acceptation
- **SEC-1** Chaque route nommée figure dans le registre avec un scénario ou une exemption motivée ; une route ajoutée sans entrée fait échouer la suite.
- **SEC-2** Pour chacun des lecteurs 1 à 4, toutes les routes de lecture donnent des réponses identiques dans les deux mondes.
- **SEC-3** Pour chaque route d'écriture accessible à D, la réponse et les pages relues ensuite sont identiques dans les deux mondes.
- **SEC-4** Pour les lecteurs 5 et 6, les réponses sont identiques dans les deux mondes.
- **SEC-5** Aucune réponse faite à D ne contient un témoin ; celle d'un autre membre le contient (contrôle positif).
- **SEC-6** La comparaison échoue sur une route de test qui laisse volontairement fuir un compteur.
- **SEC-7** Importer `Reservation` ou `Surprise` hors de `app/secrecy/` fait échouer le lint (test qui lance ESLint sur un fichier d'exemple).
- **SEC-8** (e2e) Pendant un parcours complet de D dans le navigateur (accueil, sa Liste, modification, retrait, notifications, recherche dans l'historique après déconnexion), aucune réponse réseau ni aucun texte affiché ne contient un témoin.
- **SEC-9** Les pages connectées et les pages de partage répondent avec `Cache-Control: private, no-store`.
