import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { _resetForTests } from '../src/db/db.js';
import { repo, setMeta } from '../src/db/repo.js';
import { getProfile, saveProfile, latestWeight, DEFAULT_PROFILE, loadDay } from '../src/state.js';

beforeEach(async () => { await _resetForTests(); });

describe('profil', () => {
  it('absent : null', async () => { expect(await getProfile()).toBeNull(); });
  it('complète avec les valeurs par défaut, y compris les réglages avancés', async () => {
    await setMeta('profile', { sex: 'h', advanced: { metStrength: 6 } });
    const p = await getProfile();
    expect(p.deficit).toBe(DEFAULT_PROFILE.deficit);
    expect(p.advanced.metStrength).toBe(6);
    expect(p.advanced.strideFactor).toBe(0.415);
    expect(p.advanced.stepsBaseline).toBeUndefined();
    expect(p.moments).toEqual(['petit-déj', 'déjeuner', 'collation', 'dîner']);
  });
  it('saveProfile fusionne', async () => {
    await saveProfile({ sex: 'f' });
    await saveProfile({ heightCm: 170 });
    expect((await getProfile()).sex).toBe('f');
  });
});

describe('données d\'une journée', () => {
  it('assemble pesée, pas, cardio, séances, repas et bilan', async () => {
    await saveProfile({ sex: 'h', birthYear: 1991, heightCm: 180, deficit: 500 });
    await repo.put('weighIns', { date: '2026-12-07', kg: 80 });
    await repo.put('steps', { date: '2026-12-08', count: 12000 });
    await repo.put('cardio', { id: 'c', date: '2026-12-08', indoor: true, kind: 'run', segments: [{ min: 30, kmh: 8, grade: 0 }] });
    await repo.put('mealLog', { date: '2026-12-08', moment: 'déjeuner', status: 'conforme', items: [{ kcal: 700 }] });
    const d = await loadDay('2026-12-08');
    expect(d.kg).toBe(80);
    expect(d.steps).toBe(12000);
    expect(d.consumed).toBe(700);
    expect(d.summary.cardioKcal).toBeCloseTo(320, 1);
    expect(d.summary.treadmillSteps).toBe(Math.round(4000 / 0.747));
    expect(d.summary.complete).toBe(true);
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

describe('jour antérieur à la première pesée', () => {
  it('prend la première pesée (bug du lundi 7 : pesée d’inscription le 8)', async () => {
    await saveProfile({ sex: 'h', birthYear: 1991, heightCm: 180 });
    await repo.put('weighIns', { date: '2026-12-08', kg: 83.7 });
    await repo.put('weighIns', { date: '2026-12-15', kg: 83 });
    await repo.put('steps', { date: '2026-12-07', count: 11035 });
    const d = await loadDay('2026-12-07');
    expect(d.kg).toBe(83.7);
    expect(d.summary.complete).toBe(true);
    expect(d.summary.stepsKcal).toBeGreaterThan(0);
  });
  it('sans aucune pesée, reste inconnu', async () => {
    await saveProfile({ sex: 'h', birthYear: 1991, heightCm: 180 });
    expect((await loadDay('2026-12-07')).summary.complete).toBe(false);
  });
});
