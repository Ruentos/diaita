import { h, fill, toast } from '../ui/dom.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { repo, getMeta, setMeta } from '../db/repo.js';
import { loadPlans } from '../mealPlans.js';
import { loadRange } from '../state.js';
import { FOODS } from '../data/foods.js';
import { planKcal, itemProtein, itemKcal } from '../domain/meals.js';
import { generateWeek, fixedMoments, mealTarget, planningTarget, GEN_CATS, DEFAULT_POOL } from '../domain/mealgen.js';
import { numField } from '../ui/components.js';
import { addDays, eachDay, todayKey, shortDate } from '../domain/dates.js';
import { fmt, fmtNum } from '../domain/num.js';
import { pickFood, qtyLabel, editQty } from './foodPicker.js';

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/** Objectif estimé d’après les 14 derniers jours où l’activité a été notée (null si inconnu). */
async function recentTarget() {
  const t = todayKey();
  return planningTarget(await loadRange(addDays(t, -14), addDays(t, -1)));
}

/**
 * Feuille « Générer la semaine ». Écrit le plan des repas choisis, recopie les repas fixes
 * (petit-déj…) sur les jours qui n’en ont pas. Renvoie true si le plan a changé.
 */
export async function openGenerator({ from, profile }) {
  const days = eachDay(from, addDays(from, 6));
  const saved = (await getMeta('mealGen')) || {};
  const st = {
    pool: structuredClone(saved.pool?.length ? saved.pool : DEFAULT_POOL),
    moments: (saved.moments || ['déjeuner', 'dîner']).filter(m => profile.moments.includes(m)),
    target: saved.target ?? null, // objectif choisi à la main (null = estimation)
  };
  const save = () => setMeta('mealGen', { pool: st.pool, moments: st.moments, target: st.target });
  const [estimate, weekPlans, previousPlans, mine] = await Promise.all([
    recentTarget(),
    loadPlans(from, addDays(from, 6)),
    loadPlans(addDays(from, -90), addDays(from, -1)),
    repo.all('foods'),
  ]);
  const foods = new Map([...FOODS, ...mine].map(f => [f.id, f]));

  // Fiches corrigées depuis : la liste suit (y compris la liste de départ).
  const mineIds = new Set(mine.map(f => f.id));
  const syncPool = () => { for (const p of st.pool) if (mineIds.has(p.foodId)) { const f = foods.get(p.foodId); p.name = f.name; p.kcal = itemKcal(f, p.qty ?? 1); } };
  const refreshFoods = async () => { for (const f of await repo.all('foods')) { foods.set(f.id, f); mineIds.add(f.id); } syncPool(); };
  syncPool();

  const res = await openSheet(close => {
    const wrap = h('div', {});
    const draw = () => {
      const fixed = profile.moments.filter(m => !st.moments.includes(m));
      fill(wrap,
        h('h2', {}, `Générer la semaine du ${shortDate(from)}`),
        h('p', { class: 'small muted' }, 'Jamais la même protéine deux jours de suite au même repas, ni midi et soir le même jour. Les portions de féculents s’ajustent à ton objectif.'),
        h('div', { class: 'lab' }, 'Repas à générer'),
        h('div', { class: 'chips' }, profile.moments.map(m => h('button', { class: `chip ${st.moments.includes(m) ? 'on' : ''}`, onclick: () => {
          st.moments = st.moments.includes(m) ? st.moments.filter(x => x !== m) : profile.moments.filter(x => x === m || st.moments.includes(x));
          save(); draw();
        } }, cap(m)))),
        fixed.length ? h('p', { class: 'small muted' }, `${fixed.map(cap).join(', ')} : on reprend le dernier que tu as prévu, sur les jours vides.`) : null,
        h('div', { class: 'lab', style: { marginTop: '12px' } }, 'Objectif du jour (kcal)'),
        (() => { // pas de redessin pendant la frappe (le clavier se fermerait) : seulement en quittant le champ
          const tf = numField({ value: st.target ?? estimate, decimals: 0, placeholder: 'ex. 2300', onChange: v => { st.target = v > 0 ? v : null; save(); } });
          tf.addEventListener('change', draw);
          return tf;
        })(),
        h('p', { class: 'small muted' }, estimate
          ? `Estimé : ${fmt(estimate)} kcal = ta dépense moyenne des 14 derniers jours (pas et cardio compris) − ton déficit de ${fmt(profile.deficit || 0)}.`
          : 'Pas encore d’estimation : note tes pas quelques jours, ou tape un objectif.',
          st.target != null && estimate ? [' ', h('button', { class: 'linkbtn', onclick: () => { st.target = null; save(); draw(); } }, 'Reprendre l’estimation')] : null),
        h('p', { class: 'small muted', style: { marginTop: '12px' } }, 'Touche un aliment pour changer sa quantité (c’est la portion de base ; le féculent et la protéine peuvent aller de ½ à 2 fois selon ton objectif).'),
        GEN_CATS.map(c => h('div', { style: { marginTop: '12px' } },
          h('div', { class: 'lab' }, c.label),
          st.pool.filter(p => p.cat === c.id).map(p => h('div', { class: 'meal-item', style: { alignItems: 'center' } },
            h('span', { class: 'grow', role: 'button', onclick: async () => { const n = await editQty(p, st.pool); if (n) { Object.assign(p, n); await refreshFoods(); save(); draw(); } } },
              p.name, h('span', { class: 'muted' }, ` · ${p.qtyLabel || 'quantité'} · ${fmt(p.kcal)} kcal`,
                (g => (g ? ` · ${fmt(g)} g prot.` : ''))(foods.get(p.foodId) ? itemProtein(foods.get(p.foodId), p.qty ?? 1) : null))),
            h('select', { 'aria-label': `Maximum par semaine pour ${p.name}`, style: { width: 'auto', minHeight: '36px', padding: '4px 8px' }, onchange: e => { p.maxWeek = +e.target.value || null; save(); } },
              [0, 1, 2, 3, 4, 5].map(n => h('option', { value: n, selected: (p.maxWeek || 0) === n }, n ? `max ${n}/sem` : 'sans limite'))),
            h('button', { class: 'iconbtn', style: { width: '36px', height: '36px' }, 'aria-label': `Retirer ${p.name}`, onclick: () => { st.pool.splice(st.pool.indexOf(p), 1); save(); draw(); } }, '×'))),
          h('button', { class: 'btn small', style: { marginTop: '6px' }, onclick: async () => {
            const it = await pickFood(st.pool);
            await refreshFoods();
            if (it) st.pool.push({ ...it, cat: c.id, maxWeek: null });
            save(); draw();
          } }, '+ Ajouter'))),
        h('button', { class: 'btn primary block', style: { marginTop: '16px' }, disabled: !st.moments.length, onclick: () => close('go') }, 'Générer'),
        h('button', { class: 'btn ghost block', onclick: () => { st.pool = structuredClone(DEFAULT_POOL); syncPool(); save(); draw(); } }, 'Remettre la liste de départ'));
    };
    draw();
    return wrap;
  });
  if (res !== 'go') return false;

  const fixedList = profile.moments.filter(m => !st.moments.includes(m));
  const toWrite = fixedMoments({ days, moments: fixedList, weekPlans, previousPlans });
  const fixedKcal = fixedList.reduce((t, m) => {
    const tpl = [...previousPlans, ...weekPlans].filter(p => p.moment === m && p.items?.length).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1);
    return t + planKcal(tpl);
  }, 0);
  const relabel = (p, f) => {
    const food = foods.get(p.foodId);
    return food ? qtyLabel(food, p.qty * f) : `${fmtNum(f, 1)} × ${p.qtyLabel}`;
  };
  const dayTarget = st.target ?? estimate;
  const generated = generateWeek({ pool: st.pool, days, moments: st.moments, mealKcal: mealTarget(dayTarget, fixedKcal, st.moments.length), seed: Date.now() % 100000, relabel });
  if (!generated.length) { toast('Ajoute au moins un ingrédient'); return false; }

  const replaced = weekPlans.filter(p => st.moments.includes(p.moment));
  if (replaced.length && !(await confirmSheet(`Remplacer ${st.moments.join(' et ')} déjà prévus cette semaine ?`, { ok: 'Remplacer' }))) return false;
  for (const p of replaced) await repo.del('mealPlan', [p.date, p.moment]);
  for (const p of [...generated, ...toWrite]) await repo.put('mealPlan', p);
  toast('Semaine générée');
  return true;
}
