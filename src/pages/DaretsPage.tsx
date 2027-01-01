import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Empty, Page, Progress, Section } from '../components/ui';
import { DaretSheet } from '../features/darets/DaretSheet';
import { ReminderInvite } from '../features/reminders/Reminders';
import { useData, useFormat } from '../hooks/useData';
import { daretViews, situation, type DaretView } from '../lib/finance';

export default function DaretsPage() {
  const data = useData();
  const { money, date } = useFormat();
  const [creating, setCreating] = useState(false);
  const views = useMemo(() => daretViews(data), [data]);
  const s = useMemo(() => situation(data), [data]);
  const noAccount = data.accounts.length === 0;

  const row = (v: DaretView) => (
    <Link key={v.daret.id} to={`/darets/${v.daret.id}`} className="row-link items-start py-4">
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3"><span className="truncate font-medium">{v.daret.name}</span><span className="font-semibold whitespace-nowrap">{money(v.daret.contribution)}</span></span>
        <span className="my-2 block"><Progress value={(v.paidRounds / v.daret.members) * 100} tone={v.done ? 'good' : 'savings'} label={`Tours payés de ${v.daret.name}`} /></span>
        <span className="flex flex-wrap justify-between gap-x-3 text-sm text-muted"><span>{v.paidRounds} {v.paidRounds > 1 ? 'tours payés' : 'tour payé'} sur {v.daret.members}</span><span>Cagnotte {money(v.pot, { round: true })}</span></span>
        <span className="flex flex-wrap justify-between gap-x-3 text-sm">
          {v.done ? <Badge tone="good">Terminée</Badge> : v.next?.state === 'late' ? <Badge tone="warn">Cotisation du {date(v.next.date)} à confirmer</Badge> : v.next ? <span className="text-muted">Prochaine cotisation le {date(v.next.date)}</span> : <span />}
          {v.payout.received ? <Badge tone="good">Cagnotte reçue</Badge> : <span className="text-muted">{v.payout.date ? `Mon tour : ${date(v.payout.date)}` : 'Tour pas encore connu'}</span>}
        </span>
      </span>
    </Link>
  );

  return (
    <Page title="Darets" action={<Button onClick={() => setCreating(true)} disabled={noAccount}><Plus className="size-5" aria-hidden />Nouvelle daret</Button>}>
      {views.length === 0 ? (
        <Empty title="Aucune daret" action={noAccount ? <Link to="/comptes" className="font-semibold text-accent underline underline-offset-4">Créer d'abord un compte</Link> : <Button onClick={() => setCreating(true)}>Ajouter ma daret</Button>}>Une cotisation, un nombre de personnes, ton tour : l'application suit ce que tu as versé, ce que tu reçois et ce qu'il te reste à payer. Ce n'est compté ni comme une dépense, ni comme un revenu.</Empty>
      ) : (
        <>
          <ReminderInvite />
          <dl className="mb-8 grid grid-cols-2 border-y py-3">
            <div><dt className="text-sm text-muted">Le groupe me doit</dt><dd className="text-xl font-semibold">{money(s.daretsReceivable)}</dd></div>
            <div><dt className="text-sm text-muted">Je dois encore cotiser</dt><dd className="text-xl font-semibold">{money(s.daretsOwed)}</dd><dd className="text-sm text-muted">Sur des cagnottes déjà reçues</dd></div>
          </dl>
          {views.some((v) => !v.done) && <Section title="En cours"><div className="divided">{views.filter((v) => !v.done).map(row)}</div></Section>}
          {views.some((v) => v.done) && <Section title="Terminées"><div className="divided">{views.filter((v) => v.done).map(row)}</div></Section>}
        </>
      )}
      {creating && <DaretSheet onClose={() => setCreating(false)} />}
    </Page>
  );
}
