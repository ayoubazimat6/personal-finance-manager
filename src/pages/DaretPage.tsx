import { Check, Clock, HandCoins, Pencil, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Badge, Button, ConfirmSheet, cx, IconButton, Page, Progress, Section } from '../components/ui';
import { OccurrenceSheet } from '../features/calendar/OccurrenceSheet';
import { DaretSheet } from '../features/darets/DaretSheet';
import { TransactionList } from '../features/transactions/TransactionList';
import { useAction, useData, useFormat } from '../hooks/useData';
import { daretView, type Occurrence } from '../lib/finance';
import { frequencyLabel } from '../lib/labels';
import * as api from '../services/api';

export default function DaretPage() {
  const { id } = useParams();
  const data = useData();
  const { money, date } = useFormat();
  const { run, busy } = useAction();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<'edit' | 'delete' | null>(null);
  const [open, setOpen] = useState<Occurrence | null>(null);
  const daret = data.darets.find((d) => d.id === id);
  const v = useMemo(() => (daret ? daretView(data, daret) : null), [data, daret]);
  if (!daret || !v) return <Page title="Daret introuvable" back="/darets"><p className="text-muted">Elle a peut-être été supprimée.</p></Page>;

  const transactions = data.transactions.filter((t) => t.daret_id === daret.id);
  const facts: [string, string, string?][] = [
    ['Ma cotisation', `${money(daret.contribution)}, ${frequencyLabel(daret).toLowerCase()}`], ['Cagnotte', money(v.pot), `${daret.members} personnes × ${money(daret.contribution)}`],
    ['Mon tour', daret.my_turn ? `Tour ${daret.my_turn}${v.payout.date ? `, ${date(v.payout.date)}` : ''}` : 'Pas encore connu'],
    ['Déjà versé', money(v.paid)], ['Déjà reçu', money(v.received)], ['Reste à cotiser', money(v.remainingToPay)], ['Fin de la daret', date(v.rounds.at(-1)!.date)],
  ];
  const payout = v.payout.occurrence;

  return (
    <Page title={daret.name} back="/darets" action={<IconButton label="Modifier la daret" onClick={() => setSheet('edit')}><Pencil className="size-5" /></IconButton>}>
      <p className="text-muted">{v.done ? 'Daret terminée' : v.position > 0 ? 'Le groupe te doit' : v.position < 0 ? 'Tu dois encore cotiser' : 'Situation équilibrée'}</p>
      <p className="text-4xl font-bold tracking-tight">{money(Math.abs(v.position))}</p>
      <div className="mt-3 mb-2"><Progress value={(v.paidRounds / daret.members) * 100} tone={v.done ? 'good' : 'savings'} label="Tours payés" /></div>
      <p className="text-sm text-muted">{v.paidRounds} {v.paidRounds > 1 ? 'tours payés' : 'tour payé'} sur {daret.members}.{v.position < 0 && v.remainingToPay > 0 && " Tu as déjà reçu la cagnotte : continue à cotiser jusqu'au dernier tour."}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        {v.next?.occurrence && <Button onClick={() => setOpen(v.next!.occurrence)}>J'ai payé le tour {v.next.number}</Button>}
        {payout && <Button variant="secondary" onClick={() => setOpen(payout)}>J'ai reçu la cagnotte</Button>}
        {!daret.my_turn && <Button variant="secondary" onClick={() => setSheet('edit')}>Indiquer mon tour</Button>}
      </div>

      <Section title="Les tours" className="mt-8">
        <ol className="divided">
          {v.rounds.map((r) => (
            <li key={r.number}>
              <button type="button" disabled={!r.occurrence || r.state === 'paid'} onClick={() => setOpen(r.occurrence)} className={cx('row-link w-[calc(100%+1.5rem)] disabled:cursor-default', r.mine && 'bg-accent-soft')}>
                <span aria-hidden className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold', r.state === 'paid' ? 'bg-good-mark/20 text-good' : 'bg-sunken text-muted')}>{r.state === 'paid' ? <Check className="size-4" /> : r.number}</span>
                <span className="min-w-0 flex-1"><span className="block font-medium">Tour {r.number}</span><span className="block text-sm text-muted">{date(r.date)}</span>{r.mine && <span className="flex items-center gap-1.5 text-sm font-medium"><HandCoins className="size-4" aria-hidden />{v.payout.received ? 'Cagnotte reçue' : 'Ton tour'} : {money(v.pot)}</span>}</span>
                {r.state === 'paid' ? <Badge tone="good">Payé</Badge> : r.state === 'late' ? <Badge tone="warn" icon={<TriangleAlert className="size-4" aria-hidden />}>À confirmer</Badge> : <Badge tone="neutral" icon={<Clock className="size-4" aria-hidden />}>{money(r.occurrence?.amount ?? daret.contribution)}</Badge>}
              </button>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Détail"><dl className="divided">{facts.map(([k, value, hint]) => <div key={k} className="flex justify-between gap-4 py-3"><dt>{k}{hint && <span className="block text-sm text-muted">{hint}</span>}</dt><dd className="text-right font-semibold">{value}</dd></div>)}</dl></Section>
      {transactions.length > 0 && <Section title="Opérations"><TransactionList transactions={transactions} /></Section>}
      {daret.notes && <Section title="Notes"><p className="max-w-prose whitespace-pre-wrap">{daret.notes}</p></Section>}
      <Section title="Supprimer"><p className="mb-3 text-muted">Pour une erreur de saisie. Une daret finie se garde : elle passe seule en « Terminées ».</p><Button variant="danger" onClick={() => setSheet('delete')}>Supprimer</Button></Section>

      {sheet === 'edit' && <DaretSheet view={v} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <ConfirmSheet title={`Supprimer « ${daret.name} » ?`} confirm="Supprimer" busy={busy} onClose={() => setSheet(null)} onConfirm={async () => { if (await run(() => api.remove('darets', daret.id), { refresh: 'darets', done: 'Daret supprimée' })) navigate('/darets', { replace: true }); }}><p>Ses cotisations et sa cagnotte enregistrées seront effacées, et les soldes de tes comptes recalculés. Cette suppression est définitive.</p></ConfirmSheet>}
      {open && <OccurrenceSheet occurrence={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
