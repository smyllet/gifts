# 02 — Connexion, appareils, récupération

## Objectif
Entrer avec son visage, son empreinte ou le code de son téléphone, et ne plus y penser ensuite.

## User stories
- Invitée, j'ouvre mon lien, je confirme mon visage, et je suis chez moi.
- Je reste connectée sur mon téléphone pendant des mois.
- J'ajoute mon ordinateur depuis mon téléphone.
- J'ai perdu mon téléphone : l'Admin me donne un lien et je retrouve tout.

## Règles métier
### Passkeys
- Identifiant de l'application (*RP ID*) : le nom d'hôte de `APP_URL`. Origine attendue : `APP_URL`.
- Passkey **découvrable** (`residentKey: required`) et **vérification de la personne exigée** (`userVerification: required`). Pas d'attestation.
- Le défi est aléatoire, gardé en session, valable 5 minutes et utilisé une seule fois, que la vérification réussisse ou non.
- La page de connexion a un seul bouton : « Se connecter ». Elle ne demande pas qui l'on est et ne dit jamais si une Personne existe.
- Échec ou annulation : un message simple, et on peut recommencer.
- Navigateur sans passkeys, ou navigateur intégré à une messagerie : « Ouvre ce lien dans Safari ou Chrome », avec un bouton pour copier l'adresse.

### Liens à usage unique
Règles communes aux trois sortes :

| Sorte | Créé par | Durée | Effet |
|---|---|---|---|
| Invitation | Admin ([03](03-admin.md)) ou commande | 30 jours | Crée le Compte de la Personne, avec sa première passkey |
| Récupération | Admin ou commande | 24 heures | Ajoute une passkey, **supprime toutes les autres** et ferme toutes les autres sessions |
| Appareil | Le Compte connecté, pour lui-même | 10 minutes | Ajoute une passkey |

- Jeton aléatoire d'au moins 128 bits, haché en base, montré une seule fois à sa création. Celui d'un lien d'appareil est un code de 10 caractères sans ambiguïté (ni `0`/`O`, ni `1`/`I`/`L`), pour pouvoir être recopié.
- **Ouvrir le lien ne le consomme pas** : les messageries visitent les liens pour en faire un aperçu. Il est consommé quand la passkey est enregistrée, dans la même transaction.
- Un lien inconnu, expiré, remplacé ou déjà utilisé affiche la même page : « Ce lien n'est plus valable », avec quoi faire ensuite.
- La page d'un lien salue la Personne par son nom. L'aperçu d'une messagerie ne contient que le nom de l'application.
- Si l'on est déjà connecté à un **autre** Compte, la page le dit (« Session ouverte au nom de Marie ») et demande de se déconnecter d'abord. Un Admin ne peut donc pas créer par erreur le Compte de quelqu'un sur son propre téléphone sans le voir.
- Enregistrer la passkey ouvre la session. Une récupération peut se faire depuis un appareil qui détient encore une ancienne passkey. Un lien d’appareil indique si la passkey présentée est déjà enregistrée sur ce Compte.

