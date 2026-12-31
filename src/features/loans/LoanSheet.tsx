import { useState } from 'react';
import { CategoryList } from '../../components/CategoryPicker';
import { AmountField, Button, FormSheet, Segmented, SelectField, Sheet, Switch, TextArea, TextField, useAmount } from '../../components/ui';
import { useAction, useData } from '../../hooks/useData';
import { addMonths } from '../../lib/dates';
import { LOAN_TYPES, PAYMENT_FREQUENCIES } from '../../lib/labels';
import { parseAmount } from '../../lib/money';
import * as api from '../../services/api';
import type { Loan, LoanDirection, LoanOrigin, LoanType, PaymentFrequency, RecurringRule } from '../../types/domain';

const RULE_FREQUENCY: Record<Exclude<PaymentFrequency, 'once'>, Pick<RecurringRule, 'frequency' | 'interval_count'>> = {
  weekly: { frequency: 'weekly', interval_count: 1 }, monthly: { frequency: 'monthly', interval_count: 1 }, quarterly: { frequency: 'monthly', interval_count: 3 }, yearly: { frequency: 'yearly', interval_count: 1 },
};
const TYPES: Record<LoanDirection, LoanType[]> = { owed: ['bank', 'personal', 'installment', 'family', 'friend', 'other'], receivable: ['family', 'friend', 'advance', 'other'] };

