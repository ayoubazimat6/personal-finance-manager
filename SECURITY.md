# Sécurité

## Le modèle

Le code et la clé publique Supabase sont visibles de tous. Rien ne repose sur leur secret. Quatre barrières indépendantes, toutes dans PostgreSQL ou Supabase Auth :

1. **Un seul compte possible.** Un déclencheur sur `auth.users` refuse toute création de compte sauf avec l'adresse autorisée par `private.set_owner_email`, et une seule fois. Sans adresse configurée, tout est refusé. Cela tient même si l'inscription publique reste activée par erreur.
2. **RLS partout.** Chaque table a quatre politiques : `user_id = auth.uid()` **et** être le propriétaire enregistré. Le rôle `anon` n'a aucun droit, ni sur les tables ni sur les fonctions.
3. **Double authentification imposée par la base.** Dès qu'elle est activée, une session qui n'a pas validé le code (`aal1`) ne lit aucune ligne, même en appelant l'API directement.
4. **Clés étrangères composites** `(user_id, id)` : une ligne ne peut pas pointer vers les données d'un autre identifiant.

Côté application : CSP stricte sans script ni style en ligne, HTTPS forcé, aucune ressource tierce, aucune télémétrie, erreurs traduites sans détail technique, cellules CSV neutralisées contre les formules. La construction s'arrête si une clé `sb_secret_` ou `service_role` se trouve dans une variable publique.

**Rappels.** La fonction `rappels` refuse tout appel sans le secret connu de la base seule. Ce secret et la clé d'envoi sont générés sur place, rangés dans le schéma `private`, jamais affichés ni versionnés. Les messages sont chiffrés jusqu'au téléphone ; par défaut ils contiennent le nom de l'échéance, pas le montant.

**Relevés PDF.** Ils sont créés sur l'appareil et ne passent par aucun serveur. Le fichier téléchargé n'est pas chiffré : à ranger dans un endroit privé.

## Critères d'acceptation et preuves

| # | Critère | Vérifié par |
|---|---|---|
| 1 | Un visiteur non connecté ne lit rien | `database.test.sql` (refus sur les 15 tables), `api-security.spec.ts` |
| 2 | Un autre compte connecté ne lit rien | idem, avec une vraie identité étrangère |
| 3 | Il ne modifie ni ne supprime rien | idem, données du propriétaire relues intactes |
| 4 | Aucun secret dans le code public | `npm run audit:secrets` : fichiers, historique, `dist/` |
| 5 | `service_role` jamais côté client | l'application n'en utilise pas ; contrôle à la construction |
| 6 | RLS vérifiée sur toutes les tables | contrôle du catalogue PostgreSQL : une table oubliée fait échouer le test |
| 7 | Session exigée pour toute donnée | jeton absent, sans identité ou falsifié : refusé |
| 8 | Inscription fermée en production | verrou en base testé ; **réglage Supabase à faire puis à contrôler** avec `supabase/production_check.sql` |

Ces tests portent sur une pile Supabase jetable (en local et dans GitHub Actions). Ils ne prouvent rien sur TON projet en ligne tant que `supabase/production_check.sql` n'y a pas affiché « OK » partout.

## Ce que l'application ne protège pas

- Un téléphone déverrouillé avec une session ouverte : active la déconnexion après inactivité et le verrouillage de l'écran.
- L'accès à ton compte Supabase : son tableau de bord voit tout. Protège-le par une double authentification.
- Un fichier de sauvegarde : il n'est pas chiffré.
- Le jeton de session est dans `localStorage`, comme pour toute application Supabase sans serveur. La CSP et l'absence de code tiers limitent le risque de vol.

## Si une clé fuite

- Clé publique : rien à faire, elle est publique.
- Clé secrète, mot de passe de base : Supabase > Settings > API Keys (ou Database), remplace-la aussitôt, puis nettoie l'historique Git.
- Mot de passe : change-le dans Réglages, puis « Déconnecter mes autres appareils ».

Pour signaler une faille : onglet Security du dépôt, « Report a vulnerability ». N'ouvre pas de ticket public.
