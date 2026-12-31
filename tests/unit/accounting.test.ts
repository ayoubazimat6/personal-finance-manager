import { describe, expect, it } from 'vitest';
import { accountBalances, byCategory, completeMonths, flows, history, loanRemaining, monthBudget, monthlyFlows, situation } from '../../src/lib/finance';
import { addDays, monthPeriod } from '../../src/lib/dates';
import { account, category, data, goal, loan, payment, tx } from './factory';

const june = monthPeriod('2026-06-15');

describe('soldes et transferts', () => {
  const bank = account({ opening_balance: 1_000_000 });
  const savings = account({ type: 'savings', opening_balance: 200_000 });
  const d = data({ accounts: [bank, savings], transactions: [
    tx('income', 800_000, '2026-06-01', { account_id: bank.id }),
    tx('expense', 10, '2026-06-02', { account_id: bank.id }),
    tx('expense', 20, '2026-06-02', { account_id: bank.id }),
    tx('transfer', 300_000, '2026-06-03', { account_id: bank.id, to_account_id: savings.id }),
  ] });
  it('un transfert ne change ni le total, ni les revenus, ni les dépenses', () => {
    const b = accountBalances(d);
    expect(b.get(bank.id)).toBe(1_499_970);
    expect(b.get(savings.id)).toBe(500_000);
    expect(situation(d).total).toBe(1_999_970);
    expect(flows(d, june)).toMatchObject({ income: 800_000, expenses: 30, saved: 799_970, cashIn: 800_000, cashOut: 30 });
  });
  it('calcule un solde à une date passée', () => {
    expect(accountBalances(d, '2026-06-02').get(bank.id)).toBe(1_799_970);
    expect(accountBalances(d, '2025-12-31').get(bank.id)).toBe(0);
  });
  it('taux d’épargne : null sans revenu, négatif si on dépense plus', () => {
    expect(flows(data(), june).savingsRate).toBeNull();
    const over = data({ transactions: [tx('income', 100, '2026-06-01', { account_id: 'a' }), tx('expense', 150, '2026-06-01', { account_id: 'a' })] });
    expect(flows(over, june).savingsRate).toBe(-50);
  });
});

describe('dettes et argent prêté', () => {
  const bank = account({ opening_balance: 1_000_000 });
  it('emprunter puis rembourser : seuls intérêts et frais touchent le patrimoine', () => {
    const l = loan({ opening_principal: 500_000, origin: 'cash', start_date: '2026-06-01' });
    const base = data({ accounts: [bank] });
    const borrowed = data({ accounts: [bank], loans: [l], transactions: [tx('debt_in', 500_000, '2026-06-01', { account_id: bank.id, loan_id: l.id })] });
    expect(situation(borrowed)).toMatchObject({ total: 1_500_000, owed: 500_000, netWorth: situation(base).netWorth });
    expect(flows(borrowed, june)).toMatchObject({ income: 0, expenses: 0, cashIn: 500_000 });
    const paid = { ...borrowed, loanPayments: [payment(l.id, 90_000, '2026-06-10', { interest: 8_000, fees: 2_000 })], transactions: [...borrowed.transactions,
      tx('debt_out', 90_000, '2026-06-10', { account_id: bank.id, loan_id: l.id }),
      tx('expense', 8_000, '2026-06-10', { account_id: bank.id, loan_id: l.id }), tx('expense', 2_000, '2026-06-10', { account_id: bank.id, loan_id: l.id })] };
    expect(situation(paid)).toMatchObject({ total: 1_400_000, owed: 410_000, netWorth: 990_000 });
    expect(flows(paid, june)).toMatchObject({ income: 0, expenses: 10_000, cashOut: 100_000 });
  });
  it('prêter de l’argent n’est pas une dépense et ne réduit pas le patrimoine', () => {
    const l = loan({ direction: 'receivable', opening_principal: 100_000 });
    const d = data({ accounts: [bank], loans: [l], transactions: [tx('lend_out', 100_000, '2026-06-02', { account_id: bank.id, loan_id: l.id }), tx('lend_in', 40_000, '2026-06-09', { account_id: bank.id, loan_id: l.id })], loanPayments: [payment(l.id, 40_000, '2026-06-09')] });
    expect(situation(d)).toMatchObject({ total: 940_000, receivable: 60_000, netWorth: 1_000_000 });
    expect(flows(d, june)).toMatchObject({ income: 0, expenses: 0, saved: 0 });
  });
  it('achat financé : une dépense et une dette, aucun mouvement de compte', () => {
    const l = loan({ opening_principal: 200_000, origin: 'purchase' });
    const d = data({ accounts: [bank], loans: [l], transactions: [tx('expense', 200_000, '2026-06-02', { loan_id: l.id })] });
    expect(situation(d)).toMatchObject({ total: 1_000_000, owed: 200_000, netWorth: 800_000 });
    expect(flows(d, june)).toMatchObject({ expenses: 200_000, cashOut: 0 });
  });
  it('un ajustement négatif augmente le capital restant', () => {
    const l = loan({ opening_principal: 100 });
    expect(loanRemaining(l, [payment(l.id, -20, '2026-06-01', { kind: 'adjustment' })])).toBe(120);
  });
});

