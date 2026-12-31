import { useState } from 'react';
import { IconPicker } from '../../components/Icon';
import { AmountField, Chip, FormSheet, SelectField, TextArea, TextField, useAmount } from '../../components/ui';
import { useAction, useData, useFormat } from '../../hooks/useData';
import { addMonths, monthsBetween } from '../../lib/dates';
import { GOAL_KINDS, GOAL_STATUSES } from '../../lib/labels';
import * as api from '../../services/api';
import type { Goal, GoalKind, GoalStatus } from '../../types/domain';

const IDEAS: { name: string; icon: string; kind: GoalKind }[] = [
  { name: "Réserve d'urgence", icon: 'shield-check', kind: 'emergency' }, { name: 'Voiture', icon: 'car', kind: 'standard' }, { name: 'Mariage', icon: 'gem', kind: 'standard' }, { name: 'Voyage', icon: 'plane', kind: 'standard' },
  { name: 'Appartement', icon: 'house', kind: 'standard' }, { name: 'Soutien à la famille', icon: 'hand-heart', kind: 'family' },
];

export function GoalSheet({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const data = useData();
  const { money } = useFormat();
  const { run, busy } = useAction();
  const [name, setName] = useState(goal?.name ?? '');
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? 'standard');
  const [icon, setIcon] = useState(goal?.icon ?? 'target');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [notes, setNotes] = useState(goal?.notes ?? '');
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? '');
  const [status, setStatus] = useState<GoalStatus>(goal?.status ?? 'active');
  const amount = useAmount(goal?.target_amount);
  const start = goal?.start_date ?? data.today;
  const badDate = targetDate !== '' && targetDate <= start;
  const months = targetDate && !badDate ? Math.max(1, monthsBetween(data.today, targetDate)) : null;

  return (
    <FormSheet title={goal ? "Modifier l'objectif" : 'Nouvel objectif'} submit={goal ? 'Enregistrer' : "Créer l'objectif"} onClose={onClose} busy={busy} disabled={!name.trim() || !amount.cents || amount.cents <= 0 || badDate}
      onSubmit={async () => {
        const values = { name: name.trim(), kind, icon, description: description.trim() || null, notes: notes.trim() || null, target_amount: amount.cents!, target_date: targetDate || null, status, start_date: start, ...(goal ? { id: goal.id } : { priority: Math.max(0, ...data.goals.map((g) => g.priority)) + 1 }) };
        if (await run(() => api.save('savings_goals', values), { refresh: 'savings_goals', done: goal ? 'Objectif modifié' : 'Objectif créé' })) onClose();
      }}>
      {!goal && <div className="flex flex-wrap gap-2" role="group" aria-label="Idées d'objectifs">{IDEAS.map((i) => <Chip key={i.name} selected={name === i.name} onClick={() => { setName(i.name); setIcon(i.icon); setKind(i.kind); }}>{i.name}</Chip>)}</div>}
      <TextField label="Nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
      <AmountField label="Montant à atteindre" state={amount} unit={data.settings.currency_label} />
      <TextField label="Date cible (facultatif)" type="date" min={start} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} error={badDate ? 'Choisis une date future.' : null}
        hint={!goal && months && amount.cents ? `Soit environ ${money(Math.ceil(amount.cents / months), { round: true })} par mois.` : undefined} />
      {!goal && <div className="flex flex-wrap gap-2">{[6, 12, 24, 60].map((m) => <Chip key={m} selected={targetDate === addMonths(data.today, m)} onClick={() => setTargetDate(addMonths(data.today, m))}>{m < 12 ? `${m} mois` : m === 12 ? '1 an' : `${m / 12} ans`}</Chip>)}</div>}
      <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value as GoalKind)} hint={kind === 'emergency' ? "Sert à calculer combien de mois tu peux tenir sans revenu." : kind === 'family' ? "Cet argent reste séparé de ton épargne libre." : undefined}>{Object.entries(GOAL_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
      {goal && <SelectField label="État" value={status} onChange={(e) => setStatus(e.target.value as GoalStatus)} hint={status === 'cancelled' ? "L'argent réservé redevient libre." : undefined}>{Object.entries(GOAL_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>}
      <TextField label="Description (facultatif)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
      <details><summary className="min-h-10 py-2 font-medium text-accent">Icône et notes</summary><div className="space-y-5 pt-2"><IconPicker value={icon} onChange={setIcon} /><TextArea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={3} /></div></details>
    </FormSheet>
  );
}
