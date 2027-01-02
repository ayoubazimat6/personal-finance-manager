import { dayShort, formatDate, monthLabel, monthShort, monthShortYear } from '../../lib/dates';
import { difference, firstDate, type CategoryTotal, type LoanLine, type Statement } from '../../lib/finance';
import { ACCOUNT_TYPES } from '../../lib/labels';
import { TYPE_LABELS } from '../../lib/csv';
import { formatCompact, formatMoney, formatPercent, percent, sum } from '../../lib/money';
import type { Cents, FinanceData, Transaction } from '../../types/domain';
import { beforeLabel, kindOf, periodTitle } from './periods';
import { HEIGHT, INK, INNER, LEFT, RIGHT, Sheet, type Measure, type Op, type Row } from './sheet';

const GAP = 28, HALF = (INNER - GAP) / 2, SECOND = LEFT + HALF + GAP;

/** Compose le relevé complet : une page de synthèse, le détail, puis les opérations. */
export function composeStatement(data: FinanceData, s: Statement, measure: Measure, withOperations: boolean): Op[][] {
  const sheet = new Sheet(measure);
  const money = (c: Cents, sign = false) => formatMoney(c, { label: data.settings.currency_label, sign });
  const round = (c: Cents, sign = false) => formatMoney(c, { label: data.settings.currency_label, sign, round: true });
  const date = (d: string) => formatDate(d, data.settings.date_format);
  const ctx: Context = { data, s, sheet, money, round, date };
  summary(ctx);
  sheet.newPage();
  details(ctx);
  if (withOperations) operations(ctx);
  const total = sheet.pages.length;
  sheet.pages.forEach((page, i) => {
    page.push({ k: 'line', x1: LEFT, y1: HEIGHT - 40, x2: RIGHT, y2: HEIGHT - 40, color: INK.line, w: 0.75, dash: false });
    const foot = { k: 'text', y: HEIGHT - 27, size: 8, bold: false, color: INK.muted } as const;
    page.push({ ...foot, x: LEFT, text: `Mes finances, ${periodTitle(s.period, data.settings.date_format).toLowerCase()}. Document personnel, sans valeur de relevé bancaire.`, align: 'left' });
    page.push({ ...foot, x: RIGHT, text: `Page ${i + 1} sur ${total}`, align: 'right' });
  });
  return sheet.pages;
}

interface Context { data: FinanceData; s: Statement; sheet: Sheet; money: (c: Cents, sign?: boolean) => string; round: (c: Cents, sign?: boolean) => string; date: (d: string) => string }

