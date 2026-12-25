import { repo, getMeta, setMeta } from './db/repo.js';
import { addDays, eachDay, todayKey } from './domain/dates.js';

// Repas habituels : { [moment]: { from, items } }. Valables chaque jour à partir de `from`,
// sauf les jours qui ont leur propre plan (même vide : « rien ce jour-là »).
export const getUsual = async () => (await getMeta('usualMeals')) || {};

const hasItems = p => p?.items?.length > 0;

/** Plan des jours from → to, repas habituels compris. */
export async function loadPlans(from, to) {
  const [rows, usual] = await Promise.all([repo.byDateRange('mealPlan', from, to), getUsual()]);
  const out = [...rows];
  for (const [moment, u] of Object.entries(usual)) {
    const start = u.from > from ? u.from : from;
    if (start > to) continue;
    for (const date of eachDay(start, to)) {
      if (!rows.some(p => p.date === date && p.moment === moment)) out.push({ date, moment, items: structuredClone(u.items), usual: true });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Enregistre le plan d'un jour. Sans plat : le jour reste vide, même s'il y a un repas habituel. */
export async function putPlan(date, moment, items) {
  const u = (await getUsual())[moment];
  if (items.length || (u && date >= u.from)) await repo.put('mealPlan', { date, moment, items: structuredClone(items) });
  else await repo.del('mealPlan', [date, moment]);
}

/** Ce repas devient celui de tous les jours à partir de `date` (jamais avant aujourd'hui). Sans plat : plus d'habitude. */
export async function setUsual(moment, items, date) {
  const today = todayKey();
  const from = date > today ? date : today;
  const usual = await getUsual();
  const old = usual[moment];
  // Les jours déjà passés gardent l'ancien repas habituel.
  if (old && old.from < from) {
    for (const p of await loadPlans(old.from, addDays(from, -1))) {
      if (p.usual && p.moment === moment) await repo.put('mealPlan', { date: p.date, moment, items: p.items });
    }
  }
  if (items.length) usual[moment] = { from, items: structuredClone(items) };
  else delete usual[moment];
  await setMeta('usualMeals', usual);
  for (const p of await repo.byDateRange('mealPlan', from, '9999-12-31')) if (p.moment === moment) await repo.del('mealPlan', [p.date, moment]);
}

export const signature = items => items.map(i => `${i.foodId ?? i.name}:${Math.round((i.qty ?? 1) * 100)}`).sort().join('|');

/** Derniers repas différents notés ou prévus à ce moment, du plus récent au plus ancien. */
export async function recentMeals(moment, date, max = 4) {
  const [logs, plans] = await Promise.all([
    repo.byDateRange('mealLog', addDays(date, -21), date), loadPlans(addDays(date, -21), addDays(date, 6))]);
  const rows = [...plans, ...logs].filter(r => r.moment === moment && hasItems(r)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const seen = new Set();
  return rows.filter(r => { const s = signature(r.items); return seen.has(s) ? false : seen.add(s); }).slice(0, max);
}
