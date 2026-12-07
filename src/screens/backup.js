import { h, toast } from '../ui/dom.js';
import { card } from '../ui/components.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { repo, getMeta, setMeta } from '../db/repo.js';
import { exportAll, importAll, toCSV, claudeSummary } from '../domain/exporting.js';
import { durationMin, effectiveDistanceKm, CARDIO_KINDS } from '../domain/cardio.js';
import { todayKey, addDays, weekRange, monthRange, longDate } from '../domain/dates.js';
import { navigate } from '../router.js';

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportBackup() {
  const dump = await exportAll();
  download(`diaita-${todayKey()}.json`, JSON.stringify(dump), 'application/json');
  await setMeta('backup', { lastAt: todayKey() });
  toast('Sauvegarde téléchargée');
}

async function importBackup() {
  const input = h('input', { type: 'file', accept: 'application/json,.json' });
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!(await confirmSheet(`Remplacer toutes les données de l'app par celles de « ${file.name} » ? Ce qui n'est pas dans le fichier sera perdu.`, { ok: 'Remplacer', danger: true }))) return;
    try {
      await importAll(await file.text());
      toast('Données importées');
      navigate('accueil');
    } catch (e) {
      toast(e.message);
    }
  };
  input.click();
}

async function exportCSV() {
  const which = await openSheet(close => h('div', {},
    h('h2', {}, 'Export CSV'),
    h('p', { class: 'small muted' }, 'Pour Excel ou Google Sheets. Un fichier par type.'),
    ...[['seances', 'Séances (une ligne par série)'], ['cardio', 'Cardio'], ['repas', 'Repas'], ['poids', 'Poids et mensurations']]
      .map(([v, label]) => h('button', { class: 'btn block', onclick: () => close(v) }, label))));
  if (!which) return;
  const day = todayKey();
  if (which === 'seances') {
    const rows = (await repo.all('workouts')).filter(w => w.status === 'done').flatMap(w => (w.items || []).flatMap(i =>
      (i.done || []).filter(s => s.ok).map((s, k) => ({ date: w.date, seance: w.sessionName, exercice: i.name, serie: k + 1, kg: s.kg, reps: s.reps }))));
    download(`diaita-seances-${day}.csv`, toCSV(rows, ['date', 'seance', 'exercice', 'serie', 'kg', 'reps']), 'text/csv');
  } else if (which === 'cardio') {
    const rows = (await repo.all('cardio')).map(c => ({ date: c.date, type: CARDIO_KINDS[c.kind]?.label ?? c.kind,
      minutes: Math.round(durationMin(c.segments)), km: Math.round(effectiveDistanceKm(c) * 100) / 100, note: c.note ?? '' }));
    download(`diaita-cardio-${day}.csv`, toCSV(rows, ['date', 'type', 'minutes', 'km', 'note']), 'text/csv');
  } else if (which === 'repas') {
    const rows = (await repo.all('mealLog')).map(l => ({ date: l.date, moment: l.moment, statut: l.status,
      plats: (l.items || []).map(i => i.name).join(', '), kcal: (l.items || []).reduce((t, i) => t + (+i.kcal || 0), 0), note: l.note ?? '' }));
    download(`diaita-repas-${day}.csv`, toCSV(rows, ['date', 'moment', 'statut', 'plats', 'kcal', 'note']), 'text/csv');
  } else {
    const w = await repo.all('weighIns');
    const m = await repo.all('measures');
    const dates = [...new Set([...w, ...m].map(r => r.date))].sort();
    const rows = dates.map(d => ({ date: d, kg: w.find(x => x.date === d)?.kg, ...(m.find(x => x.date === d) || {}) }));
    download(`diaita-corps-${day}.csv`, toCSV(rows, [{ key: 'date', label: 'date' }, { key: 'kg', label: 'kg' }, { key: 'waist', label: 'taille' },
      { key: 'hips', label: 'hanches' }, { key: 'chest', label: 'poitrine' }, { key: 'arm', label: 'bras' }, { key: 'thigh', label: 'cuisse' }]), 'text/csv');
  }
  toast('Fichier CSV téléchargé');
}

async function summaryForClaude() {
  const today = todayKey();
  const lastWeek = weekRange(addDays(weekRange(today).from, -1));
  const lastMonth = monthRange(addDays(monthRange(today).from, -1));
  const choice = await openSheet(close => h('div', {},
    h('h2', {}, 'Bilan pour Claude'),
    h('p', { class: 'small muted' }, 'Un texte récapitulatif copié dans le presse-papier, à coller dans une conversation avec Claude pour faire le point.'),
    h('button', { class: 'btn block', onclick: () => close(weekRange(today)) }, 'Cette semaine'),
    h('button', { class: 'btn block', onclick: () => close(lastWeek) }, 'Semaine dernière'),
    h('button', { class: 'btn block', onclick: () => close(monthRange(today)) }, 'Ce mois-ci'),
    h('button', { class: 'btn block', onclick: () => close(lastMonth) }, 'Mois dernier')));
  if (!choice) return;
  const range = { from: choice.from, to: choice.to < today ? choice.to : today };
  const text = await claudeSummary(range);
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch { /* repli : sélection manuelle */ }
  await openSheet(close => {
    const area = h('textarea', { readonly: true, rows: 14, style: { width: '100%', fontSize: '12px' } }, text);
    return h('div', {},
      h('h2', {}, copied ? 'Copié ✓' : 'Bilan prêt'),
      h('p', { class: 'small muted' }, copied ? 'Colle-le dans Claude.' : 'Appuie longuement dans le texte pour tout sélectionner, puis copie.'),
      area,
      h('button', { class: 'btn primary block', onclick: async () => {
        try { await navigator.clipboard.writeText(text); toast('Copié'); } catch { area.select(); }
      } }, 'Copier à nouveau'),
      h('button', { class: 'btn ghost block', onclick: () => close() }, 'Fermer'));
  });
}

/** Section « Sauvegarde » des réglages. */
export async function backupSection() {
  const last = (await getMeta('backup'))?.lastAt;
  return h('div', {},
    h('h2', {}, 'Sauvegarde'),
    h('p', { class: 'small muted' }, 'Tes données restent sur ce téléphone. Télécharge une sauvegarde de temps en temps (toutes les 2 semaines) et garde-la dans ton Drive : c\'est elle qui te protège si tu changes de téléphone ou vides le navigateur.'),
    card({}, h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Dernière sauvegarde'), h('b', {}, last ? longDate(last) : 'jamais'))),
    h('button', { class: 'btn primary block', onclick: async () => { await exportBackup(); navigate('reglages'); } }, 'Exporter la sauvegarde'),
    h('button', { class: 'btn block', onclick: importBackup }, 'Importer une sauvegarde'),
    h('button', { class: 'btn block', onclick: exportCSV }, 'Export CSV'),
    h('button', { class: 'btn block', onclick: summaryForClaude }, 'Bilan pour Claude'));
}
