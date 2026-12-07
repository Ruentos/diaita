import { describe, it, expect } from 'vitest';
import { todayKey, addDays, weekRange, monthRange, daysBetween, uid, weekdayOf } from '../src/domain/dates.js';

describe('dates', () => {
  it('todayKey utilise l\'heure locale, pas UTC', () => {
    expect(todayKey(new Date(2026, 11, 8, 23, 59))).toBe('2026-12-08');
    expect(todayKey(new Date(2026, 11, 8, 0, 1))).toBe('2026-12-08');
  });
  it('weekRange va du lundi au dimanche', () => {
    expect(weekRange('2026-12-10')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(weekRange('2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(weekRange('2026-12-07')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });
  it('addDays passe les fins de mois et d\'année', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('monthRange et daysBetween', () => {
    expect(monthRange('2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(daysBetween('2026-12-07', '2026-12-21')).toBe(14);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // changement d'heure
  });
  it('weekdayOf renvoie 0 pour dimanche, 1 pour lundi', () => {
    expect(weekdayOf('2026-12-07')).toBe(1);
    expect(weekdayOf('2026-12-13')).toBe(0);
  });
  it('uid est unique', () => {
    expect(uid()).not.toBe(uid());
  });
});
