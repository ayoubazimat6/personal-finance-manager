import type { Cents, FinanceData, IsoDate, Transaction } from '../../types/domain';
import { addDays, addMonths, daysBetween, endOfMonth } from '../dates';
import { daretPosition, firstDate, isSavings, situation } from './balances';
import { pendingUntil, type Occurrence } from './recurrence';

/*
 * Projections = situation réelle d'aujourd'hui
 *             + opérations planifiées non encore confirmées
 *             + habitudes constatées (moyenne quotidienne des opérations non planifiées).
 * Toujours présentées comme des estimations.
 */
const WINDOW_DAYS = 90;
export const MIN_HISTORY_DAYS = 14;

export interface Baseline {
  /** Jours d'historique utilisés. */
  days: number;
  sufficient: boolean;
  /** Dépenses non planifiées, sur la période observée. */
  expenses: Cents;
  /** Revenus non planifiés, sur la période observée. */
  income: Cents;
}

/** Habitudes hors opérations planifiées. Une catégorie ou source déjà couverte par une règle active est exclue, sinon elle compterait deux fois. */
export function baseline(data: FinanceData): Baseline {
  const first = firstDate(data);
  const from = first > addDays(data.today, 1 - WINDOW_DAYS) ? first : addDays(data.today, 1 - WINDOW_DAYS);
  const days = daysBetween(from, data.today) + 1;
  const active = data.rules.filter((r) => r.active && r.frequency !== 'once' && (!r.end_date || r.end_date >= data.today));
  const categories = new Set(active.map((r) => r.category_id).filter(Boolean));
  const sources = new Set(active.map((r) => r.income_source_id).filter(Boolean));
  const habitual = (t: Transaction) => t.date >= from && !t.recurring_id && !t.loan_id
    && !(t.category_id && categories.has(t.category_id)) && !(t.income_source_id && sources.has(t.income_source_id));
  let expenses = 0;
  let income = 0;
  for (const t of data.transactions) {
    if (!habitual(t)) continue;
    if (t.type === 'expense') expenses += t.amount;
    if (t.type === 'income') income += t.amount;
  }
  const sufficient = days >= MIN_HISTORY_DAYS;
  return { days, sufficient, expenses: sufficient ? expenses : 0, income: sufficient ? income : 0 };
}

interface Effect { total: Cents; current: Cents; reserved: Cents; savings: Cents; income: Cents; expenses: Cents; debt: Cents }

/** Effet d'une échéance planifiée, mêmes règles que pour les opérations réelles. */
export function occurrenceEffect(data: FinanceData, o: Occurrence): Effect {
  const type = new Map(data.accounts.map((a) => [a.id, isSavings(a)]));
  const e: Effect = { total: 0, current: 0, reserved: 0, savings: 0, income: 0, expenses: 0, debt: 0 };
  const move = (accountId: string | null, amount: Cents) => {
    if (!accountId) return;
    e.total += amount;
    if (type.get(accountId)) e.savings += amount;
    else e.current += amount;
  };
  const { rule, amount, interest } = o;
  switch (rule.type) {
    case 'income': move(rule.account_id, amount); e.income = amount; break;
    case 'expense': move(rule.account_id, -amount); e.expenses = amount; break;
    case 'transfer': move(rule.account_id, -amount); move(rule.to_account_id, amount); break;
    // Ni dépense ni revenu : l'argent change seulement de place, le patrimoine reste le même.
    case 'daret_payment': move(rule.account_id, -amount); break;
    case 'daret_payout': move(rule.account_id, amount); break;
    case 'goal_contribution':
      if (rule.to_account_id) { move(rule.account_id, -amount); move(rule.to_account_id, amount); }
      e.reserved = amount;
      break;
    case 'loan_payment': {
      const owed = data.loans.find((l) => l.id === rule.loan_id)?.direction === 'owed';
      move(rule.account_id, owed ? -amount : amount);
      if (owed) { e.expenses = interest; e.debt = -(amount - interest); } else e.income = interest;
    }
  }
  return e;
}

export interface ProjectionPoint {
  date: IsoDate;
  /** Solde total de tous les comptes. */
  total: Cents;
  /** Argent disponible (liquidités moins la part réservée non couverte par l'épargne). */
  available: Cents;
  netWorth: Cents;
  /** Épargne cumulée depuis aujourd'hui (revenus − dépenses). */
  saved: Cents;
  owed: Cents;
}

