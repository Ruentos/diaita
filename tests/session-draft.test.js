import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { _resetForTests, _closeForTests } from '../src/db/db.js';
import { repo } from '../src/db/repo.js';
import { startWorkout, saveDraft, loadDraft, finishWorkout, skipWorkout, discardDraft } from '../src/workouts.js';

beforeEach(async () => { await _resetForTests(); });

const program = { id: 'p', name: 'PPL', sessions: [{ id: 'A', name: 'Push A', items: [
  { type: 'strength', exerciseId: 'dc', name: 'Développé couché', sets: [{ reps: 8, kg: 80 }, { reps: 8, kg: 80 }], restSec: 120 },
  { type: 'cardio', kind: 'incline', indoor: true, segments: [{ min: 20, kmh: 5, grade: 12 }], targetKm: null },
] }] };

describe('séance en cours', () => {
  it('démarre une séance figée (copie du programme), préremplie', () => {
    const w = startWorkout(program, program.sessions[0], [], '2026-12-08');
    expect(w.sessionName).toBe('Push A');
    expect(w.items[0].planned).toEqual([{ reps: 8, kg: 80 }, { reps: 8, kg: 80 }]);
    expect(w.items[0].done).toEqual([{ reps: 8, kg: 80, ok: false }, { reps: 8, kg: 80, ok: false }]);
    expect(w.cardio[0].planned).toEqual([{ min: 20, kmh: 5, grade: 12 }]);
    program.sessions[0].items[0].sets[0].kg = 999;
    expect(w.items[0].planned[0].kg).toBe(80);
    program.sessions[0].items[0].sets[0].kg = 80;
  });
  it('reprend le brouillon après fermeture de l\'app', async () => {
    const w = startWorkout(program, program.sessions[0], [], '2026-12-08');
    w.items[0].done[0].ok = true;
    await saveDraft(w);
    await _closeForTests();
    // nouvelle « ouverture » : on relit depuis la base
    const again = await loadDraft();
    expect(again).toEqual(w);
  });
  it('terminer enregistre la séance et le cardio, et vide le brouillon', async () => {
    const w = startWorkout(program, program.sessions[0], [], '2026-12-08');
    w.items[0].done.forEach(s => (s.ok = true));
    w.cardio[0].done = true;
    await saveDraft(w);
    const res = await finishWorkout(w);
    expect(await loadDraft()).toBeUndefined();
    const saved = await repo.get('workouts', w.id);
    expect(saved.status).toBe('done');
    expect(saved.endedAt).toBeGreaterThan(0);
    const cardio = await repo.all('cardio');
    expect(cardio).toHaveLength(1);
    expect(cardio[0]).toMatchObject({ workoutId: w.id, date: '2026-12-08', indoor: true, kind: 'incline' });
    expect(res.records).toEqual([]);
  });
  it('un bloc cardio non fait n\'est pas enregistré', async () => {
    const w = startWorkout(program, program.sessions[0], [], '2026-12-08');
    await finishWorkout(w);
    expect(await repo.all('cardio')).toHaveLength(0);
  });
  it('sauter une séance l\'enregistre comme sautée', async () => {
    await skipWorkout(program, program.sessions[0], '2026-12-08');
    const all = await repo.all('workouts');
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ status: 'skipped', sessionId: 'A', programId: 'p' });
  });
  it('abandonner efface le brouillon', async () => {
    await saveDraft(startWorkout(program, program.sessions[0], [], '2026-12-08'));
    await discardDraft();
    expect(await loadDraft()).toBeUndefined();
  });
});

import { vi } from 'vitest';
describe('durée enregistrée de la séance', () => {
  const T = Date.parse('2026-12-08T18:00:00');
  const finishAt = async (w, now) => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(now);
    try { return (await finishWorkout(w)).workout; } finally { vi.useRealTimers(); }
  };
  it('s\'arrête 5 min après la dernière série validée, pas au moment où on tape Terminer', async () => {
    const w = { ...startWorkout(program, program.sessions[0], [], '2026-12-08'), startedAt: T, lastActivityAt: T + 50 * 60000 };
    const done = await finishAt(w, T + 4 * 3600000);
    expect(done.endedAt).toBe(T + 55 * 60000);
  });
  it('plafonnée à 3 h', async () => {
    const w = { ...startWorkout(program, program.sessions[0], [], '2026-12-08'), startedAt: T, lastActivityAt: T + 5 * 3600000 };
    const done = await finishAt(w, T + 6 * 3600000);
    expect(done.endedAt).toBe(T + 3 * 3600000);
  });
  it('terminée tout de suite : l\'heure réelle', async () => {
    const w = { ...startWorkout(program, program.sessions[0], [], '2026-12-08'), startedAt: T, lastActivityAt: T + 40 * 60000 };
    const done = await finishAt(w, T + 42 * 60000);
    expect(done.endedAt).toBe(T + 42 * 60000);
  });
});

import { setsMinutes } from '../src/workouts.js';
describe('séance saisie après coup', () => {
  const T = Date.parse('2026-12-20T18:00:00');
  const item = (n, restSec = null) => ({ name: 'x', restSec, planned: [], done: Array.from({ length: n }, () => ({ kg: 20, reps: 10, ok: true })) });
  it('durée estimée des séries validées : 45 s + repos (90 s par défaut) par série', () => {
    expect(setsMinutes({ items: [item(3), item(3), item(4)] })).toBeCloseTo(22.5, 5);
    expect(setsMinutes({ items: [item(2, 120)] })).toBeCloseTo(5.5, 5);
    expect(setsMinutes({ items: [{ ...item(3), done: [{ ok: false }, { ok: true }, { ok: false }] }] })).toBeCloseTo(2.25, 5);
  });
  it('tout saisi en 1 min : la durée retenue est l\'estimation, signalée comme telle', async () => {
    const w = { ...startWorkout(program, program.sessions[0], [], '2026-12-20'), startedAt: T, lastActivityAt: T + 60000,
      items: [item(3), item(3), item(4)] };
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T + 70000);
    let done;
    try { done = (await finishWorkout(w)).workout; } finally { vi.useRealTimers(); }
    expect(done.endedAt).toBe(T + 22.5 * 60000);
    expect(done.durationEstimated).toBe(true);
  });
  it('une vraie séance plus longue que l\'estimation garde son heure réelle', async () => {
    const w = { ...startWorkout(program, program.sessions[0], [], '2026-12-20'), startedAt: T, lastActivityAt: T + 40 * 60000,
      items: [item(3), item(3), item(4)] };
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T + 42 * 60000);
    let done;
    try { done = (await finishWorkout(w)).workout; } finally { vi.useRealTimers(); }
    expect(done.endedAt).toBe(T + 42 * 60000);
    expect(done.durationEstimated).toBeUndefined();
  });
});
