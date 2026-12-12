// Séances cardio = suites de segments {min, kmh, grade} ou blocs {repeat, of:[…]}.

export function flatten(segments = []) {
  const out = [];
  for (const s of segments) {
    if (s && s.repeat) for (let i = 0; i < s.repeat; i++) out.push(...flatten(s.of));
    else if (s) out.push(s);
  }
  return out;
}

const n = v => (Number.isFinite(+v) ? +v : 0);

export function durationMin(segments) {
  return flatten(segments).reduce((t, s) => t + n(s.min), 0);
}

export function distanceKm(segments) {
  return flatten(segments).reduce((t, s) => t + n(s.kmh) * n(s.min) / 60, 0);
}

export function effectiveDistanceKm(log) {
  const o = log?.distanceKmOverride;
  return o != null && o !== '' && Number.isFinite(+o) ? +o : distanceKm(log?.segments);
}

export function strideM(heightCm, factor = 0.415) {
  return n(heightCm) * factor / 100;
}

export function estimatedSteps(log, heightCm, factor = 0.415) {
  // HIIT : pas de distance ; seuls les pas notés pendant la séance (téléphone sur soi) sont à retirer.
  if (log?.kind === 'hiit') return Math.max(0, Math.round(n(log.phoneSteps)));
  const stride = strideM(heightCm, factor);
  return stride > 0 ? Math.round(effectiveDistanceKm(log) * 1000 / stride) : 0;
}

/** Minutes par km, ou null si pas de distance. */
export function paceMinPerKm(log) {
  const km = effectiveDistanceKm(log);
  return km > 0 ? durationMin(log.segments) / km : null;
}

export const CARDIO_KINDS = {
  incline: { label: 'Marche inclinée', indoor: true },
  run: { label: 'Course', indoor: true },
  // Ancien type, plus proposé : la marche se note avec les pas du podomètre. Gardé pour lire les anciennes saisies.
  walk_out: { label: 'Marche extérieure', indoor: false, legacy: true },
  distance: { label: 'Séance distance', indoor: true },
  // Cours en salle (kettlebell, corde à sauter…) : durée × intensité, sans vitesse. Cardio libre seulement.
  hiit: { label: 'HIIT / Cross training', indoor: true, freeOnly: true },
};

/** METs du Compendium des activités physiques pour une séance complète (pauses comprises). */
export const HIIT_MET = { light: 4.5, moderate: 6, intense: 8 };
export const HIIT_LEVELS = [
  { value: 'light', label: 'Légère' },
  { value: 'moderate', label: 'Modérée' },
  { value: 'intense', label: 'Intense' },
];

/**
 * Types proposés au choix ; un ancien type reste affiché seulement s'il est déjà celui de la saisie.
 * free : saisie de cardio libre (le HIIT n'a pas sa place dans un bloc de séance type).
 */
export const cardioChoices = (current, { free = false } = {}) => Object.entries(CARDIO_KINDS)
  .filter(([v, k]) => (!k.legacy || v === current) && (!k.freeOnly || free || v === current))
  .map(([value, k]) => ({ value, label: k.label }));
