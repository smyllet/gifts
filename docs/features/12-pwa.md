# 12 — Application installable

## Objectif
Ouvrir Gifts depuis l'écran d'accueil, comme une application. Sur iPhone, c'est aussi la condition du push.

## Règles métier
- Mêmes pages et même Compte. **Rien n'est consultable hors ligne.**
- **Manifest** servi par une route, car le nom vient de `APP_NAME`. `display: standalone`, `start_url` et `scope` : `/`. Icônes 192 et 512, et une 512 `maskable`, dessinées à partir de `assets/icon.svg`. Plus une `apple-touch-icon` de 180.
- **Service worker** écrit à la main, servi sur `/sw.js` avec `Cache-Control: no-cache`, enregistré partout sauf avec le serveur de développement. Les tests navigateur utilisent les fichiers construits, donc un vrai service worker. Son cache porte la version de l'application. Il ne contient **que** les fichiers `/assets/*` et la page hors ligne : jamais une page, une réponse Inertia ni une image de cadeau. Une nouvelle version remplace l'ancienne sans question.
- **Page hors ligne** : autonome, « Pas de connexion », bouton « Réessayer ».
- Une action qui échoue faute de réseau affiche « Pas de connexion. Réessaie dans un instant » et garde la saisie.
- **Aide à l'installation** : dans Moi, une carte explique comment ajouter l'application à l'écran d'accueil, selon le téléphone. Elle apparaît aussi une fois après la première connexion, et disparaît si l'on est déjà dans l'application installée. Sur iPhone, la session de l'application installée est distincte de Safari : on se reconnecte une fois avec sa passkey, et la carte le dit.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| GET | `/manifest.webmanifest` | `manifest.show` | — |
| GET | `/sw.js` | `service_worker.show` | — |
| GET | `/offline` | `offline.show` | Edge autonome |

## Critères d'acceptation
- **PWA-1** Le manifest répond sans session, avec le nom de l'instance, et chaque icône citée existe au bon format.
- **PWA-2** `/sw.js` répond sans session avec `no-cache`, et contient la version de l'application.
- **PWA-3** La page hors ligne ne charge aucun fichier externe.
- **PWA-4** (e2e) Après la visite de l'accueil, d'une Liste et d'un Souhait, le cache du navigateur ne contient que `/assets/*` et `/offline`.
- **PWA-5** (e2e) Réseau coupé, recharger affiche la page hors ligne ; envoyer un formulaire affiche le message et garde la saisie.

## Vérification manuelle (jalon 3)
Installation sur un vrai iPhone et un vrai Android : icône, plein écran, reconnexion, push.
