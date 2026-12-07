export const epley = (kg, reps) => kg * (1 + reps / 30);

const order = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.startedAt || 0) - (b.startedAt || 0));

/** Séances terminées contenant l'exercice, de la plus ancienne à la plus récente. */
function withExercise(exerciseId, workouts) {
  return workouts.filter(w => w.status === 'done' && w.items?.some(i => i.exerciseId === exerciseId)).sort(order);
}

const doneSets = (w, exerciseId) =>
  w.items.filter(i => i.exerciseId === exerciseId).flatMap(i => i.done || []).filter(s => s.ok && s.reps > 0);

export function bestSet(sets) {
  return sets.reduce((best, s) => (!best || epley(s.kg, s.reps) > epley(best.kg, best.reps) ? s : best), null);
}

export function recordsFor(exerciseId, workouts) {
  const sets = withExercise(exerciseId, workouts).flatMap(w => doneSets(w, exerciseId));
  if (!sets.length) return { maxKg: null, best1RM: null, bestSet: null };
  const b = bestSet(sets);
  return { maxKg: Math.max(...sets.map(s => s.kg)), best1RM: epley(b.kg, b.reps), bestSet: b };
}

/** Records battus par `workout` par rapport à l'historique (qui ne la contient pas). */
export function newRecords(workout, history) {
  const out = [];
  for (const item of workout.items || []) {
    const prev = recordsFor(item.exerciseId, history.filter(h => h.id !== workout.id));
    if (prev.maxKg == null) continue;
    const sets = (item.done || []).filter(s => s.ok && s.reps > 0);
    if (!sets.length) continue;
    const maxKg = Math.max(...sets.map(s => s.kg));
    const b = bestSet(sets);
    if (maxKg > prev.maxKg) out.push({ exerciseId: item.exerciseId, name: item.name, type: 'maxKg', value: maxKg });
    if (epley(b.kg, b.reps) > prev.best1RM + 1e-9) out.push({ exerciseId: item.exerciseId, name: item.name, type: '1RM', value: epley(b.kg, b.reps) });
  }
  return out;
}

/** Vrai si les deux dernières séances avec cet exercice ont toutes les séries réussies. */
export function suggestIncrease(exerciseId, history) {
  const last = withExercise(exerciseId, history).slice(-2);
  if (last.length < 2) return false;
  return last.every(w => w.items.filter(i => i.exerciseId === exerciseId).every(i =>
    (i.planned || []).length > 0 &&
    i.planned.every((p, k) => i.done?.[k]?.ok && i.done[k].reps >= p.reps)));
}

/** Séries pré-remplies : dernière perf réussie, sinon la cible du programme. */
export function prefill(item, history) {
  const last = withExercise(item.exerciseId, history).at(-1);
  const prev = last ? last.items.filter(i => i.exerciseId === item.exerciseId).flatMap(i => i.done || []).filter(s => s.ok) : [];
  return item.sets.map((s, k) => (prev[k] ? { reps: prev[k].reps, kg: prev[k].kg } : { reps: s.reps, kg: s.kg }));
}