/* ------------------------------------------------------------------ Page 1 */
type Away = [name: string, note: string, amount: Cents];
function summary({ data, s, sheet, money, round, date }: Context): void {
  const { flows: f } = s;
  logo(sheet, LEFT, 40, 22);
  sheet.text('Mes finances', LEFT + 30, 55, { size: 11, bold: true });
  sheet.text(`Établi le ${date(data.today)}`, RIGHT, 55, { size: 9, color: INK.muted, align: 'right' });
  sheet.text(periodTitle(s.period, data.settings.date_format), LEFT, 104, { size: 30, bold: true, max: INNER });
  const first = firstDate(data);
  const notes = [kindOf(s.period) === 'dates' ? `${s.days} jours` : `Du ${date(s.period.from)} au ${date(s.until)}`, s.partial ? 'période en cours' : '', first > s.period.from ? `suivi depuis le ${date(first)}` : ''];
  sheet.text(notes.filter(Boolean).join(', '), LEFT, 123, { size: 10.5, color: INK.muted });

  // Quatre chiffres
  const cell = INNER / 4;
  const versus = (before: Cents | undefined) => (before === undefined || !s.beforePeriod ? '' : `contre ${round(before)} ${beforeLabel(s.period, s.beforePeriod, s.partial)}`);
  const figures: [string, string, string][] = [
    ['Revenus', money(f.income), versus(s.before?.income)],
    ['Dépenses', money(f.expenses), versus(s.before?.expenses)],
    ['Épargne', money(f.saved), f.savingsRate === null ? 'Revenus moins dépenses' : `${formatPercent(f.savingsRate)} des revenus`],
    [s.partial ? 'Solde à ce jour' : 'Solde final', money(s.end), `${money(s.end - s.start, true)} sur la période`],
  ];
  sheet.line(LEFT, 142, RIGHT, 142, INK.text, 1.25);
  figures.forEach(([label, value, note], i) => {
    const x = LEFT + i * cell;
    sheet.text(label, x, 159, { size: 9.5, color: INK.muted });
    sheet.text(value, x, 180, { size: 17, bold: true, max: cell - 8 });
    if (note) sheet.text(note, x, 194, { size: 8.5, color: INK.muted, max: cell - 8 });
  });

  sheet.y = 222;
  sheet.heading('Du solde de départ au solde final');
  waterfall(sheet, s, round, sheet.y, 166);

  // Où est parti l'argent
  const top = 428;
  sheet.y = top; sheet.heading('Où est parti l’argent');
  const shown = s.expenses.length > 6 ? s.expenses.slice(0, 5) : s.expenses;
  const rest = s.expenses.slice(shown.length);
  const bars: { name: string; amount: Cents }[] = [...shown, ...(rest.length ? [{ name: `${rest.length} autres catégories`, amount: sum(rest.map((r) => r.amount)) }] : [])];
  const longest = Math.max(1, ...bars.map((b) => b.amount));
  bars.forEach((b, i) => {
    const y = top + 32 + i * 27;
    sheet.text(b.name, LEFT, y, { size: 9.5, max: HALF - 110 });
    sheet.text(`${money(b.amount)}`, LEFT + HALF, y, { size: 9.5, bold: true, align: 'right' });
    sheet.rect(LEFT, y + 5, Math.max(2, (b.amount / longest) * HALF), 5, INK.out, 2);
  });
  if (!bars.length) sheet.text('Aucune dépense sur la période.', LEFT, top + 34, { color: INK.muted });

  // Dépenses du quotidien
  sheet.text('Dépenses du quotidien', SECOND, top + 11, { size: 13, bold: true });
  daily({ data, s, sheet, money, round, date }, SECOND, top + 24);

  // Argent hors des comptes et situation
  const low = 634;
  sheet.text('Mon argent qui n’est pas avec moi', LEFT, low + 11, { size: 13, bold: true });
  const away: Away[] = [
    ...s.lent.filter((l) => l.end > 0).map((l): Away => [l.loan.counterparty || l.loan.name, l.loan.due_date ? `Prêt, à rendre le ${date(l.loan.due_date)}` : 'Prêt en cours', l.end]),
    ...s.darets.filter((d) => d.position > 0).map((d): Away => [d.daret.name, `Daret, ${d.paidRounds} tour${d.paidRounds > 1 ? 's' : ''} sur ${d.daret.members}`, d.position]),
  ];
  away.sort((a, b) => b[2] - a[2]);
  const lines: Away[] = away.length > 4 ? [...away.slice(0, 3), [`${away.length - 3} autres`, 'Voir le détail', sum(away.slice(3).map((a) => a[2]))]] : away;
  sheet.line(LEFT, low + 20, LEFT + HALF, low + 20, INK.strong, 1);
  lines.forEach(([name, note, amount], i) => {
    const y = low + 20 + i * 25;
    sheet.text(name, LEFT, y + 11, { bold: true, size: 9.5, max: HALF - 90 });
    sheet.text(note, LEFT, y + 21, { size: 8.5, color: INK.muted, max: HALF - 90 });
    sheet.text(money(amount), LEFT + HALF, y + 15, { align: 'right' });
    sheet.line(LEFT, y + 25, LEFT + HALF, y + 25);
  });
  const after = low + 20 + lines.length * 25;
  if (lines.length) { sheet.text('Total à récupérer', LEFT, after + 14, { bold: true }); sheet.text(money(sum(away.map((a) => a[2]))), LEFT + HALF, after + 14, { bold: true, align: 'right' }); }
  else sheet.text('Aucun prêt ni daret à récupérer à cette date.', LEFT, after + 15, { color: INK.muted });

  sheet.text(`Ma situation au ${date(s.until)}`, SECOND, low + 11, { size: 13, bold: true });
  const t = s.situation;
  const rows: [string, string, boolean?][] = [
    ['Disponible', money(t.available)], ['Réservé aux objectifs', money(t.reserved)], ['Épargne libre', money(t.freeSavings)], ['Total sur les comptes', money(t.total), true],
    ['On me doit', money(t.receivable, true)], ['Je dois', money(-t.owed)], ['Patrimoine net', money(t.netWorth), true],
  ];
  sheet.line(SECOND, low + 20, RIGHT, low + 20, INK.strong, 1);
  rows.forEach(([label, value, bold], i) => {
    const y = low + 20 + i * 17.5;
    sheet.text(label, SECOND, y + 12, { bold });
    sheet.text(value, RIGHT, y + 12, { bold, align: 'right' });
    sheet.line(SECOND, y + 17.5, RIGHT, y + 17.5, bold ? INK.strong : INK.line);
  });
}

