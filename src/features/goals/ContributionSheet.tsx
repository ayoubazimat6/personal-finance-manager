import { useMemo, useState } from 'react';
import { AmountField, Chip, FormSheet, Segmented, SelectField, TextField, useAmount } from '../../components/ui';
import { useAction, useData, useFormat } from '../../hooks/useData';
import { isSavings, situation, type GoalProgress } from '../../lib/finance';
import * as api from '../../services/api';

/** Réserver ou libérer de l'argent. Le transfert réel est proposé, jamais supposé. */
export function ContributionSheet({ progress, onClose }: { progress: GoalProgress; onClose: () => void }) {
  const data = useData();
  const { money } = useFormat();
  const { run, busy } = useAction();
  const s = useMemo(() => situation(data), [data]);
  const accounts = data.accounts.filter((a) => !a.archived_at);
  const daily = accounts.filter((a) => !isSavings(a));
  const saving = accounts.filter(isSavings);
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const amount = useAmount();
  const [date, setDate] = useState(data.today);
  const [note, setNote] = useState('');
  const [from, setFrom] = useState(daily[0]?.id ?? '');
  const [to, setTo] = useState(saving[0]?.id ?? '');
  const [move, setMove] = useState<'transfer' | 'reserve'>(daily.length && saving.length ? 'transfer' : 'reserve');

  const free = s.freeSavings + Math.max(0, s.available);
  const cents = amount.cents ?? 0;
  const tooMuch = mode === 'out' ? cents > progress.allocated : move === 'reserve' && cents > free;
  const suggestions = [...new Set([progress.required, progress.recommended, progress.remaining].filter((v): v is number => Boolean(v && v > 0)))].slice(0, 3);

  return (
    <FormSheet title={progress.goal.name} submit={mode === 'in' ? 'Verser' : 'Libérer'} busy={busy} onClose={onClose} disabled={cents <= 0 || !date || date > data.today || (mode === 'out' && tooMuch) || (move === 'transfer' && (!from || !to || from === to))}
      onSubmit={async () => {
        const accountsMoved = move === 'transfer' ? (mode === 'in' ? { from, to } : { from: to, to: from }) : { from: null, to: null };
        if (await run(() => api.contributeToGoal({ goalId: progress.goal.id, amount: mode === 'in' ? cents : -cents, date, note: note.trim() || null, ...accountsMoved }), { refresh: 'goal_allocations', done: mode === 'in' ? `${money(cents)} versés` : `${money(cents)} libérés` })) onClose();
      }}>
      <Segmented label="Sens" value={mode} onChange={setMode} options={[{ value: 'in', label: "Verser à l'objectif" }, { value: 'out', label: 'Libérer' }]} />
      <AmountField label="Montant" state={amount} large autoFocus unit={data.settings.currency_label} hint={mode === 'out' ? `${money(progress.allocated)} sont réservés.` : tooMuch ? `Tu n'as que ${money(free)} non réservés.` : `Il manque ${money(progress.remaining)}.`} />
      {mode === 'in' && suggestions.length > 0 && <div className="flex flex-wrap gap-2">{suggestions.map((v) => <Chip key={v} selected={cents === v} onClick={() => amount.setText(String(v / 100).replace('.', ','))}>{money(v)}</Chip>)}</div>}
      {daily.length > 0 && saving.length > 0 && (
        <SelectField label="Comment ?" value={move} onChange={(e) => setMove(e.target.value as typeof move)} hint={move === 'reserve' ? "Aucun argent ne bouge entre tes comptes : il est seulement réservé." : "Un transfert entre tes comptes. Ce n'est pas une dépense."}>
          <option value="transfer">{mode === 'in' ? "Je transfère l'argent vers l'épargne" : "Je ramène l'argent au quotidien"}</option><option value="reserve">{mode === 'in' ? "L'argent est déjà au bon endroit" : "L'argent reste où il est"}</option>
        </SelectField>
      )}
      {move === 'transfer' && (
        <div className="grid grid-cols-2 gap-3">
          <SelectField label={mode === 'in' ? 'Depuis' : 'Vers'} value={from} onChange={(e) => setFrom(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField>
          <SelectField label={mode === 'in' ? 'Vers' : 'Depuis'} value={to} onChange={(e) => setTo(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField>
        </div>
      )}
      <TextField label="Date" type="date" max={data.today} value={date} onChange={(e) => setDate(e.target.value)} />
      <TextField label="Note (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
    </FormSheet>
  );
}
