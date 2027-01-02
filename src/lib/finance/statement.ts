import type { Account, Cents, Daret, FinanceData, Goal, IsoDate, Loan, Period, Transaction } from '../../types/domain';
import { addDays, addMonths, daysBetween, endOfMonth, inPeriod, monthOf, monthPeriod, monthsIn } from '../dates';
import { sum } from '../money';
import { accountBalances, accountEffect, daretPosition, dayBefore, firstDate, goalAllocated, loanRemaining, situation, type Situation } from './balances';
import { monthBudget, type MonthBudget } from './budgets';
import { byCategory, categoryMap, comparablePeriod, flows, natureOf, type CategoryTotal, type Flows } from './flows';

/** Ligne qui explique le passage du solde de départ au solde final. */
export interface BridgeStep { key: string; label: string; amount: Cents }
export interface AccountLine { account: Account; start: Cents; in: Cents; out: Cents; end: Cents }
export interface LoanLine { loan: Loan; start: Cents; added: Cents; repaid: Cents; end: Cents }
export interface DaretLine { daret: Daret; paid: Cents; received: Cents; position: Cents; paidRounds: number }
export interface GoalLine { goal: Goal; added: Cents; allocated: Cents }
export interface TrendPoint { date: IsoDate; income: Cents; expenses: Cents; saved: Cents; daily: Cents; balance: Cents }

/** Dépenses du quotidien : charges variables (alimentation, transport…), sans les imprévus. */
export interface Daily {
  total: Cents;
  perDay: Cents;
  /** Rythme mensuel : le total pour un seul mois, la moyenne au-delà. null si la période est trop courte pour comparer. */
  perMonth: Cents | null;
  min: Cents | null;
  max: Cents | null;
  status: 'below' | 'within' | 'above' | null;
  /** Mois en cours : ce qui reste avant le haut de la fourchette. */
  left: Cents | null;
  categories: CategoryTotal[];
}

export interface Statement {
  period: Period;
  /** Dernier jour réellement compté : aujourd'hui si la période n'est pas finie. */
  until: IsoDate;
  partial: boolean;
  days: number;
  flows: Flows;
  before: Flows | null;
  /** Jours comparés : les mêmes de la période précédente si celle-ci est en cours. */
  beforePeriod: Period | null;
  start: Cents;
  bridge: BridgeStep[];
  end: Cents;
  moneyIn: Cents;
  moneyOut: Cents;
  /** Achats financés à crédit : une dépense, mais aucun argent sorti des comptes. */
  onCredit: Cents;
  parts: { fixed: Cents; daily: Cents; unexpected: Cents };
  daily: Daily;
  expenses: CategoryTotal[];
  expensesBefore: CategoryTotal[] | null;
  income: CategoryTotal[];
  situation: Situation;
  netWorthBefore: Cents | null;
  accounts: AccountLine[];
  lent: LoanLine[];
  owed: LoanLine[];
  darets: DaretLine[];
  goals: GoalLine[];
  budget: MonthBudget | null;
  grain: 'day' | 'month';
  trend: TrendPoint[];
  operations: Transaction[];
}

export const isDaily = (categories: ReturnType<typeof categoryMap>, t: Transaction): boolean =>
  t.type === 'expense' && !t.is_unexpected && natureOf(categories, t) === 'variable';

const STEPS: [Transaction['type'], string][] = [
  ['income', 'Revenus'], ['expense', 'Dépenses'], ['lend_out', 'Argent prêté'], ['lend_in', 'Argent récupéré'],
  ['daret_out', 'Cotisations de daret'], ['daret_in', 'Cagnotte de daret'], ['debt_in', 'Emprunts reçus'], ['debt_out', 'Dettes remboursées'],
];