/**
 * Projection jour par jour. Les retards sont supposés réglés aujourd'hui.
 * Les revenus non planifiés sont lissés seulement si demandé : à court terme, on préfère ne pas compter dessus.
 */
export function project(data: FinanceData, until: IsoDate, { includeHabitualIncome = false } = {}): ProjectionPoint[] {
  const now = situation(data);
  const base = baseline(data);
  const pending = pendingUntil(data, until);
  const state = { total: now.total, current: now.current, savings: now.savings, reserved: now.reserved, saved: 0, owed: now.owed };
  const positions = new Map(data.darets.map((d) => [d.id, daretPosition(d, data.transactions)]));
  const points: ProjectionPoint[] = [];
  let i = 0;
  for (let day = 0, date = data.today; date <= until; day++, date = addDays(data.today, day)) {
    while (i < pending.length && pending[i]!.date <= date) {
      const o = pending[i++]!;
      const e = occurrenceEffect(data, o);
      if (o.rule.daret_id) {
        const before = positions.get(o.rule.daret_id) ?? 0;
        const after = before - e.total;
        positions.set(o.rule.daret_id, after);
        e.debt = Math.max(0, -after) - Math.max(0, -before);
      }
      state.total += e.total;
      state.current += e.current;
      state.savings += e.savings;
      state.reserved += e.reserved;
      state.saved += e.income - e.expenses;
      state.owed += e.debt;
    }
    // Cumul recalculé depuis l'origine : les arrondis ne s'accumulent pas.
    const habits = Math.round((-base.expenses * day) / base.days) + (includeHabitualIncome ? Math.round((base.income * day) / base.days) : 0);
    const onCurrent = state.reserved - Math.min(state.reserved, Math.max(0, state.savings));
    points.push({
      date, total: state.total + habits, available: state.current + habits - onCurrent,
      saved: state.saved + habits, netWorth: now.netWorth + state.saved + habits, owed: state.owed,
    });
  }
  return points;
}

export interface MonthEnd {
  total: Cents;
  available: Cents;
  /** Plus bas niveau d'argent disponible d'ici la fin du mois prochain. */
  lowest: ProjectionPoint;
  /** Montant épargnable sans passer sous zéro d'ici la fin du mois prochain : le loyer du 1er compte aussi. */
  safeToSave: Cents;
}

export function monthEnd(data: FinanceData): MonthEnd {
  const points = project(data, endOfMonth(addMonths(data.today, 1)));
  const last = points[daysBetween(data.today, endOfMonth(data.today))]!;
  const lowest = points.reduce((min, p) => (p.available < min.available ? p : min));
  return { total: last.total, available: last.available, lowest, safeToSave: Math.max(0, lowest.available) };
}

export interface Horizon { months: number; date: IsoDate; saved: Cents; total: Cents; netWorth: Cents; owed: Cents }

export function horizons(data: FinanceData, months = [3, 6, 12]): Horizon[] {
  const points = project(data, addMonths(data.today, Math.max(...months)), { includeHabitualIncome: true });
  return months.map((n) => {
    const date = addMonths(data.today, n);
    const p = points[daysBetween(data.today, date)]!;
    return { months: n, date, saved: p.saved, total: p.total, netWorth: p.netWorth, owed: p.owed };
  });
}

export interface Affordability {
  verdict: 'yes' | 'savings' | 'no';
  availableAfter: Cents;
  lowestAfter: Cents;
  lowestDate: IsoDate;
}

/** « Puis-je me permettre cette dépense ? » : aujourd'hui, et jusqu'à la fin du mois suivant. */
export function affordability(data: FinanceData, amount: Cents): Affordability {
  const now = situation(data);
  const points = project(data, endOfMonth(addMonths(data.today, 1)));
  const lowest = points.reduce((min, p) => (p.available < min.available ? p : min));
  const lowestAfter = lowest.available - amount;
  const verdict = lowestAfter >= 0 ? 'yes' : lowestAfter + Math.max(0, now.freeSavings) >= 0 ? 'savings' : 'no';
  return { verdict, availableAfter: now.available - amount, lowestAfter, lowestDate: lowest.date };
}
