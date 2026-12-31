import { CircleAlert, CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { Chart } from '../components/charts';
import { PeriodFilter, usePeriod } from '../components/PeriodFilter';
import { AmountField, Badge, cx, Empty, Page, Section, useAmount } from '../components/ui';
import { CategoryBars } from '../features/analytics/CategoryBars';
import { useData, useFormat } from '../hooks/useData';
import { addMonths, dayShort, endOfMonth, monthLabel, monthName, monthShort, monthShortYear, monthsIn } from '../lib/dates';
import { affordability, baseline, byCategory, comparablePeriod, flows, goalsProgress, healthIndicators, history, horizons, MIN_HISTORY_DAYS, monthEnd, monthlyAverage, monthlyFlows, pendingUntil, project, situation, type HealthIndicator, type HealthStatus } from '../lib/finance';
import { formatPercent, percent } from '../lib/money';

const VIEWS = [['depenses', 'Dépenses'], ['epargne', 'Épargne'], ['patrimoine', 'Patrimoine'], ['previsions', 'Prévisions'], ['sante', 'Santé']] as const;
type View = (typeof VIEWS)[number][0];

export default function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const view: View = VIEWS.find(([k]) => k === params.get('vue'))?.[0] ?? 'depenses';
  const period = usePeriod('6-months');
  return (
    <Page title="Analyses">
      <nav aria-label="Analyses" className="-mx-4 mb-6 overflow-x-auto border-b px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-3 text-[0.95rem] sm:gap-6 sm:text-base">{VIEWS.map(([key, label]) => <li key={key}><button type="button" aria-current={view === key ? 'page' : undefined} onClick={() => setParams((p) => { p.set('vue', key); return p; }, { replace: true })} className={cx('min-h-11 border-b-3 font-medium', view === key ? 'border-accent text-ink' : 'border-transparent text-muted')}>{label}</button></li>)}</ul>
      </nav>
      {(view === 'depenses' || view === 'epargne' || view === 'patrimoine') && <PeriodFilter value={period} />}
      {view === 'depenses' && <Expenses period={period.period} />}
      {view === 'epargne' && <Savings period={period.period} />}
      {view === 'patrimoine' && <NetWorth period={period.period} />}
      {view === 'previsions' && <Forecast />}
      {view === 'sante' && <Health />}
    </Page>
  );
}

type P = { period: { from: string; to: string } };
function Figures({ items }: { items: [string, string, string?][] }) {
  return <dl className="mb-10 grid grid-cols-2 border-t sm:grid-cols-4">{items.map(([k, v, d]) => <div key={k} className="border-b py-3 pr-3"><dt className="text-sm text-muted">{k}</dt><dd className="text-xl font-semibold wrap-break-word">{v}</dd>{d && <dd className="text-sm text-muted">{d}</dd>}</div>)}</dl>;
}
function useMonths(period: P['period']) {
  const data = useData();
  return useMemo(() => {
    const months = monthlyFlows(data, period);
    const label = monthsIn(period).length > 12 ? monthShortYear : monthShort;
    return months.map((m) => ({ ...m, label: label(m.month), full: monthLabel(m.month), planned: m.expenses - m.unexpected, net: m.cashIn - m.cashOut, rate: m.savingsRate }));
  }, [data, period]);
}

