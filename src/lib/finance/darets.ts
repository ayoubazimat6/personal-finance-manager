import type { Cents, Daret, FinanceData, IsoDate } from '../../types/domain';
import { sum } from '../money';
import { daretPosition, daretPot } from './balances';
import { dueDate, isPending, occurrences, type Occurrence } from './recurrence';

export interface DaretRound {
  number: number;
  date: IsoDate;
  state: 'paid' | 'late' | 'planned';
  /** C'est le tour où je reçois la cagnotte. */
  mine: boolean;
  occurrence: Occurrence | null;
}

export interface DaretView {
  daret: Daret;
  pot: Cents;
  rounds: DaretRound[];
  paidRounds: number;
  /** Versé, y compris avant le suivi. */
  paid: Cents;
  received: Cents;
  position: Cents;
  remainingToPay: Cents;
  next: DaretRound | null;
  payout: { date: IsoDate | null; received: boolean; occurrence: Occurrence | null };
  done: boolean;
}

export function daretView(data: FinanceData, daret: Daret): DaretView {
  const own = occurrences({ ...data, rules: data.rules.filter((r) => r.daret_id === daret.id) }, '0001-01-01', '9999-12-31');
  const payments = own.filter((o) => o.rule.type === 'daret_payment').sort((a, b) => (a.due < b.due ? -1 : 1));
  const payoutOccurrence = own.find((o) => o.rule.type === 'daret_payout') ?? null;
  const rounds: DaretRound[] = [];
  for (let n = 1; n <= daret.members; n++) {
    const occurrence = payments[n - 1 - daret.opening_rounds] ?? null;
    const before = n <= daret.opening_rounds;
    rounds.push({
      number: n, mine: n === daret.my_turn, occurrence: before ? null : occurrence,
      date: (!before && occurrence?.date) || dueDate(daret, n - 1),
      state: before || occurrence?.status === 'confirmed' ? 'paid' : occurrence?.status === 'late' ? 'late' : 'planned',
    });
  }
  const transactions = data.transactions.filter((t) => t.daret_id === daret.id);
  const receivedHere = sum(transactions.filter((t) => t.type === 'daret_in').map((t) => t.amount));
  const gotIt = daret.opening_received || receivedHere > 0;
  const pending = rounds.filter((r) => r.state !== 'paid');
  return {
    daret, pot: daretPot(daret), rounds,
    paidRounds: daret.members - pending.length,
    paid: daret.contribution * daret.opening_rounds + sum(transactions.filter((t) => t.type === 'daret_out').map((t) => t.amount)),
    received: receivedHere + (daret.opening_received ? daretPot(daret) : 0),
    position: daretPosition(daret, data.transactions),
    remainingToPay: sum(pending.map((r) => r.occurrence?.amount ?? daret.contribution)),
    next: pending[0] ?? null,
    payout: { received: gotIt, occurrence: payoutOccurrence && isPending(payoutOccurrence) ? payoutOccurrence : null, date: payoutOccurrence?.date ?? (daret.my_turn ? dueDate(daret, daret.my_turn - 1) : null) },
    done: pending.length === 0 && gotIt,
  };
}

/** En cours d'abord, par prochaine échéance ; terminées à la fin. */
export const daretViews = (data: FinanceData): DaretView[] =>
  data.darets.map((d) => daretView(data, d)).sort((a, b) => Number(a.done) - Number(b.done) || (a.next?.date ?? '9').localeCompare(b.next?.date ?? '9') || a.daret.name.localeCompare(b.daret.name, 'fr'));
