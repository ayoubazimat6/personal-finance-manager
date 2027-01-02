-- Tests de sécurité et d'intégrité, indépendants de l'interface.
-- Lancer : npm run test:db   (tout est annulé à la fin par ROLLBACK)
\set ON_ERROR_STOP on
\set QUIET on
\pset format unaligned
\pset tuples_only on
begin;
create schema tests;
grant usage, create on schema tests to anon, authenticated;
create table tests.ids (key text primary key, id uuid);
grant all on tests.ids to anon, authenticated;

create function tests.ok(cond boolean, label text) returns text language plpgsql as $$
begin
  if cond is not true then raise exception 'ÉCHEC : %', label; end if;
  return 'ok   ' || label;
end $$;
-- Vérifie que la requête est refusée, et pour la bonne raison.
create function tests.rejects(sql text, pattern text, label text) returns text language plpgsql as $$
declare msg text;
begin
  begin execute sql;
  exception when others then
    msg := sqlstate || ' ' || sqlerrm;
    if msg !~* pattern then raise exception 'ÉCHEC : % — erreur inattendue : %', label, msg; end if;
    return 'ok   ' || label;
  end;
  raise exception 'ÉCHEC : % — la requête a été acceptée', label;
end $$;
create function tests.affected(sql text) returns int language plpgsql as $$
declare n int; begin execute sql; get diagnostics n = row_count; return n; end $$;
create function tests.login(uid uuid, aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text end, true) $$;
create function tests.id(k text) returns uuid language sql stable as $$ select id from tests.ids where key = k $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------- Compte propriétaire unique
delete from auth.users;
delete from private.owner_config;
select tests.rejects($$insert into auth.users (id, email) values (gen_random_uuid(), 'a@example.test')$$, 'Inscription fermée', 'sans adresse configurée, toute inscription est refusée');
select tests.ok(private.set_owner_email(' Owner@Example.test ') like '%owner@example.test', 'adresse du propriétaire normalisée');
select tests.rejects($$insert into auth.users (id, email) values (gen_random_uuid(), 'intrus@example.test')$$, 'Inscription fermée', 'une autre adresse est refusée');
insert into tests.ids values ('owner', gen_random_uuid()), ('intruder', gen_random_uuid());
insert into auth.users (id, email) values (tests.id('owner'), 'owner@example.test');
select tests.ok((select count(*) = 1 from private.app_owner where user_id = tests.id('owner')), 'le propriétaire est enregistré');
select tests.ok((select count(*) from public.categories where user_id = tests.id('owner')) = 48, 'la bibliothèque de catégories est créée');
select tests.rejects($$insert into auth.users (id, email) values (gen_random_uuid(), 'second@example.test')$$, 'Inscription fermée', 'un second compte est refusé après le premier');
select tests.rejects($$select private.set_owner_email('voleur@example.test')$$, 'existe déjà', 'l''adresse ne change plus une fois le compte créé');
-- Identité étrangère : on contourne volontairement le verrou pour tester la RLS seule.
alter table auth.users disable trigger pfm_guard_signup;
alter table auth.users disable trigger pfm_provision_owner;
insert into auth.users (id, email) values (tests.id('intruder'), 'intrus@example.test');
alter table auth.users enable trigger pfm_guard_signup;
alter table auth.users enable trigger pfm_provision_owner;

-- ---------------------------------------------------------------- Couverture RLS
select tests.ok(not exists (
  select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity),
  'RLS activée sur toutes les tables publiques');
select tests.ok(not exists (
  select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and (select count(*) from pg_policy p where p.polrelid = c.oid) <> 4), 'quatre politiques par table');
select tests.ok(not exists (
  select 1 from pg_policies where schemaname = 'public' and (roles <> '{authenticated}'
    or coalesce(qual, with_check) not like '%auth.uid()%' or coalesce(qual, with_check) not like '%is_owner()%')),
  'chaque politique exige auth.uid() = user_id et le propriétaire');
select tests.ok(not exists (
  select 1 from pg_class c, unnest(array['select', 'insert', 'update', 'delete', 'truncate']) priv
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and has_table_privilege('anon', c.oid, priv)),
  'anon n''a aucun droit sur les tables');
