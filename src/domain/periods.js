import { eachDay } from './dates.js';
import { durationMin } from './cardio.js';
import { stepGoal } from './steps.js';

const MIN_SHARE = 0.4; // en dessous de 40 % du maintien de base, on considère que les repas n'ont pas tous été notés

/** Jour exploitable pour un bilan : terminé (avant today) et repas visiblement tous notés. */
export function isCompleteDay(d, today) {
  if (d.spent == null || !(d.consumed > 0)) return false;
  if (today && d.date >= today) return false;
  return !(d.base > 0) || d.consumed >= MIN_SHARE * d.base;
}

/** days : [{date, consumed, spent, balance, base}] → sommes et moyennes sur les jours complets. */
export function aggregate(days, { today } = {}) {
  const withData = days.filter(d => isCompleteDay(d, today));
  const sum = { consumed: 0, spent: 0, balance: 0, base: 0 };
  for (const d of withData) for (const k of Object.keys(sum)) sum[k] += +d[k] || 0;
  const n = withData.length;
  const mean = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, n ? v / n : null]));
  return { sum, mean, daysWithData: n, days: days.length };
}

export function adherence({ range, profile = {}, workouts = [], cardioLogs = [], steps = [], stepCfg, mealLogs = [] }) {
  const days = eachDay(range.from, range.to);
  const weeks = days.length / 7;
  const inRange = x => x.date >= range.from && x.date <= range.to;
  const w = workouts.filter(inRange);
  const stepsHit = steps.filter(inRange).filter(s => s.count >= stepGoal(stepCfg || {}, s.date)).length;
  const conf = mealLogs.filter(l => l.status === 'conforme').length;
  return {
    sessions: { done: w.filter(x => x.status === 'done').length, target: Math.round((profile.sessionsPerWeek ?? 0) * weeks), skipped: w.filter(x => x.status === 'skipped').length },
    cardioMin: { done: Math.round(cardioLogs.filter(inRange).reduce((t, l) => t + durationMin(l.segments), 0)), target: Math.round((profile.cardioMinPerWeek ?? 0) * weeks) },
    stepsDaysHit: stepsHit,
    stepsDaysLogged: steps.filter(inRange).length,
    mealsConformRate: mealLogs.length ? conf / mealLogs.length : null,
  };
}
