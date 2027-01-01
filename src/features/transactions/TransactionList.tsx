import { ArrowLeftRight, HandCoins, TriangleAlert, UsersRound } from 'lucide-react';
import { useMemo } from 'react';
import { CategoryMark } from '../../components/Icon';
import { useData, useFormat } from '../../hooks/useData';
import { useQuickAdd } from '../../hooks/useQuickAdd';
import { TYPE_LABELS } from '../../lib/csv';
import { dayLabel } from '../../lib/dates';
import { accountEffect } from '../../lib/finance';
import type { Transaction } from '../../types/domain';

export function TransactionRow({ t, accountId }: { t: Transaction; accountId?: string }) {
  const data = useData();
  const { money } = useFormat();
  const open = useQuickAdd();
  const category = data.categories.find((c) => c.id === t.category_id);
  const name = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? '';
  const isDaret = t.daret_id !== null;
  const isLoan = !['income', 'expense', 'transfer'].includes(t.type);
  const title = t.description || category?.name || TYPE_LABELS[t.type];
  const where = t.type === 'transfer' ? `${name(t.account_id)} vers ${name(t.to_account_id)}` : t.account_id ? name(t.account_id) : 'Payé à crédit';
  const what = isLoan ? TYPE_LABELS[t.type] : t.description ? category?.name : null;
  const effect = t.type === 'transfer' ? (accountId ? (t.to_account_id === accountId ? t.amount : -t.amount) : null) : t.account_id ? accountEffect(t) : -t.amount;
  return (
    <button type="button" className="row-link w-[calc(100%+1.5rem)]" onClick={() => open({ transaction: t })}>
      {t.type === 'transfer' || isLoan
        ? <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-muted">{isDaret ? <UsersRound className="size-5" /> : isLoan ? <HandCoins className="size-5" /> : <ArrowLeftRight className="size-5" />}</span>
        : <CategoryMark icon={category?.icon ?? 'tag'} color={category?.color ?? '#7d7c9e'} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-sm text-muted">{what ? `${what}, ${where}` : where}</span>
        {t.is_unexpected && <span className="flex items-center gap-1 text-sm text-warn"><TriangleAlert className="size-3.5" aria-hidden />Imprévu</span>}
      </span>
      <span className={`shrink-0 font-semibold whitespace-nowrap ${effect !== null && effect > 0 ? 'text-good' : ''}`}>{effect === null ? money(t.amount) : money(effect, { sign: true })}</span>
    </button>
  );
}

/** Opérations groupées par jour, avec le total dépensé ce jour-là. */
export function TransactionList({ transactions, accountId }: { transactions: Transaction[]; accountId?: string }) {
  const { today } = useData();
  const { money } = useFormat();
  const days = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of transactions) map.set(t.date, [...(map.get(t.date) ?? []), t]);
    return [...map].sort(([a], [b]) => (a < b ? 1 : -1));
  }, [transactions]);
  return (
    <div className="space-y-5">
      {days.map(([day, list]) => {
        const spent = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
        return (
          <section key={day} aria-label={dayLabel(day)}>
            <h2 className="flex justify-between border-b pb-1.5 text-sm text-muted"><span className="first-letter:uppercase">{day === today ? "Aujourd'hui" : dayLabel(day)}{day.slice(0, 4) !== today.slice(0, 4) && ` ${day.slice(0, 4)}`}</span>{!accountId && spent > 0 && <span>{money(spent)} dépensés</span>}</h2>
            {list.map((t) => <TransactionRow key={t.id} t={t} accountId={accountId} />)}
          </section>
        );
      })}
    </div>
  );
}
