# 0004 — Le secret est garanti par la structure du code

Les Réservations et les Surprises sont dans des tables à part, lues par un seul module qui exige de savoir qui regarde. Une suite de tests compare toutes les routes avec et sans secrets. Une simple consigne « penser à masquer » céderait un jour, surtout avec un développement autonome.

Conséquences : une Surprise n'est pas un Souhait marqué « caché », au prix de quelques champs en double. Une nouvelle route doit être déclarée dans la suite de tests pour pouvoir être fusionnée.

Option écartée : une colonne sur `wishes` filtrée à chaque requête, où un seul oubli révèle un cadeau.
