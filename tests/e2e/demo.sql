-- DONNÉES DE DÉMONSTRATION FICTIVES. Base locale uniquement, compte owner@example.test.
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = 'owner@example.test'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.delete_all_my_data();
reset role; select private.seed_categories(id) from auth.users where email = 'owner@example.test'; set local role authenticated;
do $$
declare
  d0 date := (date_trunc('month', current_date) - interval '6 months')::date;
  bank uuid; cash uuid; sav uuid; res uuid; src uuid; free uuid; car uuid; urg uuid; trip uuid; loan uuid; r_sal uuid; r_rent uuid; r_net uuid; r_loan uuid; daret uuid; m int; i int; d date; pay uuid;
  c record;
  function_cat uuid;
begin
  insert into public.accounts (name, type, opening_balance, opening_date, sort_order) values ('Banque Démo', 'checking', 18500, d0, 0) returning id into bank;
  insert into public.accounts (name, type, opening_balance, opening_date, sort_order) values ('Espèces', 'cash', 900, d0, 1) returning id into cash;
  insert into public.accounts (name, type, opening_balance, opening_date, sort_order) values ('Livret Démo', 'savings', 22000, d0, 2) returning id into sav;
  insert into public.accounts (name, type, opening_balance, opening_date, sort_order) values ('Réserve', 'reserve', 9000, d0, 3) returning id into res;
  insert into public.income_sources (name, type) values ('Employeur Démo', 'salary') returning id into src;
  insert into public.income_sources (name, type) values ('Missions', 'freelance') returning id into free;
  insert into public.recurring_transactions (name, type, amount, account_id, category_id, income_source_id, frequency, start_date) values ('Salaire', 'income', 12800, bank, (select id from public.categories where name = 'Salaire'), src, 'monthly', d0 + 26) returning id into r_sal;
  insert into public.recurring_transactions (name, type, amount, account_id, category_id, frequency, start_date) values ('Loyer', 'expense', 3800, bank, (select id from public.categories where name = 'Loyer'), 'monthly', d0 + 3) returning id into r_rent;
  insert into public.recurring_transactions (name, type, amount, account_id, category_id, frequency, start_date) values ('Internet', 'expense', 399, bank, (select id from public.categories where name = 'Internet'), 'monthly', d0 + 9) returning id into r_net;
  loan := public.create_loan(jsonb_build_object('direction','owed','name','Crédit moto','counterparty','Banque Démo','loan_type','bank','initial_principal',24000,'opening_principal',18000,'origin','existing','interest_rate',5.5,'start_date',d0,'installment_amount',1100,'payment_frequency','monthly'));
  insert into public.recurring_transactions (name, type, amount, account_id, loan_id, frequency, start_date) values ('Crédit moto', 'loan_payment', 1100, bank, loan, 'monthly', d0 + 4) returning id into r_loan;
  perform public.create_loan(jsonb_build_object('direction','receivable','name','Prêt à Karim','counterparty','Karim','loan_type','friend','initial_principal',2500,'origin','cash','start_date',d0 + 40,'due_date',current_date + 45), bank);
  insert into public.savings_goals (name, kind, target_amount, target_date, priority, icon, start_date) values ('Réserve d''urgence', 'emergency', 30000, current_date + 420, 1, 'shield-check', d0) returning id into urg;
  insert into public.savings_goals (name, target_amount, target_date, priority, icon, start_date) values ('Voiture', 90000, current_date + 700, 2, 'car', d0) returning id into car;
  insert into public.savings_goals (name, target_amount, target_date, priority, icon, start_date) values ('Voyage en Turquie', 14000, current_date + 200, 3, 'plane', d0) returning id into trip;
  perform public.contribute_to_goal(urg, 9000, d0 + 1);
  perform public.contribute_to_goal(car, 15000, d0 + 1);
  for m in 0..6 loop
    d := (d0 + make_interval(months => m))::date;
    if d + 26 <= current_date then perform public.confirm_occurrence(r_sal, ((d0 + 26) + make_interval(months => m))::date, ((d0 + 26) + make_interval(months => m))::date, 12800); end if;
    if d + 3 <= current_date then perform public.confirm_occurrence(r_rent, ((d0 + 3) + make_interval(months => m))::date, ((d0 + 3) + make_interval(months => m))::date, 3800); end if;
    if d + 9 <= current_date and m < 6 then perform public.confirm_occurrence(r_net, ((d0 + 9) + make_interval(months => m))::date, ((d0 + 9) + make_interval(months => m))::date, 399); end if;
    if d + 4 <= current_date then perform public.confirm_occurrence(r_loan, ((d0 + 4) + make_interval(months => m))::date, ((d0 + 4) + make_interval(months => m))::date, 1100, bank, round((18000 - m * 1020) * 0.055 / 12, 2)); end if;
    if d + 27 <= current_date then perform public.contribute_to_goal(urg, 700, d + 27, bank, res); perform public.contribute_to_goal(car, 900, d + 27, bank, sav); end if;
    if m in (1, 3, 4) then insert into public.transactions (type, amount, date, account_id, category_id, income_source_id, description) values ('income', 1500 + m * 400, d + 15, bank, (select id from public.categories where name = 'Freelance'), free, 'Mission démo'); end if;
  end loop;
  i := 0;
  for d in select generate_series(d0, current_date, interval '1 day')::date loop
    i := i + 1;
    insert into public.transactions (type, amount, date, account_id, category_id) select 'expense', round((35 + (i * 37 % 60))::numeric + (i % 4) * 0.25, 2), d, case when i % 3 = 0 then cash else bank end, id from public.categories where name = (array['Courses','Café','Courses','Restaurants','Taxi','Courses','Livraison'])[1 + i % 7];
    if i % 9 = 0 then insert into public.transactions (type, amount, date, account_id, category_id, description) select 'expense', 180 + i % 50, d, bank, id, null from public.categories where name = (array['Carburant','Vêtements','Sorties','Santé'])[1 + (i / 9) % 4]; end if;
    if i % 30 = 0 then insert into public.transactions (type, amount, date, account_id, to_account_id) values ('transfer', 1500, d, bank, cash); end if;
    if i in (48, 121, 175) then insert into public.transactions (type, amount, date, account_id, category_id, description, is_unexpected) select 'expense', 640 + i, d, bank, id, 'Réparation imprévue', true from public.categories where name = 'Entretien véhicule'; end if;
  end loop;
  daret := public.create_daret(jsonb_build_object('name', 'Daret du travail', 'contribution', 1000, 'members', 10, 'start_date', d0 + 2, 'my_turn', 3), bank);
  for m in 0..9 loop
    d := ((d0 + 2) + make_interval(months => m))::date;
    if d <= current_date then
      perform public.confirm_occurrence((select id from public.recurring_transactions where daret_id = daret and type = 'daret_payment'), d, d, 1000);
      if m = 2 then perform public.confirm_occurrence((select id from public.recurring_transactions where daret_id = daret and type = 'daret_payout'), d, d, 10000); end if;
    end if;
  end loop;
  perform public.create_daret(jsonb_build_object('name', 'Daret famille', 'contribution', 500, 'members', 12, 'start_date', current_date - 70, 'my_turn', 9, 'opening_rounds', 3), bank, 2);
  perform public.set_budget(null, d0, 9500);
  perform public.set_budget((select id from public.categories where name = 'Alimentation'), d0, 1900);
  perform public.set_budget((select id from public.categories where name = 'Restaurants'), d0, 250);
  perform public.set_budget((select id from public.categories where name = 'Transport'), d0, 700);
  update public.app_settings set daily_min = 1800, daily_max = 2300;
end $$;
commit;
