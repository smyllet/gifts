# Déploiement

## Vue d'ensemble
Un conteneur Docker, derrière un reverse proxy qui fournit le HTTPS, avec **un volume** : `/app/storage` contient `db.sqlite3`, `images/` et `backups/`.

Seul l'utilisateur déploie. Un agent prépare l'image et la documentation, mais ne se connecte jamais au serveur.

## Avant la première installation
1. **Choisir le nom de domaine définitif.** Les passkeys y sont liées : le changer oblige tout le monde à passer par un lien de récupération.
2. Créer un jeton GitHub limité à `read:packages` et exécuter `docker login ghcr.io` sur le serveur : l'image est privée.
3. Générer `APP_KEY` (commande donnée dans l'exemple de configuration) et, pour les notifications push, les [clés VAPID](#notifications-push).

## L'image
- Multi-étapes, base `node:26-alpine` épinglée par digest, `linux/amd64`. Le code n'est pas modifiable par l'utilisateur du conteneur (`node`, non root) ; seul `/app/storage` l'est.
- Si `better-sqlite3` n'a pas de binaire prêt pour cette plateforme, il est compilé dans une étape de construction. Aucun outil de compilation dans l'image finale.
- L’image contient les migrations, sans seeder de démo. Les montages de test et la route `dev:login` sont absents.
- Démarrage : migrations, `maintenance:run`, puis serveur, qui relance l'entretien toutes les 24 heures tant qu'il tourne. Un arrêt (`SIGTERM`) laisse finir les requêtes en cours et ferme la base.
- `HEALTHCHECK` sur `/health/live`.
- Un seul conteneur à la fois sur un même volume : arrêter l'ancien avant de démarrer le nouveau.

Le dépôt fournit `compose.example.yml`, commenté.

## HTTPS et reverse proxy
Le proxy fournit HTTPS aux passkeys et aux cookies. L’exemple Compose exige `TRUSTED_PROXIES` avant le démarrage. En production, sans cette variable, l’application avertit que les limites de débit utilisent l’adresse de la connexion directe. Renseigner `TRUSTED_PROXIES` avec les adresses ou réseaux CIDR des seuls relais maîtrisés, séparés par des virgules. Utiliser l’adresse du pair telle qu’Adonis la voit dans le conteneur. Le proxy de bordure doit écraser `X-Forwarded-For` reçu du client, et le conteneur doit rester inaccessible directement depuis Internet. Laisser passer des corps de 16 Mo.

« Remplir depuis le lien » demande que le conteneur puisse interroger un DNS et sortir vers Internet en HTTPS (443). Sans cela, le bouton répond qu'il n'a pas pu lire la page, et le reste fonctionne.

Désactiver les journaux d’accès pour `/invitation/`, `/device` (y compris les requêtes avec un code), `/recovery/`, `/link/` et `/p/` et garder les traces de requête brutes désactivées. Le lien affiché par `admin:invite` est à remettre en privé à la Personne.

## Notifications push
Facultatives. Sans clés, tout le reste fonctionne et l'interface n'en parle pas.

1. Créer une paire de clés, une seule fois pour l'instance : `docker run --rm --entrypoint node_modules/.bin/web-push ghcr.io/smyllet/gifts:latest generate-vapid-keys`. Dans le dépôt : `pnpm exec web-push generate-vapid-keys`.
2. Renseigner `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `VAPID_SUBJECT`, une adresse où le service de push peut joindre le responsable de l'instance (`mailto:…` ou `https://…`). Les trois ou aucune.
3. Redémarrer. Chacun active ensuite le push sur son appareil, dans Moi ou dans Notifications.

La clé privée est un secret : la garder avec `APP_KEY`, hors du dépôt. Changer de clés rend muets les abonnements existants : chaque appareil doit désactiver puis réactiver le push.

Le conteneur doit pouvoir sortir en HTTPS (443) vers les services de push des navigateurs. L'activation ne vérifie que l'adresse, par le DNS : si seules les sorties HTTPS sont bloquées, elle réussit, et l'échec n'arrive qu'au premier envoi, dans le journal du serveur (« Unable to send a push »). Sans DNS, l'activation est refusée. Le reste de l'application fonctionne. Ces services voient qu'un message part vers un appareil, jamais son contenu, qui est chiffré et toujours le même.

## Premier Admin
`docker compose exec app node ace admin:invite "Prénom"` affiche le lien à ouvrir sur son téléphone ([01](features/01-instance.md)).
Pour un Compte Admin qui a perdu ses appareils, `docker compose exec app node ace admin:recover` propose le choix du Compte. Passe `--person=<id>` pour le choisir directement. Remets le lien de récupération en privé à la Personne.

## Sauvegarde et restauration
- `node ace db:backup` crée dans `backups/` une archive datée contenant une copie cohérente de la base (`VACUUM INTO`) et les images, vérifie l'intégrité de la copie, et garde les 14 dernières. À planifier chaque nuit, et à copier hors du serveur. Copier `db.sqlite3` à la main pendant que l'application tourne n'est pas une sauvegarde fiable.
- Restauration : arrêter le conteneur, remplacer la base et les images, supprimer les fichiers `-wal` et `-shm`, redémarrer.
- La procédure est essayée une fois avant l'arrivée des proches.

## Mise à jour
Sauvegarder, tirer la nouvelle image, redémarrer. Les migrations passent au démarrage. Revenir en arrière demande de restaurer la sauvegarde.

## Publication
Un tag `vX.Y.Z` égal à la version de `package.json` relance la CI, construit l'image, la démarre réellement, puis publie `ghcr.io/smyllet/gifts:X.Y.Z` et `latest`. L'image envoyée est celle qui a été construite et essayée, vérifiée par son empreinte. Une version publiée n'est jamais remplacée. Seul l'utilisateur pose un tag.

**L'image est publique, comme le dépôt** : chacun peut la télécharger sans compte. Elle ne contient ni secret ni donnée d'une instance.

**Un artefact n'est pas une version publiée.** L'image passe entre les jobs dans l'artefact `image` du workflow. Toute personne connectée à GitHub peut le télécharger dès la fin de la construction, avant la fin de la CI et de l'essai, et même s'ils échouent ensuite. N'installer que l'image de `ghcr.io`.

### Qui peut publier
**Tout droit d'écriture sur le dépôt vaut droit de publier.** Une personne qui peut pousser une branche peut y écrire son propre workflow et envoyer une image, sans tag et sans passer par les contrôles ci-dessous. Ne donner ce droit qu'à une personne à qui l'on confierait la publication.

La protection des tags évite les accidents : un tag posé, déplacé ou supprimé par erreur. Elle n'arrête pas une personne malveillante qui a le droit d'écriture. À régler une fois : dans le dépôt, Settings → Rules → Rulesets → *New tag ruleset*, actif, cible `v*`, avec *Restrict creations*, *Restrict updates* et *Restrict deletions*, et le seul administrateur du dépôt en contournement.

### Publier une version
1. Augmenter `version` dans `package.json` par une PR et la fusionner.
2. Relever le SHA du commit fusionné et attendre que la CI de `main` soit verte **sur ce SHA** :
   ```sh
   git fetch origin
   git log --oneline --no-abbrev-commit origin/main
   gh run list --workflow ci.yml --branch main --commit <SHA>
   ```
3. Poser le tag sur ce SHA, jamais sur `origin/main`, qui a pu avancer entre-temps :
   ```sh
   git tag vX.Y.Z <SHA>
   git push origin vX.Y.Z
   ```
4. Suivre « Publish image » dans l'onglet Actions. La version est publiée quand le job `publish` est vert.

### Après la première publication
Le workflow crée le paquet : rien à préparer. Le paquet est lié au dépôt et en reprend les droits, donc le workflow peut y écrire les versions suivantes. La documentation de GitHub se contredit sur sa visibilité : [héritée du dépôt](https://docs.github.com/en/packages/managing-github-packages-using-github-actions-workflows/publishing-and-installing-a-package-with-github-actions), ou [privée à la première publication](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility). La vérifier une fois :

1. Sans être connecté à `ghcr.io` : `docker logout ghcr.io`, puis `docker pull ghcr.io/smyllet/gifts:X.Y.Z`.
2. En cas de refus : page du paquet → *Package settings* → *Danger Zone* → *Change visibility* → *Public*. Ce choix est définitif : un paquet public ne redevient jamais privé.

### Ce qui est refusé
Rien n'est envoyé dans ces cas :
- tag qui commence par `v` sans avoir la forme `vX.Y.Z` (`v1.2`, `v1.2.3-rc.1`), ou différent de la version de `package.json`. Un tag sans `v` ne déclenche rien ;
- commit absent de `main` ;
- CI en échec, ou image qui ne démarre pas ;
- image reçue différente de l'image construite ;
- version déjà publiée ;
- tags du dépôt impossibles à lire, ou sans celui de la version ;
- réponse inattendue du registre. Seule une réponse qui dit que le paquet n'existe pas vaut première publication.

`latest` ne recule pas : il n'est déplacé que si la version est plus récente que toutes celles du registre **et** que tous les autres tags `vX.Y.Z` du dépôt, relus juste avant l'envoi. Les publications passent une par une.

Un tag plus récent compte donc même si sa version n'a jamais été publiée : tant qu'il existe, une version plus ancienne est envoyée sans déplacer `latest`. Si cette version ne doit plus sortir, supprimer son tag **avant** de publier l'autre. Ne jamais supprimer le tag d'une version publiée.

Après un refus dû au tag, supprimer le tag et en poser un juste. Après une panne, relancer le workflow. Si la version est partie mais pas `latest`, la relance est refusée : publier la version suivante, qui déplacera `latest`.

## Aide aux proches
La page d'invitation et la documentation expliquent comment ajouter l'application à l'écran d'accueil. Sur iPhone, c'est obligatoire pour recevoir des notifications.

## Critères d'acceptation
- **DEP-1** `db:backup` produit une archive dont la base passe `PRAGMA integrity_check` et contient les images ; remise en place, l'application retrouve ses données. La quinzième sauvegarde supprime la plus ancienne.
- **DEP-2** `maintenance:run` supprime exactement ce que décrit l'[architecture](architecture.md#entretien), et une seconde exécution ne change rien.
- **DEP-3** En production, la route de `dev:login` n'existe pas et la commande refuse de s'exécuter.
- **DEP-4** Dans la CI, l'image démarre sur un volume vide, puis redémarre sur le même volume sans perte, sous un utilisateur non root.

Sur une base de développement neuve, Moi affiche deux appareils fictifs pour Églantelle. Ouvre son Compte avec `pnpm dev:login Églantelle` puis utilise « Ajouter un appareil » pour enregistrer une vraie passkey locale.
