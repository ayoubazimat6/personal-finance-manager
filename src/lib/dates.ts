import type { DateFormat, IsoDate, Period } from '../types/domain';

const DAY = 86_400_000;
const parse = (d: IsoDate) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);

export function todayIn(timezone: string, now = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export const isIsoDate = (d: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(parse(d)) && iso(parse(d)) === d;
export const addDays = (d: IsoDate, n: number): IsoDate => iso(parse(d) + n * DAY);
export const daysBetween = (a: IsoDate, b: IsoDate): number => Math.round((parse(b) - parse(a)) / DAY);
export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Ajoute des mois en restant dans le mois visé : 31 janvier + 1 mois = 28 (ou 29) février. */
export function addMonths(d: IsoDate, n: number): IsoDate {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + n;
  const year = Math.floor(index / 12);
  const month = (index % 12 + 12) % 12 + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(day, daysInMonth(year, month))).padStart(2, '0')}`;
}
export const monthOf = (d: IsoDate): IsoDate => `${d.slice(0, 7)}-01`;
export const endOfMonth = (d: IsoDate): IsoDate => addDays(addMonths(monthOf(d), 1), -1);
export const monthPeriod = (d: IsoDate): Period => ({ from: monthOf(d), to: endOfMonth(d) });
/** Nombre de mois entiers écoulés de a à b. */
export function monthsBetween(a: IsoDate, b: IsoDate): number {
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number];
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number];
  const lastDay = bd === daysInMonth(by, bm);
  return (by - ay) * 12 + (bm - am) - (bd < ad && !lastDay ? 1 : 0);
}
export function monthsIn(period: Period): IsoDate[] {
  const months: IsoDate[] = [];
  for (let m = monthOf(period.from); m <= period.to; m = addMonths(m, 1)) months.push(m);
  return months;
}
export const inPeriod = (d: IsoDate, p: Period): boolean => d >= p.from && d <= p.to;
/** Lundi = 0 … dimanche = 6 */
export const weekday = (d: IsoDate): number => (new Date(parse(d)).getUTCDay() + 6) % 7;

const intl = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' });
  return (d: IsoDate) => f.format(parse(d));
};
export const monthLabel = intl({ month: 'long', year: 'numeric' });
export const monthName = intl({ month: 'long' });
export const monthShort = intl({ month: 'short' });
export const monthShortYear = intl({ month: 'short', year: '2-digit' });
export const dayLabel = intl({ weekday: 'long', day: 'numeric', month: 'long' });
export const dayShort = intl({ day: 'numeric', month: 'short' });

export function formatDate(d: IsoDate, format: DateFormat = 'DD/MM/YYYY'): string {
  const [y, m, day] = d.split('-') as [string, string, string];
  return format.replace('DD', day).replace('MM', m).replace('YYYY', y);
}

export type PresetKey = 'month' | 'previous-month' | '3-months' | '6-months' | 'year' | 'previous-year' | 'custom';
export const PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'month', label: 'Ce mois' },
  { key: 'previous-month', label: 'Mois dernier' },
  { key: '3-months', label: '3 mois' },
  { key: '6-months', label: '6 mois' },
  { key: 'year', label: 'Cette année' },
  { key: 'previous-year', label: 'Année dernière' },
  { key: 'custom', label: 'Personnalisé' },
];

export function presetPeriod(key: Exclude<PresetKey, 'custom'>, today: IsoDate): Period {
  const month = monthOf(today);
  const year = Number(today.slice(0, 4));
  switch (key) {
    case 'month': return monthPeriod(today);
    case 'previous-month': return monthPeriod(addMonths(month, -1));
    case '3-months': return { from: addMonths(month, -2), to: endOfMonth(today) };
    case '6-months': return { from: addMonths(month, -5), to: endOfMonth(today) };
    case 'year': return { from: `${year}-01-01`, to: `${year}-12-31` };
    case 'previous-year': return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

/** Période précédente comparable. Une période en cours est comparée au même nombre de jours écoulés. */
export function previousPeriod(period: Period, today: IsoDate): Period {
  const wholeMonths = period.from === monthOf(period.from) && period.to === endOfMonth(period.to);
  if (wholeMonths) {
    const n = monthsIn(period).length;
    const from = addMonths(period.from, -n);
    if (today >= period.from && today < period.to) {
      const cap = addMonths(today, -n);
      return { from, to: today === endOfMonth(today) ? endOfMonth(cap) : cap };
    }
    return { from, to: addDays(period.from, -1) };
  }
  const length = daysBetween(period.from, period.to) + 1;
  return { from: addDays(period.from, -length), to: addDays(period.from, -1) };
}
