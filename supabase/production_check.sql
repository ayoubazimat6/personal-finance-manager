-- Contrôle de sécurité en lecture seule, à coller dans l'éditeur SQL du projet Supabase.
-- Chaque ligne doit afficher « OK ».
select * from (
  select 1 as n, 'RLS activée sur toutes les tables publiques' as controle,
    case when not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) then 'OK' else 'ÉCHEC' end as resultat
  union all select 2, 'Quatre politiques réservées au propriétaire sur chaque table',
    case when not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.roles = '{authenticated}' and coalesce(p.qual, p.with_check) like '%is_owner()%') <> 4) then 'OK' else 'ÉCHEC' end
  union all select 3, 'Un visiteur anonyme n''a aucun droit sur les tables',
    case when not exists (select 1 from pg_class c, unnest(array['select', 'insert', 'update', 'delete', 'truncate']) d
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm') and has_table_privilege('anon', c.oid, d)) then 'OK' else 'ÉCHEC' end
  union all select 4, 'Un visiteur anonyme ne peut appeler aucune fonction',
    case when not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')) then 'OK' else 'ÉCHEC' end
  union all select 5, 'Verrou d''inscription actif sur auth.users',
    case when exists (select 1 from pg_trigger where tgname = 'pfm_guard_signup' and tgrelid = 'auth.users'::regclass and tgenabled = 'O') then 'OK' else 'ÉCHEC' end
  union all select 6, 'Un seul compte existe, et c''est le propriétaire',
    case when (select count(*) from auth.users) = 1 and exists (select 1 from private.app_owner o join auth.users u on u.id = o.user_id) then 'OK' else 'ÉCHEC (normal avant la création du compte)' end
  union all select 7, 'Adresse e-mail du propriétaire vérifiée',
    case when exists (select 1 from private.app_owner o join auth.users u on u.id = o.user_id where u.email_confirmed_at is not null) then 'OK' else 'ÉCHEC (normal avant la confirmation)' end
  union all select 8, 'La base peut contrôler la double authentification',
    case when (select r.rolbypassrls or r.rolsuper from pg_proc p join pg_roles r on r.oid = p.proowner where p.oid = 'private.is_owner()'::regprocedure) then 'OK' else 'ÉCHEC' end
) c order by n;
