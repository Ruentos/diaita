import { h, toast, fill } from '../ui/dom.js';
import { card, segmented, header, progressBar } from '../ui/components.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { repo } from '../db/repo.js';
import { loadPlans, putPlan, setUsual, getUsual, recentMeals, signature } from '../mealPlans.js';
import { getProfile, loadDay } from '../state.js';
import { planKcal, dayConsumed, copyWeek, deviations, STATUSES, proteinGoal } from '../domain/meals.js';
import { todayKey, addDays, weekRange, eachDay, longDate, dayName, shortDate } from '../domain/dates.js';
import { fmt } from '../domain/num.js';
import { navigate } from '../router.js';
import { proteinBlock, fillMissingProtein, foodIndex, mealProtein } from './protein.js';
import { pickFood, editQty, openLibrary, foodsRev } from './foodPicker.js';
import { openGenerator } from './mealGen.js';

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const STATUS_BADGE = { conforme: 'ok', remplacé: '', ajouté: '', retiré: '', écart: 'bad' };

/** #/repas[/jour|semaine][/date] */
export async function render(app, [mode = 'jour', dateParam]) {
  const profile = await getProfile();
  const date = dateParam || todayKey();
  app.append(header('Repas', { right: h('button', { class: 'btn small', onclick: async () => { if (await openLibrary()) navigate(`repas/${mode}/${date}`); } }, '✎ Mes aliments') }),
    segmented({ options: [{ value: 'jour', label: 'Jour' }, { value: 'semaine', label: 'Plan de la semaine' }], value: mode,
      onChange: v => navigate(`repas/${v}/${date}`) }),
    h('div', { style: { height: '12px' } }));
  const view = h('div', {});
  app.append(view);
  if (mode === 'semaine') await renderWeek(view, profile, date);
  else await renderDayView(view, profile, date);
}

async function renderDayView(view, profile, date) {
  const [plans, logs, day] = await Promise.all([
    loadPlans(date, date), repo.byDateRange('mealLog', date, date), loadDay(date)]);
  const target = day.summary.target;
  const consumed = dayConsumed(logs);
  const week = weekRange(date);
  const weekLogs = await repo.byDateRange('mealLog', week.from, week.to);
  const dev = deviations(weekLogs);
  const foods = await foodIndex();

  view.append(
    h('div', { class: 'row', style: { alignItems: 'center', marginBottom: '10px' } },
      h('button', { class: 'iconbtn', onclick: () => navigate(`repas/jour/${addDays(date, -1)}`) }, '‹'),
      h('b', {}, date === todayKey() ? 'Aujourd\'hui' : longDate(date)),
      h('button', { class: 'iconbtn', disabled: date >= todayKey(), onclick: () => navigate(`repas/jour/${addDays(date, 1)}`) }, '›')),
    card({ label: 'Consommé' },
      h('div', { class: 'row' }, h('div', { class: 'big' }, fmt(consumed)), h('span', { class: 'muted' }, target ? `/ ${fmt(target)} kcal` : 'kcal')),
      target ? progressBar(consumed, target) : null,
      proteinBlock(day.protein, profile, { onMissing: async () => { if (await fillMissingProtein(logs)) navigate(`repas/jour/${date}`); } }),
      h('div', { class: 'small muted', style: { marginTop: '6px' } },
        `Cette semaine : ${dev.ecarts} écart${dev.ecarts > 1 ? 's' : ''} · ${dev.ajouts} ajout${dev.ajouts > 1 ? 's' : ''} · ${dev.retraits} retiré${dev.retraits > 1 ? 's' : ''} · ${dev.remplacements} remplacé${dev.remplacements > 1 ? 's' : ''}`)));

  for (const moment of profile.moments) {
    const plan = plans.find(p => p.moment === moment);
    const log = logs.find(l => l.moment === moment);
    view.append(mealCard({ date, moment, plan, log, foods, offer: await breakfastOffer({ date, moment, shown: log ?? plan, foods }) }));
  }
  const extras = logs.filter(l => !profile.moments.includes(l.moment));
  for (const log of extras) view.append(mealCard({ date, moment: log.moment, plan: null, log, foods }));
}

