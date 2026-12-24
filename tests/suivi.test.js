import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { lastPerformance, compareSets, prefill, suggestIncrease, exerciseHistory, workoutProgress } from '../src/domain/strength.js';
import { applyFoodEdit } from '../src/domain/meals.js';
import { plannedItems } from '../src/workouts.js';
import { FOODS } from '../src/data/foods.js';
import { qtyLabel, allFoods, editFood, editQty, foodsRev } from '../src/screens/foodPicker.js';
import { _resetForTests } from '../src/db/db.js';
import { repo } from '../src/db/repo.js';

const sets = (n, reps, kg, ok = true) => Array.from({ length: n }, () => ({ reps, kg, ok }));
const w = (id, date, sessionId, items) => ({ id, date, sessionId, sessionName: sessionId, status: 'done', startedAt: Date.parse(date), items });
const dc = (done, planned = sets(3, 8, 0)) => ({ exerciseId: 'dc', name: 'DC', planned, done });
const A = { id: 'A', name: 'Séance A', items: [{ type: 'strength', exerciseId: 'dc', name: 'DC', sets: [{ reps: 8, kg: 0 }, { reps: 8, kg: 0 }, { reps: 8, kg: 0 }] }] };

describe('comparaison avec la séance précédente', () => {
  const hist = [w('1', '2026-12-01', 'A', [dc(sets(3, 8, 80))]), w('2', '2026-12-03', 'B', [dc(sets(3, 15, 50))])];
  it('référence : la même séance type avant une plus récente d\'une autre', () => {
    expect(lastPerformance('dc', hist, 'A').workout.id).toBe('1');
    expect(lastPerformance('dc', hist, 'C').workout.id).toBe('2');
    expect(lastPerformance('squat', hist, 'A')).toBeNull();
  });
  it('charge d\'abord, reps ensuite', () => {
    expect(compareSets(sets(3, 8, 80), sets(3, 6, 82.5))).toEqual({ kg: 2.5, reps: -6, trend: 'up' });
    expect(compareSets(sets(3, 8, 80), sets(3, 7, 80)).trend).toBe('down');
    expect(compareSets(sets(3, 8, 80), sets(3, 8, 80)).trend).toBe('same');
  });
  it('historique d\'un exercice du plus récent au plus ancien', () => {
    const e = exerciseHistory('dc', [...hist, w('3', '2026-12-05', 'A', [dc(sets(3, 8, 82.5))])]);
    expect(e.map(x => x.workout.id)).toEqual(['3', '2', '1']);
    expect(e[0].diff.kg).toBe(2.5); // comparée à la séance A, pas à la B
    expect(e[1].diff).toBeNull();
  });
  it('progrès d\'une séance : comparée à la même séance type', () => {
    const cur = w('3', '2026-12-05', 'A', [dc(sets(3, 9, 80))]);
    expect(workoutProgress(cur, [...hist, cur])).toEqual({ up: 1, down: 0, same: 0 });
    expect(workoutProgress(hist[0], [...hist, cur])).toBeNull();
  });
});

describe('pré-remplissage', () => {
  it('garde les séries en plus et la charge pour une série manquante', () => {
    expect(prefill(A.items[0], [w('1', '2026-12-01', 'A', [dc(sets(4, 8, 80))])], 'A')).toHaveLength(4);
    expect(prefill(A.items[0], [w('1', '2026-12-01', 'A', [dc(sets(2, 8, 80))])], 'A')[2]).toEqual({ reps: 8, kg: 80 });
  });
  it('reprend un exercice ajouté à la main la dernière fois, pas un exercice retiré du programme', () => {
    const last = w('1', '2026-12-01', 'A', [dc(sets(3, 8, 80)),
      { exerciseId: 'curl', name: 'Curl', planned: [], done: sets(3, 12, 14) },
      { exerciseId: 'dips', name: 'Dips', planned: sets(3, 10, 0), done: sets(3, 10, 0) }]);
    const items = plannedItems(A, [last]);
    expect(items.map(i => i.exerciseId)).toEqual(['dc', 'curl']);
    expect(items[1].done[0]).toEqual({ reps: 12, kg: 14, ok: false });
  });
  it('hausse de charge par exercice : reprise du programme, ou de la dernière fois hors programme', () => {
    const s = { ...A, items: [{ ...A.items[0], stepKg: 1.25 }] };
    const last = w('1', '2026-12-01', 'A', [{ exerciseId: 'curl', name: 'Curl', planned: [], done: sets(3, 12, 14), stepKg: 1 }]);
    expect(plannedItems(s, [last]).map(i => i.stepKg)).toEqual([1.25, 1]);
    expect(plannedItems(A, [])[0].stepKg).toBeNull();
  });
  it('+2,5 kg proposé seulement après deux réussites à la même charge', () => {
    const h = [w('1', '2026-12-01', 'A', [dc(sets(3, 8, 80))]), w('2', '2026-12-03', 'A', [dc(sets(3, 8, 82.5))])];
    expect(suggestIncrease('dc', h, 'A')).toBe(false);
    expect(suggestIncrease('dc', [...h, w('3', '2026-12-05', 'B', [dc(sets(3, 8, 60))]), w('4', '2026-12-06', 'A', [dc(sets(3, 8, 82.5))])], 'A')).toBe(true);
  });
});

