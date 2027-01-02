-- Fourchette mensuelle habituelle des dépenses du quotidien (alimentation, transport…), affichée dans les relevés.
-- Additive : deux colonnes facultatives. Les sauvegardes plus anciennes restent restaurables.
alter table public.app_settings
  add column daily_min numeric(14, 2) check (daily_min >= 0),
  add column daily_max numeric(14, 2) check (daily_max > 0),
  add constraint daily_range check ((daily_min is null) = (daily_max is null) and daily_min <= daily_max);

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
      reminder_hour = coalesce(n.reminder_hour, s.reminder_hour), reminder_show_amount = coalesce(n.reminder_show_amount, s.reminder_show_amount),
      daily_min = n.daily_min, daily_max = n.daily_max
    from jsonb_populate_record(null::public.app_settings, p_backup -> 'data' -> 'app_settings') n
    where s.user_id = auth.uid();
  end if;
  perform set_config('app.restoring', 'off', true);
end $$;