function itemsList(items) {
  if (!items?.length) return h('div', { class: 'small muted' }, 'rien');
  return items.map(i => h('div', { class: 'meal-item' }, h('span', {}, i.name, i.qtyLabel ? h('span', { class: 'muted' }, ` · ${i.qtyLabel}`) : null), h('span', { class: 'num muted' }, fmt(i.kcal))));
}

const isBreakfast = moment => /petit|matin/i.test(moment);

/** Petit-déj du jour moins protéiné qu'un petit-déj récent, et aucun petit-déj habituel choisi : on propose le récent. */
async function breakfastOffer({ date, moment, shown, foods }) {
  if (date !== todayKey() || !isBreakfast(moment) || (await getUsual())[moment]) return null;
  const now = shown?.items?.length ? mealProtein(shown.items, foods) : 0;
  return (await recentMeals(moment, date)).find(r => mealProtein(r.items, foods) > now + 1) ?? null;
}

function mealCard({ date, moment, plan, log, foods, offer }) {
  const refresh = () => navigate(`repas/jour/${date}`);
  const title = h('div', { class: 'row' }, h('b', {}, cap(moment)),
    log ? h('span', { class: `badge ${STATUS_BADGE[log.status] ?? ''}` }, STATUSES[log.status]) : plan?.items?.length ? h('span', { class: 'small muted' }, `prévu ${fmt(planKcal(plan))} kcal · ${fmt(mealProtein(plan.items, foods))} g prot.`) : null);

  const offerBtn = offer ? h('button', { class: 'reminder', style: { marginTop: '10px', marginBottom: 0 }, onclick: async () => {
    await setUsual(moment, offer.items, date);
    if (log) await repo.put('mealLog', { ...log, status: 'conforme', items: structuredClone(offer.items) });
    toast(`${cap(moment)} : prévu tous les jours`); refresh();
  } }, h('span', {}, h('b', {}, 'Mettre celui-ci tous les jours'),
    h('div', { class: 'small muted' }, `${offer.items.map(i => i.name).join(', ')} · ${fmt(planKcal(offer))} kcal · ${fmt(mealProtein(offer.items, foods))} g prot.`)), h('span', { class: 'acc' }, '›')) : null;

  if (log) {
    return card({}, title, itemsList(log.items), offerBtn,
      log.note ? h('div', { class: 'small muted', style: { marginTop: '4px' } }, '« ' + log.note + ' »') : null,
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'num' }, `${fmt(planKcal(log))} kcal · ${fmt(mealProtein(log.items, foods))} g prot.`),
        h('button', { class: 'btn small ghost', onclick: async () => { if (await editLog({ date, moment, plan, log })) refresh(); } }, 'Modifier')));
  }
  if (plan?.items?.length) {
    return card({}, title, itemsList(plan.items), offerBtn,
      h('div', { class: 'grid2', style: { marginTop: '10px' } },
        h('button', { class: 'btn primary', onclick: async () => {
          await repo.put('mealLog', { date, moment, status: 'conforme', items: structuredClone(plan.items), note: '' });
          toast('Repas validé'); refresh();
        } }, '✓ Comme prévu'),
        h('button', { class: 'btn', onclick: async () => { if (await editLog({ date, moment, plan, log: null })) refresh(); } }, 'Changement')));
  }
  return card({}, title, h('div', { class: 'small muted' }, 'Rien de prévu.'), offerBtn,
    h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: async () => { if (await editLog({ date, moment, plan: null, log: null })) refresh(); } }, '+ J\'ai mangé quelque chose'));
}

/** Reprendre en un geste un repas récent. onPick(plats) reçoit une copie. */
function recentList(all, current, onPick) {
  const recent = all.filter(r => signature(r.items) !== signature(current)).slice(0, 3);
  if (!recent.length) return null;
  return h('div', { style: { marginTop: '14px' } }, h('div', { class: 'lab' }, 'Reprendre un repas récent'),
    recent.map(r => h('button', { class: 'reminder', onclick: () => onPick(structuredClone(r.items)) },
      h('span', {}, h('div', {}, r.items.map(i => i.name).join(', ')),
        h('div', { class: 'small muted' }, `${dayName(r.date)} ${shortDate(r.date)} · ${fmt(planKcal(r))} kcal`)),
      h('span', { class: 'acc' }, 'Reprendre'))));
}

