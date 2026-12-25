import { h, fill, toast } from '../ui/dom.js';
import { field, numField, segmented, chips, stepper } from '../ui/components.js';
import { openSheet } from '../ui/sheet.js';
import { repo, getMeta, setMeta } from '../db/repo.js';
import { FOODS } from '../data/foods.js';
import { itemKcal, itemProtein, applyFoodEdit, FRACTIONS } from '../domain/meals.js';
import { uid } from '../domain/dates.js';
import { fmt, fmtNum } from '../domain/num.js';

const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function foodDesc(f) {
  const p = itemProtein(f, 1);
  const prot = p == null ? '' : f.mode === 'pack' ? ` · ${fmtNum(f.protPer100, 1)} g prot./100 g` : ` · ${fmtNum(p, 1)} g prot.`;
  if (f.mode === 'pack') return `${fmt(f.kcalPer100)} kcal/100 g · ${fmt(f.netWeightG)} g${prot}`;
  if (f.mode === 'portion') return `${f.portionLabel} · ${fmt(f.kcalPerPortion)} kcal${prot}`;
  return `${fmt(f.kcal)} kcal${prot}`;
}

/** Nombre de fiches modifiées depuis l'ouverture : permet aux écrans de savoir s'ils doivent se rafraîchir. */
export let foodsRev = 0;

const isOverride = f => !f.ref && String(f.id).startsWith('ref-');

/** Aliments perso puis aliments courants. Un aliment courant corrigé remplace l'original. */
export async function allFoods() {
  const mine = await repo.all('foods');
  const ids = new Set(mine.map(f => f.id));
  return [...mine.sort((a, b) => a.name.localeCompare(b.name, 'fr')), ...FOODS.filter(f => !ids.has(f.id))];
}

/** Liste avec recherche. onPick(aliment) au toucher ; pencil : bouton pour modifier la fiche. */
async function foodList({ onPick, onCreate, pencil, items }) {
  let all = await allFoods();
  const q = h('input', { type: 'search', placeholder: 'Rechercher : pomme, riz, « pizza »…' });
  const ul = h('ul', { class: 'list' });
  const reload = async () => { all = await allFoods(); draw(); };
  const draw = () => {
    const t = norm(q.value.trim());
    fill(ul,
      h('li', { onclick: () => onCreate(q.value.trim(), reload) }, h('b', { class: 'acc' }, t ? `+ Créer « ${q.value.trim()} »` : '+ Nouveau plat ou produit')),
      all.filter(f => !t || norm(f.name).includes(t)).slice(0, 80).map(f => h('li', { onclick: () => onPick(f, reload) },
        h('div', { class: 'grow' }, h('div', {}, f.name), h('div', { class: 'small muted' }, foodDesc(f)),
          itemProtein(f, 1) == null ? h('div', { class: 'small warn' }, 'protéines à compléter') : null),
        f.ref ? null : h('span', { class: 'badge' }, isOverride(f) ? 'modifié' : 'perso'),
        pencil ? h('button', { class: 'iconbtn', 'aria-label': `Modifier ${f.name}`, onclick: async e => {
          e.stopPropagation();
          if (await editFood(f, items)) await reload();
        } }, '✎') : h('span', { class: 'acc' }, '✎'))));
  };
  q.addEventListener('input', draw);
  draw();
  return [q, ul];
}

/** Choisit un aliment (bibliothèque perso + aliments courants) et sa quantité. Renvoie un item {foodId, name, qty, kcal}.
 *  items : plats en cours de saisie, tenus à jour si une fiche est corrigée au passage. */
export async function pickFood(items = []) {
  let pick;
  const list = await foodList({ onPick: f => pick(f), onCreate: name => pick({ create: name }), pencil: true, items });
  const food = await openSheet(close => { pick = close; return h('div', {}, h('h2', {}, 'Ajouter un aliment'), list); });
  if (!food) return null;
  const f = food.create !== undefined ? await createFood(food.create) : food;
  if (!f) return null;
  return chooseQty(f, 1, false, items);
}

/** « Mes aliments » : retrouver et corriger une fiche. Renvoie true si quelque chose a changé. */
export async function openLibrary() {
  const rev = foodsRev;
  const list = await foodList({
    onPick: async (f, reload) => { if (await editFood(f)) await reload(); },
    onCreate: async (name, reload) => { if (await createFood(name)) await reload(); },
  });
  await openSheet(close => h('div', {}, h('h2', {}, 'Mes aliments'),
    h('p', { class: 'small muted' }, 'Touche un aliment pour corriger ses calories ou ajouter ses protéines.'), list,
    h('button', { class: 'btn block', onclick: () => close() }, 'Fermer')));
  return foodsRev !== rev;
}

