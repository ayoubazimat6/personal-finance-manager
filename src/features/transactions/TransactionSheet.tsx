import { Trash2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CategoryList, CategoryQuickPick } from '../../components/CategoryPicker';
import { AmountField, Button, Chip, ConfirmSheet, IconButton, Segmented, SelectField, Sheet, Switch, TextArea, TextField, useAmount } from '../../components/ui';
import { useAction, useData, useFormat } from '../../hooks/useData';
import { addDays } from '../../lib/dates';
import { isSavings } from '../../lib/finance';
import * as api from '../../services/api';
import type { Transaction } from '../../types/domain';

export type EntryType = 'expense' | 'income' | 'transfer';
export interface EntryPreset { type?: EntryType; accountId?: string; sourceId?: string; categoryId?: string }

const TITLES: Record<EntryType, string> = { expense: 'Ajouter une dépense', income: 'Ajouter un revenu', transfer: 'Faire un transfert' };
const DONE: Record<EntryType, string> = { expense: 'Dépense ajoutée', income: 'Revenu ajouté', transfer: 'Transfert enregistré' };

/** Saisie rapide et modification. Une date future crée une opération prévue, jamais une opération réelle. */
export function TransactionSheet({ transaction, preset = {}, onClose }: { transaction?: Transaction; preset?: EntryPreset; onClose: () => void }) {
  const data = useData();
  const { money } = useFormat();
  const { run, busy } = useAction();
  const formId = useId();
  const accounts = data.accounts.filter((a) => !a.archived_at || a.id === transaction?.account_id || a.id === transaction?.to_account_id);
  const lastUsed = useMemo(() => data.transactions.find((t) => t.type === 'expense' && t.account_id && accounts.some((a) => a.id === t.account_id && !a.archived_at))?.account_id, [data.transactions, accounts]);
  const defaultAccount = preset.accountId ?? lastUsed ?? (accounts.find((a) => !isSavings(a)) ?? accounts[0])?.id ?? '';

  const [type, setType] = useState<EntryType>((transaction?.type as EntryType) ?? preset.type ?? 'expense');
  const amount = useAmount(transaction?.amount);
  const [categoryId, setCategoryId] = useState<string | null>(transaction?.category_id ?? preset.categoryId ?? null);
  const [date, setDate] = useState(transaction?.date ?? data.today);
  const [accountId, setAccountId] = useState(transaction?.account_id ?? defaultAccount);
  const [toAccountId, setToAccountId] = useState(transaction?.to_account_id ?? accounts.find((a) => a.id !== accountId && isSavings(a))?.id ?? accounts.find((a) => a.id !== accountId)?.id ?? '');
  const [sourceId, setSourceId] = useState(transaction?.income_source_id ?? preset.sourceId ?? '');
  const [description, setDescription] = useState(transaction?.description ?? '');
  const [note, setNote] = useState(transaction?.note ?? '');
  const [unexpected, setUnexpected] = useState(transaction?.is_unexpected ?? false);
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loan = transaction?.loan_id ? data.loans.find((l) => l.id === transaction.loan_id) : null;
  const daret = transaction?.daret_id ? data.darets.find((d) => d.id === transaction.daret_id) : null;
  const goalLink = transaction && data.allocations.find((a) => a.transaction_id === transaction.id);
  const future = date > data.today;
  const valid = Boolean(amount.cents && amount.cents > 0 && date && accountId && (type !== 'transfer' || (toAccountId && toAccountId !== accountId)));

  const changeType = (t: EntryType) => { setType(t); setCategoryId(null); };

  async function submit() {
    if (!valid) return;
    const common = { amount: amount.cents!, account_id: accountId, to_account_id: type === 'transfer' ? toAccountId : null, category_id: type === 'transfer' ? null : categoryId, income_source_id: type === 'income' ? sourceId || null : null };
    const label = description.trim() || data.categories.find((c) => c.id === categoryId)?.name || (type === 'transfer' ? 'Transfert' : type === 'income' ? 'Revenu' : 'Dépense');
    const ok = future && !transaction
      ? await run(() => api.save('recurring_transactions', { ...common, type, name: label, frequency: 'once', interval_count: 1, start_date: date }), { refresh: 'recurring_transactions', done: 'Opération planifiée. Tu la confirmeras le moment venu.' })
      : await run(() => api.save('transactions', { ...(transaction && { id: transaction.id }), ...common, type, date, description: description.trim() || null, note: note.trim() || null, is_unexpected: type === 'expense' && unexpected }), { refresh: 'transactions', done: transaction ? 'Modification enregistrée' : DONE[type] });
    if (ok) onClose();
  }

  if (accounts.length === 0) {
    return <Sheet title="Ajouter une opération" onClose={onClose}><p className="mb-4">Crée d'abord un compte : banque ou espèces. Chaque opération y est rattachée.</p><Link to="/comptes" onClick={onClose} className="font-semibold text-accent underline underline-offset-4">Créer mon premier compte</Link></Sheet>;
  }
  if (loan && transaction) {
    return (
      <Sheet title={transaction.description ?? loan.name} onClose={onClose}>
        <p className="text-3xl font-semibold">{money(transaction.amount)}</p>
        <p className="mt-3 max-w-prose text-muted">Cette opération fait partie de « {loan.name} ». Elle se gère depuis ce crédit, pour que le capital restant soit toujours juste.</p>
        <Link to={`/dettes/${loan.id}`} onClick={onClose} className="mt-4 inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4">Ouvrir {loan.name}</Link>
      </Sheet>
    );
  }
  if (daret && transaction && !deleting) {
    return (
      <Sheet title={transaction.description ?? daret.name} onClose={onClose} footer={<Button variant="danger" wide onClick={() => setDeleting(true)}>Supprimer cette opération</Button>}>
        <p className="text-3xl font-semibold">{money(transaction.amount)}</p>
        <p className="mt-3 max-w-prose text-muted">{transaction.type === 'daret_in' ? 'Cagnotte reçue' : 'Cotisation versée'} pour « {daret.name} ». En la supprimant, l'échéance redevient « à confirmer ».</p>
        <Link to={`/darets/${daret.id}`} onClick={onClose} className="mt-4 inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4">Ouvrir la daret</Link>
      </Sheet>
    );
  }
  if (deleting && transaction) {
    return (
      <ConfirmSheet title="Supprimer cette opération ?" confirm="Supprimer" busy={busy} onClose={() => setDeleting(false)}
        onConfirm={async () => { if (await run(() => api.remove('transactions', transaction.id), { refresh: 'transactions', done: 'Opération supprimée' })) onClose(); }}>
        <p>{money(transaction.amount)} : les soldes seront recalculés. {goalLink && "Le versement à l'objectif lié sera aussi annulé. "}{transaction.recurring_id && "L'échéance redeviendra « à confirmer ». "}Cette suppression est définitive.</p>
      </ConfirmSheet>
    );
  }
  if (picking && type !== 'transfer') {
    return <Sheet title="Choisir une catégorie" onClose={onClose} onBack={() => setPicking(false)}><CategoryList kind={type} value={categoryId} onChange={(id) => { setCategoryId(id); setPicking(false); }} /></Sheet>;
  }

  const options = accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>);
  return (
    <Sheet title={transaction ? "Modifier l'opération" : TITLES[type]} onClose={onClose}
      footer={<div className="flex gap-3">{transaction && <IconButton label="Supprimer" onClick={() => setDeleting(true)} className="border border-line-strong"><Trash2 className="size-5" /></IconButton>}<Button type="submit" form={formId} busy={busy} disabled={!valid || Boolean(goalLink)} className="flex-1">{transaction ? 'Enregistrer' : future ? 'Planifier' : 'Ajouter'}</Button></div>}>
      <form id={formId} className="space-y-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {!transaction && <Segmented label="Type d'opération" value={type} onChange={changeType} options={[{ value: 'expense', label: 'Dépense' }, { value: 'income', label: 'Revenu' }, { value: 'transfer', label: 'Transfert' }]} />}
        {goalLink && <p className="rounded-lg bg-sunken p-3 text-muted">Ce transfert alimente un objectif. Pour le corriger, supprime-le puis refais le versement.</p>}
        <AmountField label="Montant" state={amount} unit={data.settings.currency_label} large autoFocus={!transaction} />
        {type !== 'transfer' && <CategoryQuickPick kind={type} value={categoryId} onChange={(id) => setCategoryId(id === categoryId ? null : id)} onMore={() => setPicking(true)} />}
        {type === 'transfer' ? (
          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Depuis" value={accountId} onChange={(e) => setAccountId(e.target.value)}>{options}</SelectField>
            <SelectField label="Vers" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>{accounts.length < 2 && <option value="">Aucun autre compte</option>}{options}</SelectField>
            {accountId === toAccountId && <p className="col-span-2 text-sm text-bad">Choisis deux comptes différents.</p>}
          </div>
        ) : <SelectField label={type === 'income' ? 'Reçu sur' : 'Payé avec'} value={accountId} onChange={(e) => setAccountId(e.target.value)}>{options}</SelectField>}
        {type === 'income' && data.sources.length > 0 && (
          <SelectField label="Source" value={sourceId} onChange={(e) => setSourceId(e.target.value)}><option value="">Non précisée</option>{data.sources.filter((s) => !s.archived_at || s.id === sourceId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField>
        )}
        <div>
          <TextField label="Date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} hint={future ? (transaction ? 'Une opération réelle ne peut pas être dans le futur.' : "Date future : l'opération sera prévue, sans toucher à ton solde.") : undefined} />
          <div className="mt-2 flex gap-2"><Chip selected={date === data.today} onClick={() => setDate(data.today)}>Aujourd'hui</Chip><Chip selected={date === addDays(data.today, -1)} onClick={() => setDate(addDays(data.today, -1))}>Hier</Chip></div>
        </div>
        <TextField label="Description (facultatif)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} autoComplete="off" />
        {type === 'expense' && !transaction?.recurring_id && !future && <Switch label="Dépense imprévue" hint="Elle n'était pas dans ton plan du mois." checked={unexpected} onChange={setUnexpected} />}
        <details open={Boolean(note)}><summary className="min-h-10 py-2 font-medium text-accent">Ajouter une note</summary><TextArea label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} /></details>
      </form>
    </Sheet>
  );
}
