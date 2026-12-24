import { addDays, daysBetween } from './dates.js';

export const DEFAULT_MOMENTS = ['petit-déj', 'déjeuner', 'collation', 'dîner'];

export const STATUSES = {
  conforme: 'Comme prévu',
  remplacé: 'Remplacé',
  ajouté: 'Ajouté',
  retiré: 'Retiré',
  écart: 'Écart',
};

const num = v => (Number.isFinite(+v) && v !== '' && v != null ? +v : 0);

/** kcal d'un aliment pour une quantité (fraction du paquet, nombre de portions ou multiplicateur). */
export function itemKcal(food, qty = 1) {
  const q = num(qty);
  if (food.mode === 'pack') return Math.round(num(food.kcalPer100) * num(food.netWeightG) / 100 * q);
  if (food.mode === 'portion') return Math.round(num(food.kcalPerPortion) * q);
  return Math.round(num(food.kcal) * q);
}

const has = v => v !== '' && v != null && Number.isFinite(+v);

/** Protéines (g) d'un aliment pour une quantité. null si l'aliment ne les indique pas. */
export function itemProtein(food, qty = 1) {
  const q = num(qty);
  if (food.mode === 'pack') return has(food.protPer100) ? +food.protPer100 * num(food.netWeightG) / 100 * q : null;
  if (food.mode === 'portion') return has(food.protPerPortion) ? +food.protPerPortion * q : null;
  return has(food.prot) ? +food.prot * q : null;
}

/** Protéines du jour. foods : Map id → aliment (perso + courants). unknown : plats dont on ignore les protéines. */
export function dayProtein(mealLogs, foods) {
  let grams = 0, unknown = 0;
  for (const l of mealLogs) for (const i of l.items || []) {
    const f = i.foodId != null ? foods.get(i.foodId) : null;
    const g = f ? itemProtein(f, i.qty ?? 1) : null;
    if (g == null) unknown++; else grams += g;
  }
  return { grams, unknown };
}

export const DEFAULT_PROTEIN = { min: 100, max: 140 };
export const proteinGoal = profile => ({ ...DEFAULT_PROTEIN, ...profile?.protein });
export const proteinStatus = (g, goal) => (g < goal.min ? 'low' : g > goal.max ? 'high' : 'ok');

export const planKcal = entry => (entry?.items || []).reduce((t, i) => t + num(i.kcal), 0);

/** Consommé du jour : somme des plats réellement mangés (un repas retiré ne garde que ce qui a été mangé). */
export function dayConsumed(mealLogs) {
  return mealLogs.reduce((t, l) => t + planKcal(l), 0);
}

export function deviations(mealLogs) {
  const c = { ecarts: 0, ajouts: 0, retraits: 0, remplacements: 0, conformes: 0 };
  for (const l of mealLogs) {
    if (l.status === 'écart') c.ecarts++;
    else if (l.status === 'ajouté') c.ajouts++;
    else if (l.status === 'retiré') c.retraits++;
    else if (l.status === 'remplacé') c.remplacements++;
    else if (l.status === 'conforme') c.conformes++;
  }
  return c;
}

/** Copie les entrées du plan de la semaine fromMonday vers la semaine toMonday (copies profondes). */
export function copyWeek(planEntries, fromMonday, toMonday) {
  const shift = daysBetween(fromMonday, toMonday);
  const end = addDays(fromMonday, 6);
  return planEntries
    .filter(p => p.date >= fromMonday && p.date <= end)
    .map(p => ({ ...structuredClone(p), date: addDays(p.date, shift) }));
}

export const FRACTIONS = [
  { label: 'Tout', value: 1 },
  { label: '½', value: 0.5 },
  { label: '⅓', value: 1 / 3 },
  { label: '¼', value: 0.25 },
];

const isFraction = q => FRACTIONS.some(x => Math.abs(x.value - q) < 1e-6);

/**
 * Répercute la correction d'une fiche aliment (before → after, même mode) sur des plats déjà choisis, sur place.
 * Ne touche que ce qui a changé. label(food, qty) : libellé de quantité. Renvoie le nombre de plats modifiés.
 */
export function applyFoodEdit(items, before, after, label) {
  const kcal = itemKcal(before, 1000) !== itemKcal(after, 1000);
  const net = after.mode === 'pack' && num(before.netWeightG) !== num(after.netWeightG);
  const portion = after.mode === 'portion' && before.portionLabel !== after.portionLabel;
  if (!kcal && !net && !portion && before.name === after.name) return 0;
  let n = 0;
  for (const i of items || []) {
    if (i.foodId !== after.id) continue;
    let qty = i.qty ?? 1;
    // Quantité saisie en grammes : les grammes mangés ne changent pas quand on corrige le poids du paquet.
    if (net && !isFraction(qty) && num(before.netWeightG) && num(after.netWeightG)) qty = qty * before.netWeightG / after.netWeightG;
    i.name = after.name;
    if (kcal || net) { i.qty = qty; i.kcal = itemKcal(after, qty); }
    if (net || portion) i.qtyLabel = label(after, qty);
    n++;
  }
  return n;
}

/** Premier moment de la journée qui a un plan et pas encore de saisie réelle. */
export function nextMealToValidate(moments, plans, logs) {
  return moments.find(m => plans.some(p => p.moment === m && p.items?.length) && !logs.some(l => l.moment === m)) ?? null;
}