/** Relevé d'une période. null si elle précède le suivi ou si elle est entièrement future. */
export function statement(data: FinanceData, period: Period): Statement | null {
  const first = firstDate(data);
  const until = period.to < data.today ? period.to : data.today;
  if (data.accounts.length === 0 || until < first || period.from > data.today) return null;
  const counted: Period = { from: period.from, to: until };
  const previousDay = dayBefore(period.from);
  const categories = categoryMap(data);
  const operations = data.transactions.filter((t) => inPeriod(t.date, counted))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));

  // Comptes : un compte ouvert pendant la période entre avec son solde de départ.
  const startBalances = accountBalances(data, previousDay), endBalances = accountBalances(data, until);
  const accounts: AccountLine[] = data.accounts.filter((a) => a.opening_date <= until).map((account) => {
    let moneyIn = 0, moneyOut = 0;
    for (const t of operations) {
      const effect = (t.account_id === account.id ? accountEffect(t) : 0) + (t.to_account_id === account.id ? t.amount : 0);
      if (effect > 0) moneyIn += effect; else moneyOut -= effect;
    }
    return { account, in: moneyIn, out: moneyOut, end: endBalances.get(account.id) ?? 0, start: account.opening_date >= period.from ? account.opening_balance : startBalances.get(account.id) ?? 0 };
  }).filter((l) => !l.account.archived_at || l.start !== 0 || l.end !== 0 || l.in !== 0 || l.out !== 0);

  const opened = sum(data.accounts.filter((a) => inPeriod(a.opening_date, counted)).map((a) => a.opening_balance));
  const isFirst = data.accounts.every((a) => a.opening_date >= period.from);
  const real = operations.filter((t) => t.account_id !== null);
  const bridge = [
    { key: 'opened', label: 'Comptes ajoutés', amount: isFirst ? 0 : opened },
    ...STEPS.map(([type, label]) => ({ key: type, label, amount: sum(real.filter((t) => t.type === type).map(accountEffect)) })),
  ].filter((s) => s.amount !== 0);

  const f = flows(data, counted);
  const unexpected = f.unexpected;
  const daily = sum(operations.filter((t) => isDaily(categories, t)).map((t) => t.amount));

  const comparable = comparablePeriod(data, period);
  const loans = (direction: Loan['direction']): LoanLine[] => data.loans.filter((l) => l.direction === direction && l.start_date <= until).map((loan) => ({
    loan, start: loanRemaining(loan, data.loanPayments, previousDay), added: inPeriod(loan.start_date, counted) ? loan.opening_principal : 0,
    repaid: sum(data.loanPayments.filter((p) => p.loan_id === loan.id && inPeriod(p.date, counted)).map((p) => p.principal)), end: loanRemaining(loan, data.loanPayments, until),
  })).filter((l) => l.start !== 0 || l.added !== 0 || l.repaid !== 0 || l.end !== 0);

  const grain = daysBetween(period.from, period.to) < 62 ? 'day' : 'month';
  const month = monthOf(period.from) === monthOf(period.to) && period.from === monthOf(period.from) && period.to === endOfMonth(period.to) ? period.from : null;
  const budget = month ? monthBudget(data, month) : null;

  return {
    period, until, partial: until < period.to, days: daysBetween(period.from > first ? period.from : first, until) + 1,
    flows: f, before: comparable && flows(data, comparable), beforePeriod: comparable,
    start: sum(startBalances.values()) + (isFirst ? opened : 0), bridge, end: sum(endBalances.values()),
    moneyIn: f.cashIn, moneyOut: f.cashOut, onCredit: sum(operations.filter((t) => t.type === 'expense' && !t.account_id).map((t) => t.amount)),
    parts: { fixed: f.expenses - unexpected - daily, daily, unexpected },
    daily: dailyFigures(data, period, until, daily, byCategory(data, counted, 'expense', (t) => isDaily(categories, t))),
    expenses: byCategory(data, counted), expensesBefore: comparable && byCategory(data, comparable), income: byCategory(data, counted, 'income'),
    situation: situation(data, until), netWorthBefore: first <= previousDay ? situation(data, previousDay).netWorth : null,
    accounts, lent: loans('receivable'), owed: loans('owed'),
    darets: data.darets.filter((d) => d.start_date <= until || operations.some((t) => t.daret_id === d.id)).map((daret) => {
      const own = operations.filter((t) => t.daret_id === daret.id);
      const rounds = data.transactions.filter((t) => t.daret_id === daret.id && t.type === 'daret_out' && t.date <= until).length;
      return { daret, paid: sum(own.filter((t) => t.type === 'daret_out').map((t) => t.amount)), received: sum(own.filter((t) => t.type === 'daret_in').map((t) => t.amount)),
        position: daretPosition(daret, data.transactions, until), paidRounds: daret.opening_rounds + rounds };
    }).filter((d) => d.paid !== 0 || d.received !== 0 || d.position !== 0),
    goals: data.goals.filter((g) => g.status !== 'cancelled' && g.start_date <= until).map((goal) => ({
      goal, added: sum(data.allocations.filter((a) => a.goal_id === goal.id && inPeriod(a.date, counted)).map((a) => a.amount)),
      allocated: goalAllocated({ allocations: data.allocations.filter((a) => a.date <= until) }, goal.id),
    })),
    budget: budget && (budget.overall || budget.lines.length > 0) ? budget : null,
    grain, trend: trend(data, counted, grain, first), operations,
  };
}

