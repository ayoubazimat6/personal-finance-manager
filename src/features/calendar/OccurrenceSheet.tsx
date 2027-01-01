import { useState } from 'react';
import { Link } from 'react-router';
import { AmountField, Button, FormSheet, SelectField, Sheet, TextField, useAmount } from '../../components/ui';
import { useAction, useData, useFormat } from '../../hooks/useData';
import type { Occurrence } from '../../lib/finance';
import { RULE_TYPES } from '../../lib/labels';
import * as api from '../../services/api';
import { RuleSheet } from './RuleSheet';

/** Confirmer, corriger, reporter ou annuler une échéance. Rien ne devient réel sans cette confirmation. */
export function OccurrenceSheet({ occurrence: o, onClose }: { occurrence: Occurrence; onClose: () => void }) {
  const data = useData();
  const { money, date: fmt } = useFormat();
  const { run, busy } = useAction();
  const loan = data.loans.find((l) => l.id === o.rule.loan_id);
  const [mode, setMode] = useState<'confirm' | 'postpone' | 'rule'>('confirm');
  const amount = useAmount(o.amount);
  const interest = useAmount(o.interest);
  const fees = useAmount(0);
  const [date, setDate] = useState(o.date > data.today ? data.today : o.date);
  const [newDate, setNewDate] = useState(o.date);
  const [accountId, setAccountId] = useState(o.rule.account_id);
  const refresh = 'recurring_occurrences' as const;
  const close = (ok: boolean) => { if (ok) onClose(); };

  if (mode === 'rule') return <RuleSheet rule={o.rule} onClose={onClose} />;
  if (o.status === 'confirmed' || o.status === 'skipped') {
    return (
      <Sheet title={o.rule.name} onClose={onClose} footer={o.status === 'skipped' ? <Button wide busy={busy} onClick={async () => close(await run(() => api.resetOccurrence(o.rule.id, o.due), { refresh, done: 'Échéance rétablie' }))}>Rétablir cette échéance</Button> : undefined}>
        <p className="text-3xl font-semibold">{money(o.amount)}</p>
        <p className="mt-2 text-muted">{o.status === 'skipped' ? `Échéance du ${fmt(o.due)} annulée.` : `Échéance du ${fmt(o.due)} confirmée. Pour revenir en arrière, supprime l'opération correspondante.`}</p>
      </Sheet>
    );
  }
  if (mode === 'postpone') {
    return (
      <FormSheet title="Modifier cette échéance" submit="Enregistrer" busy={busy} onClose={() => setMode('confirm')} disabled={!newDate || !amount.cents || amount.cents <= 0} onSubmit={async () => close(await run(() => api.markOccurrence(o.rule.id, o.due, { status: 'modified', override_date: newDate, override_amount: amount.cents! }), { refresh, done: 'Échéance modifiée' }))}>
        <p className="text-muted">Seule cette échéance change. Elle reste prévue.</p>
        <AmountField label="Montant prévu" state={amount} unit={data.settings.currency_label} />
        <TextField label="Nouvelle date" type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
      </FormSheet>
    );
  }

  const i = interest.text.trim() ? interest.cents : 0, f = fees.text.trim() ? fees.cents : 0;
  const valid = Boolean(amount.cents && amount.cents > 0 && date && date <= data.today && i !== null && f !== null && i >= 0 && f >= 0 && i + f <= amount.cents);
  const incoming = o.rule.type === 'income' || o.rule.type === 'daret_payout' || loan?.direction === 'receivable';
  return (
    <FormSheet title={o.rule.name} submit={incoming ? "Oui, je l'ai reçu" : "Oui, c'est fait"} busy={busy} onClose={onClose} disabled={!valid}
      onSubmit={async () => close(await run(() => api.confirmOccurrence({ ruleId: o.rule.id, due: o.due, date, amount: amount.cents!, accountId, interest: loan ? i! : 0, fees: loan ? f! : 0 }), { refresh, done: 'Opération enregistrée' }))}>
      <p className="text-muted">{RULE_TYPES[o.rule.type]}, échéance du {fmt(o.date)}. Vérifie avant d'enregistrer l'opération réelle.</p>
      <AmountField label="Montant réel" state={amount} large unit={data.settings.currency_label} />
      {loan && (
        <div className="grid grid-cols-2 gap-3">
          <AmountField label="Dont intérêts" state={interest} unit={data.settings.currency_label} />
          <AmountField label="Dont frais" state={fees} unit={data.settings.currency_label} />
          <p className="col-span-2 text-sm text-muted">Le capital remboursé sera de {money(Math.max(0, (amount.cents ?? 0) - (i ?? 0) - (f ?? 0)))}. {loan.interest_rate ? "Les intérêts sont estimés à partir du taux : corrige-les avec ton échéancier." : ''}</p>
        </div>
      )}
      <TextField label="Date réelle" type="date" max={data.today} value={date} onChange={(e) => setDate(e.target.value)} />
      <SelectField label="Compte" value={accountId} onChange={(e) => setAccountId(e.target.value)}>{data.accounts.filter((a) => !a.archived_at).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField>
      <div className="grid gap-2 border-t pt-4 sm:grid-cols-3">
        <Button variant="secondary" onClick={() => setMode('postpone')}>Reporter</Button>
        {!o.rule.daret_id && <Button variant="secondary" disabled={busy} onClick={async () => close(await run(() => api.markOccurrence(o.rule.id, o.due, { status: 'skipped' }), { refresh, done: 'Échéance annulée' }))}>Annuler celle-ci</Button>}
        {o.rule.daret_id ? <Link to={`/darets/${o.rule.daret_id}`} onClick={onClose} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line-strong px-4 font-semibold hover:bg-sunken">Voir la daret</Link> : <Button variant="secondary" onClick={() => setMode('rule')}>Planification</Button>}
      </div>
    </FormSheet>
  );
}
