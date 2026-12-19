# 0001 — Un monolithe AdonisJS, Inertia et Vue, sur SQLite

L'application est un seul projet AdonisJS 7 avec Inertia et Vue, et ses données tiennent dans un fichier SQLite. Les conventions viennent d'AquaTracking, déjà éprouvées ; pour quelques dizaines de personnes, un serveur PostgreSQL n'apporterait que de l'entretien.

Conséquences : un seul processus écrit dans la base, donc pas de montée en charge horizontale. La sauvegarde est la copie cohérente d'un fichier et d'un dossier d'images.

Options écartées : un front Nuxt séparé de l'API (deux projets pour un seul client) ; PostgreSQL.
