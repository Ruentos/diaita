import { h } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';
import { spentDetail, cardioKcal, strengthKcal, strengthMinutes } from '../domain/calories.js';
import { CARDIO_KINDS } from '../domain/cardio.js';
import { fmtDuration } from '../domain/num.js';
import { card, progressBar } from '../ui/components.js';
import { repo, getMeta } from '../db/repo.js';
import { getProfile, getActiveProgram, loadDay } from '../state.js';
import { nextSession } from '../domain/rotation.js';
import { stepGoal } from '../domain/steps.js';
import { weighInDue, measuresDue } from '../domain/body.js';
import { adherence } from '../domain/periods.js';
import { nextMealToValidate } from '../domain/meals.js';
import { durationMin } from '../domain/cardio.js';
import { todayKey, weekRange, longDate, shortDate, daysBetween } from '../domain/dates.js';
import { fmt, fmtNum, fmtSigned } from '../domain/num.js';
import { navigate } from '../router.js';
import { estimateMinutes } from './programs.js';
import { openCardioSheet, openStepsSheet } from './cardio.js';
import { openWeighSheet, openMeasuresSheet } from './body.js';

const BACKUP_DAYS = 14;
const reload = () => navigate('accueil');

/** #/accueil */
export async function render(app) {
  const today = todayKey();
  const week = weekRange(today);
  const profile = await getProfile();
  const [active, workouts, draft, day, weekCardio, weighIns, measures, plans, backup] = await Promise.all([
    getActiveProgram(), repo.all('workouts'), getMeta('draft'), loadDay(today),
    repo.byDateRange('cardio', week.from, week.to), repo.all('weighIns'), repo.all('measures'),
    repo.byDateRange('mealPlan', today, today), getMeta('backup'),
  ]);
  const s = day.summary;

  app.append(h('div', { class: 'row', style: { alignItems: 'flex-start', marginBottom: '12px' } },
    h('div', {}, h('div', { class: 'small muted' }, longDate(today)), h('h1', { style: { margin: 0 } }, 'Aujourd\'hui')),
    h('button', { class: 'iconbtn', 'aria-label': 'Réglages', onclick: () => navigate('reglages') }, '⚙')));

  // Séance du jour
  const ad = adherence({ range: week, profile, workouts });
  const doneToday = workouts.find(w => w.date === today && w.status === 'done');
  const next = active ? nextSession(active, workouts) : null;
  if (draft) {
    app.append(card({ hero: true, label: 'Séance en cours' },
      h('div', { class: 'hero-title' }, draft.sessionName),
      h('button', { class: 'btn white block', onclick: () => navigate('seance') }, 'Reprendre')));
  } else if (doneToday) {
    app.append(card({ hero: true, label: 'Séance du jour' },
      h('div', { class: 'hero-title' }, `${doneToday.sessionName} ✓`),
      h('div', { class: 'muted small' }, `Faite · ${ad.sessions.done} / ${ad.sessions.target} cette semaine`),
      h('button', { class: 'btn white block', onclick: () => navigate(`seance-vue/${doneToday.id}`) }, 'Voir le résumé')));
  } else if (next) {
    const rest = ad.sessions.target > 0 && ad.sessions.done >= ad.sessions.target;
    app.append(card({ hero: true, label: rest ? 'Objectif de la semaine atteint' : 'Séance du jour' },
      h('div', { class: 'hero-title' }, rest ? 'Repos' : next.name),
      h('div', { class: 'muted small' }, rest
        ? `${ad.sessions.done} séances faites. Prochaine : ${next.name}`
        : `${next.items.length} éléments · ~${estimateMinutes(next)} min · ${ad.sessions.done} / ${ad.sessions.target} cette semaine`),
      h('button', { class: `btn ${rest ? 'ghost-white' : 'white'} block`, onclick: () => navigate(`seance/${active.id}/${next.id}`) },
        rest ? 'Faire quand même' : 'Commencer')));
  } else {
    app.append(card({ hero: true, label: 'Séance du jour' },
      h('div', { class: 'hero-title' }, 'Pas encore de programme'),
      h('button', { class: 'btn white block', onclick: () => navigate('seances') }, 'Créer un programme')));
  }

  // Calories
  const nextMeal = nextMealToValidate(profile.moments, plans, day.mealLogs);
  app.append(card({ label: 'Calories', onclick: () => navigate('repas') },
    h('div', { class: 'row', style: { alignItems: 'baseline' } },
      h('div', { class: 'big' }, fmt(s.consumed)),
      h('span', { class: 'muted small' }, s.target != null ? `/ ${fmt(s.target)} kcal` : 'kcal')),
    s.target != null ? progressBar(s.consumed, s.target) : null,
    s.complete
      ? h('div', { class: 'small muted', style: { marginTop: '6px' } },
        h('button', { class: 'linkbtn', onclick: e => { e.stopPropagation(); openSpentSheet(day, profile); } }, `Dépensé ≈ ${fmt(s.spent)} ›`),
        s.consumed > 0 ? [' · bilan ', h('b', { class: s.balance <= 0 ? 'good' : 'acc' }, fmtSigned(s.balance))] : ' · note tes repas pour le bilan')
      : h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Ajoute une pesée pour estimer ta dépense.'),
    nextMeal ? h('div', { class: 'small acc', style: { marginTop: '8px' } }, `Prochain repas à valider : ${nextMeal} ›`) : null));

  // Poids et pas
  const ws = [...weighIns].sort((a, b) => (a.date < b.date ? -1 : 1));
  const lastW = ws.at(-1), prevW = ws.at(-2);
  const goal = stepGoal(profile.stepsCfg, today);
  const tm = s.treadmillSteps;
  app.append(h('div', { class: 'grid2', style: { marginBottom: '12px' } },
    card({ label: 'Poids', onclick: () => navigate('corps') },
      h('div', { class: 'big' }, lastW ? fmtNum(lastW.kg, 1) : '—'),
      h('div', { class: 'small muted' }, lastW && prevW ? `${fmtSigned(lastW.kg - prevW.kg, 1)} kg` : lastW ? `le ${shortDate(lastW.date)}` : 'pas de pesée')),
    card({ label: 'Pas', onclick: async () => { if (await openStepsSheet({ date: today })) reload(); } },
      day.steps != null ? h('div', { class: 'big' }, fmt(day.steps)) : h('button', { class: 'btn small primary', style: { margin: '2px 0 6px' } }, 'Noter mes pas'),
      h('div', { class: 'small muted' }, `/ ${fmt(goal)}`),
      day.steps != null ? progressBar(day.steps, goal) : null,
      tm ? h('div', { class: 'small muted', style: { marginTop: '4px' } }, `dont ≈ ${fmt(tm)} en séance de cardio`) : null)));

  // Cardio de la semaine
  const cardioMin = Math.round(weekCardio.reduce((t, l) => t + durationMin(l.segments), 0));
  const cardioTarget = profile.cardioMinPerWeek || 0;
  app.append(card({},
    h('div', { class: 'row' }, h('div', { class: 'lab', style: { margin: 0 } }, 'Cardio semaine'),
      h('span', { class: 'small muted' }, `${cardioMin}${cardioTarget ? ` / ${cardioTarget}` : ''} min`)),
    cardioTarget ? progressBar(cardioMin, cardioTarget) : null,
    h('button', { class: 'btn small', style: { marginTop: '10px' }, onclick: async () => { if (await openCardioSheet({ date: today })) reload(); } }, '+ Cardio')));

  // Rappels
  const reminders = [];
  if (weighInDue(profile, weighIns, today))
    reminders.push(['Pesée de la semaine à faire', async () => { if (await openWeighSheet()) reload(); }]);
  if (weighIns.length && measuresDue(profile, measures, today))
    reminders.push(['Mensurations (toutes les 2 semaines)', async () => { if (await openMeasuresSheet()) reload(); }]);
  const hasData = weighIns.length || workouts.length;
  if (hasData && (!backup?.lastAt || daysBetween(backup.lastAt.slice(0, 10), today) > BACKUP_DAYS))
    reminders.push([backup?.lastAt ? `Dernière sauvegarde il y a plus de ${BACKUP_DAYS} jours` : 'Aucune sauvegarde de tes données', () => navigate('reglages')]);
  for (const [text, go] of reminders)
    app.append(h('button', { class: 'reminder', onclick: go }, h('span', {}, text), h('span', { class: 'acc' }, '›')));
}

