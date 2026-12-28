# 11 — Pré-remplir depuis un lien

## Objectif
Coller l'adresse d'un produit et obtenir son titre, son prix et sa photo, sans jamais dépendre de ce service.

## Règles métier
- Dans le formulaire d'un Souhait, d'une Variante ou d'une Surprise, coller un lien propose « Remplir depuis le lien ». Le résultat remplit **les champs vides seulement**, et tout reste modifiable.
- Sources, dans l'ordre : données structurées `Product` (JSON-LD), balises Open Graph, puis `<title>`. Amazon ne donne pas de données standard : sur ses sites seulement, le titre, le prix principal et la photo affichés par la fiche complètent ce qui manque, avant `<title>`. Sans prix principal, ou si son montant peut se lire de deux façons, le prix reste vide. Le prix n'est repris que s'il est en euros : le montant et sa devise viennent de la même source, sinon il n'y a pas de prix.
- L'image trouvée est copiée sur le serveur, comme un envoi ([06](06-wishes.md#images)).
- **Échouer est normal** : beaucoup de sites marchands refusent. Le lien est gardé, et le formulaire n'est jamais bloqué, même pendant l'attente.
- Page illisible : le titre est repris du lien si l'adresse en contient un (`…/Le-Petit-Prince` → « Le Petit Prince »), sans les identifiants ni les segments techniques. Seule l'adresse saisie compte, jamais celle d'une redirection, et le résultat est le même quelle que soit la cause. Le navigateur s'en charge : la réponse du serveur ne change pas.
- Le message dit ce qui a été ajouté et ce qui n'a pas été trouvé. Un champ déjà rempli n'est ni l'un ni l'autre. Pour une Variante, le titre s'appelle « Nom ».

| Cas | Message |
|---|---|
| Tout trouvé | « Titre, prix et photo ajoutés. » |
| Une partie | « Titre et photo ajoutés. Prix non trouvé. » |
| Titre repris du lien | « Page inaccessible. Titre repris du lien, à vérifier. » |
| Page illisible, rien à reprendre | « Page inaccessible. Champs à remplir manuellement. » |
| Rien à ajouter | « Aucun champ vide à remplir. » |
| Limite atteinte | « Limite de 30 liens par heure atteinte. » |

- La requête se présente comme un navigateur courant. Si le site refuse quand même, on s'arrête là : ni nouvel essai, ni captcha résolu, ni service intermédiaire.

### Sécurité
Le serveur visite une adresse choisie par quelqu'un : il ne doit pas servir de porte vers le réseau privé.
- `https` seulement, port 443, certificat valide, sans identifiants dans l'adresse. La même règle vaut pour chaque redirection et pour l'image.
- Un nom local (`localhost`, un nom sans point, `.local`, `.internal`, `.lan` et semblables) est refusé avant d'être résolu.
- L'adresse IP est résolue puis **toutes** les réponses DNS sont contrôlées : refus des adresses privées, locales, de lien local, réservées, multicast, et de leurs équivalents IPv6 (y compris IPv4 incluse dans IPv6). La connexion se fait vers l'adresse contrôlée, pour qu'une seconde résolution ne la change pas.
- Trois redirections au plus, chacune contrôlée de la même façon.
- 8 secondes au total, attente d'une place comprise. À la fin du délai, toute connexion est fermée, quelle que soit la réponse. Page : 5 Mo. Image : 10 Mo. Au-delà, la lecture s'arrête. La limite porte sur les données décompressées.
- Au plus **2 lectures à la fois** dans l'instance et **1 par Compte** ; les autres attendent leur tour, et un Compte qui vient de finir passe derrière ceux qui attendent. Les [photos envoyées](../architecture.md#images) prennent leur place dans la même file. La place couvre la page, son analyse et l'image. Elle est rendue quand le travail est vraiment fini, quelle que soit l'issue. Si le navigateur est parti avant son tour, aucune lecture ne commence.
- En Vue neutre, la route refuse comme les autres écritures, avant toute visite et sans compter dans la limite. Si la Vue neutre s'ouvre pendant la lecture, l'image n'est pas gardée.
- Type attendu : `text/html` pour la page, image reconnue par `sharp` pour l'image. Pas de SVG.
- Ni cookie, ni identifiant de l'instance ou de la personne : agent utilisateur d'un navigateur courant, le même pour toutes les instances, pas de `Referer`.
- Le texte trouvé est traité comme une saisie : mêmes limites, aucun HTML conservé.
- Les erreurs détaillées, celles du stockage comprises, vont dans le journal, sans l'adresse ni le nom du site. La page ne reçoit que le message général : un message précis permettrait d'explorer le réseau.

## Routes et pages
| Méthode | Route | Action | Page |
|---|---|---|---|
| POST | `/link-preview` | `link_previews.store` | — (JSON) |

## Critères d'acceptation
- **PRE-1** Une page avec JSON-LD `Product` donne titre, prix en euros et image ; sans lui, Open Graph ; sans lui, le titre de la page.
- **PRE-2** Les champs déjà remplis ne sont pas écrasés.
- **PRE-3** Sont refusées sans qu'aucune connexion soit ouverte : `127.0.0.1`, `0.0.0.0`, `::`, `localhost`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`, `100.64/10`, `::1`, `fc00::/7`, `fe80::/10`, `::ffff:127.0.0.1`, les formes décimale et hexadécimale d'une IP, un nom qui donne l'une d'elles, un autre port, et un autre protocole, `http` compris.
- **PRE-4** Une redirection vers une adresse interdite ou vers `http` est refusée, comme une quatrième redirection.
- **PRE-5** Un nom dont la résolution change entre le contrôle et la connexion n'atteint pas l'adresse interdite.
- **PRE-6** Un serveur lent, une page ou une image trop lourde, une réponse compressée démesurée, ou un autre type de contenu donnent le message général, dans la limite de temps.
- **PRE-7** La requête envoyée ne contient ni cookie, ni `Referer`, ni nom de l'instance.
- **PRE-8** Il faut un Compte, et la limite de 30 par heure répond 429 avec un message lisible.
- **PRE-9** (e2e) Coller un lien remplit le formulaire ; avec un lien illisible, on remplit à la main et on enregistre.

Les tests utilisent un serveur local en HTTPS, avec un certificat de test. Le contrôle d'adresse reçoit le résolveur et l'autorité de certification en paramètres, et n'a **aucun** interrupteur qui le désactive.
