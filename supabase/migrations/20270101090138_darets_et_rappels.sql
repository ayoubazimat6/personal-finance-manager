-- =============================================================================
-- Darets (épargne collective tournante) et rappels par notification.
-- Migration additive : aucune ligne existante n'est modifiée ni supprimée.
--
-- Comptabilité d'une daret : ni revenu, ni dépense.
--   Avant mon tour, le groupe me doit ce que j'ai versé ; après, je dois le reste.
--   Position = versé − reçu. Positive : créance. Négative : dette.
-- =============================================================================

create table public.darets (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 60),
  contribution     numeric(14, 2) not null check (contribution > 0),
  -- Nombre de parts, donc de tours. Cagnotte = contribution × members.
  members          integer not null check (members between 2 and 100),
  frequency        text not null default 'monthly' check (frequency in ('weekly', 'monthly')),
  interval_count   integer not null default 1 check (interval_count between 1 and 12),
  -- Date du premier tour, éventuellement passée
  start_date       date not null,
  -- null tant que l'ordre n'est pas connu
  my_turn          integer,
  -- Situation avant le suivi dans l'application : aucun compte ne bouge
  opening_rounds   integer not null default 0,
  opening_received boolean not null default false,
  notes            text check (char_length(notes) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name),
  constraint daret_turn check (my_turn is null or my_turn between 1 and members),
  constraint daret_opening check (opening_rounds between 0 and members and (not opening_received or my_turn is not null))
);

alter table public.transactions add column daret_id uuid;
alter table public.transactions
  add constraint transactions_daret_fkey foreign key (user_id, daret_id) references public.darets (user_id, id) on delete cascade,
  drop constraint transactions_type_check,
  add constraint transactions_type_check check (type in ('income', 'expense', 'transfer', 'debt_in', 'debt_out', 'lend_out', 'lend_in', 'daret_out', 'daret_in')),
  add constraint transaction_daret check ((type in ('daret_out', 'daret_in')) = (daret_id is not null));
create index transactions_daret_idx on public.transactions (user_id, daret_id) where daret_id is not null;

alter table public.recurring_transactions add column daret_id uuid;
-- Nombre de jours d'avance du rappel ; 0 = le jour même ; null = aucun rappel
alter table public.recurring_transactions add column reminder_days integer default 1 check (reminder_days between 0 and 30);
alter table public.recurring_transactions
  add constraint recurring_daret_fkey foreign key (user_id, daret_id) references public.darets (user_id, id) on delete cascade,
  drop constraint recurring_transactions_type_check,
  add constraint recurring_transactions_type_check check (type in ('income', 'expense', 'transfer', 'loan_payment', 'goal_contribution', 'daret_payment', 'daret_payout')),
  add constraint recurring_daret check ((type in ('daret_payment', 'daret_payout')) = (daret_id is not null)),
  drop constraint recurring_shape,
  add constraint recurring_shape check (
    (type in ('income', 'expense') and to_account_id is null and loan_id is null and goal_id is null)
    or (type = 'transfer' and to_account_id is not null and to_account_id <> account_id and category_id is null and loan_id is null and goal_id is null)
    or (type = 'loan_payment' and loan_id is not null and to_account_id is null and goal_id is null and category_id is null)
    or (type = 'goal_contribution' and goal_id is not null and to_account_id is distinct from account_id and loan_id is null and category_id is null)
    or (type in ('daret_payment', 'daret_payout') and to_account_id is null and loan_id is null and goal_id is null and category_id is null)
  );
-- Une seule règle de cotisation et une seule de cagnotte par daret
create unique index recurring_daret_idx on public.recurring_transactions (user_id, daret_id, type) where daret_id is not null;

alter table public.app_settings
  add column reminder_hour integer not null default 9 check (reminder_hour between 0 and 23),
  add column reminder_show_amount boolean not null default false;

-- Appareils qui reçoivent les notifications
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text not null check (endpoint ~ '^https://[^/]+/' and char_length(endpoint) <= 2000),
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

