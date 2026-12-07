import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { openDiaitaDb, STORES, _resetForTests } from '../src/db/db.js';
import { repo, getMeta, setMeta } from '../src/db/repo.js';

beforeEach(async () => { await _resetForTests(); });

describe('base locale', () => {
  it('crée les 11 stores', async () => {
    const db = await openDiaitaDb();
    expect([...db.objectStoreNames].sort()).toEqual([...STORES].sort());
    expect(STORES.length).toBe(11);
  });
  it('lit par plage de dates', async () => {
    await repo.put('weighIns', { date: '2026-12-07', kg: 82.4 });
    await repo.put('weighIns', { date: '2027-01-02', kg: 81.9 });
    const dec = await repo.byDateRange('weighIns', '2026-12-01', '2026-12-31');
    expect(dec).toEqual([{ date: '2026-12-07', kg: 82.4 }]);
  });
  it('plage de dates sur un store indexé par date', async () => {
    await repo.put('cardio', { id: 'a', date: '2026-12-07', segments: [] });
    await repo.put('cardio', { id: 'b', date: '2026-12-20', segments: [] });
    const r = await repo.byDateRange('cardio', '2026-12-07', '2026-12-13');
    expect(r.map(x => x.id)).toEqual(['a']);
  });
  it('clé composée date + moment pour les repas', async () => {
    await repo.put('mealPlan', { date: '2026-12-07', moment: 'déjeuner', items: [] });
    expect(await repo.get('mealPlan', ['2026-12-07', 'déjeuner'])).toBeTruthy();
    const r = await repo.byDateRange('mealPlan', '2026-12-07', '2026-12-07');
    expect(r.length).toBe(1);
  });
  it('méta et suppression', async () => {
    await setMeta('profile', { sex: 'h' });
    expect(await getMeta('profile')).toEqual({ sex: 'h' });
    await repo.del('meta', 'profile');
    expect(await getMeta('profile')).toBeUndefined();
  });
});