select tests.ok(not exists (
  select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'truncate')),
  'TRUNCATE (qui ignore la RLS) est interdit');
select tests.ok(not exists (
  select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  'anon ne peut exécuter aucune fonction');
select tests.ok(not exists (
  select 1 from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  and (p.proconfig is null or not p.proconfig::text like '%search_path%')), 'search_path figé sur toutes les fonctions');
select tests.ok(not exists (
  select 1 from information_schema.columns c where c.table_schema = 'public' and c.data_type in ('real', 'double precision', 'money')),
  'aucun montant en virgule flottante');

-- ---------------------------------------------------------------- Règles financières (propriétaire)
select tests.login(tests.id('owner'));
set local role authenticated;
insert into tests.ids select 'today', null;
select tests.ok((select count(*) from public.app_settings) = 1, 'le propriétaire lit ses réglages');
with a as (insert into public.accounts (name, type, opening_balance, opening_date) values ('Banque', 'checking', 10000, current_date - 60) returning id)
  insert into tests.ids select 'bank', id from a;
with a as (insert into public.accounts (name, type, opening_balance, opening_date) values ('Épargne', 'savings', 0, current_date - 60) returning id)
  insert into tests.ids select 'savings', id from a;
insert into tests.ids select 'groceries', id from public.categories where name = 'Courses';
insert into tests.ids select 'salary', id from public.categories where name = 'Salaire';

insert into public.transactions (type, amount, date, account_id, category_id) values
  ('income', 8000, current_date - 5, tests.id('bank'), tests.id('salary')),
  ('expense', 0.10, current_date - 4, tests.id('bank'), tests.id('groceries')),
  ('expense', 0.20, current_date - 4, tests.id('bank'), tests.id('groceries'));
insert into public.transactions (type, amount, date, account_id, to_account_id) values ('transfer', 3000, current_date - 3, tests.id('bank'), tests.id('savings'));
select tests.ok(public.account_balance(tests.id('bank')) = 14999.70, 'solde exact au centime (0,10 + 0,20 = 0,30)');
select tests.ok(public.account_balance(tests.id('savings')) = 3000, 'le transfert crédite l''autre compte');

select tests.rejects(format($$insert into public.transactions (type, amount, date, account_id) values ('expense', 5, current_date + 3, %L)$$, tests.id('bank')), 'planifiée', 'une opération future n''est pas enregistrée comme réelle');
select tests.rejects(format($$insert into public.transactions (type, amount, date, account_id) values ('expense', -5, current_date - 1, %L)$$, tests.id('bank')), '23514', 'montant négatif refusé');
select tests.rejects(format($$insert into public.transactions (type, amount, date, account_id) values ('expense', 5, current_date - 90, %L)$$, tests.id('bank')), 'précède', 'date antérieure au solde de départ refusée');
select tests.rejects(format($$insert into public.transactions (type, amount, date, account_id, to_account_id) values ('transfer', 5, current_date - 1, %1$L, %1$L)$$, tests.id('bank')), '23514', 'transfert vers le même compte refusé');
select tests.rejects(format($$insert into public.transactions (type, amount, date, account_id, category_id) values ('expense', 5, current_date - 1, %L, %L)$$, tests.id('bank'), tests.id('salary')), 'catégorie', 'catégorie de revenu refusée pour une dépense');
select tests.rejects(format($$insert into public.transactions (type, amount, date, account_id, is_unexpected) values ('income', 5, current_date - 1, %L, true)$$, tests.id('bank')), '23514', 'seule une dépense peut être imprévue');
select tests.rejects(format($$delete from public.categories where id = %L$$, tests.id('groceries')), '23503', 'catégorie utilisée : suppression refusée');
select tests.rejects(format($$update public.accounts set archived_at = now() where id = %L$$, tests.id('bank')), 'solde', 'compte non vide : archivage refusé');

-- Dettes : emprunt avec argent reçu
insert into tests.ids select 'loan', public.create_loan(jsonb_build_object('direction', 'owed', 'name', 'Prêt', 'counterparty', 'Banque X', 'loan_type', 'bank',
  'initial_principal', 5000, 'origin', 'cash', 'start_date', current_date - 20), tests.id('bank'));
select tests.ok(public.account_balance(tests.id('bank')) = 19999.70, 'argent emprunté reçu sur le compte');
select tests.ok((select sum(amount) from public.transactions where type = 'income') = 8000, 'emprunter n''est pas un revenu');
insert into tests.ids select 'payment', public.record_loan_payment(tests.id('loan'), current_date - 2, 900, 80, 20, tests.id('bank'));
select tests.ok(public.loan_remaining(tests.id('loan')) = 4100, 'seul le capital réduit la dette');
select tests.ok(public.account_balance(tests.id('bank')) = 18999.70, 'capital + intérêts + frais sortent du compte');
select tests.ok((select sum(amount) from public.transactions where type = 'expense') = 100.30, 'seuls intérêts et frais sont des dépenses');
select tests.rejects(format($$select public.record_loan_payment(%L, current_date - 1, 4100.01, 0, 0, %L)$$, tests.id('loan'), tests.id('bank')), 'dépasse', 'rembourser plus que le restant est refusé');
select tests.rejects(format($$delete from public.transactions where loan_payment_id = %L$$, tests.id('payment')), 'liée à un crédit', 'écriture de crédit protégée');
select tests.rejects(format($$update public.transactions set amount = 1 where loan_payment_id = %L$$, tests.id('payment')), 'liée à un crédit', 'écriture de crédit non modifiable');
insert into tests.ids select 'final', public.record_loan_payment(tests.id('loan'), current_date - 1, 4100, 0, 0, tests.id('bank'));
select tests.ok((select status from public.loans where id = tests.id('loan')) = 'closed', 'crédit soldé automatiquement');
delete from public.loan_payments where id = tests.id('final');
select tests.ok((select status from public.loans where id = tests.id('loan')) = 'active' and public.loan_remaining(tests.id('loan')) = 4100, 'annuler un remboursement rouvre le crédit');
select tests.ok(public.account_balance(tests.id('bank')) = 18999.70, 'et rend l''argent au compte');
select public.adjust_loan(tests.id('loan'), current_date - 1, 4000, 'remise');
select tests.ok(public.loan_remaining(tests.id('loan')) = 4000 and public.account_balance(tests.id('bank')) = 18999.70, 'un ajustement ne touche aucun compte');
-- Argent prêté
insert into tests.ids select 'lent', public.create_loan(jsonb_build_object('direction', 'receivable', 'name', 'Prêt Karim', 'counterparty', 'Karim', 'loan_type', 'friend',
  'initial_principal', 1000, 'origin', 'cash', 'start_date', current_date - 20), tests.id('bank'));
select tests.ok((select sum(amount) from public.transactions where type = 'expense') = 100.30, 'prêter n''est pas une dépense');
-- Achat financé : une dépense, une dette, aucun compte touché
insert into tests.ids select 'purchase', public.create_loan(jsonb_build_object('direction', 'owed', 'name', 'Téléphone 4x', 'counterparty', 'Magasin', 'loan_type', 'installment',
  'initial_principal', 2000, 'origin', 'purchase', 'start_date', current_date - 10), null, tests.id('groceries'));
select tests.ok(public.account_balance(tests.id('bank')) = 17999.70 and (select sum(amount) from public.transactions where type = 'expense') = 2100.30, 'achat à crédit : dépense constatée sans mouvement de compte');

-- Objectifs
with g as (insert into public.savings_goals (name, target_amount) values ('Voiture', 60000) returning id) insert into tests.ids select 'goal', id from g;
insert into tests.ids select 'alloc', public.contribute_to_goal(tests.id('goal'), 1500, current_date - 1, tests.id('bank'), tests.id('savings'));
select tests.ok(public.account_balance(tests.id('savings')) = 4500 and public.account_balance(tests.id('bank')) = 16499.70, 'contribution avec transfert');
select tests.ok((select sum(amount) from public.transactions where type = 'expense') = 2100.30, 'épargner n''est pas une dépense');
select tests.rejects(format($$select public.contribute_to_goal(%L, -1500.01, current_date - 1)$$, tests.id('goal')), 'dépasse', 'retrait supérieur au montant réservé refusé');
delete from public.transactions where id = (select transaction_id from public.goal_allocations where id = tests.id('alloc'));
select tests.ok(not exists (select 1 from public.goal_allocations where id = tests.id('alloc')), 'supprimer le transfert annule la réservation');

-- Récurrence
with r as (insert into public.recurring_transactions (name, type, amount, account_id, category_id, frequency, start_date)
  values ('Salaire', 'income', 8000, tests.id('bank'), tests.id('salary'), 'monthly', current_date - 2) returning id) insert into tests.ids select 'rule', id from r;
select tests.ok((select count(*) from public.transactions where recurring_id = tests.id('rule')) = 0, 'planifier ne crée aucune opération réelle');
select public.confirm_occurrence(tests.id('rule'), current_date - 2, current_date - 1, 8100);
select tests.ok((select amount = 8100 and date = current_date - 1 from public.transactions where recurring_id = tests.id('rule')), 'confirmer crée l''opération avec les valeurs corrigées');
select tests.rejects(format($$select public.confirm_occurrence(%L, current_date - 2, current_date - 1, 8000)$$, tests.id('rule')), 'déjà confirmée', 'une échéance ne se confirme pas deux fois');
delete from public.transactions where recurring_id = tests.id('rule');
select tests.ok((select count(*) from public.recurring_occurrences) = 0, 'supprimer l''opération remet l''échéance à prévoir');
select public.confirm_occurrence(tests.id('rule'), current_date - 2, current_date - 1, 8100);

-- Budgets
select public.set_budget(tests.id('groceries'), date '2026-01-01', 1500);
select public.set_budget(tests.id('groceries'), date '2026-03-01', 2000, true);
select tests.ok((select array_agg(amount order by month) from public.budgets) = array[1500, 2000, 1500]::numeric[], 'budget d''un seul mois : l''ancien montant revient ensuite');

-- ---------------------------------------------------------------- Darets
insert into tests.ids select 'daret', public.create_daret(jsonb_build_object('name', 'Daret amis', 'contribution', 1000, 'members', 10, 'start_date', current_date - 1, 'my_turn', 3), tests.id('bank'));
create temp table before_daret as select public.account_balance(tests.id('bank')) bank, (select coalesce(sum(amount), 0) from public.transactions where type in ('income', 'expense')) flows;
select tests.ok((select count(*) from public.transactions where daret_id = tests.id('daret')) = 0, 'créer une daret n''enregistre aucun paiement');
select tests.ok((select amount = 1000 and end_date = (start_date + interval '9 months')::date from public.recurring_transactions where daret_id = tests.id('daret') and type = 'daret_payment'), 'dix cotisations planifiées, jusqu''au dernier tour');
select tests.ok((select amount = 10000 and start_date = ((current_date - 1) + interval '2 months')::date from public.recurring_transactions where daret_id = tests.id('daret') and type = 'daret_payout'), 'cagnotte de 10 000 planifiée au tour 3');
select public.confirm_occurrence((select id from public.recurring_transactions where daret_id = tests.id('daret') and type = 'daret_payment'), current_date - 1, current_date - 1, 1000);
select tests.ok(public.account_balance(tests.id('bank')) = (select bank - 1000 from before_daret), 'la cotisation sort du compte');
select public.confirm_occurrence(r.id, r.start_date, current_date - 1, 10000) from public.recurring_transactions r where r.daret_id = tests.id('daret') and r.type = 'daret_payout';
select tests.ok(public.account_balance(tests.id('bank')) = (select bank + 9000 from before_daret), 'la cagnotte entre sur le compte');
select tests.ok((select sum(amount) from public.transactions where type in ('income', 'expense')) = (select flows from before_daret), 'une daret n''est ni un revenu ni une dépense');
select tests.rejects(format($$select public.update_daret(%L, 'Daret amis', 5, %L, 1, null)$$, tests.id('daret'), tests.id('bank')), 'déjà reçue', 'le tour ne change plus après la cagnotte');
select tests.rejects(format($$insert into public.transactions (type, amount, date, account_id) values ('daret_out', 5, current_date - 1, %L)$$, tests.id('bank')), '23514', 'une cotisation appartient toujours à une daret');
insert into tests.ids select 'daret2', public.create_daret(jsonb_build_object('name', 'Daret famille', 'contribution', 500, 'members', 4, 'start_date', current_date - 70, 'opening_rounds', 2), tests.id('bank'), 3);
select tests.ok((select count(*) from public.recurring_transactions where daret_id = tests.id('daret2')) = 1, 'tour inconnu : aucune cagnotte planifiée');
select public.update_daret(tests.id('daret2'), 'Daret maison', 4, tests.id('bank'), 2, null);
select tests.ok((select string_agg(type || name || amount || reminder_days, ',' order by type) from public.recurring_transactions where daret_id = tests.id('daret2')) = 'daret_paymentDaret maison500.002,daret_payoutCagnotte : Daret maison2000.002', 'connaître son tour planifie la cagnotte');
select tests.rejects($$select public.create_daret('{"name":"X","contribution":10,"members":3,"my_turn":4,"start_date":"2026-01-01"}', null)$$, '23514', 'un tour au-delà du nombre de personnes est refusé');

-- ---------------------------------------------------------------- Rappels
select tests.ok(private.step_date('2026-01-31', 'monthly', 1, 1) = '2026-02-28' and private.step_date('2026-01-31', 'monthly', 1, 2) = '2026-03-31', 'le 31 reste le 31 après un mois court');
update public.recurring_transactions set active = false;
with r as (insert into public.recurring_transactions (name, type, amount, account_id, frequency, start_date, reminder_days) values
  ('Loyer', 'expense', 3000, tests.id('bank'), 'monthly', '2030-01-31', 2), ('Salle de sport', 'expense', 250, tests.id('bank'), 'weekly', '2030-01-07', 0),
  ('Sans rappel', 'expense', 10, tests.id('bank'), 'daily', '2030-01-01', null) returning id, name) insert into tests.ids select name, id from r;
insert into public.recurring_occurrences (recurring_id, due_date, status) values (tests.id('Salle de sport'), '2030-03-04', 'skipped');
reset role;
create function tests.reminders(at timestamptz) returns text language sql as $$ select coalesce(string_agg(title || ' / ' || body, ' ; ' order by title), '') from private.pending_reminders(at) $$;
select tests.ok(tests.reminders('2030-02-26 07:00+01') = '', 'aucun rappel avant l''heure choisie');
select tests.ok(tests.reminders('2030-02-26 12:00+01') = 'Loyer / À payer dans 2 jours, le 28/02', 'rappel deux jours avant, fin de mois comprise');
select tests.ok(tests.reminders('2030-02-27 12:00+01') = '', 'pas de rappel entre les deux');
select tests.ok(tests.reminders('2030-02-28 12:00+01') = 'Loyer / À payer aujourd''hui', 'rappel le jour même');
select tests.ok(tests.reminders('2030-03-04 12:00+01') = '' and tests.reminders('2030-03-11 12:00+01') like 'Salle de sport%', 'une échéance annulée ne sonne pas, la suivante oui');
insert into public.recurring_occurrences (user_id, recurring_id, due_date, status, override_date, override_amount) values (tests.id('owner'), tests.id('Loyer'), '2030-03-31', 'modified', '2030-03-20', 3200);
update public.app_settings set reminder_show_amount = true;
select tests.ok(tests.reminders('2030-03-20 12:00+01') = 'Loyer / À payer aujourd''hui : 3 200 DH' and tests.reminders('2030-03-31 12:00+01') = '', 'échéance déplacée : rappel à la nouvelle date, avec le montant si demandé');
select tests.ok((select count(*) from private.claim_reminders()) = 0, 'sans appareil inscrit, aucun rappel n''est consommé');
insert into private.reminder_log values (tests.id('Loyer'), '2030-02-28', '2030-02-28');
select tests.ok(tests.reminders('2030-02-28 18:00+01') = '', 'un rappel ne part qu''une fois');
update public.app_settings set reminder_show_amount = false;
delete from public.recurring_transactions where name in ('Loyer', 'Salle de sport', 'Sans rappel');
update public.recurring_transactions set active = true;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (tests.id('owner'), 'https://push.example.test/abc', repeat('A', 87), repeat('B', 22));
set local role authenticated;
select tests.rejects($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('http://interne/', repeat('A', 87), repeat('B', 22))$$, '23514', 'adresse de notification non chiffrée refusée');
select tests.rejects($$select public.send_test_notification()$$, 'pas encore configurés', 'notification d''essai : message clair tant que rien n''est configuré');
select tests.rejects($$select * from private.push_config$$, 'permission denied', 'secrets d''envoi illisibles depuis l''application');
select tests.rejects($$select private.call_reminders('{}')$$, 'permission denied', 'l''envoi ne se déclenche pas directement');

-- Sauvegarde puis restauration : même contenu au retour
create function tests.dump() returns jsonb language plpgsql as $$
declare t text; d jsonb := '{}'; rows jsonb;
begin
  foreach t in array array['accounts','categories','income_sources','savings_goals','loans','darets','recurring_transactions','loan_payments','transactions','goal_allocations','budgets','recurring_occurrences'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by x.id), ''[]'') from public.%I x', t) into rows;
    d := d || jsonb_build_object(t, rows);
  end loop;
  return jsonb_build_object('format', 'personal-finance-manager', 'version', 1, 'data', d || jsonb_build_object('app_settings', (select to_jsonb(s) from public.app_settings s)));
