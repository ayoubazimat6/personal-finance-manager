import { describe, expect, it } from 'vitest';
import { addMonths, isIsoDate, monthsBetween, previousPeriod, presetPeriod, todayIn } from '../../src/lib/dates';
import { formatCompact, formatMoney, formatPercent, parseAmount, percent, toCents, toDecimal, toInput } from '../../src/lib/money';

describe('montants', () => {
  it('convertit les décimales PostgreSQL sans arrondi flottant', () => {
    expect(toCents('0.10') + toCents('0.20')).toBe(30);
    expect(toCents('1.15')).toBe(115); // 1.15 * 100 = 114.99999999999999
    expect(toCents('999999999999.99')).toBe(99_999_999_999_999);
    expect(toCents('-12.5')).toBe(-1250);
    expect(toCents('100')).toBe(10_000);
    expect(toCents('-0.00')).toBe(0);
    expect(() => toCents('1.234')).toThrow();
  });
  it('fait un aller-retour exact', () => {
    for (const c of [0, 1, 99, 100, -1, -12345, 99_999_999_999_999]) expect(toCents(toDecimal(c))).toBe(c);
  });
  it('lit la saisie libre', () => {
    expect(parseAmount('1 234,50')).toBe(123_450);
    expect(parseAmount('50')).toBe(5000);
    expect(parseAmount(',5')).toBe(50);
    expect(parseAmount('12.')).toBe(1200);
    for (const bad of ['', 'abc', '1,234', '1.2.3', '1e5', '--5', '9999999999999']) expect(parseAmount(bad)).toBeNull();
  });
  it('affiche en français', () => {
    expect(formatMoney(123_456_789)).toBe('1\u00a0234\u00a0567,89\u00a0DH');
    expect(formatMoney(-5000)).toBe('−50\u00a0DH');
    expect(formatMoney(5050, { sign: true })).toBe('+50,50\u00a0DH');
    expect(formatMoney(149_960, { round: true })).toBe('1\u00a0500\u00a0DH');
    expect(formatCompact(1_250_000)).toBe('12,5\u00a0k');
    expect(formatPercent(-3.5)).toBe('−3,5\u00a0%');
    expect(toInput(1250)).toBe('12,50');
    expect(percent(1, 0)).toBeNull();
  });
});

describe('dates', () => {
  it('respecte la fin de mois', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-01-31', -2)).toBe('2025-11-30');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
  it('compte les mois entiers', () => {
    expect(monthsBetween('2026-06-15', '2026-12-14')).toBe(5);
    expect(monthsBetween('2026-06-15', '2026-12-15')).toBe(6);
    expect(monthsBetween('2026-01-31', '2026-02-28')).toBe(1);
  });
  it('compare un mois en cours au même stade du mois précédent', () => {
    expect(previousPeriod(presetPeriod('month', '2026-03-31'), '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(previousPeriod(presetPeriod('month', '2026-06-15'), '2026-06-15')).toEqual({ from: '2026-05-01', to: '2026-05-15' });
    expect(previousPeriod({ from: '2026-05-01', to: '2026-05-31' }, '2026-06-15')).toEqual({ from: '2026-04-01', to: '2026-04-30' });
    expect(previousPeriod({ from: '2026-05-10', to: '2026-05-19' }, '2026-06-15')).toEqual({ from: '2026-04-30', to: '2026-05-09' });
  });
  it('utilise le fuseau du propriétaire et rejette les dates impossibles', () => {
    expect(todayIn('Asia/Tokyo', new Date('2026-06-15T20:00:00Z'))).toBe('2026-06-16');
    expect(isIsoDate('2026-02-30')).toBe(false);
  });
});