### Session
- Session connectée de 180 jours, prolongée à chaque usage. Identifiant de session renouvelé à la connexion.
- « Se déconnecter » ferme la session de l'appareil, retire son abonnement push et vide l'historique Inertia. Le navigateur sort aussi de la [Vue neutre](05-lists.md#vue-neutre).

Le serveur utilise le store SQLite de la session Adonis pour les Comptes connectés. Avant la connexion, la session dure 30 minutes et reste dans un cookie chiffré. Une page restée ouverte affiche un message si le formulaire a expiré. Chaque onglet vide son historique Inertia quand il arrive sur une page sans session. Aucun onglet n'affiche par « Précédent » ou « Suivant » une page du Compte précédent, même si une autre Personne s'est connectée entre-temps. Le serveur tire un repère aléatoire à chaque ouverture de session, sans lien avec l'identifiant de session ni avec le Compte. Il le pose dans un cookie que les scripts peuvent lire, dans la réponse même qui ouvre la session, et l'efface dans celle qui la ferme. Chaque page faite pour un Compte porte le repère de sa session. Un onglet n'affiche une page, reçue du serveur ou tirée de son historique, que si ce repère est celui du cookie ; il le vérifie aussi quand une visite se termine et quand il est restauré, revient au premier plan ou reprend le focus. Au moindre écart ou doute, il se masque, vide son historique et recharge la page depuis le serveur ; une page encore refusée après trois rechargements reste masquée. Ce contrôle vaut dès que le HTML arrive, même si un script de la page manque ou tarde, et porte sur la page réellement affichée, même après une visite abandonnée. Une requête sans le bon repère, par exemple celle d'une session ouverte avant une mise à jour, le reçoit dans une redirection vers la même adresse, jamais avec une page. Une session expirée ou révoquée à distance n'est connue du navigateur qu'à sa requête suivante, qui efface le repère. Les aperçus et demandes d’options des Invitations et liens de récupération restent hors du quota de soumissions. Les ouvertures et demandes d’options d’un lien d’appareil partagent une limite de 20 requêtes par IP en 10 minutes, en plus de la limite commune de soumission. Le code saisi accepte les minuscules et les espaces. La récupération révoque aussi le lien d’appareil encore en cours. La déconnexion renouvelle l’identifiant, ferme la session précédente et demande à Inertia d’effacer son historique. Le nettoyage des abonnements push sera appliqué lorsque les abonnements seront disponibles.

### Mes appareils (page Moi)
- Liste des passkeys : nom, date d'ajout, dernière utilisation. On peut les renommer. Le nom doit contenir au moins un caractère visible et ne doit pas contenir de caractères de contrôle.
- « Ajouter un appareil » affiche un QR code, l'adresse courte et le code.
- Retirer une passkey ferme toutes les autres sessions du Compte : on ne sait pas relier sûrement une session à un appareil, donc on ferme large. La dernière passkey ne peut pas être retirée.
- « Déconnecter mes autres appareils » ferme les autres sessions sans retirer de passkey.
- Retirer une passkey ou déconnecter les autres appareils conserve la session courante et révoque le lien d’appareil en cours dans la transaction qui ferme les autres sessions.

## Données
`accounts`, `passkeys`, `one_time_links`, `sessions`.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| GET | `/login` | `sessions.create` | `auth/login` |
| POST | `/login/options` | `sessions.options` | — |
| POST | `/login` | `sessions.store` | — |
| POST | `/logout` | `sessions.destroy` | — |
| GET | `/invitation/:token` | `invitations.show` | `auth/invitation` |
| GET | `/recovery/:token` | `recoveries.show` | `auth/recovery` |
| GET | `/device` | `devices.create` | `auth/device` (saisie du code) |
| GET | `/device/:token` | `devices.show` | `auth/device` |
| POST | `/link/:kind/:token/options` | `one_time_links.options` | — |
| POST | `/link/:kind/:token` | `one_time_links.accept` | — |
| GET | `/me` | `me.show` | `me/show` |
| POST | `/me/devices` | `me/devices.store` | — |
| PUT | `/me/devices/:id` | `me/devices.update` | — |
| DELETE | `/me/devices/:id` | `me/devices.destroy` | — |
| DELETE | `/me/sessions` | `me/sessions.destroy` | — |

## Critères d'acceptation
- **AUTH-1** (e2e) Ouvrir une invitation et enregistrer une passkey crée le Compte de la bonne Personne et la connecte.
- **AUTH-2** (e2e) Après déconnexion, « Se connecter » avec la passkey rouvre la session, sans rien saisir.
- **AUTH-3** Un défi expiré, déjà utilisé, ou venant d'une autre session est refusé. Une origine ou un RP ID différents sont refusés.
- **AUTH-4** Une réponse sans vérification de la personne est refusée.
- **AUTH-5** Ouvrir un lien (GET) plusieurs fois ne le consomme pas ; l'accepter le consomme, et une seconde acceptation est refusée. Deux acceptations simultanées ne créent qu'un Compte.
- **AUTH-6** Un lien inconnu, expiré, remplacé ou utilisé donne la même page et le même statut.
- **AUTH-7** Les durées de 30 jours, 24 heures et 10 minutes sont respectées, à la seconde près de part et d'autre.
- **AUTH-8** Accepter une récupération supprime les anciennes passkeys et ferme les autres sessions ; l'ancien appareil est renvoyé à la connexion à sa requête suivante.
- **AUTH-9** (e2e) Un lien d'appareil créé par un Compte connecté ajoute une passkey à ce même Compte sur un second navigateur ; la première continue de fonctionner.
- **AUTH-10** Connecté à un autre Compte, accepter un lien est refusé et ne consomme pas le lien.
- **AUTH-11** Retirer une passkey ferme les autres sessions ; retirer la dernière est refusé. On ne peut ni voir, ni renommer, ni retirer la passkey d'un autre (404).
- **AUTH-12** La session est prolongée par l'usage et expire après 180 jours sans usage.
- **AUTH-13** Les limites de débit de la connexion et des liens répondent 429 avec un message lisible.
- **AUTH-14** Toute route hors connexion, liens, partage, santé et fichiers publics renvoie à la connexion sans session, puis ramène à la page demandée. L'adresse de retour n'accepte qu'un chemin de l'application.
- **AUTH-15** Le jeton n'apparaît ni en base ni dans les journaux.
- **AUTH-16** (e2e) Après déconnexion, le bouton « précédent » n'affiche aucune page de l'application, dans aucun onglet.

La page de saisie du code et les pages et actions des liens à usage unique appliquent `Referrer-Policy: no-referrer`. Le serveur refuse le retour vers une adresse extérieure, y compris si ses séparateurs sont encodés.

## Vérification manuelle (jalon 1)
Sur un vrai iPhone et un vrai Android : invitation ouverte depuis WhatsApp, connexion, ajout d'un ordinateur par QR code, récupération.