describe('argent réservé', () => {
  const bank = account({ opening_balance: 500_000 });
  const savings = account({ type: 'savings', opening_balance: 300_000 });
  const g = goal();
  const allocate = (amount: number) => [{ id: 'a', goal_id: g.id, amount, date: '2026-06-01', transaction_id: null, recurring_id: null, note: null }];
  it('est couvert d’abord par l’épargne, sans double déduction', () => {
    const s = situation(data({ accounts: [bank, savings], goals: [g], allocations: allocate(200_000) }));
    expect(s).toMatchObject({ total: 800_000, reserved: 200_000, freeSavings: 100_000, available: 500_000, netWorth: 800_000 });
  });
  it('bloque l’argent courant seulement pour la part non couverte', () => {
    const s = situation(data({ accounts: [bank, savings], goals: [g], allocations: allocate(350_000) }));
    expect(s).toMatchObject({ freeSavings: 0, reservedOnCurrent: 50_000, available: 450_000 });
  });
  it('un objectif annulé libère son argent', () => {
    const s = situation(data({ accounts: [bank, savings], goals: [{ ...g, status: 'cancelled' }], allocations: allocate(350_000) }));
    expect(s).toMatchObject({ reserved: 0, available: 500_000 });
  });
  it('disponible + épargne libre + réservé = total', () => {
    for (const amount of [0, 1, 299_999, 300_000, 300_001, 800_000]) {
      const s = situation(data({ accounts: [bank, savings], goals: [g], allocations: allocate(amount) }));
      expect(s.available + s.freeSavings + s.reserved).toBe(s.total);
    }
  });
});

describe('invariant : Δ patrimoine = revenus − dépenses', () => {
  it('tient sur 200 scénarios aléatoires', () => {
    let seed = 42;
    const rnd = (n: number) => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor((seed / 2_147_483_648) * n); };
    for (let run = 0; run < 200; run++) {
      const accounts = [account({ opening_balance: rnd(1e6) }), account({ type: 'savings', opening_balance: rnd(1e6) }), account({ type: 'cash', opening_balance: -rnd(1e4) })];
      const d = data({ accounts });
      const opening = situation(d).netWorth;
      for (let i = 0; i < 40; i++) {
        const a = accounts[rnd(3)]!, b = accounts[rnd(3)]!, amount = rnd(1e5) + 1, date = addDays('2026-01-01', rnd(160));
        switch (rnd(6)) {
          case 0: d.transactions.push(tx('income', amount, date, { account_id: a.id })); break;
          case 1: d.transactions.push(tx('expense', amount, date, { account_id: a.id })); break;
          case 2: if (a !== b) d.transactions.push(tx('transfer', amount, date, { account_id: a.id, to_account_id: b.id })); break;
          case 3: case 4: {
            const direction = rnd(2) ? 'owed' as const : 'receivable' as const;
            const l = loan({ direction, opening_principal: amount, start_date: date });
            d.loans.push(l);
            d.transactions.push(tx(direction === 'owed' ? 'debt_in' : 'lend_out', amount, date, { account_id: a.id, loan_id: l.id }));
            const part = rnd(amount) + 1;
            d.loanPayments.push(payment(l.id, part, '2026-06-14', { interest: 7 }));
            d.transactions.push(tx(direction === 'owed' ? 'debt_out' : 'lend_in', part, '2026-06-14', { account_id: b.id, loan_id: l.id }), tx(direction === 'owed' ? 'expense' : 'income', 7, '2026-06-14', { account_id: b.id, loan_id: l.id }));
            break;
          }
          default: { const l = loan({ opening_principal: amount, start_date: date, origin: 'purchase' }); d.loans.push(l); d.transactions.push(tx('expense', amount, date, { loan_id: l.id })); }
        }
      }
      const f = flows(d, { from: '2026-01-01', to: d.today });
      expect(situation(d).netWorth - opening).toBe(f.saved);
      const cash = situation(d).total - accounts.reduce((s, a) => s + a.opening_balance, 0);
      expect(cash).toBe(f.cashIn - f.cashOut);
      const months = monthlyFlows(d, { from: '2026-01-01', to: '2026-12-31' });
      expect(months.reduce((s, m) => s + m.saved, 0)).toBe(f.saved);
      expect(history(d, '2026-01-01', d.today).at(-1)!.netWorth).toBe(situation(d).netWorth);
    }
  });
});