do $$
declare t text;
begin
  foreach t in array array['darets', 'push_subscriptions'] loop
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
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- Dates d'échéance
-- Même règle que dueDate() dans src/lib/finance/recurrence.ts : toujours calculée depuis la première date.
create function private.step_date(p_start date, p_frequency text, p_interval integer, p_n integer) returns date
language sql immutable set search_path = '' as $$
  select case p_frequency
    when 'once' then p_start
    when 'daily' then p_start + p_n * p_interval
    when 'weekly' then p_start + p_n * p_interval * 7
    when 'monthly' then (p_start + make_interval(months => p_n * p_interval))::date
    when 'yearly' then (p_start + make_interval(years => p_n * p_interval))::date
  end;
$$;

-- ---------------------------------------------------------------- Fonctions existantes étendues
create or replace function public.account_balance(p_account_id uuid) returns numeric
language sql stable set search_path = '' as $$
  select a.opening_balance + coalesce((
    select sum(case
      when t.account_id = a.id and t.type in ('income', 'debt_in', 'lend_in', 'daret_in') then t.amount
      when t.account_id = a.id then -t.amount
      else t.amount end)
    from public.transactions t
    where t.user_id = a.user_id and (t.account_id = a.id or t.to_account_id = a.id)), 0)
  from public.accounts a where a.id = p_account_id;
$$;

create or replace function public.confirm_occurrence(
  p_recurring_id uuid, p_due_date date, p_date date, p_amount numeric,
  p_account_id uuid default null, p_interest numeric default 0, p_fees numeric default 0
) returns void
language plpgsql set search_path = '' as $$
declare r public.recurring_transactions; v_account uuid; v_tx uuid; v_payment uuid; v_allocation uuid;
begin
  select * into r from public.recurring_transactions where id = p_recurring_id for update;
  if not found then raise exception 'Opération planifiée introuvable.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.recurring_occurrences o
             where o.recurring_id = p_recurring_id and o.due_date = p_due_date and o.status = 'confirmed') then
    raise exception 'Cette échéance est déjà confirmée.' using errcode = 'P0001';
  end if;
  v_account := coalesce(p_account_id, r.account_id);

  if r.type = 'loan_payment' then
    v_payment := public.record_loan_payment(r.loan_id, p_date, p_amount - coalesce(p_interest, 0) - coalesce(p_fees, 0),
      p_interest, p_fees, v_account, null, r.id);
  elsif r.type = 'goal_contribution' then
    v_allocation := public.contribute_to_goal(r.goal_id, p_amount, p_date, v_account, r.to_account_id, null, r.id);
  else
    insert into public.transactions (type, amount, date, account_id, to_account_id, category_id, income_source_id, daret_id, recurring_id, description)
    values (case r.type when 'daret_payment' then 'daret_out' when 'daret_payout' then 'daret_in' else r.type end,
      p_amount, p_date, v_account, r.to_account_id, r.category_id, r.income_source_id, r.daret_id, r.id, r.name)
    returning id into v_tx;
  end if;

  insert into public.recurring_occurrences (recurring_id, due_date, status, transaction_id, loan_payment_id, allocation_id)
  values (p_recurring_id, p_due_date, 'confirmed', v_tx, v_payment, v_allocation)
  on conflict (user_id, recurring_id, due_date) do update
    set status = 'confirmed', transaction_id = excluded.transaction_id, loan_payment_id = excluded.loan_payment_id,
        allocation_id = excluded.allocation_id;
end $$;

create or replace function public.delete_all_my_data() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.recurring_occurrences where user_id = auth.uid();
  delete from public.budgets               where user_id = auth.uid();
  delete from public.goal_allocations      where user_id = auth.uid();
  delete from public.loans                 where user_id = auth.uid(); -- cascade : remboursements et écritures liées
  delete from public.darets                where user_id = auth.uid(); -- cascade : cotisations, cagnottes et planifications
  delete from public.transactions          where user_id = auth.uid();
  delete from public.recurring_transactions where user_id = auth.uid();
  delete from public.savings_goals         where user_id = auth.uid();
  delete from public.income_sources        where user_id = auth.uid();
  delete from public.categories            where user_id = auth.uid() and parent_id is not null;
  delete from public.categories            where user_id = auth.uid();
  delete from public.accounts              where user_id = auth.uid();
end $$;