const usualLabel = date => (date > todayKey() ? `Enregistrer pour tous les jours dès ${dayName(date)}` : 'Enregistrer pour tous les jours');

/** Le petit-déj est en général le même : « tous les jours » passe en premier. */
function saveButtons(moment, close, usualText) {
  const first = isBreakfast(moment) && usualText;
  const day = h('button', { class: `btn ${first ? '' : 'primary'} block`, onclick: () => close('save') }, 'Enregistrer pour ce jour');
  const all = usualText ? h('button', { class: `btn ${first ? 'primary' : ''} block`, onclick: () => close('usual') }, usualText) : null;
  return first ? [all, day] : [day, all];
}

/** Saisie du réel : statut, plats, note. */
async function editLog({ date, moment, plan, log }) {
  const hasPlan = !!plan?.items?.length;
  const rev = foodsRev;
  const recent = await recentMeals(moment, date);
  const st = {
    status: log?.status ?? (hasPlan ? 'remplacé' : 'ajouté'),
    items: structuredClone(log?.items ?? plan?.items ?? []),
    note: log?.note ?? '',
  };
  const res = await openSheet(close => {
    const wrap = h('div', {});
    const draw = () => {
      const note = h('input', { value: st.note, placeholder: 'Note facultative (ex. resto avec des amis)' });
      note.oninput = () => (st.note = note.value);
      const statuses = hasPlan ? ['conforme', 'remplacé', 'ajouté', 'retiré', 'écart'] : ['ajouté', 'écart'];
      fill(wrap,
        h('h2', {}, `${cap(moment)} · ${shortDate(date)}`),
        hasPlan ? h('div', { class: 'small muted' }, `Prévu : ${plan.items.map(i => i.name).join(', ')} (${fmt(planKcal(plan))} kcal)`) : null,
        h('div', { class: 'lab', style: { marginTop: '12px' } }, 'Ce qui s\'est passé'),
        h('div', { class: 'chips' }, statuses.map(s => h('button', { class: `chip ${st.status === s ? 'on' : ''}`, onclick: () => {
          st.status = s;
          if (s === 'conforme') st.items = structuredClone(plan.items);
          if (s === 'remplacé') st.items = [];
          draw();
        } }, STATUSES[s]))),
        h('p', { class: 'small muted' }, {
          conforme: 'Tu as mangé exactement ce qui était prévu.',
          remplacé: 'Tu as mangé autre chose à la place : indique quoi.',
          ajouté: hasPlan ? 'Le repas prévu, plus un extra : ajoute l\'extra.' : 'Indique ce que tu as mangé.',
          retiré: 'Repas sauté ou pas fini : retire ce que tu n\'as pas mangé.',
          écart: 'Un écart assumé : note ce que tu as mangé.',
        }[st.status]),
        h('div', { class: 'lab' }, 'Ce que tu as mangé'),
        st.items.length ? st.items.map((i, k) => h('div', { class: 'meal-item', style: { alignItems: 'center' } },
          h('span', { class: 'grow', role: 'button', onclick: async () => { const n = await editQty(i, st.items); if (n) { Object.assign(i, n); draw(); } } }, i.name, h('span', { class: 'muted' }, ` · ${i.qtyLabel || 'quantité'}`)),
          h('span', { class: 'num' }, fmt(i.kcal)),
          h('button', { class: 'iconbtn', style: { width: '36px', height: '36px' }, onclick: () => { st.items.splice(k, 1); draw(); } }, '×')))
          : h('div', { class: 'small muted' }, 'rien'),
        h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: async () => {
          const it = await pickFood(st.items);
          if (it) st.items.push(it);
          draw();
        } }, '+ Aliment'),
        recentList(recent, st.items, items => { st.items = items; draw(); }),
        h('div', { class: 'row', style: { marginTop: '12px' } }, h('b', {}, 'Total'), h('b', { class: 'num' }, `${fmt(planKcal(st))} kcal`)),
        h('div', { style: { marginTop: '10px' } }, note),
        saveButtons(moment, close, st.items.length ? usualLabel(date) : null),
        log ? h('button', { class: 'btn ghost block', onclick: () => close('reset') }, 'Effacer la saisie') : null);
    };
    draw();
    return wrap;
  });
  if (res === 'save' || res === 'usual') {
    if (res === 'usual') {
      await setUsual(moment, st.items, date);
      if (date >= todayKey()) st.status = 'conforme'; // c'est désormais le repas prévu
      toast(`${cap(moment)} : prévu tous les jours`);
    }
    await repo.put('mealLog', { date, moment, status: st.status, items: st.items, note: st.note.trim() });
    return true;
  }
  if (res === 'reset') { await repo.del('mealLog', [date, moment]); return true; }
  return foodsRev !== rev; // une fiche corrigée au passage change aussi les repas affichés
}

