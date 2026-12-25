import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { repo } from '../src/db/repo.js';
import { _resetForTests } from '../src/db/db.js';
import { loadPlans, putPlan, setUsual, recentMeals } from '../src/mealPlans.js';
import { fixedMoments } from '../src/domain/mealgen.js';
import { eachDay } from '../src/domain/dates.js';

const M = 'petit-déj';
const old = [{ foodId: 'ref-baguette', name: 'Baguette', qty: 1, kcal: 230 }];
const prot = [...old, { foodId: 'ref-skyr', name: 'Skyr', qty: 1, kcal: 95 }];
const names = (rows, date) => rows.find(p => p.date === date && p.moment === M)?.items.map(i => i.name);

beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 25, 9) }); await _resetForTests(); });
afterEach(() => vi.useRealTimers());

describe('repas habituel', () => {
  it('remplace l\'ancien petit-déj partout à partir d\'aujourd\'hui, semaines suivantes comprises, sans toucher au passé', async () => {
    for (const d of eachDay('2026-12-21', '2026-12-31')) await repo.put('mealPlan', { date: d, moment: M, items: old });
    await repo.put('mealPlan', { date: '2026-12-26', moment: 'dîner', items: old });
    await setUsual(M, prot, '2026-12-22');
    const rows = await loadPlans('2026-12-21', '2027-02-10');
    expect(names(rows, '2026-12-24')).toEqual(['Baguette']);
    for (const d of ['2026-12-25', '2026-12-28', '2027-02-10']) expect(names(rows, d)).toEqual(['Baguette', 'Skyr']);
    expect(rows.filter(p => p.moment === 'dîner')).toHaveLength(1);
  });

  it('un jour modifié ou vidé garde sa différence', async () => {
    await setUsual(M, prot, '2026-12-25');
    await putPlan('2026-12-26', M, old);
    await putPlan('2026-12-27', M, []);
    const rows = await loadPlans('2026-12-25', '2026-12-28');
    expect(names(rows, '2026-12-26')).toEqual(['Baguette']);
    expect(names(rows, '2026-12-27')).toEqual([]);
    expect(names(rows, '2026-12-28')).toEqual(['Baguette', 'Skyr']);
  });

  it('changer d\'habitude conserve les jours passés', async () => {
    await setUsual(M, old, '2026-12-25');
    vi.setSystemTime(new Date(2026, 11, 28, 9));
    await setUsual(M, prot, '2026-12-28');
    const rows = await loadPlans('2026-12-25', '2026-12-29');
    expect(names(rows, '2026-12-27')).toEqual(['Baguette']);
    expect(names(rows, '2026-12-28')).toEqual(['Baguette', 'Skyr']);
  });

  it('générer la semaine suivante ne ramène pas l\'ancien', async () => {
    await repo.put('mealPlan', { date: '2026-12-24', moment: M, items: old });
    await setUsual(M, prot, '2026-12-25');
    const weekPlans = await loadPlans('2026-12-28', '2027-01-03');
    expect(fixedMoments({ days: eachDay('2026-12-28', '2027-01-03'), moments: [M], weekPlans, previousPlans: await loadPlans('2026-12-01', '2026-12-27') })).toEqual([]);
  });

  it('propose les repas récents sans doublon, du plus récent au plus ancien', async () => {
    await repo.put('mealLog', { date: '2026-12-21', moment: M, status: 'conforme', items: old });
    for (const d of ['2026-12-22', '2026-12-23']) await repo.put('mealLog', { date: d, moment: M, status: 'remplacé', items: prot });
    expect((await recentMeals(M, '2026-12-25')).map(r => r.date)).toEqual(['2026-12-23', '2026-12-21']);
  });
});
