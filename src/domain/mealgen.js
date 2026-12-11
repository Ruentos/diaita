// Générateur de semaine : compose déjeuners et dîners à partir des ingrédients choisis,
// sans répéter la même protéine au même repas deux jours de suite, ni midi et soir le même jour.
import { FOODS } from '../data/foods.js';
import { itemKcal } from './meals.js';

export const GEN_CATS = [
  { id: 'prot', label: 'Protéines' },
  { id: 'base', label: 'Féculents et légumineuses' },
  { id: 'veg', label: 'Légumes' },
  { id: 'fat', label: 'Bon gras' },
];

/** Petit générateur pseudo-aléatoire reproductible. */
function rand(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MIN_F = 0.5, MAX_F = 2, STEP = 0.5; // demi-portions : lisible à la cuisine
const clampStep = f => Math.round(Math.min(MAX_F, Math.max(MIN_F, f)) / STEP) * STEP;

/**
 * pool : [{ foodId, name, qty, kcal, qtyLabel, cat, maxWeek? }] (kcal pour qty).
 * mealKcal : calories visées par repas généré (null = portions telles quelles).
 * relabel(entry, factor) : libellé de quantité après ajustement (facultatif).
 * Renvoie [{ date, moment, items }].
 */
export function generateWeek(opts) {
  // Plusieurs essais : on garde le premier qui respecte toutes les règles (sinon le moins fautif).
  let best = null;
  for (let k = 0; k < 60; k++) {
    const res = attempt({ ...opts, seed: (opts.seed ?? 1) * 1000 + k });
    if (!best || res.relaxed < best.relaxed) best = res;
    if (!res.relaxed) break;
  }
  return best.out;
}

function attempt({ pool, days, moments, mealKcal = null, seed = 1, relabel = null }) {
  const rnd = rand(seed);
  let relaxed = 0;
  const count = new Map();
  const used = p => count.get(p.foodId) ?? 0;
  const last = {};
  const out = [];

  // Filtres du plus important au moins important ; on relâche par la fin si plus rien ne passe.
  const choose = (cands, filters) => {
    for (let n = filters.length; n >= 0; n--) {
      const ok = cands.filter(p => filters.slice(0, n).every(f => f(p)));
      if (!ok.length) continue;
      relaxed += filters.length - n;
      const min = Math.min(...ok.map(used));
      const best = ok.filter(p => used(p) === min);
      return best[Math.floor(rnd() * best.length)];
    }
    return null;
  };
  const scaled = (p, f) => ({
    foodId: p.foodId, name: p.name, qty: p.qty * f, kcal: Math.round(p.kcal * f),
    qtyLabel: f === 1 ? p.qtyLabel : relabel ? relabel(p, f) : p.qtyLabel,
  });

  for (const date of days) {
    const today = {};
    for (const moment of moments) {
      const prev = last[moment] || {};
      const pick = cat => choose(pool.filter(p => p.cat === cat), [
        p => used(p) < (p.maxWeek > 0 ? p.maxWeek : Infinity),
        p => p.foodId !== prev[cat],
        p => !(today[cat] || []).includes(p.foodId),
      ]);
      const chosen = { prot: pick('prot'), base: pick('base'), veg: pick('veg') };
      let f = 1;
      if (mealKcal && chosen.base) {
        const rest = (chosen.prot?.kcal || 0) + (chosen.veg?.kcal || 0);
        f = clampStep((mealKcal - rest) / chosen.base.kcal);
      }
      const items = [];
      if (chosen.prot) items.push(scaled(chosen.prot, 1));
      if (chosen.base) items.push(scaled(chosen.base, f));
      if (chosen.veg) items.push(scaled(chosen.veg, 1));
      if (mealKcal) {
        const total = items.reduce((t, i) => t + i.kcal, 0);
        const fat = pick('fat');
        if (fat && mealKcal - total >= fat.kcal * 0.6) { chosen.fat = fat; items.push(scaled(fat, 1)); }
      }
      for (const [cat, p] of Object.entries(chosen)) {
        if (!p) continue;
        count.set(p.foodId, used(p) + 1);
        (today[cat] ||= []).push(p.foodId);
      }
      last[moment] = Object.fromEntries(Object.entries(chosen).map(([c, p]) => [c, p?.foodId]));
      if (items.length) out.push({ date, moment, items });
    }
  }
  return { out, relaxed };
}

/** Repas fixes (ex. petit-déj) : recopie le dernier prévu, toutes lignes comprises, sur les jours qui n’en ont pas. */
export function fixedMoments({ days, moments, weekPlans, previousPlans }) {
  const out = [];
  const latest = (rows, moment) => rows.filter(p => p.moment === moment && p.items?.length).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1);
  for (const moment of moments) {
    // Le modèle vient d’avant la semaine ; à défaut, d’un jour déjà prévu dans la semaine.
    const tpl = latest(previousPlans, moment) || latest(weekPlans, moment);
    if (!tpl) continue;
    for (const date of days) {
      if (weekPlans.some(p => p.date === date && p.moment === moment && p.items?.length)) continue;
      out.push({ date, moment, items: structuredClone(tpl.items) });
    }
  }
  return out;
}

/** Calories visées par repas généré. */
export function mealTarget(dayTarget, fixedKcal, nMeals) {
  if (!(dayTarget > 0) || !(nMeals > 0)) return null;
  return Math.round((dayTarget - (fixedKcal || 0)) / nMeals);
}

const ref = (id, cat, qty = 1, maxWeek = null, label = null) => {
  const f = FOODS.find(x => x.id === 'ref-' + id);
  return { foodId: f.id, name: f.name, qty, kcal: itemKcal(f, qty), qtyLabel: label || f.portionLabel, cat, maxWeek };
};

/** Ingrédients proposés au départ (modifiables). */
export const DEFAULT_POOL = [
  ref('poulet', 'prot'),
  ref('steak', 'prot', 1, 2),
  ref('thon-huile', 'prot', 1, 3),
  ref('oeuf', 'prot', 3, null, '3 œufs'),
  ref('poulet-tranches', 'prot', 2, 2, '4 tranches (80 g)'),
  ref('riz', 'base'),
  ref('pates', 'base'),
  ref('lentilles', 'base'),
  ref('haricots-rouges', 'base'),
  ref('haricots-coco', 'base'),
  ref('ravioli', 'base', 1, 1),
  ref('courgettes', 'veg'),
  ref('carottes-rapees', 'veg'),
  ref('betterave', 'veg'),
  ref('soupe-legumes', 'veg'),
  ref('avocat', 'fat', 1, 4),
];