function logo(sheet: Sheet, x: number, y: number, size: number): void {
  const u = size / 512;
  sheet.rect(x, y, size, size, INK.accent, 112 * u);
  for (const [a, b, w, fill] of [[104, 136, 304, '#ffffff'], [104, 224, 184, '#ffffff'], [304, 224, 104, INK.goal], [104, 312, 104, '#ffffff'], [224, 312, 184, INK.in]] as const) sheet.rect(x + a * u, y + b * u, w * u, 64 * u, fill, 16 * u);
}

/** Chaque mouvement part du niveau où le précédent s'est arrêté. */
function waterfall(sheet: Sheet, s: Statement, round: Context['round'], top: number, height: number): void {
  const steps = [{ label: 'Départ', from: 0, to: s.start, color: INK.accent, text: round(s.start) }];
  let level = s.start;
  for (const b of s.bridge) { steps.push({ label: b.label, from: level, to: level + b.amount, color: b.amount > 0 ? INK.in : INK.out, text: round(b.amount, true) }); level += b.amount; }
  steps.push({ label: s.partial ? 'À ce jour' : 'Arrivée', from: 0, to: s.end, color: INK.accent, text: round(s.end) });
  const levels = [s.start, ...steps.flatMap((x) => [x.to])];
  const high = Math.max(0, ...levels), lowest = Math.min(...levels), spread = high - lowest;
  // Grand solde, petits mouvements : on coupe le bas des barres, sinon les mouvements seraient invisibles.
  const cut = lowest > 0 && spread > 0 && lowest > spread * 1.5;
  const low = cut ? lowest - spread * 0.7 : Math.min(0, lowest);
  const plotTop = top + 16, plotHeight = height - 16 - 30;
  const y = (v: Cents) => plotTop + ((high - v) / Math.max(1, high - low)) * plotHeight;
  const slot = INNER / steps.length, width = Math.min(54, slot * 0.66);
  const size = steps.length > 8 ? 7.5 : 8.5;
  const base = cut ? y(low) : y(0);
  sheet.line(LEFT, base, RIGHT, base, INK.strong, 1);
  if (cut) sheet.text('Bas des barres coupé pour montrer les mouvements', RIGHT, top - 9, { size: 8, color: INK.muted, align: 'right' });
  steps.forEach((step, i) => {
    const center = LEFT + slot * (i + 0.5);
    const a = y(Math.max(step.from, step.to)), b = Math.min(base + (low < 0 ? plotHeight : 0), y(Math.min(step.from, step.to)));
    sheet.rect(center - width / 2, a, width, Math.max(1.5, b - a), step.color, 2);
    if (cut && step.color === INK.accent) for (const lift of [10, 15]) sheet.line(center - width / 2 - 3, base - lift + 3, center + width / 2 + 3, base - lift - 3, '#ffffff', 2);
    sheet.text(step.text, center, a - 4, { size: size + 0.5, bold: true, align: 'center' });
    if (i < steps.length - 1) sheet.line(center + width / 2, y(step.to), center + slot - width / 2, y(step.to), INK.muted, 0.6, true);
    sheet.wrap(step.label, size, false, slot - 4).slice(0, 2).forEach((line, n) => sheet.text(line, center, plotTop + plotHeight + 12 + n * (size + 1.5), { size, color: INK.muted, align: 'center' }));
  });
}