/* ---------- Plan de la semaine ---------- */
async function renderWeek(view, profile, date) {
  const { from, to } = weekRange(date);
  const [plans, foods] = await Promise.all([loadPlans(from, to), foodIndex()]);
  const days = eachDay(from, to);
  const pMin = proteinGoal(profile).min;
  const today = todayKey();
  const weekTotal = plans.reduce((t, p) => t + planKcal(p), 0);
  const plannedDays = new Set(plans.filter(p => planKcal(p) > 0).map(p => p.date)).size;

  view.append(
    h('div', { class: 'row', style: { alignItems: 'center', marginBottom: '10px' } },
      h('button', { class: 'iconbtn', onclick: () => navigate(`repas/semaine/${addDays(from, -7)}`) }, '‹'),
      h('b', {}, `Semaine du ${shortDate(from)}`),
      h('button', { class: 'iconbtn', onclick: () => navigate(`repas/semaine/${addDays(from, 7)}`) }, '›')),
    h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `Prévu sur la semaine : ${fmt(weekTotal)} kcal · ${plannedDays ? `moyenne ${fmt(weekTotal / plannedDays)} kcal/jour prévu` : 'rien de prévu'}`),
    h('button', { class: 'btn primary block', style: { marginBottom: '8px' }, onclick: async () => { if (await openGenerator({ from, profile })) navigate(`repas/semaine/${from}`); } }, 'Générer la semaine'),
    h('div', { class: 'grid2', style: { marginBottom: '12px' } },
      h('button', { class: 'btn small', onclick: copyLastWeek }, 'Recopier la semaine dernière'),
      h('button', { class: 'btn small ghost', onclick: clearWeek }, 'Vider la semaine')));

  const strip = h('div', { class: 'week' });
  for (const d of days) {
    const dayPlans = plans.filter(p => p.date === d);
    strip.append(h('div', { class: 'card day', id: `day-${d}` },
      h('div', { class: 'row' }, h('b', {}, `${cap(dayName(d))} ${shortDate(d)}`),
        h('span', { class: 'small muted num' }, `${fmt(dayPlans.reduce((t, p) => t + planKcal(p), 0))} kcal · `,
          (g => h('span', { class: dayPlans.length && g >= pMin ? 'good' : '' }, `${fmt(g)} g prot.`))(dayPlans.reduce((t, p) => t + mealProtein(p.items, foods), 0)))),
      profile.moments.map(m => {
        const p = dayPlans.find(x => x.moment === m);
        return h('div', { style: { borderTop: '1px solid var(--line)', marginTop: '8px', paddingTop: '8px' }, onclick: () => editPlan(d, m, p) },
          h('div', { class: 'row small' }, h('span', { class: 'muted' }, cap(m)), h('span', { class: 'acc' }, p?.items?.length ? 'modifier' : '+ ajouter')),
          p?.items?.length ? itemsList(p.items) : null);
      })));
  }
  view.append(strip);
  requestAnimationFrame(() => document.getElementById(`day-${today}`)?.scrollIntoView({ inline: 'start', block: 'nearest' }));

  async function editPlan(d, moment, plan) {
    const items = structuredClone(plan?.items ?? []);
    const rev = foodsRev;
    const recent = await recentMeals(moment, d);
    const hasUsual = !!(await getUsual())[moment];
    const res = await openSheet(close => {
      const wrap = h('div', {});
      const draw = () => fill(wrap,
        h('h2', {}, `${cap(moment)} · ${dayName(d)} ${shortDate(d)}`),
        items.length ? items.map((i, k) => h('div', { class: 'meal-item', style: { alignItems: 'center' } },
          h('span', { class: 'grow', role: 'button', onclick: async () => { const n = await editQty(i, items); if (n) { Object.assign(i, n); draw(); } } }, i.name, h('span', { class: 'muted' }, ` · ${i.qtyLabel || 'quantité'}`)),
          h('span', { class: 'num' }, fmt(i.kcal)),
          h('button', { class: 'iconbtn', style: { width: '36px', height: '36px' }, onclick: () => { items.splice(k, 1); draw(); } }, '×')))
          : h('p', { class: 'muted' }, 'Rien de prévu pour ce repas.'),
        h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: async () => { const it = await pickFood(items); if (it) items.push(it); draw(); } }, '+ Aliment'),
        recentList(recent, items, next => { items.splice(0, items.length, ...next); draw(); }),
        h('div', { class: 'row', style: { marginTop: '12px' } }, h('b', {}, 'Total'), h('b', {}, `${fmt(items.reduce((t, i) => t + i.kcal, 0))} kcal`)),
        saveButtons(moment, close, items.length ? usualLabel(d) : hasUsual ? 'Ne plus rien prévoir les jours suivants' : null),
        h('button', { class: 'btn ghost block', onclick: () => close('copy') }, 'Enregistrer et copier sur d\'autres jours'));
      draw();
      return wrap;
    });
    if (!res) return foodsRev !== rev ? navigate(`repas/semaine/${d}`) : undefined;
    const put = day => putPlan(day, moment, items);
    if (res === 'usual') {
      await setUsual(moment, items, d);
      toast(items.length ? `${cap(moment)} : prévu tous les jours` : `${cap(moment)} : plus rien de prévu`);
      if (d < today) await put(d);
      return navigate(`repas/semaine/${d}`);
    }
    await put(d);
    if (res === 'copy') {
      const targets = await openSheet(close => {
        const sel = new Set();
        const wrap = h('div', {});
        const draw = () => fill(wrap, h('h2', {}, 'Copier sur…'),
          h('div', { class: 'chips' }, days.filter(x => x !== d).map(x => h('button', { class: `chip ${sel.has(x) ? 'on' : ''}`, onclick: () => { sel.has(x) ? sel.delete(x) : sel.add(x); draw(); } }, `${dayName(x)} ${shortDate(x)}`))),
          h('button', { class: 'btn primary block', onclick: () => close([...sel]) }, 'Copier'));
        draw();
        return wrap;
      });
      for (const t of targets || []) await put(t);
    }
    navigate(`repas/semaine/${d}`);
  }

  async function copyLastWeek() {
    const prev = await loadPlans(addDays(from, -7), addDays(from, -1));
    if (!prev.length) return toast('La semaine dernière est vide');
    if (plans.length && !(await confirmSheet('Remplacer le plan de cette semaine par celui de la semaine dernière ?', { ok: 'Remplacer' }))) return;
    for (const p of plans) await repo.del('mealPlan', [p.date, p.moment]);
    const usual = await getUsual(); // un repas habituel plus récent n'est pas remplacé par l'ancien
    for (const { usual: _, ...p } of copyWeek(prev, addDays(from, -7), from)) if (!(p.date >= usual[p.moment]?.from)) await repo.put('mealPlan', p);
    toast('Semaine recopiée');
    navigate(`repas/semaine/${from}`);
  }

  async function clearWeek() {
    if (!plans.length || !(await confirmSheet('Vider le plan de cette semaine ?', { ok: 'Vider', danger: true }))) return;
    for (const p of plans) await putPlan(p.date, p.moment, []);
    navigate(`repas/semaine/${from}`);
  }
}
