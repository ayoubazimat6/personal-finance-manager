-- =============================================================================
-- Sécurité : propriétaire unique, RLS sur toutes les tables, droits explicites.
-- Le schéma « private » n'est pas exposé par l'API Supabase.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Adresse autorisée à créer LE compte. Vide par défaut : aucune inscription possible.
create table private.owner_config (
  singleton   boolean primary key default true check (singleton),
  owner_email text not null check (owner_email = lower(btrim(owner_email)) and owner_email like '%_@_%'),
  updated_at  timestamptz not null default now()
);

-- Identité du propriétaire. Une seule ligne possible.
create table private.app_owner (
  singleton  boolean primary key default true check (singleton),
  user_id    uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table private.owner_config enable row level security;
alter table private.app_owner enable row level security;
revoke all on private.owner_config, private.app_owner from public, anon, authenticated;

-- À exécuter une fois dans l'éditeur SQL Supabase (jamais depuis l'application).
create function private.set_owner_email(email text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.app_owner) then
    raise exception 'Un propriétaire existe déjà. Supprimez d''abord son compte pour en changer.';
  end if;
  insert into private.owner_config (owner_email) values (lower(btrim(email)))
  on conflict (singleton) do update set owner_email = excluded.owner_email, updated_at = now();
  return 'Adresse autorisée enregistrée : ' || lower(btrim(email));
end $$;
revoke all on function private.set_owner_email(text) from public, anon, authenticated;

-- Vrai uniquement pour le propriétaire connecté. Si la double authentification est
-- activée, la session doit l'avoir validée (aal2) : un mot de passe volé ne suffit pas.
create function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.app_owner o where o.user_id = auth.uid())
     and (
       coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
       or not exists (
         select 1 from auth.mfa_factors f
         where f.user_id = auth.uid() and f.status::text = 'verified'
       )
     );
$$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

-- RLS : même règle sur chaque table, posée par une boucle pour n'en oublier aucune.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in (
    'profiles', 'app_settings', 'accounts', 'categories', 'income_sources', 'transactions', 'budgets',
    'savings_goals', 'goal_allocations', 'loans', 'loan_payments', 'recurring_transactions', 'recurring_occurrences')
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy owner_select on public.%I for select to authenticated
      using (user_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy owner_insert on public.%I for insert to authenticated
      with check (user_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy owner_update on public.%I for update to authenticated
      using (user_id = (select auth.uid()) and (select private.is_owner()))
      with check (user_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy owner_delete on public.%I for delete to authenticated
      using (user_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
  end loop;
end $$;

-- Par défaut, rien de ce qui sera créé plus tard n'est ouvert aux visiteurs.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
