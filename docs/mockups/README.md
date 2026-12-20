# Maquette

**Statut : validée par l'utilisateur le 20 décembre 2026.** Elle remplace les maquettes statiques du 19 décembre.

[index.html](index.html) est une maquette interactive de tous les écrans, aux formats téléphone et ordinateur, avec des données inventées. Marie y est connectée : Admin, Manager de Papy, de Léo et de Mamie. Les actions sont simulées et rien n'est enregistré.

Pour l'ouvrir : `python3 -m http.server 4173 --bind 127.0.0.1 --directory docs/mockups`, puis <http://127.0.0.1:4173/>.

## Ce qui fait foi
- Pour la composition, les tailles, les couleurs, les états des boutons et les panneaux : la maquette.
- Pour les règles, les droits et les textes entre guillemets : la [spec](../features/) de la feature.
- Son code est jetable. On en reprend les valeurs et les tracés, pas la structure : l'application utilise [shadcn-vue](../ui.md#composants).

## Écrans
| Écran | Adresse | Captures | Lots |
|---|---|---|---|
| Accueil | `#accueil` | [téléphone](captures/tel-accueil.webp), [ordinateur](captures/ordi-accueil.webp) | L07 |
| Mes listes | `#listes` | [téléphone](captures/tel-listes.webp), [ordinateur](captures/ordi-listes.webp) | L07 |
| Liste de Léa, vue par Marie | `#liste/lea-noel` | [téléphone](captures/tel-liste-lea-noel.webp), [ordinateur](captures/ordi-liste-lea-noel.webp) | L07 à L11 |
| Liste de Marie, vue par elle-même | `#liste/marie-noel` | [téléphone](captures/tel-liste-marie-noel.webp), [ordinateur](captures/ordi-liste-marie-noel.webp) | L07, L08 |
| Souhait | `#souhait/w1` | [téléphone](captures/tel-souhait-w1.webp), [ordinateur](captures/ordi-souhait-w1.webp) | L08 à L10 |
| Mes cadeaux | `#cadeaux` | [téléphone](captures/tel-cadeaux.webp), [ordinateur](captures/ordi-cadeaux.webp) | L12 |
| Notifications | `#notifications` | [téléphone](captures/tel-notifications.webp), [ordinateur](captures/ordi-notifications.webp) | L17 |
| Moi | `#moi` | [téléphone](captures/tel-moi.webp), [ordinateur](captures/ordi-moi.webp) | L06a, L06b |
| Personnes | `#personnes` | [téléphone](captures/tel-personnes.webp), [ordinateur](captures/ordi-personnes.webp) | L06a, L06b |
| Fiche d'une Personne | `#personne/papy` | [téléphone](captures/tel-personne-papy.webp), [ordinateur](captures/ordi-personne-papy.webp) | L06a, L06b |
| Groupes | `#groupes` | [téléphone](captures/tel-groupes.webp), [ordinateur](captures/ordi-groupes.webp) | L06a |
| Fiche d'un Groupe | `#groupe/famille` | [téléphone](captures/tel-groupe-famille.webp), [ordinateur](captures/ordi-groupe-famille.webp) | L06a, L06b |
| Connexion | `#connexion` | [téléphone](captures/tel-connexion.webp), [ordinateur](captures/ordi-connexion.webp) | L06a |
| Invitation | `#invitation/mamie` | [téléphone](captures/tel-invitation.webp), [ordinateur](captures/ordi-invitation.webp) | L06a, L06b |
| Lien de partage, vu par un Invité | `#partage/lea-noel` | [téléphone](captures/tel-partage-lea-noel.webp), [ordinateur](captures/ordi-partage-lea-noel.webp) | L13 |

Les panneaux et les menus ne sont pas capturés : les ouvrir dans la maquette. Les pages de récupération, de lien d'appareil et d'erreur reprennent la colonne de l'Invitation.

Les vignettes d'une Liste sont les images des premiers Souhaits qui en ont une, trois au plus : elles ne dépendent jamais d'un secret.

## Couleurs
Le code emploie le nom de la première colonne. Une couleur se combine avec n'importe quelle forme.

| Code | Nom affiché | Fond | Avatar | Trait |
|---|---|---|---|---|
| `rose` | Rose | `#FDE2EC` | `#F7B5CE` | `#B8567D` |
| `apricot` | Abricot | `#FFE9DC` | `#FFB98F` | `#B0552A` |
| `yellow` | Jaune | `#FEF3C7` | `#FDE07A` | `#9A7616` |
| `lime` | Tilleul | `#EFF8CC` | `#CDE86B` | `#5F7F14` |
| `sage` | Sauge | `#DCEEDC` | `#9CCB9C` | `#3A7A42` |
| `mint` | Vert d'eau | `#D6F5EA` | `#9AE5CC` | `#2E856B` |
| `turquoise` | Turquoise | `#D6F6F7` | `#95E3E6` | `#288287` |
| `sky` | Bleu ciel | `#DDF0FF` | `#A7D8FF` | `#3F7EB3` |
| `periwinkle` | Pervenche | `#E0E9FF` | `#B2C8FF` | `#4768B5` |
| `lavender` | Lavande | `#EAE6FF` | `#C7BCFF` | `#6B5BB5` |
| `lilac` | Lilas | `#F7E4FC` | `#E3B4F2` | `#9B51B3` |
| `mist` | Brume | `#E4ECF5` | `#B8CAE0` | `#546E8C` |

## Formes
Les tracés sont dans l'objet `shapes` de [app.js](app.js), sous le nom de la deuxième colonne.

| Code | Tracé | Nom affiché |
|---|---|---|
| `clover` | `trefle` | Trèfle |
| `square` | `carre` | Carré |
| `arch` | `arche` | Arche |
| `medallion` | `medaillon` | Médaillon |
| `flower` | `fleur` | Fleur |
| `circle` | `cercle` | Cercle |
| `diamond` | `losange` | Losange |
| `hexagon` | `hexagone` | Hexagone |
| `pill` | `gelule` | Gélule verticale |
| `pentagon` | `pentagone` | Pentagone |
| `capsule` | `couchee` | Gélule horizontale |
| `shield` | `ecusson` | Écusson |

## Crédits

Polices Bricolage Grotesque et Nunito (SIL OFL 1.1). Icônes Lucide (ISC). Photos de Wikimedia Commons :

| Image | Licence | Page |
|---|---|---|
| casque | CC0 | <https://commons.wikimedia.org/wiki/File:Headphones_(56330).jpg> |
| jeu | CC0 | <https://commons.wikimedia.org/wiki/File:Board_game_pieces.jpg> |
| echarpe | Domaine public | <https://commons.wikimedia.org/wiki/File:Small_Homemade_Knitted_Scarf_-_DPLA_-_fcde1f6bb3c41863d0b2f99f6d5379b3_(page_1).jpg> |
| theiere | Domaine public | <https://commons.wikimedia.org/wiki/File:Teapot_2010_G1.jpg> |
| theiere-ancienne | CC0 | <https://commons.wikimedia.org/wiki/File:Teapot_MET_DP-13600-002.jpg> |
| assiettes | CC0 | <https://commons.wikimedia.org/wiki/File:Dinnerware_setup_(Unsplash).jpg> |
| appareil | CC0 | <https://commons.wikimedia.org/wiki/File:Knit_scarf_and_camera_(Unsplash).jpg> |
| lampes | CC0 | <https://commons.wikimedia.org/wiki/File:Retro_desk_lamp.jpg> |
