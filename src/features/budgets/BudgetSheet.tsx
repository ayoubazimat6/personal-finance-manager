import { useMemo, useState } from 'react';
import { AmountField, Button, FormSheet, SelectField, Switch, useAmount } from '../../components/ui';
import { useAction, useData, useFormat } from '../../hooks/useData';
import { addMonths, endOfMonth, monthLabel, monthPeriod } from '../../lib/dates';
import { byCategory, completeMonths, effectiveBudget, flows } from '../../lib/finance';
import * as api from '../../services/api';
import type { IsoDate } from '../../types/domain';

/** categoryId : undefined = à choisir, null = budget global. */
export function BudgetSheet({ month, categoryId, onClose }: { month: IsoDate; categoryId?: string | null; onClose: () => void }) {
  const data = useData();
  const { money } = useFormat();
  const { run, busy } = useAction();
  const hasOverall = effectiveBudget(data, null, month) !== null;
  const [target, setTarget] = useState<string>(categoryId === undefined ? (hasOverall ? '' : 'all') : categoryId ?? 'all');
  const existing = target ? effectiveBudget(data, target === 'all' ? null : target, month) : null;
  const amount = useAmount(existing);
  const [onlyThis, setOnlyThis] = useState(false);

  // Repère : ce qui a été réellement dépensé en moyenne.
  const average = useMemo(() => {
    const months = completeMonths(data, 3);
    if (!target || months.length === 0) return null;
    const period = { from: months[0]!, to: endOfMonth(months.at(-1)!) };
    const all = byCategory(data, period).flatMap((c) => [c, ...c.children.filter((x) => x.id !== c.id)]);
    return Math.round((target === 'all' ? flows(data, period).expenses : all.find((c) => c.id === target)?.amount ?? 0) / months.length);
  }, [data, target]);

  const id = target === 'all' ? null : target;
  const save = async (value: number | null, done: string) => { if (await run(() => api.setBudget(id, monthPeriod(month).from, value, onlyThis), { refresh: 'budgets', done })) onClose(); };
  const roots = data.categories.filter((c) => c.kind === 'expense' && !c.parent_id && !c.archived_at);

  return (
    <FormSheet title={existing === null ? 'Nouveau budget' : 'Modifier le budget'} submit="Enregistrer le budget" onClose={onClose} busy={busy} disabled={!target || amount.cents === null || amount.cents < 0}
      danger={existing !== null && <Button variant="danger" disabled={busy} onClick={() => save(null, 'Budget retiré')}>Retirer</Button>} onSubmit={() => save(amount.cents, 'Budget enregistré')}>
      {categoryId === undefined ? (
        <SelectField label="Pour" value={target} onChange={(e) => { setTarget(e.target.value); const v = e.target.value ? effectiveBudget(data, e.target.value === 'all' ? null : e.target.value, month) : null; if (v !== null) amount.setText(String(v / 100).replace('.', ',')); }}>
          <option value="">Choisir</option><option value="all">Toutes mes dépenses</option>
          {roots.map((r) => <optgroup key={r.id} label={r.name}><option value={r.id}>{r.name} (tout)</option>{data.categories.filter((c) => c.parent_id === r.id && !c.archived_at).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
        </SelectField>
      ) : <p className="font-medium">{id ? data.categories.find((c) => c.id === id)?.name : 'Toutes mes dépenses'}</p>}
      <AmountField label="Montant par mois" state={amount} large unit={data.settings.currency_label} hint={average ? `Tu dépenses en moyenne ${money(average, { round: true })} par mois.` : undefined} />
      <Switch label={`Seulement pour ${monthLabel(month)}`} hint={onlyThis ? `L'ancien montant revient en ${monthLabel(addMonths(month, 1))}.` : 'Sinon, le montant vaut aussi pour les mois suivants.'} checked={onlyThis} onChange={setOnlyThis} />
    </FormSheet>
  );
}
