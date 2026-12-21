import { h, toast } from '../ui/dom.js';
import { card, segmented, header, progressBar, emptyState, field } from '../ui/components.js';
import { lineChart, barChart } from '../ui/chart.js';
import { repo } from '../db/repo.js';
import { getProfile, saveProfile, loadRange, allExercises } from '../state.js';
import { aggregate, adherence, isCompleteDay } from '../domain/periods.js';
import { deviations, proteinGoal } from '../domain/meals.js';
import { recordsFor, progression } from '../domain/strength.js';
import { recalibrate, nextMaintenanceFactor } from '../domain/recalibrate.js';
import { todayKey, addDays, weekRange, monthRange, shortDate, parseKey, dayName } from '../domain/dates.js';
import { fmt, fmtNum, fmtSigned } from '../domain/num.js';
import { navigate } from '../router.js';
import { openSpentSheet } from './spent.js';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const KCAL_PER_KG = 7700;
let chosenExercise = null;

const line = (label, value, cls = '') =>
  h('div', { class: 'row', style: { padding: '3px 0' } }, h('span', { class: 'muted' }, label), h('b', { class: `num ${cls}` }, value));

/** #/stats[/semaine|mois][/date] */
export async function render(app, [mode = 'semaine', dateParam]) {
  const today = todayKey();
  const anchor = dateParam || today;
  const range = mode === 'mois' ? monthRange(anchor) : weekRange(anchor);
  const upTo = range.to < today ? range.to : today;
  const profile = await getProfile();

  const prev = mode === 'mois' ? addDays(range.from, -1) : addDays(range.from, -7);
  const next = addDays(range.to, 1);
  const d0 = parseKey(range.from);
  const title = mode === 'mois' ? `${MONTHS[d0.getMonth()]} ${d0.getFullYear()}` : `Semaine du ${shortDate(range.from)}`;

  app.append(header('Stats'),
    segmented({ options: [{ value: 'semaine', label: 'Semaine' }, { value: 'mois', label: 'Mois' }], value: mode,
      onChange: v => navigate(`stats/${v}/${anchor}`) }),
    h('div', { class: 'row', style: { alignItems: 'center', margin: '10px 0' } },
      h('button', { class: 'iconbtn', onclick: () => navigate(`stats/${mode}/${prev}`) }, '‹'),
      h('b', {}, title),
      h('button', { class: 'iconbtn', disabled: next > today, onclick: () => navigate(`stats/${mode}/${next}`) }, '›')));

  if (range.from > today) return;
  const days = await loadRange(range.from, upTo);
  const rows = days.map(d => ({ date: d.date, consumed: d.consumed, spent: d.summary.spent, balance: d.summary.balance, base: d.summary.base }));
  const agg = aggregate(rows, { today });
  const protDays = days.filter((d, i) => isCompleteDay(rows[i], today));

  // Calories
  if (agg.daysWithData) {
    const kgEq = agg.sum.balance / KCAL_PER_KG;
    app.append(card({ label: `Calories · ${agg.daysWithData} jour${agg.daysWithData > 1 ? 's' : ''} complet${agg.daysWithData > 1 ? 's' : ''}` },
      h('div', { class: 'small muted', style: { marginBottom: '6px' } }, 'Moyennes par jour'),
      line('Maintien de base', `${fmt(agg.mean.base)} kcal`),
      line('Consommé', `${fmt(agg.mean.consumed)} kcal`),
      line('Dépensé', `≈ ${fmt(agg.mean.spent)} kcal`),
      line('Bilan', `${fmtSigned(agg.mean.balance)} kcal`, agg.mean.balance <= 0 ? 'good' : 'acc'),
      h('div', { style: { borderTop: '1px solid var(--line)', margin: '8px 0', paddingTop: '8px' } },
        line('Bilan cumulé', `${fmtSigned(agg.sum.balance)} kcal`),
        h('div', { class: 'small muted' }, `soit environ ${fmtSigned(kgEq, 1)} kg de gras en théorie`)),
      barChart({ bars: days.map((d, i) => ({
        label: mode === 'mois' ? (parseKey(d.date).getDate() % 5 === 1 ? String(parseKey(d.date).getDate()) : '') : 'LMMJVSD'[(parseKey(d.date).getDay() + 6) % 7],
        value: isCompleteDay(rows[i], today) ? rows[i].balance : 0 })) }),
      h('div', { class: 'small muted' }, 'Barres vertes : déficit · corail : excédent. Ne comptent ni aujourd\'hui (en cours) ni les jours aux repas incomplets.')));
  } else {
    app.append(card({ label: 'Calories' }, h('p', { class: 'muted small', style: { margin: 0 } },
      'Aucun jour complet sur la période : il faut une journée terminée, ses repas notés et une pesée.')));
  }

  // Protéines : jours terminés aux repas notés
  if (protDays.length) {
    const goal = proteinGoal(profile);
    const mean = protDays.reduce((t, d) => t + d.protein.grams, 0) / protDays.length;
    const hit = protDays.filter(d => d.protein.grams >= goal.min).length;
    app.append(card({ label: 'Protéines' },
      line('Moyenne', `${fmt(mean)} g/jour`, mean >= goal.min ? 'good' : ''),
      line('Jours dans l’objectif', `${hit} / ${protDays.length}`),
      h('div', { class: 'small muted' }, `Objectif ${goal.min}–${goal.max} g par jour. Mêmes jours que le bilan calorique.`)));
  }

  // Jour par jour : chaque jour ouvre le détail de sa dépense.
  const withSpent = days.filter(d => d.summary.complete).reverse();
  if (withSpent.length) {
    app.append(card({ label: 'Jour par jour' },
      h('div', { class: 'small muted', style: { marginBottom: '4px' } }, 'Touche un jour pour voir le détail de sa dépense.'),
      withSpent.map(d => {
        const s = d.summary;
        return h('button', { class: 'dayrow', onclick: async () => { if (await openSpentSheet(d, profile)) navigate(`stats/${mode}/${anchor}`); } },
          h('span', {}, `${dayName(d.date)} ${shortDate(d.date)}`, d.date === today ? h('span', { class: 'muted small' }, ' · en cours') : null),
          h('span', { class: 'num small' }, `≈ ${fmt(s.spent)} kcal`,
            d.consumed > 0 ? [' · ', h('b', { class: s.balance <= 0 ? 'good' : 'acc' }, fmtSigned(s.balance))] : null,
            h('span', { class: 'acc' }, ' ›')));
      })));
  }

  // Adhérence
  const all = k => days.flatMap(d => d[k]);
  const steps = days.filter(d => d.steps != null).map(d => ({ date: d.date, count: d.steps }));
  const mealLogs = all('mealLogs');
  // Objectifs au prorata des jours écoulés : un mois en cours n'est pas jugé sur 31 jours.
  const ad = adherence({ range: { from: range.from, to: upTo }, profile, workouts: all('workouts'), cardioLogs: all('cardioLogs'), steps, stepCfg: profile.stepsCfg, mealLogs });
  const dev = deviations(mealLogs);
  app.append(card({ label: 'Régularité' },
    line('Séances', `${ad.sessions.done} / ${ad.sessions.target}${ad.sessions.skipped ? ` · ${ad.sessions.skipped} sautée${ad.sessions.skipped > 1 ? 's' : ''}` : ''}`),
    progressBar(ad.sessions.done, ad.sessions.target),
    line('Cardio', `${ad.cardioMin.done} / ${ad.cardioMin.target} min`),
    progressBar(ad.cardioMin.done, ad.cardioMin.target),
    line('Objectif de pas atteint', `${ad.stepsDaysHit} jour${ad.stepsDaysHit > 1 ? 's' : ''} sur ${ad.stepsDaysLogged} noté${ad.stepsDaysLogged > 1 ? 's' : ''}`),
    line('Repas comme prévu', ad.mealsConformRate == null ? '—' : `${Math.round(ad.mealsConformRate * 100)} %`),
    line('Écarts · ajouts · retraits · remplacements', `${dev.ecarts} · ${dev.ajouts} · ${dev.retraits} · ${dev.remplacements}`)));

  // Recalibrage (sur les 4 dernières semaines, quelle que soit la période affichée)
  await recalibrationCard(app, profile, today);

  // Progression par exercice (tout l'historique)
  const workouts = (await repo.all('workouts')).filter(w => w.status === 'done');
  const names = Object.fromEntries((await allExercises()).map(e => [e.id, e.name]));
  const used = [...new Set(workouts.flatMap(w => (w.items || []).filter(i => (i.done || []).some(s => s.ok)).map(i => i.exerciseId)))]
    .filter(id => names[id]).sort((a, b) => names[a].localeCompare(names[b], 'fr'));
  app.append(h('div', { class: 'lab', style: { margin: '18px 4px 8px' } }, 'Progression'));
  if (!used.length) {
    app.append(emptyState('Termine une séance de renforcement pour voir ta progression ici.'));
    return;
  }
  if (!used.includes(chosenExercise)) chosenExercise = used[0];
  const chart = h('div', {});
  const drawChart = () => {
    const pts = progression(chosenExercise, workouts);
    const r = recordsFor(chosenExercise, workouts);
    chart.replaceChildren(
      lineChart({ points: pts.map(p => ({ x: p.date, y: p.oneRM })), decimals: 1, unit: 'kg' }),
      h('div', { class: 'small muted' }, `1RM estimé (Epley). Record : ${fmtNum(r.best1RM, 1)} kg · charge max ${fmtNum(r.maxKg, 2)} kg` +
        (r.bestSet ? ` · meilleure série ${fmtNum(r.bestSet.kg, 2)} × ${r.bestSet.reps}` : '')));
  };
  const select = h('select', { onchange: e => { chosenExercise = e.target.value; drawChart(); } },
    used.map(id => h('option', { value: id, selected: id === chosenExercise }, names[id])));
  drawChart();
  app.append(card({}, field('Exercice', select), chart));

  app.append(h('div', { class: 'lab', style: { margin: '18px 4px 8px' } }, 'Records'));
  app.append(card({}, used.map(id => {
    const r = recordsFor(id, workouts);
    return h('div', { class: 'row', style: { padding: '6px 0', borderBottom: '1px solid var(--line)' } },
      h('span', {}, names[id]),
      h('span', { class: 'num small' }, r.bestSet ? `${fmtNum(r.bestSet.kg, 2)} kg × ${r.bestSet.reps} · 1RM ≈ ${fmtNum(r.best1RM, 1)}` : '—'));
  })));
}