create or replace function public.restore_backup(p_backup jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  t text; cols text; v_data jsonb;
  tables constant text[] := array['accounts', 'categories', 'income_sources', 'savings_goals', 'loans', 'darets', 'recurring_transactions',
    'loan_payments', 'transactions', 'goal_allocations', 'budgets', 'recurring_occurrences'];
begin
  if p_backup ->> 'format' is distinct from 'personal-finance-manager' or (p_backup ->> 'version')::int is distinct from 1 then
    raise exception 'Ce fichier n''est pas une sauvegarde compatible.' using errcode = 'P0001';
  end if;
  foreach t in array tables loop
    -- Les sauvegardes faites avant l'ajout des darets restent restaurables.
    if jsonb_typeof(p_backup -> 'data' -> t) is distinct from 'array' and not (t = 'darets' and p_backup -> 'data' -> t is null) then
      raise exception 'Sauvegarde incomplète : « % » est absent.', t using errcode = 'P0001';
    end if;
  end loop;

  perform public.delete_all_my_data();
  perform set_config('app.restoring', 'on', true);

  foreach t in array tables loop
    -- L'identité vient de la session, jamais du fichier.
    select coalesce(jsonb_agg(e.value || jsonb_build_object('user_id', auth.uid())
             order by (e.value ->> 'parent_id') is not null), '[]'::jsonb)
      into v_data from jsonb_array_elements(coalesce(p_backup -> 'data' -> t, '[]'::jsonb)) e;
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
      from information_schema.columns where table_schema = 'public' and table_name = t;
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)', t, cols, cols, t) using v_data;
  end loop;

  if jsonb_typeof(p_backup -> 'data' -> 'app_settings') = 'object' then
    update public.app_settings s set
      currency = n.currency, currency_label = n.currency_label, timezone = n.timezone, date_format = n.date_format,
      budget_info_pct = n.budget_info_pct, budget_warning_pct = n.budget_warning_pct, budget_limit_pct = n.budget_limit_pct,
      savings_rate_target = n.savings_rate_target, emergency_months = n.emergency_months, auto_logout_minutes = n.auto_logout_minutes,
      reminder_hour = coalesce(n.reminder_hour, s.reminder_hour), reminder_show_amount = coalesce(n.reminder_show_amount, s.reminder_show_amount)
    from jsonb_populate_record(null::public.app_settings, p_backup -> 'data' -> 'app_settings') n
    where s.user_id = auth.uid();
  end if;
  perform set_config('app.restoring', 'off', true);
end $$;

-- ---------------------------------------------------------------- Darets
-- (Re)pose la règle « cagnotte » selon le tour. Sans effet si elle est déjà reçue.
create function public.plan_daret_payout(p_daret_id uuid, p_account_id uuid, p_reminder_days integer) returns void
language plpgsql set search_path = '' as $$
declare d public.darets;
begin
  select * into d from public.darets where id = p_daret_id;
  if not found then raise exception 'Daret introuvable.' using errcode = 'P0001'; end if;
  if d.opening_received or exists (select 1 from public.transactions t where t.daret_id = d.id and t.type = 'daret_in') then return; end if;
  delete from public.recurring_transactions where daret_id = d.id and type = 'daret_payout';
  if d.my_turn is null then return; end if;
  insert into public.recurring_transactions (type, name, amount, account_id, daret_id, frequency, interval_count, start_date, reminder_days)
  values ('daret_payout', 'Cagnotte : ' || d.name, d.contribution * d.members, p_account_id, d.id, 'once', 1,
    private.step_date(d.start_date, d.frequency, d.interval_count, d.my_turn - 1), p_reminder_days);
end $$;

-- Crée la daret et ses échéances restantes. Rien n'est enregistré comme payé ou reçu sans confirmation.
create function public.create_daret(p_daret jsonb, p_account_id uuid, p_reminder_days integer default 1) returns uuid
language plpgsql set search_path = '' as $$
declare d public.darets; v_id uuid;
begin
  d := jsonb_populate_record(null::public.darets, p_daret);
  insert into public.darets (name, contribution, members, frequency, interval_count, start_date, my_turn, opening_rounds, opening_received, notes)
  values (d.name, d.contribution, d.members, coalesce(d.frequency, 'monthly'), coalesce(d.interval_count, 1), d.start_date, d.my_turn,
    coalesce(d.opening_rounds, 0), coalesce(d.opening_received, false), d.notes)
  returning * into d;
  v_id := d.id;
  if d.opening_rounds < d.members then
    insert into public.recurring_transactions (type, name, amount, account_id, daret_id, frequency, interval_count, start_date, end_date, reminder_days)
    values ('daret_payment', d.name, d.contribution, p_account_id, v_id, d.frequency, d.interval_count,
      private.step_date(d.start_date, d.frequency, d.interval_count, d.opening_rounds),
      private.step_date(d.start_date, d.frequency, d.interval_count, d.members - 1), p_reminder_days);
  end if;
  perform public.plan_daret_payout(v_id, p_account_id, p_reminder_days);
  return v_id;
