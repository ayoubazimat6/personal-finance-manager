-- =============================================================================
-- Règles d'intégrité financière, appliquées par la base elle-même.
-- =============================================================================

-- Vrai pendant une restauration de sauvegarde (données déjà validées à l'origine)
create function private.is_restoring() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.restoring', true), '') = 'on';
$$;

create function private.user_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone coalesce(
    (select s.timezone from public.app_settings s where s.user_id = auth.uid()), 'Africa/Casablanca'))::date;
$$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'app_settings', 'accounts', 'categories', 'income_sources', 'transactions', 'budgets',
    'savings_goals', 'goal_allocations', 'loans', 'loan_payments', 'recurring_transactions', 'recurring_occurrences']
  loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- Solde d'un compte = ouverture + entrées − sorties. Un transfert touche les deux comptes, rien d'autre.
create function public.account_balance(p_account_id uuid) returns numeric
language sql stable set search_path = '' as $$
  select a.opening_balance + coalesce((
    select sum(case
      when t.account_id = a.id and t.type in ('income', 'debt_in', 'lend_in') then t.amount
      when t.account_id = a.id then -t.amount
      else t.amount end)
    from public.transactions t
    where t.user_id = a.user_id and (t.account_id = a.id or t.to_account_id = a.id)), 0)
  from public.accounts a where a.id = p_account_id;
$$;

create function public.loan_remaining(p_loan_id uuid) returns numeric
language sql stable set search_path = '' as $$
  select l.opening_principal - coalesce((select sum(p.principal) from public.loan_payments p where p.loan_id = l.id), 0)
  from public.loans l where l.id = p_loan_id;
$$;

create function private.check_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Fuseau horaire inconnu.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger check_timezone before insert or update of timezone on public.app_settings
  for each row execute function private.check_timezone();

create function private.check_category() returns trigger
language plpgsql set search_path = '' as $$
declare parent public.categories;
begin
  if tg_op = 'UPDATE' and new.kind <> old.kind then
    raise exception 'Le type d''une catégorie ne peut pas changer.' using errcode = 'P0001';
  end if;
  if new.parent_id is not null and not private.is_restoring() then
    select * into parent from public.categories where id = new.parent_id and user_id = new.user_id;
    if parent.parent_id is not null then
      raise exception 'Une sous-catégorie ne peut pas contenir d''autres sous-catégories.' using errcode = 'P0001';
    end if;
    if parent.kind <> new.kind then
      raise exception 'La sous-catégorie doit être du même type que sa catégorie.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.categories c where c.parent_id = new.id) then
      raise exception 'Cette catégorie contient des sous-catégories : elle ne peut pas en devenir une.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger check_category before insert or update on public.categories
  for each row execute function private.check_category();

create function private.check_account() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.is_restoring() then return new; end if;
  if new.opening_date > private.user_today() then
    raise exception 'La date du solde de départ ne peut pas être dans le futur.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if new.archived_at is not null and old.archived_at is null and public.account_balance(new.id) <> 0 then
      raise exception 'Vide ce compte par un transfert avant de l''archiver : son solde doit être à zéro.' using errcode = 'P0001';
    end if;
    if new.opening_date > old.opening_date and exists (
      select 1 from public.transactions t
      where (t.account_id = new.id or t.to_account_id = new.id) and t.date < new.opening_date) then
      raise exception 'Des opérations existent avant cette date de départ.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger check_account before insert or update on public.accounts
  for each row execute function private.check_account();

