import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/Icon';
import { Button, Empty, Page, Section } from '../components/ui';
import { AccountSheet } from '../features/accounts/AccountSheet';
import { useData, useFormat } from '../hooks/useData';
import { useQuickAdd } from '../hooks/useQuickAdd';
import { accountBalances, isSavings, situation } from '../lib/finance';
import { ACCOUNT_ICONS, ACCOUNT_TYPES } from '../lib/labels';
import type { Account } from '../types/domain';

export default function AccountsPage() {
  const data = useData();
  const { money } = useFormat();
  const add = useQuickAdd();
  const [creating, setCreating] = useState(false);
  const balances = useMemo(() => accountBalances(data), [data]);
  const s = useMemo(() => situation(data), [data]);
  const active = data.accounts.filter((a) => !a.archived_at);
  const archived = data.accounts.filter((a) => a.archived_at);

  const list = (accounts: Account[]) => (
    <div className="divided">
      {accounts.map((a) => (
        <Link key={a.id} to={`/comptes/${a.id}`} className="row-link">
          <span className="text-accent"><Icon name={ACCOUNT_ICONS[a.type]} /></span>
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.name}</span><span className="block text-sm text-muted">{ACCOUNT_TYPES[a.type]}</span></span>
          <span className={`font-semibold whitespace-nowrap ${(balances.get(a.id) ?? 0) < 0 ? 'text-bad' : ''}`}>{money(balances.get(a.id) ?? 0)}</span>
        </Link>
      ))}
    </div>
  );

  return (
    <Page title="Comptes" action={<Button onClick={() => setCreating(true)}><Plus className="size-5" aria-hidden />Nouveau compte</Button>}>
      {active.length === 0 ? (
        <Empty title="Aucun compte" action={<Button onClick={() => setCreating(true)}>Créer mon premier compte</Button>}>Ajoute ta banque et tes espèces avec leur solde actuel. Tout le reste se calcule à partir de là.</Empty>
      ) : (
        <>
          <p className="text-muted">Solde total</p>
          <p className="mb-8 text-4xl font-bold tracking-tight">{money(s.total)}</p>
          <Section title="Au quotidien" action={<span className="font-semibold">{money(s.current)}</span>}>{list(active.filter((a) => !isSavings(a)))}</Section>
          <Section title="Épargne" action={<span className="font-semibold">{money(s.savings)}</span>}>{active.some(isSavings) ? list(active.filter(isSavings)) : <p className="text-muted">Un compte épargne sépare l'argent à garder de l'argent à dépenser.</p>}</Section>
          {active.length > 1 && <Button variant="secondary" className="mt-6" onClick={() => add({ preset: { type: 'transfer' } })}>Transférer entre deux comptes</Button>}
          {archived.length > 0 && <Section title="Archivés">{list(archived)}</Section>}
        </>
      )}
      {creating && <AccountSheet onClose={() => setCreating(false)} />}
    </Page>
  );
}
