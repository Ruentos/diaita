import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { _resetForTests } from '../src/db/db.js';
import { repo, setMeta } from '../src/db/repo.js';
import { getProfile, saveProfile, latestWeight, DEFAULT_PROFILE } from '../src/state.js';

beforeEach(async () => { await _resetForTests(); });

describe('profil', () => {
  it('absent : null', async () => { expect(await getProfile()).toBeNull(); });
  it('complète avec les valeurs par défaut, y compris les réglages avancés', async () => {
    await setMeta('profile', { sex: 'h', advanced: { metStrength: 6 } });
    const p = await getProfile();
    expect(p.deficit).toBe(DEFAULT_PROFILE.deficit);
    expect(p.advanced.metStrength).toBe(6);
    expect(p.advanced.stepsBaseline).toBe(4000);
    expect(p.moments).toEqual(['petit-déj', 'déjeuner', 'collation', 'dîner']);
  });
  it('saveProfile fusionne', async () => {
    await saveProfile({ sex: 'f' });
    await saveProfile({ heightCm: 170 });
    expect((await getProfile()).sex).toBe('f');
  });
});

describe('dernier poids connu', () => {
  it('prend la pesée la plus récente jusqu\'à la date donnée', async () => {
    await repo.put('weighIns', { date: '2026-12-01', kg: 83 });
    await repo.put('weighIns', { date: '2026-12-08', kg: 82.4 });
    expect(await latestWeight('2026-12-05')).toEqual({ date: '2026-12-01', kg: 83 });
    expect((await latestWeight('2026-12-31')).kg).toBe(82.4);
    expect(await latestWeight('2026-11-01')).toBeNull();
  });
});
