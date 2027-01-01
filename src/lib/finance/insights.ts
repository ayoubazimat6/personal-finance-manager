import type { FinanceData } from '../../types/domain';
import { addDays, dayShort, daysBetween, endOfMonth, monthLabel, monthPeriod } from '../dates';
import { formatMoney, formatPercent, percent } from '../money';
import { loanRemaining, situation } from './balances';
import { monthBudget } from './budgets';
import { byCategory, change, comparablePeriod, completeMonths, flows } from './flows';
import { baseline, project } from './forecast';
import { daretViews } from './darets';
import { goalsProgress } from './goals';
import { pendingUntil } from './recurrence';

export type InsightLevel = 'critical' | 'warning' | 'info' | 'good';
export interface Insight { id: string; level: InsightLevel; text: string; to: string }

const RANK: Record<InsightLevel, number> = { critical: 0, warning: 1, info: 2, good: 3 };
/** En dessous, une variation n'apprend rien. */
const MIN_CHANGE_PCT = 10;

/** Constats tirés uniquement des opérations enregistrées et planifiées. Rien n'est affiché sans donnée pour l'appuyer. */
export function insights(data: FinanceData): Insight[] {
  const out: Insight[] = [];
  const add = (id: string, level: InsightLevel, text: string, to: string) => out.push({ id, level, text, to });
  const money = (c: number) => formatMoney(c, { label: data.settings.currency_label, round: true });
  const month = monthPeriod(data.today);

  // Échéances
  const pending = pendingUntil(data, addDays(data.today, 14));
  const late = pending.filter((o) => o.status === 'late');
  if (late.length) add('late', 'warning', late.length === 1 ? `« ${late[0]!.rule.name} » était prévu le ${dayShort(late[0]!.date)} : confirme ou annule.` : `${late.length} opérations prévues attendent ta confirmation.`, '/calendrier');

  const path = project(data, addDays(data.today, 14));
  const negative = path.find((p) => p.available < 0);
  const repayment = pending.find((o) => o.rule.type === 'loan_payment' && data.loans.find((l) => l.id === o.rule.loan_id)?.direction === 'owed');
  if (negative && situation(data).available >= 0) {
    add('cash', 'critical', repayment && repayment.date <= negative.date
      ? `Le remboursement « ${repayment.rule.name} » (${money(repayment.amount)}) pourrait te mettre à découvert vers le ${dayShort(negative.date)}.`
      : `Ton argent disponible pourrait passer sous zéro vers le ${dayShort(negative.date)}.`, '/calendrier');
  } else if (repayment && repayment.status === 'planned') {
    add('repayment', 'info', `Remboursement « ${repayment.rule.name} » de ${money(repayment.amount)} le ${dayShort(repayment.date)}.`, '/calendrier');
  }
  for (const loan of data.loans) {
    if (loan.status === 'closed' || !loan.due_date || loan.due_date >= data.today) continue;
    const rest = money(loanRemaining(loan, data.loanPayments));
    add(`loan-${loan.id}`, 'warning', loan.direction === 'owed' ? `« ${loan.name} » : l'échéance est passée, il reste ${rest} à rembourser.` : `${loan.counterparty} devait te rendre ${rest} avant le ${dayShort(loan.due_date)}.`, `/dettes/${loan.id}`);
  }

  for (const v of daretViews(data)) {
    const to = `/darets/${v.daret.id}`;
    if (v.payout.occurrence?.status === 'planned' && v.payout.date && v.payout.date <= addDays(data.today, 14)) add(`daret-${v.daret.id}`, 'good', `Daret « ${v.daret.name} » : ton tour arrive le ${dayShort(v.payout.date)}, tu reçois ${money(v.pot)}.`, to);
    else if (v.position < 0 && v.remainingToPay > 0) add(`daret-${v.daret.id}`, 'info', `Daret « ${v.daret.name} » : cagnotte déjà reçue, garde ${money(v.remainingToPay)} pour les cotisations restantes.`, to);
  }

  // Budgets
  const budget = monthBudget(data, data.today);
  for (const line of budget.overall ? [budget.overall, ...budget.lines] : budget.lines) {
    const name = line.category?.name ?? 'Budget du mois';
    const id = `budget-${line.category?.id ?? 'all'}`;
    if (line.status === 'over') add(id, 'critical', `${name} : dépassé de ${money(-line.remaining)}.`, '/budgets');
    else if (line.status === 'reached') add(id, 'warning', `${name} : budget entièrement consommé.`, '/budgets');
    else if (line.status === 'warning') add(id, 'warning', `${name} : ${formatPercent(line.pct)} consommés, il reste ${money(line.remaining)}.`, '/budgets');
  }
  const base = baseline(data);
  if (budget.overall && budget.overall.status !== 'over' && base.sufficient) {
    const last = endOfMonth(data.today);
    const planned = pendingUntil(data, last).reduce((s, o) => s + (o.rule.type === 'expense' ? o.amount : o.rule.type === 'loan_payment' ? o.interest : 0), 0);
    const expected = budget.spent + planned + Math.round((base.expenses * daysBetween(data.today, last)) / base.days);
    if (expected > budget.overall.planned) add('pace', 'warning', `À ce rythme, tu finirais le mois à environ ${money(expected)} pour un budget de ${money(budget.overall.planned)}.`, '/budgets');
  }

  // Comparaison au même stade du mois précédent
  const before = comparablePeriod(data, month);
  const now = flows(data, month);
  const previous = before && flows(data, before);
  const delta = previous && change(now.expenses, previous.expenses);
  if (before && previous && delta !== null && Math.abs(delta) >= MIN_CHANGE_PCT) {
    add('spending', delta > 0 ? 'info' : 'good', `Tes dépenses ont ${delta > 0 ? 'augmenté' : 'baissé'} de ${formatPercent(Math.abs(delta))} par rapport au même stade du mois dernier.`, '/analyses');
    if (delta > 0) {
      const old = new Map(byCategory(data, before).map((c) => [c.id, c.amount]));
      const top = byCategory(data, month).map((c) => ({ c, diff: c.amount - (old.get(c.id) ?? 0) })).sort((a, b) => b.diff - a.diff)[0];
      if (top && top.diff * 2 >= now.expenses - previous.expenses) add('driver', 'info', `La hausse vient surtout de « ${top.c.name} » : ${money(top.diff)} de plus.`, '/analyses');
    }
  }
  const unexpectedShare = percent(now.unexpected, now.expenses);
  if (unexpectedShare !== null && unexpectedShare >= 15) add('unexpected', 'info', `Les imprévus représentent ${formatPercent(unexpectedShare)} de tes dépenses du mois (${money(now.unexpected)}).`, '/analyses');

  // Épargne : jugée sur un mois complet, un mois en cours serait trompeur
  const lastMonth = completeMonths(data, 1)[0];
  if (lastMonth) {
    const rate = flows(data, monthPeriod(lastMonth)).savingsRate;
    const target = data.settings.savings_rate_target;
    if (rate !== null && rate < target) add('savings', 'warning', `En ${monthLabel(lastMonth)}, tu as épargné ${formatPercent(rate)} de tes revenus, sous ton objectif de ${target} %.`, '/analyses');
    else if (rate !== null) add('savings', 'good', `En ${monthLabel(lastMonth)}, tu as épargné ${formatPercent(rate)} de tes revenus : objectif de ${target} % tenu.`, '/analyses');
  }

  // Objectifs
  for (const p of goalsProgress(data)) {
    const to = `/objectifs/${p.goal.id}`;
    if (p.health === 'at-risk') add(`goal-${p.goal.id}`, 'warning', `« ${p.goal.name} » risque de manquer sa date : il faut ${money(p.required!)} par mois, tu en mets ${money(p.pace)}.`, to);
    if (p.health === 'overdue') add(`goal-${p.goal.id}`, 'warning', `« ${p.goal.name} » a dépassé sa date cible, il manque ${money(p.remaining)}.`, to);
    if (p.health === 'reached' && p.goal.status === 'active') add(`goal-${p.goal.id}`, 'good', `« ${p.goal.name} » est financé à 100 %.`, to);
  }
  return out.sort((a, b) => RANK[a.level] - RANK[b.level]);
}