/** Création d'un plat ou produit : emballé, en portions, ou estimation libre. */
export async function createFood(name = '', preset = {}) {
  const f = { id: uid(), name, mode: 'pack', kcalPer100: null, netWeightG: null, kcalPerPortion: null, portionLabel: '1 portion', kcal: null, protPer100: null, protPerPortion: null, prot: null, ...preset };
  if (!(await foodForm(f, { title: 'Nouveau plat ou produit' }))) return null;
  await repo.put('foods', f);
  foodsRev++;
  return f;
}

/** Corrige une fiche (perso ou courante) et les repas déjà notés ou prévus avec elle. Renvoie la fiche à jour, ou null. */
export async function editFood(food, items = []) {
  let next = structuredClone(food);
  const res = await foodForm(next, { title: 'Modifier la fiche', editing: true, canReset: isOverride(food) });
  if (!res) return null;
  if (res === 'reset') {
    next = FOODS.find(x => x.id === food.id);
    await repo.del('foods', food.id);
  } else {
    delete next.ref; // un aliment courant corrigé devient une fiche perso du même identifiant
    await repo.put('foods', next);
  }
  foodsRev++;
  const apply = list => applyFoodEdit(list, food, next, qtyLabel);
  apply(items);
  let meals = 0;
  for (const store of ['mealLog', 'mealPlan']) {
    for (const row of await repo.all(store)) if (apply(row.items)) { await repo.put(store, row); meals++; }
  }
  const usual = await getMeta('usualMeals');
  if (usual && Object.values(usual).filter(u => apply(u.items)).length) await setMeta('usualMeals', usual);
  const gen = await getMeta('mealGen');
  if (gen && apply(gen.pool)) await setMeta('mealGen', gen);
  toast(meals ? `Fiche enregistrée · ${meals} repas mis à jour` : 'Fiche enregistrée');
  return next;
}

/** Formulaire d'une fiche aliment (modifie f sur place). Renvoie true, 'reset' ou undefined. */
async function foodForm(f, { title, editing = false, canReset = false }) {
  const ok = await openSheet(close => {
    const wrap = h('div', {});
    const err = h('p', { class: 'warn small' });
    const draw = () => {
      const nameInput = h('input', { value: f.name, placeholder: 'Ex. Skyr vanille, lasagnes maison' });
      nameInput.oninput = () => (f.name = nameInput.value);
      fill(wrap,
        h('h2', {}, title),
        field('Nom', nameInput),
        editing ? null : segmented({ options: [{ value: 'pack', label: 'Emballé' }, { value: 'portion', label: 'Portion' }, { value: 'free', label: 'Estimation' }],
          value: f.mode, onChange: v => { f.mode = v; draw(); } }),
        h('div', { style: { marginTop: '12px' } },
          f.mode === 'pack' ? [
            editing ? null : h('p', { class: 'small muted' }, 'Recopie les deux chiffres de l\'étiquette, une seule fois.'),
            field('Calories pour 100 g', numField({ value: f.kcalPer100, decimals: 1, onChange: v => (f.kcalPer100 = v) })),
            field('Poids net du paquet (g)', numField({ value: f.netWeightG, decimals: 1, onChange: v => (f.netWeightG = v) })),
            field('Protéines pour 100 g (facultatif)', numField({ value: f.protPer100, decimals: 1, onChange: v => (f.protPer100 = v) })),
          ] : f.mode === 'portion' ? [
            field('Portion', (() => { const i = h('input', { value: f.portionLabel }); i.oninput = () => (f.portionLabel = i.value); return i; })()),
            field('Calories par portion', numField({ value: f.kcalPerPortion, decimals: 1, onChange: v => (f.kcalPerPortion = v) })),
            field('Protéines par portion, en g (facultatif)', numField({ value: f.protPerPortion, decimals: 1, onChange: v => (f.protPerPortion = v) })),
          ] : [
            editing ? null : h('p', { class: 'small muted' }, 'Plat maison ou restaurant : une estimation vaut mieux que rien.'),
            field('Calories (estimation)', numField({ value: f.kcal, decimals: 1, onChange: v => (f.kcal = v) })),
            field('Protéines, en g (facultatif)', numField({ value: f.prot, decimals: 1, onChange: v => (f.prot = v) })),
          ]),
        editing ? h('p', { class: 'small muted' }, 'Les repas déjà notés ou prévus avec cet aliment sont recalculés.') : null,
        err,
        h('button', { class: 'btn primary block', onclick: () => {
          if (!f.name.trim()) return (err.textContent = 'Donne un nom.');
          if (f.mode === 'pack' && !(f.kcalPer100 > 0 && f.netWeightG > 0)) return (err.textContent = 'Indique les kcal/100 g et le poids net.');
          if (f.mode === 'portion' && !(f.kcalPerPortion > 0)) return (err.textContent = 'Indique les calories par portion.');
          if (f.mode === 'free' && !(f.kcal > 0)) return (err.textContent = 'Indique une estimation.');
          close(true);
        } }, editing ? 'Enregistrer' : 'Enregistrer dans ma liste'),
        canReset ? h('button', { class: 'btn ghost block', onclick: () => close('reset') }, 'Rétablir les valeurs d\'origine') : null);
    };
    draw();
    return wrap;
  });
  f.name = f.name.trim();
  return ok;
}

