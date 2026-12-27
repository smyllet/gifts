# Architecture

Les conventions viennent d'AquaTracking. Ce document se suffit à lui-même : un agent n'a pas besoin d'accéder à cet autre dépôt.

## Stack
| Couche | Choix | Notes |
|---|---|---|
| Runtime | Node.js 26, pnpm | Versions dans `.node-version` et `packageManager` |
| Framework | AdonisJS 7, starter kit Inertia + Vue | [ADR 0001](adr/0001-monolithe-adonis-inertia-sqlite.md) |
| Rendu | Inertia 3, Vue 3, SSR activé | |
| Interface | Tailwind 4, shadcn-vue, icônes Lucide | Composants copiés dans `inertia/components/ui/` |
| Ordre par glisser | Événements `pointer` du navigateur | Aucun paquet. Toujours doublé de boutons « monter » et « descendre » |
| Base | SQLite via Lucid, client `better-sqlite3` | Version que Lucid teste (13.x) |
| Passkeys | `@simplewebauthn/server` et `@simplewebauthn/browser` | Aucun paquet Adonis officiel |
| Images | `@adonisjs/drive` (disque local), `sharp` | |
| Push | `web-push` (VAPID) | Il chiffre et signe (`generateRequestDetails`) ; la requête part par `LinkReader.post`, seul à contacter une adresse venue d'ailleurs |
| Lecture d'une page web | `cheerio` | [11](features/11-link-preview.md) |
| Tests serveur | Japa, client API, assertions Inertia | |
| Tests navigateur | Playwright, via `@japa/browser-client` | Passkeys par authentificateur virtuel (CDP, Chromium) |

Versions exactes fixées à la création du projet et suivies par `pnpm-lock.yaml`.

## Besoin → brique
On n'écrit pas ce que le framework fournit. Consulter ce tableau avant d'ajouter une abstraction.

