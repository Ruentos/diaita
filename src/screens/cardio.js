import { h, toast, fill } from '../ui/dom.js';
import { field, numField, segmented, chips } from '../ui/components.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { segmentsEditor } from '../ui/segmentsEditor.js';
import { repo } from '../db/repo.js';
import { getProfile, latestWeight, loadDay } from '../state.js';
import { CARDIO_KINDS, cardioChoices, durationMin, effectiveDistanceKm, paceMinPerKm, estimatedSteps } from '../domain/cardio.js';
import { cardioKcal, stepsKcal } from '../domain/calories.js';
import { stepGoal } from '../domain/steps.js';
import { uid, todayKey, shortDate } from '../domain/dates.js';
import { fmt, fmtNum, fmtKcal, fmtPace, fmtDuration } from '../domain/num.js';

const DEFAULT_SEGMENTS = {
  incline: [{ min: 40, kmh: 5, grade: 12 }],
  run: [{ min: 10, kmh: 7, grade: 0 }, { min: 30, kmh: 8, grade: 0 }],
  distance: [{ min: 60, kmh: 8, grade: 0 }],
};

/** Ajout (log absent) ou modification d'une sortie cardio libre. Renvoie true si enregistré. */
export async function openCardioSheet({ date = todayKey(), log = null } = {}) {
  const all = await repo.all('cardio');
  const lastOfKind = kind => all.filter(c => c.kind === kind).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const kg = (await latestWeight(date))?.kg;
  const c = log ? structuredClone(log) : { id: uid(), date, workoutId: null, kind: 'incline', indoor: true, planned: null,
    segments: structuredClone(lastOfKind('incline')?.segments ?? DEFAULT_SEGMENTS.incline), distanceKmOverride: null, targetKm: null, note: '' };

  const res = await openSheet(close => {
    const wrap = h('div', {});
    const live = h('div', { class: 'card', style: { marginTop: '12px' } });
    const updateLive = () => {
      const km = effectiveDistanceKm(c);
      const prev = c.kind === 'distance' ? all.filter(x => x.kind === 'distance' && x.id !== c.id).sort((a, b) => (a.date < b.date ? 1 : -1))[0] : null;
      fill(live,
        h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Durée'), h('b', {}, fmtDuration(durationMin(c.segments)))),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Distance'), h('b', {}, `${fmtNum(km, 2)} km`)),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Allure'), h('b', {}, fmtPace(paceMinPerKm(c)))),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Calories'), h('b', {}, fmtKcal(cardioKcal(c, kg), true))),
        c.kind === 'distance' && c.targetKm ? h('div', { class: `small ${km >= c.targetKm ? 'good' : 'warn'}` },
          km >= c.targetKm ? `Objectif de ${fmtNum(c.targetKm, 1)} km atteint` : `Encore ${fmtNum(c.targetKm - km, 2)} km pour l'objectif`) : null,
        prev ? h('div', { class: 'small muted' }, `Dernière séance distance (${shortDate(prev.date)}) : ${fmtNum(effectiveDistanceKm(prev), 2)} km en ${fmtDuration(durationMin(prev.segments))}, ${fmtPace(paceMinPerKm(prev))}`) : null);
    };
    const draw = () => {
      const dateInput = h('input', { type: 'date', value: c.date, max: todayKey() });
      dateInput.onchange = () => { if (dateInput.value) c.date = dateInput.value; };
      fill(wrap,
        h('h2', {}, log ? 'Modifier le cardio' : 'Ajouter du cardio'),
        field('Date', dateInput),
        log ? null : h('div', { class: 'card small', style: { margin: '8px 0 12px' } },
          h('div', {}, 'Juste marché ? Pas besoin de cardio : note le total de pas de ton podomètre.'),
          h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: () => close('steps') }, 'Noter mes pas du jour')),
        chips({ options: cardioChoices(c.kind), value: c.kind, onChange: v => {
          c.kind = v; c.indoor = CARDIO_KINDS[v].indoor;
          if (!log) c.segments = structuredClone(lastOfKind(v)?.segments ?? DEFAULT_SEGMENTS[v]);
          draw();
        } }),
        c.kind === 'run' || c.kind === 'distance'
          ? h('div', { style: { marginTop: '10px' } }, segmented({ options: [{ value: true, label: 'Tapis' }, { value: false, label: 'Dehors' }], value: c.indoor, onChange: v => { c.indoor = v; } }))
          : null,
        c.kind === 'distance' ? h('div', { style: { marginTop: '10px' } }, field('Objectif (km)', numField({ value: c.targetKm, decimals: 2, onChange: v => { c.targetKm = v; updateLive(); } }))) : null,
        h('div', { class: 'lab', style: { marginTop: '12px' } }, 'Segments : durée, vitesse, pente'),
        segmentsEditor({ segments: c.segments, kg, onChange: v => { c.segments = v; updateLive(); } }),
        h('div', { style: { marginTop: '12px' } }, field('Distance réelle (km, facultatif : celle de la machine ou de la montre)',
          numField({ value: c.distanceKmOverride, decimals: 2, onChange: v => { c.distanceKmOverride = v; updateLive(); } }))),
        live,
        h('button', { class: 'btn primary block', onclick: () => close('save') }, 'Enregistrer'),
        log ? h('button', { class: 'btn danger block', onclick: () => close('delete') }, 'Supprimer') : null);
      updateLive();
    };
    draw();
    return wrap;
  });

  if (res === 'steps') return openStepsSheet({ date: c.date });
  if (res === 'save') {
    await repo.put('cardio', c);
    toast('Cardio enregistré');
    return true;
  }
  if (res === 'delete' && await confirmSheet('Supprimer cette sortie cardio ?', { ok: 'Supprimer', danger: true })) {
    await repo.del('cardio', c.id);
    return true;
  }
  return false;
}

