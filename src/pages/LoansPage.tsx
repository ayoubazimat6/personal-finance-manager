import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Empty, Page, Progress, RowLink, Section } from '../components/ui';
import { LoanSheet } from '../features/loans/LoanSheet';
import { useData, useFormat } from '../hooks/useData';
import { loanRemaining, situation } from '../lib/finance';
import { LOAN_TYPES } from '../lib/labels';
import { percent } from '../lib/money';
import type { Loan, LoanDirection } from '../types/domain';

export default function LoansPage() {
  const data = useData();
  const { money, date } = useFormat();
  const [creating, setCreating] = useState<LoanDirection | null>(null);
  const s = useMemo(() => situation(data), [data]);
  const of = (d: LoanDirection) => data.loans.filter((l) => l.direction === d && l.status === 'active');
  const closed = data.loans.filter((l) => l.status === 'closed');

  const row = (l: Loan) => {
    const remaining = loanRemaining(l, data.loanPayments);
    const paid = percent(l.initial_principal - remaining, l.initial_principal) ?? 0;
    return (
      <Link key={l.id} to={`/dettes/${l.id}`} className="row-link items-start py-4">
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3"><span className="truncate font-medium">{l.name}</span><span className="font-semibold whitespace-nowrap">{money(remaining)}</span></span>
          <span className="block text-sm text-muted">{l.counterparty}, {LOAN_TYPES[l.loan_type].toLowerCase()}</span>
          {l.status === 'active' ? <><span className="my-2 block"><Progress value={paid} tone="savings" label={`Part remboursée de ${l.name}`} /></span>
            <span className="flex flex-wrap justify-between gap-x-3 text-sm text-muted"><span>{money(l.initial_principal - remaining, { round: true })} remboursés sur {money(l.initial_principal, { round: true })}</span>{l.due_date && (l.due_date < data.today ? <Badge tone="bad">Échue le {date(l.due_date)}</Badge> : <span>Avant le {date(l.due_date)}</span>)}</span></> : <Badge tone="good">Soldé</Badge>}
        </span>
      </Link>
    );
  };
  const section = (d: LoanDirection, title: string, total: number, empty: string) => (
    <Section title={title} action={<Button variant="ghost" onClick={() => setCreating(d)}><Plus className="size-5" aria-hidden />Ajouter</Button>}>
      <p className="mb-2 text-3xl font-bold tracking-tight">{money(total)}</p>
      {(d === 'owed' ? s.daretsOwed : s.daretsReceivable) > 0 && <RowLink to="/darets" title="Darets" detail={d === 'owed' ? 'Cotisations restantes après ta cagnotte' : 'Versé avant ton tour'} end={<span className="font-semibold">{money(d === 'owed' ? s.daretsOwed : s.daretsReceivable)}</span>} />}
      {of(d).length ? <div className="divided">{of(d).map(row)}</div> : <p className="text-muted">{empty}</p>}
    </Section>
  );
  return (
    <Page title="Dettes et prêts">
      {data.loans.length === 0 && <div className="mb-8"><Empty title="Rien à suivre pour l'instant">Emprunter n'est pas gagner, prêter n'est pas dépenser : ces sommes sont suivies à part et ne faussent ni tes revenus, ni tes dépenses.</Empty></div>}
      {section('owed', 'Je dois', s.owed, 'Crédit bancaire, prêt entre proches, achat en plusieurs fois.')}
      {section('receivable', 'On me doit', s.receivable, 'Argent prêté à la famille ou à des amis, avances.')}
      {closed.length > 0 && <Section title="Soldés"><div className="divided">{closed.map(row)}</div></Section>}
      {creating && <LoanSheet direction={creating} onClose={() => setCreating(null)} />}
    </Page>
  );
}
