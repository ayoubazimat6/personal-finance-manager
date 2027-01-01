import { Bell, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, cx, Empty, IconButton, Page, Section } from '../components/ui';
import { OccurrenceSheet } from '../features/calendar/OccurrenceSheet';
import { RuleSheet } from '../features/calendar/RuleSheet';
import { ReminderInvite } from '../features/reminders/Reminders';
import { useData, useFormat } from '../hooks/useData';
import { addDays, addMonths, dayLabel, dayShort, endOfMonth, monthLabel, monthOf, weekday } from '../lib/dates';
import { isPending, monthlyEquivalent, occurrences, pendingUntil, type Occurrence } from '../lib/finance';
import { frequencyLabel, REMINDERS, RULE_TYPES } from '../lib/labels';
import type { RecurringRule } from '../types/domain';

interface Deadline { date: string; text: string; to: string }

export default function CalendarPage() {
  const data = useData();
  const { money } = useFormat();
  const [month, setMonth] = useState(monthOf(data.today));
  const [day, setDay] = useState<string | null>(null);
  const [open, setOpen] = useState<Occurrence | null>(null);
  const [rule, setRule] = useState<RecurringRule | 'new' | null>(null);
  const navigate = useNavigate();
  // Une opération unique déjà confirmée ou annulée n'est plus à l'ordre du jour.
  const rules = data.rules.filter((r) => r.frequency !== 'once' || !data.occurrences.some((o) => o.recurring_id === r.id && o.status !== 'modified'));
  const fixed = data.rules.filter((r) => r.active && (r.type === 'expense' || r.type === 'daret_payment') && (!r.end_date || r.end_date >= data.today)).reduce((s, r) => s + monthlyEquivalent(r), 0);
  const end = endOfMonth(month);
  const list = useMemo(() => occurrences(data, month, end), [data, month, end]);
  const late = useMemo(() => pendingUntil(data, addDays(data.today, -1)), [data]);

  const deadlines = useMemo<Deadline[]>(() => [
    ...data.goals.filter((g) => g.status === 'active' && g.target_date).map((g) => ({ date: g.target_date!, text: `Date cible de « ${g.name} »`, to: `/objectifs/${g.id}` })),
    ...data.loans.filter((l) => l.status === 'active' && l.due_date).map((l) => ({ date: l.due_date!, text: l.direction === 'owed' ? `« ${l.name} » à solder` : `${l.counterparty} doit te rembourser`, to: `/dettes/${l.id}` })),
    ...(data.budgets.length ? [{ date: end, text: 'Fin des budgets du mois', to: '/budgets' }] : []),
  ].filter((d) => d.date >= month && d.date <= end), [data, month, end]);

  const incoming = (o: Occurrence) => o.rule.type === 'income' || o.rule.type === 'daret_payout' || (o.rule.type === 'loan_payment' && data.loans.find((l) => l.id === o.rule.loan_id)?.direction === 'receivable');
  const outgoing = (o: Occurrence) => o.rule.type === 'expense' || o.rule.type === 'daret_payment' || (o.rule.type === 'loan_payment' && !incoming(o));
  const total = (f: (o: Occurrence) => boolean) => list.filter((o) => isPending(o) && f(o)).reduce((s, o) => s + o.amount, 0);

  const days: string[] = [];
  for (let d = addDays(month, -weekday(month)); d <= end || weekday(d) !== 0; d = addDays(d, 1)) days.push(d);
  const shown = day ? list.filter((o) => o.date === day) : list;
  const shownDeadlines = day ? deadlines.filter((d) => d.date === day) : deadlines;
  const change = (by: number) => { setMonth(addMonths(month, by)); setDay(null); };

  const row = (o: Occurrence) => (
    <button key={`${o.rule.id}${o.due}`} type="button" onClick={() => setOpen(o)} className={cx('row-link w-[calc(100%+1.5rem)]', o.status === 'skipped' && 'opacity-60')}>
      <span className="w-16 shrink-0 text-sm text-muted">{dayShort(o.date)}</span>
      <span className="min-w-0 flex-1"><span className={cx('block truncate font-medium', o.status === 'skipped' && 'line-through')}>{o.rule.name}</span><span className="block text-sm text-muted">{RULE_TYPES[o.rule.type]}</span></span>
      <span className="text-right"><span className="block font-semibold whitespace-nowrap">{money(incoming(o) ? o.amount : outgoing(o) ? -o.amount : o.amount, { sign: incoming(o) })}</span>
        {o.status === 'late' ? <Badge tone="warn">À confirmer</Badge> : o.status === 'confirmed' ? <Badge tone="good">Fait</Badge> : o.status === 'skipped' ? <Badge tone="neutral">Annulé</Badge> : <Badge tone="neutral">Prévu</Badge>}</span>
    </button>
  );

  return (
    <Page title="Calendrier" action={<Button onClick={() => setRule('new')} disabled={data.accounts.length === 0}><Plus className="size-5" aria-hidden />Planifier</Button>}>
      {data.rules.length > 0 && <ReminderInvite />}
      {late.length > 0 && <Section title={late.length === 1 ? 'Une échéance à confirmer' : `${late.length} échéances à confirmer`}><p className="text-muted">Rien n'est enregistré tant que tu ne confirmes pas.</p><div className="divided mb-10">{late.slice(0, 8).map(row)}</div></Section>}
      <div className="grid gap-10 lg:grid-cols-[22rem_1fr]">
        <div>
          <div className="mb-3 flex items-center justify-between"><IconButton label="Mois précédent" onClick={() => change(-1)}><ChevronLeft className="size-5" /></IconButton><h2 className="font-semibold first-letter:uppercase" aria-live="polite">{monthLabel(month)}</h2><IconButton label="Mois suivant" onClick={() => change(1)}><ChevronRight className="size-5" /></IconButton></div>
          <div className="grid grid-cols-7 text-center text-sm text-muted" aria-hidden>{['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((d) => <span key={d} className="py-1">{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-y-1">
            {days.map((d) => {
              const items = list.filter((o) => o.date === d && o.status !== 'skipped');
              const marks = [items.some(incoming) && 'var(--income)', items.some(outgoing) && 'var(--expense)', items.some((o) => !incoming(o) && !outgoing(o)) && 'var(--savings)', deadlines.some((x) => x.date === d) && 'var(--goal)'].filter(Boolean) as string[];
              return (
                <button key={d} type="button" disabled={d < month || d > end} aria-pressed={day === d} aria-label={`${dayLabel(d)}${items.length ? `, ${items.length} opération${items.length > 1 ? 's' : ''}` : ''}`} onClick={() => setDay(day === d ? null : d)}
                  className={cx('flex h-12 flex-col items-center justify-center rounded-lg disabled:opacity-0', day === d ? 'bg-accent-soft' : 'hover:bg-sunken', d === data.today && 'font-bold text-accent')}>
                  <span>{Number(d.slice(8))}</span><span className="flex h-1.5 gap-0.5">{marks.map((c) => <span key={c} className="size-1.5 rounded-full" style={{ background: c }} />)}</span>
                </button>
              );
            })}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">{[['Entrée', 'var(--income)'], ['Sortie', 'var(--expense)'], ['Transfert', 'var(--savings)'], ['Date limite', 'var(--goal)']].map(([l, c]) => <li key={l} className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ background: c }} />{l}</li>)}</ul>
        </div>
        <div>
          <dl className="mb-4 grid grid-cols-2 border-y py-3"><div><dt className="text-sm text-muted">Encore à recevoir</dt><dd className="text-xl font-semibold">{money(total(incoming))}</dd></div><div><dt className="text-sm text-muted">Encore à payer</dt><dd className="text-xl font-semibold">{money(total(outgoing))}</dd></div></dl>
          <h2 className="text-lg font-semibold first-letter:uppercase">{day ? dayLabel(day) : 'Tout le mois'}</h2>
          <div className="divided">{shown.map(row)}{shownDeadlines.map((d) => <Link key={d.text} to={d.to} className="row-link"><span className="w-16 shrink-0 text-sm text-muted">{dayShort(d.date)}</span><span className="flex-1 font-medium">{d.text}</span></Link>)}</div>
          {shown.length + shownDeadlines.length === 0 && (data.rules.length === 0 ? <Empty title="Rien de planifié">Salaire, loyer, internet, crédit : planifie-les une fois, l'application anticipe ton solde.</Empty> : <p className="py-4 text-muted">Rien de prévu.</p>)}
        </div>
      </div>
      {rules.length > 0 && <Section title="Opérations planifiées">{fixed > 0 && <p className="mb-2 text-muted">Charges fixes et darets : environ <strong className="font-semibold text-ink">{money(fixed, { round: true })}</strong> par mois.</p>}<ul className="divided">{rules.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)).map((r) => <li key={r.id}><button type="button" className="row-link w-[calc(100%+1.5rem)]" onClick={() => (r.daret_id ? navigate(`/darets/${r.daret_id}`) : setRule(r))}><span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.name}</span><span className="block text-sm text-muted">{frequencyLabel(r)}{!r.active && ', en pause'}</span>{r.active && r.reminder_days !== null && <span className="flex items-center gap-1.5 text-sm text-muted"><Bell className="size-3.5" aria-hidden />{REMINDERS.find(([k]) => k === String(r.reminder_days))?.[1] ?? `${r.reminder_days} jours avant`}</span>}</span><span className="font-semibold">{money(r.amount)}</span></button></li>)}</ul></Section>}
      {open && <OccurrenceSheet occurrence={open} onClose={() => setOpen(null)} />}
      {rule && <RuleSheet rule={rule === 'new' ? undefined : rule} preset={{ start_date: day && day >= data.today ? day : undefined }} onClose={() => setRule(null)} />}
    </Page>
  );
}