/** Saisie du total de pas d'un jour. */
export async function openStepsSheet({ date = todayKey() } = {}) {
  const profile = await getProfile();
  let d = date;
  let count = (await repo.get('steps', d))?.count ?? null;

  const res = await openSheet(close => {
    const wrap = h('div', {});
    const info = h('div', { class: 'card', style: { marginTop: '12px' } });
    const updateInfo = async () => {
      const day = await loadDay(d);
      const goal = stepGoal(profile.stepsCfg, d);
      const tm = day.summary.treadmillSteps;
      fill(info,
        h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Objectif du jour'), h('b', {}, fmt(goal))),
        tm ? h('div', { class: 'row small' }, h('span', { class: 'muted' }, 'Pas des séances de cardio (retirés)'), h('span', {}, '− ' + fmt(tm))) : null,
        h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Calories des pas'),
          h('b', {}, fmtKcal(stepsKcal({ steps: count, treadmillSteps: tm, kg: day.kg, heightCm: profile.heightCm,
            factor: profile.advanced.strideFactor }), true))));
    };
    const dateInput = h('input', { type: 'date', value: d, max: todayKey() });
    const input = numField({ value: count, decimals: 0, placeholder: '10 000', onChange: v => { count = v; updateInfo(); } });
    dateInput.onchange = async () => {
      if (!dateInput.value) return;
      d = dateInput.value;
      count = (await repo.get('steps', d))?.count ?? null;
      input.value = count == null ? '' : fmt(count);
      updateInfo();
    };
    wrap.append(h('h2', {}, 'Pas du jour'),
      h('p', { class: 'small muted' }, 'Le total du jour affiché par ton podomètre (Santé, Google Fit…), marche comprise. Les pas de tes séances de cardio notées sont retirés automatiquement : ils sont déjà comptés dans le cardio.'),
      field('Date', dateInput), field('Nombre de pas', input), info,
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer'));
    updateInfo();
    setTimeout(() => input.focus(), 80);
    return wrap;
  });
  if (!res) return false;
  if (count == null) await repo.del('steps', d);
  else await repo.put('steps', { date: d, count: Math.round(count) });
  toast('Pas enregistrés');
  return true;
}

/** Ligne de liste pour une sortie cardio. */
export function cardioRow(c, kg, onOpen) {
  return h('li', { onclick: onOpen },
    h('div', { class: 'grow' }, h('b', {}, CARDIO_KINDS[c.kind]?.label ?? 'Cardio'),
      h('div', { class: 'small muted' }, `${shortDate(c.date)} · ${fmtDuration(durationMin(c.segments))} · ${fmtNum(effectiveDistanceKm(c), 2)} km`)),
    h('span', { class: 'small muted' }, fmtKcal(cardioKcal(c, kg), true)));
}

export { estimatedSteps };
