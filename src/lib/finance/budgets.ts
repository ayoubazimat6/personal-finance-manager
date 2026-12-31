import type { Category, Cents, FinanceData, IsoDate, Settings } from '../../types/domain';
import { addMonths, monthOf, monthPeriod } from '../dates';
import { percent, sum } from '../money';
import { byCategory, completeMonths, flows } from './flows';

export type BudgetStatus = 'ok' | 'info' | 'warning' | 'reached' | 'over';

export interface BudgetLine {
  category: Category | null;
  planned: Cents;
  actual: Cents;
  remaining: Cents;
  pct: number;
  status: BudgetStatus;
  previous: Cents;
  average: Cents | null;
}

/** Montant en vigueur : la ligne la plus récente dont le mois est antérieur ou égal au mois demandé. */
export function effectiveBudget(data: Pick<FinanceData, 'budgets'>, categoryId: string | null, month: IsoDate): Cents | null {
  let best: { month: IsoDate; amount: Cents | null } | null = null;
  for (const b of data.budgets) {
    if (b.category_id === categoryId && b.month <= month && (!best || b.month > best.month)) best = b;
  }
  return best?.amount ?? null;
}

export function budgetStatus(actual: Cents, planned: Cents, s: Settings): BudgetStatus {
  // Comparaison en entiers : 100 % pile reste « atteint », un centime de plus est un dépassement.
  if (actual * 100 > planned * s.budget_limit_pct) return 'over';
  if (planned > 0 && actual * 100 === planned * s.budget_limit_pct) return 'reached';
  if (planned > 0 && actual * 100 >= planned * s.budget_warning_pct) return 'warning';
  if (planned > 0 && actual * 100 >= planned * s.budget_info_pct) return 'info';
  return 'ok';
}

/** Dépenses du mois par catégorie : une catégorie principale inclut ses sous-catégories. */
function spending(data: FinanceData, month: IsoDate): { total: Cents; of: (id: string) => Cents } {
  const totals = new Map<string, Cents>();
  let total = 0;
  for (const c of byCategory(data, monthPeriod(month))) {
    total += c.amount;
    if (c.id) totals.set(c.id, c.amount);
    for (const child of c.children) if (child.id && child.id !== c.id) totals.set(child.id, child.amount);
  }
  return { total, of: (id) => totals.get(id) ?? 0 };
}

export interface MonthBudget {
  month: IsoDate;
  overall: BudgetLine | null;
  lines: BudgetLine[];
  /** Budget de référence : le budget global, sinon la somme des budgets de catégories (sans double compte). */
  planned: Cents | null;
  spent: Cents;
  remaining: Cents | null;
}

export function monthBudget(data: FinanceData, anyDate: IsoDate): MonthBudget {
  const month = monthOf(anyDate);
  const now = spending(data, month);
  const before = spending(data, addMonths(month, -1));
  const reference = completeMonths(data, 6).filter((m) => m < month).map((m) => spending(data, m));
  const average = (pick: (s: typeof now) => Cents) => (reference.length ? Math.round(sum(reference.map(pick)) / reference.length) : null);

  const line = (category: Category | null, planned: Cents): BudgetLine => {
    const pick = (s: typeof now) => (category ? s.of(category.id) : s.total);
    const actual = pick(now);
    return {
      category, planned, actual, remaining: planned - actual, pct: percent(actual, planned) ?? (actual > 0 ? 100 : 0),
      status: budgetStatus(actual, planned, data.settings), previous: pick(before), average: average(pick),
    };
  };

  const overallAmount = effectiveBudget(data, null, month);
  const lines: BudgetLine[] = [];
  const roots = data.categories.filter((c) => c.kind === 'expense' && !c.parent_id).sort((a, b) => a.sort_order - b.sort_order);
  // Une sous-catégorie n'est additionnée que si sa catégorie principale n'a pas déjà un budget.
  const counted: BudgetLine[] = [];
  for (const root of roots) {
    const amount = effectiveBudget(data, root.id, month);
    const rootLine = amount === null ? null : line(root, amount);
    if (rootLine) { lines.push(rootLine); counted.push(rootLine); }
    for (const child of data.categories.filter((c) => c.parent_id === root.id).sort((a, b) => a.sort_order - b.sort_order)) {
      const childAmount = effectiveBudget(data, child.id, month);
      if (childAmount === null) continue;
      const childLine = line(child, childAmount);
      lines.push(childLine);
      if (!rootLine) counted.push(childLine);
    }
  }
  const overall = overallAmount === null ? null : line(null, overallAmount);
  const planned = overall ? overall.planned : counted.length ? sum(counted.map((l) => l.planned)) : null;
  const spent = overall ? overall.actual : counted.length ? sum(counted.map((l) => l.actual)) : flows(data, monthPeriod(month)).expenses;
  return { month, overall, lines, planned, spent, remaining: planned === null ? null : planned - spent };
}
