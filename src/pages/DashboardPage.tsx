import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Chart, SplitBar } from '../components/charts';
import { Icon } from '../components/Icon';
import { PeriodFilter, usePeriod } from '../components/PeriodFilter';
import { Badge, Button, Empty, Page, Progress, Section } from '../components/ui';
import { AccountSheet } from '../features/accounts/AccountSheet';
import { CategoryBars } from '../features/analytics/CategoryBars';
import { OccurrenceSheet } from '../features/calendar/OccurrenceSheet';
import { Insights } from '../features/dashboard/Insights';
import { useData, useFormat } from '../hooks/useData';
import { useQuickAdd } from '../hooks/useQuickAdd';
import { addDays, addMonths, dayShort, monthLabel, monthName, monthOf, monthShort, monthsIn } from '../lib/dates';
import { baseline, byCategory, change, comparablePeriod, flows, goalsProgress, monthBudget, monthEnd, monthlyFlows, pendingUntil, situation, type Occurrence } from '../lib/finance';
import { formatPercent, percent } from '../lib/money';

interface Kpi { label: string; value: string; detail?: string; how: string; to: string }

export default function DashboardPage() {
  const data = useData();
  const { money } = useFormat();
  const add = useQuickAdd();
  const period = usePeriod();
  const [explain, setExplain] = useState(false);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<Occurrence | null>(null);

  const s = useMemo(() => situation(data), [data]);
  const end = useMemo(() => monthEnd(data), [data]);
  const base = useMemo(() => baseline(data), [data]);
  const goals = useMemo(() => goalsProgress(data).filter((g) => g.goal.status === 'active' || g.goal.status === 'paused'), [data]);
  const budget = useMemo(() => monthBudget(data, data.today), [data]);
  const upcoming = useMemo(() => pendingUntil(data, addDays(data.today, 14)).slice(0, 5), [data]);
  const now = useMemo(() => flows(data, period.period), [data, period.period]);
  const before = useMemo(() => comparablePeriod(data, period.period), [data, period.period]);
  const previous = useMemo(() => before && flows(data, before), [data, before]);
  const categories = useMemo(() => byCategory(data, period.period), [data, period.period]);
  const oldCategories = useMemo(() => (before ? byCategory(data, before) : undefined), [data, before]);

  if (data.accounts.length === 0) return <Welcome onCreate={() => setCreating(true)} creating={creating} onClose={() => setCreating(false)} />;

  // Une seule colonne ne montre aucune évolution : on élargit aux 6 derniers mois.
  const wide = monthsIn(period.period).length < 3;
  const chartPeriod = wide ? { from: addMonths(monthOf(period.period.to), -5), to: period.period.to } : period.period;
  const rows = monthlyFlows(data, chartPeriod).map((m) => ({ label: monthShort(m.month), full: monthLabel(m.month), income: m.income, expenses: m.expenses }));

  const compare = (current: number, old?: number) => { const c = old === undefined ? null : change(current, old); return c === null ? undefined : c === 0 ? 'Comme la période précédente' : `${formatPercent(Math.abs(c))} de ${c > 0 ? 'plus' : 'moins'} que la période précédente`; };
  const target = goals.reduce((sum, g) => sum + g.goal.target_amount, 0);
  const allocated = goals.reduce((sum, g) => sum + Math.min(g.allocated, g.goal.target_amount), 0);

  const flowKpis: Kpi[] = [
    { label: 'Revenus', value: money(now.income), detail: compare(now.income, previous?.income), how: "Somme des revenus reçus. L'argent emprunté, les transferts et le capital qu'on te rend n'en font pas partie.", to: '/revenus' },
    { label: 'Dépenses', value: money(now.expenses), detail: compare(now.expenses, previous?.expenses), how: "Somme des dépenses, intérêts et frais compris. Transferts, épargne, prêts et capital remboursé n'en font pas partie.", to: '/analyses' },
    { label: 'Épargne', value: money(now.saved), how: 'Revenus − dépenses sur la période.', to: '/analyses?vue=epargne' },
    { label: "Taux d'épargne", value: formatPercent(now.savingsRate), detail: now.savingsRate === null ? 'Aucun revenu sur la période' : `Objectif : ${data.settings.savings_rate_target} %`, how: 'Épargne ÷ revenus.', to: '/analyses?vue=epargne' },
  ];
  const stateKpis: Kpi[] = [
    { label: 'Patrimoine net', value: money(s.netWorth), how: "Tous tes comptes − ce que tu dois + ce qu'on te doit.", to: '/analyses?vue=patrimoine' },
    { label: 'Reste du budget', value: budget.remaining === null ? 'Aucun budget' : money(budget.remaining), detail: budget.planned === null ? undefined : `Sur ${money(budget.planned, { round: true })} ce mois-ci`, how: 'Budget du mois − dépenses du mois. Sans budget global, somme des budgets de catégories.', to: '/budgets' },
    { label: 'Je dois', value: money(s.owed), detail: s.daretsOwed > 0 ? `Dont darets : ${money(s.daretsOwed, { round: true })}` : undefined, how: 'Capital restant de toutes tes dettes, hors intérêts futurs, et cotisations restantes des darets déjà reçues.', to: '/dettes' },
    { label: 'On me doit', value: money(s.receivable), detail: s.daretsReceivable > 0 ? `Dont darets : ${money(s.daretsReceivable, { round: true })}` : undefined, how: "Capital que d'autres doivent encore te rendre.", to: '/dettes' },
    { label: 'Objectifs', value: target ? formatPercent(percent(allocated, target)) : 'Aucun objectif', detail: target ? `${money(allocated, { round: true })} sur ${money(target, { round: true })}` : undefined, how: 'Montants réservés ÷ montants visés, objectifs en cours.', to: '/objectifs' },
    { label: 'Solde total', value: money(s.total), how: "Tout l'argent de tes comptes, épargne comprise.", to: '/comptes' },
  ];
  const grid = (list: Kpi[], three = false) => (
    <ul className={`grid grid-cols-2 border-t ${three ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
      {list.map((k) => (
        <li key={k.label} className={`border-b odd:border-r lg:border-r ${three ? 'lg:[&:nth-child(3n)]:border-r-0' : 'lg:[&:nth-child(4n)]:border-r-0'}`}><Link to={k.to} className="block h-full px-3 py-3 hover:bg-sunken"><span className="block text-sm text-muted">{k.label}</span><span className="block text-xl font-semibold wrap-break-word">{k.value}</span>{k.detail && <span className="block text-sm text-muted">{k.detail}</span>}{explain && <span className="mt-1 block text-sm">{k.how}</span>}</Link></li>
      ))}
    </ul>
  );

  return (
    <Page title="Tableau de bord">
      <section aria-label="Argent disponible">
        <p className="text-muted">Disponible maintenant</p>
        <p className={`text-5xl font-bold tracking-tight wrap-break-word ${s.available < 0 ? 'text-bad' : ''}`}>{money(s.available)}</p>
        <div className="mt-5">
          <SplitBar label={`Répartition de ${money(s.total)}`} parts={[
            { label: 'Disponible', value: s.available, text: money(s.available), color: 'var(--income)', detail: 'Banque et espèces' },
            { label: 'Réservé aux objectifs', value: s.reserved, text: money(s.reserved), color: 'var(--goal)', detail: s.reservedOnCurrent > 0 ? `Dont ${money(s.reservedOnCurrent, { round: true })} sur tes comptes courants` : 'À ne pas dépenser' },
            { label: 'Épargne libre', value: s.freeSavings, text: money(s.freeSavings), color: 'var(--savings)', detail: 'Sans objectif' },
          ]} />
        </div>
        <p className="mt-5 max-w-prose rounded-lg bg-sunken p-3">
          {base.sufficient || data.rules.length > 0
            ? <>Fin de mois estimée : <strong>{money(end.available, { round: true })}</strong> disponibles. {end.safeToSave > 0 ? <>Tu peux mettre de côté jusqu'à <strong>{money(end.safeToSave, { round: true })}</strong> sans passer sous zéro d'ici fin {monthName(addMonths(data.today, 1))}.</> : 'Mieux vaut ne rien mettre de côté de plus pour le moment.'} <Link to="/analyses?vue=previsions" className="font-medium text-accent underline underline-offset-4">Voir le calcul</Link></>
            : "L'estimation de fin de mois apparaîtra après deux semaines d'opérations, ou dès que tu planifies ton salaire et tes charges."}
        </p>
      </section>

      <Section title="À savoir" className="mt-8"><Insights /></Section>

      {upcoming.length > 0 && (
        <Section title="Les 14 prochains jours" action={<Link to="/calendrier" className="inline-flex min-h-10 items-center font-medium text-accent">Calendrier</Link>}>
          <div className="divided">{upcoming.map((o) => <button type="button" key={o.rule.id + o.due} onClick={() => setOpen(o)} className="row-link w-[calc(100%+1.5rem)]"><span className="w-14 shrink-0 text-sm text-muted">{dayShort(o.date)}</span><span className="min-w-0 flex-1 truncate font-medium">{o.rule.name}</span>{o.status === 'late' && <Badge tone="warn">À confirmer</Badge>}<span className="font-semibold whitespace-nowrap">{money(o.amount)}</span></button>)}</div>
        </Section>
      )}

      <Section title="Mes chiffres" action={<Button variant="ghost" aria-pressed={explain} onClick={() => setExplain(!explain)}>{explain ? 'Masquer les définitions' : 'Que veulent-ils dire ?'}</Button>}>
        {grid(stateKpis, true)}
      </Section>

      <Section title="Sur la période" className="mt-10" action={<Link to="/releves" className="inline-flex min-h-10 items-center font-medium text-accent">Relevé en PDF</Link>}>
        <PeriodFilter value={period} />
        {grid(flowKpis)}
        <div className="mt-10 grid gap-10 lg:grid-cols-2">
          <Chart title={wide ? 'Revenus et dépenses, 6 mois' : 'Revenus et dépenses'} kind="bars" rows={rows} series={[{ key: 'income', label: 'Revenus', color: 'var(--income)' }, { key: 'expenses', label: 'Dépenses', color: 'var(--expense)' }]} format={money} />
          <section aria-label="Où va mon argent"><h3 className="mb-2 flex min-h-10 items-center font-semibold">Où va mon argent</h3>{categories.length ? <CategoryBars totals={categories} previous={oldCategories} limit={5} /> : <Empty title="Aucune dépense sur cette période" action={<Button onClick={() => add()}>Ajouter une dépense</Button>} />}</section>
        </div>
      </Section>

      {goals.length > 0 && (
        <Section title="Objectifs" action={<Link to="/objectifs" className="inline-flex min-h-10 items-center font-medium text-accent">Tous</Link>}>
          <div className="divided">{goals.slice(0, 3).map((g) => <Link key={g.goal.id} to={`/objectifs/${g.goal.id}`} className="row-link"><span className="text-accent"><Icon name={g.goal.icon} /></span><span className="min-w-0 flex-1"><span className="flex justify-between gap-3"><span className="truncate font-medium">{g.goal.name}</span><span className="font-semibold">{formatPercent(g.pct)}</span></span><span className="mt-1.5 block"><Progress value={g.pct} tone="goal" label={g.goal.name} /></span></span><ChevronRight className="size-5 text-muted" aria-hidden /></Link>)}</div>
        </Section>
      )}
      {open && <OccurrenceSheet occurrence={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}

function Welcome({ onCreate, creating, onClose }: { onCreate: () => void; creating: boolean; onClose: () => void }) {
  const steps = [
    ['Tes comptes', 'Banque, espèces, épargne, avec leur solde actuel.'],
    ['Ton salaire et tes charges fixes', 'Planifie-les une fois : le solde de fin de mois se calcule tout seul.'],
    ['Tes dépenses, au fil des jours', 'Montant, catégorie, terminé.'],
  ];
  return (
    <Page title="Bienvenue">
      <p className="max-w-prose text-lg">Pour savoir combien tu as vraiment, il faut un point de départ.</p>
      <ol className="mt-6 mb-8 divided max-w-prose">{steps.map(([t, d], i) => <li key={t} className="flex gap-4 py-4"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft font-semibold">{i + 1}</span><span><span className="block font-semibold">{t}</span><span className="text-muted">{d}</span></span></li>)}</ol>
      <Button onClick={onCreate}>Créer mon premier compte</Button>
      {creating && <AccountSheet onClose={onClose} />}
    </Page>
  );
}