function daily({ s, sheet, money, round }: Context, x: number, top: number): void {
  const d = s.daily;
  const average = d.perMonth !== null && d.perMonth !== d.total;
  sheet.text(money(average ? d.perMonth! : d.total), x, top + 20, { size: 20, bold: true });
  sheet.text(`${average ? 'par mois en moyenne, ' : ''}${money(d.perDay)} par jour`, x, top + 34, { size: 9, color: INK.muted, max: HALF });
  let y = top + 46;
  if (d.min !== null && d.max !== null && d.perMonth !== null) {
    const scale = Math.max(d.max * 1.3, d.perMonth * 1.05);
    const at = (v: Cents) => x + (v / scale) * HALF;
    sheet.rect(x, y, HALF, 12, INK.soft, 3);
    sheet.rect(at(d.min), y, at(d.max) - at(d.min), 12, '#cfcaf6');
    sheet.rect(x, y + 3, at(d.perMonth) - x, 6, d.status === 'above' ? INK.bad : INK.out, 3);
    sheet.text(formatMoney(d.min, { label: '', round: true }), at(d.min), y + 23, { size: 8, color: INK.muted, align: 'center' });
    sheet.text(formatMoney(d.max, { label: '', round: true }), at(d.max), y + 23, { size: 8, color: INK.muted, align: 'center' });
    sheet.text(rangeText(s, round), x, y + 38, { size: 9.5, bold: true, color: d.status === 'above' ? INK.bad : d.status === 'within' ? INK.good : INK.text, max: HALF });
    y += 46;
  } else { sheet.line(x, y, x + HALF, y); y += 4; }
  const list: CategoryTotal[] = d.categories.slice(0, Math.floor((top + 160 - y) / 16));
  list.forEach((c, i) => {
    sheet.text(c.name, x, y + 12 + i * 16, { size: 9.5, max: HALF - 90 });
    sheet.text(money(c.amount), x + HALF, y + 12 + i * 16, { size: 9.5, align: 'right' });
  });
}

export function rangeText({ daily: d }: Statement, round: Context['round']): string {
  if (d.min === null || d.max === null || d.perMonth === null) return '';
  if (d.status === 'above') return `${round(d.perMonth - d.max)} au-dessus de la fourchette`;
  if (d.left !== null) return `Encore ${round(d.left)} avant le haut de la fourchette`;
  return d.status === 'within' ? 'Dans la fourchette habituelle' : `${round(d.min - d.perMonth)} sous la fourchette`;
}

