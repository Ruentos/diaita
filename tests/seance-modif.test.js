import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { _resetForTests } from '../src/db/db.js';
import { repo } from '../src/db/repo.js';
import { startWorkout, saveDraft, loadDraft, finishWorkout, loadDone, saveDone, plannedItems } from '../src/workouts.js';

const session = { id: 'A', name: 'Push', items: [
  { type: 'strength', exerciseId: 'dc', name: 'Développé couché', sets: [{ reps: 8, kg: 80 }], restSec: 120 },
  { type: 'cardio', kind: 'incline', indoor: true, segments: [{ min: 20, kmh: 5, grade: 12 }], targetKm: null }] };
const program = { id: 'p', sessions: [session] };
const triceps = { exerciseId: 'extension-poulie', name: 'Extension triceps poulie', restSec: null, planned: [],
  done: [12, 10, 8].map(reps => ({ reps, kg: 13, ok: true })) };

async function finished() {
  const w = startWorkout(program, session, [], '2026-12-27');
  w.items[0].done[0].ok = true; w.cardio[0].done = true;
  return (await finishWorkout(w)).workout;
}
beforeEach(_resetForTests);

describe('modifier une séance terminée', () => {
  it('ajoute un exercice oublié sans créer de doublon ni toucher à la séance en cours', async () => {
    const id = (await finished()).id;
    const running = startWorkout(program, session, [], '2026-12-28');
    await saveDraft(running);
    const w = await loadDone(id);
    w.items.push(structuredClone(triceps));
    await saveDone(w);
    const all = await repo.all('workouts');
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id, status: 'done', date: '2026-12-27' });
    expect(all[0].items[1].done.map(s => s.reps)).toEqual([12, 10, 8]);
    expect(all[0].cardio).toBeUndefined();
    expect(await repo.all('cardio')).toHaveLength(1);
    expect((await loadDraft()).id).toBe(running.id);
    // la prochaine séance le reprend
    expect(plannedItems(session, all)[1].done.map(s => [s.reps, s.kg])).toEqual([[12, 13], [10, 13], [8, 13]]);
  });
  it('durée estimée recalculée, durée saisie à la main conservée', async () => {
    const first = await finished();
    expect(first.durationEstimated).toBe(true);
    const w = await loadDone(first.id);
    w.items.push(structuredClone(triceps));
    const saved = await saveDone(w);
    expect(saved.endedAt).toBeGreaterThan(first.endedAt);
    delete saved.durationEstimated;
    const manual = { ...saved, cardio: [], durationManual: true, endedAt: saved.startedAt + 60000 };
    expect((await saveDone(manual)).endedAt).toBe(saved.startedAt + 60000);
  });
  it('retirer puis remettre le cardio (annulation)', async () => {
    const w = await loadDone((await finished()).id);
    await saveDone({ ...w, cardio: [] });
    expect(await repo.all('cardio')).toHaveLength(0);
    await saveDone(w);
    expect(await repo.all('cardio')).toHaveLength(1);
    expect((await loadDone(w.id)).cardio).toHaveLength(1);
  });
});
