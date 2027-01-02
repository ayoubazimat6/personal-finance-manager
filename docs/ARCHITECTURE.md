# Architecture

```
Téléphone / ordinateur                        Supabase
┌───────────────────────────┐   HTTPS + JWT   ┌──────────────────────────────┐
│ React (interface)         │ ──────────────► │ Auth : mot de passe, TOTP    │
│  └ hooks/useData          │                 │ API REST ─► RLS ─► PostgreSQL│
│     └ lib/finance (calcul)│                 │  déclencheurs, fonctions SQL │
└───────────────────────────┘                 └──────────────────────────────┘
   Service worker : fichiers publics uniquement
```

## Organisation

- `src/lib/finance/` : calculs purs, sans React ni réseau. Seule source des chiffres.
- `src/services/` : seul endroit qui parle à Supabase. Convertit décimal ⇄ centimes.
- `src/hooks/` : données en mémoire, session, thème. `src/features/`, `src/pages/` : écrans.
- `supabase/migrations/` : schéma, sécurité, intégrité, fonctions, compte propriétaire.

## Schéma

`profiles`, `app_settings`, `accounts`, `categories` (deux niveaux via `parent_id`), `income_sources`, `transactions`, `budgets`, `savings_goals`, `goal_allocations`, `loans`, `loan_payments`, `recurring_transactions`, `recurring_occurrences`, `darets`, `push_subscriptions`. Hors API : `private.owner_config`, `private.app_owner`, `private.push_config`, `private.reminder_log`.

## Rappels

`pg_cron` lance `private.run_reminders()` chaque heure. S'il y a un rappel à envoyer, `pg_net` appelle la fonction `rappels`, qui réserve les rappels, les chiffre (Web Push, VAPID) et les envoie. Un envoi raté est retenté à l'heure suivante ; un appareil disparu est retiré.

## Décisions

| Choix | Raison |
|---|---|
| Toutes les données chargées puis calculées dans l'application | Un seul moteur, testable. Adapté à un utilisateur (quelques milliers de lignes par an) |
| Règles d'intégrité aussi en base | Une erreur d'interface ne peut pas fausser les comptes |
| Fonctions SQL pour les opérations multiples | Crédit, versement, échéance : tout ou rien |
| `recurring_occurrences` ne stocke que les exceptions et confirmations | Aucune opération future n'est écrite d'avance |
| Suppression en `NO ACTION` plutôt que `RESTRICT` | Protège les lignes utilisées, tout en permettant d'effacer le compte entier |
| Composants maison et `<dialog>` natif plutôt que shadcn/ui | shadcn/ui repose sur Radix, qui injecte des styles en ligne interdits par la CSP |
| Service worker maison (40 lignes) plutôt que vite-plugin-pwa | Ses dépendances avaient des vulnérabilités connues ; et la liste mise en cache se lit d'un coup d'œil |
| Connexion « implicite » plutôt que PKCE | Les liens d'e-mail s'ouvrent souvent hors de l'application installée |
| Vercel | HTTPS, en-têtes personnalisés pour la CSP, déploiement à chaque envoi sur GitHub |
| PDF fabriqué dans le navigateur | Aucune donnée n'est envoyée pour l'obtenir. Une seule mise en page (`features/statements/sheet.ts`) dessine l'aperçu et le fichier |
| Une seule Edge Function, `rappels` | Envoyer une notification exige une clé privée, impossible dans le navigateur. Elle n'est appelée que par la base, avec un secret |
| Une daret = ses planifications | Calendrier, confirmation, report, prévisions et rappels fonctionnent sans code particulier |

## Évolutions préparées

Import CSV bancaire : `api.save` et le modèle `transactions` suffisent ; il manque l'écran de correspondance des colonnes et le dédoublonnage.