end $$;
select tests.rejects($$update public.app_settings set daily_min = 2500, daily_max = 2000$$, 'daily_range', 'fourchette du quotidien inversée refusée');
select tests.rejects($$update public.app_settings set daily_min = 100$$, 'daily_range', 'fourchette du quotidien incomplète refusée');
update public.app_settings set daily_min = 1200, daily_max = 1500.50;
create temp table snap as select tests.dump() d;
update public.app_settings set daily_min = null, daily_max = null;
select public.restore_backup((select d from snap));
select tests.ok((select daily_min = 1200 and daily_max = 1500.50 from public.app_settings), 'la fourchette du quotidien revient avec la sauvegarde');
select tests.ok((select d -> 'data' = tests.dump() -> 'data' or
  (select bool_and((d -> 'data' -> k) = (tests.dump() -> 'data' -> k)) from unnest(array['darets','accounts','categories','transactions','loans','loan_payments','goal_allocations','budgets','recurring_occurrences','recurring_transactions']) k) from snap),
  'une sauvegarde restaurée est identique à l''original');
select public.restore_backup((select jsonb_set(d #- '{data,darets}', '{data}', ((d -> 'data') - 'darets') || jsonb_build_object(
  'transactions', (select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(d -> 'data' -> 'transactions') x where x ->> 'daret_id' is null),
  'recurring_transactions', (select coalesce(jsonb_agg(x - 'daret_id' - 'reminder_days'), '[]') from jsonb_array_elements(d -> 'data' -> 'recurring_transactions') x where x ->> 'daret_id' is null),
  'recurring_occurrences', (select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(d -> 'data' -> 'recurring_occurrences') x where x ->> 'recurring_id' in (select r ->> 'id' from jsonb_array_elements(d -> 'data' -> 'recurring_transactions') r where r ->> 'daret_id' is null)))) from snap));
