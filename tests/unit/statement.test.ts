import { describe, expect, it } from 'vitest';
import { addMonths, endOfMonth, monthPeriod } from '../../src/lib/dates';
import { flows, situation, statement } from '../../src/lib/finance';
import { sum } from '../../src/lib/money';
import type { FinanceData, Period, TransactionType } from '../../src/types/domain';
import { account, category, daret, data, loan, payment, tx } from './factory';

const food = category({ name: 'Alimentation' });
const rent = category({ name: 'Loyer', nature: 'fixed' });
const pay = category({ name: 'Salaire', kind: 'income', nature: null });
const bank = account({ opening_balance: 1_000_000, opening_date: '2026-03-10' });
const cash = account({ name: 'Espèces', type: 'cash', opening_balance: 50_000, opening_date: '2026-05-04' });
const friend = loan({ direction: 'receivable', name: 'Prêt à un ami', counterparty: 'Ami', opening_principal: 200_000, origin: 'cash', start_date: '2026-05-08' });
const group = daret({ start_date: '2026-05-05', my_turn: 9 });

const scenario = (): FinanceData => data({
  today: '2026-06-15', accounts: [bank, cash], categories: [food, rent, pay], loans: [friend], darets: [group],
  loanPayments: [payment(friend.id, 50_000, '2026-06-02')],
  transactions: [
    tx('income', 900_000, '2026-04-28', { account_id: bank.id, category_id: pay.id }),
    tx('expense', 100_000, '2026-04-29', { account_id: bank.id, category_id: food.id }),
    tx('income', 900_000, '2026-05-28', { account_id: bank.id, category_id: pay.id }),
    tx('expense', 380_000, '2026-05-02', { account_id: bank.id, category_id: rent.id }),
    tx('expense', 150_000, '2026-05-03', { account_id: bank.id, category_id: food.id }),
    tx('expense', 70_000, '2026-05-31', { account_id: cash.id, category_id: food.id }),
    tx('expense', 40_000, '2026-05-20', { account_id: bank.id, category_id: food.id, is_unexpected: true }),
    tx('expense', 300_000, '2026-05-21', { category_id: food.id, is_unexpected: true, loan_id: 'credit' }),
    tx('transfer', 100_000, '2026-05-06', { account_id: bank.id, to_account_id: cash.id }),
    tx('lend_out', 200_000, '2026-05-08', { account_id: bank.id, loan_id: friend.id }),
    tx('daret_out', 100_000, '2026-05-05', { account_id: bank.id, daret_id: group.id }),
    tx('lend_in', 50_000, '2026-06-02', { account_id: bank.id, loan_id: friend.id }),
    tx('daret_out', 100_000, '2026-06-05', { account_id: bank.id, daret_id: group.id }),
    tx('expense', 120_000, '2026-06-10', { account_id: bank.id, category_id: food.id }),
  ],
});
const range = (d: FinanceData, min: number, max: number): FinanceData => ({ ...d, settings: { ...d.settings, daily_min: min, daily_max: max } });

