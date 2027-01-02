# Mes finances

Application web personnelle de gestion financière, pensée pour le téléphone, installable (PWA), en français et en dirhams.
Un seul utilisateur : son propriétaire. Le code est public, les données ne le sont pas.

Elle répond à ces questions : combien ai-je vraiment ? où part mon argent ? combien puis-je épargner sans risque ? est-ce que je tiens mon budget ? que dois-je, que me doit-on ? où en serai-je dans un an ?

## Fonctions

| Module | Contenu |
|---|---|
| Accueil | Argent réellement disponible, 10 indicateurs définis, constats, échéances à venir |
| Opérations | Saisie en quelques secondes, imprévus, recherche et filtres |
| Budgets | Global, par catégorie et sous-catégorie, seuils réglables, report automatique |
| Objectifs | Effort mensuel, date estimée, priorités, solutions si la date est menacée |
| Dettes et prêts | Capital, intérêts et frais séparés, remboursements partiels ou anticipés |
| Darets | Plusieurs épargnes collectives : tours, cagnotte, ce qui reste à cotiser |
| Relevés | Mois, trimestre, année ou dates au choix : synthèse à l'écran et PDF |
| Calendrier | Charges fixes et échéances, avec rappels sur le téléphone : rien n'est réel sans confirmation |
| Analyses | Dépenses, épargne, patrimoine, prévisions à 12 mois, santé financière expliquée |
| Réglages | Double authentification, sauvegarde et restauration, export CSV, thème |

## Principes

- **La base protège les données, pas l'interface.** RLS sur toutes les tables, un seul compte possible, double authentification imposée par PostgreSQL. Voir [SECURITY.md](SECURITY.md).
- **Les comptes sont justes.** Un transfert n'est pas une dépense, un emprunt n'est pas un revenu. Calculs en centimes entiers. Voir [docs/CALCULS.md](docs/CALCULS.md).
- **Aucune donnée financière dans le navigateur** : ni cache hors ligne, ni stockage local, ni pisteur.

## Démarrer

- Mettre l'application en ligne : [docs/INSTALLATION.md](docs/INSTALLATION.md)
- Apprendre à s'en servir : [docs/GUIDE.md](docs/GUIDE.md)
- Sauvegarder et restaurer : [docs/SAUVEGARDE.md](docs/SAUVEGARDE.md)
- Développer et tester : [DEVELOPMENT.md](DEVELOPMENT.md)
- Architecture et schéma : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

Technique : React, TypeScript, Vite, Tailwind CSS, Recharts, Supabase (PostgreSQL, Auth, RLS).
