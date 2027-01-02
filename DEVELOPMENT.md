# Développement

## Commandes

```bash
npm ci
cp .env.example .env.local     # projet de développement ou pile locale, jamais la production
npm run dev
npm run lint && npm run typecheck && npm test
npm run build && npm run audit:secrets
```

**Base de données** (PostgreSQL local et vide) : `TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres npm run test:db`

**Parcours complets** (Docker et CLI Supabase) :

```bash
supabase start                 # adresse et clé publishable à copier dans .env.local
TEST_DATABASE_URL=postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres npm run test:e2e
```

Les tests refusent toute base distante. `tests/e2e/demo.sql` remplit une base locale de données fictives.

## Règles

- Toute modification de la base est une nouvelle migration. Ne réécris jamais une migration déjà appliquée.
- Toute nouvelle table : `user_id`, RLS, quatre politiques. `npm run test:db` échoue sinon.
- Tout nouveau chiffre : une fonction dans `src/lib/finance/`, un test, une ligne dans `docs/CALCULS.md`.

## État

Fait et testé, en local puis à chaque envoi par GitHub Actions sur la pile Supabase officielle : les modules, darets et relevés PDF compris, l'authentification complète (confirmation, mot de passe oublié, TOTP), la RLS, la sauvegarde et la restauration, la PWA.

| Vérification | Résultat au 02/01/2027 |
|---|---|
| Moteur financier | 64 tests |
| Sécurité et intégrité en base | 157 contrôles |
| Parcours complets et attaques de l'API | 22 tests, en-têtes de production actifs |
| Accessibilité (axe, WCAG AA, clair et sombre) | aucune violation sur 14 vues |

Production (31/12/2026) : base Supabase dédiée créée à Paris, schéma identique à celui des tests (empreintes comparées objet par objet), application déployée sur Vercel, lecture anonyme refusée par l'API en ligne.

Reste à faire par le propriétaire : adresses de redirection dans Supabase, création du compte, fermeture des inscriptions, double authentification, puis `supabase/production_check.sql` (voir `docs/INSTALLATION.md`, étapes 2.4 et 3).

Pistes : import CSV, pièces jointes, autres langues.
