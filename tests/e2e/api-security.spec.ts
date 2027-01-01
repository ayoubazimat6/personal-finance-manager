import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { OWNER, sql } from './local';

/** Attaques directes sur l'API, sans passer par l'interface. */
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const client = () => createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
const TABLES = ['profiles', 'app_settings', 'accounts', 'categories', 'income_sources', 'transactions', 'budgets', 'savings_goals', 'goal_allocations', 'loans', 'loan_payments', 'recurring_transactions', 'recurring_occurrences', 'darets', 'push_subscriptions'];

test('la clé publique seule et un compte étranger n’accèdent à rien', async () => {
  sql("delete from auth.users; delete from private.owner_config; select private.set_owner_email('owner@example.test')");
  const owner = client();
  expect((await owner.auth.signUp(OWNER)).error).toBeNull();
  // Compte étranger créé en désactivant volontairement le verrou, pour éprouver la RLS seule.
  sql('alter table auth.users disable trigger pfm_guard_signup; alter table auth.users disable trigger pfm_provision_owner');
  const intruder = client();
  expect((await intruder.auth.signUp({ email: 'intrus@example.test', password: OWNER.password })).error).toBeNull();
  sql('alter table auth.users enable trigger pfm_guard_signup; alter table auth.users enable trigger pfm_provision_owner; update auth.users set email_confirmed_at = now()');
  expect((await owner.auth.signInWithPassword(OWNER)).error).toBeNull();
  expect((await intruder.auth.signInWithPassword({ email: 'intrus@example.test', password: OWNER.password })).error).toBeNull();

  const { data: account } = await owner.from('accounts').insert({ name: 'Secret', type: 'checking', opening_balance: '5000', opening_date: '2026-01-01' }).select().single();
  expect(account).not.toBeNull();
  const ownerId = (await owner.auth.getUser()).data.user!.id;

  for (const table of TABLES) {
    const anonymous = await client().from(table).select('*');
    expect(anonymous.error?.code, `anonyme sur ${table}`).toBe('42501');
    const foreign = await intruder.from(table).select('*');
    expect(foreign.data, `intrus sur ${table}`).toEqual([]);
  }
  expect((await intruder.from('accounts').update({ name: 'Piraté' }).eq('id', account.id).select()).data).toEqual([]);
  expect((await intruder.from('accounts').delete().eq('id', account.id).select()).data).toEqual([]);
  expect((await intruder.from('accounts').insert({ user_id: ownerId, name: 'Faux', type: 'cash', opening_date: '2026-01-01' })).error?.code).toBe('42501');
  expect((await intruder.rpc('account_balance', { p_account_id: account.id })).data).toBeNull();
  for (const f of ['push_public_key', 'send_test_notification']) {
    expect((await intruder.rpc(f)).error?.code, `intrus : ${f}`).toBe('42501');
    expect((await client().rpc(f)).error?.code, `anonyme : ${f}`).toBe('42501');
  }
  expect((await intruder.rpc('delete_my_account')).error?.code).toBe('42501');
  await intruder.rpc('delete_all_my_data');
  expect((await client().rpc('delete_all_my_data')).error?.code).toBe('42501');
  // Le schéma privé n'est pas exposé
  expect((await owner.schema('private' as never).from('app_owner').select('*')).error).not.toBeNull();
  expect(sql("select name || opening_balance from accounts")).toBe('Secret5000.00');
  // Jeton falsifié
  const forged = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: ownerId, role: 'authenticated', aal: 'aal2' })).toString('base64url')}.`;
  const response = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/accounts?select=*`, { headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY!, Authorization: `Bearer ${forged}` } });
  expect(response.status).toBe(401);
  sql('delete from auth.users');
});
