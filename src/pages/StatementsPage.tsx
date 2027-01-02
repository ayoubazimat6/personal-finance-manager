import { ChevronLeft, ChevronRight, Download, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Chart } from '../components/charts';
import { useToast } from '../components/Toast';
import { Button, cx, Empty, IconButton, Loading, Page, Section, Segmented, Switch, TextField } from '../components/ui';
import { CategoryBars } from '../features/analytics/CategoryBars';
import { composeStatement, rangeText } from '../features/statements/document';
import { PdfPage } from '../features/statements/PdfPreview';
import { beforeLabel, fileName, KINDS, periodAround, periodTitle, readPeriod, shiftPeriod, type PeriodKind } from '../features/statements/periods';
import { RangeSheet } from '../features/statements/RangeSheet';
import type { Measure, Op } from '../features/statements/sheet';
import { useData, useFormat } from '../hooks/useData';
import { saveBlob } from '../lib/csv';
import { dayShort, isIsoDate, monthLabel, monthShort, monthShortYear } from '../lib/dates';
import { firstDate, statement, type Statement } from '../lib/finance';
import { formatPercent } from '../lib/money';
import type { Period } from '../types/domain';

type View = 'resume' | 'pdf';

export default function StatementsPage() {
  const data = useData();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { kind, period } = useMemo(() => readPeriod(params, data.today), [params, data.today]);
  const view: View = params.get('vue') === 'pdf' ? 'pdf' : 'resume';
  const [withOperations, setWithOperations] = useState(true);
  const [working, setWorking] = useState<'save' | 'share' | null>(null);
  const s = useMemo(() => statement(data, period), [data, period]);
  const title = periodTitle(period, data.settings.date_format);

  const go = (next: { kind?: PeriodKind; period?: Period; view?: View }) => setParams((p) => {
    const k = next.kind ?? kind, range = next.period ?? (next.kind && next.kind !== 'dates' ? periodAround(next.kind, s?.until ?? data.today) : period);
    p.set('type', k); p.set('du', range.from); p.set('au', range.to); p.set('vue', next.view ?? view);
    return p;
  }, { replace: true });

  async function make(): Promise<File> {
    const { createMeasure, toPdf } = await import('../features/statements/pdf');
    const pages = composeStatement(data, s!, await createMeasure(), withOperations);
    return new File([await toPdf(pages, `Relevé, ${title}`)], fileName(period), { type: 'application/pdf' });
  }
  async function run(what: 'save' | 'share') {
    setWorking(what);
    try {
      const file = await make();
      if (what === 'share') await navigator.share({ files: [file], title: `Relevé, ${title}` });
      else { saveBlob(file.name, file); toast('Relevé téléchargé. Il contient tes finances : garde-le dans un endroit privé.'); }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast("Le PDF n'a pas pu être créé. Vérifie ta connexion, puis réessaie.", 'error');
    }
    setWorking(null);
  }
  const before = shiftPeriod(kind, period, -1), after = shiftPeriod(kind, period, 1);

  return (
    <Page title="Relevés" back="/plus">
      <div className="max-w-xl"><Segmented<PeriodKind> label="Type de période" value={kind} onChange={(k) => go({ kind: k })} options={KINDS} /></div>
      {kind === 'dates' && (
        <div className="mt-4 grid max-w-xl grid-cols-2 gap-3">
          <TextField label="Du" type="date" value={period.from} max={period.to} onChange={(e) => { if (isIsoDate(e.target.value)) go({ period: { from: e.target.value, to: e.target.value > period.to ? e.target.value : period.to } }); }} />
          <TextField label="Au" type="date" value={period.to} min={period.from} onChange={(e) => { if (isIsoDate(e.target.value)) go({ period: { from: e.target.value < period.from ? e.target.value : period.from, to: e.target.value } }); }} />
        </div>
      )}
      <div className="mt-4 flex items-center gap-1">
        <IconButton label="Période précédente" className="-ml-3" disabled={before.to < firstDate(data)} onClick={() => go({ period: before })}><ChevronLeft className="size-6" /></IconButton>
        <div className="min-w-0 flex-1 text-center sm:flex-none sm:text-left">
          <h2 className="text-xl font-bold wrap-break-word" aria-live="polite">{title}</h2>
          {s?.partial && <p className="text-sm text-muted">En cours, arrêté à aujourd'hui</p>}
        </div>
        <IconButton label="Période suivante" className="max-sm:-mr-3" disabled={after.from > data.today} onClick={() => go({ period: after })}><ChevronRight className="size-6" /></IconButton>
      </div>

      {!s ? <div className="mt-6"><Empty title="Pas de relevé pour cette période">{period.from > data.today ? "Elle n'a pas encore commencé." : "Le suivi dans l'application a commencé après."}</Empty></div> : (
        <>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button busy={working === 'save'} disabled={working !== null} onClick={() => void run('save')} className="flex-1 sm:flex-none"><Download className="size-5" aria-hidden />Télécharger le PDF</Button>
            {canShareFiles() && <Button variant="secondary" busy={working === 'share'} disabled={working !== null} onClick={() => void run('share')}><Share2 className="size-5" aria-hidden />Partager</Button>}
          </div>
          <div className="mt-2 max-w-xl"><Switch label="Joindre la liste des opérations" hint={`${s.operations.length} opération${s.operations.length > 1 ? 's' : ''} sur la période`} checked={withOperations} onChange={setWithOperations} /></div>
          <nav aria-label="Affichage" className="mt-4 mb-6 border-b"><ul className="flex gap-6">{([['resume', 'Résumé'], ['pdf', 'Aperçu du PDF']] as const).map(([key, label]) => <li key={key}><button type="button" aria-current={view === key ? 'page' : undefined} onClick={() => go({ view: key })} className={cx('min-h-11 border-b-3 font-medium', view === key ? 'border-accent text-ink' : 'border-transparent text-muted')}>{label}</button></li>)}</ul></nav>
          {view === 'pdf' ? <Preview s={s} withOperations={withOperations} /> : <Summary s={s} />}
        </>
      )}
    </Page>
  );
}

function canShareFiles(): boolean {
  try { return Boolean(navigator.canShare?.({ files: [new File([''], 'releve.pdf', { type: 'application/pdf' })] })); } catch { return false; }
}

function Preview({ s, withOperations }: { s: Statement; withOperations: boolean }) {
  const data = useData();
  const [measure, setMeasure] = useState<{ run: Measure } | 'error' | null>(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    let active = true;
    void import('../features/statements/pdf').then((m) => m.createMeasure()).then((run) => { if (active) setMeasure({ run }); }, () => { if (active) setMeasure('error'); });
    return () => { active = false; };
  }, []);
  const pages = useMemo<Op[][]>(() => (measure && measure !== 'error' ? composeStatement(data, s, measure.run, withOperations) : []), [measure, data, s, withOperations]);
  if (measure === 'error') return <Empty title="L'aperçu n'a pas pu s'ouvrir">Vérifie ta connexion, puis recharge la page.</Empty>;
  if (!measure) return <Loading label="Préparation du PDF" />;
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3"><p className="text-muted">{pages.length} pages</p><Button variant="ghost" aria-pressed={large} onClick={() => setLarge(!large)} className="sm:hidden">{large ? 'Réduire' : 'Agrandir'}</Button></div>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" tabIndex={0} role="group" aria-label="Pages du relevé"><div className={cx('space-y-5', large ? 'w-[200%]' : 'max-w-3xl')}>{pages.map((ops, i) => <PdfPage key={i} ops={ops} label={`Page ${i + 1} sur ${pages.length}. Le même contenu est dans l'onglet Résumé.`} />)}</div></div>
    </>
  );
}

