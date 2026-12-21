import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { itemProtein, dayProtein, proteinGoal, proteinStatus } from '../src/domain/meals.js';
import { FOODS } from '../src/data/foods.js';
import { dailySummary } from '../src/domain/calories.js';
import { _resetForTests } from '../src/db/db.js';
import { repo } from '../src/db/repo.js';
import { saveProfile, loadDay, getProfile } from '../src/state.js';

const ref = id => FOODS.find(f => f.id === 'ref-' + id);

describe('protéines des aliments courants', () => {
  it('chaque aliment courant a ses protéines par portion', () => {
    for (const f of FOODS) expect(f.protPerPortion, f.name).toBeTypeOf('number');
  });
  it('skyr : 9,5 g pour 100 g, soit 42,75 g pour 450 g (3 pots)', () => {
    expect(itemProtein(ref('skyr'), 3)).toBeCloseTo(42.75, 2);
  });
  it('blanc de poulet 116 g ≈ 27 g', () => {
    expect(itemProtein(ref('poulet'), 1)).toBe(27);
  });
});

describe('protéines d’un plat perso', () => {
  it('emballé : g pour 100 g × poids × part', () => {
    expect(itemProtein({ mode: 'pack', protPer100: 10, netWeightG: 400 }, 0.5)).toBe(20);
  });
  it('portion et estimation', () => {
    expect(itemProtein({ mode: 'portion', protPerPortion: 12 }, 2)).toBe(24);
    expect(itemProtein({ mode: 'free', prot: 30 }, 1)).toBe(30);
  });
  it('non renseigné : null (inconnu, pas 0)', () => {
    expect(itemProtein({ mode: 'pack', kcalPer100: 100, netWeightG: 400 }, 1)).toBeNull();
  });
});

describe('protéines du jour', () => {
  const foods = new Map(FOODS.map(f => [f.id, f]));
  it('retrouve les protéines des repas déjà notés (sans champ prot) via l’aliment', () => {
    const logs = [{ items: [{ foodId: 'ref-skyr', qty: 3, kcal: 285 }, { foodId: 'ref-poulet', qty: 2, kcal: 260 }] }];
    const p = dayProtein(logs, foods);
    expect(p.grams).toBeCloseTo(42.75 + 54, 2);
    expect(p.unknown).toBe(0);
  });
  it('compte les plats dont on ne connaît pas les protéines', () => {
    const p = dayProtein([{ items: [{ kcal: 700 }, { foodId: 'x', qty: 1, kcal: 100 }] }], foods);
    expect(p).toEqual({ grams: 0, unknown: 2 });
  });
});

describe('objectif de protéines', () => {
  it('100 à 140 g par défaut, réglable', () => {
    expect(proteinGoal({})).toEqual({ min: 100, max: 140 });
    expect(proteinGoal({ protein: { min: 120, max: 150 } })).toEqual({ min: 120, max: 150 });
  });
  it('statut : bas, atteint, au-dessus', () => {
    const g = { min: 100, max: 140 };
    expect(proteinStatus(80, g)).toBe('low');
    expect(proteinStatus(100, g)).toBe('ok');
    expect(proteinStatus(160, g)).toBe('high');
  });
});

describe('pas d’objectif de pas', () => {
  const profile = { sex: 'h', birthYear: 1991, heightCm: 180, deficit: 500, advanced: {} };
  it('la cible du jour = dépense réelle − déficit, même le matin', () => {
    const s = dailySummary({ profile, kg: 80, date: '2026-12-07', steps: null, stepGoal: 10000 });
    expect(s.target).toBeCloseTo(s.base - 500, 6);
    expect(s.targetFromGoal).toBeUndefined();
  });
});

describe('journée chargée', () => {
  beforeEach(async () => { await _resetForTests(); });
  it('protéines du jour', async () => {
    await saveProfile({ sex: 'h', birthYear: 1991, heightCm: 180, deficit: 1000 });
    await repo.put('weighIns', { date: '2026-12-01', kg: 107 });
    await repo.put('foods', { id: 'perso', name: 'Lasagnes', mode: 'portion', kcalPerPortion: 500, protPerPortion: 25 });
    await repo.put('mealLog', { date: '2026-12-08', moment: 'déjeuner', status: 'conforme', items: [{ foodId: 'perso', qty: 1, kcal: 500 }, { foodId: 'ref-skyr', qty: 3, kcal: 285 }] });
    const d = await loadDay('2026-12-08', { today: '2026-12-08' });
    expect(d.protein.grams).toBeCloseTo(67.75, 2);
    expect(d.summary.target).toBeCloseTo(d.summary.spent - 1000, 6);
  });
  it('profil : objectif de protéines par défaut', async () => {
    await saveProfile({ sex: 'h' });
    expect((await getProfile()).protein).toEqual({ min: 100, max: 140 });
  });
});

describe('quantité en grammes', async () => {
  const { portionGrams, qtyLabel } = await import('../src/screens/foodPicker.js');
  it('lit les grammes du libellé de portion', () => {
    expect(portionGrams(ref('skyr'))).toBe(150);
    expect(portionGrams(ref('banane'))).toBeNull();
  });
  it('450 g de skyr = 3 portions, affiché « 450 g »', () => {
    expect(qtyLabel(ref('skyr'), 450 / 150)).toBe('450 g');
    expect(qtyLabel(ref('banane'), 2)).toBe('2 × 1 moyenne');
  });
});
