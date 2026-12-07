import { h, toast, fill } from '../ui/dom.js';
import { card, numField, field, header, chips, emptyState } from '../ui/components.js';
import { openSheet } from '../ui/sheet.js';
import { lineChart } from '../ui/chart.js';
import { repo } from '../db/repo.js';
import { getProfile } from '../state.js';
import { weighInDue, measuresDue, bodyInsight, MEASURES } from '../domain/body.js';
import { todayKey, longDate, shortDate, daysBetween } from '../domain/dates.js';
import { fmtNum, fmtSigned } from '../domain/num.js';
import { navigate } from '../router.js';

const byDate = (a, b) => (a.date < b.date ? -1 : 1);
const TIP = 'Même endroit, même moment, à jeun, après être passé aux toilettes.';

/** Saisie (ou correction) d'une pesée. Renvoie true si quelque chose a changé. */
export async function openWeighSheet({ date = todayKey() } = {}) {
  let d = date;
  let kg = (await repo.get('weighIns', d))?.kg ?? null;
  const res = await openSheet(close => {
    const input = numField({ value: kg, decimals: 1, placeholder: '82,5', onChange: v => { kg = v; } });
    const dateInput = h('input', { type: 'date', value: d, max: todayKey() });
    dateInput.onchange = async () => {
      if (!dateInput.value) return;
      d = dateInput.value;
      kg = (await repo.get('weighIns', d))?.kg ?? null;
      input.value = kg == null ? '' : fmtNum(kg, 1);
    };
    setTimeout(() => input.focus(), 80);
    return h('div', {},
      h('h2', {}, 'Pesée'),
      h('p', { class: 'small muted' }, TIP),
      field('Date', dateInput), field('Poids (kg)', input),
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer'));
  });
  if (!res) return false;
  if (kg == null || kg <= 0) await repo.del('weighIns', d);
  else await repo.put('weighIns', { date: d, kg: Math.round(kg * 10) / 10 });
  toast('Pesée enregistrée');
  return true;
}

/** Saisie des mensurations : 5 champs facultatifs, en cm. */
export async function openMeasuresSheet({ date = todayKey() } = {}) {
  let d = date;
  let row = { ...((await repo.get('measures', d)) ?? {}) };
  const res = await openSheet(close => {
    const fields = h('div', {});
    const draw = () => fill(fields, MEASURES.map(m =>
      field(`${m.label} (cm)`, numField({ value: row[m.key] ?? null, decimals: 1, placeholder: 'facultatif', onChange: v => { row[m.key] = v; } }))));
    const dateInput = h('input', { type: 'date', value: d, max: todayKey() });
    dateInput.onchange = async () => {
      if (!dateInput.value) return;
      d = dateInput.value;
      row = { ...((await repo.get('measures', d)) ?? {}) };
      draw();
    };
    draw();
    return h('div', {},
      h('h2', {}, 'Mensurations'),
      h('p', { class: 'small muted' }, `${TIP} Mètre ruban à plat, sans serrer. Taille : au niveau du nombril. Bras et cuisse : côté droit, au plus large.`),
      field('Date', dateInput), fields,
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer'));
  });
  if (!res) return false;
  const clean = { date: d };
  for (const m of MEASURES) if (row[m.key] != null && row[m.key] > 0) clean[m.key] = Math.round(row[m.key] * 10) / 10;
  if (Object.keys(clean).length === 1) await repo.del('measures', d);
  else await repo.put('measures', clean);
  toast('Mensurations enregistrées');
  return true;
}

let chosenMeasure = 'waist';

/** #/corps */
export async function render(app) {
  const profile = await getProfile();
  const today = todayKey();
  const weighIns = (await repo.all('weighIns')).sort(byDate);
  const measures = (await repo.all('measures')).sort(byDate);
  const redraw = () => navigate('corps');

  app.append(header('Corps'));

  // Rappels
  const dueW = weighInDue(profile, weighIns, today);
  const dueM = measuresDue(profile, measures, today);
  app.append(h('div', { class: 'grid2', style: { marginBottom: '12px' } },
    h('button', { class: `btn ${dueW ? 'primary' : ''}`, onclick: async () => { if (await openWeighSheet()) redraw(); } }, dueW ? '+ Pesée du jour' : '+ Pesée'),
    h('button', { class: `btn ${dueM ? 'primary' : ''}`, onclick: async () => { if (await openMeasuresSheet()) redraw(); } }, dueM ? '+ Mensurations (à faire)' : '+ Mensurations')));

  // Lecture croisée
  const insight = bodyInsight(weighIns, measures, today);
  app.append(card({ label: 'Lecture sur 4 semaines', cls: `insight ${insight.kind}` },
    h('p', { style: { margin: 0 } }, insight.text),
    insight.kind === 'insufficient' ? null : h('p', { class: 'small muted', style: { margin: '6px 0 0' } },
      'Le poids seul bouge avec l\'eau et le sel : c\'est la tendance sur plusieurs semaines qui compte.')));

  // Poids
  const last = weighIns.at(-1);
  const first = weighIns[0];
  app.append(card({ label: 'Poids' },
    last
      ? h('div', { class: 'row', style: { alignItems: 'baseline' } },
        h('div', { class: 'big' }, fmtNum(last.kg, 1), h('span', { class: 'muted', style: { fontSize: '15px' } }, ' kg')),
        weighIns.length > 1 ? h('span', { class: 'muted small' }, `${fmtSigned(last.kg - first.kg, 1)} kg depuis le ${shortDate(first.date)}`) : null)
      : null,
    lineChart({ points: weighIns.map(w => ({ x: w.date, y: w.kg })), decimals: 1, unit: 'kg' })));

  // Mensurations
  const chart = h('div', {});
  const drawChart = () => {
    const m = MEASURES.find(x => x.key === chosenMeasure);
    const pts = measures.filter(r => r[chosenMeasure] != null).map(r => ({ x: r.date, y: r[chosenMeasure] }));
    const d = pts.length >= 2 ? pts.at(-1).y - pts[0].y : null;
    fill(chart,
      d != null ? h('div', { class: 'small muted' }, `${m.label} : ${fmtSigned(d, 1)} cm depuis le ${shortDate(pts[0].x)}`) : null,
      lineChart({ points: pts, decimals: 1, unit: 'cm' }));
  };
  drawChart();
  app.append(card({ label: 'Mensurations' },
    measures.length
      ? [chips({ options: MEASURES.map(m => ({ value: m.key, label: m.label.replace('Tour de taille', 'Taille') })), value: chosenMeasure,
        onChange: v => { chosenMeasure = v; drawChart(); } }), chart]
      : h('p', { class: 'small muted' }, 'Toutes les 2 semaines, le jour de la pesée. Le tour de taille est la mesure la plus parlante.')));

  // Historique
  const rows = [...new Set([...weighIns, ...measures].map(r => r.date))].sort().reverse().slice(0, 20);
  app.append(h('div', { class: 'lab', style: { margin: '18px 4px 8px' } }, 'Historique'));
  if (!rows.length) {
    app.append(emptyState('Aucune pesée pour l\'instant. Une par semaine suffit, le même jour.'));
    return;
  }
  for (const date of rows) {
    const w = weighIns.find(x => x.date === date);
    const m = measures.find(x => x.date === date);
    const desc = m ? MEASURES.filter(x => m[x.key] != null).map(x => `${x.label.replace('Tour de taille', 'taille').toLowerCase()} ${fmtNum(m[x.key], 1)}`).join(' · ') : '';
    app.append(h('div', { class: 'card row', style: { alignItems: 'center', padding: '10px 14px' } },
      h('div', { class: 'grow' },
        h('div', {}, h('b', {}, longDate(date)), daysBetween(date, today) === 0 ? h('span', { class: 'muted small' }, ' · aujourd\'hui') : null),
        desc ? h('div', { class: 'small muted' }, desc) : null),
      w ? h('b', { class: 'num' }, `${fmtNum(w.kg, 1)} kg`) : null,
      h('button', { class: 'iconbtn', 'aria-label': 'Modifier', onclick: async () => {
        const changed = w && !m ? await openWeighSheet({ date }) : m && !w ? await openMeasuresSheet({ date }) : await pickEdit(date);
        if (changed) redraw();
      } }, '✎')));
  }
}

async function pickEdit(date) {
  const which = await openSheet(close => h('div', {},
    h('h2', {}, longDate(date)),
    h('button', { class: 'btn block', onclick: () => close('w') }, 'Modifier la pesée'),
    h('button', { class: 'btn block', onclick: () => close('m') }, 'Modifier les mensurations')));
  if (which === 'w') return openWeighSheet({ date });
  if (which === 'm') return openMeasuresSheet({ date });
  return false;
}