function Summary({ s }: { s: Statement }) {
  const { money, date } = useFormat();
  const [range, setRange] = useState(false);
  const { flows: f, daily: d, situation: t } = s;
  const round = (c: number, sign = false) => money(c, { sign, round: true });
  const versus = (before: number | undefined) => (before === undefined || !s.beforePeriod ? undefined : `contre ${round(before)} ${beforeLabel(s.period, s.beforePeriod, s.partial)}`);
  const figures: [string, string, string | undefined][] = [
    ['Revenus', money(f.income), versus(s.before?.income)], ['Dépenses', money(f.expenses), versus(s.before?.expenses)],
    ['Épargne', money(f.saved), f.savingsRate === null ? undefined : `${formatPercent(f.savingsRate)} des revenus`], [s.partial ? 'Solde à ce jour' : 'Solde final', money(s.end), `${money(s.end - s.start, { sign: true })} sur la période`],
  ];
  const average = d.perMonth !== null && d.perMonth !== d.total;
  const rows = s.trend.map((p) => ({ label: s.grain === 'day' ? dayShort(p.date) : (s.trend.length > 12 ? monthShortYear : monthShort)(p.date), full: s.grain === 'day' ? date(p.date) : monthLabel(p.date), income: p.income, expenses: p.expenses, daily: p.daily }));
  const lent = s.lent.filter((l) => l.end > 0), darets = s.darets.filter((x) => x.position > 0);
  const scale = d.max === null || d.perMonth === null ? 1 : Math.max(d.max * 1.3, d.perMonth * 1.05);
  return (
    <>
      <dl className="grid grid-cols-2 border-t lg:grid-cols-4">{figures.map(([k, v, note]) => <div key={k} className="border-b py-3 pr-3"><dt className="text-sm text-muted">{k}</dt><dd className="text-xl font-semibold wrap-break-word">{v}</dd>{note && <dd className="text-sm text-muted">{note}</dd>}</div>)}</dl>

      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        <section aria-labelledby="chemin">
          <h3 id="chemin" className="mb-2 text-lg font-semibold">Du solde de départ au solde final</h3>
          <dl className="divided">
            <Line label={`Au ${date(s.period.from)}`} value={money(s.start)} strong />
            {s.bridge.map((b) => <Line key={b.key} label={b.label} value={money(b.amount, { sign: true })} dot={b.amount > 0 ? 'var(--income)' : 'var(--expense)'} />)}
            <Line label={s.partial ? "Aujourd'hui" : `Au ${date(s.until)}`} value={money(s.end)} strong />
          </dl>
          {s.onCredit > 0 && <p className="mt-2 text-sm text-muted">{money(s.onCredit)} achetés à crédit comptent dans les dépenses, mais ne sont pas sortis de tes comptes.</p>}
        </section>

        <section aria-labelledby="quotidien">
          <h3 id="quotidien" className="mb-2 text-lg font-semibold">Dépenses du quotidien</h3>
          <p className="text-3xl font-bold tracking-tight">{money(average ? d.perMonth! : d.total)}</p>
          <p className="text-muted">{average && 'Par mois en moyenne, '}{money(d.perDay)} par jour. Alimentation, transport et autres charges variables, sans les imprévus.</p>
          {d.min !== null && d.max !== null && d.perMonth !== null && (
            <div className="mt-4">
              <div aria-hidden className="relative h-4 rounded bg-sunken">
                <span className="absolute inset-y-0 bg-accent/25" style={{ left: `${(d.min / scale) * 100}%`, width: `${((d.max - d.min) / scale) * 100}%` }} />
                <span className="absolute inset-y-1 left-0 rounded-r" style={{ width: `${(Math.max(0, d.perMonth) / scale) * 100}%`, background: d.status === 'above' ? 'var(--bad-mark)' : 'var(--expense)' }} />
              </div>
              <p className={cx('mt-2 font-semibold', d.status === 'above' && 'text-bad', d.status === 'within' && 'text-good')}>{rangeText(s, round)}</p>
              <p className="text-sm text-muted">Fourchette habituelle : {round(d.min)} à {round(d.max)} par mois.</p>
            </div>
          )}
          <Button variant="secondary" className="mt-4" onClick={() => setRange(true)}>{d.max === null ? 'Indiquer ma fourchette habituelle' : 'Modifier la fourchette'}</Button>
        </section>

        {rows.length > 1 && (s.grain === 'month'
          ? <Chart title="Revenus et dépenses" kind="bars" rows={rows} series={[{ key: 'income', label: 'Revenus', color: 'var(--income)' }, { key: 'expenses', label: 'Dépenses', color: 'var(--expense)' }]} format={(v) => money(v)} />
          : <Chart title="Quotidien, jour par jour" kind="bars" rows={rows} series={[{ key: 'daily', label: 'Quotidien', color: 'var(--expense)' }]} format={(v) => money(v)} empty="Aucune dépense du quotidien sur cette période." reference={d.total > 0 ? { value: d.perDay, label: `Moyenne ${money(d.perDay)}` } : undefined} />)}

        <section aria-labelledby="ou"><h3 id="ou" className="mb-2 text-lg font-semibold">Où est parti l'argent</h3>
          {s.expenses.length ? <CategoryBars totals={s.expenses} previous={s.expensesBefore ?? undefined} limit={6} /> : <Empty title="Aucune dépense sur cette période" />}
        </section>

        <section aria-labelledby="ailleurs">
          <h3 id="ailleurs" className="mb-2 text-lg font-semibold">Mon argent qui n'est pas avec moi</h3>
          {lent.length + darets.length === 0 ? <p className="text-muted">Aucun prêt ni daret à récupérer à cette date. Un prêt s'ajoute dans <Link to="/dettes" className="font-medium text-accent underline underline-offset-4">Dettes et prêts</Link>.</p> : (
            <dl className="divided">
              {lent.map((l) => <Line key={l.loan.id} label={l.loan.counterparty || l.loan.name} detail={l.loan.due_date ? `Prêt, à rendre le ${date(l.loan.due_date)}` : 'Prêt'} value={money(l.end)} />)}
              {darets.map((x) => <Line key={x.daret.id} label={x.daret.name} detail={`Daret, ${x.paidRounds} tour${x.paidRounds > 1 ? 's' : ''} sur ${x.daret.members}`} value={money(x.position)} />)}
              <Line label="Total à récupérer" value={money(t.receivable)} strong />
            </dl>
          )}
        </section>

        <section aria-labelledby="situation">
          <h3 id="situation" className="mb-2 text-lg font-semibold">Ma situation au {date(s.until)}</h3>
          <dl className="divided">
            <Line label="Disponible" value={money(t.available)} /><Line label="Réservé aux objectifs" value={money(t.reserved)} /><Line label="Épargne libre" value={money(t.freeSavings)} />
            <Line label="On me doit" value={money(t.receivable, { sign: true })} /><Line label="Je dois" value={money(-t.owed)} />
            <Line label="Patrimoine net" value={money(t.netWorth)} detail={s.netWorthBefore === null ? undefined : `${money(t.netWorth - s.netWorthBefore, { sign: true })} sur la période`} strong />
          </dl>
        </section>
      </div>
      <Section title="Comptes">
        <dl className="divided max-w-xl">{s.accounts.map((a) => <Line key={a.account.id} label={a.account.name} detail={`${money(a.in, { sign: true })} entrés, ${money(-a.out)} sortis`} value={money(a.end)} />)}</dl>
      </Section>
      {range && <RangeSheet onClose={() => setRange(false)} />}
    </>
  );
}

function Line({ label, detail, value, strong, dot }: { label: string; detail?: string; value: string; strong?: boolean; dot?: string }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-4 py-2.5', strong && 'font-semibold')}>
      <dt className="min-w-0 wrap-break-word">{dot && <span aria-hidden className="mr-2.5 inline-block size-2.5 rounded-sm" style={{ background: dot }} />}{label}{detail && <span className="block text-sm font-normal text-muted">{detail}</span>}</dt>
      <dd className="whitespace-nowrap">{value}</dd>
    </div>
  );
}
