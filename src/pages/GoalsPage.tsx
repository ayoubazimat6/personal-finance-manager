import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/Icon';
import { Badge, Button, Empty, IconButton, Page, Progress, Section } from '../components/ui';
import { GoalSheet } from '../features/goals/GoalSheet';
import { GOAL_HEALTH } from '../features/goals/goalStatus';
import { useAction, useData, useFormat } from '../hooks/useData';
import { monthLabel } from '../lib/dates';
import { goalsProgress, situation, type GoalProgress } from '../lib/finance';
import { formatPercent } from '../lib/money';
import * as api from '../services/api';

export default function GoalsPage() {
  const data = useData();
  const { money } = useFormat();
  const { run, busy } = useAction();
  const [creating, setCreating] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const goals = useMemo(() => goalsProgress(data), [data]);
  const s = useMemo(() => situation(data), [data]);
  const live = goals.filter((g) => g.goal.status === 'active' || g.goal.status === 'paused');
  const done = goals.filter((g) => g.goal.status === 'completed' || g.goal.status === 'cancelled');

  const move = (index: number, by: number) => {
    const ids = live.map((g) => g.goal.id);
    [ids[index], ids[index + by]] = [ids[index + by]!, ids[index]!];
    void run(() => api.reorderGoals([...ids, ...done.map((g) => g.goal.id)]), { refresh: 'savings_goals' });
  };
  const row = (p: GoalProgress) => {
    const h = GOAL_HEALTH[p.health];
    return (
      <Link key={p.goal.id} to={`/objectifs/${p.goal.id}`} className="row-link items-start py-4">
        <span className="mt-0.5 text-accent"><Icon name={p.goal.icon} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3"><span className="truncate font-medium">{p.goal.name}</span><span className="font-semibold">{formatPercent(p.pct)}</span></span>
          <span className="my-2 block"><Progress value={p.pct} tone={p.health === 'reached' ? 'good' : 'goal'} label={`Avancement de ${p.goal.name}`} /></span>
          <span className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-muted">{money(p.allocated, { round: true })} sur {money(p.goal.target_amount, { round: true })}</span>{p.goal.target_date && <span className="text-muted">{monthLabel(p.goal.target_date)}</span>}</span>
          <span className="flex flex-wrap justify-between gap-x-3 text-sm"><Badge tone={h.tone} icon={h.icon}>{p.goal.status === 'cancelled' ? 'Annulé' : h.label}</Badge>{p.required !== null && p.remaining > 0 && p.goal.status === 'active' && <span>{money(p.required, { round: true })} par mois</span>}</span>
        </span>
      </Link>
    );
  };

  return (
    <Page title="Objectifs" action={<Button onClick={() => setCreating(true)}><Plus className="size-5" aria-hidden />Nouvel objectif</Button>}>
      {goals.length === 0 ? (
        <Empty title="Aucun objectif" action={<Button onClick={() => setCreating(true)}>Créer un objectif</Button>}>Voiture, mariage, voyage, réserve d'urgence : donne un montant et une date, l'application calcule l'effort mensuel.</Empty>
      ) : (
        <>
          <dl className="mb-8 grid grid-cols-2 border-y py-3">
            <div><dt className="text-sm text-muted">Réservé aux objectifs</dt><dd className="text-xl font-semibold">{money(s.reserved)}</dd></div>
            <div><dt className="text-sm text-muted">Épargne non affectée</dt><dd className="text-xl font-semibold">{money(s.freeSavings)}</dd></div>
          </dl>
          {live.length > 0 && (
            <Section title="Par priorité" action={live.length > 1 && <Button variant="ghost" onClick={() => setOrdering(!ordering)}>{ordering ? 'Terminé' : "Changer l'ordre"}</Button>}>
              {ordering ? (
                <ol className="divided">{live.map((p, i) => <li key={p.goal.id} className="flex min-h-14 items-center gap-3"><span className="w-5 text-muted">{i + 1}</span><span className="flex-1 truncate font-medium">{p.goal.name}</span><IconButton label={`Monter ${p.goal.name}`} disabled={i === 0 || busy} onClick={() => move(i, -1)}><ArrowUp className="size-5" /></IconButton><IconButton label={`Descendre ${p.goal.name}`} disabled={i === live.length - 1 || busy} onClick={() => move(i, 1)}><ArrowDown className="size-5" /></IconButton></li>)}</ol>
              ) : <div className="divided">{live.map(row)}</div>}
            </Section>
          )}
          {done.length > 0 && <Section title="Terminés et annulés"><div className="divided">{done.map(row)}</div></Section>}
        </>
      )}
      {creating && <GoalSheet onClose={() => setCreating(false)} />}
    </Page>
  );
}
