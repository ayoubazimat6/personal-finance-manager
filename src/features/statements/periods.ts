import { addDays, addMonths, dayShort, daysBetween, endOfMonth, formatDate, isIsoDate, monthLabel, monthOf, monthShort } from '../../lib/dates';
import type { DateFormat, IsoDate, Period } from '../../types/domain';

export type PeriodKind = 'mois' | 'trimestre' | 'annee' | 'dates';
export const KINDS: { value: PeriodKind; label: string }[] = [{ value: 'mois', label: 'Mois' }, { value: 'trimestre', label: 'Trimestre' }, { value: 'annee', label: 'Année' }, { value: 'dates', label: 'Dates' }];
const LENGTH = { mois: 1, trimestre: 3, annee: 12 } as const;

/** Mois, trimestre ou année civile contenant ce jour. */
export function periodAround(kind: Exclude<PeriodKind, 'dates'>, day: IsoDate): Period {
  const month = Number(day.slice(5, 7)), n = LENGTH[kind];
  const from = `${day.slice(0, 4)}-${String(Math.floor((month - 1) / n) * n + 1).padStart(2, '0')}-01`;
  return { from, to: endOfMonth(addMonths(from, n - 1)) };
}
export function shiftPeriod(kind: PeriodKind, p: Period, direction: 1 | -1): Period {
  if (kind !== 'dates') return periodAround(kind, addMonths(p.from, LENGTH[kind] * direction));
  const days = (daysBetween(p.from, p.to) + 1) * direction;
  return { from: addDays(p.from, days), to: addDays(p.to, days) };
}
export function kindOf(p: Period): PeriodKind {
  for (const kind of ['mois', 'trimestre', 'annee'] as const) { const same = periodAround(kind, p.from); if (same.from === p.from && same.to === p.to) return kind; }
  return 'dates';
}

export function periodTitle(p: Period, format?: DateFormat): string {
  const kind = kindOf(p), year = p.from.slice(0, 4);
  if (kind === 'mois') { const label = monthLabel(p.from); return label.charAt(0).toUpperCase() + label.slice(1); }
  if (kind === 'annee') return `Année ${year}`;
  if (kind === 'trimestre') { const q = (Number(p.from.slice(5, 7)) + 2) / 3; return `${q}${q === 1 ? 'er' : 'e'} trimestre ${year}`; }
  return `Du ${formatDate(p.from, format)} au ${formatDate(p.to, format)}`;
}
export function fileName(p: Period): string {
  const kind = kindOf(p), year = p.from.slice(0, 4);
  return `releve-${kind === 'mois' ? p.from.slice(0, 7) : kind === 'annee' ? year : kind === 'trimestre' ? `${year}-T${(Number(p.from.slice(5, 7)) + 2) / 3}` : `${p.from}_${p.to}`}.pdf`;
}

export function readPeriod(params: URLSearchParams, today: IsoDate): { kind: PeriodKind; period: Period } {
  const from = params.get('du') ?? '', to = params.get('au') ?? '';
  const kind = KINDS.find((k) => k.value === params.get('type'))?.value ?? 'mois';
  if (isIsoDate(from) && isIsoDate(to) && from <= to) {
    if (kind === 'dates') return { kind, period: { from, to } };
    return { kind, period: periodAround(kind, from) };
  }
  return kind === 'dates' ? { kind, period: { from: monthOf(today), to: today } } : { kind, period: periodAround(kind, today) };
}

/** « en nov. », « en 2025 », ou « au 15 nov. » quand seuls les mêmes jours sont comparés. */
export function beforeLabel(p: Period, before: Period, partial: boolean): string {
  const kind = kindOf(p);
  if (partial) return `au ${dayShort(before.to)}`;
  return kind === 'mois' ? `en ${monthShort(before.from)}` : kind === 'annee' ? `en ${before.from.slice(0, 4)}` : 'avant';
}
