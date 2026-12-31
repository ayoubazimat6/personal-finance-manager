import type { Cents, FinanceData, Goal, IsoDate, RecurringRule } from '../../types/domain';
import { addMonths, daysBetween, monthsBetween } from '../dates';
import { percent, sum } from '../money';
import { goalAllocated } from './balances';
import { monthlyAverage } from './flows';

export type GoalHealth = 'reached' | 'on-track' | 'at-risk' | 'overdue' | 'unplanned' | 'open' | 'inactive';

export interface GoalProgress {
  goal: Goal;
  allocated: Cents;
  remaining: Cents;
  pct: number;
  /** Mois restants avant la date cible (au moins 1). null sans date. */
  monthsLeft: number | null;
  /** À mettre de côté chaque mois pour tenir la date. */
  required: Cents | null;
  /** Ce que ta capacité d'épargne permet, objectifs prioritaires servis d'abord. null sans historique. */
  recommended: Cents | null;
  /** Rythme actuel : contributions planifiées, sinon moyenne des 3 derniers mois. */
  pace: Cents;
  paceSource: 'planned' | 'history' | 'none';
  estimatedDate: IsoDate | null;
  health: GoalHealth;
}

const MONTHLY_FACTOR = { once: 0, daily: 365 / 12, weekly: 52 / 12, monthly: 1, yearly: 1 / 12 } as const;
export const monthlyEquivalent = (r: RecurringRule): Cents => Math.round((r.amount * MONTHLY_FACTOR[r.frequency]) / r.interval_count);

/** Horizon supposé pour un objectif sans date, uniquement pour répartir la capacité d'épargne. */
const UNDATED_MONTHS = 24;
/** Au-delà, une date estimée n'a plus de sens. */
const MAX_MONTHS = 600;

function pace(data: FinanceData, goal: Goal): Pick<GoalProgress, 'pace' | 'paceSource'> {
  const planned = sum(data.rules.filter((r) => r.active && r.goal_id === goal.id && (!r.end_date || r.end_date >= data.today)).map(monthlyEquivalent));
  if (planned > 0) return { pace: planned, paceSource: 'planned' };
  const own = data.allocations.filter((a) => a.goal_id === goal.id);
  if (own.length === 0) return { pace: 0, paceSource: 'none' };
  const first = own.reduce((min, a) => (a.date < min ? a.date : min), data.today);
  const window = addMonths(data.today, -3);
  const from = first > window ? first : window;
  const months = Math.max(1, daysBetween(from, data.today) / 30.4375);
  const average = Math.round(sum(own.filter((a) => a.date >= from).map((a) => a.amount)) / months);
  return average > 0 ? { pace: average, paceSource: 'history' } : { pace: 0, paceSource: 'none' };
}

export function goalsProgress(data: FinanceData): GoalProgress[] {
  const capacity = monthlyAverage(data)?.saved ?? null;
  let left = capacity === null ? null : Math.max(0, capacity);

  return [...data.goals].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name)).map((goal) => {
    const allocated = goalAllocated(data, goal.id);
    const remaining = Math.max(0, goal.target_amount - allocated);
    const monthsLeft = goal.target_date ? Math.max(1, monthsBetween(data.today, goal.target_date)) : null;
    const overdue = goal.target_date !== null && goal.target_date < data.today;
    const required = monthsLeft === null ? null : Math.ceil(remaining / (overdue ? 1 : monthsLeft));
    const rhythm = pace(data, goal);
    const months = remaining === 0 ? 0 : rhythm.pace > 0 ? Math.ceil(remaining / rhythm.pace) : null;
    const estimatedDate = months === null || months > MAX_MONTHS ? null : addMonths(data.today, months);

    const live = goal.status === 'active' && remaining > 0;
    let recommended: Cents | null = null;
    if (live && left !== null) {
      recommended = Math.min(required ?? Math.ceil(remaining / UNDATED_MONTHS), left);
      left -= recommended;
    }

    let health: GoalHealth;
    if (remaining === 0 || goal.status === 'completed') health = 'reached';
    else if (goal.status !== 'active') health = 'inactive';
    else if (overdue) health = 'overdue';
    else if (!goal.target_date) health = 'open';
    else if (rhythm.pace === 0) health = 'unplanned';
    else health = rhythm.pace >= required! ? 'on-track' : 'at-risk';

    return { goal, allocated, remaining, pct: Math.min(100, percent(allocated, goal.target_amount) ?? 0), monthsLeft, required, recommended, ...rhythm, estimatedDate, health };
  });
}

export interface GoalAlternatives { monthly: Cents; date: IsoDate | null; amount: Cents | null }

/** Trois façons de rendre atteignable un objectif en retard sur son plan. */
export function alternatives(p: GoalProgress): GoalAlternatives | null {
  if (p.health !== 'at-risk' && p.health !== 'overdue' && p.health !== 'unplanned') return null;
  const reachable = p.health === 'overdue' ? p.allocated : p.allocated + p.pace * (p.monthsLeft ?? 0);
  return { monthly: p.required ?? p.remaining, date: p.estimatedDate, amount: reachable > 0 && reachable < p.goal.target_amount ? reachable : null };
}
