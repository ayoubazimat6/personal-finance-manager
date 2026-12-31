import type { FinanceData } from '../../types/domain';
import { addMonths, endOfMonth, inPeriod } from '../dates';
import { percent, sum } from '../money';
import { accountBalances, firstDate, goalAllocated, situation } from './balances';
import { monthBudget } from './budgets';
import { completeMonths, flows, monthlyAverage } from './flows';

export type HealthStatus = 'good' | 'watch' | 'alert' | 'unknown';
export interface HealthIndicator {
  key: 'savings' | 'fixed' | 'debt' | 'emergency' | 'budget' | 'networth';
  label: string;
  value: number | null;
  unit: '%' | 'mois' | 'money';
  status: HealthStatus;
  /** Comment le chiffre est obtenu, en clair. */
  method: string;
  /** Seuils appliqués, en clair. */
  thresholds: string;
}

const grade = (value: number | null, good: (v: number) => boolean, watch: (v: number) => boolean): HealthStatus =>
  value === null ? 'unknown' : good(value) ? 'good' : watch(value) ? 'watch' : 'alert';

/** Réserve d'urgence : le plus grand des deux, car l'argent d'un objectif « urgence » est souvent déjà sur le compte de réserve. */
export function emergencyReserve(data: FinanceData): number {
  const balances = accountBalances(data);
  const accounts = sum(data.accounts.filter((a) => a.type === 'reserve').map((a) => balances.get(a.id) ?? 0));
  const goals = sum(data.goals.filter((g) => g.kind === 'emergency' && g.status !== 'cancelled').map((g) => goalAllocated(data, g.id)));
  return Math.max(accounts, goals);
}

/** Six indicateurs indépendants. Pas de note globale : elle masquerait ce qui compte. */
export function healthIndicators(data: FinanceData): HealthIndicator[] {
  const { savings_rate_target: target, emergency_months: wanted } = data.settings;
  const avg = monthlyAverage(data);
  const months = completeMonths(data, 3);
  const basis = months.length ? `Moyenne des ${months.length === 1 ? 'opérations du dernier mois complet' : `${months.length} derniers mois complets`}.` : 'Disponible après un premier mois complet.';

  const rate = avg?.savingsRate ?? null;
  const fixed = avg ? percent(avg.fixed, avg.income) : null;

  let debt: number | null = null;
  if (months.length) {
    const period = { from: months[0]!, to: endOfMonth(months.at(-1)!) };
    const owed = new Set(data.loans.filter((l) => l.direction === 'owed').map((l) => l.id));
    const paid = sum(data.loanPayments.filter((p) => p.kind === 'payment' && owed.has(p.loan_id) && inPeriod(p.date, period)).map((p) => p.principal + p.interest + p.fees));
    debt = percent(paid, flows(data, period).income);
  }

  const reserve = emergencyReserve(data);
  const coverage = avg && avg.expenses > 0 ? Math.round((reserve / avg.expenses) * 10) / 10 : null;

  const checked = months.flatMap((m) => { const b = monthBudget(data, m); return b.overall ? [b.overall, ...b.lines] : b.lines; });
  const discipline = checked.length ? percent(checked.filter((l) => l.actual <= l.planned).length, checked.length) : null;

  const start = addMonths(data.today, -3);
  const reference = firstDate(data) > start ? null : situation(data, start).netWorth;
  const growth = reference === null ? null : situation(data).netWorth - reference;

  return [
    { key: 'savings', label: "Capacité d'épargne", value: rate, unit: '%', status: grade(rate, (v) => v >= target, (v) => v >= target / 2),
      method: `(Revenus − dépenses) ÷ revenus. ${basis}`, thresholds: `Bon à partir de ${target} % (ton objectif), à surveiller dès ${target / 2} %.`.replace('.5', ',5') },
    { key: 'fixed', label: 'Poids des charges fixes', value: fixed, unit: '%', status: grade(fixed, (v) => v <= 50, (v) => v <= 65),
      method: `Dépenses des catégories « fixes » ÷ revenus. ${basis}`, thresholds: 'Bon jusqu’à 50 %, à surveiller jusqu’à 65 %.' },
    { key: 'debt', label: 'Poids des dettes', value: debt, unit: '%', status: grade(debt, (v) => v <= 33, (v) => v <= 40),
      method: `Remboursements payés (capital, intérêts, frais) ÷ revenus. ${basis}`, thresholds: 'Bon jusqu’à 33 %, à surveiller jusqu’à 40 %.' },
    { key: 'emergency', label: "Réserve d'urgence", value: coverage, unit: 'mois', status: grade(coverage, (v) => v >= wanted, (v) => v >= 1),
      method: `Réserve d'urgence ÷ dépenses mensuelles moyennes. ${basis}`, thresholds: `Bon à partir de ${wanted} mois (ton objectif), à surveiller dès 1 mois.` },
    { key: 'budget', label: 'Respect des budgets', value: discipline, unit: '%', status: grade(discipline, (v) => v >= 80, (v) => v >= 60),
      method: 'Part des budgets non dépassés sur les 3 derniers mois complets.', thresholds: 'Bon à partir de 80 %, à surveiller dès 60 %.' },
    { key: 'networth', label: 'Évolution du patrimoine', value: growth, unit: 'money', status: grade(growth, (v) => v > 0, (v) => v === 0),
      method: 'Patrimoine net aujourd’hui − patrimoine net il y a 3 mois.', thresholds: 'Bon si le patrimoine augmente.' },
  ];
}
