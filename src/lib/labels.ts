import type { AccountType, GoalKind, GoalStatus, IncomeSourceType, LoanType, PaymentFrequency, RecurringRule, RuleFrequency, RuleType } from '../types/domain';

export const ACCOUNT_TYPES: Record<AccountType, string> = { checking: 'Compte bancaire', cash: 'Espèces', savings: 'Compte épargne', reserve: "Réserve d'urgence" };
export const ACCOUNT_ICONS: Record<AccountType, string> = { checking: 'landmark', cash: 'banknote', savings: 'piggy-bank', reserve: 'shield-check' };
export const SOURCE_TYPES: Record<IncomeSourceType, string> = { salary: 'Salaire', bonus: 'Prime', freelance: 'Freelance', business: 'Activité secondaire', additional: 'Revenu complémentaire', exceptional: 'Revenu exceptionnel', reimbursement: 'Remboursement de frais' };
export const GOAL_KINDS: Record<GoalKind, string> = { standard: 'Projet', emergency: "Réserve d'urgence", family: 'Soutien familial' };
export const GOAL_STATUSES: Record<GoalStatus, string> = { active: 'En cours', paused: 'En pause', completed: 'Terminé', cancelled: 'Annulé' };
export const LOAN_TYPES: Record<LoanType, string> = { bank: 'Crédit bancaire', personal: 'Prêt personnel', installment: 'Achat en plusieurs fois', family: 'Famille', friend: 'Ami', advance: 'Avance', other: 'Autre' };
export const PAYMENT_FREQUENCIES: Record<PaymentFrequency, string> = { once: 'En une fois', weekly: 'Chaque semaine', monthly: 'Chaque mois', quarterly: 'Chaque trimestre', yearly: 'Chaque année' };
export const RULE_TYPES: Record<RuleType, string> = { income: 'Revenu', expense: 'Dépense', transfer: 'Transfert', loan_payment: 'Remboursement', goal_contribution: "Versement à un objectif", daret_payment: 'Cotisation de daret', daret_payout: 'Cagnotte de daret' };

/** Choix proposés pour prévenir avant une échéance. */
export const REMINDERS: [string, string][] = [['', 'Pas de rappel'], ['0', 'Le jour même'], ['1', 'La veille et le jour même'], ['2', '2 jours avant et le jour même'], ['3', '3 jours avant et le jour même'], ['7', '1 semaine avant et le jour même']];

const UNITS: Record<Exclude<RuleFrequency, 'once'>, [string, string, string]> = {
  daily: ['Chaque jour', 'jours', 'Tous'], weekly: ['Chaque semaine', 'semaines', 'Toutes'], monthly: ['Chaque mois', 'mois', 'Tous'], yearly: ['Chaque année', 'ans', 'Tous'],
};
export function frequencyLabel(r: Pick<RecurringRule, 'frequency' | 'interval_count'>): string {
  if (r.frequency === 'once') return 'Une seule fois';
  const [single, plural, all] = UNITS[r.frequency];
  return r.interval_count === 1 ? single : `${all} les ${r.interval_count} ${plural}`;
}
