import { h } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';
import { spentDetail, cardioKcal, strengthKcal, strengthMinutes } from '../domain/calories.js';
import { CARDIO_KINDS, durationMin } from '../domain/cardio.js';
import { todayKey, dayName, shortDate } from '../domain/dates.js';
import { fmt, fmtNum, fmtDuration } from '../domain/num.js';
import { openStepsSheet } from './cardio.js';

/**
 * Détail de la dépense d'un jour (aujourd'hui ou passé) : d'où viennent les calories.
 * `day` vient de loadDay/loadRange. Renvoie true si des pas ont été notés (l'écran doit se recharger).
 */
export async function openSpentSheet(day, profile) {
  const s = day.summary;
  const d = spentDetail(s, { steps: day.steps });
  if (!d) return false;
  const isToday = day.date === todayKey();
  const when = isToday ? 'aujourd’hui' : 'ce jour-là';
  const kg = day.kg;
  const line = (label, kcal, ...sub) => h('div', { style: { padding: '10px 0', borderBottom: '1px solid var(--line)' } },
    h('div', { class: 'row' }, h('b', {}, label), h('b', { class: 'num' }, `${fmt(kcal)} kcal`)),
    ...sub.filter(Boolean).map(t => h('div', { class: 'small muted' }, t)));
  const [base, steps, cardio, strength] = d.lines;
  const factor = profile.advanced?.maintenanceFactor;
  const done = day.workouts.filter(w => w.status === 'done');
  const go = await openSheet(close => h('div', {},
    h('h2', {}, isToday ? 'Dépensé aujourd’hui' : `Dépensé le ${dayName(day.date)} ${shortDate(day.date)}`),
    h('p', { class: 'small muted' }, 'Estimations, pas des mesures.'),
    line(base.label, base.kcal, `Ce que ton corps brûle sur la journée sans les pas ni le sport (âge, taille, poids ${fmtNum(kg, 1)} kg).`,
      factor && factor !== 1 ? `Corrigé × ${fmtNum(factor, 3)} par le recalibrage.` : null),
    line(steps.label, steps.kcal,
      day.steps == null ? `Aucun pas noté ${when}.`
        : s.treadmillSteps ? `${fmt(steps.countedSteps)} pas comptés = ${fmt(day.steps)} notés − ${fmt(s.treadmillSteps)} faits pendant le cardio (déjà comptés dans le cardio).`
          : `${fmt(day.steps)} pas notés.`),
    line(cardio.label, cardio.kcal, ...(day.cardioLogs.length
      ? day.cardioLogs.map(c => `${CARDIO_KINDS[c.kind]?.label ?? 'Cardio'} · ${fmtDuration(durationMin(c.segments))} · ${fmt(cardioKcal(c, kg))} kcal`)
      : [`Aucun cardio ${when}.`])),
    line(strength.label, strength.kcal, ...(done.length
      ? done.map(w => { const m = strengthMinutes(w, day.cardioLogs); return `${w.sessionName} · ${fmtDuration(m)} de muscu · ${fmt(strengthKcal({ minutes: m, kg, met: profile.advanced?.metStrength ?? 5 }))} kcal`; })
      : [`Aucune séance terminée ${when}.`])),
    h('div', { class: 'row', style: { padding: '12px 0 4px' } }, h('b', {}, 'Total'), h('b', { class: 'num' }, `≈ ${fmt(d.total)} kcal`)),
    day.steps == null ? h('button', { class: 'btn primary block', onclick: () => close('steps') }, 'Noter mes pas') : null,
    h('button', { class: 'btn ghost block', onclick: () => close() }, 'Fermer')));
  return go === 'steps' ? !!(await openStepsSheet({ date: day.date })) : false;
}
