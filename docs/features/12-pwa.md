# 12 — Application installable

## Objectif
Ouvrir Gifts depuis l'écran d'accueil, comme une application. Sur iPhone, c'est aussi la condition du push.

## Règles métier
- Mêmes pages et même Compte. **Rien n'est consultable hors ligne.**
  - Cela vaut pour toute page demandée : ouverture, rechargement, lien. Dans un onglet déjà ouvert, « Précédent » et « Suivant » peuvent réafficher sans réseau une page déjà vue pendant la session, tirée de l'historique chiffré d'Inertia.
  - Se déconnecter et entrer en [Vue neutre](05-lists.md#vue-neutre) effacent cet historique dans l'onglet. Dans les autres onglets du navigateur, la garde du `<head>` refuse, même sans réseau, les pages de l'ancienne session et les pages ordinaires qui portent des Secrets.
  - Une session expirée ou fermée à distance n'est connue du navigateur qu'à sa [requête suivante](02-auth.md#session) : tant qu'il reste sans réseau, ces pages peuvent encore être réaffichées.
  - La page d'un [lien de partage](10-share-links.md) vide l'historique à chaque chargement. Sans réseau, la garde du `<head>` la remplace par la page hors ligne dès que son heure est passée ou qu'un autre onglet a caché les réservations.
- **Manifest** servi par une route, car le nom vient de `APP_NAME`. `display: standalone`, `start_url` et `scope` : `/`. Icônes 192 et 512, et une 512 `maskable`, dessinées à partir de `assets/icon.svg`. Plus une `apple-touch-icon` de 180.
- **Service worker** écrit à la main, servi sur `/sw.js` avec `Cache-Control: no-cache`, enregistré partout sauf avec le serveur de développement. Les tests navigateur utilisent les fichiers construits, donc un vrai service worker. Son cache porte la version de l'application. Il ne contient **que** les fichiers `/assets/*` et la page hors ligne : jamais une page, une réponse Inertia ni une image de cadeau. Une nouvelle version remplace l'ancienne sans question, supprime les caches de l'ancienne et ne recharge aucun onglet ouvert.
  - Il ne répond qu'aux `GET` de même origine : les pages, toujours demandées au réseau, et `/assets/*` sans paramètre. Tout le reste passe à côté de lui. Il ne garde ni erreur, ni redirection, ni adresse de page. L'adresse d'un lien de partage et son jeton ne figurent donc ni dans son cache, ni dans la page hors ligne, ni dans le manifest.
  - Le nom du cache réunit la version d'Inertia, qui change avec les fichiers construits, et une empreinte de la page hors ligne.
- Ces trois routes répondent sans lire ni ouvrir de session, et sans cookie.
- **Page hors ligne** : autonome, « Pas de connexion », bouton « Réessayer ». Elle prend la place de toute page demandée sans réseau, à la même adresse, y compris par « précédent » quand la garde du `<head>` recharge. Sa CSP n'autorise que son style et son script, par leur empreinte.
- Une action qui échoue faute de réseau affiche « Pas de connexion. Réessaie dans un instant » et garde la saisie. Le message est au même endroit que les autres erreurs de l'action ; pour un lien, il est en bas de l'écran. Une erreur du serveur garde son propre message.
  - « Saisir un code » garde le code même si l'application a été mise à jour depuis l'ouverture de la page : la page de saisie est rechargée, une fois le serveur joint, et renvoie seule le code. Pendant ce rechargement, et sur la page hors ligne si le réseau coupe à ce moment, le code n'est pas dans l'adresse ; « Réessayer » le reprend. Une fois le serveur joint, la page de l'appareil porte le code dans son adresse, comme quand on ouvre son lien. Quitter la page l'abandonne : il n'est plus envoyé, même en y revenant par son adresse ou par « Précédent ».
  - Un panneau n'affiche qu'un message d'échec à la fois, le dernier. Les refus de validation restent sous leurs champs.
  - Une photo que le réseau a empêché de partir est gardée : valider la renvoie d'abord, et rien n'est enregistré si elle ne part toujours pas. Si c'est alors le serveur qui la refuse, le formulaire s'arrête et le dit ; valider encore enregistre sans elle. « Retirer la photo » y renonce, et garde celle qui était déjà en place.
- **Aide à l'installation** : dans Moi, une carte explique comment ajouter l'application à l'écran d'accueil, selon le téléphone. Elle apparaît aussi une fois après la première connexion, sans revenir par « Précédent », et disparaît si l'on est déjà dans l'application installée. Sur iPhone, la session de l'application installée est distincte de Safari : on se reconnecte une fois avec sa passkey, et la carte le dit. Sur ordinateur, pas de carte. Un Invité n'en voit jamais, et ouvrir un lien de partage ne compte pas comme « déjà vue ». « Déjà vue » est retenu par le navigateur, dans le cookie `gifts-install-help`.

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
