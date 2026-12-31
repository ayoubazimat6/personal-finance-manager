import { useId, useState, type ReactNode } from 'react';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact } from '../lib/money';
import { Empty } from './ui';

export interface Series { key: string; label: string; color: string }
type Row = { label: string; full?: string } & Record<string, string | number | null | undefined>;

interface FrameProps { title: string; note?: ReactNode; series: Series[]; rows: Row[]; format: (v: number) => string; children: ReactNode; empty?: string; hasData?: boolean; reference?: string }

/** Cadre commun : titre, légende dès deux séries, et la même information en tableau. */
export function ChartFrame({ title, note, series, rows, format, children, empty, hasData = true, reference }: FrameProps) {
  const [table, setTable] = useState(false);
  const id = useId();
  return (
    <figure aria-labelledby={id} className="min-w-0">
      <div className="mb-2 flex min-h-10 items-center justify-between gap-3">
        <h2 id={id} className="font-semibold">{title}</h2>
        {hasData && <button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="min-h-10 shrink-0 rounded-lg px-2 text-sm font-medium text-accent hover:bg-accent-soft">{table ? 'Voir le graphique' : 'Voir le tableau'}</button>}
      </div>
      {!hasData ? <Empty title={empty ?? 'Pas encore de données sur cette période.'} /> : table ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-[0.95rem]">
            <thead><tr className="border-b text-left text-sm text-muted"><th className="py-2 pr-3 font-medium">Période</th>{series.map((s) => <th key={s.key} className="py-2 pl-3 text-right font-medium">{s.label}</th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r.full ?? r.label} className="border-b last:border-0"><th scope="row" className="py-2 pr-3 text-left font-normal">{r.full ?? r.label}</th>{series.map((s) => <td key={s.key} className="py-2 pl-3 text-right whitespace-nowrap">{typeof r[s.key] === 'number' ? format(r[s.key] as number) : '–'}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <>
          {series.length > 1 && <Legend series={series} />}
          {reference && <p className="mb-3 flex items-center gap-2 text-sm text-muted"><svg aria-hidden width="20" height="2"><line x1="0" y1="1" x2="20" y2="1" stroke="var(--ink)" strokeWidth="2" strokeDasharray="6 4" /></svg>{reference}</p>}
          {children}
        </>
      )}
      {note && <figcaption className="mt-2 text-sm text-muted">{note}</figcaption>}
    </figure>
  );
}

export function Legend({ series }: { series: Series[] }) {
  return <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{series.map((s) => <li key={s.key} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</li>)}</ul>;
}

interface TipProps { active?: boolean; payload?: readonly { payload?: Row }[]; series: Series[]; format: (v: number) => string }
function Tip({ active, payload, series, format }: TipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-lg border bg-raised px-3 py-2 text-sm shadow-md">
      <p className="mb-1 font-medium">{row.full ?? row.label}</p>
      {series.map((s) => typeof row[s.key] === 'number' && <p key={s.key} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: s.color }} /><span className="text-muted">{s.label}</span><span className="ml-auto pl-4 font-medium">{format(row[s.key] as number)}</span></p>)}
    </div>
  );
}

const TICK = { fill: 'var(--muted)', fontSize: 13 };
interface ChartProps {
  title: string; rows: Row[]; series: Series[]; format: (v: number) => string; note?: ReactNode; empty?: string;
  kind: 'bars' | 'stacked' | 'line' | 'area';
  tick?: (v: number) => string;
  reference?: { value: number; label: string };
  /** Trait pointillé : valeur estimée, pas une donnée réelle. */
  estimated?: boolean;
}

export function Chart({ title, rows, series, format, note, empty, kind, tick = formatCompact, reference, estimated }: ChartProps) {
  const hasData = rows.some((r) => series.some((s) => typeof r[s.key] === 'number' && (r[s.key] !== 0 || kind === 'line' || kind === 'area')));
  const bars = kind === 'bars' || kind === 'stacked';
  const summary = `${title}. ${rows.length} périodes, de ${rows[0]?.full ?? rows[0]?.label} à ${rows.at(-1)?.full ?? rows.at(-1)?.label}. Les valeurs sont dans le tableau.`;
  return (
    <ChartFrame title={title} note={note} series={series} rows={rows} format={format} empty={empty} hasData={hasData} reference={reference?.label}>
      <div role="img" aria-label={summary} className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%" barGap={2} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--line-strong)' }} minTickGap={12} interval="preserveStartEnd" />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={52} tickFormatter={tick} allowDecimals={false} domain={bars ? undefined : ['auto', 'auto']} />
            <Tooltip isAnimationActive={false} cursor={bars ? { fill: 'var(--sunken)' } : { stroke: 'var(--line-strong)' }} content={(p) => <Tip active={p.active} payload={p.payload as TipProps['payload']} series={series} format={format} />} />
            {bars && series.map((s, i) => <Bar key={s.key} dataKey={s.key} fill={s.color} maxBarSize={24} stackId={kind === 'stacked' ? 'a' : undefined} stroke="var(--bg)" strokeWidth={kind === 'stacked' ? 1 : 0} radius={kind === 'bars' || i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />)}
            {kind === 'area' && series.map((s) => <Area key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={estimated ? '6 4' : undefined} fill={s.color} fillOpacity={0.1} dot={rows.length === 1 ? { r: 4 } : false} activeDot={{ r: 5, stroke: 'var(--bg)', strokeWidth: 2 }} isAnimationActive={false} />)}
            {kind === 'line' && series.map((s) => <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={estimated ? '6 4' : undefined} connectNulls dot={rows.length === 1 ? { r: 4, fill: s.color } : false} activeDot={{ r: 5, stroke: 'var(--bg)', strokeWidth: 2 }} isAnimationActive={false} />)}
            {!bars && <ReferenceLine y={0} stroke="var(--line-strong)" />}
            {reference && <ReferenceLine y={reference.value} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="6 4" ifOverflow="extendDomain" />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

export interface SplitPart { label: string; value: number; text: string; color: string; detail: string }
/** Une somme et ce dont elle est faite : segments proportionnels, chaque partie nommée et chiffrée dessous. */
export function SplitBar({ parts, label }: { parts: SplitPart[]; label: string }) {
  const visible = parts.filter((p) => p.value > 0);
  const total = visible.reduce((s, p) => s + p.value, 0);
  return (
    <div role="group" aria-label={label}>
      <div aria-hidden className="flex h-7 gap-0.5">
        {visible.map((p) => <span key={p.label} className="min-w-1.5 rounded" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
        {visible.length === 0 && <span className="w-full rounded bg-line" />}
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
        {parts.map((p) => (
          <div key={p.label} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 sm:grid-cols-[auto_1fr] sm:items-start">
            <span aria-hidden className="size-2.5 rounded-sm sm:mt-2" style={{ background: p.color }} />
            <dt><span className="block">{p.label}</span><span className="block text-sm text-muted">{p.detail}</span></dt>
            <dd className="font-semibold whitespace-nowrap sm:col-start-2">{p.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