function Expenses({ period }: P) {
  const data = useData();
  const { money } = useFormat();
  const rows = useMonths(period);
  const f = useMemo(() => flows(data, period), [data, period]);
  const totals = useMemo(() => byCategory(data, period), [data, period]);
  const previous = useMemo(() => { const before = comparablePeriod(data, period); return before ? byCategory(data, before) : undefined; }, [data, period]);
  const unexpected = useMemo(() => byCategory(data, period, 'expense', (t) => t.is_unexpected), [data, period]);
  const average = rows.length ? Math.round(f.expenses / rows.length) : 0;
  const rateWithout = percent(f.saved + f.unexpected, f.income);
  const goals = goalsProgress(data).filter((g) => g.goal.status === 'active' && g.remaining > 0 && g.required);
  if (f.expenses === 0) return <Empty title="Aucune dépense sur cette période">Choisis une autre période, ou ajoute tes premières dépenses.</Empty>;
  return (
    <>
      <Figures items={[['Total', money(f.expenses)], ['Moyenne par mois', money(average, { round: true })], ['Charges fixes', formatPercent(percent(f.fixed, f.expenses)), money(f.fixed, { round: true })], ['Imprévus', formatPercent(percent(f.unexpected, f.expenses)), money(f.unexpected, { round: true })]]} />
      <div className="grid gap-12 lg:grid-cols-2">
        <Chart title="Évolution des dépenses" kind="bars" rows={rows} series={[{ key: 'expenses', label: 'Dépenses', color: 'var(--expense)' }]} format={money} reference={rows.length > 1 ? { value: average, label: `Moyenne ${money(average, { round: true })}` } : undefined} />
        <Chart title="Fixes et variables" kind="stacked" rows={rows} series={[{ key: 'variable', label: 'Variables', color: 'var(--expense)' }, { key: 'fixed', label: 'Fixes', color: 'var(--highlight)' }]} format={money} note="Le caractère fixe ou variable se règle sur chaque catégorie." />
        <section aria-label="Par catégorie"><h3 className="mb-2 font-semibold">Par catégorie et sous-catégorie</h3><CategoryBars totals={totals} previous={previous} /></section>
        <div>
          <Chart title="Prévues et imprévues" kind="stacked" rows={rows} series={[{ key: 'planned', label: 'Prévues', color: 'var(--expense)' }, { key: 'unexpected', label: 'Imprévues', color: 'var(--highlight)' }]} format={money} />
          {f.unexpected > 0 && (
            <div className="mt-8">
              <h3 className="mb-2 font-semibold">D'où viennent les imprévus</h3>
              <CategoryBars totals={unexpected} color="var(--highlight)" />
              <p className="mt-3 max-w-prose rounded-lg bg-sunken p-3">
                {rateWithout !== null && f.savingsRate !== null ? <>Sans ces imprévus, ton taux d'épargne serait de {formatPercent(rateWithout)} au lieu de {formatPercent(f.savingsRate)}. </> : null}
                {goals[0] && <>Ils représentent {String(Math.round((f.unexpected / goals[0].required!) * 10) / 10).replace('.', ',')} mois d'effort pour « {goals[0].goal.name} ».</>}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Savings({ period }: P) {
  const data = useData();
  const { money } = useFormat();
  const rows = useMonths(period);
  const f = useMemo(() => flows(data, period), [data, period]);
  const year = useMemo(() => flows(data, { from: `${data.today.slice(0, 4)}-01-01`, to: data.today }), [data]);
  const goals = goalsProgress(data).filter((g) => g.goal.status !== 'cancelled');
  const reached = goals.filter((g) => g.health === 'reached').length;
  return (
    <>
      <Figures items={[['Épargne sur la période', money(f.saved)], ["Taux d'épargne", formatPercent(f.savingsRate), `Objectif : ${data.settings.savings_rate_target} %`], ['Moyenne par mois', money(rows.length ? Math.round(f.saved / rows.length) : 0, { round: true })], [`Depuis janvier`, money(year.saved, { round: true }), goals.length ? `${reached} objectif${reached > 1 ? 's' : ''} atteint${reached > 1 ? 's' : ''} sur ${goals.length}` : undefined]]} />
      <div className="grid gap-12 lg:grid-cols-2">
        <Chart title="Épargne par mois" kind="bars" rows={rows} series={[{ key: 'saved', label: 'Épargne', color: 'var(--savings)' }]} format={money} note="Revenus − dépenses. Négatif : tu as puisé dans tes réserves." />
        <Chart title="Taux d'épargne" kind="line" rows={rows.filter((r) => r.rate !== null)} series={[{ key: 'rate', label: "Taux d'épargne", color: 'var(--savings)' }]} format={(v) => formatPercent(v)} tick={(v) => `${v} %`} reference={{ value: data.settings.savings_rate_target, label: `Objectif ${data.settings.savings_rate_target} %` }} empty="Aucun revenu sur cette période." />
        <Chart title="Revenus par mois" kind="bars" rows={rows} series={[{ key: 'income', label: 'Revenus', color: 'var(--income)' }]} format={money} />
        <Chart title="Argent entré et sorti" kind="bars" rows={rows} series={[{ key: 'cashIn', label: 'Entré', color: 'var(--income)' }, { key: 'cashOut', label: 'Sorti', color: 'var(--expense)' }]} format={money} note={`Mouvements réels des comptes, emprunts et remboursements compris. Solde de la période : ${money(f.cashIn - f.cashOut, { sign: true })}.`} />
      </div>
    </>
  );
}

function NetWorth({ period }: P) {
  const data = useData();
  const { money } = useFormat();
  const s = useMemo(() => situation(data), [data]);
  const rows = useMemo(() => {
    const label = monthsIn(period).length > 12 ? monthShortYear : monthShort;
    return history(data, period.from, period.to).map((h) => ({ ...h, label: label(h.month), full: monthLabel(h.month) }));
  }, [data, period]);
  const goals = goalsProgress(data).filter((g) => g.goal.status === 'active');
  return (
    <>
      <Figures items={[['Patrimoine net', money(s.netWorth)], ['Sur tes comptes', money(s.total)], ['Je dois', money(s.owed)], ['On me doit', money(s.receivable)]]} />
      <div className="grid gap-12 lg:grid-cols-2">
        <Chart title="Patrimoine net" kind="area" rows={rows} series={[{ key: 'netWorth', label: 'Patrimoine net', color: 'var(--highlight)' }]} format={money} note="Comptes − dettes + argent qu'on te doit, en fin de mois." />
        <Chart title="Argent sur les comptes d'épargne" kind="area" rows={rows} series={[{ key: 'savings', label: 'Épargne', color: 'var(--savings)' }]} format={money} />
        {data.loans.length > 0 && <Chart title="Dettes et créances" kind="line" rows={rows} series={[{ key: 'owed', label: 'Je dois', color: 'var(--expense)' }, { key: 'receivable', label: 'On me doit', color: 'var(--income)' }]} format={money} />}
        {goals.length > 0 && <section aria-label="Objectifs"><h3 className="mb-3 font-semibold">Avancement des objectifs</h3><ul className="space-y-4">{goals.map((g) => <li key={g.goal.id}><span className="flex justify-between gap-3"><span className="truncate">{g.goal.name}</span><span className="font-semibold">{formatPercent(g.pct)}</span></span><span aria-hidden className="mt-1.5 block h-2 rounded-r bg-line"><span className="block h-full rounded-r" style={{ width: `${g.pct}%`, background: 'var(--goal)' }} /></span></li>)}</ul></section>}
      </div>
    </>
  );
}

function Forecast() {
  const data = useData();
  const { money, date } = useFormat();
  const base = useMemo(() => baseline(data), [data]);
  const end = useMemo(() => monthEnd(data), [data]);
  const steps = useMemo(() => horizons(data), [data]);
  const horizon = endOfMonth(addMonths(data.today, 2));
  const rows = useMemo(() => project(data, horizon).map((p) => ({ label: dayShort(p.date), full: date(p.date), available: p.available })), [data, horizon, date]);
  const debts = useMemo(() => pendingUntil(data, addMonths(data.today, 3)).filter((o) => o.rule.type === 'loan_payment' && data.loans.find((l) => l.id === o.rule.loan_id)?.direction === 'owed'), [data]);
  const monthly = (total: number) => Math.round((total / base.days) * (365 / 12));
  const amount = useAmount();
  const answer = amount.cents && amount.cents > 0 ? affordability(data, amount.cents) : null;
  const goals = goalsProgress(data).filter((g) => g.goal.status === 'active' && g.estimatedDate && g.remaining > 0);

  return (
    <>
      <p className="mb-6 max-w-prose rounded-lg bg-sunken p-3">Tout ce qui suit est une <strong>estimation</strong>, pas une garantie : ton solde réel, plus ce que tu as planifié, moins tes habitudes de dépense.</p>
      <Section title="Puis-je me le permettre ?">
        <div className="max-w-md"><AmountField label="Montant de la dépense envisagée" state={amount} unit={data.settings.currency_label} /></div>
        {answer && (
          <div className="mt-4 max-w-prose" role="status">
            <Badge tone={answer.verdict === 'yes' ? 'good' : answer.verdict === 'savings' ? 'warn' : 'bad'} icon={answer.verdict === 'yes' ? <CircleCheck className="size-4" /> : answer.verdict === 'savings' ? <TriangleAlert className="size-4" /> : <CircleAlert className="size-4" />}>
              {answer.verdict === 'yes' ? 'Oui, sans toucher à ton épargne' : answer.verdict === 'savings' ? 'Seulement en puisant dans ton épargne libre' : "Non, pas sans toucher à l'argent réservé"}
            </Badge>
            <p className="mt-1">Il te resterait {money(answer.availableAfter)} disponibles aujourd'hui, et {money(answer.lowestAfter, { round: true })} au plus bas, vers le {dayShort(answer.lowestDate)} (estimation).</p>
          </div>
        )}
      </Section>
      <div className="mt-10"><Figures items={[['Disponible fin de mois', money(end.available, { round: true }), 'Estimation'], ['Solde total fin de mois', money(end.total, { round: true }), 'Estimation'], ['Au plus bas', money(end.lowest.available, { round: true }), `Vers le ${dayShort(end.lowest.date)}`], ['Épargnable maintenant', money(end.safeToSave, { round: true }), `Sans passer sous zéro d'ici fin ${monthName(addMonths(data.today, 1))}`]]} /></div>
      <Chart title="Argent disponible estimé" kind="area" estimated rows={rows} series={[{ key: 'available', label: 'Disponible (estimé)', color: 'var(--income)' }]} format={(v) => money(v, { round: true })} note={`Jusqu'au ${date(horizon)}. Les revenus non planifiés ne sont pas comptés.`} />
      <Section title="À plus long terme">
        <div className="overflow-x-auto"><table className="w-full text-[0.95rem]"><thead><tr className="border-b text-left text-sm text-muted"><th className="py-2 font-medium">Dans</th><th className="py-2 pl-3 text-right font-medium">Épargne ajoutée</th><th className="py-2 pl-3 text-right font-medium">Solde total</th><th className="py-2 pl-3 text-right font-medium">Patrimoine net</th></tr></thead>
          <tbody>{steps.map((h) => <tr key={h.months} className="border-b last:border-0"><th scope="row" className="py-3 text-left font-medium">{h.months} mois</th><td className="py-3 pl-3 text-right font-semibold whitespace-nowrap">{money(h.saved, { sign: true, round: true })}</td><td className="py-3 pl-3 text-right whitespace-nowrap">{money(h.total, { round: true })}</td><td className="py-3 pl-3 text-right whitespace-nowrap">{money(h.netWorth, { round: true })}</td></tr>)}</tbody></table></div>
      </Section>
      {debts.length > 0 && <Section title="Remboursements à venir"><p className="text-muted">Sur 3 mois, {money(debts.reduce((s, o) => s + o.amount, 0))} sortiront pour tes dettes, en {debts.length} échéance{debts.length > 1 ? 's' : ''}. Ce montant est déjà compris dans les estimations.</p></Section>}
      {goals.length > 0 && <Section title="Fin estimée des objectifs"><ul className="divided">{goals.map((g) => <li key={g.goal.id} className="flex justify-between gap-3 py-3"><span>{g.goal.name}</span><span className="font-semibold">{monthLabel(g.estimatedDate!)}</span></li>)}</ul></Section>}
      <Section title="Sur quoi reposent ces chiffres">
        <ul className="max-w-prose list-disc space-y-1 pl-5 text-muted">
          <li>{data.rules.filter((r) => r.active).length} opération(s) planifiée(s) active(s).</li>
          {base.sufficient ? <><li>Dépenses non planifiées : environ {money(monthly(base.expenses), { round: true })} par mois, observées sur {base.days} jours.</li><li>Revenus non planifiés : environ {money(monthly(base.income), { round: true })} par mois, comptés seulement au-delà de deux mois.</li></> : <li>Tes habitudes de dépense ne sont pas encore prises en compte : il faut au moins {MIN_HISTORY_DAYS} jours d'historique.</li>}
          <li>Les échéances en retard sont supposées réglées aujourd'hui.</li>
        </ul>
      </Section>
    </>
  );
}

const HEALTH: Record<HealthStatus, { tone: 'good' | 'warn' | 'bad' | 'neutral'; label: string; icon: typeof CircleHelp }> = {
  good: { tone: 'good', label: 'Bon', icon: CircleCheck }, watch: { tone: 'warn', label: 'À surveiller', icon: TriangleAlert }, alert: { tone: 'bad', label: 'Fragile', icon: CircleAlert }, unknown: { tone: 'neutral', label: 'Pas assez de données', icon: CircleHelp },
};
function Health() {
  const data = useData();
  const { money } = useFormat();
  const list = useMemo(() => healthIndicators(data), [data]);
  const average = monthlyAverage(data);
  const value = (h: HealthIndicator) => (h.value === null ? '–' : h.unit === '%' ? formatPercent(h.value) : h.unit === 'mois' ? `${String(h.value).replace('.', ',')} mois` : money(h.value, { sign: true, round: true }));
  return (
    <>
      <p className="mb-4 max-w-prose text-muted">Six repères indépendants, avec leur calcul. Pas de note globale : elle cacherait ce qui mérite ton attention.</p>
      <ul className="divided">{list.map((h) => { const s = HEALTH[h.status]; return <li key={h.key} className="grid gap-x-6 py-5 sm:grid-cols-[1fr_auto]"><div><h2 className="font-semibold">{h.label}</h2><p className="mt-1 max-w-prose text-sm text-muted">{h.method} {h.thresholds}</p></div><div className="mt-2 flex items-baseline gap-4 sm:mt-0 sm:block sm:text-right"><p className="text-2xl font-semibold whitespace-nowrap">{value(h)}</p><Badge tone={s.tone} icon={<s.icon className="size-4" aria-hidden />}>{s.label}</Badge></div></li>; })}</ul>
      {average && <p className="mt-6 text-sm text-muted">Mois moyen de référence : {money(average.income, { round: true })} de revenus, {money(average.expenses, { round: true })} de dépenses.</p>}
    </>
  );
}
