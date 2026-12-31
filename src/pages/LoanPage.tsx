import { Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AmountField, Badge, Button, Chip, ConfirmSheet, Empty, FormSheet, IconButton, Page, Progress, Section, SelectField, TextField, useAmount } from '../components/ui';
import { LoanSheet } from '../features/loans/LoanSheet';
import { useAction, useData, useFormat } from '../hooks/useData';
import { addMonths } from '../lib/dates';
import { isPending, loanRemaining, occurrences, splitInstallment } from '../lib/finance';
import { LOAN_TYPES, PAYMENT_FREQUENCIES } from '../lib/labels';
import { formatPercent, percent } from '../lib/money';
import * as api from '../services/api';
import type { Cents, Loan, LoanPayment } from '../types/domain';

function PaymentSheet({ loan, remaining, onClose }: { loan: Loan; remaining: Cents; onClose: () => void }) {
  const data = useData();
  const { money } = useFormat();
  const { run, busy } = useAction();
  const split = loan.installment_amount && loan.payment_frequency === 'monthly' ? splitInstallment(remaining, loan.installment_amount, loan.interest_rate, 'monthly', 1) : null;
  const principal = useAmount(split?.principal);
  const interest = useAmount(split?.interest || null);
  const fees = useAmount();
  const [date, setDate] = useState(data.today);
  const [note, setNote] = useState('');
  const accounts = data.accounts.filter((a) => !a.archived_at);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const zero = (a: { text: string; cents: number | null }) => (a.text.trim() === '' ? 0 : a.cents);
  const [p, i, f] = [zero(principal), zero(interest), zero(fees)];
  const total = (p ?? 0) + (i ?? 0) + (f ?? 0);
  const valid = p !== null && i !== null && f !== null && p >= 0 && i >= 0 && f >= 0 && p <= remaining && total > 0 && accountId && date <= data.today && date >= loan.start_date;
  const owed = loan.direction === 'owed';
  const unit = data.settings.currency_label;
  return (
    <FormSheet title={owed ? 'Enregistrer un remboursement' : 'Enregistrer un encaissement'} submit={`${owed ? 'Rembourser' : 'Encaisser'} ${total > 0 ? money(total) : ''}`} busy={busy} disabled={!valid} onClose={onClose}
      onSubmit={async () => { if (await run(() => api.recordLoanPayment({ loanId: loan.id, date, principal: p!, interest: i!, fees: f!, accountId, note: note.trim() || null }), { refresh: 'loan_payments', done: p === remaining ? 'Crédit soldé' : 'Remboursement enregistré' })) onClose(); }}>
      <AmountField label="Capital" state={principal} large unit={unit} hint={p !== null && p > remaining ? `Il ne reste que ${money(remaining)}.` : `Restera ${money(remaining - (p ?? 0))}.`} />
      <Chip onClick={() => principal.setText(String(remaining / 100).replace('.', ','))}>Tout solder : {money(remaining)}</Chip>
      <div className="grid grid-cols-2 gap-3"><AmountField label="Intérêts" state={interest} unit={unit} /><AmountField label="Frais" state={fees} unit={unit} /></div>
      <p className="text-sm text-muted">{owed ? 'Seuls les intérêts et les frais comptent comme dépenses. Le capital réduit ta dette.' : 'Seuls les intérêts et les frais comptent comme revenus. Le capital te revient.'}</p>
      <SelectField label={owed ? 'Payé depuis' : 'Reçu sur'} value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField>
      <TextField label="Date" type="date" min={loan.start_date} max={data.today} value={date} onChange={(e) => setDate(e.target.value)} />
      <TextField label="Note (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
    </FormSheet>
  );
}

function AdjustSheet({ loan, remaining, onClose }: { loan: Loan; remaining: Cents; onClose: () => void }) {
  const data = useData();
  const { run, busy } = useAction();
  const next = useAmount(remaining);
  const [note, setNote] = useState('');
  return (
    <FormSheet title="Corriger le capital restant" submit="Corriger" busy={busy} onClose={onClose} disabled={next.cents === null || next.cents < 0 || next.cents === remaining}
      onSubmit={async () => { if (await run(() => api.adjustLoan(loan.id, data.today, next.cents!, note.trim() || null), { refresh: 'loan_payments', done: 'Capital corrigé' })) onClose(); }}>
      <p className="text-muted">Pour une remise, un abandon ou une erreur de départ. Aucun compte ne bouge et rien n'est compté comme dépense ou revenu, mais ton patrimoine change.</p>
      <AmountField label="Capital restant réel" state={next} large unit={data.settings.currency_label} />
      <TextField label="Raison (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
    </FormSheet>
  );
}

