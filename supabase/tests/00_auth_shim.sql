-- Uniquement pour la CI sur un PostgreSQL nu : reproduit le strict minimum de Supabase Auth.
-- Ne JAMAIS exécuter sur un projet Supabase.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text unique, created_at timestamptz default now()
);
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade, status text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), factor_type text not null default 'totp'
);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
-- Reproduit les droits par défaut très ouverts de Supabase : les migrations doivent les refermer.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
