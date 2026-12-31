import { Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Chart } from '../components/charts';
import { Button, ConfirmSheet, Empty, IconButton, Page, Section } from '../components/ui';
import { AccountSheet } from '../features/accounts/AccountSheet';
import { TransactionList } from '../features/transactions/TransactionList';
import { useAction, useData, useFormat } from '../hooks/useData';
import { useQuickAdd } from '../hooks/useQuickAdd';
import { addDays, dayShort } from '../lib/dates';
import { accountBalances } from '../lib/finance';
import { ACCOUNT_TYPES } from '../lib/labels';
import * as api from '../services/api';

export default function AccountPage() {
  const { id } = useParams();
  const data = useData();
  const { money, date } = useFormat();
  const { run, busy } = useAction();
  const add = useQuickAdd();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [limit, setLimit] = useState(60);
  const account = data.accounts.find((a) => a.id === id);
  const list = useMemo(() => data.transactions.filter((t) => t.account_id === id || t.to_account_id === id), [data.transactions, id]);

  const rows = useMemo(() => {
    if (!account) return [];
    const from = account.opening_date > addDays(data.today, -90) ? account.opening_date : addDays(data.today, -90);
    // On part du solde à la première date puis on avance jour par jour.
    let balance = accountBalances({ accounts: [account], transactions: list }, from).get(account.id) ?? 0;
    const effect = new Map<string, number>();
    for (const t of list) {
      const e = t.to_account_id === account.id ? t.amount : ['income', 'debt_in', 'lend_in'].includes(t.type) ? t.amount : -t.amount;
      effect.set(t.date, (effect.get(t.date) ?? 0) + e);
    }
    const out = [{ label: dayShort(from), full: date(from), balance }];
    for (let d = addDays(from, 1); d <= data.today; d = addDays(d, 1)) { balance += effect.get(d) ?? 0; out.push({ label: dayShort(d), full: date(d), balance }); }
    return out;
  }, [account, list, data.today, date]);

  if (!account) return <Page title="Compte introuvable" back="/comptes"><p className="text-muted">Il a peut-être été supprimé.</p></Page>;
  const balance = accountBalances(data).get(account.id) ?? 0;
  const patch = (values: Partial<typeof account>, done: string) => run(() => api.save('accounts', { id: account.id, ...values }), { refresh: 'accounts', done });

  return (
    <Page title={account.name} back="/comptes" action={<IconButton label="Modifier le compte" onClick={() => setEditing(true)}><Pencil className="size-5" /></IconButton>}>
      <p className="text-muted">{ACCOUNT_TYPES[account.type]}{account.archived_at && ', archivé'}</p>
      <p className={`text-4xl font-bold tracking-tight ${balance < 0 ? 'text-bad' : ''}`}>{money(balance)}</p>
      <p className="mt-1 text-sm text-muted">Solde de départ : {money(account.opening_balance)} le {date(account.opening_date)}.</p>
      {!account.archived_at && <div className="mt-5 flex flex-wrap gap-3"><Button onClick={() => add({ preset: { accountId: account.id } })}>Ajouter une opération</Button>{data.accounts.filter((a) => !a.archived_at).length > 1 && <Button variant="secondary" onClick={() => add({ preset: { type: 'transfer', accountId: account.id } })}>Transférer</Button>}</div>}
      {rows.length > 1 && <div className="mt-10"><Chart title="Solde sur 90 jours" kind="area" rows={rows} series={[{ key: 'balance', label: 'Solde', color: 'var(--savings)' }]} format={money} /></div>}
      <Section title="Historique" className="mt-10">
        {list.length ? <TransactionList transactions={list.slice(0, limit)} accountId={account.id} /> : <Empty title="Aucune opération sur ce compte" />}
        {list.length > limit && <Button variant="secondary" wide className="mt-6" onClick={() => setLimit(limit + 60)}>Afficher plus</Button>}
      </Section>
      <Section title="Fermer ce compte">
        {account.archived_at ? <Button variant="secondary" busy={busy} onClick={() => patch({ archived_at: null }, 'Compte réactivé')}>Réactiver</Button>
          : list.length === 0 ? <Button variant="danger" onClick={() => setDeleting(true)}>Supprimer</Button>
          : <><p className="mb-3 text-muted">{balance === 0 ? "L'historique reste consultable après l'archivage." : 'Vide-le par un transfert avant de pouvoir l’archiver.'}</p><Button variant="secondary" disabled={balance !== 0} busy={busy} onClick={() => patch({ archived_at: new Date().toISOString() }, 'Compte archivé')}>Archiver</Button></>}
      </Section>
      {editing && <AccountSheet account={account} onClose={() => setEditing(false)} />}
      {deleting && <ConfirmSheet title={`Supprimer « ${account.name} » ?`} confirm="Supprimer" busy={busy} onClose={() => setDeleting(false)} onConfirm={async () => { if (await run(() => api.remove('accounts', account.id), { refresh: 'accounts', done: 'Compte supprimé' })) navigate('/comptes', { replace: true }); }}><p>Ce compte ne contient aucune opération. Son solde de départ de {money(account.opening_balance)} disparaîtra de ton total.</p></ConfirmSheet>}
    </Page>
  );
}
