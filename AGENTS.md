# Gifts

Application privée de listes de cadeaux. **Une règle l'emporte sur toutes les autres : personne n'apprend par l'application ce qu'on va lui offrir.** Elle est définie dans [docs/secrecy.md](docs/secrecy.md), à lire avant de toucher à une Liste, un Souhait, une Réservation, une Surprise, une notification ou une image.

## Où trouver quoi
| Besoin | Document |
|---|---|
| Vocabulaire, à respecter partout | [GLOSSARY.md](GLOSSARY.md) |
| Périmètre et principes | [docs/vision.md](docs/vision.md) |
| Le secret, la suite anti-spoil | [docs/secrecy.md](docs/secrecy.md) |
| Stack, conventions de code, tests, CI | [docs/architecture.md](docs/architecture.md) |
| Tables et noms dans le code | [docs/data-model.md](docs/data-model.md) |
| Interface et maquettes | [docs/ui.md](docs/ui.md) |
| Règles d'une feature et ses critères | [docs/features/](docs/features/) |
| Prochain lot et avancement | [docs/roadmap.md](docs/roadmap.md) |
| Façon de travailler, portes, relecture | [docs/protocol.md](docs/protocol.md) |
| Pourquoi ce choix | [docs/adr/](docs/adr/), [docs/decisions.md](docs/decisions.md) |
| Installation et publication | [docs/deployment.md](docs/deployment.md) |

## Règles
- Lire la spec de la feature avant de coder. Ce qu'elle ne dit pas : [question imprévue](docs/protocol.md#question-imprévue).
- La doc change dans la même PR que le comportement.
- Lire un Secret passe par `SecrecyService`, sans exception.
- Consulter [Besoin → brique](docs/architecture.md#besoin--brique) avant d'écrire une abstraction ou d'ajouter un paquet.
- Textes de l'interface en français dans `resources/lang/fr/`. Code, commits et tests en anglais.
- Ne jamais affaiblir un test ou une porte pour faire passer une PR.
- Données de démo inventées. Aucun secret ni nom réel dans le dépôt.

## Commandes
Créées par les premiers lots ; tenir cette liste à jour.

| Commande | Effet |
|---|---|
| `pnpm dev` | Serveur de développement |
| `pnpm build` | Build de production (serveur + Vite client/SSR) |
| `pnpm check` | Lint, typecheck, tests `unit` et `functional`, `check:criteria` : à passer avant d'ouvrir une PR |
| `pnpm check:criteria` | Vérifie la couverture des critères des lots faits (`scripts/check_criteria.ts`) |
| `pnpm test unit` / `functional` / `docker` / `secrecy` / `browser` | Une suite Japa |
| `pnpm gates --pr N` | Portes de fusion sur le dernier SHA distant de la PR |
| `node ace maintenance:run` | Entretien périodique de l'instance |
| `node ace db:backup` | Archive la base et les images dans `backups/`, pendant que l'application tourne |
| `node ace db:import <archive>` | Ajoute à `backups/` une archive lue sur l'entrée standard, une fois vérifiée |
| `node ace db:restore <archive>` | Remplace les données par celles d'une archive, application arrêtée |
| `pnpm dev:setup` | Prépare `.env`, la base et les données de démo |
| `node ace admin:invite "Prénom"` | Crée une Personne et affiche son Invitation pour un Compte Admin |
| `node ace admin:recover --person=<id>` | Affiche un lien de récupération pour un Compte Admin |
| `node scripts/icons.ts` | Redessine les icônes de `public/icons/` depuis `assets/icon.svg` |
| `pnpm dev:login <prénom>` | Affiche un lien de connexion à un Compte de démo |

## Définition du fini
- [ ] Chaque critère du lot a un test qui porte son identifiant, vu échouer avant le code.
- [ ] Chaque nouvelle route est dans `tests/secrecy/routes.ts`, avec le titre du test Japa de la suite `secrecy` qui l'exerce.
- [ ] Cas de refus testés : autre membre, autre Groupe, Admin, sans session.
- [ ] Transactions : toutes les requêtes reçoivent le client de la transaction ; ni réseau ni image dedans.
- [ ] Écrans conformes aux maquettes, utilisables au clavier, sans erreur en console.
- [ ] Données de démo complétées pour voir la feature.
- [ ] Docs, journal des décisions et statut du lot à jour.
- [ ] `pnpm check` passe.

## Commits et PR
Conventional Commits en anglais, sur une ligne courte (`feat: reserve a wish`). Branche `lot/LNN-nom`. La PR indique le lot, les critères couverts, les décisions prises, et ce qui n'a pas pu être vérifié.

## Relecture
Lire d'abord la spec, puis le diff, puis le code autour. Chercher ce qui est **faux**, pas ce qu'on aurait écrit autrement. Ne pas se fier à la description de la PR : vérifier.

1. **Secret** : un chemin atteint-il D ? Props, erreurs, compteurs, ordre, textes, images, notifications, statuts 403/404 différents.
2. **Droits** : contrôlés par le serveur, à chaque route, pour l'Acteur et pour le Bénéficiaire.
3. **Spec** : chaque règle est-elle appliquée, y compris celles sans critère ?
4. **Tests** : échoueraient-ils si la règle était cassée ? Un test qui vérifie seulement un statut 200 ne prouve rien.
5. **Données** : concurrence, suppression en cascade, transaction incomplète.
6. **Simplicité** : code mort, abstraction inutile, brique du framework réécrite.
7. **Registre anti-spoil** : signaler en relecture tout scénario remplacé par une exemption dans `tests/secrecy/routes.ts`.
8. **Docs** : cohérentes avec le code et entre elles.

Gravités : **bloquant** (secret, sécurité, perte de données, critère non tenu, test trompeur), **à corriger**, **suggestion**. Chaque constat donne `fichier:ligne` et le scénario qui échoue. Format : [avis](docs/protocol.md#format-dun-avis).
