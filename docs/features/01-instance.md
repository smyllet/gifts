# 01 — Instance et premier Admin

## Objectif
Démarrer une instance neuve et y faire entrer le premier Admin, sans page d'installation ouverte à tous.

## User stories
- En tant que responsable du serveur, je crée le premier Admin avec une commande.
- En tant que responsable du serveur, je retrouve l'accès si le seul Admin a perdu tous ses appareils.

## Règles métier
- **Aucune page d'installation.** Une instance sans Compte affiche la page de connexion, comme les autres.
- `node ace admin:invite "Prénom"` crée une Personne et une invitation qui donne les droits d'Admin, puis affiche le lien. Le nom suit la règle commune des noms visibles décrite dans [l’architecture](../architecture.md#besoin--brique). La commande marche aussi quand un Admin existe déjà : avoir accès au serveur, c'est avoir tous les droits.
- `node ace admin:recover` liste les Admins et affiche un lien de récupération pour celui qu'on choisit. `--person=<id>` évite la question. Dans le menu, les caractères de contrôle sont remplacés à l’affichage.
- Tous les liens créés par l'application (invitation, récupération, appareil, partage) sont construits avec `APP_URL`. **En production, elle doit être en `https`**, sinon le serveur refuse de démarrer, avec un message clair. `http://localhost` n'est accepté qu'en développement et en test.
- `GET /health/live` répond 200 sans session et sans détail.
- Une page inconnue affiche « Page introuvable » et un bouton vers l'accueil. Une erreur du serveur affiche « Un problème est survenu » sans détail technique. Les demandes JSON et Inertia reçoivent le même statut avec une réponse dans leur format.
- `GET /` mène à l'accueil si l'on est connecté, sinon à la connexion.

## Données
`people`, `accounts`, `one_time_links`.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| GET | `/health/live` | `health_checks.live` | — |
| GET | `/robots.txt` | fichier statique | — |

## Critères d'acceptation
- **INS-1** Sur une base vide, `admin:invite "Anna"` crée la Personne et affiche un lien qui, une fois utilisé, donne un Compte Admin.
- **INS-2** `admin:invite` sans nom, ou avec un nom de plus de 60 caractères, échoue avec un message et ne crée rien.
- **INS-3** `admin:recover --person=<id>` affiche un lien de récupération utilisable. Pour une Personne qui n'est pas Admin ou n'a pas de Compte, la commande échoue avec un message.
- **INS-4** Sur une base sans Compte, `/` mène à la connexion et aucune route ne permet de créer un Compte sans lien.
- **INS-5** `/health/live` répond 200 sans session, sans version ni état de la base.
- **INS-6** Une adresse inconnue répond 404 avec la page « Page introuvable » ; une erreur interne répond 500 sans trace ni message technique.
- **INS-7** Toute page porte `X-Robots-Tag: noindex, nofollow`, et `/robots.txt` interdit tout.
- **INS-8** À l'ouverture de la base, `foreign_keys` est actif et `journal_mode` vaut `wal`.
- **INS-9** En production, une `APP_URL` en `http` empêche le démarrage avec un message qui nomme la variable.
