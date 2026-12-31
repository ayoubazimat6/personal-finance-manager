import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { CategoryMark } from '../../components/Icon';
import { cx } from '../../components/ui';
import { useFormat } from '../../hooks/useData';
import type { CategoryTotal } from '../../lib/finance';
import { formatPercent } from '../../lib/money';

/** Classement des dépenses. Une seule couleur : la longueur porte l'information. Chaque ligne s'ouvre sur ses sous-catégories. */
export function CategoryBars({ totals, previous, limit = 8, color = 'var(--expense)' }: { totals: CategoryTotal[]; previous?: CategoryTotal[]; limit?: number; color?: string }) {
  const { money } = useFormat();
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...totals.map((t) => t.amount));
  const old = new Map(previous?.map((p) => [p.id, p.amount]));
  const bar = (amount: number, of: number, faded = false) => <span className="mt-1.5 block h-2" aria-hidden><span className="block h-full rounded-r" style={{ width: `${Math.max(0.5, (amount / of) * 100)}%`, background: color, opacity: faded ? 0.55 : 1 }} /></span>;
  const shown = all ? totals : totals.slice(0, limit);
  return (
    <>
      <ul>
        {shown.map((t) => {
          const key = t.id ?? 'none';
          const expanded = open === key;
          const diff = previous ? t.amount - (old.get(t.id) ?? 0) : null;
          return (
            <li key={key}>
              <button type="button" disabled={t.children.length === 0} aria-expanded={t.children.length ? expanded : undefined} onClick={() => setOpen(expanded ? null : key)} className="row-link w-[calc(100%+1.5rem)]">
                <CategoryMark icon={t.category?.icon ?? 'tag'} color={t.category?.color ?? '#7d7c9e'} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3"><span className="truncate font-medium">{t.name}</span><span className="font-semibold whitespace-nowrap">{money(t.amount)}</span></span>
                  {bar(t.amount, max)}
                  <span className="mt-1 flex justify-between gap-3 text-sm text-muted"><span>{formatPercent(t.share)}</span>{diff !== null && diff !== 0 && <span>{money(Math.abs(diff), { round: true })} de {diff > 0 ? 'plus' : 'moins'}</span>}</span>
                </span>
                <ChevronDown className={cx('size-5 shrink-0 text-muted transition-transform', expanded && 'rotate-180', !t.children.length && 'opacity-0')} aria-hidden />
              </button>
              {expanded && <ul className="mb-3 ml-13 space-y-3 pr-8">{t.children.map((c) => <li key={c.name}><span className="flex justify-between gap-3 text-[0.95rem]"><span className="truncate">{c.name}</span><span className="whitespace-nowrap">{money(c.amount)} <span className="text-muted">({formatPercent(c.share)})</span></span></span>{bar(c.amount, t.amount, true)}</li>)}</ul>}
            </li>
          );
        })}
      </ul>
      {previous && <p className="mt-1 text-sm text-muted">Écarts par rapport à la période précédente.</p>}
      {totals.length > limit && <button type="button" className="min-h-11 font-medium text-accent" onClick={() => setAll(!all)}>{all ? 'Réduire' : `Voir les ${totals.length} catégories`}</button>}
    </>
  );
}
