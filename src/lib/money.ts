import type { Cents } from '../types/domain';

const NBSP = '\u00a0';
/** numeric(14,2) : 12 chiffres avant la virgule. */
export const MAX_CENTS: Cents = 99_999_999_999_999;

/** Convertit un décimal PostgreSQL (« 1234.50 ») en centimes, par le texte : aucun arrondi flottant. */
export function toCents(value: string | number): Cents {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?0*$/.exec(String(value));
  if (!match) throw new Error('Montant illisible');
  const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  return match[1] && cents !== 0 ? -cents : cents;
}

/** Centimes vers le format décimal attendu par PostgreSQL. */
export function toDecimal(cents: Cents): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Saisie libre : « 1 234,50 », « 1234.5 », « 50 ». Renvoie null si ce n'est pas un montant valide. */
export function parseAmount(input: string): Cents | null {
  const text = input.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^-?(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const [whole = '', fraction = ''] = text.replace('-', '').split('.');
  const cents = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'));
  if (cents > MAX_CENTS) return null;
  return text.startsWith('-') && cents !== 0 ? -cents : cents;
}

/** Valeur à remettre dans un champ de saisie. */
export function toInput(cents: Cents | null | undefined): string {
  if (cents == null) return '';
  return toDecimal(cents).replace(/\.00$/, '').replace('.', ',');
}

export interface FormatOptions {
  label?: string;
  sign?: boolean;
  /** Masque les centimes nuls (par défaut) ou tous les centimes. */
  round?: boolean;
}

export function formatMoney(cents: Cents, { label = 'DH', sign = false, round = false }: FormatOptions = {}): string {
  const value = round ? Math.round(cents / 100) * 100 : cents;
  const abs = Math.abs(value);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const fraction = abs % 100 === 0 ? '' : `,${String(abs % 100).padStart(2, '0')}`;
  const prefix = value < 0 ? '−' : sign && value > 0 ? '+' : '';
  return `${prefix}${whole}${fraction}${label ? NBSP + label : ''}`;
}

/** Libellé court pour les axes : 12,5 k ; 1,2 M. */
export function formatCompact(cents: Cents): string {
  const units = cents / 100;
  const abs = Math.abs(units);
  const short = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',').replace('-', '−');
  if (abs >= 1_000_000) return `${short(units / 1_000_000)}${NBSP}M`;
  if (abs >= 1_000) return `${short(units / 1_000)}${NBSP}k`;
  return String(Math.round(units)).replace('-', '−');
}

/** Pourcentage de part/total, arrondi à une décimale ; null si le total est nul. */
export function percent(part: Cents, total: Cents): number | null {
  if (total === 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

export function formatPercent(value: number | null, sign = false): string {
  if (value === null) return '–';
  const text = String(Math.abs(value)).replace('.', ',');
  return `${value < 0 ? '−' : sign && value > 0 ? '+' : ''}${text}${NBSP}%`;
}

export const sum = (values: Iterable<Cents>): Cents => {
  let total = 0;
  for (const v of values) total += v;
  return total;
};