/* ------------------------------------------------------------------ Détail */
function details(c: Context): void {
  const { s, sheet, money, date } = c;
  const right = 'right' as const;
  trendCharts(c);

  if (s.grain === 'month' && s.trend.length > 1) {
    section(sheet, 'Mois par mois', 3);
    sheet.table([{ label: 'Mois', width: 107 }, ...['Revenus', 'Dépenses', 'Épargne', 'Quotidien', 'Solde final'].map((label) => ({ label, width: 80, align: right }))], [
      ...s.trend.map((m): Row => ({ cells: [capital(monthLabel(m.date)), money(m.income), money(m.expenses), money(m.saved, true), money(m.daily), money(m.balance)] })),
      { strong: true, cells: ['Total', money(s.flows.income), money(s.flows.expenses), money(s.flows.saved, true), money(s.daily.total), money(s.end)] },
    ]);
  }

  const categoryRows = (list: CategoryTotal[], before: CategoryTotal[] | null): Row[] => list.flatMap((t) => {
    const diff = difference(t, before);
    return [{ cells: [{ text: t.name, bold: true }, formatPercent(t.share), diff ? money(diff, true) : '', { text: money(t.amount), bold: true }] },
      ...t.children.map((k): Row => ({ cells: [{ text: k.name, indent: 12, color: INK.muted }, '', '', { text: money(k.amount), color: INK.muted }] }))];
  });
  const categoryColumns = [{ label: 'Catégorie', width: 237 }, { label: 'Part', width: 70, align: right }, { label: s.expensesBefore ? 'Écart avec avant' : '', width: 100, align: right }, { label: 'Montant', width: 100, align: right }];
  const totalRow = (total: Cents): Row => ({ strong: true, cells: ['Total', '', '', money(total)] });
  if (s.income.length) { section(sheet, 'Revenus', s.income.length + 1); sheet.table(categoryColumns.map((k, i) => (i === 2 ? { ...k, label: '' } : k)), [...categoryRows(s.income, null), totalRow(s.flows.income)]); }
  if (s.expenses.length) {
    section(sheet, 'Dépenses par catégorie', 4);
    sheet.table(categoryColumns, [...categoryRows(s.expenses, s.expensesBefore), totalRow(s.flows.expenses)]);
    section(sheet, 'Nature des dépenses', 4);
    const part = (label: string, sub: string, amount: Cents): Row => ({ cells: [{ text: label, sub, bold: true }, formatPercent(percent(amount, s.flows.expenses)), '', money(amount)] });
    sheet.table(categoryColumns.map((k, i) => (i === 0 ? { ...k, label: 'Nature' } : i === 2 ? { ...k, label: '' } : k)), [
      part('Charges fixes', 'Loyer, internet, abonnements…', s.parts.fixed), part('Quotidien', 'Alimentation, transport et autres charges variables', s.parts.daily), part('Imprévus', 'Marqués à la saisie', s.parts.unexpected),
    ]);
    if (s.onCredit > 0) { sheet.y -= 14; sheet.paragraph(`Dont ${money(s.onCredit)} achetés à crédit : une dépense, mais aucun argent sorti des comptes.`); sheet.y += 14; }
  }

  if (s.budget) {
    const lines = [...s.budget.lines, ...(s.budget.overall ? [s.budget.overall] : [])];
    section(sheet, 'Budgets du mois', lines.length);
    sheet.table([{ label: 'Budget', width: 187 }, { label: 'Prévu', width: 80, align: right }, { label: 'Dépensé', width: 80, align: right }, { label: 'Utilisé', width: 60, align: right }, { label: 'Reste', width: 100, align: right }],
      lines.map((l) => ({ strong: !l.category, cells: [l.category ? { text: l.category.name, indent: l.category.parent_id ? 12 : 0 } : 'Budget global', money(l.planned), money(l.actual), formatPercent(l.pct), { text: money(l.remaining), color: l.remaining < 0 ? INK.bad : undefined }] })));
  }

  section(sheet, 'Comptes', s.accounts.length + 1);
  sheet.table([{ label: 'Compte', width: 147 }, ...['Départ', 'Entrées', 'Sorties', s.partial ? 'À ce jour' : 'Arrivée'].map((label) => ({ label, width: 90, align: right }))], [
    ...s.accounts.map((a): Row => ({ cells: [{ text: a.account.name, sub: ACCOUNT_TYPES[a.account.type], bold: true }, money(a.start), money(a.in), money(-a.out), { text: money(a.end), bold: true }] })),
    { strong: true, cells: ['Total', money(sum(s.accounts.map((a) => a.start))), money(sum(s.accounts.map((a) => a.in))), money(-sum(s.accounts.map((a) => a.out))), money(s.end)] },
  ]);
  sheet.y -= 14; sheet.paragraph('Les transferts entre comptes figurent dans les entrées et les sorties de chaque compte.', { size: 8.5 }); sheet.y += 14;

  const loanTable = (title: string, list: LoanLine[], labels: [string, string]) => {
    if (!list.length) return;
    section(sheet, title, list.length + 1);
    sheet.table([{ label: 'Nom', width: 187 }, { label: 'Départ', width: 80, align: right }, ...labels.map((label) => ({ label, width: 80, align: right })), { label: 'Reste', width: 80, align: right }], [
      ...list.map((l): Row => ({ cells: [{ text: l.loan.counterparty || l.loan.name, sub: [l.loan.counterparty ? l.loan.name : '', l.loan.due_date ? `échéance ${date(l.loan.due_date)}` : ''].filter(Boolean).join(', ') || undefined, bold: true }, money(l.start), money(l.added), money(l.repaid), { text: money(l.end), bold: true }] })),
      { strong: true, cells: ['Total', ...(['start', 'added', 'repaid', 'end'] as const).map((k) => money(sum(list.map((l) => l[k]))))] },
    ]);
  };
  loanTable('Argent prêté', s.lent, ['Prêté', 'Récupéré']);
  if (s.darets.length) {
    section(sheet, 'Darets', s.darets.length);
    sheet.table([{ label: 'Daret', width: 207 }, { label: 'Cotisé', width: 90, align: right }, { label: 'Cagnotte reçue', width: 90, align: right }, { label: 'Position à la fin', width: 120, align: right }],
      s.darets.map((d) => ({ cells: [{ text: d.daret.name, sub: `${d.paidRounds} tour${d.paidRounds > 1 ? 's' : ''} payé${d.paidRounds > 1 ? 's' : ''} sur ${d.daret.members}${d.daret.my_turn ? `, cagnotte au tour ${d.daret.my_turn}` : ''}`, bold: true }, money(d.paid), money(d.received), { text: money(Math.abs(d.position)), sub: d.position > 0 ? 'on me doit' : d.position < 0 ? 'je dois encore' : 'équilibrée', bold: true }] })));
  }
  loanTable('Dettes', s.owed, ['Emprunté', 'Remboursé']);
  if (s.goals.length) {
    section(sheet, 'Objectifs', s.goals.length);
    sheet.table([{ label: 'Objectif', width: 187 }, { label: 'Mis de côté', width: 80, align: right }, { label: 'Total réservé', width: 80, align: right }, { label: 'Cible', width: 90, align: right }, { label: 'Atteint', width: 70, align: right }],
      s.goals.map((g) => ({ cells: [{ text: g.goal.name, bold: true }, money(g.added, true), money(g.allocated), money(g.goal.target_amount), formatPercent(percent(g.allocated, g.goal.target_amount))] })));
  }
}

