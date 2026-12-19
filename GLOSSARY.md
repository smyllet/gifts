# Gifts

Application privée de listes de cadeaux pour un cercle de famille et d'amis : chacun voit ce que les autres souhaitent, sans jamais apprendre ce qu'on va lui offrir.

## Language

### Les gens

**Personne**:
Quelqu'un à qui on peut offrir des cadeaux, qu'il utilise l'application ou non. Toute liste appartient à une Personne.
_Avoid_: Utilisateur, membre, profil, bénéficiaire

**Compte**:
Le moyen de se connecter à l'application, relié à une Personne.
_Avoid_: Utilisateur, login

**Groupe**:
Un ensemble de Personnes qui peuvent voir les listes les unes des autres. Une Personne peut appartenir à plusieurs Groupes.
_Avoid_: Cercle, famille, foyer

**Manager**:
Une Personne ayant un Compte et autorisée à agir au nom d'une autre Personne : gérer ses Listes et réserver pour elle. Une Personne peut avoir plusieurs Managers, même après avoir obtenu son propre Compte, et choisit alors elle-même les suivants si elle le souhaite.
_Avoid_: Tuteur, gérant, délégué, administrateur

**Admin**:
Une Personne ayant un Compte et chargée de l'instance : créer les Personnes et les Groupes, inviter, nommer les Managers, rétablir un accès perdu. Le secret des Réservations s'applique à lui comme aux autres.
_Avoid_: Administrateur de groupe, modérateur

**Invitation**:
Une adresse à usage unique, créée pour une Personne précise, qui lui permet d'ouvrir son Compte.
_Avoid_: Lien de partage, lien de groupe

**Invité**:
Quelqu'un qui consulte une Liste par un Lien de partage, sans Compte. Il voit, mais ne réserve pas.
_Avoid_: Visiteur, anonyme

**Lien de récupération**:
Une adresse à usage unique, créée par un Admin, qui rend l'accès à un Compte dont tous les appareils sont perdus.
_Avoid_: Réinitialisation, mot de passe oublié

**Lien d'appareil**:
Une adresse à usage unique et de courte durée, créée depuis un Compte connecté pour en ouvrir l'accès sur un autre appareil.
_Avoid_: Code de connexion, appairage

### Les cadeaux

**Liste**:
Un ensemble de Souhaits appartenant à une Personne, avec un nom et une date d'occasion facultative. Elle est visible dans les Groupes choisis ; sans Groupe, c'est un brouillon.
_Avoid_: Wishlist, événement

**Destinataire**:
La Personne à qui appartient la Liste, considérée du point de vue du secret : elle ne doit rien apprendre des Réservations ni des Surprises qui concernent ses Listes.
_Avoid_: Propriétaire, bénéficiaire

**Réservation**:
L'engagement d'une Personne à offrir un Souhait d'une Liste, d'abord « réservé » puis « acheté ». Les deux états et le nom sont visibles des autres Personnes, jamais du Destinataire. Un Invité voit seulement « déjà réservé ».
_Avoid_: Prise, achat, commande

**Lien de partage**:
Une adresse qui ouvre une Liste sans Compte. Elle présente la vue neutre tant que l'Invité n'a pas confirmé ne pas être le Destinataire.
_Avoid_: Lien public, invitation

**Vue neutre**:
La Liste telle que la voit son Destinataire : aucune trace de Réservation ni de Surprise.
_Avoid_: Vue publique, vue anonyme

**Souhait**:
Ce qu'une Personne aimerait recevoir, inscrit sur une de ses Listes. Un Souhait n'attend qu'un seul cadeau, et ne porte qu'une Réservation à la fois.
_Avoid_: Cadeau, article, produit, item

**Variante**:
Une des versions acceptables d'un même Souhait (« édition standard ou collector »). La Réservation porte sur le Souhait entier et indique la Variante choisie.
_Avoid_: Option, déclinaison

**Surprise**:
Une idée de cadeau ajoutée à la Liste de quelqu'un par une autre Personne. Elle est couverte par le même secret que les Réservations : le Destinataire ignore qu'elle existe.
_Avoid_: Idée cachée, cadeau hors liste

**Coup de cœur**:
La marque qu'un Destinataire met sur les Souhaits qui lui feraient le plus plaisir.
_Avoid_: Favori, priorité

**Brouillon**:
Une Liste partagée avec aucun Groupe. Seuls son Destinataire et les Managers de celui-ci la voient, sauf par un Lien de partage.
_Avoid_: Liste privée, liste cachée

**Mes cadeaux**:
Tout ce qu'une Personne s'est engagée à offrir, avec ce qui a changé depuis sa Réservation.
_Avoid_: Mes achats, panier, commandes

**Secret**:
Tout ce qui révèle l'existence ou le contenu d'une Réservation ou d'une Surprise. Il n'est jamais communiqué au Destinataire concerné.
_Avoid_: Spoil, information masquée