create function private.check_transaction() returns trigger
language plpgsql set search_path = '' as $$
declare acc record;
begin
  if private.is_restoring() then return new; end if;

  -- Une opération future n'est pas une opération réelle : elle doit être planifiée.
  if new.date > private.user_today() then
    raise exception 'Une opération future doit être planifiée, pas enregistrée comme réelle.' using errcode = 'P0001';
  end if;

  for acc in select a.name, a.opening_date, a.archived_at from public.accounts a
             where a.user_id = new.user_id and a.id in (new.account_id, new.to_account_id) loop
    if new.date < acc.opening_date then
      raise exception 'Cette date précède le solde de départ du compte « % » (%). Choisis d''abord une date de départ plus ancienne pour ce compte.',
        acc.name, to_char(acc.opening_date, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    if acc.archived_at is not null then
      raise exception 'Le compte « % » est archivé.', acc.name using errcode = 'P0001';
    end if;
  end loop;

  if new.category_id is not null and not exists (
    select 1 from public.categories c where c.id = new.category_id and c.user_id = new.user_id and c.kind = new.type) then
    raise exception 'La catégorie ne correspond pas au type d''opération.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger check_transaction before insert or update on public.transactions
  for each row execute function private.check_transaction();

-- Les écritures créées par un crédit se gèrent depuis ce crédit, sinon le capital restant deviendrait faux.
create function private.protect_loan_transaction() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.is_restoring() or old.loan_id is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    -- Profondeur > 1 : suppression en cascade depuis le crédit, le remboursement ou le compte utilisateur.
    if pg_trigger_depth() = 1 then
      raise exception 'Cette opération est liée à un crédit : modifie-la depuis le module Dettes et crédits.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if (new.type, new.amount, new.date, new.loan_id, new.loan_payment_id, new.account_id)
     is distinct from (old.type, old.amount, old.date, old.loan_id, old.loan_payment_id, old.account_id) then
    raise exception 'Cette opération est liée à un crédit : modifie-la depuis le module Dettes et crédits.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger protect_loan_transaction before update or delete on public.transactions
  for each row execute function private.protect_loan_transaction();

-- Le transfert lié à une contribution garde le même montant que la contribution.
create function private.protect_goal_transfer() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.type, new.amount, new.date) is distinct from (old.type, old.amount, old.date)
     and exists (select 1 from public.goal_allocations g where g.transaction_id = old.id) then
    raise exception 'Ce transfert alimente un objectif : supprime-le puis refais la contribution.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger protect_goal_transfer before update on public.transactions
  for each row execute function private.protect_goal_transfer();

create function private.check_loan_payment() returns trigger
language plpgsql set search_path = '' as $$
declare v_remaining numeric; v_loan public.loans;
begin
  if private.is_restoring() then return new; end if;
  select * into v_loan from public.loans l where l.id = new.loan_id and l.user_id = new.user_id for update;
  if not found then raise exception 'Crédit introuvable.' using errcode = 'P0001'; end if;
  if tg_op = 'UPDATE' then
    if (new.loan_id, new.kind, new.date, new.principal, new.interest, new.fees, new.account_id)
       is distinct from (old.loan_id, old.kind, old.date, old.principal, old.interest, old.fees, old.account_id) then
      raise exception 'Un remboursement ne se modifie pas : supprime-le puis enregistre-le à nouveau.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if new.date > private.user_today() then
    raise exception 'Un remboursement futur doit être planifié.' using errcode = 'P0001';
  end if;
  if new.date < v_loan.start_date then
    raise exception 'La date précède le début du crédit.' using errcode = 'P0001';
  end if;
  v_remaining := public.loan_remaining(new.loan_id);
  if new.principal > v_remaining then
    raise exception 'Le capital remboursé dépasse le capital restant (%).', v_remaining using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger check_loan_payment before insert or update on public.loan_payments
  for each row execute function private.check_loan_payment();

create function private.sync_loan_status() returns trigger
language plpgsql set search_path = '' as $$
declare v_loan uuid := coalesce(new.loan_id, old.loan_id);
begin
  if not private.is_restoring() then
    update public.loans l
       set status = case when public.loan_remaining(v_loan) <= 0 then 'closed' else 'active' end
     where l.id = v_loan;
  end if;
  return null;
end $$;
create trigger sync_loan_status after insert or delete on public.loan_payments
  for each row execute function private.sync_loan_status();

create function private.check_goal_allocation() returns trigger
language plpgsql set search_path = '' as $$
declare v_goal uuid := coalesce(new.goal_id, old.goal_id); v_total numeric;
begin
  if private.is_restoring() then return null; end if;
  if tg_op <> 'DELETE' and new.date > private.user_today() then
    raise exception 'Une contribution future doit être planifiée.' using errcode = 'P0001';
  end if;
  -- Verrou sur l'objectif : deux retraits simultanés ne peuvent pas passer sous zéro.
  perform 1 from public.savings_goals g where g.id = v_goal for update;
  if not found then return null; end if;
  select coalesce(sum(a.amount), 0) into v_total from public.goal_allocations a where a.goal_id = v_goal;
  if v_total < 0 then
    raise exception 'Le montant retiré dépasse ce qui est réservé à cet objectif.' using errcode = 'P0001';
  end if;
  return null;
end $$;
create trigger check_goal_allocation after insert or update or delete on public.goal_allocations
  for each row execute function private.check_goal_allocation();