end $$;

create function public.update_daret(
  p_daret_id uuid, p_name text, p_my_turn integer, p_account_id uuid, p_reminder_days integer, p_notes text
) returns void
language plpgsql set search_path = '' as $$
declare d public.darets;
begin
  select * into d from public.darets where id = p_daret_id for update;
  if not found then raise exception 'Daret introuvable.' using errcode = 'P0001'; end if;
  if p_my_turn is distinct from d.my_turn
     and (d.opening_received or exists (select 1 from public.transactions t where t.daret_id = d.id and t.type = 'daret_in')) then
    raise exception 'La cagnotte est déjà reçue : ton tour ne peut plus changer.' using errcode = 'P0001';
  end if;
  update public.darets set name = p_name, my_turn = p_my_turn, notes = p_notes where id = d.id;
  update public.recurring_transactions
     set name = case type when 'daret_payout' then 'Cagnotte : ' || p_name else p_name end, account_id = p_account_id, reminder_days = p_reminder_days
   where daret_id = d.id;
  if p_my_turn is distinct from d.my_turn then
    perform public.plan_daret_payout(d.id, p_account_id, p_reminder_days);
  end if;
end $$;

-- ---------------------------------------------------------------- Rappels
create table private.push_config (
  singleton     boolean primary key default true check (singleton),
  function_url  text not null,
  app_url       text not null,
  -- Secret partagé entre la base et la fonction d'envoi ; généré ici, jamais affiché ni versionné
  request_key   text not null,
  -- Clés VAPID, générées par la fonction à son premier appel
  vapid_public  text,
  vapid_private text
);
create table private.reminder_log (
  recurring_id uuid not null references public.recurring_transactions (id) on delete cascade,
  due_date     date not null,
  sent_on      date not null,
  primary key (recurring_id, due_date, sent_on)
);
alter table private.push_config enable row level security;
alter table private.reminder_log enable row level security;
revoke all on private.push_config, private.reminder_log from public, anon, authenticated;

-- Rappels à envoyer maintenant : X jours avant, puis le jour même, tant que l'échéance n'est pas confirmée.
create function private.pending_reminders(p_now timestamptz default now())
returns table (recurring_id uuid, due_date date, sent_on date, title text, body text)
language sql stable set search_path = '' as $$
  with s as (
    select x.*, (p_now at time zone x.timezone)::date as today, extract(hour from p_now at time zone x.timezone) as hour
    from public.app_settings x join private.app_owner o on o.user_id = x.user_id
  ), due as (
    select r.id, private.step_date(r.start_date, r.frequency, r.interval_count, n) as due_date
    from s join public.recurring_transactions r on r.user_id = s.user_id and r.active and r.reminder_days is not null,
    lateral generate_series(0, case when r.frequency = 'once' then 0 else greatest(0,
      (s.today + 31 - r.start_date) / (r.interval_count * case r.frequency when 'daily' then 1 when 'weekly' then 7 when 'monthly' then 28 else 365 end) + 1) end) n
    where r.end_date is null or private.step_date(r.start_date, r.frequency, r.interval_count, n) <= r.end_date
    union
    -- Échéance avancée par l'utilisateur, même si sa date d'origine est lointaine
    select r.id, o.due_date from s join public.recurring_transactions r on r.user_id = s.user_id and r.active and r.reminder_days is not null
    join public.recurring_occurrences o on o.recurring_id = r.id and o.status = 'modified'
  ), planned as (
    select r.*, d.due_date, coalesce(o.override_date, d.due_date) as on_date, coalesce(o.override_amount, r.amount) as due_amount
    from due d join public.recurring_transactions r on r.id = d.id
    left join public.recurring_occurrences o on o.recurring_id = d.id and o.due_date = d.due_date
    left join public.loans l on l.id = r.loan_id
    where coalesce(o.status, 'modified') = 'modified' and coalesce(l.status, 'active') = 'active'
  )
  select p.id, p.due_date, s.today, p.name,
    case when p.type in ('income', 'daret_payout') or (p.type = 'loan_payment' and (select l.direction from public.loans l where l.id = p.loan_id) = 'receivable') then 'À recevoir '
         when p.type in ('expense', 'loan_payment', 'daret_payment') then 'À payer '
         else 'Prévu ' end
    || case p.on_date - s.today when 0 then 'aujourd''hui' when 1 then 'demain' else 'dans ' || (p.on_date - s.today) || ' jours, le ' || to_char(p.on_date, 'DD/MM') end
    || case when s.reminder_show_amount then ' : ' || replace(replace(to_char(p.due_amount, 'FM999,999,999,990.00'), '.00', ''), ',', ' ') || ' ' || s.currency_label else '' end
  from planned p cross join s
  where s.hour >= s.reminder_hour
    and (p.on_date = s.today or p.on_date - p.reminder_days = s.today)
    and not exists (select 1 from private.reminder_log g where g.recurring_id = p.id and g.due_date = p.due_date and g.sent_on = s.today)
  order by p.on_date, p.name;
