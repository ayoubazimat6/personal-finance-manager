# Sauvegarde, restauration, suppression

**Aucune sauvegarde automatique n'est configurée par ce projet.** Tant que tu ne fais rien, tes données n'existent qu'à un seul endroit.

## Sauvegarder

- **Une fois par mois**, et avant toute mise à jour : Réglages > Télécharger une sauvegarde. Le fichier JSON contient tout, sauf ton mot de passe.
- Range-le dans un espace privé et chiffré. Il n'est pas chiffré lui-même. Jamais dans Git : `.gitignore` bloque `sauvegarde-*` et `export-*`, mais reste attentif.
- Offre Supabase payante : sauvegardes quotidiennes incluses, à vérifier dans Database > Backups.
- Copie technique complète : `supabase db dump --data-only -f prive.sql`, hors du dépôt.

Le CSV sert à analyser les opérations dans un tableur. Il ne permet pas de restaurer.

## Restaurer

Réglages > Restaurer une sauvegarde. Le contenu **remplace** les données actuelles, en une seule transaction : en cas d'erreur, rien ne change. L'identité vient de la session, pas du fichier : une sauvegarde se restaure donc aussi dans un nouveau projet.

**Teste une fois** : télécharge une sauvegarde, puis restaure-la aussitôt. Les chiffres doivent être identiques.

## Repartir après la perte du projet

1. Nouveau projet Supabase, puis [INSTALLATION.md](INSTALLATION.md).
2. Crée ton compte, restaure la dernière sauvegarde.

## Double authentification perdue

Dans Supabase, SQL Editor : `delete from auth.mfa_factors where user_id = (select user_id from private.app_owner);` puis reconnecte-toi et active-la de nouveau.

## Supprimer

- Toutes les données : Réglages > Effacer toutes mes données. Le compte reste.
- Tout : Réglages > Supprimer mon compte. Supprime ensuite le projet Supabase : ses propres sauvegardes éventuelles disparaissent avec lui.