/** Titre de tableau, jamais seul en bas de page. */
function section(sheet: Sheet, title: string, rows: number): void { sheet.need(34 + Math.min(rows, 4) * 28); sheet.heading(title); }
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function trendCharts({ s, sheet, round }: Context): void {
  if (s.trend.length < 2) return;
  const long = s.trend.length > 12;
  const label = (d: string) => (s.grain === 'day' ? dayShort(d) : (long ? monthShortYear : monthShort)(d));
  if (s.grain === 'month') {
    sheet.heading('Revenus et dépenses');
    legend(sheet, [['Revenus', INK.in], ['Dépenses', INK.out]]);
    bars(sheet, s.trend.map((t) => ({ label: label(t.date), values: [t.income, t.expenses] })), [INK.in, INK.out], 120);
  }
  if (s.daily.total === 0) return;
  sheet.heading(s.grain === 'day' ? 'Dépenses du quotidien, jour par jour' : 'Dépenses du quotidien, mois par mois', s.grain === 'day' ? `Moyenne : ${round(s.daily.perDay)} par jour` : undefined);
  const band = s.grain === 'month' && s.daily.min !== null && s.daily.max !== null ? [s.daily.min, s.daily.max] as const : undefined;
  if (band) legend(sheet, [['Dépensé', INK.out], [`Fourchette habituelle, ${round(band[0])} à ${round(band[1])}`, '#cfcaf6']]);
  bars(sheet, s.trend.map((t) => ({ label: label(t.date), values: [t.daily] })), [INK.out], 110, band, s.grain === 'day' ? s.daily.perDay : undefined);
}

function legend(sheet: Sheet, items: [string, string][]): void {
  let x = LEFT;
  for (const [text, color] of items) { sheet.rect(x, sheet.y + 2, 7, 7, color, 1.5); sheet.text(text, x + 11, sheet.y + 9, { size: 8.5, color: INK.muted }); x += 26 + sheet.measure(text, 8.5, false); }
  sheet.y += 16;
}

