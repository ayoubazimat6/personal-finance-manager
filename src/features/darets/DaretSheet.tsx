import { useState } from 'react';
import { AmountField, FormSheet, SelectField, Switch, TextArea, TextField, useAmount } from '../../components/ui';
import { useAction, useData, useFormat } from '../../hooks/useData';
import { addMonths, monthLabel } from '../../lib/dates';
import { dueDate, isSavings, type DaretView } from '../../lib/finance';
import * as api from '../../services/api';
import { ReminderField } from '../reminders/ReminderField';

const PACE = { monthly: { frequency: 'monthly', interval_count: 1 }, weekly: { frequency: 'weekly', interval_count: 1 }, biweekly: { frequency: 'weekly', interval_count: 2 } } as const;

export function DaretSheet({ view, onClose }: { view?: DaretView; onClose: () => void }) {
  const data = useData();
  const { money, date } = useFormat();
  const { run, busy } = useAction();
  const daret = view?.daret;
  const rule = daret && (data.rules.find((r) => r.daret_id === daret.id && r.type === 'daret_payment') ?? data.rules.find((r) => r.daret_id === daret.id));
  const accounts = data.accounts.filter((a) => !a.archived_at || a.id === rule?.account_id);
  const [name, setName] = useState(daret?.name ?? '');
  const contribution = useAmount(daret?.contribution);
  const [members, setMembers] = useState(String(daret?.members ?? 10));
  const [pace, setPace] = useState<keyof typeof PACE>('monthly');
  const [start, setStart] = useState(daret?.start_date ?? data.today);
  const [turn, setTurn] = useState(daret?.my_turn ? String(daret.my_turn) : '');
  const [ongoing, setOngoing] = useState(false);
  const [paidRounds, setPaidRounds] = useState('1');
  const [received, setReceived] = useState(false);
  const [accountId, setAccountId] = useState(rule?.account_id ?? accounts.find((a) => !isSavings(a))?.id ?? accounts[0]?.id ?? '');
  const [reminder, setReminder] = useState<number | null>(rule ? rule.reminder_days : 1);
  const [notes, setNotes] = useState(daret?.notes ?? '');

  const count = /^\d{1,3}$/.test(members) ? Number(members) : 0;
  const validCount = count >= 2 && count <= 100;
  const schedule = daret ?? { ...PACE[pace], start_date: start || data.today };
  const pot = (contribution.cents ?? 0) * count;
  const already = ongoing && /^\d{1,3}$/.test(paidRounds) ? Number(paidRounds) : 0;
  const valid = Boolean(name.trim() && accountId && (daret || (contribution.cents && contribution.cents > 0 && validCount && start && already <= count && (!received || turn))));
  const roundLabel = (n: number) => { const d = dueDate(schedule, n - 1); return schedule.frequency === 'monthly' ? monthLabel(d) : date(d); };

  async function submit() {
    const common = { name: name.trim(), notes: notes.trim() || null };
    const ok = daret
      ? await run(() => api.updateDaret({ id: daret.id, ...common, turn: turn ? Number(turn) : null, accountId, reminderDays: reminder }), { refresh: 'darets', done: 'Daret modifiée' })
      : await run(() => api.createDaret({ ...common, ...PACE[pace], contribution: contribution.cents!, members: count, start_date: start, my_turn: turn ? Number(turn) : null, opening_rounds: already, opening_received: ongoing && received }, accountId, reminder), { refresh: 'darets', done: 'Daret créée' });
    if (ok) onClose();
  }

  return (
    <FormSheet title={daret ? 'Modifier la daret' : 'Nouvelle daret'} submit={daret ? 'Enregistrer' : 'Créer la daret'} busy={busy} disabled={!valid} onClose={onClose} onSubmit={() => void submit()}>
      <TextField label="Nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Daret du travail" required />
      {daret ? <p className="text-sm text-muted">La cotisation et le nombre de personnes ne changent plus une fois la daret commencée.</p> : (
        <>
          <AmountField label="Ma cotisation à chaque tour" state={contribution} unit={data.settings.currency_label} />
          <TextField label="Nombre de personnes" type="number" inputMode="numeric" min={2} max={100} value={members} onChange={(e) => { setMembers(e.target.value); setTurn(''); }} hint={pot > 0 && validCount ? `Cagnotte : ${money(pot)} à chaque tour.` : validCount ? undefined : 'Entre 2 et 100.'} />
          <SelectField label="Rythme" value={pace} onChange={(e) => setPace(e.target.value as keyof typeof PACE)}><option value="monthly">Chaque mois</option><option value="weekly">Chaque semaine</option><option value="biweekly">Toutes les 2 semaines</option></SelectField>
          <TextField label="Date du premier tour" type="date" required value={start} max={addMonths(data.today, 24)} onChange={(e) => { setStart(e.target.value); if (e.target.value < data.today) setOngoing(true); }} hint={validCount && start ? `Dernier tour : ${roundLabel(count)}.` : undefined} />
        </>
      )}
      <SelectField label="Mon tour de recevoir" value={turn} disabled={view?.payout.received} onChange={(e) => setTurn(e.target.value)} hint={view?.payout.received ? 'Cagnotte déjà reçue.' : turn ? `Tu reçois ${money(daret ? view!.pot : pot)}, puis tu cotises jusqu'à la fin.` : 'Tu pourras le choisir plus tard.'}>
        <option value="">Pas encore connu</option>{Array.from({ length: daret?.members ?? (validCount ? count : 0) }, (_, i) => <option key={i + 1} value={i + 1}>Tour {i + 1}, {roundLabel(i + 1)}</option>)}
      </SelectField>
      {!daret && <Switch label="Cette daret a déjà commencé" hint="Ce que tu as déjà payé ne touchera pas tes comptes." checked={ongoing} onChange={setOngoing} />}
      {!daret && ongoing && (
        <>
          <TextField label="Nombre de tours déjà payés" type="number" inputMode="numeric" min={0} max={count} value={paidRounds} onChange={(e) => setPaidRounds(e.target.value)} hint={already > 0 && contribution.cents ? `Soit ${money(already * contribution.cents)}.` : undefined} error={already > count ? `${count} au maximum.` : null} />
          <Switch label="J'ai déjà reçu la cagnotte" hint={received && !turn ? 'Indique aussi ton tour plus haut.' : undefined} checked={received} onChange={setReceived} />
        </>
      )}
      <SelectField label="Compte utilisé" value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField>
      <ReminderField value={reminder} onChange={setReminder} />
      <TextArea label="Notes (facultatif)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={2} placeholder="Qui organise, ordre des tours…" />
    </FormSheet>
  );
}