describe('relevé', () => {
  it('un mois complet : soldes, mouvements, prêts et darets', () => {
    const s = statement(range(scenario(), 200_000, 250_000), monthPeriod('2026-05-15'))!;
    expect(s).toMatchObject({ until: '2026-05-31', partial: false, days: 31, start: 1_800_000, onCredit: 300_000, grain: 'day' });
    expect(s.bridge.map((b) => [b.key, b.amount])).toEqual([['opened', 50_000], ['income', 900_000], ['expense', -640_000], ['lend_out', -200_000], ['daret_out', -100_000]]);
    expect(s.end).toBe(1_810_000);
    expect(s.parts).toEqual({ fixed: 380_000, daily: 220_000, unexpected: 340_000 });
    expect(s.daily).toMatchObject({ total: 220_000, perMonth: 220_000, status: 'within', left: null });
    expect(s.accounts.map((a) => [a.start, a.in, a.out, a.end])).toEqual([[1_800_000, 900_000, 970_000, 1_730_000], [50_000, 100_000, 70_000, 80_000]]);
    expect(s.lent[0]).toMatchObject({ start: 0, added: 200_000, repaid: 0, end: 200_000 });
    expect(s.darets[0]).toMatchObject({ paid: 100_000, received: 0, position: 100_000, paidRounds: 1 });
    expect(s.situation.receivable).toBe(300_000);
    expect(s.trend).toHaveLength(31);
    expect(s.trend.at(-1)).toMatchObject({ daily: 70_000, balance: 1_810_000 });
  });
  it('mois en cours : arrêté à aujourd’hui, reste avant le haut de la fourchette', () => {
    const s = statement(range(scenario(), 200_000, 250_000), monthPeriod('2026-06-15'))!;
    expect(s).toMatchObject({ until: '2026-06-15', partial: true, days: 15, start: 1_810_000, end: 1_640_000 });
    expect(s.daily).toMatchObject({ total: 120_000, left: 130_000, status: null });
    expect(s.lent[0]).toMatchObject({ start: 200_000, added: 0, repaid: 50_000, end: 150_000 });
    expect(s.before).toMatchObject({ income: 0, expenses: 530_000 }); // du 1er au 15 mai
    expect(statement(range(scenario(), 50_000, 100_000), monthPeriod('2026-06-15'))!.daily.status).toBe('above');
  });
  it('premier mois : le solde de départ des comptes ouvre le relevé', () => {
    const s = statement(scenario(), monthPeriod('2026-03-01'))!;
    expect(s).toMatchObject({ start: 1_000_000, bridge: [], end: 1_000_000, days: 22, before: null, netWorthBefore: null });
  });
  it('année : mois par mois, moyenne au prorata des jours suivis', () => {
    const s = statement(range(scenario(), 200_000, 250_000), { from: '2026-01-01', to: '2026-12-31' })!;
    expect(s).toMatchObject({ grain: 'month', until: '2026-06-15', partial: true, start: 1_050_000, end: 1_640_000 });
    expect(s.trend.map((t) => t.daily)).toEqual([0, 100_000, 220_000, 120_000]);
    expect(s.daily).toMatchObject({ total: 440_000, perMonth: Math.round(440_000 / (22 / 31 + 1 + 1 + 0.5)), status: 'below', left: null });
  });
  it('période courte : pas de comparaison mensuelle ; hors suivi : pas de relevé', () => {
    expect(statement(range(scenario(), 1, 2), { from: '2026-05-01', to: '2026-05-07' })!.daily).toMatchObject({ total: 150_000, perMonth: null, status: null });
    expect(statement(scenario(), monthPeriod('2026-02-01'))).toBeNull();
    expect(statement(scenario(), monthPeriod('2026-07-01'))).toBeNull();
    expect(statement(data(), monthPeriod('2026-06-01'))).toBeNull();
  });

  it('200 scénarios aléatoires : départ + mouvements = arrivée, et chaque relevé s’enchaîne avec le suivant', () => {
    let seed = 7;
    const random = (n: number) => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed % n; };
    const date = () => `2026-0${1 + random(6)}-${String(1 + random(15)).padStart(2, '0')}`;
    const types: TransactionType[] = ['income', 'expense', 'transfer', 'debt_in', 'debt_out', 'lend_out', 'lend_in', 'daret_out', 'daret_in'];
    for (let i = 0; i < 200; i++) {
      const a = account({ opening_balance: random(1_000_000) - 200_000, opening_date: date() }), b = account({ type: 'savings', opening_balance: random(500_000), opening_date: date() });
      const since = a.opening_date > b.opening_date ? a.opening_date : b.opening_date;
      const g = daret();
      const d = data({ accounts: [a, b], categories: [food, rent], darets: [g], transactions: Array.from({ length: 40 }, () => {
        const type = types[random(types.length)]!;
        return tx(type, 1 + random(90_000), date(), { account_id: type === 'expense' && random(5) === 0 ? null : random(2) ? a.id : b.id, category_id: type === 'expense' ? [food.id, rent.id, null][random(3)]! : null, is_unexpected: type === 'expense' && random(4) === 0, daret_id: type.startsWith('daret') ? g.id : null });
      }).filter((t) => t.date >= since && t.date <= '2026-06-15').map((t) => (t.type === 'transfer' ? { ...t, account_id: a.id, to_account_id: b.id } : t)) });
      const check = (p: Period) => {
        const s = statement(d, p);
        if (!s) return null;
        expect(s.start + sum(s.bridge.map((x) => x.amount))).toBe(s.end);
        expect(sum(s.accounts.map((x) => x.end))).toBe(s.end);
        for (const x of s.accounts) expect(x.start + x.in - x.out).toBe(x.end);
        expect(s.parts.fixed + s.parts.daily + s.parts.unexpected).toBe(s.flows.expenses);
        expect(sum(s.expenses.map((x) => x.amount))).toBe(s.flows.expenses);
        expect(sum(s.trend.map((x) => x.daily))).toBe(s.parts.daily);
        expect(s.trend.at(-1)!.balance).toBe(s.end);
        return s;
      };
      const months = [1, 2, 3, 4, 5, 6].map((m) => check(monthPeriod(`2026-0${m}-01`)));
      for (let m = 1; m < 6; m++) if (months[m - 1] && months[m]) expect(months[m]!.start).toBe(months[m - 1]!.end);
      const year = check({ from: '2026-01-01', to: '2026-12-31' })!;
      expect(year.end).toBe(situation(d).total);
      expect(year.flows.expenses).toBe(sum(months.map((s) => s?.flows.expenses ?? 0)));
      expect(year.flows.income).toBe(flows(d, { from: '2026-01-01', to: '2026-06-15' }).income);
      const from = date();
      check({ from, to: endOfMonth(addMonths(from, random(3))) });
    }
  });
});
