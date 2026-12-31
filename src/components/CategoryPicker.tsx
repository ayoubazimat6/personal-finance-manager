import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useData } from '../hooks/useData';
import type { Category, CategoryKind } from '../types/domain';
import { CategoryMark } from './Icon';
import { Chip } from './ui';

const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Les catégories les plus utilisées récemment, pour éviter de chercher. */
export function useRecentCategories(kind: CategoryKind, count = 6): Category[] {
  const { transactions, categories } = useData();
  return useMemo(() => {
    const active = new Map(categories.filter((c) => c.kind === kind && !c.archived_at).map((c) => [c.id, c]));
    const seen = new Set<string>();
    for (const t of transactions) {
      if (t.category_id && active.has(t.category_id) && !t.loan_id) seen.add(t.category_id);
      if (seen.size === count) break;
    }
    // Avant les premières saisies : quelques catégories courantes.
    const defaults = kind === 'expense' ? ['Courses', 'Café', 'Restaurants', 'Carburant', 'Taxi', 'Loyer'] : [];
    for (const c of active.values()) if (seen.size < count && (kind === 'income' || defaults.includes(c.name))) seen.add(c.id);
    return [...seen].map((id) => active.get(id)!);
  }, [transactions, categories, kind, count]);
}

export function CategoryQuickPick({ kind, value, onChange, onMore }: { kind: CategoryKind; value: string | null; onChange: (id: string) => void; onMore: () => void }) {
  const { categories } = useData();
  const recent = useRecentCategories(kind);
  const selected = categories.find((c) => c.id === value);
  const shown = selected && !recent.some((c) => c.id === selected.id) ? [selected, ...recent.slice(0, 5)] : recent;
  return (
    <fieldset>
      <legend className="mb-1.5 text-[0.95rem] font-medium">Catégorie</legend>
      <div className="flex flex-wrap gap-2">
        {shown.map((c) => <Chip key={c.id} selected={c.id === value} onClick={() => onChange(c.id)}><CategoryMark icon={c.icon} color={c.color} small /><span className="max-w-40 truncate">{c.name}</span></Chip>)}
        <Chip onClick={onMore}>Toutes les catégories</Chip>
      </div>
    </fieldset>
  );
}

export function CategoryList({ kind, value, onChange }: { kind: CategoryKind; value: string | null; onChange: (id: string) => void }) {
  const { categories } = useData();
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const active = categories.filter((c) => c.kind === kind && !c.archived_at);
    const q = plain(query.trim());
    return active.filter((c) => !c.parent_id).map((root) => {
      const children = active.filter((c) => c.parent_id === root.id);
      if (!q || plain(root.name).includes(q)) return { root, children };
      return { root, children: children.filter((c) => plain(c.name).includes(q)) };
    }).filter((g) => !q || g.children.length > 0 || plain(g.root.name).includes(q));
  }, [categories, kind, query]);

  const item = (c: Category, child: boolean) => (
    <li key={c.id}><button type="button" aria-pressed={c.id === value} onClick={() => onChange(c.id)} className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-sunken aria-pressed:bg-accent-soft ${child ? 'pl-10' : 'font-semibold'}`}><CategoryMark icon={c.icon} color={c.color} small />{c.name}</button></li>
  );
  return (
    <div>
      <div className="sticky -top-4 z-10 -mt-4 bg-bg pt-4 pb-3">
        <Search className="pointer-events-none absolute top-7.5 left-3 size-5 text-muted" aria-hidden />
        <input type="search" aria-label="Rechercher une catégorie" placeholder="Rechercher" value={query} onChange={(e) => setQuery(e.target.value)} className="field pl-10" />
      </div>
      <ul>{groups.map((g) => [item(g.root, false), ...g.children.map((c) => item(c, true))])}</ul>
      {groups.length === 0 && <p className="py-6 text-muted">Aucune catégorie ne correspond.</p>}
    </div>
  );
}
