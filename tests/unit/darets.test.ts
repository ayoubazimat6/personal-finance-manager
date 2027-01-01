import { describe, expect, it } from 'vitest';
import { daretView, flows, horizons, insights, project, situation } from '../../src/lib/finance';
import type { Daret, FinanceData } from '../../src/types/domain';
import { account, daret, data, rule, tx } from './factory';

const bank = account({ opening_balance: 2_000_000, opening_date: '2026-04-01' });
/** Dix personnes, 1 000 DH par mois, je reçois au tour 3 (le 5 juin). Aujourd'hui : 15 juin. */
function scenario(d: Daret, paid: number, received: boolean): FinanceData {
  const first = `2026-${String(4 + d.opening_rounds).padStart(2, '0')}-05`;
  const pay = rule({ type: 'daret_payment', daret_id: d.id, account_id: bank.id, amount: d.contribution, start_date: first, end_date: '2027-01-05' });
  const pot = rule({ type: 'daret_payout', daret_id: d.id, account_id: bank.id, amount: 1_000_000, frequency: 'once', start_date: '2026-06-05' });
  const base = data({ accounts: [bank], darets: [d], rules: d.opening_received ? [pay] : [pay, pot] });
  const record = { override_amount: null, override_date: null, loan_payment_id: null, allocation_id: null, status: 'confirmed' as const };
  for (let i = 0; i < paid; i++) {
    const date = `2026-0${4 + d.opening_rounds + i}-05`;
    const t = tx('daret_out', d.contribution, date, { account_id: bank.id, daret_id: d.id, recurring_id: pay.id });
    base.transactions.push(t);
    base.occurrences.push({ ...record, id: t.id, recurring_id: pay.id, due_date: date, transaction_id: t.id });
  }
  if (received) {
    const t = tx('daret_in', 1_000_000, '2026-06-05', { account_id: bank.id, daret_id: d.id, recurring_id: pot.id });
    base.transactions.push(t);
    base.occurrences.push({ ...record, id: t.id, recurring_id: pot.id, due_date: '2026-06-05', transaction_id: t.id });
  }
  return base;
}

describe('daret', () => {
  it('avant mon tour, le groupe me doit ce que j’ai versé', () => {
    const d = scenario(daret({ my_turn: 9 }), 2, false);
    expect(situation(d)).toMatchObject({ total: 1_800_000, receivable: 200_000, daretsReceivable: 200_000, owed: 0, netWorth: 2_000_000 });
  });
  it('après la cagnotte, je dois les tours restants : ni revenu, ni dépense, patrimoine inchangé', () => {
    const d = scenario(daret(), 3, true);
    expect(situation(d)).toMatchObject({ total: 2_700_000, owed: 700_000, daretsOwed: 700_000, receivable: 0, netWorth: 2_000_000 });
    expect(flows(d, { from: '2026-04-01', to: '2026-06-30' })).toMatchObject({ income: 0, expenses: 0, saved: 0, cashIn: 1_000_000, cashOut: 300_000 });
    const v = daretView(d, d.darets[0]!);
    expect(v).toMatchObject({ pot: 1_000_000, paidRounds: 3, paid: 300_000, received: 1_000_000, position: -700_000, remainingToPay: 700_000, done: false });
    expect(v.next).toMatchObject({ number: 4, date: '2026-07-05', state: 'planned' });
    expect(v.rounds.filter((r) => r.mine).map((r) => r.number)).toEqual([3]);
    expect(insights(d).find((i) => i.id.startsWith('daret'))!.text).toContain('7\u00a0000\u00a0DH');
  });
  it('les prévisions paient jusqu’à la fin, puis la dette est nulle', () => {
    const d = scenario(daret(), 3, true);
    expect(project(d, '2026-07-05').at(-1)).toMatchObject({ total: 2_600_000, owed: 600_000, netWorth: 2_000_000, saved: 0 });
    expect(horizons(d)[2]).toMatchObject({ total: 2_000_000, owed: 0, netWorth: 2_000_000 });
  });
  it('cagnotte attendue : elle entre dans les prévisions et crée la dette', () => {
    const d = scenario(daret(), 2, false); // tour 3 en retard : cotisation et cagnotte supposées réglées aujourd'hui
    expect(daretView(d, d.darets[0]!).next).toMatchObject({ number: 3, state: 'late', mine: true });
    expect(project(d, d.today).at(-1)).toMatchObject({ total: 2_700_000, owed: 700_000, netWorth: 2_000_000 });
  });
  it('reprend une daret déjà commencée, sans mouvement de compte', () => {
    const d = scenario(daret({ my_turn: 1, opening_rounds: 2, opening_received: true }), 1, false);
    expect(situation(d)).toMatchObject({ total: 1_900_000, owed: 700_000, netWorth: 1_200_000 });
    const v = daretView(d, d.darets[0]!);
    expect(v).toMatchObject({ paidRounds: 3, paid: 300_000, received: 1_000_000, remainingToPay: 700_000 });
    expect(v.rounds[0]).toMatchObject({ state: 'paid', date: '2026-04-05', occurrence: null });
    expect(v.payout).toMatchObject({ received: true, occurrence: null });
  });
  it('plusieurs darets restent séparées', () => {
    const a = scenario(daret(), 3, true), b = scenario(daret({ name: 'B', my_turn: 9 }), 1, false);
    const both = { ...a, darets: [...a.darets, ...b.darets], rules: [...a.rules, ...b.rules], transactions: [...a.transactions, ...b.transactions], occurrences: [...a.occurrences, ...b.occurrences] };
    expect(situation(both)).toMatchObject({ daretsOwed: 700_000, daretsReceivable: 100_000, netWorth: 2_000_000 });
    expect(daretView(both, both.darets[1]!).paidRounds).toBe(1);
  });
});