export function LoanSheet({ loan, direction: initial = 'owed', onClose }: { loan?: Loan; direction?: LoanDirection; onClose: () => void }) {
  const data = useData();
  const { run, busy } = useAction();
  const unit = data.settings.currency_label;
  const accounts = data.accounts.filter((a) => !a.archived_at);
  const [direction, setDirection] = useState<LoanDirection>(loan?.direction ?? initial);
  const [name, setName] = useState(loan?.name ?? '');
  const [counterparty, setCounterparty] = useState(loan?.counterparty ?? '');
  const [type, setType] = useState<LoanType>(loan?.loan_type ?? TYPES[initial][0]!);
  const [origin, setOrigin] = useState<LoanOrigin>(loan?.origin ?? 'cash');
  const principal = useAmount(loan?.initial_principal);
  const remaining = useAmount(null);
  const [rate, setRate] = useState(loan?.interest_rate != null ? String(loan.interest_rate).replace('.', ',') : '');
  const [start, setStart] = useState(loan?.start_date ?? data.today);
  const [due, setDue] = useState(loan?.due_date ?? '');
  const installment = useAmount(loan?.installment_amount);
  const [frequency, setFrequency] = useState<PaymentFrequency>(loan?.payment_frequency ?? 'monthly');
  const [plan, setPlan] = useState(true);
  const [firstDue, setFirstDue] = useState(addMonths(data.today, 1));
  const [notes, setNotes] = useState(loan?.notes ?? '');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const owed = direction === 'owed';
  const rateCents = rate.trim() === '' ? null : parseAmount(rate);
  const badRate = rate.trim() !== '' && (rateCents === null || rateCents < 0 || rateCents > 10_000);
  const left = remaining.text.trim() === '' ? principal.cents : remaining.cents;
  const tooMuch = origin === 'existing' && left !== null && principal.cents !== null && left > principal.cents;
  const installments = installment.text.trim() === '' ? null : installment.cents;
  const canPlan = !loan && frequency !== 'once' && installments !== null && installments > 0 && accounts.length > 0;
  const valid = Boolean(name.trim() && counterparty.trim() && principal.cents && principal.cents > 0 && start && start <= data.today && (!due || due >= start) && !badRate && !tooMuch && (loan || (left && left > 0)) && (installment.text.trim() === '' || (installments ?? 0) > 0) && (loan || origin !== 'cash' || accountId));

  const changeDirection = (d: LoanDirection) => { setDirection(d); setType(TYPES[d][0]!); if (d === 'receivable' && origin === 'purchase') setOrigin('cash'); };

  if (picking) return <Sheet title="Catégorie de l'achat" onClose={onClose} onBack={() => setPicking(false)}><CategoryList kind="expense" value={categoryId} onChange={(id) => { setCategoryId(id); setPicking(false); }} /></Sheet>;

  async function submit() {
    const common = { name: name.trim(), counterparty: counterparty.trim(), loan_type: type, interest_rate: rateCents === null ? null : rateCents / 100, due_date: due || null, installment_amount: installments, payment_frequency: frequency, notes: notes.trim() || null };
    const ok = loan
      ? await run(() => api.save('loans', { id: loan.id, ...common }), { refresh: 'loans', done: 'Modification enregistrée' })
      : await run(async () => {
          const id = await api.createLoan({ ...common, direction, origin, start_date: start, initial_principal: principal.cents!, opening_principal: origin === 'existing' ? left! : principal.cents! }, origin === 'cash' ? accountId : null, origin === 'purchase' ? categoryId : null);
          if (canPlan && plan) await api.save('recurring_transactions', { type: 'loan_payment', name: name.trim(), amount: installments!, account_id: accountId, loan_id: id, start_date: firstDue, ...RULE_FREQUENCY[frequency] });
        }, { refresh: 'loans', done: owed ? 'Dette enregistrée' : 'Prêt enregistré' });
    if (ok) onClose();
  }

  return (
    <FormSheet title={loan ? 'Modifier' : owed ? 'Argent que je dois' : "Argent qu'on me doit"} submit="Enregistrer" onClose={onClose} busy={busy} disabled={!valid} onSubmit={() => void submit()}>
      {!loan && <Segmented label="Sens" value={direction} onChange={changeDirection} options={[{ value: 'owed', label: 'Je dois' }, { value: 'receivable', label: 'On me doit' }]} />}
      <TextField label="Nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={owed ? 'Crédit voiture' : 'Prêt à Karim'} required />
      <TextField label={owed ? 'À qui ?' : 'Qui te doit cet argent ?'} value={counterparty} onChange={(e) => setCounterparty(e.target.value)} maxLength={80} required />
      <SelectField label="Type" value={type} onChange={(e) => { const t = e.target.value as LoanType; setType(t); if (!loan && t === 'installment') setOrigin('purchase'); }}>{TYPES[direction].map((t) => <option key={t} value={t}>{LOAN_TYPES[t]}</option>)}</SelectField>
      {!loan && (
        <>
          <SelectField label="D'où vient cette somme ?" value={origin} onChange={(e) => setOrigin(e.target.value as LoanOrigin)}
            hint={origin === 'cash' ? (owed ? "L'argent s'ajoute au compte. Ce n'est pas un revenu." : "L'argent sort du compte. Ce n'est pas une dépense.") : origin === 'purchase' ? "L'achat compte comme dépense aujourd'hui. Les remboursements ne seront pas comptés une seconde fois." : 'Aucun compte ne bouge : la situation existait avant ton suivi.'}>
            <option value="cash">{owed ? "J'ai reçu l'argent sur un compte" : "J'ai donné l'argent depuis un compte"}</option>
            {owed && <option value="purchase">C'est un achat payé en plusieurs fois</option>}
            <option value="existing">{owed ? 'Dette déjà en cours' : 'Prêt déjà en cours'}</option>
          </SelectField>
          <AmountField label={origin === 'existing' ? "Montant d'origine" : 'Montant'} state={principal} unit={unit} />
          {origin === 'existing' && <AmountField label="Capital restant aujourd'hui" state={remaining} unit={unit} hint={tooMuch ? "Il ne peut pas dépasser le montant d'origine." : "Vide si rien n'a encore été remboursé."} />}
          {origin === 'purchase' && <div><p className="mb-1.5 text-[0.95rem] font-medium">Catégorie de l'achat</p><Button variant="secondary" wide onClick={() => setPicking(true)}>{data.categories.find((c) => c.id === categoryId)?.name ?? 'Choisir'}</Button></div>}
        </>
      )}
      {!loan && accounts.length > 0 && (origin === 'cash' || canPlan) && <SelectField label={origin === 'cash' ? 'Compte concerné' : 'Compte des échéances'} value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField>}
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Date de début" type="date" max={data.today} value={start} disabled={Boolean(loan)} onChange={(e) => setStart(e.target.value)} />
        <TextField label="À solder avant" type="date" min={start} value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      <SelectField label="Remboursement" value={frequency} onChange={(e) => setFrequency(e.target.value as PaymentFrequency)}>{Object.entries(PAYMENT_FREQUENCIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
      {frequency !== 'once' && (
        <div className="grid grid-cols-2 gap-3"><AmountField label="Échéance" state={installment} unit={unit} /><TextField label="Taux annuel (%)" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Aucun" error={badRate ? 'Entre 0 et 100.' : null} /></div>
      )}
      {canPlan && <><Switch label="Planifier les échéances" hint="Tu confirmeras chaque remboursement." checked={plan} onChange={setPlan} />{plan && <TextField label="Prochaine échéance" type="date" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />}</>}
      <TextArea label="Notes (facultatif)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={2} />
    </FormSheet>
  );
}
