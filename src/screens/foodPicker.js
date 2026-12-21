import { h, fill } from '../ui/dom.js';
import { field, numField, segmented, chips, stepper } from '../ui/components.js';
import { openSheet } from '../ui/sheet.js';
import { repo } from '../db/repo.js';
import { FOODS } from '../data/foods.js';
import { itemKcal, itemProtein, FRACTIONS } from '../domain/meals.js';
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

/** Choisit un aliment (bibliothèque perso + aliments courants) et sa quantité. Renvoie un item {foodId, name, qty, kcal}. */
export async function pickFood() {
  const mine = await repo.all('foods');
  const all = [...mine, ...FOODS];
  const food = await openSheet(close => {
    const q = h('input', { type: 'search', placeholder: 'Rechercher : pomme, riz, « pizza »…' });
    const ul = h('ul', { class: 'list' });
    const draw = () => {
      const t = norm(q.value.trim());
      fill(ul,
        h('li', { onclick: () => close({ create: q.value.trim() }) }, h('b', { class: 'acc' }, t ? `+ Créer « ${q.value.trim()} »` : '+ Nouveau plat ou produit')),
        all.filter(f => !t || norm(f.name).includes(t)).slice(0, 80).map(f => h('li', { onclick: () => close(f) },
          h('div', { class: 'grow' }, h('div', {}, f.name), h('div', { class: 'small muted' }, foodDesc(f))),
          f.ref ? null : h('span', { class: 'badge' }, 'perso'))));
    };
    q.addEventListener('input', draw);
    draw();
    return h('div', {}, h('h2', {}, 'Ajouter un aliment'), q, ul);
  });
  if (!food) return null;
  const f = food.create !== undefined ? await createFood(food.create) : food;
  if (!f) return null;
  return chooseQty(f);
}

/** Création d'un plat ou produit : emballé, en portions, ou estimation libre. */
export async function createFood(name = '') {
  const f = { id: uid(), name, mode: 'pack', kcalPer100: null, netWeightG: null, kcalPerPortion: null, portionLabel: '1 portion', kcal: null, protPer100: null, protPerPortion: null, prot: null };
  const ok = await openSheet(close => {
    const wrap = h('div', {});
    const err = h('p', { class: 'warn small' });
    const draw = () => {
      const nameInput = h('input', { value: f.name, placeholder: 'Ex. Skyr vanille, lasagnes maison' });
      nameInput.oninput = () => (f.name = nameInput.value);
      fill(wrap,
        h('h2', {}, 'Nouveau plat ou produit'),
        field('Nom', nameInput),
        segmented({ options: [{ value: 'pack', label: 'Emballé' }, { value: 'portion', label: 'Portion' }, { value: 'free', label: 'Estimation' }],
          value: f.mode, onChange: v => { f.mode = v; draw(); } }),
        h('div', { style: { marginTop: '12px' } },
          f.mode === 'pack' ? [
            h('p', { class: 'small muted' }, 'Recopie les deux chiffres de l\'étiquette, une seule fois.'),
            field('Calories pour 100 g', numField({ value: f.kcalPer100, decimals: 0, onChange: v => (f.kcalPer100 = v) })),
            field('Poids net du paquet (g)', numField({ value: f.netWeightG, decimals: 0, onChange: v => (f.netWeightG = v) })),
            field('Protéines pour 100 g (facultatif)', numField({ value: f.protPer100, decimals: 1, onChange: v => (f.protPer100 = v) })),
          ] : f.mode === 'portion' ? [
            field('Portion', (() => { const i = h('input', { value: f.portionLabel }); i.oninput = () => (f.portionLabel = i.value); return i; })()),
            field('Calories par portion', numField({ value: f.kcalPerPortion, decimals: 0, onChange: v => (f.kcalPerPortion = v) })),
            field('Protéines par portion, en g (facultatif)', numField({ value: f.protPerPortion, decimals: 1, onChange: v => (f.protPerPortion = v) })),
          ] : [
            h('p', { class: 'small muted' }, 'Plat maison ou restaurant : une estimation vaut mieux que rien.'),
            field('Calories (estimation)', numField({ value: f.kcal, decimals: 0, onChange: v => (f.kcal = v) })),
            field('Protéines, en g (facultatif)', numField({ value: f.prot, decimals: 1, onChange: v => (f.prot = v) })),
          ]),
        err,
        h('button', { class: 'btn primary block', onclick: () => {
          if (!f.name.trim()) return (err.textContent = 'Donne un nom.');
          if (f.mode === 'pack' && !(f.kcalPer100 > 0 && f.netWeightG > 0)) return (err.textContent = 'Indique les kcal/100 g et le poids net.');
          if (f.mode === 'portion' && !(f.kcalPerPortion > 0)) return (err.textContent = 'Indique les calories par portion.');
          if (f.mode === 'free' && !(f.kcal > 0)) return (err.textContent = 'Indique une estimation.');
          close(true);
        } }, 'Enregistrer dans ma liste'));
    };
    draw();
    return wrap;
  });
  if (!ok) return null;
  f.name = f.name.trim();
  await repo.put('foods', f);
  return f;
}

/** Quantité : fraction du paquet, nombre de portions, ou multiplicateur. qty0 : quantité de départ. */
export async function chooseQty(f, qty0 = 1, editing = false) {
  let qty = qty0;
  const res = await openSheet(close => {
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
    return h('div', {}, h('h2', {}, f.name), h('div', { class: 'small muted' }, foodDesc(f)), h('div', { style: { marginTop: '12px' } }, control), total,
      h('button', { class: 'btn primary block', onclick: () => close(true) }, editing ? 'Valider' : 'Ajouter'));
  });
  if (!res) return null;
  return { foodId: f.id, name: f.name, qty, kcal: itemKcal(f, qty), qtyLabel: qtyLabel(f, qty) };
}

/** Change la quantité d’un plat déjà choisi (plan, repas, générateur). Renvoie le plat mis à jour, ou null. */
export async function editQty(item) {
  const f = (await repo.get('foods', item.foodId)) || FOODS.find(x => x.id === item.foodId);
  if (!f) return null;
  return chooseQty(f, item.qty || 1, true);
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
