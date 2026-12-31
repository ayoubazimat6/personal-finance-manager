import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Chart } from '../components/charts';
import { PeriodFilter, usePeriod } from '../components/PeriodFilter';
import { Button, ConfirmSheet, Empty, FormSheet, Page, Section, SelectField, Switch, TextField } from '../components/ui';
import { RuleSheet } from '../features/calendar/RuleSheet';
import { TransactionList } from '../features/transactions/TransactionList';
import { useAction, useData, useFormat } from '../hooks/useData';
import { useQuickAdd } from '../hooks/useQuickAdd';
import { inPeriod, monthLabel, monthShort } from '../lib/dates';
import { change, comparablePeriod, flows, monthlyFlows, occurrences } from '../lib/finance';
import { SOURCE_TYPES } from '../lib/labels';
import { formatPercent } from '../lib/money';
import * as api from '../services/api';
import type { IncomeSource, IncomeSourceType } from '../types/domain';

function SourceSheet({ source, onClose }: { source?: IncomeSource; onClose: () => void }) {
  const { run, busy } = useAction();
  const [name, setName] = useState(source?.name ?? '');
  const [type, setType] = useState<IncomeSourceType>(source?.type ?? 'salary');
  const [archived, setArchived] = useState(Boolean(source?.archived_at));
  const [deleting, setDeleting] = useState(false);
  if (deleting && source) return <ConfirmSheet title={`Supprimer « ${source.name} » ?`} confirm="Supprimer" busy={busy} onClose={() => setDeleting(false)} onConfirm={async () => { if (await run(() => api.remove('income_sources', source.id), { refresh: 'income_sources', done: 'Source supprimée' })) onClose(); }}><p>Possible seulement si aucun revenu n'y est rattaché. Sinon, archive-la.</p></ConfirmSheet>;
  return (
    <FormSheet title={source ? 'Modifier la source' : 'Nouvelle source de revenu'} submit="Enregistrer" busy={busy} disabled={!name.trim()} onClose={onClose} danger={source && <Button variant="danger" onClick={() => setDeleting(true)}>Supprimer</Button>}
      onSubmit={async () => { if (await run(() => api.save('income_sources', { ...(source && { id: source.id }), name: name.trim(), type, archived_at: archived ? source?.archived_at ?? new Date().toISOString() : null }), { refresh: 'income_sources', done: 'Source enregistrée' })) onClose(); }}>
      <TextField label="Nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Employeur, client, boutique…" required />
      <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value as IncomeSourceType)}>{Object.entries(SOURCE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
      {source && <Switch label="Archivée" hint="Elle n'est plus proposée à la saisie." checked={archived} onChange={setArchived} />}
    </FormSheet>
  );
}

export default function IncomePage() {
  const data = useData();
  const { money } = useFormat();
  const add = useQuickAdd();
  const period = usePeriod('6-months');
  const [sheet, setSheet] = useState<{ source?: IncomeSource } | 'plan' | null>(null);
  const now = useMemo(() => flows(data, period.period), [data, period.period]);
  const before = useMemo(() => { const p = comparablePeriod(data, period.period); return p && flows(data, p); }, [data, period.period]);
  const delta = before && change(now.income, before.income);

  const { bySource, expected, received } = useMemo(() => {
    // Attendu : toutes les échéances de revenu de la période, au montant prévu, sauf celles annulées.
    const planned = occurrences(data, period.period.from, period.period.to).filter((o) => o.rule.type === 'income' && o.status !== 'skipped');
    const sum = (list: { amount: number }[]) => list.reduce((s, x) => s + x.amount, 0);
    const real = data.transactions.filter((t) => t.type === 'income' && inPeriod(t.date, period.period));
    const rows = [...data.sources, null].map((s) => ({ source: s, received: sum(real.filter((t) => t.income_source_id === (s?.id ?? null))), expected: sum(planned.filter((o) => o.rule.income_source_id === (s?.id ?? null))) }));
    return { bySource: rows.filter((r) => r.source || r.received || r.expected).sort((a, b) => b.received - a.received), expected: sum(planned), received: sum(real.filter((t) => t.recurring_id)) };
  }, [data, period.period]);

  const rows = monthlyFlows(data, period.period).map((m) => ({ label: monthShort(m.month), full: monthLabel(m.month), income: m.income }));
  const recent = data.transactions.filter((t) => t.type === 'income' && inPeriod(t.date, period.period)).slice(0, 20);

  return (
    <Page title="Revenus" action={<Button onClick={() => add({ preset: { type: 'income' } })}><Plus className="size-5" aria-hidden />Ajouter</Button>}>
      <PeriodFilter value={period} />
      <p className="text-muted">Reçu sur la période</p>
      <p className="text-4xl font-bold tracking-tight">{money(now.income)}</p>
      <p className="mt-1 text-muted">{delta === null ? 'Pas de période précédente à comparer.' : delta === 0 ? 'Identique à la période précédente.' : `${formatPercent(delta, true)} par rapport à la période précédente (${money(before!.income, { round: true })}).`}</p>
      {expected > 0 && <dl className="mt-6 grid grid-cols-2 border-y py-3"><div><dt className="text-sm text-muted">Revenus planifiés attendus</dt><dd className="text-xl font-semibold">{money(expected)}</dd></div><div><dt className="text-sm text-muted">Dont déjà reçus</dt><dd className="text-xl font-semibold">{money(received)}</dd></div></dl>}
      <div className="mt-10"><Chart title="Évolution des revenus" kind="bars" rows={rows} series={[{ key: 'income', label: 'Revenus', color: 'var(--income)' }]} format={money} /></div>
      <Section title="Sources" className="mt-10" action={<Button variant="ghost" onClick={() => setSheet({})}><Plus className="size-5" aria-hidden />Nouvelle source</Button>}>
        {bySource.length === 0 ? <Empty title="Aucune source">Facultatif : une source permet de comparer ton salaire, tes missions ou ta boutique.</Empty> : (
          <ul className="divided">{bySource.map(({ source, received: r, expected: e }) => (
            <li key={source?.id ?? 'none'}><button type="button" disabled={!source} onClick={() => source && setSheet({ source })} className="row-link w-[calc(100%+1.5rem)]"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{source?.name ?? 'Sans source'}</span><span className="block text-sm text-muted">{source ? SOURCE_TYPES[source.type] : 'Revenus non rattachés'}{source?.archived_at && ', archivée'}</span></span><span className="text-right"><span className="block font-semibold">{money(r)}</span>{e > 0 && <span className="block text-sm text-muted">sur {money(e)} attendus</span>}</span></button></li>
          ))}</ul>
        )}
      </Section>
      <Section title="Revenus réguliers"><p className="mb-3 text-muted">Planifie ton salaire : tu verras ce qui est attendu et ce qui est reçu.</p><Button variant="secondary" onClick={() => setSheet('plan')}>Planifier un revenu</Button></Section>
      <Section title="Derniers revenus">{recent.length ? <TransactionList transactions={recent} /> : <Empty title="Aucun revenu sur cette période" />}</Section>
      {sheet === 'plan' ? <RuleSheet preset={{ type: 'income' }} onClose={() => setSheet(null)} /> : sheet && <SourceSheet source={sheet.source} onClose={() => setSheet(null)} />}
    </Page>
  );
}