function bars(sheet: Sheet, rows: { label: string; values: Cents[] }[], colors: string[], height: number, band?: readonly [Cents, Cents], average?: Cents): void {
  const peak = Math.max(1, ...rows.flatMap((r) => r.values), band?.[1] ?? 0);
  const unit = 10 ** Math.floor(Math.log10(peak / 2)), step = [1, 2, 2.5, 5, 10].map((m) => m * unit).find((v) => peak / v <= 4) ?? peak;
  const max = Math.ceil(peak / step) * step;
  const axis = 34, top = sheet.y + 6, x0 = LEFT + axis, width = INNER - axis;
  const y = (v: Cents) => top + (1 - v / max) * height;
  if (band) sheet.rect(x0, y(band[1]), width, y(band[0]) - y(band[1]), '#cfcaf6');
  for (let v = 0; v <= max + 1; v += step) { sheet.line(x0, y(v), RIGHT, y(v), v === 0 ? INK.strong : INK.line, v === 0 ? 1 : 0.6); sheet.text(formatCompact(v), x0 - 6, y(v) + 3, { size: 8, color: INK.muted, align: 'right' }); }
  const slot = width / rows.length, n = colors.length, bar = Math.min(18, (slot * 0.7 - (n - 1)) / n);
  const widest = Math.max(...rows.map((r) => sheet.measure(r.label, 8, false)));
  const every = Math.max(1, Math.ceil((widest + 8) / slot));
  rows.forEach((r, i) => {
    const center = x0 + slot * (i + 0.5);
    r.values.forEach((v, k) => sheet.rect(center - (n * bar + n - 1) / 2 + k * (bar + 1), y(v), bar, top + height - y(v), colors[k]!, 1.5));
    if (i % every === 0) sheet.text(r.label, Math.min(center, RIGHT - sheet.measure(r.label, 8, false) / 2), top + height + 12, { size: 8, color: INK.muted, align: 'center' });
  });
  if (average) sheet.line(x0, y(average), RIGHT, y(average), INK.text, 1, true);
  sheet.y = top + height + 34;
}

/* ------------------------------------------------------------------ Opérations */
function operations({ data, s, sheet, money, date }: Context): void {
  if (!s.operations.length) return;
  const name = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? '';
  const right = 'right' as const;
  section(sheet, `Les opérations (${s.operations.length})`, 4);
  let day = '';
  const rows = s.operations.map((t): Row => {
    const category = data.categories.find((c) => c.id === t.category_id)?.name;
    const plain = t.type === 'income' || t.type === 'expense';
    const title = t.description || category || TYPE_LABELS[t.type];
    const kind = plain ? (t.description ? category ?? '' : '') : title === TYPE_LABELS[t.type] ? '' : TYPE_LABELS[t.type];
    const where = t.type === 'transfer' ? `${name(t.account_id)} vers ${name(t.to_account_id)}` : name(t.account_id);
    const extra = t.type === 'transfer' ? `Transfert interne de ${money(t.amount)}` : !t.account_id ? `${money(t.amount)} payés à crédit` : t.is_unexpected ? 'Imprévu' : undefined;
    const shown = t.date === day ? '' : date(t.date);
    day = t.date;
    const [entry, exit] = sides(t);
    return { cells: [{ text: shown, color: INK.muted }, { text: title, sub: extra }, { text: [t.type === 'transfer' ? '' : kind, where].filter(Boolean).join(', '), color: INK.muted }, { text: entry ? money(entry) : '', color: INK.good, bold: true }, { text: exit ? money(-exit) : '', bold: true }] };
  });
  sheet.table([{ label: 'Date', width: 62 }, { label: 'Opération', width: 140 }, { label: 'Catégorie, compte', width: 155 }, { label: 'Entrée', width: 75, align: right }, { label: 'Sortie', width: 75, align: right }], [
    ...rows, { strong: true, cells: ['', 'Total', '', money(s.moneyIn), money(-s.moneyOut)] },
  ]);
}

const ENTRIES = new Set<Transaction['type']>(['income', 'debt_in', 'lend_in', 'daret_in']);
const sides = (t: Transaction): [Cents, Cents] => (t.type === 'transfer' || !t.account_id ? [0, 0] : ENTRIES.has(t.type) ? [t.amount, 0] : [0, t.amount]);
