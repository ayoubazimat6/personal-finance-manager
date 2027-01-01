import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PeriodFilter, usePeriod } from '../components/PeriodFilter';
import { Button, Empty, Page, SelectField } from '../components/ui';
import { TransactionList } from '../features/transactions/TransactionList';
import { useData, useFormat } from '../hooks/useData';
import { useQuickAdd } from '../hooks/useQuickAdd';
import { inPeriod } from '../lib/dates';
import { flows } from '../lib/finance';

type Filter = 'all' | 'expense' | 'income' | 'transfer' | 'loan' | 'daret' | 'unexpected';
const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const STEP = 100;

export default function TransactionsPage() {
  const data = useData();
  const { money } = useFormat();
  const add = useQuickAdd();
  const period = usePeriod();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState('');
  const [account, setAccount] = useState('');
  const [limit, setLimit] = useState(STEP);

  const list = useMemo(() => {
    const names = new Map([...data.categories, ...data.accounts, ...data.sources, ...data.loans, ...data.darets].map((x) => [x.id, x.name]));
    const inCategory = category ? new Set([category, ...data.categories.filter((c) => c.parent_id === category).map((c) => c.id)]) : null;
    const q = plain(query.trim());
    return data.transactions.filter((t) => {
      if (!inPeriod(t.date, period.period)) return false;
      if (filter === 'unexpected' ? !t.is_unexpected : filter === 'loan' ? !t.loan_id : filter === 'daret' ? !t.daret_id : filter !== 'all' && t.type !== filter) return false;
      if (inCategory && !(t.category_id && inCategory.has(t.category_id))) return false;
      if (account && t.account_id !== account && t.to_account_id !== account) return false;
      return !q || plain([t.description, t.note, ...[t.category_id, t.account_id, t.to_account_id, t.income_source_id, t.loan_id, t.daret_id].map((id) => (id ? names.get(id) : ''))].join(' ')).includes(q);
    });
  }, [data, period.period, filter, category, account, query]);

  const totals = useMemo(() => flows({ transactions: list, categories: data.categories }, period.period), [list, data.categories, period.period]);
  const roots = data.categories.filter((c) => !c.parent_id);

  const filters = (
      <>
        <SelectField label="Type" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}><option value="all">Tous</option><option value="expense">Dépenses</option><option value="income">Revenus</option><option value="transfer">Transferts</option><option value="loan">Dettes et prêts</option><option value="daret">Darets</option><option value="unexpected">Imprévus</option></SelectField>
        <SelectField label="Catégorie" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Toutes</option>{roots.map((r) => <optgroup key={r.id} label={r.name}><option value={r.id}>{r.name}</option>{data.categories.filter((c) => c.parent_id === r.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}</SelectField>
        <SelectField label="Compte" value={account} onChange={(e) => setAccount(e.target.value)}><option value="">Tous</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField>
      </>
  );

  return (
    <Page title="Opérations" action={<span className="hidden lg:block"><Button onClick={() => add()}><Plus className="size-5" aria-hidden />Ajouter</Button></span>}>
      <PeriodFilter value={period} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-1 lg:self-end">
          <Search className="pointer-events-none absolute top-3.5 left-3 size-5 text-muted" aria-hidden />
          <input type="search" aria-label="Rechercher une opération" placeholder="Rechercher" value={query} onChange={(e) => setQuery(e.target.value)} className="field pl-10" />
        </div>
        <details className="sm:hidden">
          <summary className="min-h-10 py-2 font-medium text-accent">Filtrer par type, catégorie ou compte</summary>
          <div className="grid gap-3 pt-1">{filters}</div>
        </details>
        <div className="hidden sm:contents">{filters}</div>
      </div>
      <dl className="mb-6 grid grid-cols-3 border-y py-3">
        {[['Revenus', totals.income], ['Dépenses', totals.expenses], ['Épargne', totals.saved]].map(([label, value]) => <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="font-semibold sm:text-lg">{money(value as number, { round: true })}</dd></div>)}
      </dl>
      {list.length === 0
        ? data.transactions.length === 0
          ? <Empty title="Aucune opération pour l'instant" action={<Button onClick={() => add()}>Ajouter une dépense</Button>}>Commence par ta dernière dépense : montant, catégorie, c'est tout.</Empty>
          : <Empty title="Rien ne correspond">Change la période ou les filtres.</Empty>
        : <TransactionList transactions={list.slice(0, limit)} />}
      {list.length > limit && <Button variant="secondary" wide className="mt-6" onClick={() => setLimit(limit + STEP)}>Afficher {Math.min(STEP, list.length - limit)} opérations de plus</Button>}
    </Page>
  );
}
