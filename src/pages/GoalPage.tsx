import { Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Badge, Button, ConfirmSheet, Empty, IconButton, Page, Progress, Section } from '../components/ui';
import { RuleSheet } from '../features/calendar/RuleSheet';
import { ContributionSheet } from '../features/goals/ContributionSheet';
import { GoalSheet } from '../features/goals/GoalSheet';
import { GOAL_HEALTH } from '../features/goals/goalStatus';
import { useAction, useData, useFormat } from '../hooks/useData';
import { monthLabel } from '../lib/dates';
import { alternatives, goalsProgress } from '../lib/finance';
import { frequencyLabel } from '../lib/labels';
import { formatPercent } from '../lib/money';
import * as api from '../services/api';
import type { GoalAllocation } from '../types/domain';

export default function GoalPage() {
  const { id } = useParams();
  const data = useData();
  const { money, date } = useFormat();
  const { run, busy } = useAction();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<'edit' | 'contribute' | 'plan' | 'delete' | null>(null);
  const [removing, setRemoving] = useState<GoalAllocation | null>(null);
  const progress = useMemo(() => goalsProgress(data).find((p) => p.goal.id === id), [data, id]);
  if (!progress) return <Page title="Objectif introuvable" back="/objectifs"><p className="text-muted">Il a peut-être été supprimé.</p></Page>;

  const { goal } = progress;
  const h = GOAL_HEALTH[progress.health];
  const alt = goal.status === 'active' ? alternatives(progress) : null;
  const history = data.allocations.filter((a) => a.goal_id === goal.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const rules = data.rules.filter((r) => r.goal_id === goal.id && r.active);
  const facts: [string, string, string?][] = [
    ['Reste à réunir', money(progress.remaining)],
    ['Date cible', goal.target_date ? date(goal.target_date) : 'Aucune'],
    ['Effort nécessaire', progress.required === null || progress.remaining === 0 ? '–' : `${money(progress.required)} par mois`, 'Reste à réunir ÷ mois restants.'],
    ['Conseillé pour toi', progress.recommended === null ? 'Après un mois complet' : `${money(progress.recommended)} par mois`, "Selon ton épargne moyenne, objectifs plus prioritaires servis d'abord."],
    ['Rythme actuel', progress.pace > 0 ? `${money(progress.pace)} par mois` : 'Aucun', progress.paceSource === 'planned' ? 'Versements planifiés.' : progress.paceSource === 'history' ? 'Moyenne de tes derniers versements.' : undefined],
    ['Fin estimée', progress.remaining === 0 ? 'Atteint' : progress.estimatedDate ? monthLabel(progress.estimatedDate) : 'Pas encore estimable', progress.estimatedDate && progress.remaining > 0 ? 'Estimation, si le rythme se maintient.' : undefined],
  ];

  return (
    <Page title={goal.name} back="/objectifs" action={<IconButton label="Modifier l'objectif" onClick={() => setSheet('edit')}><Pencil className="size-5" /></IconButton>}>
      {goal.description && <p className="mb-3 max-w-prose text-muted">{goal.description}</p>}
      <p className="text-4xl font-bold tracking-tight">{money(progress.allocated)}</p>
      <p className="mt-1 mb-3 text-muted">sur {money(goal.target_amount)}, soit {formatPercent(progress.pct)}</p>
      <Progress value={progress.pct} tone={progress.health === 'reached' ? 'good' : 'goal'} label="Avancement" />
      <div className="mt-3"><Badge tone={h.tone} icon={h.icon}>{goal.status === 'cancelled' ? 'Annulé' : goal.status === 'completed' ? 'Terminé' : h.label}</Badge></div>
      {goal.status !== 'cancelled' && <div className="mt-5 flex flex-wrap gap-3"><Button onClick={() => setSheet('contribute')}>Verser ou libérer</Button>{progress.remaining > 0 && <Button variant="secondary" onClick={() => setSheet('plan')}>Planifier un versement régulier</Button>}</div>}

      {alt && (
        <Section title="Pour y arriver" className="mt-8">
          <p className="mb-3 text-muted">{progress.health === 'overdue' ? 'La date cible est passée. Trois options :' : progress.health === 'unplanned' ? 'Aucun versement ne va vers cet objectif pour le moment.' : 'Au rythme actuel, la date cible sera manquée. Trois options :'}</p>
          <ul className="divided">
            <li className="py-3"><strong className="font-semibold">Verser {money(alt.monthly)} par mois</strong><span className="block text-sm text-muted">{progress.health === 'overdue' ? 'Le reste, en une fois.' : 'La date cible est tenue.'}</span></li>
            {alt.date && <li className="py-3"><strong className="font-semibold">Repousser la date à {monthLabel(alt.date)}</strong><span className="block text-sm text-muted">Ton rythme actuel suffit alors.</span></li>}
            {alt.amount !== null && <li className="py-3"><strong className="font-semibold">Viser {money(alt.amount, { round: true })}</strong><span className="block text-sm text-muted">Ce que ton rythme permet d'ici la date cible.</span></li>}
          </ul>
        </Section>
      )}
      <Section title="Détail" className="mt-8"><dl className="divided">{facts.map(([k, v, hint]) => <div key={k} className="flex items-start justify-between gap-4 py-3"><dt>{k}{hint && <span className="block text-sm text-muted">{hint}</span>}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl></Section>
      {rules.length > 0 && <Section title="Versements planifiés"><ul className="divided">{rules.map((r) => <li key={r.id} className="flex justify-between py-3"><span>{frequencyLabel(r)}</span><span className="font-semibold">{money(r.amount)}</span></li>)}</ul></Section>}
      <Section title="Versements">
        {history.length === 0 ? <Empty title="Aucun versement">Verse un premier montant, même petit : l'estimation se calcule à partir de ton rythme réel.</Empty> : (
          <ul className="divided">{history.map((a) => <li key={a.id} className="flex min-h-14 items-center gap-3"><span className="flex-1">{date(a.date)}<span className="block text-sm text-muted">{a.note ?? (a.transaction_id ? 'Avec transfert entre comptes' : 'Réservation sans transfert')}</span></span><span className="font-semibold">{money(a.amount, { sign: true })}</span><IconButton label={`Supprimer le versement du ${date(a.date)}`} onClick={() => setRemoving(a)}><Trash2 className="size-5" /></IconButton></li>)}</ul>
        )}
      </Section>
      {goal.notes && <Section title="Notes"><p className="max-w-prose whitespace-pre-wrap">{goal.notes}</p></Section>}
      <Section title="Supprimer cet objectif"><p className="mb-3 text-muted">Les transferts déjà faits entre tes comptes sont conservés.</p><Button variant="danger" onClick={() => setSheet('delete')}>Supprimer</Button></Section>

      {sheet === 'edit' && <GoalSheet goal={goal} onClose={() => setSheet(null)} />}
      {sheet === 'contribute' && <ContributionSheet progress={progress} onClose={() => setSheet(null)} />}
      {sheet === 'plan' && <RuleSheet preset={{ type: 'goal_contribution', goal_id: goal.id, amount: progress.recommended || progress.required || undefined }} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <ConfirmSheet title={`Supprimer « ${goal.name} » ?`} confirm="Supprimer" busy={busy} onClose={() => setSheet(null)} onConfirm={async () => { if (await run(() => api.remove('savings_goals', goal.id), { refresh: 'savings_goals', done: 'Objectif supprimé' })) navigate('/objectifs', { replace: true }); }}><p>Les {money(progress.allocated)} réservés redeviennent libres. L'historique des versements sera perdu. Pour le garder, change plutôt l'état en « Annulé ».</p></ConfirmSheet>}
      {removing && <ConfirmSheet title="Supprimer ce versement ?" confirm="Supprimer" busy={busy} onClose={() => setRemoving(null)} onConfirm={async () => { if (await run(() => (removing.transaction_id ? api.remove('transactions', removing.transaction_id) : api.remove('goal_allocations', removing.id)), { refresh: 'goal_allocations', done: 'Versement supprimé' })) setRemoving(null); }}><p>{money(removing.amount, { sign: true })} du {date(removing.date)}. {removing.transaction_id && "Le transfert entre tes comptes sera aussi annulé."}</p></ConfirmSheet>}
    </Page>
  );
}