describe('correction d\'une fiche aliment', () => {
  const pack = { id: 'x', name: 'Skyr', mode: 'pack', kcalPer100: 60, netWeightG: 400 };
  it('calories : recalcule seulement cet aliment', () => {
    const items = [{ foodId: 'x', name: 'Skyr', qty: 0.5, kcal: 120, qtyLabel: '½' }, { foodId: 'y', qty: 1, kcal: 99 }];
    expect(applyFoodEdit(items, pack, { ...pack, kcalPer100: 100 }, qtyLabel)).toBe(1);
    expect(items.map(i => i.kcal)).toEqual([200, 99]);
  });
  it('poids du paquet : une quantité en grammes reste la même', () => {
    const items = [{ foodId: 'x', qty: 150 / 400, kcal: 90, qtyLabel: '150 g' }];
    applyFoodEdit(items, pack, { ...pack, netWeightG: 500 }, qtyLabel);
    expect(items[0]).toMatchObject({ kcal: 90, qtyLabel: '150 g' });
  });
  it('protéines seules : les calories notées ne bougent pas', () => {
    const items = [{ foodId: 'x', qty: 1, kcal: 250 }];
    expect(applyFoodEdit(items, pack, { ...pack, protPer100: 10 }, qtyLabel)).toBe(0);
    expect(items[0].kcal).toBe(250);
  });
});

describe('édition depuis l\'écran', () => {
  beforeEach(async () => { await _resetForTests(); document.body.innerHTML = ''; });
  const wait = async fn => { for (let i = 0; i < 100; i++) { const r = fn(); if (r) return r; await new Promise(r => setTimeout(r, 5)); } throw new Error('délai dépassé'); };
  const type = (label, v) => { const f = [...document.querySelectorAll('.field')].filter(x => x.textContent.startsWith(label)).at(-1).querySelector('input'); f.value = v; f.dispatchEvent(new Event('input')); };
  const click = t => [...document.querySelectorAll('button')].filter(b => b.textContent === t).at(-1).click();

  it('aliment courant corrigé : remplace l\'original, met à jour les repas, puis se rétablit', async () => {
    const poulet = FOODS.find(f => f.id === 'ref-poulet');
    await repo.put('mealLog', { date: '2026-12-08', moment: 'dîner', status: 'ajouté', items: [{ foodId: poulet.id, name: poulet.name, qty: 2, kcal: 260 }] });
    const rev = foodsRev;
    let p = editFood(poulet);
    await wait(() => document.querySelector('.sheet'));
    type('Calories', '150'); type('Protéines', '30'); click('Enregistrer');
    const edited = await p;
    expect(foodsRev).toBeGreaterThan(rev);
    expect(edited).toMatchObject({ kcalPerPortion: 150, protPerPortion: 30 });
    expect((await allFoods()).filter(f => f.id === poulet.id)).toHaveLength(1);
    expect((await repo.all('mealLog'))[0].items[0].kcal).toBe(300);
    p = editFood(edited);
    await wait(() => document.querySelector('.sheet'));
    click('Rétablir les valeurs d\'origine');
    await p;
    expect((await repo.all('mealLog'))[0].items[0].kcal).toBe(260);
    expect(await repo.all('foods')).toEqual([]);
  });
  it('plat sans fiche : en reçoit une, avec ses protéines', async () => {
    const p = editQty({ name: 'Couscous', kcal: 700 });
    await wait(() => document.querySelector('.sheet'));
    type('Protéines', '35'); click('Enregistrer dans ma liste');
    const n = await p;
    expect(n).toMatchObject({ name: 'Couscous', qty: 1, kcal: 700 });
    expect(await repo.get('foods', n.foodId)).toMatchObject({ prot: 35, mode: 'free' });
  });
});
