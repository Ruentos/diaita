import { daysBetween } from './dates.js';
import { isCompleteDay } from './periods.js';

const KCAL_PER_KG = 7700;

/**
 * Compare le bilan noté à l'évolution réelle du poids.
 * days : [{date, consumed, spent}] (jours où consommé ET dépensé sont connus).
 * Seuls les jours complets comptent (voir isCompleteDay). Renvoie null si moins de 21 jours ou moins de 3 pesées.
 */
export function recalibrate(days, weighIns, today) {
  const d = days.filter(x => x.spent > 0 && isCompleteDay(x, today));
  const w = [...weighIns].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (d.length < 21 || w.length < 3) return null;
  const span = daysBetween(w[0].date, w.at(-1).date);
  if (span < 14) return null;
  const mean = k => d.reduce((t, x) => t + x[k], 0) / d.length;
  // Pente de toutes les pesées (moindres carrés) : une pesée gonflée par l'eau pèse peu.
  const xs = w.map(x => daysBetween(w[0].date, x.date));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = w.reduce((a, x) => a + x.kg, 0) / w.length;
  const slope = xs.reduce((t, x, i) => t + (x - mx) * (w[i].kg - my), 0) / xs.reduce((t, x) => t + (x - mx) ** 2, 0);
  const deficitPerDay = -slope * KCAL_PER_KG;
  const realTdee = mean('consumed') + deficitPerDay;
  const out = { realTdee, factor: realTdee / mean('spent'), loggedSpent: mean('spent') };
  // Facteur relatif à appliquer au maintien de base : l'activité notée est supposée juste.
  if (d.every(x => x.base > 0)) {
    const activity = mean('spent') - mean('base');
    out.baseFactor = (realTdee - activity) / mean('base');
  }
  return out;
}

/** Nouveau facteur de maintien après recalibrage, borné à [0,8 ; 1,2]. */
export function nextMaintenanceFactor(current, baseFactor) {
  const f = (current > 0 ? current : 1) * baseFactor;
  return Math.min(1.2, Math.max(0.8, Math.round(f * 1000) / 1000));
}
