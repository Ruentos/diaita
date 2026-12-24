export const epley = (kg, reps) => kg * (1 + reps / 30);

/** Tri chronologique des séances. */
export const order = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.startedAt || 0) - (b.startedAt || 0));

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

/** Vrai si les deux dernières séances avec cet exercice (de la même séance type si possible) sont réussies en entier à la même charge. */
export function suggestIncrease(exerciseId, history, sessionId = null) {
  const all = withExercise(exerciseId, history);
  const same = sessionId ? all.filter(w => w.sessionId === sessionId) : [];
  const last = (same.length >= 2 ? same : all).slice(-2);
  if (last.length < 2) return false;
  const [a, b] = last.map(w => topKg(doneSets(w, exerciseId)));
  if (a !== b) return false; // charge tout juste changée : on la confirme d'abord
  return last.every(w => w.items.filter(i => i.exerciseId === exerciseId).every(i =>
    (i.planned || []).length > 0 &&
    i.planned.every((p, k) => i.done?.[k]?.ok && i.done[k].reps >= p.reps)));
}

export const topKg = sets => sets.reduce((m, s) => Math.max(m, s.kg || 0), 0);
export const volume = sets => sets.reduce((t, s) => t + (s.kg || 0) * s.reps, 0);

/** Dernière perf d'un exercice : d'abord dans la même séance type, sinon dans n'importe laquelle. {workout, sets} ou null. */
export function lastPerformance(exerciseId, workouts, sessionId = null) {
  const all = withExercise(exerciseId, workouts).filter(w => doneSets(w, exerciseId).length);
  const w = (sessionId && all.filter(x => x.sessionId === sessionId).at(-1)) || all.at(-1);
  return w ? { workout: w, sets: doneSets(w, exerciseId) } : null;
}

/** Écart entre deux perfs : charge max d'abord, puis total de reps. trend : 'up' | 'down' | 'same'. */
export function compareSets(prev, cur) {
  const kg = Math.round((topKg(cur) - topKg(prev)) * 100) / 100;
  const reps = cur.reduce((t, s) => t + s.reps, 0) - prev.reduce((t, s) => t + s.reps, 0);
  const lead = kg || reps;
  return { kg, reps, trend: lead > 0 ? 'up' : lead < 0 ? 'down' : 'same' };
}

/** Toutes les perfs d'un exercice, de la plus récente à la plus ancienne ; diff : écart avec la fois d'avant dans la même séance type (null pour la première). */
export function exerciseHistory(exerciseId, workouts) {
  const all = withExercise(exerciseId, workouts).map(w => ({ workout: w, sets: doneSets(w, exerciseId) })).filter(x => x.sets.length);
  return all.map((x, i) => {
    const prev = all.slice(0, i).filter(y => y.workout.sessionId === x.workout.sessionId).at(-1);
    return { ...x, diff: prev ? compareSets(prev.sets, x.sets) : null };
  }).reverse();
}

/** Exercices en hausse / en baisse d'une séance par rapport à la précédente de la même séance type. null s'il n'y en a pas. */
export function workoutProgress(workout, workouts) {
  const prev = workouts.filter(w => w.status === 'done' && w.sessionId === workout.sessionId && w.id !== workout.id && order(w, workout) < 0).sort(order).at(-1);
  if (!prev) return null;
  const out = { up: 0, down: 0, same: 0 };
  for (const id of new Set((workout.items || []).map(i => i.exerciseId))) {
    const a = doneSets(prev, id), b = doneSets(workout, id);
    if (a.length && b.length) out[compareSets(a, b).trend]++;
  }
  return out;
}

/** Séries pré-remplies : dernière perf réussie (même séance type en priorité, séries en plus comprises), sinon la cible du programme. */
export function prefill(item, history, sessionId = null) {
  const prev = lastPerformance(item.exerciseId, history, sessionId)?.sets ?? [];
  const pick = s => ({ reps: s.reps, kg: s.kg });
  return [
    ...item.sets.map((s, k) => (prev[k] ? pick(prev[k]) : { reps: s.reps, kg: s.kg || prev.at(-1)?.kg || 0 })),
    ...prev.slice(item.sets.length).map(pick),
  ];
}

export const makeSets = (n, reps, kg) => Array.from({ length: Math.max(1, n | 0) }, () => ({ reps, kg }));

const kgTxt = kg => String(Math.round(kg * 100) / 100).replace('.', ',');

/** "4 × 8 × 80 kg", "3 × 12" (sans charge) ou "10/8/6 × 60→80 kg". */
export function setsSummary(sets = []) {
  if (!sets.length) return '—';
  const same = sets.every(s => s.reps === sets[0].reps && s.kg === sets[0].kg);
  if (same) return `${sets.length} × ${sets[0].reps}${sets[0].kg ? ` × ${kgTxt(sets[0].kg)} kg` : ''}`;
  const kgs = sets.map(s => s.kg || 0);
  const lo = Math.min(...kgs), hi = Math.max(...kgs);
  const reps = sets.map(s => s.reps).join('/');
  return hi ? `${reps} × ${lo === hi ? kgTxt(lo) : `${kgTxt(kgs[0])}→${kgTxt(kgs.at(-1))}`} kg` : reps;
}

/** Courbe d'un exercice : un point par séance terminée, [{date, oneRM, maxKg}] du plus ancien au plus récent. */
export function progression(exerciseId, workouts) {
  return withExercise(exerciseId, workouts).map(w => {
    const sets = doneSets(w, exerciseId);
    if (!sets.length) return null;
    const b = bestSet(sets);
    return { date: w.date, oneRM: epley(b.kg, b.reps), maxKg: Math.max(...sets.map(s => s.kg)) };
  }).filter(Boolean);
}
