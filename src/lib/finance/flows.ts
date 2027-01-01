import type { Category, Cents, FinanceData, IsoDate, Nature, Period, Transaction } from '../../types/domain';
import { addDays, addMonths, endOfMonth, inPeriod, monthOf, monthPeriod, monthsIn, previousPeriod } from '../dates';
import { percent, sum } from '../money';
import { firstDate } from './balances';

/*
 * Revenus et dépenses au sens strict : seuls les types « income » et « expense » comptent.
 * Transferts, capital emprunté, remboursé, prêté ou récupéré n'y entrent jamais.
 */
export interface Flows {
  income: Cents;
  expenses: Cents;
  /** Épargne = revenus − dépenses. */
  saved: Cents;
  /** Épargne ÷ revenus, en %. null sans revenu. */
  savingsRate: number | null;
  fixed: Cents;
  variable: Cents;
  unexpected: Cents;
  /** Mouvements d'argent réels sur l'ensemble des comptes (hors transferts internes). */
  cashIn: Cents;
  cashOut: Cents;
}

export const natureOf = (categories: Map<string, Category>, t: Pick<Transaction, 'category_id'>): Nature =>
  (t.category_id && categories.get(t.category_id)?.nature) || 'variable';

export const categoryMap = (data: Pick<FinanceData, 'categories'>): Map<string, Category> => new Map(data.categories.map((c) => [c.id, c]));

export function flows(data: Pick<FinanceData, 'transactions' | 'categories'>, period: Period): Flows {
  const categories = categoryMap(data);
  const f = { income: 0, expenses: 0, fixed: 0, variable: 0, unexpected: 0, cashIn: 0, cashOut: 0 };
  for (const t of data.transactions) {
    if (!inPeriod(t.date, period)) continue;
    if (t.type === 'income') f.income += t.amount;
    if (t.type === 'expense') {
      f.expenses += t.amount;
      f[natureOf(categories, t)] += t.amount;
      if (t.is_unexpected) f.unexpected += t.amount;
    }
    if (t.account_id && (t.type === 'income' || t.type === 'debt_in' || t.type === 'lend_in' || t.type === 'daret_in')) f.cashIn += t.amount;
    if (t.account_id && (t.type === 'expense' || t.type === 'debt_out' || t.type === 'lend_out' || t.type === 'daret_out')) f.cashOut += t.amount;
  }
  const saved = f.income - f.expenses;
  return { ...f, saved, savingsRate: percent(saved, f.income) };
}

export interface MonthFlows extends Flows { month: IsoDate }

export function monthlyFlows(data: FinanceData, period: Period): MonthFlows[] {
  const start = monthOf(firstDate(data));
  return monthsIn(period)
    .filter((m) => m >= start && m <= data.today)
    .map((month) => {
      const whole = monthPeriod(month);
      // Une période personnalisée peut couper un mois : on ne compte que les jours demandés.
      return { month, ...flows(data, { from: whole.from > period.from ? whole.from : period.from, to: whole.to < period.to ? whole.to : period.to }) };
    });
}

/** Jusqu'à n derniers mois complets où des données existent, du plus ancien au plus récent. */
export function completeMonths(data: FinanceData, n: number): IsoDate[] {
  const first = firstDate(data);
  // Le premier mois n'est complet que si le suivi a commencé dans ses premiers jours.
  const start = first <= addDays(monthOf(first), 4) ? monthOf(first) : addMonths(monthOf(first), 1);
  const months: IsoDate[] = [];
  for (let m = addMonths(monthOf(data.today), -1); m >= start && months.length < n; m = addMonths(m, -1)) months.unshift(m);
  return months;
}

/** Moyennes mensuelles sur les derniers mois complets ; null tant qu'aucun mois complet n'existe. */
export function monthlyAverage(data: FinanceData, n = 3): (Flows & { months: number }) | null {
  const months = completeMonths(data, n);
  if (months.length === 0) return null;
  const f = flows(data, { from: months[0]!, to: endOfMonth(months.at(-1)!) });
  const avg = (v: Cents) => Math.round(v / months.length);
  return {
    income: avg(f.income), expenses: avg(f.expenses), saved: avg(f.saved), fixed: avg(f.fixed), variable: avg(f.variable),
    unexpected: avg(f.unexpected), cashIn: avg(f.cashIn), cashOut: avg(f.cashOut), savingsRate: f.savingsRate, months: months.length,
  };
}

export interface CategoryTotal { id: string | null; name: string; category: Category | null; amount: Cents; share: number | null; children: CategoryTotal[] }

/** Totaux par catégorie principale, chacune avec le détail de ses sous-catégories, par ordre décroissant. */
export function byCategory(data: Pick<FinanceData, 'transactions' | 'categories'>, period: Period, kind: 'expense' | 'income' = 'expense',
  only: (t: Transaction) => boolean = () => true): CategoryTotal[] {
  const categories = categoryMap(data);
  const totals = new Map<string | null, { amount: Cents; own: Cents; children: Map<string, Cents> }>();
  for (const t of data.transactions) {
    if (t.type !== kind || !inPeriod(t.date, period) || !only(t)) continue;
    const category = t.category_id ? categories.get(t.category_id) ?? null : null;
    const key = category ? category.parent_id ?? category.id : null;
    const entry = totals.get(key) ?? { amount: 0, own: 0, children: new Map() };
    entry.amount += t.amount;
    if (category?.parent_id) entry.children.set(category.id, (entry.children.get(category.id) ?? 0) + t.amount);
    else entry.own += t.amount;
    totals.set(key, entry);
  }
  const total = sum([...totals.values()].map((e) => e.amount));
  const sorted = (list: CategoryTotal[]) => list.sort((a, b) => b.amount - a.amount);
  return sorted([...totals].map(([id, e]) => {
    const category = id ? categories.get(id) ?? null : null;
    const children: CategoryTotal[] = [...e.children].map(([childId, amount]) => ({
      id: childId, name: categories.get(childId)?.name ?? '', category: categories.get(childId) ?? null, amount, share: percent(amount, e.amount), children: [],
    }));
    if (children.length > 0 && e.own > 0) children.push({ id, name: 'Sans sous-catégorie', category, amount: e.own, share: percent(e.own, e.amount), children: [] });
    return { id, name: category?.name ?? 'Sans catégorie', category, amount: e.amount, share: percent(e.amount, total), children: sorted(children) };
  }));
}

/** Période précédente, seulement si le suivi avait déjà commencé : sinon toute comparaison serait trompeuse. */
export function comparablePeriod(data: FinanceData, period: Period): Period | null {
  const before = previousPeriod(period, data.today);
  return firstDate(data) <= before.from ? before : null;
}

/** Variation en % par rapport à une base ; null si la base est nulle. */
export const change = (current: Cents, previous: Cents): number | null => (previous === 0 ? null : percent(current - previous, Math.abs(previous)));
