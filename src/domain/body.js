import { addDays, weekdayOf, daysBetween } from './dates.js';

/** Date du dernier jour de pesée (aujourd'hui compris). */
export function lastWeighDay(profile, today) {
  const d = profile?.weighDay ?? 1;
  return addDays(today, -((weekdayOf(today) - d + 7) % 7));
}

export function weighInDue(profile, weighIns, today) {
  const since = lastWeighDay(profile, today);
  return !weighIns.some(w => w.date >= since && w.date <= today);
}

export function measuresDue(profile, measures, today) {
  const since = lastWeighDay(profile, today);
  const last = [...measures].filter(m => m.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1);
  return !last || daysBetween(last.date, since) >= 14;
}

export const MEASURES = [
  { key: 'waist', label: 'Tour de taille' },
  { key: 'hips', label: 'Hanches' },
  { key: 'chest', label: 'Poitrine' },
  { key: 'arm', label: 'Bras' },
  { key: 'thigh', label: 'Cuisse' },
];

const WEIGHT_STABLE = 0.5; // kg
const WAIST_SIG = 1; // cm

const fmt = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v * 10) / 10).toString().replace('.', ',');

function delta(rows, key) {
  const r = rows.filter(x => x[key] != null && x[key] !== '').sort((a, b) => (a.date < b.date ? -1 : 1));
  return r.length >= 2 ? r.at(-1)[key] - r[0][key] : null;
}

/** Lecture croisée poids + mensurations sur 4 semaines. Jamais sur une mesure isolée. */
export function bodyInsight(weighIns, measures, today) {
  const from = addDays(today, -28);
  const inWin = r => r.date >= from && r.date <= today;
  const dW = delta(weighIns.filter(inWin), 'kg');
  if (dW == null) return { kind: 'insufficient', text: 'Il faut au moins deux pesées sur 4 semaines pour lire une tendance.' };
  const m = measures.filter(inWin);
  const dWaist = delta(m, 'waist');
  const dArm = delta(m, 'arm');
  const poids = Math.abs(dW) <= WEIGHT_STABLE ? 'Poids stable' : `Poids ${fmt(dW)} kg`;
  const parts = [poids + ' sur 4 semaines'];
  if (dWaist != null) parts.push(`tour de taille ${fmt(dWaist)} cm`);
  if (dArm != null && Math.abs(dArm) >= 0.5) parts.push(`bras ${fmt(dArm)} cm`);
  const head = parts.join(', ');

  if (dWaist != null && dWaist >= WAIST_SIG)
    return { kind: 'waist_up', text: `${head} : le tour de taille remonte, surveille les calories.` };
  if (dWaist != null && Math.abs(dW) <= WEIGHT_STABLE && dWaist <= -WAIST_SIG)
    return { kind: 'recompo', text: `${head} : tu perds du gras et tu prends du muscle.` };
  if (dW < -WEIGHT_STABLE) return { kind: 'loss', text: `${head} : tu perds du poids.` };
  if (dW > WEIGHT_STABLE) return { kind: 'gain', text: `${head} : tu prends du poids.` };
  return { kind: 'stable', text: `${head}.` };
}