async function recalibrationCard(app, profile, today) {
  const from = addDays(today, -27);
  const days = await loadRange(from, today);
  const weighIns = (await repo.byDateRange('weighIns', from, today));
  const res = recalibrate(days.map(d => ({ date: d.date, consumed: d.consumed, spent: d.summary.spent, base: d.summary.base })), weighIns, today);
  if (!res || res.baseFactor == null) return;
  const current = profile.advanced.maintenanceFactor || 1;
  const nextF = nextMaintenanceFactor(current, res.baseFactor);
  if (Math.abs(nextF - current) < 0.02) return; // écart négligeable : rien à proposer
  const delta = res.realTdee - res.loggedSpent;
  app.append(card({ label: 'Recalibrage', cls: 'insight' },
    h('p', { style: { margin: '0 0 6px' } }, `D'après ton poids et tes repas sur 4 semaines, ta dépense réelle semble être ≈ ${fmt(res.realTdee)} kcal/jour, `,
      `soit ${fmtSigned(delta)} kcal par rapport à l'estimation.`),
    h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, 'Appliquer corrige le maintien de base. Les bilans déjà affichés sont recalculés avec la nouvelle valeur. Retour en arrière possible dans les réglages (Correction du maintien).'),
    h('button', { class: 'btn primary block', onclick: async () => {
      await saveProfile({ advanced: { ...profile.advanced, maintenanceFactor: nextF } });
      toast('Maintien recalibré');
      navigate('stats');
    } }, 'Appliquer')));
}
