# Journal des décisions

Les choix faits **pendant le développement** que les specs ne tranchaient pas, et que l'on peut changer sans perte. Les choix structurants vont dans un [ADR](adr/). Quand une décision change une règle, la spec est corrigée dans la même PR : ce journal dit pourquoi, la spec dit quoi.

Quand décider seul et quand attendre : [protocole](protocol.md#question-imprévue).

Les plus récentes en haut. Une décision annulée reste, avec un renvoi vers celle qui la remplace.

```
## AAAA-MM-JJ — Titre (lot LNN, PR #N)
**Question.** Ce que la spec ne disait pas.
**Choix.** Ce qui a été fait.
**Autres possibilités.** Ce qui a été écarté, en une phrase.
**Pour revenir en arrière.** Ce qu'il faudrait changer.
```

## 2026-12-20 — Fermeture des accès et messages des appareils (lot L04, PR #9)

- Un retrait de passkey ou une déconnexion des autres appareils révoque aussi le lien d’appareil en cours. Les deux révocations sont atomiques et protègent le Compte lorsqu’un appareil égaré avait déjà demandé un code.
- Les écritures au nom d’un Compte revérifient dans leur transaction la session qui les autorise. Le lien d’appareil conserve la Personne qui l’a créé, y compris lors d’un remplacement.
- Une récupération peut enregistrer une nouvelle passkey sur un appareil qui détient encore l’ancienne. Pour un lien d’appareil, un authentificateur déjà enregistré reçoit un message dédié.
- La règle commune des noms conserve le texte Unicode visible. Le menu de récupération neutralise les caractères de contrôle des anciens noms à l’affichage.
- Les boîtes de dialogue placent le focus après le rendu de leur contenu. Les annonces restent montées et le retrait précise le nom de l’appareil. Les titres, les actions de déconnexion et les libellés du code ont une hiérarchie visuelle cohérente.

## 2026-12-20 — Présentation des appareils (lot L04)
**Question.** Comment présenter les appareils et leur ajout sur la page Moi ?
**Choix.** Les appareils sont classés par date d’ajout croissante. L’adresse courte mène à la saisie du code et le QR code ouvre directement le lien. Les actions secondaires et le QR code utilisent la boîte de dialogue native.
**Autres possibilités.** Une page supplémentaire pour chaque action ou le tri par dernière utilisation.
**Pour revenir en arrière.** Changer le tri, la présentation ou la destination du QR code sans modifier les liens stockés.

## 2026-12-20 — Sessions avant connexion et limites d’essais (lot L03, PR #7)
**Question.** Comment conserver la protection des formulaires et les défis à usage unique sans créer une session SQLite à chaque visite ?
**Choix.** Le store de session Adonis place les sessions anonymes dans un cookie chiffré de 30 minutes. À la connexion, le nouvel identifiant est associé au Compte dans SQLite et reste valable 180 jours. Seules les soumissions de connexion et d’acceptation comptent dans leur limite respective. Le défi en attente suit la session dans ce cookie : une demande d’options n’écrit rien dans SQLite et ne peut pas gêner un autre visiteur.
**Autres possibilités.** Garder chaque visite dans SQLite fixe une durée de rétention sans borne sur le nombre de lignes. Garder les défis en attente dans SQLite oblige à les plafonner, et un seul visiteur peut alors remplir le plafond et bloquer tous les autres. Stocker le défi uniquement dans le cookie empêche d’en garantir la consommation atomique.
**Pour revenir en arrière.** Remplacer le stockage des sessions anonymes ou des défis par une solution conservant la durée, la liaison à la session et la consommation atomique.

## 2026-12-20 — Défis atomiques et parcours local (lot L03, PR #7)
**Question.** Comment consommer un défi sous concurrence, essayer les passkeys sur le build et accéder aux Comptes de démo ?
**Choix.** Le défi est gardé dans la session. Avant la vérification, sa valeur est insérée dans `used_challenges`, dont elle est la clé : une seule requête y parvient, même si la réponse reçue est invalide. L’échéance est contrôlée après l’insertion, pour qu’un nettoyage simultané ne rouvre pas un défi expiré. Deux compteurs par IP couvrent respectivement les requêtes de connexion et celles des liens. Un proxy HTTPS éphémère sur `localhost` permet au navigateur de vérifier le domaine et l’origine sur le build. Les liens de démo expirent après dix minutes. Le seeder affiche une seule fois l’Invitation de la Personne de démo sans Compte. L’accueil présente les actions déjà disponibles.
**Autres possibilités.** Une suppression dans les seules données de session est enregistrée en fin de requête. Deux requêtes concurrentes peuvent alors lire le même défi. Un build servi en HTTP sur une IP ne permet pas de vérifier une passkey pour l’origine HTTPS configurée.
**Pour revenir en arrière.** Remplacer l’insertion SQL par un stockage de session qui garantit une consommation atomique, et garder un démarrage HTTPS avec un authentificateur de test équivalent.

## 2026-12-20 — Vérification de l’ossature compilée et couverture anti-spoil (lot L02, PR #5)
**Question.** Comment vérifier les erreurs de rendu et les en-têtes vus en production, ainsi que l’exécution des scénarios du registre ?
**Choix.** La suite navigateur compile et démarre une copie isolée de l’application. Elle y ajoute ses pages d’essai, dont les pannes de rendu. Le registre anti-spoil exige les résultats Japa de ses scénarios. La comparaison neutralise uniquement la valeur des deux cookies nommés dans la spec.
**Autres possibilités.** Un montage navigateur sur le serveur de développement laisse passer des écarts de rendu et de CSP. Vérifier la présence d’un titre dans le code ne prouve pas l’exécution du scénario.
**Pour revenir en arrière.** Remplacer la copie isolée par un autre démarrage de build de production et le suivi Japa par une preuve équivalente d’exécution.

## 2026-12-20 — Accueil sans session et ossature (lot L02)
**Question.** Quels éléments montrer avant l’arrivée de la connexion et des Listes ?
**Choix.** Garder l’accueil public au nom de l’instance. Employer la colonne étroite de la maquette d’invitation pour l’accueil et les erreurs. Tester l’en-tête et la navigation avec le composant Vue dans Chromium. Le registre motive les exemptions de l’accueil public et de la sonde de santé. Le seeder de démo est prêt à recevoir les premiers enregistrements à partir de L03.
**Autres possibilités.** Une galerie de composants exposée par une route publique aurait ajouté une page étrangère aux parcours.
**Pour revenir en arrière.** Remplacer l’accueil public avec la connexion de L03, puis utiliser la navigation dans les écrans connectés.

## 2026-12-20 — Formes contrôlées et rapports exhaustifs des suites (lot L01, PR #1)
**Question.** Comment préserver les contrôles de L01 quand L02 ajoute des suites et quand les lots suivants enrichissent les tests ?
**Choix.** Inventorier par AST les déclarations de tests et leurs corps, puis rapprocher les titres déclarés des rapports de chaque suite due. Comparer les réglages complets des suites et du workflow pendant L02. La dépendance de développement `yaml` lit le document GitHub Actions entier, y compris ses clés imbriquées et ses blocs de commandes. La stack ne fournit pas de lecteur YAML déjà déclaré. Pour garder le workflow extensible par ajout d'étapes, le contrôle du rapport navigateur relève du job `criteria`.
**Autres possibilités.** Comparer uniquement les commandes CI ou le nombre global de tests ferait perdre les détails qui distinguent un ajout légitime d'un contrôle modifié.
**Pour revenir en arrière.** Modifier le format admis ou la vérification des rapports dans une PR dédiée aux portes.

## 2026-12-20 — Découpage des portes, analyse par AST et protection par défaut des routes (lot L01, PR #1)
**Question.** Comment fermer les faux positifs et contournements relevés au deuxième aller-retour sur les portes (`scripts/gates.ts`), la liste des valeurs neutralisées (`docs/secrecy.md`) et la protection session/CSRF des routes ?
**Choix.**
- Découper `scripts/gates.ts` en modules dédiés sous `scripts/gates/` (`types.ts`, `roadmap.ts`, `reviews.ts`, `weakenings.ts`, `git_github.ts`), tous couverts par la vérification d'intégrité par rapport à `origin/main` (une référence `origin/main` absente échoue immédiatement).
- Remplacer les motifs de texte de la porte 5 par une analyse AST (`typescript` et `vue/compiler-sfc`) sur le code et les tests : vrais commentaires (y compris gabarits Vue), exemption limitée aux 3 fichiers générés du registre Tuyau et à leur seule directive Prettier (CI régénérant `.adonisjs/` depuis un dossier vide), conservation de tous les titres de tests actifs de la base, et appariement par chemin relatif exact pour les assouplissements.
- Restreindre les scripts de porte dans `package.json` aux commandes de contrôle (`lint`, `typecheck`, `test`, `check`, `check:criteria`, `gates` et leurs `pre`/`post`), autoriser l'ajout de suites/jobs pendant L02 tout en bloquant la modification de contrôles existants, et ajouter le régime de PR de scission dans le protocole.
- Fixer le nom du fichier des valeurs neutralisées à `tests/secrecy/neutralized_values.ts` dans `docs/secrecy.md` et vérifier aussi les renommages (`previousFilename`).
- Appliquer session et Shield par défaut à toutes les routes via `app/middleware/session_and_shield_middleware.ts` dans `router.use()`, en n'exemptant que `health_checks.live` (`/health/live`).
**Autres possibilités.** Conserver des expressions régulières sur les diffs bruts ou laisser chaque route opter pour `session`/`shield` : écarté car fragile face aux exemples de tests, aux gabarits Vue et aux oublis lors des lots suivants.
**Pour revenir en arrière.** Réunir les modules dans `scripts/gates.ts` ou modifier les règles dans une PR dédiée aux portes.

## 2026-12-19 — Rapports d'exécution Japa et format d'écartement d'un bloquant (lot L01, PR #1)
**Question.** Comment vérifier en CI que chaque critère dû a réellement été exécuté et réussi sans neutralisation, tout en gardant `pnpm check` utilisable localement sans Docker, et comment vérifier formellement l'écartement d'un bloquant ?
**Choix.** Un plugin Japa dans `tests/bootstrap.ts` écrit un rapport JSON par suite (`tmp/test-reports/<suite>.json`), téléversé comme artefact par les jobs `test` et `docker` (et `browser` à partir de L02), puis vérifié par `pnpm check:criteria --require-reports` dans le job `criteria`. Localement, `pnpm check` exécute `check:criteria` sans `--require-reports`, ce qui contrôle les rapports présents (`unit`, `functional`) sans exiger Docker. Pour R9, l'écartement d'un bloquant exige deux lignes vérifiables sur le même SHA : `Écartement : <ID> | SHA : <sha> | Raison : ...` et `Accord écartement : <ID> | SHA : <sha> | Relecteur : <fournisseur>`.
**Autres possibilités.** Analyser la sortie texte brute de Japa ou ajouter un champ obligatoire dans l'en-tête à 5 lignes des avis : écarté pour éviter de fragiliser le parseur d'avis ou de dépendre du formatage terminal.
**Pour revenir en arrière.** Remplacer le plugin Japa dans `tests/bootstrap.ts` et ajuster `scripts/check_criteria.ts` / `scripts/gates.ts`.

## 2026-12-19 — Vérification réelle de DEP-4 via la suite Japa `docker` (lot L01)
**Question.** Comment `scripts/check_criteria.ts` reconnaît-il honnêtement `DEP-4`, qui est vérifié par un démarrage réel de l'image Docker en CI ?
**Choix.** Ajouter une suite Japa `docker` (`tests/docker/container.spec.ts`) contenant un vrai test `DEP-4` qui démarre l'image sur un volume vide, vérifie l'utilisateur non root, les permissions, `/health/live`, le rendu SSR, `/assets/` et la persistance SQLite après redémarrage. `scripts/check_criteria.ts` accepte la suite `docker` pour les critères non-e2e, et le job CI `docker` exécute `pnpm test docker` sur l'image construite.
**Autres possibilités.** Un script shell isolé avec exemption dans `check_criteria.ts` : écarté pour éviter toute exemption dans la vérification des critères.
**Pour revenir en arrière.** Déplacer la vérification hors de Japa et adapter `scripts/check_criteria.ts`.

## 2026-12-19 — Porte 3 et job CI `browser` avant L02 (lot L01)
**Question.** La suite anti-spoil (`tests/secrecy/routes.ts`) et la suite navigateur (`tests/browser/`) arrivent en L02 : comment éviter qu'une porte ou un job passe à vide après L02 ?
**Choix.** Dans `scripts/gates.ts`, la porte 3 ne passe sans registre que tant que L02 n'est pas `fait` et que `tests/secrecy/routes.ts` n'existe pas ; dès que L02 passe à `fait` (ou que le fichier existe), elle exige un `tests/secrecy/routes.ts` non vide et le job CI `test` vert. De même, le job CI `browser` échoue automatiquement si L02 est marqué `fait` dans `docs/roadmap.md` sans que la suite navigateur soit branchée.
**Autres possibilités.** Laisser un job vide ou désactiver la porte 3 : écarté car cela risquerait de rester actif par oubli après L02.
**Pour revenir en arrière.** Remplacer la garde pré-L02 directement lors de L02 (dans la PR dédiée aux portes si nécessaire).

## 2026-12-19 — Chemins déclenchant l'avis `visuel` dans `scripts/gates.ts` (lot L01)
**Question.** Quels fichiers modifiés comptent comme un changement d'écran exigeant un avis `visuel` ?
**Choix.** Tout fichier sous `inertia/pages/`, `inertia/layouts/`, `inertia/components/` ou `inertia/css/`.
**Autres possibilités.** Tout le dossier `inertia/` (y compris les types et le client généré) : écarté pour éviter des faux positifs sur les changements purement techniques.
**Pour revenir en arrière.** Ajuster `SCREEN_FILE_PATTERNS` dans `scripts/gates.ts` via une PR dédiée aux portes.

## 2026-12-19 — Version `better-sqlite3` 13.x et driver de session `cookie` en L01 (lot L01)
**Question.** `docs/architecture.md` mentionnait `better-sqlite3` 12.x et le store de session `database`, alors qu'AdonisJS 7 / `@adonisjs/lucid` 22.5 teste `better-sqlite3` 13.2.0 et que la table `sessions` arrive en L03.
**Choix.** Utiliser `better-sqlite3` 13.2.0 (aligné avec Lucid 22.5) et le store `cookie` par défaut en L01 (`memory` en test) ; L03 introduira la migration `sessions` et basculera sur le store `database`.
**Autres possibilités.** Épingler `better-sqlite3` 12.x ou créer la table `sessions` dès L01 : écarté pour suivre Lucid 22.5 et ne pas créer de table inutilisée en L01.
**Pour revenir en arrière.** Basculer `SESSION_DRIVER=database` dès l'ajout de la migration `sessions` en L03.

## 2026-12-20 — Corrections des portes avant L02

- A42, A43 — La porte 2 affiche l’accord visible du propriétaire. Cet accord autorise les changements prévus par le protocole. Les contrôles de cohérence de la feuille de route et des critères restent obligatoires.
- A44, R26, A46 — La porte 4 indique le défaut d’ordre ou d’accord d’un écartement. Elle refuse les lignes de constat dont la gravité ou la clôture est mal formée.
- A45, R30 — L’analyse des déclarations vérifie aussi le premier niveau et les boucles qui enregistrent des tests. La porte 5 signale les changements de boucle et de hooks à la relecture.
- R27, R31, R34, A50 — Le protocole précise l’usage de Japa dans le navigateur, l’ajout des rapports de L02 dans les jobs existants, les avis dus pour une PR sans lot et la portée des assouplissements.

## L05 — Administration

- Depuis Moi, deux entrées, Personnes et Groupes, restent accessibles sur chacune des quatre pages d’administration. Les formulaires courts et les confirmations utilisent le même panneau natif que Moi.
- La recherche de noms proches ignore les accents, la casse et les espaces. Elle montre les correspondances liées à leurs fiches et les noms de leurs Groupes au moment de la création.
- La fiche affiche l’échéance dans le fuseau de l’instance. L’adresse émise reste dans le panneau jusqu’à sa fermeture. La fiche est relue après l’émission pour afficher l’état en attente.

## L06 — Choix d’un Manager

Les panneaux d’administration et de Moi réutilisent le sélecteur natif des Groupes. Dans Moi, le texte de confirmation apparaît dès qu’une Personne est sélectionnée. L’ajout, le retrait et le renoncement restent dans la page courante. Sur la fiche d’administration, l’avertissement reprend le texte commun de la spec et apparaît sous le titre « Managers ».

## 2026-12-20 — Jalon d'interface avant les Listes
**Question.** L'essai du jalon 1 a montré des écrans mal alignés et une navigation confuse. Faut-il corriger au fil des lots suivants ?
**Choix.** Un jalon 1 bis, L06a puis L06b, avant L07. Une maquette interactive de tous les écrans, téléphone et ordinateur, remplace les maquettes statiques. Les briques de shadcn-vue remplacent les composants écrits à la main. Les critères communs sont dans la spec 15, lue par `check_criteria`.
**Autres possibilités.** Corriger dans L07 : écarté, chaque lot aurait repris les défauts des briques. Un seul lot : écarté, la relecture aurait mêlé une refonte visuelle, une migration et des droits.
**Pour revenir en arrière.** Les anciennes maquettes sont dans l'historique Git, avant la PR de ce jalon.

## 2026-12-20 — Couleur et forme séparées
**Question.** Douze avatars couleur et forme liées suffisent-ils, et qui les choisit ?
**Choix.** Deux choix indépendants, soit 144 combinaisons. L'application attribue, chacun modifie le sien, un Admin ceux de tous. Les doublons sont permis sans avertissement. Framboise devient Abricot, et Tilleul et Sauge s'écartent, car ils se confondaient.
**Autres possibilités.** Interdire les doublons : écarté, le refus révélerait une Personne d'un autre Groupe.
**Pour revenir en arrière.** Déduire la forme de la couleur et retirer la colonne `shape`.

## L06a — Navigation et composants

- Les liens d’administration proviennent d’une liste construite côté serveur pour les Admins. Moi donne accès aux onglets sur téléphone et la barre latérale affiche les mêmes destinations sur ordinateur. Le retour depuis une fiche ouverte dans sa liste utilise l’historique Inertia pour retrouver le défilement.
- Le panneau shadcn-vue conserve un élément `dialog` natif. Il utilise sa modalité et son événement de fermeture pour effacer le lien d’appareil ou d’invitation, y compris si le navigateur ferme le panneau directement. La disposition est dans la feuille CSS de l’application.
- Les annonces de réussite restent dans une région montée avant l’action et disparaissent après cinq secondes. Elles sont affichées dans la section concernée pour laisser les actions accessibles. Le composant Sonner du registre produit des attributs de style au rendu serveur. La région de statut utilise la feuille CSS de l’application.
- Les fiches et Moi utilisent un fond neutre pour le nom. Le reste de la personnalisation attend L06b. Les sélecteurs existants sont conservés jusqu’à l’ajout multiple.

- La liste Personnes reçoit ses appartenances aux Groupes et les états d’accès depuis des requêtes groupées, sur l’index réservé aux Admins. Le bandeau de la fiche porte les badges et l’avertissement du Manager unique s’affiche juste dessous. Lorsque le dernier choix disparaît, le titre de la section prend le focus et sa région d’annonce reste montée.

## L06b — Avatars et ajouts multiples

- La migration attribue les combinaisons par ordre de création, avec l’identifiant pour départager. Les opérations natives de SQLite ajoutent, copient, retirent et renomment les colonnes sur place. Les Comptes, appartenances, Managers, appareils, sessions et liens conservent leurs lignes.
- Les nominations et les appartenances vérifient toute la sélection dans la transaction avant d’écrire. Dans Moi, une Personne hors des Groupes communs reste indiscernable d’un identifiant inconnu, y compris si un autre choix est refusé.
- L’ouverture d’un menu au clavier place le focus sur la première action à partir de la touche reçue par le bouton. Un mouvement de pointeur pendant le montage ne change pas cette destination.

## 2026-12-20 — Code d'ajout d'appareil et fermeture des accès
Le propriétaire a confirmé que retirer une passkey ou déconnecter les autres appareils annule aussi le code d'ajout en cours. Se déconnecter simplement ne l'annule pas.

## L07 — Listes, visibilité et accueil

- La règle « voir » et la règle « modifier » sont dans `app/services/lists.ts`. Toutes les routes des Listes, « Mes listes » et l'accueil les appellent. Une appartenance perdue ferme l'accès même si une ligne de partage subsistait.
- La spec classe les prochaines occasions, puis les Listes sans date. Les occasions passées viennent ensuite, la plus récente d'abord. Les Personnes d'un Groupe suivent l'ordre de leur première Liste, puis leur nom.
- L'année n'est écrite que si la date n'est ni dans l'année en cours ni dans les douze mois à venir.
- Une Liste archivée ne se modifie pas : le serveur répond 409 à ceux qui auraient le droit de la modifier. Elle peut être supprimée, rouverte, et ses Souhaits repris (L14).
- Seuls le Destinataire et ses Managers voient avec quels Groupes une Liste est partagée. Un autre lecteur apprendrait sinon l'existence d'un Groupe dont il ne fait pas partie.
- Le texte d'un Brouillon mentionne les Managers seulement s'il y en a. Un Manager lit « seuls Papy et ses Managers la voient ».
- Créer une Liste pour une Personne que l'on ne gère pas répond 404, que cette Personne existe ou non. Un Groupe refusé donne le même message, qu'il existe ou non.
- Retirer une Personne d'un Groupe supprime les partages de ses Listes avec ce Groupe dans la même transaction. L'y remettre ne les rétablit pas.
- La route de l'accueil garde son nom `home`, déjà employé par la connexion et les retours. Le tableau de la spec est aligné.

## L08 — Souhaits, variantes, ordre et images

- Le fichier envoyé est lu en mémoire, après le contrôle de la session et du CSRF. `multipart.autoProcess` d'AdonisJS écrivait un fichier temporaire avant ces contrôles et ne l'effaçait pas (A69). Aucun fichier temporaire n'est créé, même si l'envoi est interrompu.
- Une image sert à un seul emplacement et ne se redéplace pas, même entre un Souhait et sa Variante. Le premier rattachement pose `attached_at` dans la transaction : de deux rattachements simultanés, un seul réussit.
- Les images sans référence restent sur le disque jusqu'à l'entretien de L12, qui posera aussi `unreferenced_at`. Un arrêt brutal entre l'écriture des fichiers et l'insertion de la ligne peut laisser deux fichiers que rien ne sert.
- Une image dont le fichier manque répond 404 comme une image cachée. L'erreur est écrite dans le journal du serveur.
- `vue-draggable-plus`, prévu par la stack, n'est pas ajouté. Quelques gestionnaires `pointer` suffisent pour une liste d'un seul niveau. Au doigt, seule la poignée déplace une ligne, pour laisser le panneau défiler.
- « Changer l'ordre » n'apparaît qu'à partir de deux Souhaits. Un ordre qui ne contient pas exactement les Souhaits actuels répond 409, comme les autres conflits.
- Ajouter une première version en ouvre deux, et en retirer une de deux retire les deux : une Variante seule n'est pas un choix.
- « Préférée » est une case à cocher exclusive et non un bouton radio, pour pouvoir n'en préférer aucune.
- Le formulaire propose le lien et la photo de chaque Variante, comme la spec, alors que la maquette ne montre que le nom et le prix. Il ajoute aussi « Retirer la photo ».
- Quand toutes les Variantes ont le même prix, la fourchette devient « environ 30 € ».
- L'avertissement du Manager cite « Proposer une surprise », texte fixé par la spec, avant que ce bouton existe (L11).
- La démo reprend les photos libres de la maquette, dont l'origine et la licence sont dans `docs/mockups/README.md`.

## 2026-12-23 — Accords du propriétaire nommés (portes)

- Un accord nomme les identifiants touchés et chaque changement est couvert par une seule ligne. Un accord général laissait passer des changements que le propriétaire n'avait pas vus.
- Abandonner, fusionner, réécrire et déplacer demandent leur verbe. Un accord ordinaire sur un lot n'autorise ainsi jamais sa disparition.
- Les identifiants cités dans la raison ne comptent pas, et les plages ne sont pas lues : la ligne dit exactement ce qu'elle couvre.
- Une scission ne dispense d'accord que le lot scindé et ses nouveaux lots. Elle cachait sinon tout autre changement de la feuille de route.
- Un identifiant de question ou de constat en double est refusé, même dans une PR de suivi : un seul accord couvrirait deux sujets.
- Une ligne ajoutée sous une question ou un constat compte comme un changement de cette entrée : elle peut en renverser le sens. Pour la même raison, une nouvelle entrée doit avoir son identifiant.
- Une question ou un constat déplacé sous un autre titre ou une autre puce compte aussi comme un changement : le titre peut porter son échéance. L'ordre sous un même titre ne compte pas.
- L'ancien et le nouveau chemin d'un fichier renommé comptent tous les deux. Un simple renommage faisait sinon sortir une spec, un test ou une configuration du champ des portes.
- La liste des raisons creuses refuse trop plutôt que pas assez. Elle ne juge pas le sens : une raison bien formée mais fausse reste à voir par le propriétaire.
- Un critère d'un lot fait peut être réécrit, déplacé ou abandonné avec accord. La porte 5 demande toujours l'assouplissement recopié par le relecteur : l'accord dit ce que veut le propriétaire, l'avis dit que le texte a été relu.
- Une puce d'avis `- L02 …` ou `- v1 …` avec une gravité ou un emplacement reste refusée : elle ressemble trop à un constat mal formé.

## L09 — Réservations et secret

- `reservations.surprise_id` existe déjà avec son `CHECK` et son unicité, mais sans clé étrangère : la table `surprises` arrive en L11, qui l'ajoutera.
- Seul celui qui offre peut acheter, changer de version ou libérer. Les droits de ses Managers et d'un Admin arrivent en L10. En attendant, un lecteur de la Liste qui n'est pas l'auteur reçoit 403 ; le Destinataire, une Personne sans accès et un identifiant inconnu reçoivent le même 404.
- Tous les refus du Destinataire précèdent la validation et la lecture de l'état. Un corps mal formé lui répond donc 404, jamais 422.
- `ON CONFLICT DO NOTHING` sur `wish_id` tranche deux Réservations simultanées. Le gagnant est relu dans la même transaction pour nommer la Personne dans le message.
- Changer de version demande de voir encore le Souhait. Marquer acheté et libérer restent possibles sans cet accès.
- La copie garde toutes les Variantes. Une version retirée reste affichée à celui qui offre d'après cette copie.
- Un Souhait sans Variante se réserve en un clic, sans panneau. Avec des Variantes, aucune n'est cochée d'avance, même la « Préférée ».
- Les suppressions existantes (Souhait, Liste, Personne) appellent `SecrecyService` avant d'effacer. Ces méthodes ne rendent rien : l'appelant ne peut ni compter ni répondre autrement.
- La règle ordinaire des images passe d'abord. À défaut, celui qui offre lit les images de sa copie. Le Destinataire n'y a jamais droit, même s'il a envoyé l'image.
- Un Invité n'apprend rien avant les liens de partage de L13 : `SecrecyService` lui répond comme au Destinataire.
- Les pages reçoivent un seul prop `secrets`, `null` pour le Destinataire. Il contient aussi les textes des actions : une page de D ne porte même pas les mots « Réservé par ».
- Une erreur SQLite n'est journalisée que par son code et le nom de la route.
- Un scénario anti-spoil doit avoir appelé sa route et déclarer le statut de chaque réponse (A70, A72). Le serveur de test note les routes atteintes ; la liste des valeurs neutralisées ne change pas.
- Le script qui porte les données de la première page est retiré du HTML dès qu'Inertia l'a lu (A94).
- Après chaque réponse, même un refus 409, la page se recharge : quelqu'un a pu être plus rapide.
- Les écritures de D sont comparées sans remplacer aucun identifiant (R37, R38) : le test fixe les tirages (`tests/helpers/fixed_draws.ts`), l'application n'en sait rien. Un identifiant qui diffère d'un monde à l'autre fait donc échouer la comparaison. Un tirage dépend du rang de la requête : ce que l'instance écrit pour les autres dans le seul monde B ne décale pas la suite. Une valeur fixée cache les bornes de son tirage : elles sont notées et comparées à part, et tout écart fait échouer la comparaison (R43).
- La clé de l'historique Inertia est propre à chaque onglet : vider celle d'un onglet laisse les autres lisibles, et « Précédent » n'interroge pas le serveur (A100). Un repère posé par le navigateur, après coup, manquait une déconnexion dont la page suivante n'arrive pas, une réponse en retard et un stockage plein (R40, R41, R42). Le serveur l'émet donc lui-même, dans un cookie, et chaque page porte celui de sa session. Il ne l'envoie jamais avec une page : une réponse en retard rapporterait sinon à la fois la page et son repère. Se reconnecter avec le même Compte recharge aussi les autres onglets, une fois.
- Ce contrôle est une seule garde, dans le `<head>` de chaque page. Placée dans un fichier chargé à part, elle manquait dès qu'un seul script se perdait, alors que le HTML du serveur s'affichait déjà (A101). Elle ne retient comme page à l'écran que celle que Vue vient d'afficher : une page acceptée peut ne jamais l'être, si sa visite est abandonnée entre-temps (A102).
- Limites de ce repère : une page déjà affichée dans une fenêtre voisine y reste jusqu'à ce qu'on y revienne ; un onglet ouvert avant la mise à jour garde l'ancien mécanisme jusqu'à son rechargement ; un navigateur qui cache ce cookie aux scripts n'affiche aucune page connectée.
- La région d'annonce d'une Liste et d'un Souhait reste unique : seul son style en fait une notification flottante (V66). « Revenir à « Réservé » » part d'un menu qui se ferme ; l'attente s'affiche donc à la place du bouton « Je l'ai acheté » (V67).

## L10 — Réserver au nom de quelqu'un et Vue neutre

- Le serveur calcule les Personnes proposées (`giversFor`) et refait ce calcul dans la transaction. Une Personne non gérée et une Personne qui ne voit pas la Liste reçoivent le même refus 422.
- Un Manager qui nomme le Destinataire comme Bénéficiaire reçoit 404, avant l'état et avant la validation du reste du formulaire. Seul l'identifiant nommé est lu avant, et comparé à celui du Destinataire. Le test de RSV-3 attendait 422 : il suit maintenant la spec. Un Acteur qui ne gère pas le Destinataire garde la réponse faite pour une Personne inconnue.
- « Voir soi-même » compte le cas du Manager du Destinataire et celui du Groupe commun. Une Liste archivée ne propose donc plus que des Managers du Destinataire, et rien ne s'y réserve.
- Quand plusieurs Personnes sont proposées, aucune n'est cochée d'avance : le choix engage quelqu'un. Avec une seule, son nom est sur le bouton.
- Changer de Variante demande que la Personne qui offre voie encore elle-même la Liste, même si son Manager la voit par un autre chemin : la nouvelle copie lui révélerait des données récentes.
- Un Admin qui libère lit une confirmation sans « Personne n'est prévenu » : la spec prévoit de prévenir la Personne concernée, ce qui arrive en L17. D'ici là, rien à l'écran ne promet cette notification.
- Un Admin ne libère que la Réservation d'un Souhait qui existe encore (A105). Depuis une page périmée, il effacerait sinon la trace que garde celui qui offre. Il reçoit alors un 404, comme tout autre lecteur (R52, L11) ; le Destinataire reçoit toujours 404, avant comme après le retrait.
- La Vue neutre sert à parcourir : elle cache aussi modification, partage et suppression à un Manager. L'enfant qui tient l'appareil ne peut rien changer.
- Une adresse avec `view` est neutre quelle que soit sa valeur. Le Destinataire, lui, reçoit la même page avec ou sans `view`.
- La Vue neutre reste possible sur une Liste archivée, que seuls voient les Managers du Destinataire. La maquette ne la montrait pas ; la spec la donne à tout lecteur de la Liste.
- L'historique est vidé par chaque page neutre d'une Liste ou d'un Souhait, et non au retour à la vue ordinaire : c'est à l'entrée qu'il contient des secrets. À la sortie, il ne contient que des pages neutres.
- Vider l'historique ne suffit pas : une page neutre peut rester en arrière d'une page ordinaire rouverte par une adresse tapée. La Vue neutre est donc un état du navigateur, connu du serveur : tant qu'il dure, aucune page ordinaire d'une Liste ou d'un Souhait n'est calculée. Avant, l'onglet seul le retenait (`sessionStorage`) : la page ordinaire arrivait avec ses secrets, puis était cachée. Conséquence acceptée : la Vue neutre vaut pour tous les onglets.
- Cet état est gardé avec la session (`sessions.neutral_entry`), et non dans un cookie (R46, R47). Seul, le cookie avait sa propre durée : prolongé par les seules pages neutres, il expirait avant une session utilisée ailleurs. Et l'ordre d'arrivée des réponses le changeait : une page neutre encore en route pendant « Quitter » le reposait. L'entrée et la sortie sont chacune une seule écriture, sur une colonne que le store de session ne réécrit pas : une demande lente ne peut pas les annuler.
- Le cookie n'est plus qu'une copie, que la garde du `<head>` doit pouvoir lire pour refuser une page ordinaire faite avant l'entrée et reçue après, gardée dans l'historique ou affichée dans un onglet voisin. Son nom finit par l'identifiant de l'entrée (`gifts-neutral-view-<entrée>`) : une réponse en retard ne peut reposer ou effacer que la copie d'une entrée déjà finie. Le serveur corrige une copie fausse par une redirection vers la même adresse, si longue soit-elle, comme le repère du Compte (R50). La garde redemande donc la page à sa propre adresse, et laisse le serveur choisir la vue. La copie ne dit rien, et la perdre ou la forger ne donne aucun droit.
- Un cookie sans identifiant d'entrée est une copie fausse comme une autre : le serveur l'efface, et il ne fait ni entrer ni sortir. Ce format n'a existé que pendant l'écriture du lot L10, jamais dans une version publiée ; le reprendre réactivait la Vue neutre quand la réponse à « Quitter » se perdait (R49).
- Une adresse ordinaire est redirigée vers l'adresse neutre plutôt que calculée neutre sur place : l'écran, l'adresse et l'historique disent la même chose.
- Une page neutre rouverte après « Quitter » (« Précédent », onglet oublié) remet tout le navigateur en Vue neutre. L'erreur va dans le sens sûr, et « Quitter » reste à un geste.
- Les actions de réservation sont refusées en Vue neutre par un 409 unique (R48). Leurs réponses ordinaires nomment celui qui offre ou disent l'état : les refuser toutes de la même façon évite de trier. Le contrôle d'accès passe avant : agir sur une Liste ou un Souhait inconnus, invisibles ou destinés à l'Acteur garde son 404. Pour une Surprise ou une Réservation, c'est l'inverse depuis L11 (R51).
- Le message d'une action de réservation (« Noté comme acheté », « Papy vient de le réserver ») disparaît quand sa page devient neutre, par exemple parce qu'un autre onglet y est entré entre-temps. Seul le refus propre à la Vue neutre reste : il ne dit rien du Souhait.
- Une réponse déjà partie du serveur au moment d'entrer arrive quand même au navigateur, qui ne l'affiche pas. Rien ne peut la rappeler.
- Une réponse en retard d'une session fermée n'efface pas la copie. Se déconnecter et se connecter l'effacent, et une nouvelle session commence en vue ordinaire.
- Onglet resté blanc quand une réponse lente du Compte précédent arrive au retour (A103) : la garde recharge jusqu'à trois fois avant de laisser l'onglet masqué, au lieu d'une. Une page refusée n'est toujours jamais affichée, et la limite évite un rechargement sans fin.
- Quand le bouton qui a ouvert un panneau a disparu, le focus va au titre de la carte du Souhait, comme après une action directe (V71). S'il n'y a plus de carte, ou sur la page d'un Souhait, il va au contenu. À l'entrée en Vue neutre, il va à « Quitter la vue neutre » ; à la sortie, au menu de la Liste, ou au contenu sur un Souhait. Le contenu commence sous l'en-tête : l'y envoyer faisait défiler la page et cachait le bandeau.
- Sur téléphone, une Liste garde 8 rem sous son dernier Souhait, même sans notification (V70) : un espace qui apparaît et disparaît avec elle ferait bouger la page. Sur un Souhait, la marge de défilement dépasse la barre d'action (V72).
- Le bouton du bandeau passe sous le texte quand il lui laisserait moins d'environ sept lettres par ligne (V73) : à 360 px avec un texte à 200 %, les mots étaient coupés. La limite suit la taille du texte, donc rien ne change aux tailles ordinaires.
- `SEC-8` ne parcourt pas l'écran des notifications, qui arrive en L17 : ce lot devra l'ajouter au parcours.

## L11 — Surprises

- En Vue neutre, une action dont l'identifiant désigne une Surprise ou une Réservation est refusée avant de le chercher : même 409 pour tout identifiant, réel, disparu, inconnu, invisible, mal formé ou destiné à l'Acteur (R51). Un 404 à côté du 409 disait lesquels existent. SUR-2, RSV-7 et RSV-8, qui promettent 404 au Destinataire, se lisent hors Vue neutre ; dans les deux vues, il reçoit la réponse d'un identifiant inventé. Une Liste et un Souhait ne sont pas secrets : leur 404 passe toujours avant.
- Hors Vue neutre, les droits se lisent dans l'ordre : 404 pour le Destinataire et pour qui ne voit pas la Liste, 403 pour un lecteur qui ne peut pas agir, 409 sur une Liste archivée, puis le formulaire. Tout est relu dans la transaction.
- Un Manager du Destinataire qui n'est pas celui de l'auteur lit la Surprise comme les autres, et reçoit 403 s'il veut la changer.
- L'auteur qui a perdu l'accès à la Liste reçoit 404 : la page lui montrerait des données récentes, dont la Réservation. Même analogie qu'en L10 pour la Variante. Ses Managers qui voient la Liste gardent la main.
- « Je l'offre moi-même » engage la Personne au nom de qui la Surprise est proposée. Quand c'est une autre, la case porte son nom (« Lumine l'offre »).
- Avec plusieurs auteurs possibles, aucun n'est coché d'avance, comme en L10. La maquette cochait « Moi ». Avec un seul qui n'est pas soi, une phrase le nomme.
- Le retrait garde toujours la trace d'une Réservation, même quand celui qui retire est celui qui offre : la spec ne prévoit pas d'exception, et une trace en trop se supprime. Ensuite, seul celui qui offre et ses Managers y ont accès.
- Pour tous les autres, Admin compris, la trace d'un cadeau retiré répond le 404 d'un identifiant inconnu, et non plus 403 (R52) : le 403 disait qu'elle existe encore. RSV-7 décrit un cadeau encore sur la Liste ; `SecrecyService.reservation` applique la règle pour toutes les routes.
- Un lecteur qui perd la Liste pendant la lecture d'une Surprise reçoit 404, et non une erreur (R53).
- Chaque lecture de Secret de `SecrecyService` contrôle l'accès et lit dans le même état de la base (R53) : `forList`, `surprises` et `surprise` ouvrent une transaction courte, ou un point de sauvegarde dans celle de l'appelant ; `showsImage` contrôle le droit dans chaque requête ; `openList`, `reservation`, `giftable` et `giftableSurprise` exigent une transaction. La règle est dans le service, et non dans chaque page. Une page entière n'est pas une transaction : elle peut réunir des lectures faites à des instants différents, chacune avec le droit de cet instant. La connexion étant unique, une écriture attend la fin de la lecture.
- Le 404 au Manager qui réserve une Surprise au nom du Destinataire vaut hors Vue neutre ; pour proposer, il vaut dans les deux vues (R55).
- L'image d'une Surprise se lit par les lecteurs de la Liste sauf le Destinataire, et, une fois la Surprise retirée, par celui qui offre. Le Destinataire reçoit 404 dans tous les cas, même Admin ou Manager de l'auteur. `SecrecyService.showsImage` répond pour les deux.
- Une image envoyée et refusée au Destinataire reste une image jamais rattachée : elle suit le nettoyage prévu pour toutes, sans règle à part.
- Une Surprise n'a pas de page neutre : son adresse répond 404 dès que la page est neutre ou que le navigateur est en Vue neutre. Rediriger vers la Liste aurait dit qu'il y avait quelque chose à cette adresse.
- En Vue neutre, une image que seul un secret fait voir (Surprise, copie d'une Réservation) répond 404 : son adresse, gardée par un onglet ou l'historique, la montrerait sinon à côté du Destinataire.
- Une page de Surprise restée ouverte dans un onglet voisin suit l'entrée en Vue neutre par la garde du `<head>`, comme celle d'un Souhait. Si le retrait d'une Surprise se termine après cette entrée, son message n'est pas affiché.
- La section reste sur une Liste archivée s'il y a des Surprises, sans action : les Managers du Destinataire voient déjà les Réservations de cette Liste. La maquette la retirait.
- La confirmation de suppression d'une Liste ne parle pas des Surprises : le Destinataire la lit aussi.
- La migration refait la table `reservations`, seule façon d'y ajouter une clé étrangère avec SQLite. En sens inverse, une Surprise réservée devient une trace de cadeau retiré.
- `Surprise` est un type et non un modèle Lucid : aucune lecture n'en a besoin, et rien ne peut l'interroger hors de `SecrecyService`.
- Après un échec d'envoi sans champ en cause, le focus d'un panneau va au message d'erreur et non au bouton : dans un formulaire plus haut que l'écran, le bouton laissait le message hors de vue (V74). C'est l'usage déjà suivi pour la confirmation par l'appareil.
- La marge de défilement des cartes vaut aussi pour « Proposer une surprise », que la navigation du téléphone couvrait (V75).
- Dans tout panneau, l'élément qui reçoit le focus au clavier est amené à la vue : la boucle de Tab de reka-ui le donne sans faire défiler (V76). Un clic ne fait rien défiler.
- À partir de 768 px, le texte du bandeau de Vue neutre ne réclame plus que sa propre largeur : la règle de V73 envoyait sinon « Quitter » à la ligne sur ordinateur (V77).

## L12 — Mes cadeaux

- En Vue neutre, « Mes cadeaux » est fermé dans tout le navigateur : un seul écran, le même avec ou sans cadeau, qui propose « Quitter la vue neutre ». Garder la page accessible aurait montré des secrets sur l'appareil qu'on vient de prêter.
- L'accès à la Liste demande que celui qui offre la voie lui-même, et que l'Acteur la voie aussi. Un Manager qui voit la Liste ne rend pas son accès à la Personne gérée ; une Personne gérée ne donne pas à son Manager l'état actuel d'une Liste qu'il ne voit pas.
- Sans accès, la page ne donne ni lien vers la Liste, ni identifiant de la Variante : sa disparition aurait dit que la Liste a changé. Le nom, la couleur et la forme du Destinataire sont les actuels avec accès à la Liste, ceux de la copie sinon, même si l'Acteur voit encore cette Personne ailleurs. La copie garde donc aussi la couleur et la forme, sans migration ; une ancienne copie qui ne les a pas montre un avatar neutre. « J'ai vu » les met à jour avec le nom ; aucun des trois n'est un changement à signaler ni n'entre dans l'empreinte.
- Le Destinataire est lu sur la Réservation, jamais sur la Liste : c'est ce qui tient GFT-6 après une suppression. Le Manager destinataire reçoit le même 404 que pour un identifiant inconnu, et aucun groupe ni onglet ne change.
- Un cadeau reçu ou d'une Liste archivée va dans Passés sans être comparé : il n'y a plus rien à décider. Supprimer une Liste archivée le ramène dans À offrir, en retrait signalé, puisque la spec demande alors une réponse.
- La carte montre la copie jusqu'à « J'ai vu », avec l'avant et l'après. Le nom de la Liste et la date sont toujours les actuels, si l'accès le permet.
- Le total additionne des centimes entiers. Un prix absent n'est pas compté, et sans aucun prix il n'y a pas de total : afficher zéro serait faux.
- « J'ai vu » envoie une empreinte de l'état affiché. Si elle ne correspond plus, la réponse est 409 et la copie reste. Répondre deux fois à un retrait garde la première date.
- Après une réponse ou un panneau, si le bouton utilisé a disparu, le focus va au titre du cadeau : celui de sa carte, ou celui de la page d'un cadeau. Un panneau attend pour cela la page rechargée. En quittant la Vue neutre de « Mes cadeaux », il va au contenu : le bandeau et son bouton n'existent plus.
- « Je garde l'ancienne » n'accepte que la perte de la Variante, et seulement pour un cadeau acheté. Les autres changements restent signalés. Repasser à Réservé fait revenir l'alerte : la raison de garder l'ancienne a disparu. Sans autre Variante, un cadeau seulement réservé montre l'alerte sans bouton, et son aide dit d'indiquer l'achat pour pouvoir garder l'ancienne.
- La copie garde l'identifiant de chaque Variante : un renommage se lit comme un changement, et non comme un retrait suivi d'un ajout. Les copies faites avant ce lot n'ont pas d'identifiant : leurs Variantes sont appariées une à une, d'abord celles où tout est identique, puis par le nom. Aucune version n'a été publiée : ni migration, ni autre compatibilité.
- L'auteur d'une Surprise qui l'offre lui-même voit aussi l'alerte quand il la modifie : une exception demanderait de retenir qui a modifié.
- La maquette groupe par Liste ; la spec, qui l'emporte, par Destinataire. Le nom de la Liste est sur chaque carte.
- `acknowledged_at` existait depuis la migration de L09 : ce lot n'en ajoute aucune.
- L'entretien compte les 24 heures depuis le premier passage qui constate l'absence de référence, ou depuis l'envoi si l'image n'a jamais été rattachée. Une image peut donc rester jusqu'à deux jours. Il passe au démarrage du conteneur, puis toutes les 24 heures dans le serveur : la commande n'était jusque-là lancée qu'au démarrage.
- La ligne d'une image est supprimée avant ses fichiers, dans une transaction qui prend le verrou d'écriture avant de lire. Un rattachement arrive donc avant, et l'image est gardée, ou après, et il est refusé comme une image inconnue. Un fichier resté sans ligne est retiré au passage suivant.
- `POST /images` accepte 60 envois par Compte en dix minutes (A98). C'est plus qu'une longue Liste remplie d'un coup. Le refus est celui du framework et ne dépend que des envois du Compte.
- Supprimer une Personne tire un repère au hasard et l'écrit sur toutes les copies qui lui étaient destinées (`recipientGone`). Il garde ses cadeaux ensemble et les sépare de ceux d'un homonyme, que rien d'autre ne distingue une fois `recipient_person_id` vidé. Il ne désigne personne et n'est jamais envoyé à une page. Garder l'identifiant de la Personne aurait suffi, mais aurait laissé une trace d'elle.
- Retirer une Surprise écrit `surprise: true` dans la copie, même si la Réservation date de L11.
- « Voir le souhait » suit la règle de lecture de la page visée, plus stricte que celle de « Mes cadeaux » pour une Liste archivée.
- Les pages d'une Liste, d'un Souhait, d'une Surprise et de « Mes cadeaux » lisent l'état de la Vue neutre et les Secrets dans une même transaction (`readPage`), et font le rendu après. Une entrée en Vue neutre arrive donc avant la page, qui est neutre, ou après, et rien de plus récent n'y figure. Une page neutre prend le verrou d'écriture dès le début, car elle peut noter l'entrée. L'image d'un Secret suit la même règle, car une page ordinaire déjà affichée peut avoir donné son adresse : l'état de la Vue neutre et le droit sont lus ensemble, puis le fichier, une fois la transaction finie.
- « Mes cadeaux » et la page d'un cadeau lisent le droit, les copies et l'état actuel dans une même transaction, comme les lectures de L11. Un Manager retiré entre deux requêtes aurait sinon reçu un cadeau réservé après son départ.
- Une fois le cadeau retiré, les actions communes avec L09 (acheter, changer de Variante, libérer) suivent la règle de L11 : 404 sauf pour celui qui offre et ses Managers. « Mes cadeaux » n'attend aucun 403.
- En Vue neutre, « J'ai vu », comme changer de Variante ou d'état et libérer, répond le même 409 pour tout identifiant et tout contenu, sans lire de Réservation : un 404 pour certains aurait distingué les cadeaux des autres adresses. C'est la règle de L11 pour toute action sur une Surprise ou une Réservation : SUR-2, RSV-7 et RSV-8 se lisent hors Vue neutre. Ouvrir l'écran neutre de « Mes cadeaux » met la session en Vue neutre, comme celui d'une Liste.

## L13 — Liens de partage

- La réponse de l'Invité est une ligne de `sessions` par lien et par navigateur, et non une valeur de sa session. La session d'un Invité vit dans un cookie chiffré : une demande partie avant « Cacher les réservations » l'aurait réécrit ensuite. C'est le problème réglé par L10 avec `neutral_entry`. Révoquer le lien efface ses réponses en cascade, donc un nouveau lien n'en hérite jamais.
- « Oui » l'emporte sur un « Non » pendant une heure, et répéter la même réponse ne prolonge pas la première : la réponse la plus prudente gagne. Un « Non » que le serveur reçoit après « Cacher » est une nouvelle réponse, comme une sortie de Vue neutre suit l'ordre du serveur dans L10.
- Le navigateur garde deux cookies lisibles par la page : celui de l'entrée affichable et celui qui la dit finie. Une réponse en retard peut ramener le premier, jamais retirer le second. Ils n'ouvrent aucun droit.
- Deux premières visites simultanées recevaient chacune un identifiant, et le second effaçait le premier avec son « Oui ». Chaque identifiant a maintenant son cookie, et le serveur les lit tous.
- L'échéance d'une page révélée vient du serveur et se compte depuis l'envoi de la demande. Comptée à l'arrivée, elle laissait une réponse lente s'afficher après son heure. L'horloge de l'appareil n'est pas comparée à celle du serveur. Comme elle peut reculer, le temps écoulé depuis la demande (`performance.now()`) est contrôlé aussi : le premier des deux qui expire cache. Un « Non » n'ouvre plus rien pendant sa dernière seconde. Cette marge ne sert qu'à l'affichage : pour décider quelle réponse l'emporte, chacune compte jusqu'à son échéance exacte, et un « Oui » cache jusque-là.
- « Cacher » et l'ouverture du lien par un Compte oublient un « Non » et laissent un « Oui », qui cache déjà : la réponse la plus prudente l'emporte.
- Un lien mort ne touche à aucun cookie : un cookie effacé distinguait un lien révoqué d'un lien qui n'a jamais existé. La page d'erreur retire elle-même ce que le navigateur montrait, seulement à l'adresse du lien : une image retirée ne dit rien d'un lien encore valide.
- Une page révélée laissée ouverte plus d'une heure est masquée et redemandée au serveur. La spec ne disait que « oubliée » ; laisser l'écran révélé sur la tablette familiale aurait vidé la règle de son sens. La garde contrôle une fois par seconde, seulement sur une page révélée.
- « Cacher les réservations » masque l'écran avant la réponse du serveur. En cas d'échec, rien ne réapparaît et un message le dit. La page note elle-même dans un cookie que l'entrée est finie, et le serveur en tient compte : un « Cacher » sans réseau vaut donc aussi pour la visite suivante.
- `SecrecyService.takenWishes` ne rend que des identifiants. La page ne peut pas laisser fuir ce qu'elle ne reçoit pas.
- Un Compte qui ne voit pas la Liste lit la page neutre, sans question, si la Vue neutre est active dans son navigateur : le lien l'aurait sinon contournée. Hors Vue neutre, il lit le texte d'aide, sans « Cacher » : il n'a pas donné de réponse à retirer.
- Une réponse envoyée par un Compte reçoit le même 204 vide et n'est pas gardée, même pour ce navigateur une fois déconnecté.
- La page garde le repère du Compte (`accountMarker`), seule valeur tirée d'une session : la garde en a besoin pour écarter la page si le Compte change.
- La page d'erreur d'un lien privé (`/p/`, `/invitation/`, …) ne dépend plus de qui la lit. Elle vide donc aussi l'historique d'un Compte connecté.
- La révocation ne retire pas une page déjà affichée : elle s'applique à la prochaine action, au prochain chargement et aux images. La surveiller aurait demandé d'interroger le serveur en continu.
- « Lien de partage » entre dans le menu `⋯` de la Liste. La création et la révocation répondent toujours pareil, qu'il y ait eu un lien ou non.
- La migration ajoute les colonnes de `sessions` en SQL brut : aucune session n'est recopiée ni perdue.
- Les données de démo donnent un lien à la première Liste.

## L14 — Après l'occasion

- Archiver ne touche ni aux partages ni aux Réservations : la visibilité seule change, et rouvrir n'a donc rien à rétablir.
- Une Liste archivée répond 409 à toute écriture de ceux qui peuvent la gérer, sauf rouvrir, supprimer et reprendre. Ceux qui offrent peuvent encore indiquer l'achat, revenir à Réservé et libérer.
- Une fois le Souhait reçu ou la Liste archivée, la Variante ne se change plus et ce choix n'est plus proposé : elle suivrait un Souhait figé. Le refus est un 409 qui donne la vraie raison, reçu ou archivée, à qui voit encore la Liste. Celui qui ne la voit plus après l'archivage reçoit le refus de L09 pour un Souhait hors de vue (422).
- Dans « Passés », L12 ne proposait plus d'indiquer l'achat. La spec de ce lot le demande pour une Liste archivée : l'action y revient, mais pas pour un cadeau reçu.
- « Mes cadeaux » ne lit le nom et la date actuels de la Liste que si celui qui offre et l'Acteur peuvent encore tous deux ouvrir sa page (A140). Après l'archivage, celui qui offre lit donc sa copie, sans lien ni identifiant, et son Manager aussi, même s'il gère le Destinataire. Un Manager du Destinataire qui offre lui-même garde l'accès.
- « Reçu » ne date pas le Souhait autrement que par `received_at`, et l'appel à `SecrecyService` ne rend rien. Noter deux fois garde la première date.
- Le rappel compare le jour de l'occasion au jour courant dans `APP_TIMEZONE`. L'écarter vaut pour tous ceux qui gèrent la Liste et pour toujours, même si la date change ensuite. Un envoi avant l'échéance n'écrit rien.
- La nouvelle Liste d'une reprise s'appelle « <nom> (suite) », coupée à 80 caractères. C'est un Brouillon sans date : reprendre le partage ou la date serait une surprise.
- Une Liste d'arrivée inconnue, archivée, d'une autre Personne ou identique à celle de départ reçoit le même refus, pour ne rien dire d'une Liste que l'on ne voit pas.
- Un Souhait repris partage l'image de l'original. L'entretien et le droit de lecture partent déjà de tous les Souhaits qui la montrent : la copier n'aurait ajouté que des fichiers.
- Aucune spec ne fixe un nombre maximal de Souhaits : la reprise n'en ajoute pas.
- La maquette montre la reprise dans un panneau ; la spec, qui l'emporte, lui donne une page. En Vue neutre, son adresse mène à la Liste neutre.
- En Vue neutre, toute écriture d'une Liste ou d'un Souhait existants reçoit le 409 des actions de réservation, même pour un Manager : L05 en fait une vue de lecture seule. Le contrôle est au point d'entrée commun (`list_change.ts`), après l'accès (404, 403) et avant l'état archivé. Un formulaire mal formé garde son 422, et n'écrit rien. Le Destinataire n'a pas de Vue neutre : il n'est jamais refusé. Créer une Liste vide n'y passe pas et reste possible.
- Annuler « Reçu » répond « Le souhait n’est plus noté comme reçu. » dans tous les cas : parler de disponibilité serait faux quand une Réservation est gardée, et le dire autrement révélerait celle-ci.
- Celui qui offre et n'a plus accès à une Liste garde son cadeau dans « À offrir », avec « Tu n'as plus accès à cette liste », même si elle est archivée, Surprise comprise (R151, décision du propriétaire) : le classer dans « Passés » lui apprendrait un archivage postérieur à son départ.
- La page d'un lien de partage montre « Reçu » à la place de « Déjà réservé », à tout Invité : 14 en fait une information publique, et un Souhait reçu y semblerait encore à offrir.
- Un Souhait reçu ne figure plus parmi les Souhaits pris rendus à un Invité (R156) : l'écran ne le montrait pas, mais la réponse du serveur disait encore s'il avait été réservé.

## 2026-12-26 — AUTH-16 couvre tous les onglets

- Le critère le dit désormais pour le bouton « précédent » de chaque onglet, et non du seul onglet qui se déconnecte : la règle de la spec et le code le garantissaient déjà.

## L16 — Application installable

- « Déjà vue », pour l'aide à l'installation, est retenu dans un cookie du navigateur (`gifts-install-help`, 400 jours, illisible par les scripts) et non dans la base : l'installation concerne un téléphone, pas un Compte. Le serveur décide donc avant le rendu, sans clignotement. Il ne contient que `1`.
- Le téléphone est reconnu par `User-Agent`. Un iPad qui se présente comme un Mac n'a pas de carte : mieux vaut aucune aide que celle d'un autre appareil. Dans l'application installée, c'est une règle CSS qui masque la carte, car le serveur ne peut pas le savoir.
- Le cache du service worker suit la version d'Inertia, déjà utilisée pour recharger une page dépassée, et une empreinte de la page hors ligne, qui dépend de `APP_NAME`. Deux constructions différentes n'ont pas le même cache.
- La nouvelle version prend la main sans recharger les onglets : Inertia le fait déjà à la visite suivante quand les fichiers ont changé.
- `/sw.js` est le seul à répondre `no-cache` ; `/offline` et le manifest gardent `private, no-store`, que le service worker peut ignorer car il écrit lui-même son cache. La CSP des pages n'a pas changé : `default-src 'self'` autorise déjà le manifest et le service worker. Celle de `/offline` est plus stricte, par empreintes, car un nonce gardé dans un cache ne servirait à rien.
- Le message « Pas de connexion » vient d'un seul endroit pour les requêtes des panneaux, des images et des passkeys (`json_request.ts`), et d'un seul pour les liens (`network_notice.vue`). Une réponse coupée en route compte comme une absence de réseau ; une erreur du serveur, non.
- Les icônes sont tirées de `assets/icon.svg` par `node scripts/icons.ts` et gardées dans le dépôt : la construction n'a rien à dessiner, et sharp est déjà une dépendance.
- Les tests navigateur ont un vrai service worker. Chromium refuse d'en enregistrer un avec le certificat des tests : il est lancé avec `--ignore-certificate-errors`. Les requêtes du service worker ne se voient que depuis le contexte du navigateur ; les tests qui retardent ou coupent une page ou un script l'interceptent donc là.
- Chromium piloté ne sait pas jouer l'application installée : le test applique à la page ordinaire les règles CSS écrites pour elle.
- « Saisir un code » partait en navigation ordinaire, que la page hors ligne remplace quand le réseau coupe. C'est maintenant une visite Inertia : la requête qui porte le code peut échouer sans quitter la page, et le message s'affiche dans le formulaire, code gardé, même si c'est le script de la page suivante qui n'arrive pas ou si la limite de débit est atteinte. Rien d'autre ne change : le serveur redirige vers `/device/:token`, seule adresse gardée dans l'historique, et le code compte une fois dans la limite. Une visite vers un lien refusé reçoit la page `auth/link_refused`, avec les mêmes textes que la page d'un lien ouvert directement ; elle recevait un JSON, qui aurait demandé une seconde requête. Seule exception : si l'application a été mise à jour depuis l'ouverture du formulaire, Inertia recharge la page à l'adresse demandée, par une navigation ordinaire (R106, réglé dans L18).
- L'aide à l'installation est retirée de l'entrée d'historique d'Inertia dès que l'accueil y est inscrit : le cookie ne suffit pas, car « Précédent » ne repasse pas par le serveur. La page ouverte garde sa carte.
- La photo arrêtée par le réseau reste en mémoire dans son champ, sans aperçu. Une photo refusée ou en erreur côté serveur n'est pas gardée : son message le dit, et la renvoyer donnerait le plus souvent la même réponse.
- Décision du propriétaire (R103) : « Précédent » et « Suivant » peuvent réafficher sans réseau une page déjà vue pendant la session. « Rien n'est consultable hors ligne » vaut pour toute page demandée.
- Décision du propriétaire (R101) : le second Souhait créé quand la réponse à une création se perd est reporté à L18, car le défaut existe depuis L08.
- Réunion avec L13 : la page d'un lien de partage et le panneau « Lien de partage » disent « Pas de connexion » quand le réseau coupe, comme les autres actions, y compris quand l'action est passée et que seule la relecture de la page échoue. Une erreur du serveur garde « L'action a échoué ».

## L15 — Pré-remplissage depuis un lien

- Le contrôle des adresses est écrit avec `net.BlockList` : une liste de plages refusées en IPv4, et en IPv6 la seule plage publique `2000::/3`, moins celles qui sont réservées ou contiennent une IPv4. Une plage oubliée est ainsi refusée plutôt qu'acceptée. Une seule réponse interdite fait refuser le nom entier.
- `LinkReader` reçoit en paramètres le résolveur et l'autorité de certification, rien d'autre. Pour atteindre leur serveur local, les tests détournent le port 443 au niveau de la prise réseau de Node : la connexion éprouvée est ainsi celle de production, et PRE-5 échoue si elle résout de nouveau le nom.
- La page est analysée dans un `Worker`, arrêté à la fin des 8 secondes. Une page de 2 Mo faite de balises imbriquées occupe l'analyseur pendant plus d'une minute, et aurait arrêté l'application entière. Il ne reçoit aucune variable d'environnement et son tas est limité à 256 Mio. Une seule fonction possède le `Worker` et n'aboutit qu'à sa fin : une erreur tardive y est toujours reçue.
- Au plus 2 lectures à la fois dans l'instance, 1 par Compte. Mesuré sur le build de production, processus limité à 2 Gio, 12 demandes de 6 Comptes : au repos 0,2 Gio ; à 2 places, pic de 0,8 Gio avec des pages hostiles et de 1,4 Gio avec des images de 50 Mpx (JPEG progressif, PNG 16 bits entrelacé) ; à 3 places, 1,9 Gio, sans marge pour un envoi de photo au même moment. Celui qui attend plus de 8 secondes reçoit le message général. Le plafond vaut pour un processus, et l'instance n'en a qu'un.
- Le cache de `sharp` est désactivé, envois de photos compris : il gardait chaque image décodée, plus de 500 Mio pour un JPEG progressif de 50 Mpx, et quatre conversions de suite dépassaient 2 Gio même une par une. Aucune image n'est convertie deux fois.
- Une image refusée, illisible ou trop lourde donne le message général pour tout le remplissage, comme le dit PRE-6 : garder le titre sans l'image dirait à la page si l'adresse de l'image répond.
- Le journal donne une raison ou un code d'erreur, jamais le lien, l'hôte, le Compte ni le texte de l'erreur : celui d'un certificat refusé nomme le site, et un Admin peut être le Destinataire d'une Surprise. Toute erreur de la lecture ou du rangement donne la même réponse ; seules une session fermée et une Vue neutre ouverte entre-temps gardent la leur.
- En Vue neutre, la route refuse avant la limite : elle agit hors de l'instance, et son image ne servirait à aucun formulaire. Elle ne connaît pas la Liste visée, donc le refus vaut aussi pour sa propre Liste.
- La limite de 30 par heure est propre à chaque Compte et compte aussi les échecs. Rien n'est gardé d'une lecture à l'autre : un cache répondrait plus vite pour un lien déjà lu par quelqu'un d'autre.
- L'image est rangée comme un envoi du Compte, dans une transaction ouverte après la lecture. Si le formulaire n'est pas enregistré, l'entretien la supprime.
- « Vide » se juge à l'arrivée de la réponse : ce qui a été saisi pendant l'attente est gardé. Changer le lien, enregistrer ou fermer le formulaire abandonne la lecture.
- Pour une Variante, le titre de la page remplit le nom, coupé à 80 caractères.
- Les données de démo ont déjà des liens, vers `exemple.test` qui n'existe pas : elles montrent le bouton et l'échec. Un remplissage réussi demande un vrai site.

## L17 — Notifications et push

- **Vue neutre (constat I3)** : « rien de nouveau » et « Vue neutre » donnent les mêmes données, `unread` absent et non 0 : un zéro dirait qu'on a compté. Le centre est l'écran neutre commun, avec « Quitter » ; chaque écriture reçoit le 409 commun, avant toute lecture. Une page ordinaire qui portait un nombre ou la carte du push, laissée dans un onglet ou dans l'historique, est redemandée par la garde du `<head>`, comme une Liste.
- `wish_changed` n'est créée que si l'empreinte de ce que la copie compare change. Un enregistrement sans changement aurait prévenu pour rien, et « Mes cadeaux » n'aurait eu aucune différence à montrer.
- Le titre d'une notification est celui de la copie réservée, seul connu de celui qui offre ; l'auteur est la Personne qui agit, Admin compris. Les noms sont écrits dans la notification, donc lisibles après toute suppression.
- `reservation_released` n'est créée que si un Admin libère ce que quelqu'un d'autre offre : celui qui rend son propre cadeau le sait. L'ouvrir mène à la Liste, pour réserver de nouveau, au cadeau si c'est déjà fait, ou au centre si la Liste n'est plus visible.
- Les requêtes de création ont la même forme et le même nombre qu'il y ait quelqu'un à prévenir ou non, grâce à `json_each` : une liste vide aurait changé leur texte. La durée n'est pas promise égale pour autant (R180) : `docs/secrecy.md` exclut les mesures de temps, et ni attente ni écriture factice ne la cache. Le push part une seconde après la validation, hors de la requête : chiffrer occupe le processus.
- Une notification non lue se regroupe par lecteur, type, cadeau et Personne gérée (R186). La Réservation ne suffit pas : libérer puis reprendre en crée une autre. `gift_id` garde l'identifiant du Souhait ou de la Surprise sans clé étrangère, car la notification leur survit. À l'ouverture, une Réservation disparue est remplacée par celle que la même Personne a prise depuis. Une notification de libération n'y mène que si la Liste est encore visible, sinon on reste dans le centre (R190).
- Le droit de lire regarde le Destinataire écrit sur la notification et celui de la Réservation liée (R181) : l'un des deux peut manquer. La nomination annoncée au nouveau Manager porte la Personne gérée (R182) : il ne la lit plus après son retrait.
- Les abonnements suivent leur session par un déclencheur SQLite. Une session se ferme en plusieurs endroits, dont le paquet de sessions et l'entretien : un appel à ne pas oublier dans chacun aurait fini par manquer. L'envoi relit l'abonnement et sa session une seule fois, le plus tard possible : la place obtenue, le nom résolu, l'adresse contrôlée et la connexion TLS établie, juste avant d'écrire la requête (R183, R189). Si l'appareil n'est plus à prévenir, la connexion se ferme sans rien envoyer. Il ne reste que le temps de transmission et le délai propre au service de push.
- Aucun push vers une session en Vue neutre : le message, même générique, dirait qu'il y a du nouveau. Il n'est pas retardé, car il arriverait à la sortie sans rapport avec un fait récent. Les appareils à prévenir sont donc notés dans la transaction du fait (R184), puis relus à l'envoi.
- 4 envois à la fois, un seul par Compte (A181), 10 secondes chacun : les appareils d'un même Compte sont servis l'un après l'autre. Le message est gardé 24 heures par le service de push si l'appareil est éteint. Rien n'est gardé en base : un arrêt du serveur perd les push en attente, jamais les notifications.
- `web-push` ne fait que chiffrer et signer. Son propre envoi résoudrait de nouveau le nom : la requête passe par `LinkReader`, avec les contrôles et la connexion de L15. Toute adresse refusée donne la même réponse. Le journal ne contient ni l'adresse ni le message d'erreur : l'adresse suffit à joindre l'appareil.
- L'inscription demande le nom au DNS : 30 par heure et par Compte.
- Cliquer sur le push ouvre une fenêtre sur le centre, sans toucher aux pages ouvertes : une saisie en cours serait perdue.
- Sur téléphone, le compteur est à côté de la cloche, qu'il touche sans la masquer, et le bouton s'élargit avec lui (V151). Au-delà de 99, l'écran montre « 99+ » ; le nom accessible garde le nombre exact. Les maquettes ne disent rien d'un grand nombre.
- La carte du push n'apparaît que si le navigateur sait recevoir. Les pages d'administration n'ont pas de cloche sur téléphone, comme les maquettes : avec un texte agrandi, le bouton de la page n'y tenait plus.
- Chromium piloté refuse toute autorisation de notification : les tests remplacent l'autorisation, l'abonnement et l'affichage, et remettent le contenu au vrai service worker par le protocole de Chromium. Le chiffrement et l'envoi sont éprouvés avec un vrai serveur HTTPS local, qui déchiffre.

## L18 — Sauvegarde, entretien, installation

- L'archive est un `.tar` non compressé : les images le sont déjà, et un seul programme est à surveiller. Elle ne prend son nom qu'une fois complète et écrite sur le disque. Ce nom porte la date UTC à la milliseconde et n'en remplace jamais un autre : deux sauvegardes en même temps donnent deux archives.
- Les images entrent par des liens durs, pris avant la copie de la base : l'entretien peut en supprimer une pendant ce temps sans l'ôter de l'archive, et rien n'est recopié. Le dossier `backups/` doit donc être sur le même système de fichiers que les images, ce que donne le volume unique.
- Une image connue de la base mais absente du disque fait échouer la sauvegarde. Sinon, les archives incomplètes auraient remplacé en deux semaines celles qui la contiennent encore.
- Seuls les fichiers au nom exact d'une archive comptent parmi les 14 et peuvent être supprimés. Le nom d'une archive suit toujours celui des autres : si l'horloge recule, il reprend la date de la dernière, plus une milliseconde. L'ordre des noms est donc celui des sauvegardes, et deux sauvegardes qui se croisent ne suppriment jamais celle de l'autre (R213). Le dossier de travail d'une sauvegarde tuée est effacé après 12 heures, car un plus récent peut être en cours.
- Une sauvegarde est réussie dès que son archive a son nom et que le dossier est écrit sur le disque. Le ménage vient après : s'il échoue, la commande avertit et sort avec le code 0 (R212).
- La restauration et l'import sont deux commandes testées, `db:restore` et `db:import`, au lieu de scripts à recopier du guide (R210, R211). Contrepartie : revenir à une version de l'application qui n'a pas `db:restore` n'est pas possible par cette voie. La première version publiée l'aura.
- `db:restore` vérifie toute l'archive avant de toucher aux données, en comparant les images aux lignes de la base : une archive coupée entre deux fichiers est valable pour `tar`. Le temps de l'échange, `storage/restore-unfinished` note ce qui était là. Une erreur remet les données en place. Après un arrêt brutal, le conteneur refuse de démarrer et la commande suivante les remet d'abord en place. Les nouveaux fichiers sont écrits sur le disque avant l'échange, le marqueur avant le premier déplacement, et les déplacements avant son retrait : une coupure de courant laisse des données entières ou un démarrage refusé (R291). Les tests vérifient l'ordre de ces opérations, pas une vraie coupure.
- Une archive qui contient un lien, symbolique ou dur, un fichier spécial ou un journal de base est refusée, à l'import comme à la restauration (R252). Un lien laisserait vérifier un fichier qui n'est pas dans l'archive, et un journal serait lu par la vérification sans être restauré. `db:backup` n'écrit rien de tout cela.
- `db:import` et `db:restore` lisent l'archive sans `tar`, et n'acceptent que les entrées que `db:backup` écrit : `db.sqlite3`, `images/` et les fichiers d'image, une seule fois chacune (R270). Chaque `tar` corrige et affiche les noms à sa façon : deux entrées pouvaient arriver au même endroit, et la seconde remplaçait celle qui était attendue. Tout est contrôlé avant d'extraire, y compris le remplissage et les deux blocs vides de la fin (R292). La taille est lue en octal ou en binaire, comme GNU tar l'écrit à partir de 8 Gio (R290). Les fichiers prennent les droits habituels de l'application, pas ceux de l'archive (R271).
- Le serveur et toute commande qui démarre l'application partagent un verrou, `storage/.lock`, tant qu'ils tournent, et la restauration le prend seule. `restore-unfinished` n'est lu qu'une fois ce verrou obtenu : migrations et entretien n'écrivent donc ni pendant une restauration, ni après une restauration interrompue (R250). `db:import` n'est pas concerné, car il n'ajoute qu'à `backups/`.
- Limite acceptée : le verrou est rendu entre les migrations, l'entretien et le serveur. Une restauration complète peut donc s'y glisser, malgré la consigne d'arrêter l'application. Si l'archive date d'avant une migration, la base reste à l'ancien schéma, sans perte (R273) : entre les migrations et l'entretien, l'entretien peut échouer sur une table absente, et le serveur ne démarre pas ; entre l'entretien et le serveur, celui-ci démarre sur cette base. Un démarrage complet du conteneur remet le schéma à jour.
- Verrouiller la base elle-même pouvait effacer le journal d'une base abîmée.
- Les données remplacées sont mises de côté, jamais supprimées par la restauration.
- L'entretien supprimait déjà exactement ce qu'il devait. Seule la doc était incomplète : elle ne nommait ni les défis utilisés, ni les liens `dev:login`, ni les compteurs de débit, ni les abonnements push.
- Envoi répété (R101, R214) : le navigateur nomme chaque envoi, et le serveur note ce nom dans la transaction qui crée. Un contenu changé est un nouvel envoi, sinon la correction serait perdue sans le dire. Les droits de l'Acteur et du Bénéficiaire sont contrôlés avant de lire cette trace : un droit perdu depuis reçoit la même réponse qu'un nouvel envoi. La trace est propre au Compte, dure 7 jours et ne dit ni ce qui a été créé ni où. La Surprise avait le même défaut et suit la même règle.
- Limite acceptée (R215) : un formulaire ouvert avant la mise à jour qui apporte cette règle n'envoie pas de nom. Si sa réponse se perd, valider de nouveau peut encore créer un doublon. Refuser cet envoi ferait perdre la saisie, pour un cas qui ne dure que le temps des onglets déjà ouverts.
- Une photo attend sa place sans durée maximale (R168) : le navigateur montre l'envoi en cours, et abandonner libère la file. Le nombre de photos en mémoire est borné, à 8 en tout et 3 par Compte, soit 120 Mo au plus avant décodage (R217). Au-delà, l'envoi est refusé tout de suite.
- Après une mise à jour, « Saisir un code » recharge sa propre page avec le code (R216). Demander en entier la page suivante aurait laissé le code dans l'adresse de la page hors ligne. Si le rechargement ne suffit pas, un message le dit et le code reste dans le champ.
- Pendant ce rechargement, le code est attaché à cette entrée de l'historique du navigateur, et non à l'onglet (`sessionStorage`), où une saisie abandonnée attendait la personne suivante (R251). Il n'est repris que par un rechargement de cette entrée, et la page hors ligne ne le garde qu'en mémoire. Limite : recharger la page hors ligne par le bouton du navigateur, au lieu de « Réessayer », le perd.
- À l'expiration du délai, la place d'une lecture ou d'un push est rendue sans attendre la base (R191). La connexion est déjà fermée, donc rien ne peut plus partir.
- Deux tests navigateur parcourent presque tous les écrans et approchaient 30 secondes en CI, « UI-2 wraps unbroken names… » et « SEC-8 nothing D receives… ». Ils gardent le délai commun et sont découpés avec `.with([…])` : un passage par taille d'écran pour l'un, trois parties du parcours pour l'autre, chacune avec sa propre scène.

## L18 — Publication de l'image

- L'image Docker est publique, comme le dépôt, et il n'y a pas de second dépôt : c'est le choix du propriétaire.
- L'image est construite, essayée et envoyée par trois jobs, donc trois machines. L'essai installe les dépendances : dans le job qui publie, elles auraient pu remplacer l'image ou atteindre le jeton. Le job `publish`, seul doté de `packages: write`, n'installe rien et ne lance rien qui vienne des autres.
- L'image passe d'un job à l'autre dans un artefact, avec son empreinte SHA-256 donnée par le job de construction. Un job qui remplacerait l'artefact ne peut changer ni son identifiant, par lequel il est reçu, ni cette empreinte. `download-artifact` extrait avant ce contrôle : la version 4.3.0 laissait une entrée `x/../../fichier` sortir du dossier, la 8.0.2 la garde dedans. Toute personne connectée à GitHub peut télécharger l'artefact avant la fin de la CI et de l'essai : il ne vaut pas publication. La CI relancée construit sa propre image, qui n'est pas publiée.
- La protection des tags n'est pas une barrière de sécurité : qui peut écrire dans le dépôt peut publier par un autre workflow. La documentation le dit au lieu de promettre le contraire.
- La logique est dans `scripts/gates/image_release.ts` : elle refuse une publication comme les portes refusent une fusion, et se protège de la même façon. Elle n'utilise que Node.js, pour ne dépendre d'aucune installation.
- Les versions publiées se lisent dans le registre, pas dans les tags Git : un tag peut exister sans que sa publication ait abouti. Toute réponse inattendue arrête la publication. Le paquet n'est tenu pour absent que si le registre répond 404 avec `NAME_UNKNOWN`.
- `latest` dépend aussi des tags Git, relus juste avant l'envoi : la liste du registre peut être en retard et taire la version que `latest` désigne. En contrepartie, un tag plus récent jamais publié retient `latest`.
- La version est envoyée avant `latest`. Une panne entre les deux laisse `latest` en arrière, jamais sur une image sans version.
- `queue: max` garde les publications en attente. Par défaut, GitHub annule celle qui attend quand une autre arrive.

## Retours d'essai du jalon 3

- Essai sur un vrai serveur : le pré-remplissage échouait sur Amazon (fiches de 1,7 à 2,5 Mo décompressées, plafond à 2 Mo) et sur la Fnac (403 à l'agent `LinkPreview/1.0`). La page et l'image sont demandées avec l'agent d'un Firefox courant, écrit en dur dans `LinkReader` : il sera à rajeunir si des sites le refusent. Les push gardent leurs propres en-têtes.
- Page : 5 Mo au lieu de 2. Mesuré comme en L15 (build de production, processus limité à 2 Gio sans swap, 2 places, 12 demandes de 6 Comptes), sans la session ni l'enregistrement de l'image. Au repos 0,16 Gio. Pages hostiles de 5 Mo : pic de 0,8 Gio avec des balises, de 1,1 Gio avec du JSON-LD profondément imbriqué. Page de 5 Mo suivie d'une image de 50 Mpx : 1,3 Gio en JPEG progressif, 1,5 Gio en PNG 16 bits entrelacé. Les pages qui dépassent le tas de 256 Mio du `Worker` donnent le message général ; `/health/live` a répondu en moins de 25 ms pendant toutes les lectures.
- Amazon : les fiches n'ont ni JSON-LD ni Open Graph utile. Une fonction du `Worker` lit `#productTitle`, `#landingImage` et le prix principal, pour un hôte Amazon seulement. Le prix n'est lu que dans les blocs du prix principal (`#corePriceDisplay_desktop_feature_div`, `#corePrice_feature_div`, `#corePrice_desktop`) : ailleurs, il appartient souvent à un autre produit, même sous la classe `.priceToPay`. L'hôte est celui d'arrivée, pour qu'un lien court fonctionne.
- Fnac : rien de propre au site. Les fiches neuves essayées donnent titre, prix et photo en JSON-LD ; seule une occasion n'avait pas de photo. Sa protection contre les robots refuse pourtant par moments (403), quels que soient les en-têtes, après quelques lectures rapprochées. Accepté : le titre est alors repris du lien, et cette protection n'est pas contournée.
- Le titre repris du lien est calculé par le navigateur, à partir de l'adresse saisie. Le serveur donne ainsi la même réponse pour tout échec et ne dit rien de son réseau. Il faut au moins deux mots : un seul est trop souvent une rubrique ou un code.
- R331 : quand les anciennes données sont déjà revenues à leur place, la restauration le dit au lieu de citer un dossier `before-restore-…`. R350 : le guide dit de copier d'abord l'archive du retour, puis de la réimporter.