/** Un mois compte pour sa part de jours suivis : la moyenne mensuelle reste juste sur une période entamée. */
function dailyFigures(data: FinanceData, period: Period, until: IsoDate, total: Cents, categories: CategoryTotal[]): Daily {
  const first = firstDate(data);
  const from = period.from > first ? period.from : first;
  const days = daysBetween(from, until) + 1;
  const { daily_min: min, daily_max: max } = data.settings;
  const single = period.from === monthOf(period.from) && period.to === endOfMonth(period.from);
  const months = monthsIn({ from, to: until }).reduce((n, m) => {
    const whole = monthPeriod(m);
    const a = whole.from > from ? whole.from : from, b = whole.to < until ? whole.to : until;
    return n + (daysBetween(a, b) + 1) / (daysBetween(whole.from, whole.to) + 1);
  }, 0);
  const perMonth = single ? total : months >= 0.9 ? Math.round(total / months) : null;
  const running = single && until < period.to;
  // Mois en cours : être sous la fourchette ne veut encore rien dire.
  const status = perMonth === null || min === null || max === null ? null : perMonth > max ? 'above' : perMonth >= min ? 'within' : running ? null : 'below';
  return { total, perDay: Math.round(total / days), perMonth, min, max, status, left: running && max !== null ? max - total : null, categories };
}

function trend(data: FinanceData, period: Period, grain: 'day' | 'month', first: IsoDate): TrendPoint[] {
  const categories = categoryMap(data);
  const keyOf = (d: IsoDate) => (grain === 'day' ? d : monthOf(d));
  const points = new Map<IsoDate, TrendPoint>();
  for (let d = keyOf(period.from > first ? period.from : first); d <= period.to; d = grain === 'day' ? addDays(d, 1) : addMonths(d, 1)) points.set(d, { date: d, income: 0, expenses: 0, saved: 0, daily: 0, balance: 0 });
  for (const t of data.transactions) {
    const point = inPeriod(t.date, period) ? points.get(keyOf(t.date)) : undefined;
    if (!point) continue;
    if (t.type === 'income') point.income += t.amount;
    if (t.type === 'expense') point.expenses += t.amount;
    if (isDaily(categories, t)) point.daily += t.amount;
  }
  for (const p of points.values()) {
    const end = grain === 'day' ? p.date : endOfMonth(p.date);
    p.saved = p.income - p.expenses;
    p.balance = sum(accountBalances(data, end < period.to ? end : period.to).values());
  }
  return [...points.values()];
}
/** Écart d'une catégorie avec la période précédente ; null sans comparaison possible. */
export const difference = (now: CategoryTotal, before: CategoryTotal[] | null): Cents | null => before && now.amount - (before.find((b) => b.id === now.id)?.amount ?? 0);