select tests.ok((select count(*) from public.darets) = 0 and (select count(*) from public.transactions) > 0, 'une sauvegarde faite avant les darets reste restaurable');
select public.restore_backup((select d from snap));
select tests.rejects($$select public.restore_backup('{"format":"autre"}')$$, 'compatible', 'fichier étranger refusé à la restauration');

-- ---------------------------------------------------------------- Accès non autorisés
reset role;
create temp table before_counts as select (select count(*) from public.transactions) t, (select count(*) from public.accounts) a;
create temp table all_tables as select tablename from pg_tables where schemaname = 'public';
grant select on all_tables to anon, authenticated;

set local role authenticated;
select tests.login(tests.id('intruder'));
select tests.ok(tests.affected(format('select 1 from public.%I', tablename)) = 0, 'intrus connecté : 0 ligne lue dans ' || tablename) from all_tables order by tablename;
select tests.ok(tests.affected(format('update public.%I set updated_at = now()', tablename)) = 0, 'intrus connecté : 0 ligne modifiée dans ' || tablename) from all_tables order by tablename;
select tests.ok(tests.affected(format('delete from public.%I', tablename)) = 0, 'intrus connecté : 0 ligne supprimée dans ' || tablename) from all_tables order by tablename;
select tests.rejects($$insert into public.accounts (name, type, opening_date) values ('x', 'cash', current_date - 1)$$, 'row-level security', 'intrus : insertion à son nom refusée');
select tests.rejects(format($$insert into public.accounts (user_id, name, type, opening_date) values (%L, 'x', 'cash', current_date - 1)$$, tests.id('owner')), 'row-level security', 'intrus : insertion au nom du propriétaire refusée');
select tests.rejects($$select public.send_test_notification()$$, 'refusé', 'intrus : aucune notification');
select tests.rejects($$select public.push_public_key()$$, 'refusé', 'intrus : clé d''envoi refusée');
select tests.rejects($$select public.delete_my_account()$$, 'refusé', 'intrus : suppression de compte refusée');
select tests.rejects($$select public.restore_default_categories()$$, 'refusé', 'intrus : fonctions privilégiées refusées');
select tests.rejects($$select * from private.app_owner$$, 'permission denied', 'identité du propriétaire illisible');
select tests.rejects($$select private.set_owner_email('x@example.test')$$, 'permission denied', 'configuration du propriétaire inaccessible');
select tests.ok(public.account_balance(tests.id('bank')) is null, 'intrus : solde invisible même avec l''identifiant');

