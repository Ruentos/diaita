import { repo, getMeta, setMeta } from './db/repo.js';
import { uid } from './domain/dates.js';
import { prefill, newRecords, suggestIncrease, order } from './domain/strength.js';

/**
 * Exercices de muscu de la prochaine séance, séries pré-remplies d'après la dernière fois.
 * Reprend aussi les exercices ajoutés à la main (hors programme) et faits la dernière fois.
 */
export function plannedItems(session, history) {
  const items = structuredClone(session.items).filter(it => it.type !== 'cardio').map(it => ({
    exerciseId: it.exerciseId, name: it.name, restSec: it.restSec ?? null, stepKg: it.stepKg ?? null, planned: it.sets,
    done: prefill(it, history, session.id).map(s => ({ ...s, ok: false })) }));
  const last = history.filter(w => w.status === 'done' && w.sessionId === session.id).sort(order).at(-1);
  for (const it of last?.items || []) {
    if (it.planned?.length || !it.done.some(s => s.ok) || items.some(x => x.exerciseId === it.exerciseId)) continue;
    items.push({ exerciseId: it.exerciseId, name: it.name, restSec: it.restSec ?? null, stepKg: it.stepKg ?? null, planned: [],
      done: prefill({ exerciseId: it.exerciseId, sets: [] }, history, session.id).map(s => ({ ...s, ok: false })) });
  }
  return items;
}

/** Crée une séance en cours : copie figée de la séance type, séries pré-remplies. */
export function startWorkout(program, session, history, date) {
  const items = plannedItems(session, history);
  const cardio = [];
  for (const it of structuredClone(session.items)) {
    if (it.type === 'cardio') {
      cardio.push({ id: uid(), kind: it.kind, indoor: it.indoor, planned: it.segments, segments: structuredClone(it.segments),
        distanceKmOverride: null, targetKm: it.targetKm ?? null, done: false });
    }
  }
  return { id: uid(), date, programId: program.id, sessionId: session.id, sessionName: session.name,
    status: null, startedAt: Date.now(), items, cardio, note: '' };
}

export const saveDraft = w => setMeta('draft', w);
export const loadDraft = () => getMeta('draft');
export const discardDraft = () => repo.del('meta', 'draft');

const GRACE_MS = 5 * 60000;
const MAX_MS = 3 * 3600000;

/** Fin retenue : 5 min après la dernière série ou cardio validé (téléphone oublié avant « Terminer »), au plus 3 h. */
export function sessionEndAt(w, now = Date.now()) {
  const last = w.lastActivityAt ?? now;
  return Math.max(w.startedAt, Math.min(now, last + GRACE_MS, w.startedAt + MAX_MS));
}

/** Durée plausible des séries validées (minutes) : ~45 s d'effort + le repos de l'exercice (90 s par défaut). */
export function setsMinutes(w) {
  return (w.items || []).reduce((t, it) => t + (it.done || []).filter(s => s.ok).length * (0.75 + (it.restSec || 90) / 60), 0);
}

/** Séance saisie après coup (tout validé en quelques minutes) : on retient la durée estimée des séries. */
function estimateDuration(w) {
  const est = setsMinutes(w);
  if (w.durationManual || !(w.durationEstimated || (w.endedAt - w.startedAt) / 60000 < est / 2)) return;
  w.endedAt = w.startedAt + Math.round(est * 60000);
  w.durationEstimated = true;
}

/** Séance terminée, prête à être corrigée : même forme qu'une séance en cours (cardio compris). null si introuvable. */
export async function loadDone(id) {
  const w = await repo.get('workouts', id);
  if (w?.status !== 'done') return null;
  const cardio = (await repo.byDateRange('cardio', w.date, w.date)).filter(c => c.workoutId === w.id);
  return { ...w, cardio: cardio.map(c => ({ ...c, done: true })) };
}

/** Enregistre une séance terminée corrigée. Elle garde sa date et sa place dans l'historique. */
export async function saveDone(w) {
  const { cardio, ...done } = structuredClone(w);
  estimateDuration(done);
  const kept = cardio.filter(c => c.done);
  const before = (await repo.get('workouts', w.id))?.cardioIds ?? [];
  for (const id of before) if (!kept.some(c => c.id === id)) await repo.del('cardio', id);
  for (const { done: _, ...c } of kept) await repo.put('cardio', { ...c, date: done.date, workoutId: done.id });
  done.cardioIds = kept.map(c => c.id);
  await repo.put('workouts', done);
  return done;
}

/** Enregistre la séance terminée, ses blocs cardio faits, et renvoie records et suggestions. */
export async function finishWorkout(w) {
  const history = await repo.all('workouts');
  const done = { ...structuredClone(w), status: 'done', endedAt: sessionEndAt(w) };
  estimateDuration(done);
  for (const c of done.cardio.filter(c => c.done)) {
    await repo.put('cardio', { id: c.id, date: done.date, workoutId: done.id, kind: c.kind, indoor: c.indoor,
      planned: c.planned, segments: c.segments, distanceKmOverride: c.distanceKmOverride, targetKm: c.targetKm, note: '' });
  }
  done.cardioIds = done.cardio.filter(c => c.done).map(c => c.id);
  delete done.cardio;
  await repo.put('workouts', done);
  await discardDraft();
  const all = [...history, done];
  return {
    workout: done,
    records: newRecords(done, history),
    suggestions: done.items.filter(i => suggestIncrease(i.exerciseId, all, done.sessionId)).map(i => i.name),
  };
}

export async function skipWorkout(program, session, date) {
  const w = { id: uid(), date, programId: program.id, sessionId: session.id, sessionName: session.name,
    status: 'skipped', startedAt: Date.now(), endedAt: Date.now(), items: [], note: '' };
  await repo.put('workouts', w);
  return w;
}
