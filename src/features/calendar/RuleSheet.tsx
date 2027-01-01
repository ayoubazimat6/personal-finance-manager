import { useState } from 'react';
import { CategoryList } from '../../components/CategoryPicker';
import { AmountField, Button, Chip, ConfirmSheet, FormSheet, SelectField, Sheet, Switch, TextField, useAmount } from '../../components/ui';
import { useAction, useData, useFormat } from '../../hooks/useData';
import { dueDate, isSavings } from '../../lib/finance';
import { frequencyLabel, RULE_TYPES } from '../../lib/labels';
import { ReminderField } from '../reminders/ReminderField';
import * as api from '../../services/api';
import type { RecurringRule, RuleFrequency, RuleType } from '../../types/domain';

/** Charges fixes courantes : un toucher remplit le nom et la catégorie. */
const FIXED_CHARGES: [string, string][] = [['Loyer', 'Loyer'], ['Internet', 'Internet'], ['Salle de sport', 'Sport'], ['Abonnement IA', 'Abonnements'], ['Téléphone', 'Abonnements'], ['Électricité', 'Électricité'], ['Eau', 'Eau'], ['Assurance', 'Assurance']];

export function RuleSheet({ rule, preset = {}, onClose }: { rule?: RecurringRule; preset?: Partial<RecurringRule>; onClose: () => void }) {
  const data = useData();
  const { date: fmtDate } = useFormat();
  const { run, busy } = useAction();
  const init = { ...preset, ...rule };
  const accounts = data.accounts.filter((a) => !a.archived_at || a.id === init.account_id || a.id === init.to_account_id);
  const loans = data.loans.filter((l) => l.status === 'active' || l.id === init.loan_id);
  const goals = data.goals.filter((g) => g.status === 'active' || g.id === init.goal_id);
  const [type, setType] = useState<RuleType>(init.type ?? 'expense');
  const [name, setName] = useState(init.name ?? '');
  const amount = useAmount(init.amount);
  const [accountId, setAccountId] = useState(init.account_id ?? accounts.find((a) => !isSavings(a))?.id ?? accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(init.to_account_id ?? (rule ? '' : accounts.find((a) => isSavings(a))?.id ?? ''));
  const [categoryId, setCategoryId] = useState<string | null>(init.category_id ?? null);
  const [sourceId, setSourceId] = useState(init.income_source_id ?? '');
  const [loanId, setLoanId] = useState(init.loan_id ?? loans[0]?.id ?? '');
  const [goalId, setGoalId] = useState(init.goal_id ?? goals[0]?.id ?? '');
  const [frequency, setFrequency] = useState<RuleFrequency>(init.frequency ?? 'monthly');
  const [interval, setIntervalCount] = useState(init.interval_count ?? 1);
  const [start, setStart] = useState(init.start_date ?? data.today);
  const [end, setEnd] = useState(init.end_date ?? '');
  const [active, setActive] = useState(init.active ?? true);
  const [reminder, setReminder] = useState<number | null>(rule ? rule.reminder_days : 1);
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loan = data.loans.find((l) => l.id === loanId);
  const goal = data.goals.find((g) => g.id === goalId);
  const category = data.categories.find((c) => c.id === categoryId);
  const fallback = type === 'loan_payment' ? loan?.name : type === 'goal_contribution' ? goal?.name : category?.name ?? data.sources.find((s) => s.id === sourceId)?.name;
  const label = name.trim() || fallback || '';
  const valid = Boolean(label && amount.cents && amount.cents > 0 && accountId && start && interval >= 1 && (!end || end >= start)
    && (type !== 'transfer' || (toAccountId && toAccountId !== accountId)) && (type !== 'loan_payment' || loanId) && (type !== 'goal_contribution' || (goalId && toAccountId !== accountId)));

  if (picking) return <Sheet title="Choisir une catégorie" onClose={onClose} onBack={() => setPicking(false)}><CategoryList kind={type === 'income' ? 'income' : 'expense'} value={categoryId} onChange={(id) => { setCategoryId(id); setPicking(false); }} /></Sheet>;
  if (deleting && rule) return (
    <ConfirmSheet title={`Supprimer « ${rule.name} » ?`} confirm="Supprimer" busy={busy} onClose={() => setDeleting(false)} onConfirm={async () => { if (await run(() => api.remove('recurring_transactions', rule.id), { done: 'Planification supprimée' })) onClose(); }}>
      <p>Les prochaines échéances disparaissent. Les opérations déjà confirmées restent dans ton historique.</p>
    </ConfirmSheet>
  );

  const options = accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>);
  const units: Record<string, string> = { daily: 'jours', weekly: 'semaines', monthly: 'mois', yearly: 'ans' };
  return (
    <FormSheet title={rule ? 'Modifier la planification' : 'Planifier une opération'} submit={rule ? 'Enregistrer' : 'Planifier'} onClose={onClose} busy={busy} disabled={!valid} danger={rule && <Button variant="danger" onClick={() => setDeleting(true)}>Supprimer</Button>}
      onSubmit={async () => {
        const values = {
          ...(rule && { id: rule.id }), type, name: label, amount: amount.cents!, account_id: accountId, frequency, interval_count: frequency === 'once' ? 1 : interval, start_date: start, reminder_days: reminder, end_date: frequency === 'once' ? null : end || null, active,
          to_account_id: type === 'transfer' || type === 'goal_contribution' ? toAccountId || null : null, category_id: type === 'income' || type === 'expense' ? categoryId : null,
          income_source_id: type === 'income' ? sourceId || null : null, loan_id: type === 'loan_payment' ? loanId : null, goal_id: type === 'goal_contribution' ? goalId : null,
        };
        if (await run(() => api.save('recurring_transactions', values), { refresh: 'recurring_transactions', done: rule ? 'Planification modifiée' : 'Opération planifiée' })) onClose();
      }}>
      <SelectField label="Type" value={type} disabled={Boolean(rule)} onChange={(e) => { setType(e.target.value as RuleType); setCategoryId(null); }}>
        {(Object.keys(RULE_TYPES) as RuleType[]).filter((k) => !k.startsWith('daret_') && (k !== 'loan_payment' || loans.length) && (k !== 'goal_contribution' || goals.length)).map((k) => <option key={k} value={k}>{RULE_TYPES[k]}</option>)}
      </SelectField>
      {!rule && type === 'expense' && <div className="flex flex-wrap gap-2" role="group" aria-label="Charges fixes courantes">{FIXED_CHARGES.map(([label, categoryName]) => <Chip key={label} selected={name === label} onClick={() => { setName(label); setCategoryId(data.categories.find((c) => c.kind === 'expense' && c.name === categoryName && !c.archived_at)?.id ?? null); }}>{label}</Chip>)}</div>}
      {type === 'loan_payment' && <SelectField label="Crédit ou prêt" value={loanId} onChange={(e) => setLoanId(e.target.value)} hint={loan ? (loan.direction === 'owed' ? 'Tu rembourses.' : 'On te rembourse.') : undefined}>{loans.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</SelectField>}
      {type === 'goal_contribution' && <SelectField label="Objectif" value={goalId} onChange={(e) => setGoalId(e.target.value)}>{goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</SelectField>}
      <AmountField label={type === 'loan_payment' ? 'Échéance totale' : 'Montant'} state={amount} unit={data.settings.currency_label} />
      {(type === 'income' || type === 'expense') && <div><p className="mb-1.5 text-[0.95rem] font-medium">Catégorie</p><Button variant="secondary" wide className="!justify-between" onClick={() => setPicking(true)}>{category?.name ?? 'Choisir'}<span className="font-normal text-muted">Changer</span></Button></div>}
      {type === 'income' && data.sources.length > 0 && <SelectField label="Source" value={sourceId} onChange={(e) => setSourceId(e.target.value)}><option value="">Non précisée</option>{data.sources.filter((s) => !s.archived_at).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField>}
      <TextField label="Nom" value={name} onChange={(e) => setName(e.target.value)} placeholder={fallback ?? 'Loyer, salaire…'} maxLength={80} />
      <div className={type === 'transfer' || type === 'goal_contribution' ? 'grid grid-cols-2 gap-3' : ''}>
        <SelectField label={type === 'income' || loan?.direction === 'receivable' && type === 'loan_payment' ? 'Reçu sur' : 'Depuis'} value={accountId} onChange={(e) => setAccountId(e.target.value)}>{options}</SelectField>
        {(type === 'transfer' || type === 'goal_contribution') && <SelectField label="Vers" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>{type === 'goal_contribution' && <option value="">Sans transfert</option>}{options}</SelectField>}
      </div>
      <SelectField label="Fréquence" value={frequency} onChange={(e) => setFrequency(e.target.value as RuleFrequency)}><option value="monthly">Mensuelle</option><option value="weekly">Hebdomadaire</option><option value="yearly">Annuelle</option><option value="daily">Quotidienne</option><option value="once">Une seule fois</option></SelectField>
      {frequency !== 'once' && <TextField label={`Répéter tous les (${units[frequency]})`} type="number" min={1} max={366} value={interval} onChange={(e) => setIntervalCount(Math.max(1, Math.min(366, Math.round(Number(e.target.value)) || 1)))} hint={`${frequencyLabel({ frequency, interval_count: interval })}. Ensuite : ${fmtDate(dueDate({ frequency, interval_count: interval, start_date: start || data.today }, 1))}.`} />}
      <TextField label={frequency === 'once' ? 'Date' : 'Première échéance'} type="date" required value={start} onChange={(e) => setStart(e.target.value)} hint={rule && frequency !== 'once' ? 'Changer cette date recalcule toutes les échéances non confirmées.' : undefined} />
      {frequency !== 'once' && <TextField label="Dernière échéance (facultatif)" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} error={end && end < start ? 'Elle doit suivre la première.' : null} />}
      <ReminderField value={reminder} onChange={setReminder} />
      {rule && <Switch label="Planification active" hint="En pause, elle ne propose plus d'échéance." checked={active} onChange={setActive} />}
    </FormSheet>
  );
}
