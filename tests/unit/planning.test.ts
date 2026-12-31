import { describe, expect, it } from 'vitest';
import { affordability, alternatives, baseline, dueDates, goalsProgress, healthIndicators, horizons, insights, monthEnd, occurrences, pendingUntil, project, situation, splitInstallment } from '../../src/lib/finance';
import { addDays } from '../../src/lib/dates';
import { account, category, data, goal, loan, rule, tx } from './factory';

const bank = account({ opening_balance: 1_000_000, opening_date: '2026-03-01' });
const savings = account({ type: 'savings', opening_date: '2026-03-01' });

describe('récurrence', () => {
  it('garde le jour d’origine après un mois court', () => {
    expect(dueDates(rule({ account_id: 'a' }), '2026-05-31')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });
  it('gère semaine, année, intervalle, fin et opération unique', () => {
    expect(dueDates(rule({ account_id: 'a', frequency: 'weekly', interval_count: 2, start_date: '2026-06-01', end_date: '2026-06-20' }), '2026-12-31')).toEqual(['2026-06-01', '2026-06-15']);
    expect(dueDates(rule({ account_id: 'a', frequency: 'yearly', start_date: '2024-02-29' }), '2026-12-31')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28']);
    expect(dueDates(rule({ account_id: 'a', frequency: 'once', start_date: '2026-06-20' }), '2026-12-31')).toEqual(['2026-06-20']);
  });
  it('une occurrence prévue ne change aucun solde réel', () => {
    const d = data({ accounts: [bank], rules: [rule({ account_id: bank.id, start_date: '2026-06-01' })] });
    expect(situation(d).total).toBe(1_000_000);
    expect(pendingUntil(d, '2026-07-31').map((o) => [o.date, o.status])).toEqual([['2026-06-01', 'late'], ['2026-07-01', 'planned']]);
  });
  it('respecte confirmation, annulation et report', () => {
    const r = rule({ account_id: bank.id, start_date: '2026-06-01' });
    const rec = { override_amount: null, override_date: null, transaction_id: null, loan_payment_id: null, allocation_id: null, recurring_id: r.id };
    const d = data({ accounts: [bank], rules: [r], occurrences: [
      { ...rec, id: '1', due_date: '2026-06-01', status: 'confirmed', transaction_id: 't' }, { ...rec, id: '2', due_date: '2026-07-01', status: 'skipped' },
      { ...rec, id: '3', due_date: '2026-08-01', status: 'modified', override_date: '2026-07-28', override_amount: 555 }] });
    expect(occurrences(d, '2026-06-01', '2026-07-31').map((o) => [o.date, o.status, o.amount])).toEqual([['2026-06-01', 'confirmed', 10_000], ['2026-07-01', 'skipped', 10_000], ['2026-07-28', 'planned', 555]]);
  });
  it('arrête les échéances quand le crédit est soldé et réduit la dernière', () => {
    const l = loan({ opening_principal: 250_000 });
    const d = data({ accounts: [bank], loans: [l], rules: [rule({ type: 'loan_payment', loan_id: l.id, account_id: bank.id, amount: 100_000, start_date: '2026-07-01' })] });
    expect(pendingUntil(d, '2027-12-31').map((o) => o.amount)).toEqual([100_000, 100_000, 50_000]);
    expect(project(d, '2027-06-15').at(-1)).toMatchObject({ total: 750_000, owed: 0, netWorth: 750_000 });
  });
  it('sépare intérêts et capital', () => {
    expect(splitInstallment(12_000_00, 1_000_00, 6, 'monthly', 1)).toEqual({ principal: 940_00, interest: 60_00 });
    expect(splitInstallment(500_00, 1_000_00, null, 'monthly', 1)).toEqual({ principal: 500_00, interest: 0 });
  });
});

describe('projections', () => {
  const rent = category({ nature: 'fixed' });
  const food = category();
  // 90 jours × 100 DH de courses non planifiées
  const daily = Array.from({ length: 90 }, (_, i) => tx('expense', 10_000, addDays('2026-06-15', -i), { account_id: bank.id, category_id: food.id }));
  const base = data({ accounts: [bank, savings], categories: [rent, food], transactions: daily });
  it('mesure les habitudes et exclut ce qui est déjà planifié', () => {
    expect(baseline(base)).toMatchObject({ days: 90, sufficient: true, expenses: 900_000 });
    const covered = { ...base, rules: [rule({ account_id: bank.id, category_id: food.id, start_date: '2026-07-01' })] };
    expect(baseline(covered).expenses).toBe(0);
  });
  it('refuse d’extrapoler sur un historique trop court', () => {
    const short = data({ accounts: [account({ opening_date: '2026-06-10' })], transactions: [tx('expense', 5_000, '2026-06-12', { account_id: 'x' })] });
    expect(baseline(short)).toMatchObject({ sufficient: false, expenses: 0 });
  });
  it('estime la fin de mois : solde + prévu − habitudes', () => {
    const d = { ...base, rules: [rule({ account_id: bank.id, category_id: rent.id, amount: 50_000, start_date: '2026-06-20' }), rule({ type: 'income', account_id: bank.id, amount: 200_000, start_date: '2026-06-28' })] };
    const end = monthEnd(d);
    // 100 000 au départ ; +200 000 −50 000 −15 × 10 000
    expect(end.total).toBe(1_000_000 - 900_000 + 200_000 - 50_000 - 150_000);
    // Le plus bas est cherché jusqu'à fin juillet : habitudes sur 42 jours, loyer du 20 juillet, avant le salaire du 28
    expect(end.lowest).toMatchObject({ date: '2026-07-27', available: 1_000_000 - 900_000 + 200_000 - 100_000 - 420_000 });
    expect(end.safeToSave).toBe(0);
  });
  it('un transfert planifié vers l’épargne ne change ni le total ni le patrimoine', () => {
    const d = data({ accounts: [bank, savings], rules: [rule({ type: 'transfer', account_id: bank.id, to_account_id: savings.id, start_date: '2026-06-20' })] });
    expect(horizons(d)[2]).toMatchObject({ total: 1_000_000, saved: 0, netWorth: 1_000_000 });
    expect(project(d, '2026-06-20').at(-1)!.available).toBe(990_000);
  });
  it('projette l’épargne à 3, 6 et 12 mois', () => {
    const d = data({ accounts: [bank], rules: [rule({ type: 'income', account_id: bank.id, amount: 800_000, start_date: '2026-06-25' }), rule({ account_id: bank.id, amount: 500_000, start_date: '2026-07-01' })] });
    expect(horizons(d).map((h) => h.saved)).toEqual([900_000, 1_800_000, 3_600_000]);
  });
  it('répond à « puis-je me le permettre ? »', () => {
    const d = data({ accounts: [bank, account({ type: 'savings', opening_balance: 500_000 })] });
    expect([affordability(d, 1_000_000).verdict, affordability(d, 1_500_000).verdict, affordability(d, 1_500_001).verdict]).toEqual(['yes', 'savings', 'no']);
  });
});

describe('objectifs', () => {
  const alloc = (goal_id: string, amount: number, date: string) => ({ id: date + goal_id, goal_id, amount, date, transaction_id: null, recurring_id: null, note: null });
  it('calcule restant, effort mensuel et date estimée', () => {
    const g = goal({ target_amount: 1_200_000, target_date: '2026-12-15' });
    const d = data({ accounts: [bank], goals: [g], allocations: [alloc(g.id, 300_000, '2026-04-01')], rules: [rule({ type: 'goal_contribution', goal_id: g.id, account_id: bank.id, amount: 100_000, start_date: '2026-07-01' })] });
    const p = goalsProgress(d)[0]!;
    expect(p).toMatchObject({ allocated: 300_000, remaining: 900_000, pct: 25, monthsLeft: 6, required: 150_000, pace: 100_000, estimatedDate: '2027-03-15', health: 'at-risk' });
    expect(alternatives(p)).toEqual({ monthly: 150_000, date: '2027-03-15', amount: 900_000 });
  });
  it('arrondit l’effort au centime supérieur pour ne pas finir court', () => {
    const p = goalsProgress(data({ goals: [goal({ target_amount: 100, target_date: '2026-09-15' })] }))[0]!;
    expect(p.required).toBe(34);
  });
  it('sert les objectifs par priorité dans la limite de la capacité d’épargne', () => {
    const acc = account({ opening_date: '2026-05-01' });
    const a = goal({ name: 'A', priority: 2, target_amount: 600_000, target_date: '2026-12-15' });
    const b = goal({ name: 'B', priority: 1, target_amount: 480_000, target_date: '2026-12-15' });
    const d = data({ accounts: [acc], goals: [a, b], transactions: [tx('income', 150_000, '2026-05-10', { account_id: acc.id }), tx('expense', 30_000, '2026-05-11', { account_id: acc.id })] });
    expect(goalsProgress(d).map((p) => [p.goal.name, p.recommended])).toEqual([['B', 80_000], ['A', 40_000]]);
  });
  it('distingue atteint, dépassé et sans date', () => {
    const done = goal({ target_amount: 100, priority: 1 }), late = goal({ target_date: '2026-06-01', priority: 2 }), open = goal({ priority: 3 });
    expect(goalsProgress(data({ goals: [done, late, open], allocations: [alloc(done.id, 100, '2026-06-01')] })).map((p) => p.health)).toEqual(['reached', 'overdue', 'open']);
  });
});

describe('santé et constats', () => {
  it('n’invente rien sans donnée', () => {
    expect(healthIndicators(data()).every((h) => h.status === 'unknown' && h.value === null)).toBe(true);
    expect(insights(data())).toEqual([]);
  });
  it('calcule les indicateurs sur les mois complets', () => {
    const acc = account({ opening_date: '2026-03-01', opening_balance: 0 });
    const reserve = account({ type: 'reserve', opening_date: '2026-03-01', opening_balance: 900_000 });
    const fixed = category({ nature: 'fixed' });
    const transactions = ['03', '04', '05'].flatMap((m) => [tx('income', 1_000_000, `2026-${m}-02`, { account_id: acc.id }), tx('expense', 400_000, `2026-${m}-03`, { account_id: acc.id, category_id: fixed.id }), tx('expense', 200_000, `2026-${m}-04`, { account_id: acc.id })]);
    const h = Object.fromEntries(healthIndicators(data({ accounts: [acc, reserve], categories: [fixed], transactions })).map((i) => [i.key, [i.value, i.status]]));
    expect(h).toMatchObject({ savings: [40, 'good'], fixed: [40, 'good'], debt: [0, 'good'], emergency: [1.5, 'watch'], budget: [null, 'unknown'] });
  });
  it('signale un découvert à venir causé par un remboursement', () => {
    const l = loan();
    const d = data({ accounts: [account({ opening_balance: 50_000 })], loans: [l] });
    d.rules = [rule({ name: 'Mensualité', type: 'loan_payment', loan_id: l.id, account_id: d.accounts[0]!.id, amount: 80_000, start_date: '2026-06-20' })];
    expect(insights(d)[0]).toMatchObject({ level: 'critical', id: 'cash' });
    expect(insights(d)[0]!.text).toContain('Mensualité');
  });
});