/** Quantité : fraction du paquet, nombre de portions, ou multiplicateur. qty0 : quantité de départ. */
export async function chooseQty(food, qty0 = 1, editing = false, items = []) {
  let f = food, qty = qty0;
  const rev = foodsRev;
  const res = await openSheet(close => {
    const wrap = h('div', {});
    const draw = () => {
      const total = h('div', { class: 'big', style: { marginTop: '12px' } });
      const upd = () => { const p = itemProtein(f, qty); total.textContent = `${fmt(itemKcal(f, qty))} kcal${p == null ? '' : ` · ${fmt(p)} g prot.`}`; };
      let control;
      if (f.mode === 'pack') {
        const isFraction = FRACTIONS.some(x => Math.abs(x.value - qty) < 1e-6);
        const grams = numField({ value: isFraction ? null : Math.round(qty * f.netWeightG), decimals: 0, placeholder: 'g', onChange: v => { if (v > 0) { qty = v / f.netWeightG; upd(); } } });
        control = h('div', {},
          h('div', { class: 'lab' }, 'Quelle part du paquet ?'),
          chips({ options: FRACTIONS, value: FRACTIONS.find(x => Math.abs(x.value - qty) < 1e-6)?.value ?? null, onChange: v => { qty = v; grams.value = ''; upd(); } }),
          h('div', { style: { marginTop: '10px' } }, field('Ou en grammes', grams)));
      } else {
        const pg = portionGrams(f);
        control = h('div', {}, field(f.mode === 'portion' ? `Nombre de portions (${f.portionLabel})` : 'Quantité',
          stepper({ value: qty, step: 0.5, decimals: 1, min: 0.5, onChange: v => { qty = v; upd(); } })),
          pg ? field('Ou en grammes', numField({ value: null, decimals: 0, placeholder: 'g', onChange: v => { if (v > 0) { qty = v / pg; upd(); } } })) : null);
      }
      upd();
      fill(wrap, h('h2', {}, f.name), h('div', { class: 'small muted' }, foodDesc(f)),
        h('button', { class: 'linkbtn small', onclick: async () => {
          const cur = { foodId: f.id, name: f.name, qty, kcal: 0 };
          const n = await editFood(f, [...items, cur]);
          if (n) { f = n; qty = cur.qty; draw(); }
        } }, itemProtein(f, 1) == null ? '✎ Ajouter les protéines, corriger les calories' : '✎ Corriger les calories ou les protéines'),
        h('div', { style: { marginTop: '12px' } }, control), total,
        h('button', { class: 'btn primary block', onclick: () => close(true) }, editing ? 'Valider' : 'Ajouter'));
    };
    draw();
    return wrap;
  });
  // Panneau fermé sans valider : rien à changer (une fiche corrigée a déjà mis `items` à jour).
  if (!res) return editing && foodsRev !== rev ? {} : null;
  return { foodId: f.id, name: f.name, qty, kcal: itemKcal(f, qty), qtyLabel: qtyLabel(f, qty) };
}

/** Change la quantité d’un plat déjà choisi (plan, repas, générateur). Renvoie les champs à mettre à jour, ou null.
 *  Un plat sans fiche (ancienne saisie) en reçoit une, à compléter. */
export async function editQty(item, items = []) {
  const f = (await repo.get('foods', item.foodId ?? '')) || FOODS.find(x => x.id === item.foodId);
  if (f) return chooseQty(f, item.qty || 1, true, items);
  const qty = item.qty || 1;
  const made = await createFood(item.name || '', { ...(item.foodId ? { id: item.foodId } : {}), mode: 'free', kcal: Math.round((item.kcal || 0) / qty) || null });
  return made ? { foodId: made.id, name: made.name, qty, kcal: itemKcal(made, qty), qtyLabel: qtyLabel(made, qty) } : null;
}

/** Grammes d'une portion quand son libellé les donne : « 1 pot (150 g) » → 150. */
export function portionGrams(f) {
  const m = f.mode === 'portion' && /\((\d+)\s*g\b/.exec(f.portionLabel || '');
  return m ? +m[1] : null;
}

export function qtyLabel(f, qty) {
  if (f.mode === 'pack') {
    const fr = FRACTIONS.find(x => Math.abs(x.value - qty) < 1e-6);
    return fr ? (fr.value === 1 ? 'tout' : fr.label) : `${fmt(qty * f.netWeightG)} g`;
  }
  if (f.mode === 'portion') {
    if (qty === 1) return f.portionLabel;
    const pg = portionGrams(f);
    return pg ? `${fmt(qty * pg)} g` : `${fmtNum(qty, 1)} × ${f.portionLabel}`;
  }
  return qty === 1 ? '' : `× ${fmtNum(qty, 1)}`;
}
