import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { useState } from 'react';
import { CategoryMark, ColorPicker, IconPicker } from '../components/Icon';
import { Button, ConfirmSheet, Empty, FormSheet, IconButton, Page, Section, Segmented, SelectField, Switch, TextField } from '../components/ui';
import { useAction, useData } from '../hooks/useData';
import * as api from '../services/api';
import type { Category, CategoryKind, Nature } from '../types/domain';

type Editing = { category?: Category; parent?: Category; kind: CategoryKind };

function CategorySheet({ category, parent, kind, onClose }: Editing & { onClose: () => void }) {
  const data = useData();
  const { run, busy } = useAction();
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon ?? parent?.icon ?? 'tag');
  const [color, setColor] = useState(category?.color ?? parent?.color ?? '#257de0');
  const [nature, setNature] = useState<Nature>(category?.nature ?? parent?.nature ?? 'variable');
  const [parentId, setParentId] = useState(category?.parent_id ?? parent?.id ?? '');
  const [archived, setArchived] = useState(Boolean(category?.archived_at));
  const [deleting, setDeleting] = useState(false);
  const children = category ? data.categories.filter((c) => c.parent_id === category.id) : [];
  const ids = new Set([category?.id, ...children.map((c) => c.id)]);
  const uses = category ? data.transactions.filter((t) => t.category_id && ids.has(t.category_id)).length + data.rules.filter((r) => r.category_id && ids.has(r.category_id)).length : 0;
  const removable = category && uses === 0 && children.length === 0 && !category.system_key;

  if (deleting && category) return <ConfirmSheet title={`Supprimer « ${category.name} » ?`} confirm="Supprimer" busy={busy} onClose={() => setDeleting(false)} onConfirm={async () => { if (await run(() => api.remove('categories', category.id), { refresh: 'categories', done: 'Catégorie supprimée' })) onClose(); }}><p>Aucune opération ne l'utilise. Ses budgets éventuels seront aussi retirés.</p></ConfirmSheet>;
  return (
    <FormSheet title={category ? 'Modifier la catégorie' : parentId ? 'Nouvelle sous-catégorie' : 'Nouvelle catégorie'} submit="Enregistrer" busy={busy} disabled={!name.trim()} onClose={onClose} danger={removable && <Button variant="danger" onClick={() => setDeleting(true)}>Supprimer</Button>}
      onSubmit={async () => {
        const siblings = data.categories.filter((c) => c.kind === kind && (c.parent_id ?? '') === parentId);
        const at = archived ? category?.archived_at ?? new Date().toISOString() : null;
        const ok = await run(async () => {
          await api.save('categories', { ...(category ? { id: category.id } : { kind, sort_order: Math.max(0, ...siblings.map((c) => c.sort_order)) + 1 }), name: name.trim(), icon, color, nature: kind === 'expense' ? nature : null, parent_id: parentId || null, archived_at: at });
          // Archiver une catégorie archive aussi ses sous-catégories : elles disparaissent ensemble de la saisie.
          if (category && Boolean(at) !== Boolean(category.archived_at)) for (const c of children) await api.save('categories', { id: c.id, archived_at: at });
        }, { refresh: 'categories', done: 'Catégorie enregistrée' });
        if (ok) onClose();
      }}>
      <TextField label="Nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus={!category} required />
      {children.length === 0 && <SelectField label="Rangée dans" value={parentId} onChange={(e) => setParentId(e.target.value)}><option value="">Catégorie principale</option>{data.categories.filter((c) => c.kind === kind && !c.parent_id && c.id !== category?.id && !c.archived_at).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>}
      {kind === 'expense' && <div><Segmented label="Nature" value={nature} onChange={setNature} options={[{ value: 'variable', label: 'Variable' }, { value: 'fixed', label: 'Fixe' }]} /><p className="mt-1.5 text-sm text-muted">{nature === 'fixed' ? 'Revient chaque mois pour un montant proche : loyer, internet, assurance.' : 'Dépend de tes choix du moment : courses, sorties, taxi.'}</p></div>}
      <ColorPicker value={color} onChange={setColor} />
      <IconPicker value={icon} onChange={setIcon} />
      {category && <Switch label="Archivée" hint="Masquée à la saisie. L'historique et les statistiques restent." checked={archived} onChange={setArchived} />}
      {category && !removable && <p className="text-sm text-muted">{category.system_key ? "Utilisée automatiquement pour les crédits : elle peut être renommée ou archivée, pas supprimée." : children.length ? 'Supprime ou déplace d’abord ses sous-catégories.' : `Utilisée ${uses} fois : archive-la plutôt que de la supprimer.`}</p>}
    </FormSheet>
  );
}

