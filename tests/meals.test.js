import { describe, it, expect } from 'vitest';
import { itemKcal, dayConsumed, copyWeek, deviations, planKcal } from '../src/domain/meals.js';
import { aggregate, adherence } from '../src/domain/periods.js';
import { FOODS } from '../src/data/foods.js';
import { EXERCISES } from '../src/data/exercises.js';

describe('calories d\'un plat', () => {
  it('produit emballé : kcal/100 g × poids net × portion', () => {
    expect(itemKcal({ mode: 'pack', kcalPer100: 450, netWeightG: 200 }, 0.5)).toBe(450);
  });
  it('aliment en portions', () => {
    expect(itemKcal({ mode: 'portion', kcalPerPortion: 80 }, 2)).toBe(160);
  });
  it('plat libre : la valeur tapée, multipliée par la quantité', () => {
    expect(itemKcal({ mode: 'free', kcal: 650 }, 1)).toBe(650);
  });
  it('valeurs manquantes : 0, pas NaN', () => {
    expect(itemKcal({ mode: 'pack' }, 1)).toBe(0);
  });
});

describe('journée et semaine', () => {
  const logs = [
    { date: '2026-12-07', moment: 'déjeuner', status: 'conforme', items: [{ kcal: 600 }] },
    { date: '2026-12-07', moment: 'dîner', status: 'écart', items: [{ kcal: 1100 }], note: 'pizza' },
    { date: '2026-12-07', moment: 'collation', status: 'retiré', items: [] },
    { date: '2026-12-07', moment: 'petit-déj', status: 'ajouté', items: [{ kcal: 300 }, { kcal: 120 }] },
  ];
  it('consommé = somme des plats réellement mangés (un repas retiré compte 0)', () => {
    expect(dayConsumed(logs)).toBe(2120);
  });
  it('total d\'un plan', () => { expect(planKcal({ items: [{ kcal: 300 }, { kcal: 200 }] })).toBe(500); });
  it('compte les écarts et changements', () => {
    expect(deviations(logs)).toEqual({ ecarts: 1, ajouts: 1, retraits: 1, remplacements: 0, conformes: 1 });
  });
  it('recopie une semaine de plan', () => {
    const plan = [{ date: '2026-12-07', moment: 'déjeuner', items: [{ name: 'Riz poulet', kcal: 600 }] },
      { date: '2026-12-13', moment: 'dîner', items: [] }];
    const out = copyWeek(plan, '2026-12-07', '2026-12-14');
    expect(out.map(p => p.date)).toEqual(['2026-12-14', '2026-12-20']);
    expect(out[0].items).toEqual(plan[0].items);
    expect(out[0].items).not.toBe(plan[0].items);
  });
});

describe('périodes', () => {
  it('agrège consommé / dépensé / bilan', () => {
    const days = [{ date: '2026-12-07', consumed: 2000, spent: 2600, balance: -600 },
      { date: '2026-12-08', consumed: 2400, spent: 2400, balance: 0 },
      { date: '2026-12-09', consumed: 0, spent: null, balance: null }];
    const a = aggregate(days);
    expect(a.sum.balance).toBe(-600);
    expect(a.mean.consumed).toBe(2200);
    expect(a.daysWithData).toBe(2);
  });
  it('adhérence de la semaine', () => {
    const r = adherence({
      range: { from: '2026-12-07', to: '2026-12-13' },
      profile: { sessionsPerWeek: 4, cardioMinPerWeek: 150 },
      workouts: [1, 2, 3].map(i => ({ date: `2026-12-0${i + 6}`, status: 'done' })).concat([{ date: '2026-12-10', status: 'skipped' }]),
      cardioLogs: [{ date: '2026-12-08', segments: [{ min: 40, kmh: 5, grade: 12 }] }],
      steps: [{ date: '2026-12-07', count: 11000 }, { date: '2026-12-08', count: 8000 }],
      mealLogs: [{ status: 'conforme' }, { status: 'écart' }],
    });
    expect(r.sessions).toEqual({ done: 3, target: 4, skipped: 1 });
    expect(r.cardioMin).toEqual({ done: 40, target: 150 });
    expect(r.stepsDaysHit).toBeUndefined(); // pas d'objectif de pas : on suit, on ne juge pas
    expect(r.stepsAvg).toBe(9500);
    expect(r.stepsDaysLogged).toBe(2);
    expect(r.mealsConformRate).toBe(0.5);
  });
});

describe('listes de référence', () => {
  it('au moins 40 aliments et 40 exercices, identifiants uniques', () => {
    expect(FOODS.length).toBeGreaterThanOrEqual(40);
    expect(EXERCISES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(FOODS.map(f => f.id)).size).toBe(FOODS.length);
    expect(new Set(EXERCISES.map(e => e.id)).size).toBe(EXERCISES.length);
    expect(FOODS.every(f => f.mode === 'portion' && f.kcalPerPortion > 0)).toBe(true);
  });
});

import { nextMealToValidate } from '../src/domain/meals.js';
describe('prochain repas à valider', () => {
  const moments = ['petit-déj', 'déjeuner', 'collation', 'dîner'];
  it('premier moment prévu et pas encore noté', () => {
    const plans = [{ moment: 'déjeuner', items: [{ kcal: 600 }] }, { moment: 'dîner', items: [{ kcal: 700 }] }];
    expect(nextMealToValidate(moments, plans, [])).toBe('déjeuner');
    expect(nextMealToValidate(moments, plans, [{ moment: 'déjeuner', status: 'conforme' }])).toBe('dîner');
  });
  it('rien de prévu ou tout noté : null', () => {
    expect(nextMealToValidate(moments, [], [])).toBeNull();
    expect(nextMealToValidate(moments, [{ moment: 'dîner', items: [{ kcal: 1 }] }], [{ moment: 'dîner' }])).toBeNull();
  });
});

describe('jours incomplets', () => {
  const d = (date, consumed) => ({ date, consumed, spent: 2600, balance: consumed - 2600, base: 2100 });
  it('aujourd\'hui (en cours) ne compte pas dans les moyennes', () => {
    const a = aggregate([d('2026-12-07', 2000), d('2026-12-08', 400)], { today: '2026-12-08' });
    expect(a.daysWithData).toBe(1);
    expect(a.mean.consumed).toBe(2000);
  });
  it('un jour où seul un en-cas est noté (< 40 % du maintien de base) ne compte pas', () => {
    const a = aggregate([d('2026-12-05', 2000), d('2026-12-06', 300)]);
    expect(a.daysWithData).toBe(1);
  });
});