$$;

-- Réserve les rappels avant l'envoi : deux exécutions simultanées n'envoient pas deux fois.
create function private.claim_reminders() returns table (recurring_id uuid, due_date date, sent_on date, title text, body text)
language sql set search_path = '' as $$
  with todo as (select * from private.pending_reminders() where exists (select 1 from public.push_subscriptions)),
  claimed as (insert into private.reminder_log select t.recurring_id, t.due_date, t.sent_on from todo t on conflict do nothing returning *)
  select t.* from todo t join claimed c on (c.recurring_id, c.due_date, c.sent_on) = (t.recurring_id, t.due_date, t.sent_on);
$$;

create function private.call_reminders(p_body jsonb) returns void
language plpgsql set search_path = '' as $$
declare c private.push_config;
begin
  select * into c from private.push_config;
  if not found then raise exception 'Les rappels ne sont pas encore configurés sur ce projet.' using errcode = 'P0001'; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3)' using c.function_url, p_body,
    jsonb_build_object('Content-Type', 'application/json', 'x-reminder-key', c.request_key);
end $$;

-- Lancée toutes les heures : n'appelle la fonction d'envoi que s'il y a quelque chose à envoyer.
create function private.run_reminders() returns void
language plpgsql set search_path = '' as $$
begin
  delete from private.reminder_log where sent_on < current_date - 60;
  if exists (select 1 from public.push_subscriptions) and exists (select 1 from private.pending_reminders()) then
    perform private.call_reminders('{}');
  end if;
end $$;

-- À exécuter une fois dans l'éditeur SQL Supabase, après le déploiement de la fonction « rappels ».
create function private.configure_reminders(p_function_url text, p_app_url text) returns text
language plpgsql set search_path = '' as $$
begin
  create extension if not exists pg_net with schema extensions;
  create extension if not exists pg_cron;
  insert into private.push_config (function_url, app_url, request_key)
  values (p_function_url, p_app_url, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (singleton) do update set function_url = excluded.function_url, app_url = excluded.app_url;
  execute $q$select cron.schedule('rappels', '5 * * * *', 'select private.run_reminders()')$q$;
  perform private.call_reminders('{"init": true}');
  return 'Rappels configurés : vérification toutes les heures.';
end $$;

revoke all on function private.step_date(date, text, integer, integer), private.pending_reminders(timestamptz), private.claim_reminders(),
  private.call_reminders(jsonb), private.run_reminders(), private.configure_reminders(text, text) from public, anon, authenticated;
-- create_daret s'exécute avec les droits du propriétaire connecté
grant execute on function private.step_date(date, text, integer, integer) to authenticated;

create function public.push_public_key() returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  return (select vapid_public from private.push_config);
end $$;

create function public.send_test_notification() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Accès refusé.' using errcode = '42501'; end if;
  perform private.call_reminders('{"test": true}');
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'plan_daret_payout', 'create_daret', 'update_daret', 'push_public_key', 'send_test_notification')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
