# Déploiement

## Vue d'ensemble
Un conteneur Docker, derrière un reverse proxy qui fournit le HTTPS, avec **un volume** : `/app/storage` contient `db.sqlite3`, `images/` et `backups/`.

Seul l'utilisateur déploie. Un agent prépare l'image et la documentation, mais ne se connecte jamais au serveur.

## Installer
Il faut un serveur Linux `amd64` avec Docker et Compose, un nom de domaine qui y mène, et les ports 80 et 443 ouverts vers le [reverse proxy](#https-et-reverse-proxy). Les commandes de cette page se lancent dans le dossier de `compose.yml`, ici `/opt/gifts`, avec les droits d'utiliser Docker.

1. **Choisir le nom de domaine définitif.** Les passkeys y sont liées : le changer oblige tout le monde à passer par un lien de récupération.
2. **Copier `compose.example.yml`** dans `/opt/gifts/compose.yml`.
3. **Écrire les réglages** dans `/opt/gifts/.env`, lisible par soi seul. `TRUSTED_PROXIES` reçoit sa vraie valeur à l'étape suivante :
   ```sh
   umask 077
   cat > .env <<EOF
   COMPOSE_PROJECT_NAME=gifts
   GIFTS_VERSION=latest
   APP_KEY=$(openssl rand -hex 32)
   APP_URL=https://cadeaux.example.org
   TRUSTED_PROXIES=127.0.0.1
   EOF
   ```
   Garder une copie de ce fichier hors du serveur, à part des sauvegardes.
4. **Indiquer le relais de confiance.** Un proxy installé sur le serveur arrive au conteneur par la passerelle du réseau de Compose. Créer ce réseau sans rien démarrer, puis lire son adresse et la mettre dans `TRUSTED_PROXIES` :
   ```sh
   docker compose up --no-start
   docker network inspect gifts_default --format '{{(index .IPAM.Config 0).Gateway}}'
   ```
   `docker compose down` supprime ce réseau, et l'adresse peut changer ensuite : employer `stop` et `up -d`.
5. **Démarrer, et vérifier** que la réponse est `{"status":"ok"}` :
   ```sh
   docker compose up -d
   curl --retry 10 --retry-all-errors http://127.0.0.1:3333/health/live
   ```
6. **Régler le [reverse proxy](#https-et-reverse-proxy)**, puis ouvrir l'adresse publique : la page de connexion s'affiche.
7. **Créer le [premier Admin](#premier-admin).**
8. **Planifier la [sauvegarde](#chaque-nuit)**, et essayer une [restauration](#restaurer) avant l'arrivée des proches.
9. Si on le souhaite, activer les [notifications push](#notifications-push).

## L'image
- Multi-étapes, base `node:26-alpine` épinglée par digest, `linux/amd64`. Le code n'est pas modifiable par l'utilisateur du conteneur (`node`, non root) ; seul `/app/storage` l'est.
- Si `better-sqlite3` n'a pas de binaire prêt pour cette plateforme, il est compilé dans une étape de construction. Aucun outil de compilation dans l'image finale.
- L’image contient les migrations, sans seeder de démo. Les montages de test et la route `dev:login` sont absents.
- Démarrage : refus si une [restauration](#restaurer) est restée inachevée, puis migrations, `maintenance:run`, puis serveur, qui relance l'entretien toutes les 24 heures tant qu'il tourne. Chacune de ces étapes refuse aussi de toucher aux données pendant une restauration, comme toute commande `node ace` qui s'en sert. Un arrêt (`SIGTERM`) laisse finir les requêtes en cours et ferme la base.
- `HEALTHCHECK` sur `/health/live`.
- Un seul conteneur à la fois sur un même volume : arrêter l'ancien avant de démarrer le nouveau.

Le dépôt fournit `compose.example.yml`, commenté.

## HTTPS et reverse proxy
Le proxy fournit HTTPS aux passkeys et aux cookies. L’exemple Compose exige `TRUSTED_PROXIES` avant le démarrage. En production, sans cette variable, l’application avertit que les limites de débit utilisent l’adresse de la connexion directe. Renseigner `TRUSTED_PROXIES` avec les adresses ou réseaux CIDR des seuls relais maîtrisés, séparés par des virgules : l’adresse du pair telle qu’Adonis la voit dans le conteneur ([étape 4](#installer)). Le proxy de bordure doit écraser `X-Forwarded-For` reçu du client, et le conteneur doit rester inaccessible directement depuis Internet. Laisser passer des corps de 16 Mo.

Exemple complet avec Caddy, qui obtient le certificat, écrase `X-Forwarded-For` et ne tient pas de journal d'accès. Ses journaux d'erreurs contiendraient les adresses demandées : ils sont coupés aussi.
```
{
	log default {
		exclude http.log.error http.handlers.reverse_proxy
	}
}

cadeaux.example.org {
	request_body {
		max_size 16MB
	}
	reverse_proxy 127.0.0.1:3333
}
```

« Remplir depuis le lien » demande que le conteneur puisse interroger un DNS et sortir vers Internet en HTTPS (443). Sans cela, le bouton répond « Page inaccessible », et le reste fonctionne.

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
`docker compose exec app node ace db:backup` crée `backups/gifts-<date UTC>.tar` dans le volume, pendant que l'application tourne : une copie cohérente de la base (`VACUUM INTO`), dont l'intégrité est vérifiée, et les images. Copier `db.sqlite3` à la main pendant que l'application tourne n'est pas une sauvegarde fiable.

- Les 14 dernières archives sont gardées. Tout autre fichier de `backups/` est laissé en place.
- Le nom d'une archive suit toujours celui des précédentes. Si l'horloge du serveur recule, la date du nom est celle de la dernière archive, une milliseconde plus tard, jusqu'à ce que l'heure la rattrape.
- En cas d'échec (disque plein, copie abîmée, image manquante), la commande l'explique et sort avec le code 1 : aucune archive n'apparaît, aucune ancienne n'est supprimée. Si une image manque, la reprendre dans une archive plus ancienne.
- Une fois l'archive en place, la sauvegarde est réussie. Si une ancienne archive ou un dossier de travail ne peut pas être supprimé, la commande affiche un avertissement et sort avec le code 0 ; la sauvegarde suivante réessaie.
- Une sauvegarde tuée en cours laisse un dossier `.partial-…`, que la première sauvegarde lancée au moins 12 heures après supprime.
- **L'archive contient tous les secrets**, qui réserve quoi compris, et les clés des sessions. Seul l'utilisateur du conteneur peut la lire et aucune adresse ne la sert. La copie hors du serveur demande la même protection : un support chiffré, ouvert au seul responsable de l'instance.

### Chaque nuit
`/opt/gifts/backup.sh` crée l'archive du jour et l'envoie sur une autre machine. Une archive n'entre dans `outgoing/` qu'une fois sortie entière du conteneur : si l'envoi échoue, elle repart la nuit suivante. Si le script s'arrête avant, l'archive reste dans le volume et n'est pas envoyée : la prendre à la main avec `docker compose cp`. Rien ne supprime les anciennes copies sur l'autre machine.
```sh
#!/bin/sh
set -eu
umask 077
cd /opt/gifts
said=$(docker compose exec -T app node ace db:backup)
echo "$said"
name=$(echo "$said" | sed -n 's/.*Backup created: backups\/\(gifts-[0-9TZ-]*\.tar\).*/\1/p')
test -n "$name"
rm -rf receiving
mkdir -p receiving outgoing
docker compose cp "app:/app/storage/backups/$name" receiving/
sync "receiving/$name"
mv "receiving/$name" outgoing/
rsync -a --remove-source-files outgoing/ sauvegarde@autre-machine.example.org:gifts/
```
Après `chmod 700 backup.sh`, l'ajouter par `crontab -e`. Cron envoie à `MAILTO` ce que la commande écrit : un message par nuit, dont l'absence se remarque.
```
MAILTO=responsable@example.org
15 3 * * * /opt/gifts/backup.sh
```

### Restaurer
Tout ce qui a été fait après la sauvegarde est perdu. Un appareil retiré ou un lien révoqué depuis redevient valable : le retirer à nouveau. `APP_KEY` et `APP_URL` restent les mêmes.

1. Choisir l'archive à restaurer : `docker compose run --rm -T --entrypoint ls app storage/backups`. Cette commande marche aussi quand l'application est arrêtée. L'étape 2 ne garde que les 14 dernières archives : si la plus ancienne est celle à restaurer, la copier d'abord ailleurs, par `docker compose cp app:/app/storage/backups/<archive> .`, puis la reprendre à l'étape 3.
2. Arrêter l'application, puis sauvegarder son état, et noter le nom de cette archive. L'application reste arrêtée jusqu'à l'étape 4, pour que rien ne s'ajoute après cette sauvegarde :
   ```sh
   docker compose stop app &&
     docker compose run --rm -T --entrypoint node app ace db:backup
   ```
   Pour renoncer avant l'étape 4 : `docker compose up -d`. Sur un serveur neuf, passer cette étape. Si l'application ne marche plus, l'essayer quand même ; si la sauvegarde échoue, continuer sans elle.
3. Pour reprendre une archive copiée ailleurs, y compris sur un serveur neuf installé jusqu'à l'étape 4 :
   ```sh
   archive=gifts-2026-01-31T02-15-00-000Z.tar
   docker compose run --rm -T --entrypoint node app ace db:import "$archive" < "$archive"
   ```
   Le fichier garde son nom d'origine. Il n'entre dans `backups/` qu'une fois reçu entier et vérifié, et ne remplace jamais une archive du même nom.
4. Restaurer, puis redémarrer :
   ```sh
   archive=gifts-2026-01-31T02-15-00-000Z.tar
   docker compose stop app &&
     docker compose run --rm -T --entrypoint node app ace db:restore "$archive" &&
     docker compose up -d
   ```
   La commande vérifie d'abord toute l'archive : base intègre, aucune image manquante, rien d'autre que ce que `db:backup` y met. Elle met ensuite de côté la base et les images actuelles, et les remplace. Si elle répond « Nothing restored » sans rien demander de plus, les données actuelles sont en place : `docker compose up -d` redémarre dessus. Si elle est tuée au milieu de l'échange, ou annonce que les données sont encore dans `storage/before-restore-…`, l'application refuse de démarrer : relancer la commande, qui remet d'abord ces données en place. Si elle répond « Do not start the application », rien n'empêche le démarrage, mais il ne faut pas démarrer : les données d'avant sont dans le dossier annoncé, et le problème de disque est à régler d'abord.
5. Vérifier l'application : se connecter, ouvrir une liste et ses images. Pour revenir en arrière, copier d'abord ailleurs l'archive notée la première fois, comme à l'étape 1 : la nouvelle sauvegarde peut la supprimer. Refaire ensuite l'étape 2, qui garde aussi ce qui a été fait depuis, puis l'étape 4 avec l'archive notée. Si elle n'est plus dans `backups/`, la reprendre d'abord à l'étape 3.
6. Une fois l'application vérifiée, et seulement alors, supprimer les données mises de côté, qui contiennent aussi des secrets : `docker compose exec app sh -c 'rm -r storage/before-restore-*'`. Si la sauvegarde de l'étape 2 a échoué, ce dossier est la seule copie des données d'avant : le garder.

## Mise à jour
1. Noter la version en place : `docker compose exec app node -p 'require("./package.json").version'`.
2. Télécharger la nouvelle image, arrêter l'application, sauvegarder avec la version en place, puis démarrer la nouvelle. Rien ne s'ajoute ainsi entre la sauvegarde et la mise à jour. Noter le nom de l'archive. Les migrations passent au démarrage.
   ```sh
   version=1.2.3
   GIFTS_VERSION=$version docker compose pull &&
     docker compose pull &&
     docker compose stop app &&
     GIFTS_VERSION=$version docker compose run --rm -T --entrypoint node app ace db:backup &&
     docker compose up -d
   docker compose logs --tail 50 app
   ```
   `version` est celle notée à l'étape 1. Si la sauvegarde échoue, l'application reste arrêtée : `GIFTS_VERSION=$version docker compose up -d` redémarre l'ancienne version.

**Revenir en arrière.** Une ancienne version ne sait pas lire une base déjà migrée : il faut aussi restaurer la sauvegarde faite à l'étape 2. Tout ce qui a été fait depuis la mise à jour est perdu.
1. Suivre les étapes 1 et 2 de [Restaurer](#restaurer), avec la nouvelle version encore en place. L'archive à restaurer est celle faite avant la mise à jour.
2. Mettre la version notée dans `GIFTS_VERSION` (`.env`), sans démarrer l'application.
3. Reprendre [Restaurer](#restaurer) à l'étape 4 avec l'archive faite avant la mise à jour, ou à l'étape 3 si l'étape 2 l'a supprimée de `backups/` : l'étape 4 démarre l'ancienne version sur ses données. Pour y renoncer, avant ou après, remettre aussi `GIFTS_VERSION` à sa valeur précédente.

Remettre `latest` avant la mise à jour suivante.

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

## En développement
Sur une base de développement neuve, Moi affiche deux appareils fictifs pour Églantelle. Ouvre son Compte avec `pnpm dev:login Églantelle` puis utilise « Ajouter un appareil » pour enregistrer une vraie passkey locale.