export default function CategoriesPage() {
  const data = useData();
  const { run, busy } = useAction();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [ordering, setOrdering] = useState(false);
  const all = data.categories.filter((c) => c.kind === kind);
  const roots = all.filter((c) => !c.parent_id && !c.archived_at);
  const archived = all.filter((c) => c.archived_at);
  const childrenOf = (c: Category) => all.filter((x) => x.parent_id === c.id && !x.archived_at);

  const move = (list: Category[], i: number, by: number) => {
    const ids = list.map((c) => c.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    void run(() => api.reorderCategories(ids), { refresh: 'categories' });
  };
  const row = (c: Category, list: Category[], i: number) => (
    <div className={`flex items-center ${c.parent_id ? 'pl-8' : ''}`}>
      <button type="button" className="row-link mx-0 min-h-12 flex-1 px-0" onClick={() => setEditing({ category: c, kind })}><CategoryMark icon={c.icon} color={c.color} small={Boolean(c.parent_id)} /><span className="min-w-0 flex-1"><span className={c.parent_id ? 'block truncate' : 'block truncate font-semibold'}>{c.name}</span></span>{c.nature === 'fixed' && <span className="text-sm text-muted">Fixe</span>}</button>
      {ordering && <><IconButton label={`Monter ${c.name}`} disabled={i === 0 || busy} onClick={() => move(list, i, -1)}><ArrowUp className="size-5" /></IconButton><IconButton label={`Descendre ${c.name}`} disabled={i === list.length - 1 || busy} onClick={() => move(list, i, 1)}><ArrowDown className="size-5" /></IconButton></>}
    </div>
  );

  return (
    <Page title="Catégories" back="/plus" action={<Button onClick={() => setEditing({ kind })}><Plus className="size-5" aria-hidden />Nouvelle</Button>}>
      <div className="mb-4 max-w-sm"><Segmented label="Type" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Dépenses' }, { value: 'income', label: 'Revenus' }]} /></div>
      {data.categories.length === 0 ? <Empty title="Aucune catégorie" action={<Button busy={busy} onClick={() => run(() => api.restoreDefaultCategories(), { refresh: 'categories', done: 'Catégories ajoutées' })}>Ajouter les catégories suggérées</Button>} /> : (
        <>
          <div className="mb-2 flex justify-end"><Button variant="ghost" onClick={() => setOrdering(!ordering)}>{ordering ? 'Terminé' : "Changer l'ordre"}</Button></div>
          <ul className="divided">{roots.map((r, i) => <li key={r.id} className="py-2">{row(r, roots, i)}{childrenOf(r).map((c, j, list) => <div key={c.id}>{row(c, list, j)}</div>)}{kind === 'expense' || childrenOf(r).length > 0 ? <button type="button" className="ml-8 min-h-11 text-[0.95rem] font-medium text-accent" onClick={() => setEditing({ parent: r, kind })}>Ajouter une sous-catégorie à {r.name}</button> : null}</li>)}</ul>
          {archived.length > 0 && <Section title="Archivées"><div className="divided">{archived.map((c, i) => <div key={c.id} className="opacity-70">{row({ ...c, parent_id: null }, archived, i)}</div>)}</div></Section>}
        </>
      )}
      {editing && <CategorySheet {...editing} category={editing.category && data.categories.find((c) => c.id === editing.category!.id)} onClose={() => setEditing(null)} />}
    </Page>
  );
}
