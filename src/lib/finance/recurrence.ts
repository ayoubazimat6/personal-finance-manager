import type { Cents, FinanceData, IsoDate, Loan, OccurrenceRecord, RecurringRule, RuleFrequency } from '../../types/domain';
import { addDays, addMonths } from '../dates';
import { loanRemaining } from './balances';

/** Date de la n-ième échéance. Toujours calculée depuis la première : le 31 reste le 31 après février. */
export function dueDate(rule: Pick<RecurringRule, 'frequency' | 'interval_count' | 'start_date'>, n: number): IsoDate {
  const step = n * rule.interval_count;
  switch (rule.frequency) {
    case 'once': return rule.start_date;
    case 'daily': return addDays(rule.start_date, step);
    case 'weekly': return addDays(rule.start_date, step * 7);
    case 'monthly': return addMonths(rule.start_date, step);
    case 'yearly': return addMonths(rule.start_date, step * 12);
  }
}

export function dueDates(rule: RecurringRule, until: IsoDate): IsoDate[] {
  const last = rule.end_date && rule.end_date < until ? rule.end_date : until;
  if (rule.frequency === 'once') return rule.start_date <= last ? [rule.start_date] : [];
  const dates: IsoDate[] = [];
  for (let n = 0; ; n++) {
    const d = dueDate(rule, n);
    if (d > last) return dates;
    dates.push(d);
  }
}

export type OccurrenceStatus = 'planned' | 'late' | 'confirmed' | 'skipped';
export interface Occurrence {
  rule: RecurringRule;
  /** Échéance théorique : l'identité de l'occurrence. */
  due: IsoDate;
  /** Date retenue après modification éventuelle. */
  date: IsoDate;
  amount: Cents;
  status: OccurrenceStatus;
  /** Part d'intérêts estimée, pour un remboursement de crédit. */
  interest: Cents;
}

const PER_YEAR: Record<RuleFrequency, number> = { once: 0, daily: 365, weekly: 52, monthly: 12, yearly: 1 };

/** Répartit une échéance entre intérêts (sur le capital restant) et capital. Estimation, modifiable à la confirmation. */
export function splitInstallment(remaining: Cents, amount: Cents, ratePct: number | null, frequency: RuleFrequency, interval: number): { principal: Cents; interest: Cents } {
  const periods = PER_YEAR[frequency] / interval;
  const interest = ratePct && periods ? Math.min(amount, Math.round((remaining * ratePct) / 100 / periods)) : 0;
  return { principal: Math.min(amount - interest, remaining), interest };
}

/** Toutes les occurrences dont la date tombe dans [from, to], triées. Les retards non traités sont inclus si from le permet. */
export function occurrences(data: FinanceData, from: IsoDate, to: IsoDate): Occurrence[] {
  const records = new Map<string, OccurrenceRecord>();
  for (const o of data.occurrences) records.set(`${o.recurring_id}|${o.due_date}`, o);
  const loans = new Map<string, Loan>(data.loans.map((l) => [l.id, l]));
  // Capital restant simulé, partagé entre toutes les règles d'un même crédit.
  const simulated = new Map<string, Cents>();
  const result: Occurrence[] = [];

  for (const rule of data.rules) {
    const own = data.occurrences.filter((o) => o.recurring_id === rule.id);
    // Une échéance avancée peut avoir une date théorique postérieure à la fenêtre.
    const horizon = own.reduce((max, o) => (o.due_date > max ? o.due_date : max), to);
    const dates = new Set(rule.active ? dueDates(rule, horizon) : []);
    // Les échéances confirmées restent visibles même si la règle a changé depuis.
    for (const o of own) if (o.status === 'confirmed') dates.add(o.due_date);
    for (const due of dates) {
      const record = records.get(`${rule.id}|${due}`);
      const date = record?.override_date ?? due;
      const amount = record?.override_amount ?? rule.amount;
      const status: OccurrenceStatus = record?.status === 'confirmed' ? 'confirmed' : record?.status === 'skipped' ? 'skipped' : date < data.today ? 'late' : 'planned';
      result.push({ rule, due, date, amount, status, interest: 0 });
    }
  }
  result.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.rule.name.localeCompare(b.rule.name)));

  return result.filter((o) => {
    if (o.rule.type === 'loan_payment' && (o.status === 'planned' || o.status === 'late')) {
      const loan = loans.get(o.rule.loan_id!);
      if (!loan) return false;
      const remaining = simulated.get(loan.id) ?? loanRemaining(loan, data.loanPayments);
      if (remaining <= 0) return false; // crédit soldé : plus d'échéance
      const split = splitInstallment(remaining, o.amount, loan.interest_rate, o.rule.frequency, o.rule.interval_count);
      simulated.set(loan.id, remaining - split.principal);
      o.interest = split.interest;
      o.amount = split.principal + split.interest; // dernière échéance réduite au solde
    }
    return o.date >= from && o.date <= to;
  });
}

export const isPending = (o: Occurrence): boolean => o.status === 'planned' || o.status === 'late';

/** Occurrences restant à traiter jusqu'à une date, retards compris. */
export const pendingUntil = (data: FinanceData, to: IsoDate): Occurrence[] => occurrences(data, '0001-01-01', to).filter(isPending);
