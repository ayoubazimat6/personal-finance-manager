# Mise en ligne

Compte 20 à 30 minutes. Aucun paiement n'est nécessaire. Ne partage jamais un mot de passe ou une clé `sb_secret_`.

## 1. Supabase

1. Sur [supabase.com](https://supabase.com), crée un projet **dédié**, dans une région proche (Paris ou Francfort). Garde le mot de passe de base dans un gestionnaire de mots de passe.
2. **SQL Editor** : exécute, **dans l'ordre des noms**, chaque fichier de `supabase/migrations/`. Ou, avec le CLI : `supabase link` puis `supabase db push`.
3. Toujours dans SQL Editor, autorise ton adresse. Utilise celle de ton compte Supabase : le service d'e-mail intégré n'écrit qu'aux membres du projet, et très peu d'e-mails par heure.

   ```sql
   select private.set_owner_email('ton-adresse@exemple.com');
   ```

4. **Authentication > Sign In / Providers** : garde Email activé, avec « Confirm email ». Longueur minimale du mot de passe : 12. Laisse désactivés les comptes anonymes et les autres fournisseurs.
5. **Authentication > Multi-Factor** : vérifie que TOTP est activé.
6. **Settings > API Keys** : copie la clé **publishable** (`sb_publishable_…`) et l'adresse du projet.

## 2. Hébergement (Vercel)

`vercel.json` contient déjà la construction, les redirections et les en-têtes de sécurité.

1. Sur [vercel.com](https://vercel.com), « Add New Project », importe ce dépôt.
2. Ajoute deux variables d'environnement :
   - `VITE_SUPABASE_URL` : l'adresse du projet ;
   - `VITE_SUPABASE_PUBLISHABLE_KEY` : la clé **publishable**.
3. Déploie, puis note l'adresse obtenue.
4. Dans Supabase, **Authentication > URL Configuration** : mets cette adresse dans « Site URL », et `https://ton-app.vercel.app/**` dans « Redirect URLs ». Sans cela, les liens des e-mails échouent.

Domaine personnalisé pour Supabase ? Ajoute-le à `connect-src` dans `vercel.json`, sinon la CSP bloquera les requêtes.

## 3. Créer ton compte, puis fermer la porte

1. Ouvre l'application, « Première utilisation : créer mon compte », avec l'adresse autorisée. Fais-le juste après l'étape 1.3.
2. Clique sur le lien reçu par e-mail.
3. Dans Supabase, **désactive « Allow new users to sign up »**. La connexion et le mot de passe oublié continuent de fonctionner. La base refusait déjà tout autre compte ; c'est une seconde barrière.
4. Dans l'application, Réglages : active la **double authentification**.
5. SQL Editor : exécute `supabase/production_check.sql`. Les 8 lignes doivent afficher **OK**.

## 4. Activer les rappels

1. Déploie la fonction `supabase/functions/rappels` sous le nom `rappels`, **sans** vérification JWT (elle vérifie son propre secret) : `supabase functions deploy rappels --no-verify-jwt`.
2. SQL Editor, avec l'adresse de ton projet et celle de l'application :

   ```sql
   select private.configure_reminders('https://TON-PROJET.supabase.co/functions/v1/rappels', 'https://ton-app.vercel.app');
   ```

3. Dans l'application, Réglages > Rappels : active, puis envoie une notification d'essai.

## 5. Installer sur le téléphone

- Android (Chrome) : menu, « Installer l'application ».
- iPhone (Safari) : Partager, « Sur l'écran d'accueil ».

## 6. Dépôt GitHub

Avant de le rendre public : `npm run audit:secrets` doit être propre. Puis Settings > General > Change visibility. Dans Settings > Advanced Security, active secret scanning, push protection, les alertes Dependabot et le signalement privé de vulnérabilités.

## Bon à savoir

- **Projet gratuit : Supabase le met en pause après environ une semaine sans activité.** Tes données restent, mais il faut le réactiver depuis le tableau de bord. Utilise l'application chaque semaine ou passe à une offre payante.
- **Projet gratuit : pas de sauvegarde automatique.** Voir [SAUVEGARDE.md](SAUVEGARDE.md).

## Problèmes fréquents

| Symptôme | Cause probable |
|---|---|
| « cette application n'accepte que son propriétaire » | Adresse différente de celle de l'étape 1.3, ou compte déjà créé |
| Aucun e-mail | Adresse absente de l'équipe Supabase, ou limite horaire atteinte |
| Le lien ouvre une mauvaise page | « Site URL » ou « Redirect URLs » incorrects |
| « Configuration à terminer » | Variables Vercel absentes : ajoute-les puis redéploie |
| « Impossible de charger tes données » | Projet en pause, ou migrations incomplètes |