/** Détail de la dépense du jour : d'où viennent les calories. */
async function openSpentSheet(day, profile) {
  const s = day.summary;
  const d = spentDetail(s, { steps: day.steps });
  if (!d) return;
  const kg = day.kg;
  const line = (label, kcal, ...sub) => h('div', { style: { padding: '10px 0', borderBottom: '1px solid var(--line)' } },
    h('div', { class: 'row' }, h('b', {}, label), h('b', { class: 'num' }, `${fmt(kcal)} kcal`)),
    ...sub.filter(Boolean).map(t => h('div', { class: 'small muted' }, t)));
  const [base, steps, cardio, strength] = d.lines;
  const factor = profile.advanced?.maintenanceFactor;
  const go = await openSheet(close => h('div', {},
    h('h2', {}, 'Dépensé aujourd’hui'),
    h('p', { class: 'small muted' }, 'Estimations, pas des mesures.'),
    line(base.label, base.kcal, `Ce que ton corps brûle sur la journée sans les pas ni le sport (âge, taille, poids ${fmtNum(kg, 1)} kg).`,
      factor && factor !== 1 ? `Corrigé × ${fmtNum(factor, 3)} par le recalibrage.` : null),
    line(steps.label, steps.kcal,
      day.steps == null ? 'Aucun pas noté aujourd’hui.'
        : s.treadmillSteps ? `${fmt(steps.countedSteps)} pas comptés = ${fmt(day.steps)} notés − ${fmt(s.treadmillSteps)} faits pendant le cardio (déjà comptés dans le cardio).`
          : `${fmt(day.steps)} pas notés.`),
    line(cardio.label, cardio.kcal, ...(day.cardioLogs.length
      ? day.cardioLogs.map(c => `${CARDIO_KINDS[c.kind]?.label ?? 'Cardio'} · ${fmtDuration(durationMin(c.segments))} · ${fmt(cardioKcal(c, kg))} kcal`)
      : ['Aucun cardio aujourd’hui.'])),
    line(strength.label, strength.kcal, ...((ws => ws.length
      ? ws.map(w => { const m = strengthMinutes(w, day.cardioLogs); return `${w.sessionName} · ${fmtDuration(m)} de muscu · ${fmt(strengthKcal({ minutes: m, kg, met: profile.advanced?.metStrength ?? 5 }))} kcal`; })
      : ['Aucune séance terminée aujourd’hui.'])(day.workouts.filter(w => w.status === 'done')))),
    h('div', { class: 'row', style: { padding: '12px 0 4px' } }, h('b', {}, 'Total'), h('b', { class: 'num' }, `≈ ${fmt(d.total)} kcal`)),
    day.steps == null ? h('button', { class: 'btn primary block', onclick: () => close('steps') }, 'Noter mes pas') : null,
    h('button', { class: 'btn ghost block', onclick: () => close() }, 'Fermer')));
  if (go === 'steps' && await openStepsSheet({ date: day.date })) reload();
}
