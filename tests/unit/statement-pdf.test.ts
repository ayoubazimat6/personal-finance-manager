import { describe, expect, it } from 'vitest';
import { composeStatement } from '../../src/features/statements/document';
import { beforeLabel, fileName, kindOf, periodAround, periodTitle, readPeriod, shiftPeriod } from '../../src/features/statements/periods';
import { HEIGHT, LEFT, RIGHT, type Measure, type Op } from '../../src/features/statements/sheet';
import { statement } from '../../src/lib/finance';
import type { Period } from '../../src/types/domain';
import { account, category, daret, data, goal, loan, tx } from './factory';

const measure: Measure = (text, size, bold) => text.length * size * (bold ? 0.56 : 0.52);
const texts = (pages: Op[][]) => pages.flatMap((p) => p.flatMap((o) => (o.k === 'text' ? [o.text] : [])));
const bank = account({ name: 'Une banque au nom vraiment très long pour une colonne', opening_balance: 123_456_789_00, opening_date: '2025-02-10' });
const cats = Array.from({ length: 12 }, (_, i) => category({ name: `Catégorie numéro ${i} avec un nom assez long`, nature: i % 3 ? 'variable' : 'fixed' }));
const rich = data({
  accounts: [bank], categories: cats, goals: [goal()], darets: [daret({ name: 'Daret', start_date: '2026-01-05', my_turn: 9 })],
  loans: Array.from({ length: 7 }, (_, i) => loan({ direction: i % 2 ? 'owed' : 'receivable', counterparty: `Personne ${i}`, start_date: '2026-02-01' })),
  transactions: Array.from({ length: 300 }, (_, i) => tx(i % 10 ? 'expense' : 'income', 1_000 + i * 731, `2026-0${1 + (i % 5)}-${String(1 + (i % 28)).padStart(2, '0')}`, { account_id: bank.id, category_id: i % 10 ? cats[i % 12]!.id : null, description: i % 7 ? null : 'Une description interminable qui dépasse largement la largeur de la colonne prévue' })),
});

describe('mise en page du relevé', () => {
  for (const [name, period] of Object.entries<Period>({ mois: periodAround('mois', '2026-03-10'), trimestre: periodAround('trimestre', '2026-03-10'), annee: periodAround('annee', '2026-03-10'), dates: { from: '2026-03-20', to: '2026-04-02' } })) {
    it(`${name} : rien ne sort de la page, chaque page est numérotée`, () => {
      const pages = composeStatement(rich, statement(rich, period)!, measure, true);
      pages.forEach((page, i) => {
        expect(texts([page])).toContain(`Page ${i + 1} sur ${pages.length}`);
        for (const op of page) {
          const bottom = op.k === 'text' ? op.y : op.k === 'rect' ? op.y + op.h : Math.max(op.y1, op.y2);
          expect(bottom).toBeLessThan(HEIGHT - 20);
          if (op.k === 'rect') { expect(op.x).toBeGreaterThanOrEqual(LEFT - 0.01); expect(op.x + op.w).toBeLessThanOrEqual(RIGHT + 0.01); }
          if (op.k !== 'text') continue;
          const w = measure(op.text, op.size, op.bold), start = op.align === 'right' ? op.x - w : op.align === 'center' ? op.x - w / 2 : op.x;
          expect(start, op.text).toBeGreaterThan(LEFT - 24);
          expect(start + w, op.text).toBeLessThan(RIGHT + 24);
        }
      });
    });
  }
  it('sans la liste des opérations, et avec très peu de données', () => {
    const s = statement(rich, periodAround('mois', '2026-03-10'))!;
    expect(texts(composeStatement(rich, s, measure, false)).some((t) => t.startsWith('Les opérations'))).toBe(false);
    const empty = data({ accounts: [account({ opening_date: '2026-06-15' })] });
    const pages = composeStatement(empty, statement(empty, periodAround('mois', '2026-06-15'))!, measure, true);
    expect(texts(pages)).toContain('Aucune dépense sur la période.');
    expect(texts(pages).join()).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('choix de la période', () => {
  const may = { from: '2026-05-01', to: '2026-05-31' };
  it('avance et recule par mois, trimestre, année ou même durée', () => {
    expect(shiftPeriod('mois', { from: '2026-01-01', to: '2026-01-31' }, -1)).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(shiftPeriod('trimestre', periodAround('trimestre', '2026-11-30'), 1)).toEqual({ from: '2027-01-01', to: '2027-03-31' });
    expect(shiftPeriod('annee', periodAround('annee', '2026-02-02'), -1)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(shiftPeriod('dates', { from: '2026-05-10', to: '2026-05-16' }, 1)).toEqual({ from: '2026-05-17', to: '2026-05-23' });
  });
  it('titres, noms de fichier et comparaison', () => {
    expect([periodTitle(may), fileName(may)]).toEqual(['Mai 2026', 'releve-2026-05.pdf']);
    expect([periodTitle(periodAround('trimestre', '2026-04-01')), fileName(periodAround('trimestre', '2026-04-01'))]).toEqual(['2e trimestre 2026', 'releve-2026-T2.pdf']);
    expect(fileName({ from: '2026-05-03', to: '2026-05-09' })).toBe('releve-2026-05-03_2026-05-09.pdf');
    expect(beforeLabel(may, { from: '2026-04-01', to: '2026-04-30' }, false)).toBe('en avr.');
    expect(beforeLabel(may, { from: '2026-04-01', to: '2026-04-12' }, true)).toBe('au 12 avr.');
  });
  it('lit l’adresse et ignore une valeur invalide', () => {
    expect(readPeriod(new URLSearchParams('type=dates&du=2026-05-03&au=2026-05-09'), '2026-06-15')).toEqual({ kind: 'dates', period: { from: '2026-05-03', to: '2026-05-09' } });
    expect(readPeriod(new URLSearchParams('type=x&du=2026-13-40&au=zz'), '2026-06-15')).toEqual({ kind: 'mois', period: { from: '2026-06-01', to: '2026-06-30' } });
    expect(kindOf(may)).toBe('mois');
  });
});
