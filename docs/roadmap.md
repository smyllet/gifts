# Feuille de route

Les lots se font dans l'ordre. `scripts/check_criteria.ts` lit ces tableaux : garder leur forme.

- **Statut** : `à faire`, `en attente`, `fait`. La PR du lot le passe à `fait`.
- **Niveau** : [contrôles demandés](protocol.md#contrôles-dun-lot).
- Chaque critère appartient à **un seul** lot : celui où il devient entièrement vérifiable. Un lot antérieur construit déjà ce qu'il peut.
- **Un lot étend les tests existants** quand il ajoute un chemin : nouvelle route dans le registre anti-spoil, nouveau lecteur, nouvelle page dans SEC-2, SEC-3, SEC-8 et SEC-9. Le lecteur « lien de partage » de SEC-2 est là depuis L13.
- Un état dont l'écran vient plus tard est posé directement en base par les tests.
- Une table est créée avec toutes ses colonnes par le premier lot qui l'utilise.

## Avant de commencer
- [x] Specs relues par l'utilisateur
- [x] Maquettes validées dans `docs/mockups/`, remplacées par la maquette interactive validée le 20 décembre 2026

## Jalon 1 — Socle
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L01 | Projet, SQLite, CI, image Docker, `pnpm check`, `check_criteria`, `gates`, `maintenance:run` | surveillé | — | INS-5, INS-8, INS-9, DEP-4 | fait |
| L02 | Ossature de l'interface, erreurs, textes, suite navigateur, registre des routes, harnais « deux mondes » vide, `dev:setup` | surveillé | L01 | INS-6, INS-7, SEC-1 | fait |
| L03 | Connexion, invitations, `admin:invite`, `dev:login` | sensible | L02 | INS-1, INS-2, INS-4, AUTH-1, AUTH-2, AUTH-3, AUTH-4, AUTH-5, AUTH-6, AUTH-10, AUTH-12, AUTH-13, AUTH-14, AUTH-15, AUTH-16, SEC-9, DEP-3 | fait |
| L04 | Appareils et récupération, page Moi | sensible | L03 | INS-3, AUTH-7, AUTH-8, AUTH-9, AUTH-11 | fait |
| L05 | Administration : Personnes, Groupes, Admins | ordinaire | L04 | ADM-1, ADM-2, ADM-4, ADM-5, ADM-6, ADM-7, ADM-13, ADM-14 | fait |
| L06 | Managers | ordinaire | L05 | MGR-1, MGR-4, MGR-6, MGR-7, MGR-8, MGR-9 | fait |

## Jalon 1 bis — Interface
Demandé après l'essai du jalon 1 : écrans mal alignés, navigation confuse, boutons sans réaction. Le pilote s'arrête à la fin, comme pour tout jalon.

| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L06a | Briques shadcn-vue, navigation téléphone et ordinateur, écrans déjà livrés refaits selon la maquette | ordinaire | L06 | UI-1, UI-2, UI-3, UI-4, UI-5, UI-6 | fait |
| L06b | Couleur et forme des Personnes, avatars, ajouts multiples | surveillé | L06a | ADM-15, ADM-16, ADM-17, ADM-18, ADM-19, MGR-11, MGR-12 | fait |

Consignes :
- **L06a** remplace les composants écrits à la main, sans en garder deux versions. Les routes et les règles serveur ne changent pas. Les avatars attendent L06b.
- **L06b** : la migration, dans ses deux sens, ne recrée ni ne supprime `people`, car les Comptes, les appartenances aux Groupes et les Managers partiraient en cascade. Sur SQLite, `dropColumn`, `alter` et `setNullable` de Knex recréent la table sans le dire, et `foreign_key_check` ne voit pas cette perte. Employer `ALTER TABLE` en SQL brut : ajouter une colonne avec son `CHECK`, y copier les valeurs, supprimer l'ancienne, renommer la nouvelle. C'est aussi ainsi que `color`, qui existe déjà, reçoit son `CHECK`. Un test exécute `up` puis `down` sur une base remplie et compte Comptes, Passkeys, appartenances et Managers. La nouvelle route entre dans `tests/secrecy/routes.ts`. Les données de démo portent des avatars variés.
- Les écrans des Listes, des Souhaits et des cadeaux restent dans leurs lots, avec la maquette comme référence.

## Jalon 2 — Cœur
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L07 | Listes, visibilité, accueil | surveillé | L06b | LST-1, LST-2, LST-3, LST-4, LST-5, LST-6, LST-7, LST-8, LST-11, LST-12, LST-14, ADM-11, ADM-12, MGR-2, MGR-5 | fait |
| L08 | Souhaits, variantes, ordre, images | ordinaire | L07 | WSH-1, WSH-2, WSH-3, WSH-4, WSH-5, WSH-6, WSH-7, WSH-8, WSH-9, WSH-12, WSH-13 | fait |
| L09 | `SecrecyService`, réserver pour soi, copie et retrait, suite anti-spoil | sensible | L08 | RSV-1, RSV-2, RSV-5, RSV-6, RSV-10, RSV-11, RSV-13, WSH-10, SEC-2, SEC-3, SEC-5, SEC-6, SEC-7 | fait |
| L10 | Réserver au nom de quelqu'un, libération par un Admin, perte d'accès, suppressions, Vue neutre | sensible | L09 | RSV-3, RSV-4, RSV-7, RSV-8, RSV-9, RSV-12, RSV-14, MGR-10, LST-9, ADM-8, ADM-9, ADM-10, SEC-8 | fait |
| L11 | Surprises | sensible | L10 | SUR-1, SUR-2, SUR-3, SUR-4, SUR-5, SUR-6, SUR-7, SUR-9, ADM-3, LST-13 | fait |
| L12 | Mes cadeaux | surveillé | L11 | GFT-1, GFT-2, GFT-3, GFT-4, GFT-5, GFT-6, GFT-7, GFT-8, GFT-9, GFT-10, GFT-11, MGR-3, WSH-11 | fait |

## Jalon 3 — v1
| Lot | Contenu | Niveau | Dépend de | Critères | Statut |
|---|---|---|---|---|---|
| L13 | Liens de partage | sensible | L12 | SHR-1, SHR-2, SHR-3, SHR-4, SHR-5, SHR-6, SHR-7, SHR-8, SHR-9, SHR-10, SHR-11, SUR-8, LST-10, SEC-4 | fait |
| L14 | Après l'occasion | ordinaire | L12 | END-1, END-2, END-3, END-4, END-5, END-6, END-7, END-8, END-9 | fait |
| L15 | Pré-remplissage depuis un lien | surveillé | L12 | PRE-1, PRE-2, PRE-3, PRE-4, PRE-5, PRE-6, PRE-7, PRE-8, PRE-9 | fait |
| L16 | Application installable | ordinaire | L12 | PWA-1, PWA-2, PWA-3, PWA-4, PWA-5 | fait |
| L17 | Notifications et push | surveillé | L14, L15, L16 | NTF-1, NTF-2, NTF-3, NTF-4, NTF-5, NTF-6, NTF-7, NTF-8, NTF-9, NTF-10, NTF-11, NTF-12, NTF-13, NTF-14 | fait |
| L18 | Sauvegarde, entretien, publication, guide d'installation | ordinaire | L17 | DEP-1, DEP-2 | fait |

## Questions en attente
_Aucune._

## Constats reportés
- **R511** → prochain lot, avant la v1 : dans `app/services/restore.ts`, `existsSync` prend une erreur de lecture du disque pour une absence. Dans `replaceData`, les images ou la base d'avant la restauration sont alors perdues pour de bon, parfois avec le message « Restored ». Dans `finishUndo`, le marqueur est retiré alors que ces données sont encore dans `before-restore-…`, et l'application peut démarrer sans elles. Reproduit en simulant l'erreur. D'ici là, copier `storage` avant de restaurer.
- **R512** → prochain lot, avec R511 : après deux erreurs du disque de suite, le message de `db:restore` peut situer les anciennes données dans `before-restore-…` alors qu'elles sont à leur place. Aucune donnée n'est perdue.
- **R513** → prochain lot : au pré-remplissage, un prix Amazon écrit « €1 249 », symbole devant et sans centimes, reste vide.
- **R514** → prochain lot : dans un titre repris du lien, un UUID placé au début fait aussi retirer une lettre isolée à la fin (« USB type A » devient « USB type »).

## Bilan des lots
| Lot | PR | Allers-retours | Bloquants trouvés | Remarque |
|---|---|---|---|---|
| L01 | #1 | 3 | 28 | Presque tous dans le code des portes. Répartition revue avant L02. Deux abandons d'agent pendant les corrections. L'utilisateur avait permis jusqu'à cinq allers-retours pour ce lot ; trois ont suffi. |
| L02 | #5 | 1 | 2 | Registre qui ignorait les routes sans nom, et page vide en production quand le rendu serveur échouait. Une interruption d'agent pour limite d'usage, reprise sans remplacement. |
| L03 | #7 | 2 | 3 | Tests des passkeys incomplets, page connectée visible avec le bouton retour depuis un second onglet, puis plafond commun de défis ajouté par la première correction, qui permettait de bloquer la connexion de tous. Deux interruptions d'agent, en attaque et en correction, reprises par un autre fournisseur. |
| L04 | #9 | 1 | 1 | Un test de rattachement du lien d'appareil qui restait vert quand la règle était cassée. L'attaque a aussi montré qu'un téléphone retiré pouvait encore utiliser un code d'ajout déjà créé. |
| L05 | #13 | 1 | 1 | Le test des deux Admins simultanés restait vert sans la revérification des droits dans la transaction. Une interruption d'agent pour limite d'usage pendant la correction, terminée par un autre fournisseur sans rien refaire. |
| L06 | #15 | 1 | 1 | Le test qui refuse un Manager sans Compte passait grâce à une autre règle, celle qui interdit d'être son propre Manager. Le contrôle visuel a fait corriger un espacement et des messages de résultat perdus. Une interruption d'agent avant tout travail, relancée sans perte. |
| L06a | #19 | 2 | 0 | Le premier passage s'écartait trop de la maquette et le premier contrôle visuel n'en avait vu qu'une partie ; mesurer les styles a réglé le reste. La première correction avait retiré d'un test le parcours par Tab, ce qui a demandé un second aller-retour. Une interruption d'agent pour limite d'usage, reprise sans perte. |
| L06b | #21 | 1 | 1 | Le test d'ADM-15 restait vert quand `admin:invite` gardait l'avatar par défaut. Le contrôle visuel a fait corriger le survol, les virgules et les libellés ; la couleur de la forme choisie est reportée. L'auteur s'est arrêté faute de crédits après avoir poussé la PR, et la correction est passée à un autre fournisseur sans perte. Deux avis ont dû être remis en forme pour la porte 4. |
| L07 | #23 | 0 | 0 | Aucun constat au premier passage, ni en relecture, ni en attaque, ni au contrôle visuel. L'auteur avait cassé chaque règle une à une pour vérifier ses tests et mesuré les écrans contre la maquette avant d'ouvrir la PR. |
| L08 | #25 | 0 | 0 | Aucun constat en relecture. Le contrôle visuel a relevé trois défauts mineurs, reportés à L09 pour éviter un aller-retour. L'auteur avait cassé 53 règles une à une, ce qui lui a fait ajouter un test pour deux d'entre elles. |
| L09 | #28 | 3 | 11 | Fusionné avec la porte 4 en échec, par exception accordée par le propriétaire pour cette seule PR : un autre fournisseur a relu le lot jusqu'à la deuxième correction, mais sa dernière vérification a été arrêtée par un garde-fou avant tout travail. Les dernières corrections ont été attaquées puis relues par deux agents neufs du fournisseur de l'auteur, sans rien trouver de grave. Trois des bloquants viennent de la règle de lint (#27, un aller-retour), les autres surtout des pages de l'ancien Compte qui réapparaissaient dans un onglet après un changement de Compte. La règle avait d'abord été corrigée cas par cas ; une garde unique, placée avant tout autre script, a réglé l'ensemble. L'auteur avait écrit le code avant ses tests. |
| L10 | #30 | 4 | 3 | La Vue neutre a demandé l'essentiel des corrections : une adresse saisie à la main contournait la garde de l'onglet, puis le cookie qui la remplaçait expirait avant la session (même constat, rouvert). La garder côté serveur, avec la session, a réglé l'ensemble. Le troisième bloquant était un test trompeur, le code étant juste ; le quatrième aller-retour n'a changé que lui. Une relecture faite avant l'attaque et le contrôle visuel a évité de les refaire sur un mécanisme abandonné. Les tests de RSV-14, MGR-10 et SEC-8 ont été écrits après le code. Deux interruptions d'agent pour limite d'usage, reprises sans perte. |
| L11 | #32 | 4 | 2 | Deux bloquants, trouvés par la relecture d'un autre fournisseur après des attaques sans constat grave. En Vue neutre, une action répondait 409 si la Surprise existait et 404 sinon, ce qui disait lesquelles existent ; le même 409 vaut désormais pour tout identifiant, choix confirmé par le propriétaire. Et le droit était contrôlé avant la lecture du Secret, pas en même temps ; ce défaut datait de L09. Les deux premiers allers-retours portaient surtout sur l'écran, la reprise de L10 et ses constats reportés. Le lot a été écrit avant la fusion de L10, qu'il a fallu reprendre deux fois. Une interruption d'agent pour limite d'usage et un arrêt de la machine, repris sans perte. |
| L12 | #34 | 4 | 7 | Tous les bloquants viennent de la relecture d'un autre fournisseur ; l'attaque et le contrôle visuel n'avaient relevé que des défauts mineurs. Deux touchaient le secret : la Vue neutre était contrôlée avant de lire les cadeaux ou une image, et non en même temps. Une lecture commune l'a réglé pour toutes les pages d'une Liste, d'un Souhait, d'une Surprise et de « Mes cadeaux ». Les autres : une comparaison des Variantes incomplète ou fausse, « Je garde l'ancienne » permis avant l'achat, et deux Destinataires supprimés de même nom confondus. Le lot a été écrit avant la fusion de L11 ; le deuxième aller-retour servait surtout à reprendre ses règles. Une interruption d'agent pour limite d'usage et un arrêt de la machine, repris sans perte. |
| L13 | #42 | 3 | 7 | Tous les bloquants viennent de la relecture d'un autre fournisseur ; l'attaque n'en a trouvé aucun. La plupart touchent la durée de la réponse d'un Invité : cookie écrasé par une réponse tardive, page livrée après l'échéance, horloge du navigateur reculée, « Non » qui l'emportait avant l'heure. Les autres : partage encore permis en Vue neutre, Vue neutre perdue par la redirection, et un 404 qui se distinguait par ses en-têtes. |
| L14 | #41 | 2 | 4 | Tous les bloquants viennent de la relecture d'un autre fournisseur : copie de la Liste non utilisée quand la Personne gérée avait perdu l'accès, cadeau d'une Liste archivée mal classé après cette perte, écritures permises en Vue neutre, et un scénario anti-spoil qui ne relisait pas les Souhaits copiés. Le classement après perte d'accès a été choisi par le propriétaire. Le second aller-retour a retiré des données du lien l'indice qu'un Souhait « Reçu » avait été réservé. |
| L16 | #40 | 3 | 3 | Tous les bloquants viennent de la relecture d'un autre fournisseur. Un code saisi se perdait quand le réseau coupait. Les pages déjà vues restent consultables hors réseau par « Précédent » : règle gardée et précisée dans la spec, par décision du propriétaire. Le Souhait créé en double (R101) date de L08 ; il a été écarté avec l'accord d'un second relecteur et reporté à L18. |
| L15 | #44 | 1 | 11 | Sept bloquants trouvés par la relecture d'un autre fournisseur, quatre par l'attaque, dont un commun. Les plus graves : un seul Compte pouvait arrêter l'application par des lectures simultanées, faute de plafond et à cause d'erreurs tardives sans destinataire. Les autres : prix en dollars repris en euros, `localhost` accepté après une redirection, Vue neutre non contrôlée, emplacement d'un fichier affiché, et deux tests trompeurs. L'auteur, invité à chercher les cas voisins, a trouvé que le cache d'images dépassait aussi la mémoire prévue. |
| L17 | #46 | 2 | 6 | Tous les bloquants viennent de la relecture d'un autre fournisseur ; l'attaque en a retrouvé un et le contrôle visuel n'a relevé que des défauts mineurs. Un sixième est apparu après la première correction. La promesse d'une durée de réponse identique a été retirée de la spec, car `docs/secrecy.md` exclut les mesures de temps. En Vue neutre, un push est perdu et non retardé. La CI a aussi demandé une correction, deux fichiers de tests utilisant les mêmes clés de Liste. |
| L18 | #49 | 6 | 13 | Tous les bloquants viennent de la relecture d'un autre fournisseur ; le contrôle visuel n'a rien relevé. Les premiers touchaient surtout la sauvegarde et la restauration : archive coupée acceptée, archive en place écrasée par un import, démarrage pendant une restauration, données non synchronisées avant une coupure. Trois allers-retours de plus que la limite, chacun sur décision du propriétaire : chaque correction ajoutait du code ou une procédure, où la relecture trouvait un nouveau défaut. Les deux derniers bloquants venaient de textes du guide. Il aurait fallu simplifier la restauration dès la troisième correction. La publication de l'image par tag a été livrée à part (#48). La mise à jour entre deux versions publiées reste à essayer, faute de version publiée. |