| Besoin | Brique | Notes |
|---|---|---|
| Session | `@adonisjs/auth`, guard session sur `Account` | Pas de « se souvenir de moi » : la session est longue |
| Stockage des sessions | `@adonisjs/session`, store `database` | Permet de lister et de révoquer. Chaque session est étiquetée avec l'identifiant du Compte (`tag`, `tagged`). Store et étiquettes présents dans le paquet depuis la 8.4 : rien à écrire |
| Validation | VineJS, un validator par action | Messages en français. `nameField` dans `app/validators/name.ts` porte la règle commune pour les noms d’appareil, de Personne et de Groupe. Elle normalise en NFC, accepte 1 à 60 caractères Unicode après retrait des espaces aux extrémités, exige du texte visible et refuse les caractères de contrôle. Les accents, les émojis composés et les écritures de droite à gauche sont acceptés. |
| Autorisations | Policies Bouncer | 404 pour ce que l'Acteur n'a pas le droit de voir, 403 pour une action refusée sur ce qu'il voit |
| Réservations et Surprises | `SecrecyService` seulement | [secrecy.md](secrecy.md#garantie-dans-le-code) |
| Données vers les pages | Transformers | Jamais de modèle sérialisé brut |
| URLs | `urlFor`, routes nommées | Jamais d'URL en dur |
| Limitation de débit | `@adonisjs/limiter`, store `database` | Store `memory` en tests |
| Liens à usage unique | Jeton aléatoire, haché en base | `OneTimeLinkService` |
| Lien de partage | Jeton aléatoire, en clair en base | À recopier à tout moment : `app/services/share_links.ts` |
| Textes | `@adonisjs/i18n`, `resources/lang/fr/` | Français seul, mais aucun texte en dur |
| Protection des formulaires | `@adonisjs/shield` | CSRF, CSP avec nonce, HSTS |
| Créer une seule fois ce qu'un formulaire renvoie | `createOnce`, `app/services/sent_forms.ts` ; `useSendId` côté page | Le Souhait et la Surprise l'utilisent |
| Santé | `/health/live` | Répond 200, sans détail |
| Boutons, menus, panneaux, champs, confirmations brèves | shadcn-vue dans `inertia/components/ui/` | Règles dans [ui.md](ui.md#composants). La CSP de production n'est pas assouplie |
| Visiter une adresse choisie par quelqu'un | `LinkReader`, `app/services/link_reader.ts` | Seul chemin : tout y est contrôlé. Le résultat est analysé dans un `Worker` ([11](features/11-link-preview.md#sécurité)) |
| Avatar d'une Personne | `inertia/components/person_avatar.vue`, palette partagée avec le serveur | Une seule liste de couleurs et de formes pour le validator, l'attribution et l'affichage |
| PWA | Service worker écrit à la main | [12](features/12-pwa.md) |

Les actions qui revérifient la session en transaction prennent d’abord le verrou d’écriture SQLite. L’administration revalide ensuite le statut Admin avant de modifier des données.

## Organisation du code
Structure standard d'Adonis, fichiers créés avec `node ace make:*`.

```
app/
  controllers/       # un par ressource
  models/            # sauf Reservation et Surprise
  secrecy/           # reservation.ts, surprise.ts, secrecy_service.ts, viewer.ts
  services/          # opérations métier, sans HttpContext
  policies/
  transformers/
  validators/
  middleware/
  exceptions/        # une classe par erreur métier, code E_…
commands/            # admin:invite, admin:recover, db:backup, db:import, db:restore, maintenance:run
inertia/
  pages/  layouts/  components/ui/  components/  composables/
database/migrations/  database/factories/  database/seeders/demo_seeder.ts
resources/lang/fr/
tests/
  functional/<feature>/   # un dossier par spec
  secrecy/                # suite anti-spoil
  browser/                # parcours e2e
  helpers/
scripts/             # dev_environment.ts, check_criteria.ts, gates.ts, gates/
```

### Règles
- **Contrôleurs fins** : valider, autoriser, appeler un service, transformer, répondre.
- **Services** : toute règle métier. Ils reçoivent des données validées et l'Acteur, jamais le `HttpContext`. Pas de couche *repository*.
- **Un nom par concept** : celui du [glossaire](../GLOSSARY.md), traduit une fois pour toutes dans la [table des noms](data-model.md#noms-dans-le-code).
- **Erreurs métier** : exceptions nommées, traduites, affichées par une notification.
- **Dates** : UTC en base et dans le code. Affichage dans le fuseau de l'instance (`APP_TIMEZONE`, `Europe/Paris` par défaut). Une date d'occasion est un jour sans heure.
- **Pas de code mort** : ni dépendance, ni colonne, ni fichier sans usage.
- **Code, commits et noms de tests en anglais** ; docs et interface en français.

## SQLite
- À l'ouverture de chaque connexion : `foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout = 5000`, `synchronous = NORMAL`. Un test vérifie que les clés étrangères sont bien actives.
- **Une seule connexion** (pool de 1). Dans une transaction, toutes les requêtes doivent recevoir le client de la transaction : une requête lancée en dehors attendrait la connexion occupée, et la requête HTTP se bloquerait.
- Aucun appel réseau, traitement d'image ni envoi de push dans une transaction.
- Les conflits (deux personnes réservent en même temps) sont tranchés par une contrainte unique, pas par une lecture préalable. L'erreur de contrainte est traduite en erreur métier.
- Une erreur SQLite inattendue répond 500 et n'est journalisée que par son code et le nom de la route : son message contiendrait la requête et ses valeurs, donc peut-être un secret.
- Identifiants : UUID v7 en texte.
- Une migration fusionnée ne se modifie plus. Une migration qui recrée une table vérifie l'intégrité des clés étrangères à la fin, et compte les lignes des tables qui en dépendent : une suppression en cascade ne casse aucune clé. `dropColumn`, `alter` et `setNullable` de Knex recréent la table sans le dire ; sur une table référencée en cascade, employer `ALTER TABLE` en SQL brut. Chaque migration a un `down`.
- Le fichier est sur un disque local, jamais sur un partage réseau.

## Sessions et sécurité
- Cookie `HttpOnly`, `Secure` en production, `SameSite=Lax`. Session connectée de **180 jours**, prolongée à chaque usage. La session avant connexion est conservée 30 minutes dans un cookie chiffré et expirant côté serveur. Les options de passkey ne comptent pas dans les quotas de soumission et ne créent aucune session SQLite. Le défi en attente vit dans la session, un seul à la fois : en demander un autre le remplace. SQLite ne retient que les défis déjà utilisés, jusqu’à leur échéance de cinq minutes, pour refuser un ancien cookie. Seule une soumission acceptée par la limite de débit y écrit, et chaque écriture retire les lignes expirées.
- Toute écriture autorisée par la session d’un Compte appelle `accountSessionIsActive(trx, { accountId, sessionId })` dans sa transaction avant de modifier les données. Le contrôle vérifie que la session appartient toujours au Compte et qu’elle est encore valide au moment de l’écriture. Une requête qui s’appuie sur une session révoquée peut ainsi être refusée même si le guard avait déjà chargé le Compte.
- Toute réponse d'une page non publique : `Cache-Control: private, no-store`.
- `robots.txt` interdit tout, et chaque page porte `X-Robots-Tag: noindex, nofollow`.
- Liens externes : `rel="noopener noreferrer"`, et `Referrer-Policy: same-origin`.
- Session et Shield sont exécutés séparément par le routeur sur chaque route applicative, sauf la sonde de santé. AdonisJS écrit les modifications et messages temporaires de session après le traitement d’une erreur.
- CSP : ressources de la même origine et nonce sur les scripts. En développement, Vite utilise des styles injectés et son WebSocket local. Les images distantes sont copiées sur le serveur, jamais affichées depuis leur site.
- Historique Inertia chiffré partout, vidé à la déconnexion et à l’arrivée sur une page sans session. Une garde unique étend cette règle aux autres onglets : le script du `<head>` de `resources/views/inertia_layout.edge`. Elle est entière dans le HTML et active avant tout contenu, car n'importe quel autre fichier peut manquer. `inertia/account_history.ts` lui demande si une page peut s'afficher, puis lui signale celle que Vue vient d'afficher. Elle compare le prop `accountMarker` de chaque page au cookie `gifts-account-marker`, tous deux tirés de la session par `app/services/account_marker.ts`. Ce cookie n'ouvre aucun droit. Il a les attributs du cookie de session (`Secure` en production, `SameSite=Lax`, chemin `/`, 180 jours), sauf `HttpOnly` : les scripts le lisent.
- Vue neutre : `app/services/neutral_view.ts` garde l'état dans `sessions.neutral_entry`, toujours par une écriture ciblée, jamais dans les données de la session, qu'une demande lente réécrirait. `NeutralViewMiddleware` remet d'accord la copie du navigateur (cookie `gifts-neutral-view-<entrée>`, aux attributs du cookie de session sauf `HttpOnly`) avant de faire une page. Toute nouvelle page qui montre un secret lit tout dans `readPage(ctx, …)`, une seule transaction : `await strays(ctx, trx, person)` puis `toNeutral` avant le secret, et le rendu après elle. L'adresse d'une image y lit de même l'état et le droit, puis le fichier après elle. Toute action dont la réponse peut en montrer un refuse quand `await inNeutralView(ctx, trx)` est vrai. La même garde du `<head>` écarte les pages ordinaires faites avant l'entrée.
- Lien de partage : `app/services/share_answers.ts` garde la réponse de l'Invité dans une ligne de `sessions` à part, jamais dans ses données de session. Le lien, la réponse, le droit et le Secret sont lus dans une seule transaction, le rendu après. Trois sortes de cookies limités à l'adresse du lien l'accompagnent : `gifts-shared-visitor-<navigateur>` désigne le navigateur (`HttpOnly`), chacun dans son propre cookie pour que deux premières visites simultanées ne s'effacent pas ; `gifts-shared-view` nomme l'entrée affichable et vit autant que la réponse ; `gifts-shared-ended-<entrée>` dit qu'elle est finie. La page écrit aussi ce dernier, sans attendre le réseau, et le serveur le lit : il ne sait que cacher. Aucun n'ouvre de droit. La garde du `<head>` les compare au prop `revealed` de la page, une fois par seconde tant qu'elle est révélée. Elle la masque aussi à l'échéance : le prop `revealedFor` donne le temps qui reste selon le serveur, compté depuis l'envoi de la demande et non depuis l'arrivée de la page. Deux horloges le mesurent, et la première qui expire cache : `Date.now()` peut reculer, `performance.now()` peut s'arrêter pendant une mise en veille.
- Limites de débit, par adresse IP : connexion et liens à usage unique, 20 soumissions par 10 minutes, de façon indépendante pour la connexion et les liens. `GET /device/:token` et `POST /link/device/:token/options` partagent une limite distincte de 20 requêtes par IP en 10 minutes. Lien de partage : 60 pages ou réponses par minute (ses images ne comptent pas). Pré-remplissage : 30 par heure et par Compte. Lectures de liens et conversions de photos : 2 à la fois dans l'instance, 1 par Compte, dans la même file (`picturePlaces`, `app/services/reading_places.ts`). Le serveur retire lui-même, toutes les cinq minutes, les compteurs expirés depuis plus d’une heure.
- `TRUSTED_PROXIES` liste les adresses ou réseaux CIDR des proxys autorisés, séparés par des virgules. Adonis remonte la chaîne depuis la connexion directe jusqu’au premier relais non approuvé. Si la liste est vide, seule l’adresse de la connexion directe compte.

## Images
- Formats acceptés : JPEG, PNG, WebP. 15 Mo au plus par fichier.
- `sharp` les redresse, retire leurs métadonnées (dont la position GPS) et produit deux WebP : 1200 px et 400 px de côté au plus. L'original n'est pas gardé. Le nombre de pixels décodés est limité, et son cache est désactivé : il gardait en mémoire chaque image décodée.
- Une image ne change jamais : en choisir une autre crée un nouvel identifiant.
- Elle est servie par un contrôleur qui vérifie les droits ([06](features/06-wishes.md#images)).
- Seule `POST /images` lit le multipart. Le fichier est lu **en mémoire**, après le contrôle de la session et du CSRF : rien n'est écrit dans le dossier temporaire, quelle que soit l'issue. `multipart.autoProcess` reste vide dans `config/bodyparser.ts`, car AdonisJS y écrit le fichier avant ces contrôles et ne l'efface pas. Une nouvelle route qui attend un fichier reprend `readUpload`, sans changer cette configuration.
- Le type est lu dans les premiers octets, jamais dans le nom ni dans le type annoncé. Au-delà de 50 millions de pixels, l'image est refusée d'après son en-tête, avant décodage.
- `POST /images` accepte 60 envois par Compte en dix minutes (`throttleImages`), puis répond 429.
- Une photo prend de la mémoire dès le début de l'envoi et jusqu'à la fin de sa conversion. Il y en a 8 au plus pour toute l'application et 3 par Compte (`withPictureRoom`). Au-delà, la réponse est 429, avec un message.
- Une photo reçue en entier attend une place pour être convertie, dans la même file que les lectures de liens. Si le navigateur est parti entre-temps, elle n'est pas gardée.
- Une erreur du stockage est notée par ses codes seulement : son message contient l'emplacement du fichier.
- Les deux WebP sont écrits avant l'insertion de la ligne, hors transaction, et effacés si elle échoue.

## Entretien
`node ace maintenance:run` supprime, et rien d'autre :
- à leur expiration : les liens à usage unique, les défis utilisés, les liens `dev:login`, les sessions (leur abonnement push part avec elles), les traces d'envoi de formulaire et les compteurs de débit ;
- les notifications lues depuis plus de 90 jours ;
- les images que plus rien ne référence depuis 24 heures (`unreferenced_at`, ou date d'envoi si elle n'a jamais été rattachée).

Chaque lot y ajoute le nettoyage de ses propres tables. La commande est sans risque si on la relance. Le conteneur l'exécute au démarrage, puis le serveur l'exécute chaque jour (`runMaintenanceDaily`, lancé par `bin/server.ts`).

Pour les images, les lignes sont supprimées dans une transaction, puis les fichiers. Les 24 heures partent du premier passage qui constate l'absence de référence. Chaque passage retire aussi les fichiers de plus de 24 heures qui n'ont plus de ligne : une suppression ou un envoi interrompu se rattrape ainsi au passage suivant.

## Environnement
| Variable | Obligatoire | Rôle |
|---|---|---|
| `APP_KEY` | oui | Chiffrement et signatures |
| `APP_URL` | oui | Adresse publique, en `https` obligatoirement en production. Son nom d'hôte est l'identifiant des passkeys ([ADR 0003](adr/0003-passkeys-sans-mot-de-passe-ni-email.md)) |
| `APP_NAME` | non | Nom affiché (`Gifts`) |
| `APP_TIMEZONE` | non | Fuseau d'affichage (`Europe/Paris`) |
| `STORAGE_PATH` | non | Dossier de la base, des images et des sauvegardes (`storage/`) |
| `TRUSTED_PROXIES` | derrière un proxy | Adresses ou réseaux CIDR des proxys de confiance |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | pour le push | Les trois ou aucune : sans elles, le push est désactivé et l'interface n'en parle pas ; une seule ou une clé mal formée arrête le démarrage. Création : [déploiement](deployment.md#notifications-push) |
| `PORT`, `HOST`, `LOG_LEVEL` | non | Valeurs par défaut |

## Développement
- Aucun service externe, pas de Docker : SQLite est un fichier de chaque checkout, donc plusieurs worktrees ne se gênent pas.
- `pnpm dev:setup` crée `.env`, migre et charge les données de démo. Relançable sans risque, la commande conserve le fichier `.env` existant et refuse `NODE_ENV=production`. Git ignore les répertoires temporaires laissés par une interruption.
- **Données de démo** : des Personnes **inventées** seulement, qui couvrent chaque cas des specs (enfant sans Compte, Papy à deux Managers, Personne à un seul Manager, deux Groupes qui se recoupent, Réservations, Surprises, Souhait modifié après Réservation, Souhait reçu, occasion passée, Liste archivée).
- `pnpm dev:login <prénom>` affiche un lien à usage unique qui ouvre une session de ce Compte de démo. Le lien expire après dix minutes. Avec `pnpm dev:login Églantelle` on ouvre un Compte Admin de démo, avec `pnpm dev:login Orcelin` un Compte ordinaire. Le premier `pnpm dev:setup` affiche l’Invitation de Célestambre, sans la recréer lors des prochains lancements. Pour générer une autre Invitation et essayer l’ouverture d’un Compte avec une vraie passkey, lancer `node ace admin:invite "Prunelle-Saule"` et ouvrir l’Invitation dans un navigateur sans session.
- Vite refuse de servir le dossier de stockage. L’application et ses ressources de développement utilisent la même origine.
- Passkeys en local sur `http://localhost:3333` : `localhost` est accepté par les navigateurs sans HTTPS.

## Tests
- La suite navigateur exécute le build de production. Elle utilise un proxy HTTPS local sur `localhost` avec un certificat éphémère produit par OpenSSL. Chromium crée les passkeys avec son authentificateur virtuel.
- Pour toute opération asynchrone dont dépend le rendu serveur, utiliser `async setup` ou `onServerPrefetch`. Vue n’attend pas les promesses des watchers. L’instance Vue propre à chaque rendu collecte ses erreurs. Une erreur reçue avant la fin du rendu donne une réponse 500, et un rejet tardif ne quitte pas le processus.
- Chaque critère d'acceptation (dans `features/`, `secrecy.md` et `deployment.md`) a au moins un test dont le titre **commence** par son identifiant (`RSV-3 …`). Un critère marqué (e2e) est testé dans le navigateur (`tests/browser/`), les autres par un test fonctionnel, anti-spoil ou Docker (`tests/docker/`, exécuté par le job CI `docker` pour `DEP-4`).
- Les tests fonctionnels passent par HTTP, sur une vraie base SQLite, isolés par une transaction annulée. Un test de concurrence ou de migration vide la base à la place.
- L'horloge est figée quand une date compte. Aucun test n'accède à Internet : les pages lues par le pré-remplissage viennent d'un serveur local de test.
- Ce que la page **affiche** est vérifié sur le HTML rendu par le serveur, pas seulement sur les props.
- Suite navigateur : Chromium sur un build isolé démarré avec `NODE_ENV=production` et sa CSP. En L02, l’ossature est vérifiée à 360 × 640, 390 × 844 et 1280 × 800, avec texte agrandi à 200 %. Les pages de test copiées pour cette compilation restent dans une copie temporaire. Chaque parcours vérifie l'absence d'erreur dans la console et passe un contrôle d'accessibilité `axe` (aucun défaut sérieux).
- Pas d'attente fixe (`sleep`) ni de nouvel essai automatique pour faire passer un test instable : on le corrige.

## CI
GitHub Actions, sur chaque PR et sur `main` :
1. `lint` et `typecheck`, et les fichiers générés (`.adonisjs/`, `database/schema.ts`) sont à jour ;
2. `test` : suites `functional` et `secrecy` ;
3. `browser` : parcours e2e, captures d'écran jointes en cas d'échec ;
4. `criteria` : `scripts/check_criteria.ts` ;
5. `docker` : construction de l'image et démarrage réel (migrations, `/health/live`, page publique rendue par le serveur, fichiers `/assets/` servis).

La publication de l'image est décrite dans [deployment.md](deployment.md#publication). Actions épinglées par SHA, permissions minimales.

Le dépôt est public et `main` est protégée. Le [protocole](protocol.md) et `pnpm gates` interdisent en plus de fusionner une PR en échec. L'image Docker est publique, comme le dépôt.
