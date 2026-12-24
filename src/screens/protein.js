// Protéines : ligne de suivi (accueil, repas) et saisie des protéines des plats perso qui n'en ont pas.
import { h } from '../ui/dom.js';
import { field, numField } from '../ui/components.js';
import { openSheet } from '../ui/sheet.js';
import { repo } from '../db/repo.js';
import { FOODS } from '../data/foods.js';
import { proteinGoal, proteinStatus, itemProtein } from '../domain/meals.js';
import { fmt } from '../domain/num.js';

export async function foodIndex() {
  return new Map([...FOODS, ...(await repo.all('foods'))].map(f => [f.id, f]));
}

/** Protéines d'un repas (plats connus seulement). */
export function mealProtein(items, foods) {
  return (items || []).reduce((t, i) => { const f = foods.get(i.foodId); const g = f ? itemProtein(f, i.qty ?? 1) : null; return t + (g ?? 0); }, 0);
}

/** « Protéines 96 g · objectif 100–140 g » + barre (verte une fois le minimum atteint). onMissing : complète les plats sans protéines. */
export function proteinBlock(protein, profile, { onMissing } = {}) {
  const goal = proteinGoal(profile);
  const g = protein?.grams ?? 0;
  const st = proteinStatus(g, goal);
  const pct = Math.min(100, (g / goal.min) * 100);
  return h('div', { class: 'protein', style: { marginTop: '10px' } },
    h('div', { class: 'row', style: { alignItems: 'baseline' } },
      h('span', {}, 'Protéines ', h('b', { class: st === 'low' ? '' : 'good' }, `${fmt(g)} g`)),
      h('span', { class: 'small muted' }, `objectif ${goal.min}–${goal.max} g`)),
    h('div', { class: `bar ${st === 'low' ? '' : 'reached'}` }, h('i', { style: { width: pct + '%' } })),
    protein?.unknown && onMissing
      ? h('button', { class: 'linkbtn small', style: { marginTop: '4px' }, onclick: e => { e.stopPropagation(); onMissing(); } },
        `${protein.unknown} plat${protein.unknown > 1 ? 's' : ''} sans protéines renseignées ›`)
      : null);
}

/** Demande les protéines des plats perso du jour qui n'en ont pas. Renvoie true si quelque chose a été enregistré. */
export async function fillMissingProtein(mealLogs) {
  const foods = await foodIndex();
  const ids = [...new Set(mealLogs.flatMap(l => (l.items || []).map(i => i.foodId)))];
  const todo = ids.map(id => foods.get(id)).filter(f => f && !f.ref && itemProtein(f, 1) == null);
  const orphans = mealLogs.flatMap(l => l.items || []).filter(i => !foods.get(i.foodId)).length;
  const vals = new Map();
  const ok = await openSheet(close => h('div', {},
    h('h2', {}, 'Protéines de tes plats'),
    todo.length ? h('p', { class: 'small muted' }, 'Une seule fois par plat : l’appli s’en souviendra.') : null,
    todo.map(f => field(
      f.mode === 'pack' ? `${f.name} — protéines pour 100 g (étiquette)` : f.mode === 'portion' ? `${f.name} — protéines par portion (${f.portionLabel}), en g` : `${f.name} — protéines (estimation, g)`,
      numField({ value: null, decimals: 1, placeholder: 'g', onChange: v => vals.set(f.id, v) }))),
    orphans ? h('p', { class: 'small muted' }, `${orphans} plat${orphans > 1 ? 's' : ''} saisi${orphans > 1 ? 's' : ''} sans fiche (ancienne saisie) : dans le repas, « Modifier », puis touche le plat pour créer sa fiche.`) : null,
    todo.length ? h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer') : h('button', { class: 'btn block', onclick: () => close(false) }, 'OK')));
  if (!ok) return false;
  let saved = false;
  for (const f of todo) {
    const v = vals.get(f.id);
    if (!(v >= 0)) continue;
    const key = f.mode === 'pack' ? 'protPer100' : f.mode === 'portion' ? 'protPerPortion' : 'prot';
    await repo.put('foods', { ...f, [key]: v });
    saved = true;
  }
  return saved;
}