select tests.login(null);
select tests.ok(tests.affected('select 1 from public.transactions') = 0, 'jeton sans identité : rien n''est lisible');

reset role; set local role anon;
select tests.rejects(format('select 1 from public.%I', tablename), 'permission denied', 'anonyme : lecture refusée sur ' || tablename) from all_tables order by tablename;
select tests.rejects($$select public.create_loan('{}')$$, 'permission denied', 'anonyme : fonctions refusées');
reset role;
select tests.ok((select t = (select count(*) from public.transactions) and a = (select count(*) from public.accounts) from before_counts), 'les données du propriétaire sont intactes');

-- Le propriétaire ne peut pas céder une ligne à un autre identifiant
set local role authenticated;
select tests.login(tests.id('owner'));
select tests.rejects(format($$update public.accounts set user_id = %L$$, tests.id('intruder')), 'row-level security|23503', 'changer user_id est refusé');

-- Double authentification : imposée par la base
reset role;
insert into auth.mfa_factors (id, user_id, status, factor_type, created_at, updated_at) values (gen_random_uuid(), tests.id('owner'), 'verified', 'totp', now(), now());
set local role authenticated;
select tests.ok((select count(*) from public.transactions) = 0, '2FA activée : le mot de passe seul (aal1) ne lit rien');
select tests.login(tests.id('owner'), 'aal2');
select tests.ok((select count(*) from public.transactions) > 0, '2FA validée (aal2) : accès rétabli');

-- Suppression des données puis du compte
select public.delete_all_my_data();
select tests.ok((select count(*) from public.transactions) + (select count(*) from public.accounts) + (select count(*) from public.categories) = 0, 'effacement complet des données');
select public.restore_default_categories();
select tests.ok((select count(*) from public.categories) = 48, 'catégories par défaut réinstallées');
select public.restore_backup((select d from snap));
select public.delete_my_account();
reset role;
select tests.ok(not exists (select 1 from auth.users where id = tests.id('owner')) and not exists (select 1 from public.transactions) and not exists (select 1 from private.app_owner), 'suppression du compte : cascade complète, même avec crédits et transferts');
rollback;
\echo
\echo 'Tous les tests de base de données sont passés.'