export default function LoanPage() {
  const { id } = useParams();
  const data = useData();
  const { money, date } = useFormat();
  const { run, busy } = useAction();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<'pay' | 'adjust' | 'edit' | 'delete' | null>(null);
  const [removing, setRemoving] = useState<LoanPayment | null>(null);
  const loan = data.loans.find((l) => l.id === id);
  const upcoming = useMemo(() => occurrences(data, '0001-01-01', addMonths(data.today, 12)).filter((o) => o.rule.loan_id === id && isPending(o)).slice(0, 4), [data, id]);
  if (!loan) return <Page title="Introuvable" back="/dettes"><p className="text-muted">Cet élément a peut-être été supprimé.</p></Page>;

  const remaining = loanRemaining(loan, data.loanPayments);
  const payments = data.loanPayments.filter((p) => p.loan_id === loan.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const cost = payments.reduce((s, p) => s + p.interest + p.fees, 0);
  const paid = percent(loan.initial_principal - remaining, loan.initial_principal) ?? 0;
  const owed = loan.direction === 'owed';
  const facts: [string, string][] = [
    [owed ? 'Créancier' : 'Débiteur', loan.counterparty], ['Type', LOAN_TYPES[loan.loan_type]], ["Montant d'origine", money(loan.initial_principal)], ['Depuis le', date(loan.start_date)],
    ...(loan.due_date ? [['À solder avant le', date(loan.due_date)] as [string, string]] : []),
    ...(loan.installment_amount ? [['Échéance', `${money(loan.installment_amount)}, ${PAYMENT_FREQUENCIES[loan.payment_frequency ?? 'monthly'].toLowerCase()}`] as [string, string]] : []),
    ...(loan.interest_rate !== null ? [['Taux annuel', formatPercent(loan.interest_rate)] as [string, string]] : []),
    [owed ? 'Intérêts et frais payés' : 'Intérêts et frais reçus', money(cost)],
  ];
  return (
    <Page title={loan.name} back="/dettes" action={<IconButton label="Modifier" onClick={() => setSheet('edit')}><Pencil className="size-5" /></IconButton>}>
      <p className="text-muted">{owed ? 'Il reste à rembourser' : 'On te doit encore'}</p>
      <p className="text-4xl font-bold tracking-tight">{money(remaining)}</p>
      <div className="mt-3 mb-2"><Progress value={paid} tone={remaining === 0 ? 'good' : 'savings'} label="Part remboursée" /></div>
      <p className="text-sm text-muted">{formatPercent(paid)} du capital remboursé.</p>
      {loan.status === 'closed' ? <p className="mt-3"><Badge tone="good">Soldé</Badge></p> : <div className="mt-5 flex flex-wrap gap-3"><Button onClick={() => setSheet('pay')}>{owed ? 'Rembourser' : 'Encaisser'}</Button><Button variant="secondary" onClick={() => setSheet('adjust')}>Corriger le restant</Button></div>}
      {upcoming.length > 0 && <Section title="Prochaines échéances"><ul className="divided">{upcoming.map((o) => <li key={o.due} className="flex justify-between py-3"><span>{date(o.date)}{o.status === 'late' && <span className="ml-2 text-sm text-warn">à confirmer</span>}</span><span className="text-right font-semibold">{money(o.amount)}{o.interest > 0 && <span className="block text-sm font-normal text-muted">dont {money(o.interest)} d'intérêts estimés</span>}</span></li>)}</ul></Section>}
      <Section title="Détail"><dl className="divided">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-3"><dt>{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl></Section>
      <Section title="Historique">
        {payments.length === 0 ? <Empty title="Aucun remboursement" /> : <ul className="divided">{payments.map((p) => (
          <li key={p.id} className="flex min-h-14 items-center gap-3 py-1">
            <span className="flex-1">{date(p.date)}<span className="block text-sm text-muted">{p.kind === 'adjustment' ? 'Correction du capital' : [`${money(p.principal)} de capital`, p.interest && `${money(p.interest)} d'intérêts`, p.fees && `${money(p.fees)} de frais`].filter(Boolean).join(', ')}{p.note && `. ${p.note}`}</span></span>
            <span className="font-semibold">{money(p.kind === 'adjustment' ? -p.principal : p.principal + p.interest + p.fees, { sign: p.kind === 'adjustment' })}</span>
            <IconButton label={`Supprimer la ligne du ${date(p.date)}`} onClick={() => setRemoving(p)}><Trash2 className="size-5" /></IconButton>
          </li>))}</ul>}
      </Section>
      {loan.notes && <Section title="Notes"><p className="max-w-prose whitespace-pre-wrap">{loan.notes}</p></Section>}
      <Section title="Supprimer"><p className="mb-3 text-muted">Pour une erreur de saisie. Un crédit remboursé se garde : il passe seul en « Soldé ».</p><Button variant="danger" onClick={() => setSheet('delete')}>Supprimer</Button></Section>

      {sheet === 'pay' && <PaymentSheet loan={loan} remaining={remaining} onClose={() => setSheet(null)} />}
      {sheet === 'adjust' && <AdjustSheet loan={loan} remaining={remaining} onClose={() => setSheet(null)} />}
      {sheet === 'edit' && <LoanSheet loan={loan} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <ConfirmSheet title={`Supprimer « ${loan.name} » ?`} confirm="Supprimer" busy={busy} onClose={() => setSheet(null)} onConfirm={async () => { if (await run(() => api.remove('loans', loan.id), { refresh: 'loans', done: 'Supprimé' })) navigate('/dettes', { replace: true }); }}><p>Les {payments.length} remboursements et toutes les opérations liées seront effacés, et les soldes de tes comptes recalculés. Cette suppression est définitive.</p></ConfirmSheet>}
      {removing && <ConfirmSheet title="Supprimer cette ligne ?" confirm="Supprimer" busy={busy} onClose={() => setRemoving(null)} onConfirm={async () => { if (await run(() => api.remove('loan_payments', removing.id), { refresh: 'loan_payments', done: 'Ligne supprimée' })) setRemoving(null); }}><p>Le capital restant et le solde du compte reviendront à leur valeur d'avant.</p></ConfirmSheet>}
    </Page>
  );
}
