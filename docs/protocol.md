# Protocole de développement autonome

Un agent développe la v1 sans surveillance entre deux jalons. Ce protocole remplace le regard humain par des contrôles qui ne dépendent pas de l'avis de celui qui a écrit le code.

Ce dépôt ne nomme aucun modèle : leur répartition est donnée au lancement.

## Rôles
| Rôle | Fait | Ne fait pas |
|---|---|---|
| **Pilote** | Choisit le lot, rédige les missions, lance les autres agents un par un, exécute les portes, fusionne, tient la [feuille de route](roadmap.md) | N'écrit pas le code de l'application, ne lit pas les diffs |
| **Auteur** | Écrit code, tests et docs d'un lot dans son worktree, ouvre la PR | Ne relit pas son propre lot, ne fusionne pas |
| **Relecteur** | Lit le lot sans contexte préalable, cherche ce qui est faux | Ne corrige pas |
| **Attaquant** | Essaie de casser le secret ou la sécurité ([ci-dessous](#attaque)) | Ne corrige pas |
| **Vérificateur visuel** | Compare les écrans réels aux maquettes | Ne juge pas le code |
| **Correcteur** | Applique les constats retenus | N'en ajoute pas |

- **Le relecteur vient d'un autre fournisseur que l'auteur.** Deux modèles de la même famille partagent leurs angles morts.
- **Un seul niveau** : seul le pilote lance des agents. Un lot trop gros est découpé dans la feuille de route, pas délégué par son auteur.
- **Un lot à la fois.** Les lots se suivent et touchent les mêmes fichiers.
- Chaque compte rendu au pilote tient en **15 lignes** : ce qui est fait, le lien de la PR, le SHA, les constats par gravité, ce qui bloque. Le détail est dans la PR.

## Déroulement d'un lot
1. **Préparer.** Partir de `main` à jour et verte. Le lot est le premier « à faire » dont les dépendances sont faites. Sa PR le passe directement à « fait » : c'est la PR ouverte qui montre qu'il est en cours.
2. **Écrire.** Mission de l'auteur : le numéro du lot, ses critères, les docs à lire. Il commence par les tests des critères, les voit échouer, puis écrit le code. Commits courts, branche `lot/LNN-nom`.
3. **Se relire.** L'auteur exécute `pnpm check` et parcourt la [définition du fini](../AGENTS.md#définition-du-fini), puis ouvre la PR.
4. **CI verte**, avant toute relecture : on ne fait pas relire ce qui ne marche pas.
5. **Relire.** Un relecteur neuf, puis un attaquant et un vérificateur visuel selon la colonne « Contrôles » du lot.
6. **Trier.** Le pilote classe chaque constat : retenu, ou écarté avec une raison écrite dans la PR. Un constat **bloquant** n'est écarté qu'avec l'accord d'un second relecteur.
7. **Corriger**, puis faire vérifier les corrections par un agent neuf d'un autre fournisseur que le correcteur. Il reçoit les constats, les réponses et le nouveau SHA.
8. **Portes** : `pnpm gates --pr N`. Si tout est vert, fusion en un seul commit (*squash*), puis suppression de la branche et du worktree.
9. **Après la fusion**, vérifier que la CI de `main` est verte. Sinon, la réparer passe avant tout autre lot. Compléter le bilan du lot par une PR de suivi.

**PR de suivi** : elle ne touche que `docs/roadmap.md`. Elle complète le bilan, ajoute une question ou un constat reporté, ou passe un lot à « en attente ». Seule la porte 1 s'y applique.

Une question en attente ou un constat reporté se conserve jusqu'à un accord du propriétaire. La PR qui termine le lot chargé d'un constat reporté peut retirer ce constat. Les lots, les critères et les identifiants de questions et de constats restent uniques, les dépendances existent et sont sans cycle. Tout nouveau critère figure dans sa spec et dans un seul lot. Ces modifications passent les portes habituelles.

### Accord du propriétaire
Le propriétaire l'écrit lui-même, à la main, dans le corps d'une PR qu'il a ouverte : une ligne par sujet, en texte visible, hors commentaire HTML et hors bloc de code. Un agent ne l'écrit jamais. Exemples fictifs :

```text
Accord du propriétaire : L98, Q97 — reprise décidée après l'essai
Accord du propriétaire : abandonner ZZZ-1 — hors de la v1
Accord du propriétaire : fusionner L98, L99 — même écran à livrer
```

La ligne donne un verbe si la table en demande un, les identifiants séparés par des virgules ou « et », un tiret, puis une raison concrète d'au moins deux mots. Écrire chaque identifiant : une plage (« L90 à L95 ») ou un identifiant cité seulement dans la raison ne compte pas.

| Changement | Verbe | Identifiants à nommer |
|---|---|---|
| Sortir un lot de « en attente » ; changer son contenu, son niveau, ses dépendances, son jalon ou l'ordre de ses critères ; ajouter un lot | aucun | le lot |
| Changer l'ordre des lots | aucun | chaque lot déplacé |
| Ajouter un critère | aucun | le critère et son lot |
| Passer un critère d'un lot à un autre | aucun | le critère et les deux lots |
| Retirer une question ou un constat, ou changer son bloc : ligne retirée, modifiée, **ajoutée** ou déplacée | aucun | la question ou le constat |
| Placer une question ou un constat sous un autre titre ou une autre puce, ou l'en sortir | aucun | la question ou le constat déplacé |
| Abandonner un critère | `abandonner` | le critère |
| Abandonner un lot | `abandonner` | le lot et tous ses critères |
| Réunir deux lots « à faire » dans l'un des deux | `fusionner` | les deux lots |
| Corriger le texte d'un critère d'un lot fait | `réécrire` | le critère |
| Déplacer ce critère dans une autre spec | `déplacer` | le critère |

- Une seule ligne couvre chaque changement en entier. **Un changement non nommé n'est pas couvert** : la porte 2 le refuse et affiche la ligne à écrire.
- La porte 2 liste chaque changement couvert avec la ligne qui le couvre, et signale les accords sans changement correspondant.
- Une raison creuse ou qui remet à plus tard (« non nécessaire », « à obtenir », « en attente »…) est refusée. En cas de refus à tort, reformuler. Une raison qui commence par un accord ou une décision en attente ou reportés est refusée, même si la suite les dit donnés ou motivés : écrire « accord signé le… » ou nommer ce qui est reporté (« lot reporté au jalon 4 »).
- Une fusion qui abaisse un niveau ou perd une dépendance exige en plus une ligne sans verbe qui nomme les deux lots. Les autres changements des lots restants se nomment comme d'habitude.
- **Ce qui exige un accord se limite à cette table.** Elle porte sur les tableaux des lots et sur les entrées de « Questions en attente » et « Constats reportés ». N'en exigent pas : passer un lot de « à faire » à « en attente » ou à « fait », ajouter une question ou un constat avec son propre identifiant, compléter « Bilan des lots », changer le reste du texte (introduction, consignes d'un jalon). Ce dernier cas sort toutefois du régime de PR de suivi.
- La PR qui termine le lot chargé d'un constat (`→ LNN`) peut, sans accord, retirer ce constat en entier ou réécrire sa première ligne. Ses autres lignes restent protégées.
- Une question ou un constat ajouté sans identifiant est refusé, même avec un accord : son texte se lirait comme la suite de l'entrée qui précède.
- Une question ou un constat sans identifiant, ou dont l'identifiant est en double, est d'abord numéroté (`- **Q1** …` ou `### Q1 — …`), sans changer son texte, dans une PR de suivi.
- Les lignes indentées sous une puce et le texte sous un titre `###` appartiennent à la question ou au constat qui précède : l'accord qui le nomme les couvre. Une ligne qui porte son propre identifiant est une autre entrée, à nommer aussi. Il se lit en gras (`**Q1**` ou `__Q1__`) en tête de ligne, après toute suite de marques Markdown (titre, puce, numéro, case à cocher, citation) ; le gras est facultatif dans un titre. Une ligne vide ou une autre indentation ne compte pas comme un changement tant que chaque ligne reste dans la même entrée et sous le même titre ou la même puce.
- Une entrée identifiée est rattachée au titre ou à la puce qui la contient. Insérer un titre au-dessus d'elle, retirer ce titre ou changer son identifiant la déplace : la nommer aussi. Un titre identifié peut changer de texte avec son seul accord ; un sous-titre ou une puce sans identifiant est reconnu à son texte, donc le renommer déplace les entrées qu'il contient. Ne déplacent rien : changer l'ordre sous le même titre, ajouter une entrée entre d'autres, numéroter un titre. Un titre se lit comme sur GitHub : jusqu'à trois espaces devant, dièses de fin facultatifs, y compris dans une puce. Un titre souligné par `===` ou `---` est refusé dans la feuille de route : écrire `###`, et laisser une ligne vide avant un trait de séparation. Quand un lot terminé retire son constat, les entrées que ce constat contenait prennent sa place sans accord.
- Une scission fidèle passe sans accord : les nouveaux lots ne prennent que des critères du lot scindé, dans son jalon et à sa place, et les dépendances suivent. Le contenu du lot scindé peut alors changer. Les autres changements de la table, faits dans la même PR, se nomment comme d'habitude : par exemple le niveau du lot scindé, ou le contenu, le jalon et l'ordre d'un autre lot.
- Une scission laisse « en attente » les critères d'un lot « en attente ». Sinon, elle exige un accord qui les nomme.
- L'accord ne remplace pas les `Assouplissement : …` demandés par la porte 5 pour un critère retiré, déplacé ou réécrit.

Aucun accord ne permet de retirer un lot fait, de changer son statut ou son contenu, de passer l'un de ses critères à un autre lot, ni de terminer deux lots dans une PR.

**Après trois allers-retours** de correction sans résultat, le lot est mis « en attente » et le problème est décrit pour l'utilisateur : insister produit du code de contournement.

## Portes de fusion
`pnpm gates --pr N` les vérifie toutes sur le **dernier SHA** de la PR et affiche une ligne par porte. Aucune ne s'ignore, ne se contourne ni ne s'assouplit, même pour un lot urgent ou trivial. `pnpm gates` vérifie d'abord que `refs/remotes/origin/main` existe localement et que le code des portes exécuté (`scripts/gates.ts`, `scripts/gates/`, `scripts/check_criteria.ts`) est identique à celui de `origin/main` : une référence `origin/main` absente est un échec immédiat ; l'exception d'amorçage (affichée clairement) ne s'applique que si `origin/main` existe et ne contient pas encore `scripts/gates.ts` (PR de L01).

1. **CI verte** : lint, typecheck, fichiers générés (régénérés depuis un `.adonisjs/` vide), tests, parcours navigateur, image Docker. Branche à jour avec `main`.
2. **Critères** : chaque critère du lot et des lots déjà faits a un test actif qui porte son identifiant, du bon type pour les (e2e) (`browser`) et pour `DEP-4` (`docker`) / `SEC-1..6` (`secrecy`), réellement exécuté et réussi d'après des rapports Japa valides (nom de suite et champs contrôlés). Chaque rapport d'une suite due doit contenir au moins une exécution réussie par déclaration, y compris sans critère. Un titre à gabarit correspond à au moins un titre exécuté. Un test ignoré, épinglé, `todo` ou attendu en échec fait refuser le rapport. Une PR passe un seul lot à « fait » à la fois, et ses dépendances doivent déjà être « fait » dans `main`. Les changements protégés de la feuille de route et des critères des lots faits exigent un [accord du propriétaire](#accord-du-propriétaire) qui les nomme.
3. **Suite anti-spoil** verte et registre des routes complet ([secrecy.md](secrecy.md#suite-anti-spoil)).
4. **Relecture** : un avis « Bloquants : 0 » (ou dont tous les bloquants sont écartés avec accord) de chaque contrôle demandé par le lot, sur le dernier SHA. Un commit de plus périme les avis ; les avis d'un ancien SHA ne comptent ni ne bloquent.
5. **Rien d'affaibli** : analyse du code et des tests par AST. Tous les titres de tests actifs de la base (avec ou sans critère) doivent rester actifs dans la même suite ; aucun test ignoré (`skip`, `todo`, `fails`), isolé (`only`, `pin`) ou conditionnel ajouté ; aucun critère retiré ou réécrit ; aucun fichier de `tests/` supprimé ou renommé hors de sa suite ; aucune configuration lint/TypeScript modifiée ; aucune directive lint/TypeScript ajoutée dans un vrai commentaire (TS/JS ou gabarit Vue, hors directive Prettier des 3 fichiers de registre Tuyau `.adonisjs/client/registry/{index.ts,schema.d.ts,tree.d.ts}`) sans une ligne **« Assouplissement : … »** dans la PR, recopiée à l'identique par le relecteur dans son avis. Un fichier renommé compte sous son ancien et son nouveau chemin. La sortie affiche chaque constat couvert avec la ligne correspondante et signale les tests existants dont le corps change. Le relecteur les examine un par un.

Les portes elles-mêmes (`scripts/gates.ts`, `scripts/gates/`, `scripts/check_criteria.ts`, `.github/workflows/`, commandes de contrôle de `package.json` — `lint`, `typecheck`, `test`, `check`, `check:criteria`, `gates`, et leurs `pre`/`post` —, section `tests` de `adonisrc.ts`, configurations lint/TypeScript, `tests/secrecy/neutralized_values.ts`), une fois créées par L01 et L02, ne changent que dans une PR séparée (portes, `tests/unit/scripts/` et `docs/`, ancien chemin compris pour un fichier renommé), relue comme un lot sensible. Une nouvelle dépendance destinée aux portes arrive d'abord par sa propre PR. L01 installe les dépendances initiales des portes.

Pendant L02, conserver les réglages existants de `adonisrc.ts`, les commandes de contrôle et le contenu analysé de `.github/workflows/ci.yml`. Ajouter les suites à la configuration et à la commande locale de test. Ajouter en fin du job `test` l’exécution de `pnpm test secrecy` et la publication de `tmp/test-reports/secrecy.json` sous `test-reports-secrecy`. Ajouter en fin du job `browser` l’installation des dépendances et du navigateur, l’exécution de `pnpm test browser` et la publication de `tmp/test-reports/browser.json` sous `test-reports-browser`. Le téléchargement existant de `test-reports-*` réunit ces rapports dans le job `criteria`. Le job `criteria` exige les rapports des suites navigateur et anti-spoil une fois L02 terminé. Toute autre modification d'un contrôle existant exige un assouplissement.

Dans les fichiers de test et les auxiliaires qui enregistrent des tests, déclarer directement `test('titre', callback)` ou `test('titre').with([données]).run(callback)` avec un tableau littéral non vide et une fonction écrite sur place. Les titres littéraux ou à gabarit sont suivis lors d'un déplacement dans la même suite. Dans un groupe, utiliser des déclarations de tests, des boucles `for…of`, des hooks ou des constantes. Utiliser ces mêmes déclarations et hooks Japa pour les tests navigateur, avec Playwright via `@japa/browser-client`. Au premier niveau et dans les boucles qui déclarent des tests, enregistrer les tests sans condition ni saut de contrôle. La porte 5 signale aussi les changements de boucle et de hooks à relire. Le corps comprend une assertion accessible hors condition, hors `try` avec `catch` et avant tout retour qui pourrait la sauter. Un appel à un auxiliaire auquel le test transmet `assert` ou `expect` compte.

Si un outil nécessaire à une porte n'est pas disponible (quota épuisé, service en panne), **on attend**. On peut remplacer un agent par un autre si l'auteur et le relecteur restent de fournisseurs différents. On ne saute jamais une porte.

### Format d'un avis
Commentaire du propriétaire du dépôt sur la PR. Les cinq premières lignes non vides sont lues par `scripts/gates/reviews.ts` — **en texte brut** (jamais dans un bloc ```` ``` ````, jamais indentées de 4 espaces ou d'une tabulation, jamais citées avec `>`, sans `#` ni `**` sur les étiquettes) :

```text
Avis : relecture | attaque | visuel
SHA : <sha complet sur 40 caractères hexadécimaux>
Auteur du lot : <fournisseur>   Auteur de l'avis : <fournisseur>
Bloquants : <entier>   À corriger : <entier>   Suggestions : <entier>
Assouplissements acceptés : aucun | <texte 1> ; <texte 2>
```

Règles exactes lues par le script :
- **Fournisseurs reconnus** : `Anthropic`, `Google`, `OpenAI`. Le champ `Auteur du lot` doit être identique dans tous les avis d'un même SHA. Pour `relecture`, `Auteur de l'avis` doit différer de `Auteur du lot`.
- **Espacements et accents** : un ou plusieurs espaces entre champs appariés ; normalisation Unicode NFC.
- **Lignes de constat** (hors blocs de code ```` ``` ````) : `- <N°> — <gravité> — \`<fichier:ligne>\` — <scénario concret>`. La gravité est lue **uniquement en deuxième position** (`bloquant`, `à corriger`, `suggestion`). L'emplacement accepte une plage (`app/x.ts:12-18`), un chemin à crochets (`pages/[id].vue:3`) et plusieurs emplacements séparés par des virgules. Un ancien constat se rappelle sous la forme `- <ID> — fermé. …` ou `- <ID> — écarté. …`. Le statut se termine à la fin de la ligne ou par une ponctuation (`.`, `,`, `;`, `:`). Une ligne de constat dont la gravité ou la clôture est mal formée fait refuser l’avis. Toute autre ligne contenant « bloquant », même entre soulignés (`_bloquant_`), fait refuser l'avis. Une puce qui commence par un lot ou une version suivis d'un texte (`- L02 passé…`, `- v1 reste…`) est lue comme une phrase, sauf si elle contient un tiret ou deux-points après l'identifiant, une gravité en mot entier (« corriger », « suggestion », « bloquant », mais pas « corrigerait ») ou un emplacement `fichier:ligne`. Dans le doute, commencer la puce par un mot. Un relecteur qui n'a rien trouvé dit ce qu'il a vérifié.
- **Cohérence en-tête / corps** : le nombre annoncé par `Bloquants : N` dans l'en-tête doit être **strictement égal** au nombre de lignes `- <N°> — bloquant — …` dans le corps (avec des identifiants uniques pour tout le SHA), sinon la porte 4 échoue.
- **Avis mal formé** : un commentaire du propriétaire qui ressemble à un avis sur le SHA courant (ou sans SHA) mais ne respecte pas cet en-tête (par exemple entouré de ```` ``` ````, en gras `**Avis** :`, en liste ou en tableau) fait échouer la porte 4. Les tris, les réponses aux constats et les avis des anciens SHA sont ignorés.

Exemple complet d'avis avec un constat bloquant et un constat à corriger :

```text
Avis : relecture
SHA : 1111111111111111111111111111111111111111
Auteur du lot : Google   Auteur de l'avis : OpenAI
Bloquants : 1   À corriger : 1   Suggestions : 0
Assouplissements acceptés : aucun

- R1 — bloquant — `start/env.ts:26` — En production, `APP_URL=https://gifts.test?` démarre alors que le suffixe `?` est refusé par la spec.
- R2 — à corriger — `docs/deployment.md:24` — La doc présente `TRUSTED_PROXIES` comme actif avant L03.
```

Un « À corriger » est corrigé dans la PR ou noté dans la feuille de route avec le lot qui le traitera. Une « Suggestion » peut être écartée sans suite.

Pour écarter un constat **bloquant** sur le même SHA sans nouveau commit, le propriétaire publie deux commentaires distincts et successifs sur la PR, après l’avis. Chaque ligne est en texte brut, hors bloc de code et hors citation. Si le propriétaire modifie l’écartement après l’accord, il publie un nouvel accord. Le `Relecteur` de l'accord doit venir d'un fournisseur **différent à la fois de l'auteur du lot et de l'auteur de l'avis qui a posé le constat** :

Premier commentaire

```text
Écartement : R1 | SHA : 1111111111111111111111111111111111111111 | Raison : cas déjà couvert par le contrôle d'origine exacte
```

Second commentaire

```text
Accord écartement : R1 | SHA : 1111111111111111111111111111111111111111 | Relecteur : Anthropic
```

Pour un **assouplissement** (porte 5), le corps de la PR (écrite par le propriétaire) contient une ligne par constat, selon son chemin relatif complet entre accents graves, et l'avis `relecture` la recopie à l'identique dans `Assouplissements acceptés` :

```text
Assouplissement : directive temporaire sur `app/services/example_service.ts`
```

Le job `criteria` refuse toujours un test ignoré ou non analysable, même si la porte 5 accepte un assouplissement. En l’absence d’assouplissement, omettre la ligne dans le corps de la PR.

## Contrôles d'un lot
| Niveau | Contrôles |
|---|---|
| **Ordinaire** | Relecture. Visuel si un écran change |
| **Surveillé** | Comme ordinaire, plus une attaque |
| **Sensible** | Auteur et relecteur les plus solides disponibles, plus une attaque par un troisième agent. Visuel si un écran change |

Une PR qui ne termine aucun lot exige une relecture et une attaque, ainsi qu’un avis visuel si elle touche un écran. Une PR de suivi relève de la procédure décrite plus haut.

### Attaque
L'attaquant reçoit [secrecy.md](secrecy.md), la spec et la branche. Il ne commente pas le style : il **essaie** d'apprendre un secret, d'agir sans en avoir le droit ou d'atteindre le réseau privé. Il exécute l'application avec les données de démo, écrit des requêtes et des tests, et cherche d'abord les chemins que la suite anti-spoil ne parcourt pas. Une fuite trouvée devient un test avant d'être corrigée. Son avis liste les essais faits, réussis ou non.

### Visuel
Toute modification sous `inertia/` ou `resources/views/` exige cet avis. Captures de chaque écran modifié aux formats téléphone **et** ordinateur, avec les données de démo. Comparées à la [maquette](mockups/README.md) et à [ui.md](ui.md) : composition, alignements, survol et curseur, textes coupés, noms longs, page vide, texte à 200 %.

## Question imprévue
| Situation | Que faire |
|---|---|
| Réversible : mot, disposition, détail non précisé | Choisir le plus simple, l'écrire au [journal](decisions.md), continuer |
| Deux docs se contredisent | [secrecy.md](secrecy.md) l'emporte, puis la spec de feature, puis les autres. Corriger la doc fautive dans la PR |
| Touche au **secret**, à la **sécurité**, à une **perte de données** ou au **périmètre** | Ne pas décider. Lot « en attente », question écrite dans la feuille de route, continuer avec un lot qui n'en dépend pas |
| Plus aucun lot possible | S'arrêter et prévenir l'utilisateur |

Une question en attente donne le contexte, les possibilités, une recommandation, et ce qu'elle bloque.

## Jalons
À la fin de chaque jalon, le pilote **s'arrête**. Aucun lot du jalon suivant ne commence sans l'accord de l'utilisateur. Il lui remet, en une page :
- ce qui marche, et un parcours d'essai de 10 minutes, étape par étape, avec les Comptes de démo ;
- les décisions du journal depuis le jalon précédent ;
- les questions en attente et les constats reportés ;
- les vérifications manuelles prévues par les specs.

Les essais sur un vrai téléphone demandent une adresse **HTTPS** d'essai, préparée par l'utilisateur : les passkeys ne fonctionnent pas sur une simple adresse IP.

Les retours de l'utilisateur deviennent des lots ou des corrections de specs avant de reprendre. Le jalon suivant démarre avec un **pilote neuf**, qui ne connaît que le dépôt.

### Premier lot
Le lot L01 met aussi le protocole à l'essai. À sa fin, le pilote note dans la feuille de route le nombre d'allers-retours et de constats bloquants. Si l'auteur accumule les bloquants, la répartition des modèles est revue avant L02.

## Reprendre après une interruption
L'état est dans le dépôt, jamais dans la mémoire d'un agent. Un pilote qui démarre lit `AGENTS.md`, ce protocole et la feuille de route, puis regarde les PR ouvertes et la CI de `main`. Un worktree sans PR est examiné avant d'être supprimé : on ne jette pas de travail non poussé.

Le pilote n'attend pas en interrogeant un agent en boucle : il est prévenu à la fin.

## Interdits
- Déployer, poser un tag, publier une image, se connecter au serveur.
- Utiliser des données ou des noms réels. Les données de démo sont inventées.
- Écrire un secret dans le dépôt, un journal, une PR ou une mission.
- Envoyer sur `main` sans PR, forcer l'historique de `main`, changer la visibilité du dépôt.
- Ajouter une fonction [hors périmètre](vision.md#hors-périmètre-de-la-v1).
- Ajouter une dépendance sans dire dans la PR ce qu'elle apporte que la stack n'a pas.
