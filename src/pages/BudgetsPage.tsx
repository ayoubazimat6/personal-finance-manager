import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Info, Plus, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryMark } from '../components/Icon';
import { Badge, Button, Empty, IconButton, Page, Progress, Section, type Tone } from '../components/ui';
import { BudgetSheet } from '../features/budgets/BudgetSheet';
import { useData, useFormat } from '../hooks/useData';
import { addMonths, daysBetween, endOfMonth, monthLabel, monthOf } from '../lib/dates';
import { flows, monthBudget, type BudgetLine, type BudgetStatus } from '../lib/finance';
import { formatPercent } from '../lib/money';
import { monthPeriod } from '../lib/dates';

export const STATUS: Record<BudgetStatus, { label: string; tone: Tone; badge: 'good' | 'warn' | 'bad' | 'neutral'; icon: React.ReactNode }> = {
  ok: { label: 'Dans le budget', tone: 'accent', badge: 'good', icon: <CircleCheck className="size-4" aria-hidden /> },
  info: { label: 'À suivre', tone: 'accent', badge: 'neutral', icon: <Info className="size-4" aria-hidden /> },
  warning: { label: 'Bientôt atteint', tone: 'warn', badge: 'warn', icon: <TriangleAlert className="size-4" aria-hidden /> },
  reached: { label: 'Atteint', tone: 'warn', badge: 'warn', icon: <TriangleAlert className="size-4" aria-hidden /> },
  over: { label: 'Dépassé', tone: 'bad', badge: 'bad', icon: <CircleAlert className="size-4" aria-hidden /> },
};

export default function BudgetsPage() {
  const data = useData();
  const { money } = useFormat();
  const [month, setMonth] = useState(monthOf(data.today));
  const [editing, setEditing] = useState<{ categoryId: string | null } | 'new' | null>(null);
  const budget = useMemo(() => monthBudget(data, month), [data, month]);
  const total = useMemo(() => flows(data, monthPeriod(month)).expenses, [data, month]);
  const current = month === monthOf(data.today);
  const daysLeft = daysBetween(data.today, endOfMonth(data.today)) + 1;
  const parents = new Set(budget.lines.filter((l) => l.category && !l.category.parent_id).map((l) => l.category!.id));

  const row = (line: BudgetLine) => {
    const status = STATUS[line.status];
    const nested = line.category?.parent_id && parents.has(line.category.parent_id);
    return (
      <button key={line.category?.id ?? 'all'} type="button" onClick={() => setEditing({ categoryId: line.category?.id ?? null })} className={`row-link w-[calc(100%+1.5rem)] items-start ${nested ? 'pl-12' : ''}`}>
        {line.category && !nested && <CategoryMark icon={line.category.icon} color={line.category.color} />}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3"><span className="truncate font-medium">{line.category?.name ?? 'Toutes mes dépenses'}</span><span className="whitespace-nowrap"><strong className="font-semibold">{money(line.actual)}</strong> <span className="text-muted">sur {money(line.planned)}</span></span></span>
          <span className="my-2 block"><Progress value={line.pct} tone={status.tone} label={`Budget ${line.category?.name ?? 'global'}`} /></span>
          <span className="flex flex-wrap items-center justify-between gap-x-3 text-sm"><Badge tone={status.badge} icon={status.icon}>{status.label}, {formatPercent(line.pct)}</Badge><span className="text-muted">{line.remaining >= 0 ? `Reste ${money(line.remaining)}` : `${money(-line.remaining)} de trop`}</span></span>
          <span className="block text-sm text-muted">Mois précédent : {money(line.previous, { round: true })}{line.average !== null && `. Moyenne : ${money(line.average, { round: true })}`}</span>
        </span>
      </button>
    );
  };

  return (
    <Page title="Budgets" action={<Button onClick={() => setEditing('new')}><Plus className="size-5" aria-hidden />Nouveau budget</Button>}>
      <div className="mb-6 flex items-center justify-between rounded-xl bg-sunken p-1">
        <IconButton label="Mois précédent" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="size-5" /></IconButton>
        <p className="font-semibold first-letter:uppercase" aria-live="polite">{monthLabel(month)}</p>
        <IconButton label="Mois suivant" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="size-5" /></IconButton>
      </div>
      {budget.planned === null ? (
        <Empty title="Aucun budget pour ce mois" action={<Button onClick={() => setEditing('new')}>Définir mon budget</Button>}>
          Commence par un seul montant pour toutes tes dépenses. Tu pourras ensuite détailler les catégories qui comptent. Un budget se reporte automatiquement d'un mois à l'autre.
          {total > 0 && <> Ce mois-ci, tu as dépensé {money(total)}.</>}
        </Empty>
      ) : (
        <>
          <p className="text-muted">{budget.remaining! >= 0 ? 'Il te reste' : 'Tu as dépassé de'}</p>
          <p className={`text-4xl font-bold tracking-tight ${budget.remaining! < 0 ? 'text-bad' : ''}`}>{money(Math.abs(budget.remaining!))}</p>
          <p className="mt-1 mb-8 text-muted">
            {money(budget.spent)} dépensés sur {money(budget.planned)} prévus.
            {current && budget.remaining! > 0 && <> Soit {money(Math.floor(budget.remaining! / daysLeft), { round: true })} par jour jusqu'à la fin du mois.</>}
          </p>
          {budget.overall && <Section title="Budget global">{row(budget.overall)}</Section>}
          {budget.lines.length > 0 && <Section title="Par catégorie"><div className="divided">{budget.lines.map(row)}</div></Section>}
          {budget.overall && budget.lines.length === 0 && <p className="mt-6 text-muted">Ajoute un budget sur les catégories que tu veux surveiller de près.</p>}
        </>
      )}
      {editing && <BudgetSheet month={month} categoryId={editing === 'new' ? undefined : editing.categoryId} onClose={() => setEditing(null)} />}
    </Page>
  );
}