describe('catégories et budgets', () => {
  const food = category({ name: 'Alimentation' });
  const cafe = category({ name: 'Café', parent_id: food.id });
  const rent = category({ name: 'Loyer', nature: 'fixed', sort_order: 1 });
  const spend = (amount: number, category_id: string | null, date = '2026-06-05', o = {}) => tx('expense', amount, date, { account_id: 'a', category_id, ...o });
  const d = data({ accounts: [account()], categories: [food, cafe, rent], transactions: [spend(3_000, food.id), spend(1_000, cafe.id, '2026-06-06', { is_unexpected: true }), spend(6_000, rent.id), spend(500, null), spend(2_000, cafe.id, '2026-05-06')] });
  it('regroupe les sous-catégories sans perdre de centime', () => {
    const list = byCategory(d, june);
    expect(list.map((c) => [c.name, c.amount])).toEqual([['Loyer', 6_000], ['Alimentation', 4_000], ['Sans catégorie', 500]]);
    expect(list[1]!.children.map((c) => [c.name, c.amount])).toEqual([['Sans sous-catégorie', 3_000], ['Café', 1_000]]);
    expect(flows(d, june)).toMatchObject({ fixed: 6_000, variable: 4_500, unexpected: 1_000, expenses: 10_500 });
  });
  it('reporte un budget jusqu’à sa prochaine modification', () => {
    const budgets = [{ id: '1', category_id: food.id, month: '2026-04-01', amount: 5_000 }, { id: '2', category_id: food.id, month: '2026-07-01', amount: null }];
    expect(monthBudget({ ...d, budgets }, '2026-06-15').lines[0]).toMatchObject({ planned: 5_000, actual: 4_000, remaining: 1_000, pct: 80, status: 'info', previous: 2_000 });
    expect(monthBudget({ ...d, budgets }, '2026-03-15').lines).toHaveLength(0);
    expect(monthBudget({ ...d, budgets }, '2026-08-15').lines).toHaveLength(0);
  });
  it('n’additionne pas une sous-catégorie déjà couverte par sa catégorie', () => {
    const budgets = [{ id: '1', category_id: food.id, month: '2026-06-01', amount: 5_000 }, { id: '2', category_id: cafe.id, month: '2026-06-01', amount: 1_500 }, { id: '3', category_id: rent.id, month: '2026-06-01', amount: 6_000 }];
    expect(monthBudget({ ...d, budgets }, '2026-06-15')).toMatchObject({ planned: 11_000, spent: 10_000, remaining: 1_000 });
  });
  it('applique les seuils exactement', () => {
    const at = (amount: number) => monthBudget({ ...d, budgets: [{ id: '1', category_id: rent.id, month: '2026-06-01', amount }] }, '2026-06-15').lines[0]!.status;
    expect([at(6_000), at(5_999), at(7_058), at(7_059), at(8_571), at(8_572), at(0)]).toEqual(['reached', 'over', 'warning', 'info', 'info', 'ok', 'over']);
  });
});

describe('mois complets', () => {
  it('ignore un premier mois commencé en cours de route', () => {
    expect(completeMonths(data({ accounts: [account({ opening_date: '2026-03-20' })] }), 6)).toEqual(['2026-04-01', '2026-05-01']);
    expect(completeMonths(data({ accounts: [account({ opening_date: '2026-06-10' })] }), 6)).toEqual([]);
  });
});
