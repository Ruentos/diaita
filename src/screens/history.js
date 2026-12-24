// Suivi muscu : historique des séances et progression par exercice.
import { h } from '../ui/dom.js';
import { card, chips, emptyState } from '../ui/components.js';
import { openSheet } from '../ui/sheet.js';
import { lineChart } from '../ui/chart.js';
import { exerciseHistory, workoutProgress, progression, recordsFor, setsSummary, volume, order } from '../domain/strength.js';
import { workoutMinutes } from '../domain/calories.js';
import { parseKey, dayName, shortDate } from '../domain/dates.js';
import { fmt, fmtNum, fmtSigned, fmtDuration } from '../domain/num.js';
import { navigate } from '../router.js';

const monthOf = key => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(parseKey(key));
const okSets = w => (w.items || []).flatMap(i => (i.done || []).filter(s => s.ok));

/** « +2,5 kg », « −2 reps » ou « = », coloré. */
export function diffBadge(d) {
  const text = [d.kg ? `${fmtSigned(d.kg, 2)} kg` : null, d.reps ? `${fmtSigned(d.reps)} rep${Math.abs(d.reps) > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ') || '= stable';
  return h('span', { class: `badge ${d.trend === 'up' ? 'ok' : d.trend === 'down' ? 'bad' : ''}`, style: { whiteSpace: 'nowrap' } }, text);
}

/** Historique complet, filtrable par séance type. */
export function renderHistory(app, workouts, filter = null) {
  const hist = workouts.filter(w => w.status).sort(order).reverse();
  if (!hist.length) return app.append(emptyState('Tes séances terminées apparaîtront ici.'));
  const names = new Map(); // nom le plus récent de chaque séance type
  for (const w of hist) if (!names.has(w.sessionId)) names.set(w.sessionId, w.sessionName);
  const sel = names.has(filter) ? filter : null;
  if (names.size > 1) {
    app.append(chips({ options: [{ value: null, label: 'Toutes' }, ...[...names].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'fr'))],
      value: sel, onChange: v => navigate(v ? `seances/historique/${v}` : 'seances/historique') }));
  }
  let month = null, ul = null;
  for (const w of hist.filter(x => !sel || x.sessionId === sel)) {
    const m = monthOf(w.date);
    if (m !== month) { month = m; ul = h('ul', { class: 'list' }); app.append(h('h2', {}, m[0].toUpperCase() + m.slice(1)), ul); }
    ul.append(row(w, workouts));
  }
}

function row(w, workouts) {
  const done = w.status === 'done';
  const p = done ? workoutProgress(w, workouts) : null;
  const exos = (w.items || []).filter(i => (i.done || []).some(s => s.ok));
  const vol = volume(okSets(w));
  return h('li', { onclick: () => navigate(`seance-vue/${w.id}`) },
    h('div', { class: 'grow' }, h('b', {}, w.sessionName), h('span', { class: 'muted' }, ` · ${dayName(w.date)} ${shortDate(w.date)}`),
      done ? h('div', { class: 'small muted' }, [`${exos.length} exo${exos.length > 1 ? 's' : ''}`, fmtDuration(workoutMinutes(w)), vol ? `${fmt(vol)} kg soulevés` : null].filter(Boolean).join(' · ')) : null),
    !done ? h('span', { class: 'badge bad' }, 'sautée') : null,
    p?.up ? h('span', { class: 'badge ok' }, `↑ ${p.up}`) : null,
    p?.down ? h('span', { class: 'badge bad' }, `↓ ${p.down}`) : null,
    h('span', { class: 'acc' }, '›'));
}

/** Liste des exercices déjà faits, avec la dernière perf et son évolution. */
export function renderExercises(app, workouts) {
  const names = new Map();
  for (const w of workouts.filter(x => x.status === 'done').sort(order)) for (const i of w.items || []) if (i.done?.some(s => s.ok)) names.set(i.exerciseId, i.name);
  if (!names.size) return app.append(emptyState('Termine une séance pour suivre ta progression exercice par exercice.'));
  app.append(h('ul', { class: 'list' }, [...names].sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([id, name]) => {
    const last = exerciseHistory(id, workouts)[0];
    if (!last) return null;
    return h('li', { onclick: () => openExerciseSheet(id, name, workouts) },
      h('div', { class: 'grow' }, h('b', {}, name), h('div', { class: 'small muted' }, `${shortDate(last.workout.date)} : ${setsSummary(last.sets)}`)),
      last.diff ? diffBadge(last.diff) : null, h('span', { class: 'acc' }, '›'));
  })));
}

/** Progression d'un exercice : courbe, records et toutes les séances. S'ouvre aussi pendant une séance. */
export function openExerciseSheet(id, name, workouts) {
  const hist = exerciseHistory(id, workouts);
  const r = recordsFor(id, workouts);
  const pts = progression(id, workouts);
  const loaded = r.maxKg > 0;
  return openSheet(close => h('div', {},
    h('h2', {}, name),
    !hist.length ? emptyState('Pas encore de série validée.') : [
      loaded ? card({ label: 'Charge max par séance (kg)' },
        lineChart({ points: pts.map(p => ({ x: p.date, y: p.maxKg })), decimals: 1, unit: 'kg' }),
        h('div', { class: 'small muted' }, `Record ${fmtNum(r.maxKg, 2)} kg · meilleure série ${fmtNum(r.bestSet.kg, 2)} kg × ${r.bestSet.reps} · 1RM estimé ${fmtNum(r.best1RM, 1)} kg`)) : null,
      h('ul', { class: 'list' }, hist.map(x => h('li', {},
        h('div', { class: 'grow' }, h('b', { class: 'num' }, setsSummary(x.sets)), h('div', { class: 'small muted' }, `${shortDate(x.workout.date)} · ${x.workout.sessionName}`)),
        x.diff ? diffBadge(x.diff) : null)))],
    h('button', { class: 'btn block', onclick: () => close() }, 'Fermer')));
}
