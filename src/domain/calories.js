import { flatten, estimatedSteps, strideM, durationMin, distanceKm, HIIT_MET } from './cardio.js';

const ok = v => v != null && v !== '' && Number.isFinite(+v);

/** Métabolisme de base, Mifflin-St Jeor. null si une donnée manque. */
export function bmr({ sex, kg, heightCm, age }) {
  if (!ok(kg) || !ok(heightCm) || !ok(age) || !sex) return null;
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === 'f' ? -161 : 5);
}

/** BMR × 1,2 (vie quotidienne hors pas : les pas sont comptés à part) × facteur de recalibrage. */
export function baseMaintenance(p) {
  const b = bmr(p);
  return b == null ? null : b * 1.2 * (ok(p.maintenanceFactor) ? +p.maintenanceFactor : 1);
}

/** Coût net (au-dessus du repos) d'un segment, équations ACSM. */
export function segmentKcal(seg, kg) {
  if (!ok(kg)) return 0;
  const S = (+seg.kmh || 0) * 1000 / 60;
  const G = (+seg.grade || 0) / 100;
  const vo2net = (+seg.kmh || 0) < 7 ? 0.1 * S + 1.8 * S * G : 0.2 * S + 0.9 * S * G;
  return vo2net * kg / 1000 * 5 * (+seg.min || 0);
}

/**
 * Segments servant au calcul des calories. Si une distance réelle est notée (montre, machine),
 * les vitesses sont ajustées pour la respecter ; sans vitesse du tout, elle est répartie sur la durée.
 */
function kcalSegments(log) {
  const segs = flatten(log?.segments);
  const real = log?.distanceKmOverride;
  if (!ok(real) || +real <= 0) return segs;
  const km = distanceKm(segs), min = durationMin(segs);
  if (km > 0) return segs.map(s => ({ ...s, kmh: (+s.kmh || 0) * real / km }));
  return min > 0 ? segs.map(s => ({ ...s, kmh: real / (min / 60) })) : segs;
}

export function cardioKcal(log, kg) {
  if (log?.kind === 'hiit') {
    if (!ok(kg)) return 0;
    const met = HIIT_MET[log.intensity] ?? HIIT_MET.moderate;
    return (met - 1) * kg * durationMin(log.segments) / 60;
  }
  return kcalSegments(log).reduce((t, s) => t + segmentKcal(s, kg), 0);
}

/** Pas du podomètre, moins ceux faits pendant les séances de cardio notées (déjà comptées par le cardio). */
export function stepsKcal({ steps, treadmillSteps = 0, kg, heightCm, factor = 0.415 }) {
  if (!ok(steps) || !ok(kg) || !ok(heightCm)) return 0;
  const counted = Math.max(0, steps - treadmillSteps);
  return 0.5 * kg * counted * strideM(heightCm, factor) / 1000;
}

export function strengthKcal({ minutes, kg, met = 5 }) {
  if (!ok(kg) || !ok(minutes)) return 0;
  return (met - 1) * kg * minutes / 60;
}

export function workoutMinutes(w) {
  if (!w?.endedAt || w.startedAt == null) return 0;
  return Math.max(0, (w.endedAt - w.startedAt) / 60000);
}

/** Minutes de muscu : durée de la séance moins le cardio fait pendant celle-ci. */
export function strengthMinutes(w, cardioLogs = []) {
  const cardio = cardioLogs.filter(l => l.workoutId && l.workoutId === w.id).reduce((t, l) => t + durationMin(l.segments), 0);
  return Math.max(0, workoutMinutes(w) - cardio);
}

/**
 * Bilan calorique d'une journée. Les valeurs inconnues valent null, jamais NaN.
 * cardioLogs : tous les cardios du jour (libres et dans une séance).
 */
export function dailySummary({ profile = {}, kg, date, steps, stepGoal = null, cardioLogs = [], workouts = [], consumed = 0 }) {
  const adv = profile.advanced || {};
  const age = ok(profile.birthYear) && date ? +date.slice(0, 4) - profile.birthYear : null;
  const base = baseMaintenance({ sex: profile.sex, kg, heightCm: profile.heightCm, age, maintenanceFactor: adv.maintenanceFactor });
  const factor = adv.strideFactor ?? 0.415;
  // Pas faits pendant le cardio (tapis ou dehors) : le téléphone les a comptés, le cardio aussi → retirés des pas.
  const treadmillSteps = cardioLogs.filter(l => l.phone !== false)
    .reduce((t, l) => t + estimatedSteps(l, profile.heightCm, factor), 0);
  const sK = stepsKcal({ steps, treadmillSteps, kg, heightCm: profile.heightCm, factor });
  const cK = cardioLogs.reduce((t, l) => t + cardioKcal(l, kg), 0);
  const wK = workouts.filter(w => w.status === 'done')
    .reduce((t, w) => t + strengthKcal({ minutes: strengthMinutes(w, cardioLogs), kg, met: adv.metStrength ?? 5 }), 0);
  const complete = base != null;
  const spent = complete ? base + sK + cK + wK : null;
  // Cible = dépense réelle du jour (pas, cardio, muscu compris) − déficit voulu.
  // Aujourd'hui, tant que les pas notés sont sous l'objectif, la cible compte l'objectif de pas
  // (sinon elle démarre au plus bas le matin). La dépense et le bilan, eux, restent réels.
  const targetFromGoal = complete && ok(stepGoal) && (+steps || 0) < +stepGoal;
  const goalSK = targetFromGoal ? stepsKcal({ steps: +stepGoal, treadmillSteps, kg, heightCm: profile.heightCm, factor }) : sK;
  const target = complete ? spent - sK + goalSK - (ok(profile.deficit) ? +profile.deficit : 0) : null;
  return {
    base, stepsKcal: sK, cardioKcal: cK, strengthKcal: wK, treadmillSteps,
    spent, target, targetFromGoal, consumed: +consumed || 0,
    balance: spent == null ? null : (+consumed || 0) - spent,
    complete,
  };
}

/** Détail de la dépense d'un jour, ligne par ligne (somme = spent). null si la dépense est inconnue. */
export function spentDetail(summary, { steps } = {}) {
  if (!summary?.complete) return null;
  return {
    total: summary.spent,
    lines: [
      { key: 'base', label: 'Maintien de base', kcal: summary.base },
      { key: 'steps', label: 'Pas', kcal: summary.stepsKcal, countedSteps: Math.max(0, (steps || 0) - summary.treadmillSteps) },
      { key: 'cardio', label: 'Cardio', kcal: summary.cardioKcal },
      { key: 'strength', label: 'Renforcement', kcal: summary.strengthKcal },
    ],
  };
}
