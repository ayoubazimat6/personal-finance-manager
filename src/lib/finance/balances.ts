import type { Account, Cents, Daret, FinanceData, IsoDate, Loan, LoanPayment, Transaction, TransactionType } from '../../types/domain';
import { addDays, addMonths, endOfMonth, monthOf } from '../dates';
import { sum } from '../money';

/** Effet d'une opération sur son compte principal. Un transfert sort d'ici et entre dans to_account_id. */
const ENTERS: ReadonlySet<TransactionType> = new Set(['income', 'debt_in', 'lend_in', 'daret_in']);
export const accountEffect = (t: Pick<Transaction, 'type' | 'amount' | 'account_id'>): Cents =>
  t.account_id === null ? 0 : ENTERS.has(t.type) ? t.amount : -t.amount;

/** Un compte de liquidités sert au quotidien ; les autres sont de l'épargne. */
export const isSavings = (a: Pick<Account, 'type'>): boolean => a.type === 'savings' || a.type === 'reserve';

/** Soldes de tous les comptes à une date donnée (incluse). Avant sa date d'ouverture, un compte vaut 0. */
export function accountBalances(data: Pick<FinanceData, 'accounts' | 'transactions'>, at?: IsoDate): Map<string, Cents> {
  const balances = new Map<string, Cents>();
  for (const a of data.accounts) balances.set(a.id, !at || a.opening_date <= at ? a.opening_balance : 0);
  for (const t of data.transactions) {
    if (at && t.date > at) continue;
    if (t.account_id) balances.set(t.account_id, (balances.get(t.account_id) ?? 0) + accountEffect(t));
    if (t.to_account_id) balances.set(t.to_account_id, (balances.get(t.to_account_id) ?? 0) + t.amount);
  }
  return balances;
}

/** Capital restant = capital au moment de l'enregistrement − capital remboursé (et ajustements). */
export function loanRemaining(loan: Loan, payments: LoanPayment[], at?: IsoDate): Cents {
  if (at && loan.start_date > at) return 0;
  return loan.opening_principal - sum(payments.filter((p) => p.loan_id === loan.id && (!at || p.date <= at)).map((p) => p.principal));
}

export const daretPot = (d: Pick<Daret, 'contribution' | 'members'>): Cents => d.contribution * d.members;

/** Versé − reçu. Positif : le groupe me doit ; négatif : il me reste à cotiser pour ce que j'ai déjà reçu. */
export function daretPosition(daret: Daret, transactions: Transaction[], at?: IsoDate): Cents {
  if (at && daret.start_date > at) return 0;
  const own = transactions.filter((t) => t.daret_id === daret.id && (!at || t.date <= at));
  return daret.contribution * daret.opening_rounds - (daret.opening_received ? daretPot(daret) : 0)
    + sum(own.map((t) => (t.type === 'daret_out' ? t.amount : -t.amount)));
}

export const goalAllocated = (data: Pick<FinanceData, 'allocations'>, goalId: string): Cents =>
  sum(data.allocations.filter((a) => a.goal_id === goalId).map((a) => a.amount));

export interface Situation {
  /** Tout l'argent sur les comptes. */
  total: Cents;
  /** Banque et espèces. */
  current: Cents;
  /** Comptes d'épargne et réserves. */
  savings: Cents;
  /** Réservé à des objectifs, où que soit l'argent. */
  reserved: Cents;
  /** Épargne qui n'est affectée à aucun objectif. */
  freeSavings: Cents;
  /** Argent réellement utilisable au quotidien. */
  available: Cents;
  /** Part réservée que l'épargne ne couvre pas et qui bloque donc de l'argent courant. */
  reservedOnCurrent: Cents;
  owed: Cents;
  receivable: Cents;
  /** Part des darets, déjà comprise dans « je dois » et « on me doit ». */
  daretsOwed: Cents;
  daretsReceivable: Cents;
  netWorth: Cents;
}

export function situation(data: FinanceData, at?: IsoDate): Situation {
  const balances = accountBalances(data, at);
  let current = 0;
  let savings = 0;
  for (const a of data.accounts) {
    const balance = balances.get(a.id) ?? 0;
    if (isSavings(a)) savings += balance;
    else current += balance;
  }
  const live = new Set(data.goals.filter((g) => g.status !== 'cancelled').map((g) => g.id));
  const reserved = sum(data.allocations.filter((a) => live.has(a.goal_id) && (!at || a.date <= at)).map((a) => a.amount));
  // L'argent réservé est pris d'abord sur l'épargne, puis sur l'argent courant : jamais déduit deux fois.
  const reservedOnSavings = Math.min(reserved, Math.max(0, savings));
  const reservedOnCurrent = reserved - reservedOnSavings;
  const positions = data.darets.map((d) => daretPosition(d, data.transactions, at));
  const daretsReceivable = sum(positions.filter((p) => p > 0));
  const daretsOwed = -sum(positions.filter((p) => p < 0)) || 0;
  const owed = daretsOwed + sum(data.loans.filter((l) => l.direction === 'owed').map((l) => loanRemaining(l, data.loanPayments, at)));
  const receivable = daretsReceivable + sum(data.loans.filter((l) => l.direction === 'receivable').map((l) => loanRemaining(l, data.loanPayments, at)));
  const total = current + savings;
  return {
    total, current, savings, reserved, reservedOnCurrent, owed, receivable, daretsOwed, daretsReceivable,
    freeSavings: savings - reservedOnSavings,
    available: current - reservedOnCurrent,
    netWorth: total - owed + receivable,
  };
}

export interface HistoryPoint { month: IsoDate; netWorth: Cents; owed: Cents; receivable: Cents; total: Cents; savings: Cents }

/** Date à partir de laquelle les données décrivent quelque chose. */
export function firstDate(data: FinanceData): IsoDate {
  return [...data.accounts.map((a) => a.opening_date), ...data.transactions.map((t) => t.date)].reduce((a, b) => (a < b ? a : b), data.today);
}

/** Situation à la fin de chaque mois (aujourd'hui pour le mois en cours). */
export function history(data: FinanceData, from: IsoDate, to: IsoDate): HistoryPoint[] {
  const start = monthOf(firstDate(data)) > monthOf(from) ? monthOf(firstDate(data)) : monthOf(from);
  const points: HistoryPoint[] = [];
  for (let m = start; m <= to && m <= data.today; m = addMonths(m, 1)) {
    const end = endOfMonth(m) < data.today ? endOfMonth(m) : data.today;
    const s = situation(data, end);
    points.push({ month: m, netWorth: s.netWorth, owed: s.owed, receivable: s.receivable, total: s.total, savings: s.savings });
  }
  return points;
}

export const dayBefore = (d: IsoDate): IsoDate => addDays(d, -1);
