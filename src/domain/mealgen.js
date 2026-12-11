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
const PROT_F = [1, 1.5, 2];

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
  // Clé de comptage : le groupe (ex. « viande rouge ») s’il existe, sinon l’aliment.
  const key = p => p.group || p.foodId;
  const used = p => count.get(key(p)) ?? 0;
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
    let dayGap = 0;
    for (const moment of moments) {
      const prev = last[moment] || {};
      const pick = cat => choose(pool.filter(p => p.cat === cat), [
        p => used(p) < (p.maxWeek > 0 ? p.maxWeek : Infinity),
        p => key(p) !== prev[cat],
        p => !(today[cat] || []).includes(key(p)),
      ]);
      const chosen = { prot: pick('prot'), base: pick('base'), veg: pick('veg') };
      let f = 1, pf = 1;
      if (mealKcal) {
        // Vise l’objectif du repas, plus ce que les repas précédents du jour ont laissé (ou pris en trop).
        const goal = mealKcal + dayGap;
        const fat = pick('fat');
        // On essaie toutes les combinaisons : féculent ½ à 2 portions, protéine 1 à 2 portions, bon gras ou non.
        // À écart égal, on garde la plus petite assiette.
        const veg = chosen.veg?.kcal || 0;
        let best = { err: Infinity };
        for (const withFat of fat ? [false, true] : [false]) {
          for (const pk of chosen.prot ? PROT_F : [1]) {
            for (let k = MIN_F; k <= MAX_F + 1e-9; k += STEP) {
              if (!chosen.base && k !== 1) continue;
              const tot = veg + (chosen.prot ? Math.round(chosen.prot.kcal * pk) : 0)
                + (chosen.base ? Math.round(chosen.base.kcal * k) : 0) + (withFat ? fat.kcal : 0);
              const err = Math.abs(goal - tot);
              if (err < best.err - 1e-9) best = { err, k, pk, withFat, tot };
            }
          }
        }
        if (chosen.base) f = best.k;
        pf = best.pk;
        if (best.withFat) chosen.fat = fat;
        dayGap = goal - best.tot;
      }
      const items = [];
      if (chosen.prot) items.push(scaled(chosen.prot, pf));
      if (chosen.base) items.push(scaled(chosen.base, f));
      if (chosen.veg) items.push(scaled(chosen.veg, 1));
      if (chosen.fat) items.push(scaled(chosen.fat, 1));
      for (const [cat, p] of Object.entries(chosen)) {
        if (!p) continue;
        count.set(key(p), used(p) + 1);
        (today[cat] ||= []).push(key(p));
      }
      last[moment] = Object.fromEntries(Object.entries(chosen).map(([c, p]) => [c, p && key(p)]));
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

/**
 * Objectif quotidien pour planifier : moyenne des cibles des jours où l’activité a été notée
 * (pas, cardio ou séance faite). Un jour sans rien de noté sous-estime la dépense : ignoré.
 */
export function planningTarget(days) {
  const ok = days.filter(d => d.summary?.complete && d.summary.target > 0
    && (d.steps != null || d.cardioLogs?.length || d.workouts?.some(w => w.status === 'done')));
  return ok.length ? Math.round(ok.reduce((t, d) => t + d.summary.target, 0) / ok.length) : null;
}

/** Calories visées par repas généré. */
export function mealTarget(dayTarget, fixedKcal, nMeals) {
  if (!(dayTarget > 0) || !(nMeals > 0)) return null;
  return Math.round((dayTarget - (fixedKcal || 0)) / nMeals);
}

const ref = (id, cat, qty = 1, maxWeek = null, label = null, group = null) => {
  const f = FOODS.find(x => x.id === 'ref-' + id);
  return { foodId: f.id, name: f.name, qty, kcal: itemKcal(f, qty), qtyLabel: label || f.portionLabel, cat, maxWeek, ...(group ? { group } : {}) };
};

/** Ingrédients proposés au départ (modifiables). */
export const DEFAULT_POOL = [
  ref('poulet', 'prot'),
  ref('bavette', 'prot', 1, 2, null, 'viande rouge'),
  ref('onglet', 'prot', 1, 2, null, 'viande rouge'),
  ref('pave-boeuf', 'prot', 1, 2, null, 'viande rouge'),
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
