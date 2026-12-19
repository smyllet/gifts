# Vision

## Pourquoi
Dans une famille, les idées de cadeaux circulent par messages : on offre deux fois la même chose, on se trompe d'édition, ou on gâche une surprise. **Gifts** réunit les listes de chacun, montre aux autres ce qui est déjà pris, et ne le dit jamais à la personne qui recevra le cadeau.

L'application est privée : elle sert un cercle de famille et d'amis, sur une seule instance, sans inscription publique.

## Pour qui
- **Ceux qui utilisent l'application**, des adolescents aux grands-parents, surtout sur téléphone.
- **Ceux qui ne l'utilisent pas** (un enfant, un grand-père sans smartphone) : leurs listes existent quand même, et un Manager agit pour eux.
- **Les Invités**, qui ouvrent une liste par un lien sans créer de Compte.

## Principes
1. **Le secret passe avant tout.** Entre une fonction pratique et un risque de révéler un cadeau, on renonce à la fonction. Règles : [secrecy.md](secrecy.md).
2. **Se connecter sans rien retenir.** Ni mot de passe ni adresse e-mail.
3. **Lisible par tous.** Gros boutons, peu de choix par écran, des mots simples.
4. **Rien ne sort du cercle.** Pas de statistiques, de publicité, de service tiers ni d'indexation.

## Ce que l'application promet, et ce qu'elle ne promet pas
Elle promet que **personne n'apprend par accident** ce qu'on va lui offrir.

Elle ne protège pas contre la triche volontaire. Trois cas sont connus et acceptés :
- un Destinataire sans session ouvre son propre lien de partage et répond qu'il n'est pas lui ;
- un Admin crée un lien de récupération pour le Compte d'un autre et s'en sert. La vraie titulaire s'en aperçoit : ses appareils sont déconnectés ;
- deux personnes partagent un appareil resté connecté.

## Périmètre de la v1
| Feature | Spec |
|---|---|
| Installation, premier Admin, santé | [01](features/01-instance.md) |
| Connexion par passkey, appareils, récupération | [02](features/02-auth.md) |
| Administration : Personnes, Groupes, invitations | [03](features/03-admin.md) |
| Managers | [04](features/04-managers.md) |
| Listes et visibilité | [05](features/05-lists.md) |
| Souhaits, variantes, images | [06](features/06-wishes.md) |
| Réservations | [07](features/07-reservations.md) |
| Surprises | [08](features/08-surprises.md) |
| Mes cadeaux | [09](features/09-my-gifts.md) |
| Liens de partage | [10](features/10-share-links.md) |
| Pré-remplissage depuis un lien | [11](features/11-link-preview.md) |
| Application installable | [12](features/12-pwa.md) |
| Notifications | [13](features/13-notifications.md) |
| Après l'occasion | [14](features/14-after-occasion.md) |

## Hors périmètre de la v1
Tirage au sort (Secret Santa), cadeaux à plusieurs, montants et cagnottes, commentaires entre acheteurs, quantités, listes à deux Destinataires, admins de Groupe, fusion de deux Personnes, e-mails, autres langues que le français, mise à jour en direct, thème sombre, API publique.

Un agent n'ajoute rien de cette liste « en passant ».

## Échéance
Pas de date imposée, la qualité d'abord. Rodage sur les anniversaires de 2027, prêt pour Noël 2027.
