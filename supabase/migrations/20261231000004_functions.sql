-- =============================================================================
-- Opérations atomiques. Toutes en SECURITY INVOKER : la RLS s'applique à chaque ligne.
-- =============================================================================

-- Crée un crédit et, selon l'origine, l'écriture correspondante :
--   existing : aucune écriture ; cash : l'argent passe par un compte ; purchase : dépense financée, sans mouvement de compte
create function public.create_loan(
  p_loan jsonb, p_account_id uuid default null, p_category_id uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare v public.loans; v_id uuid;
begin
  v := jsonb_populate_record(null::public.loans, p_loan);
  insert into public.loans (direction, name, counterparty, loan_type, initial_principal, opening_principal, origin,
    interest_rate, start_date, due_date, installment_amount, payment_frequency, notes)
  values (v.direction, v.name, v.counterparty, v.loan_type, v.initial_principal,
    case when v.origin = 'existing' then coalesce(v.opening_principal, v.initial_principal) else v.initial_principal end,
    v.origin, v.interest_rate, v.start_date, v.due_date, v.installment_amount, v.payment_frequency, v.notes)
  returning id into v_id;

  if v.origin = 'cash' then
    if p_account_id is null then
      raise exception 'Choisissez le compte par lequel l''argent est passé.' using errcode = 'P0001';
    end if;
    insert into public.transactions (type, amount, date, account_id, loan_id, description)
    values (case v.direction when 'owed' then 'debt_in' else 'lend_out' end,
      v.initial_principal, v.start_date, p_account_id, v_id, v.name);
  elsif v.origin = 'purchase' then
    insert into public.transactions (type, amount, date, category_id, loan_id, description)
    values ('expense', v.initial_principal, v.start_date, p_category_id, v_id, v.name);
  end if;
  return v_id;
end $$;

-- Remboursement : capital (dette ou créance), intérêts et frais (vraies charges ou vrais produits).
create function public.record_loan_payment(
  p_loan_id uuid, p_date date, p_principal numeric, p_interest numeric, p_fees numeric,
  p_account_id uuid, p_note text default null, p_recurring_id uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare v_loan public.loans; v_payment uuid; v_out boolean;
begin
  select * into v_loan from public.loans where id = p_loan_id;
  if not found then raise exception 'Crédit introuvable.' using errcode = 'P0001'; end if;
  v_out := v_loan.direction = 'owed';

  insert into public.loan_payments (loan_id, kind, date, principal, interest, fees, account_id, note)
  values (p_loan_id, 'payment', p_date, coalesce(p_principal, 0), coalesce(p_interest, 0), coalesce(p_fees, 0), p_account_id, p_note)
  returning id into v_payment;

  if coalesce(p_principal, 0) > 0 then
    insert into public.transactions (type, amount, date, account_id, loan_id, loan_payment_id, recurring_id, description)
    values (case when v_out then 'debt_out' else 'lend_in' end, p_principal, p_date, p_account_id, p_loan_id, v_payment, p_recurring_id, v_loan.name);
  end if;
  if coalesce(p_interest, 0) > 0 then
    insert into public.transactions (type, amount, date, account_id, category_id, loan_id, loan_payment_id, recurring_id, description)
    values (case when v_out then 'expense' else 'income' end, p_interest, p_date, p_account_id,
      (select id from public.categories where system_key = case when v_out then 'loan_interest' else 'loan_interest_income' end),
      p_loan_id, v_payment, p_recurring_id, 'Intérêts : ' || v_loan.name);
  end if;
  if coalesce(p_fees, 0) > 0 then
    insert into public.transactions (type, amount, date, account_id, category_id, loan_id, loan_payment_id, recurring_id, description)
    values (case when v_out then 'expense' else 'income' end, p_fees, p_date, p_account_id,
      (select id from public.categories where system_key = case when v_out then 'loan_fees' else 'loan_interest_income' end),
      p_loan_id, v_payment, p_recurring_id, 'Frais : ' || v_loan.name);
  end if;
  return v_payment;
end $$;

-- Correction du capital restant, sans mouvement d'argent (remise de dette, erreur de saisie…).
create function public.adjust_loan(p_loan_id uuid, p_date date, p_new_remaining numeric, p_note text default null) returns void
language plpgsql set search_path = '' as $$
declare v_remaining numeric := public.loan_remaining(p_loan_id);
begin
  if v_remaining is null then raise exception 'Crédit introuvable.' using errcode = 'P0001'; end if;
  if p_new_remaining < 0 then raise exception 'Le capital restant ne peut pas être négatif.' using errcode = 'P0001'; end if;
  if p_new_remaining = v_remaining then return; end if;
  insert into public.loan_payments (loan_id, kind, date, principal, note)
  values (p_loan_id, 'adjustment', p_date, v_remaining - p_new_remaining, p_note);
end $$;

-- Réserve (ou libère) de l'argent pour un objectif, avec un transfert réel facultatif.
create function public.contribute_to_goal(
  p_goal_id uuid, p_amount numeric, p_date date,
  p_from_account_id uuid default null, p_to_account_id uuid default null,
  p_note text default null, p_recurring_id uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare v_tx uuid; v_id uuid; v_name text;
begin
  select name into v_name from public.savings_goals where id = p_goal_id;
  if not found then raise exception 'Objectif introuvable.' using errcode = 'P0001'; end if;
  if p_from_account_id is not null and p_to_account_id is not null and p_from_account_id <> p_to_account_id then
    insert into public.transactions (type, amount, date, account_id, to_account_id, recurring_id, description)
    values ('transfer', abs(p_amount), p_date, p_from_account_id, p_to_account_id, p_recurring_id, 'Objectif : ' || v_name)
    returning id into v_tx;
  end if;
  insert into public.goal_allocations (goal_id, amount, date, transaction_id, recurring_id, note)
  values (p_goal_id, p_amount, p_date, v_tx, p_recurring_id, p_note)
  returning id into v_id;
  return v_id;
end $$;

-- Budget valable à partir d'un mois. p_only_this_month rétablit l'ancien montant le mois suivant.
create function public.set_budget(
  p_category_id uuid, p_month date, p_amount numeric, p_only_this_month boolean default false
) returns void
language plpgsql set search_path = '' as $$
declare v_month date := date_trunc('month', p_month)::date; v_next date := (date_trunc('month', p_month) + interval '1 month')::date; v_previous numeric;
begin
  if p_only_this_month then
    select b.amount into v_previous from public.budgets b
      where b.category_id is not distinct from p_category_id and b.month <= v_month order by b.month desc limit 1;
    insert into public.budgets (category_id, month, amount) values (p_category_id, v_next, v_previous)
      on conflict (user_id, category_id, month) do nothing;
  end if;
  insert into public.budgets (category_id, month, amount) values (p_category_id, v_month, p_amount)
    on conflict (user_id, category_id, month) do update set amount = excluded.amount;
end $$;

-- Transforme une occurrence prévue en opération réelle, une seule fois (contrainte unique).
create function public.confirm_occurrence(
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
    insert into public.transactions (type, amount, date, account_id, to_account_id, category_id, income_source_id, recurring_id, description)
    values (r.type, p_amount, p_date, v_account, r.to_account_id, r.category_id, r.income_source_id, r.id, r.name)
    returning id into v_tx;
  end if;

  insert into public.recurring_occurrences (recurring_id, due_date, status, transaction_id, loan_payment_id, allocation_id)
  values (p_recurring_id, p_due_date, 'confirmed', v_tx, v_payment, v_allocation)
  on conflict (user_id, recurring_id, due_date) do update
    set status = 'confirmed', transaction_id = excluded.transaction_id, loan_payment_id = excluded.loan_payment_id,
        allocation_id = excluded.allocation_id;
end $$;

create function public.reorder_categories(p_ids uuid[]) returns void
language sql set search_path = '' as $$
  update public.categories c set sort_order = o.position::int
  from unnest(p_ids) with ordinality as o(id, position) where c.id = o.id;
$$;

create function public.reorder_goals(p_ids uuid[]) returns void
language sql set search_path = '' as $$
  update public.savings_goals g set priority = o.position::int
  from unnest(p_ids) with ordinality as o(id, position) where g.id = o.id;
$$;

-- Efface toutes les données financières ; le compte de connexion et les réglages restent.
create function public.delete_all_my_data() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.recurring_occurrences where user_id = auth.uid();
  delete from public.budgets               where user_id = auth.uid();
  delete from public.goal_allocations      where user_id = auth.uid();
  delete from public.loans                 where user_id = auth.uid(); -- cascade : remboursements et écritures liées
  delete from public.transactions          where user_id = auth.uid();
  delete from public.recurring_transactions where user_id = auth.uid();
  delete from public.savings_goals         where user_id = auth.uid();
  delete from public.income_sources        where user_id = auth.uid();
  delete from public.categories            where user_id = auth.uid() and parent_id is not null;
  delete from public.categories            where user_id = auth.uid();
  delete from public.accounts              where user_id = auth.uid();
end $$;

-- Remplace toutes les données par le contenu d'une sauvegarde JSON. Tout ou rien.
create function public.restore_backup(p_backup jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  t text; cols text; v_data jsonb;
  tables constant text[] := array['accounts', 'categories', 'income_sources', 'savings_goals', 'loans', 'recurring_transactions',
    'loan_payments', 'transactions', 'goal_allocations', 'budgets', 'recurring_occurrences'];
begin
  if p_backup ->> 'format' is distinct from 'personal-finance-manager' or (p_backup ->> 'version')::int is distinct from 1 then
    raise exception 'Ce fichier n''est pas une sauvegarde compatible.' using errcode = 'P0001';
  end if;
  foreach t in array tables loop
    if jsonb_typeof(p_backup -> 'data' -> t) is distinct from 'array' then
      raise exception 'Sauvegarde incomplète : « % » est absent.', t using errcode = 'P0001';
    end if;
  end loop;

  perform public.delete_all_my_data();
  perform set_config('app.restoring', 'on', true);

  foreach t in array tables loop
    -- L'identité vient de la session, jamais du fichier.
    select coalesce(jsonb_agg(e.value || jsonb_build_object('user_id', auth.uid())
             order by (e.value ->> 'parent_id') is not null), '[]'::jsonb)
      into v_data from jsonb_array_elements(p_backup -> 'data' -> t) e;
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
      from information_schema.columns where table_schema = 'public' and table_name = t;
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)', t, cols, cols, t) using v_data;
  end loop;

  if jsonb_typeof(p_backup -> 'data' -> 'app_settings') = 'object' then
    update public.app_settings s set
      currency = n.currency, currency_label = n.currency_label, timezone = n.timezone, date_format = n.date_format,
      budget_info_pct = n.budget_info_pct, budget_warning_pct = n.budget_warning_pct, budget_limit_pct = n.budget_limit_pct,
      savings_rate_target = n.savings_rate_target, emergency_months = n.emergency_months, auto_logout_minutes = n.auto_logout_minutes
    from jsonb_populate_record(null::public.app_settings, p_backup -> 'data' -> 'app_settings') n
    where s.user_id = auth.uid();
  end if;
  perform set_config('app.restoring', 'off', true);
end $$;

-- Supprime le compte de connexion et, par cascade, toutes les données. Irréversible.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'account_balance', 'loan_remaining', 'create_loan', 'record_loan_payment', 'adjust_loan', 'contribute_to_goal', 'set_budget',
    'confirm_occurrence', 'reorder_categories', 'reorder_goals', 'delete_all_my_data', 'restore_backup', 'delete_my_account')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
