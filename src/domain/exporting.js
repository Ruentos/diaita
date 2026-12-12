import { openDiaitaDb, SCHEMA, STORES } from '../db/db.js';
import { repo } from '../db/repo.js';
import { getProfile, loadRange } from '../state.js';
import { aggregate, adherence } from './periods.js';
import { deviations } from './meals.js';
import { durationMin, effectiveDistanceKm, CARDIO_KINDS } from './cardio.js';
import { bestSet } from './strength.js';
import { MEASURES } from './body.js';
import { shortDate, todayKey } from './dates.js';
import { fmt, fmtNum, fmtSigned, fmtDuration } from './num.js';

export const SCHEMA_VERSION = 1;

/** Toute la base, prête à être enregistrée en JSON. */
export async function exportAll() {
  const data = {};
  for (const s of STORES) data[s] = await repo.all(s);
  return { app: 'diaita', schema: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
}

const hasKey = (row, keyPath) => (Array.isArray(keyPath) ? keyPath : [keyPath])
  .every(k => row[k] != null && row[k] !== '');

/** Vérifie tout le fichier ; lève une erreur en français sans rien écrire. */
function validate(input) {
  let dump = input;
  if (typeof input === 'string') {
    try { dump = JSON.parse(input); } catch { throw new Error('Fichier illisible : ce n\'est pas une sauvegarde Diaita complète.'); }
  }
  if (!dump || typeof dump !== 'object' || dump.app !== 'diaita')
    throw new Error('Ce fichier n\'est pas une sauvegarde Diaita.');
  if (!(dump.schema >= 1 && dump.schema <= SCHEMA_VERSION))
    throw new Error('Sauvegarde faite avec une version plus récente de Diaita : mets l\'app à jour avant d\'importer.');
  if (!dump.data || typeof dump.data !== 'object') throw new Error('Fichier illisible : aucune donnée trouvée.');
  const missing = STORES.filter(s => !Array.isArray(dump.data[s]));
  if (missing.length) throw new Error(`Sauvegarde incomplète (il manque : ${missing.join(', ')}) : rien n'a été importé.`);
  for (const [store, rows] of Object.entries(dump.data)) {
    if (!SCHEMA[store]) throw new Error(`Fichier illisible : catégorie inconnue « ${store} ».`);
    if (!Array.isArray(rows)) throw new Error(`Fichier illisible : « ${store} » n'est pas une liste.`);
    const bad = rows.findIndex(r => !r || typeof r !== 'object' || !hasKey(r, SCHEMA[store].keyPath));
    if (bad >= 0) throw new Error(`Fichier illisible : élément n° ${bad + 1} de « ${store} » incomplet.`);
  }
  return dump;
}

/** Remplace toute la base par la sauvegarde, en une seule transaction (tout ou rien). */
export async function importAll(input) {
  const dump = validate(input);
  const db = await openDiaitaDb();
  const tx = db.transaction(STORES, 'readwrite');
  try {
    for (const s of STORES) {
      const st = tx.objectStore(s);
      await st.clear();
      for (const row of dump.data[s] || []) await st.put(row);
    }
    await tx.done;
  } catch (e) {
    try { tx.abort(); } catch { /* déjà terminée */ }
    throw new Error('Import interrompu, rien n\'a été modifié : ' + (e?.message || e));
  }
}

/** CSV pour Excel français : « ; », décimales à la virgule, BOM UTF-8. columns : ['clé'] ou [{key, label}]. */
export function toCSV(rows, columns) {
  const cols = columns.map(c => (typeof c === 'string' ? { key: c, label: c } : c));
  const cell = v => {
    if (v == null) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : '';
    const s = String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.map(c => cell(c.label)).join(';'), ...rows.map(r => cols.map(c => cell(r[c.key])).join(';'))].join('\n');
}

/* ---------- Bilan texte pour Claude ---------- */

const pl = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const set = s => `${fmtNum(s.kg, 2)} kg × ${s.reps}`;

/** Bilan Markdown d'une période, à coller dans une conversation avec Claude. */
export async function claudeSummary(range) {
  const profile = await getProfile();
  const days = await loadRange(range.from, range.to);
  const all = k => days.flatMap(d => d[k]);
  const workouts = all('workouts');
  const cardio = all('cardioLogs');
  const mealLogs = all('mealLogs');
  const steps = days.filter(d => d.steps != null).map(d => ({ date: d.date, count: d.steps }));
  const ad = adherence({ range, profile: profile || {}, workouts, cardioLogs: cardio, steps, stepCfg: profile?.stepsCfg, mealLogs });
  const out = [];
  const p = (...l) => out.push(...l);

  p(`# Bilan Diaita — du ${shortDate(range.from)} au ${shortDate(range.to)} ${range.to.slice(0, 4)}`, '');
  if (profile) {
    const age = profile.birthYear ? `${+range.to.slice(0, 4) - profile.birthYear} ans, ` : '';
    p(`Profil : ${profile.sex === 'f' ? 'femme' : profile.sex === 'h' ? 'homme' : '—'}, ${age}${profile.heightCm ?? '—'} cm · déficit visé ${fmt(profile.deficit)} kcal/jour · objectifs : ${profile.sessionsPerWeek} séances et ${profile.cardioMinPerWeek} min de cardio par semaine.`, '');
  }

  p('## Renforcement');
  const done = workouts.filter(w => w.status === 'done').sort((a, b) => (a.date < b.date ? -1 : 1));
  p(`- Séances : ${ad.sessions.done} faite(s) / ${ad.sessions.target} prévue(s)${ad.sessions.skipped ? `, ${ad.sessions.skipped} sautée(s)` : ''}`);
  for (const w of done) {
    const ex = (w.items || []).map(i => {
      const ok = (i.done || []).filter(s => s.ok && s.reps > 0);
      return ok.length ? `${i.name} ${pl(ok.length, 'série')}, meilleure ${set(bestSet(ok))}` : null;
    }).filter(Boolean);
    const min = w.endedAt && w.startedAt ? ` (${fmtDuration((w.endedAt - w.startedAt) / 60000)})` : '';
    p(`- ${shortDate(w.date)} · ${w.sessionName}${min} : ${ex.join(' ; ') || 'aucune série validée'}`);
  }
  p('');

  p('## Cardio');
  const totMin = cardio.reduce((t, c) => t + durationMin(c.segments), 0);
  const totKm = cardio.reduce((t, c) => t + effectiveDistanceKm(c), 0);
  p(`- Cardio total : ${fmtDuration(totMin)} · ${fmtNum(totKm, 1)} km (objectif ${ad.cardioMin.target} min)`);
  for (const c of [...cardio].sort((a, b) => (a.date < b.date ? -1 : 1)))
    p(`- ${shortDate(c.date)} · ${CARDIO_KINDS[c.kind]?.label ?? 'Cardio'} ${fmtDuration(durationMin(c.segments))}${c.kind === 'hiit' ? '' : ` · ${fmtNum(effectiveDistanceKm(c), 1)} km`}`);
  p('');

  p('## Pas');
  if (steps.length) {
    p(`- Moyenne ${fmt(steps.reduce((t, s) => t + s.count, 0) / steps.length)} pas/jour sur ${pl(steps.length, 'jour')} noté(s) · objectif atteint ${pl(ad.stepsDaysHit, 'jour')}`);
    p(`- Détail : ${steps.map(s => `${shortDate(s.date)} ${fmt(s.count)}`).join(' · ')}`);
  } else p('- Aucun jour noté');
  p('');

  p('## Calories');
  const agg = aggregate(days.map(d => ({ date: d.date, consumed: d.consumed, spent: d.summary.spent, balance: d.summary.balance, base: d.summary.base })), { today: todayKey() });
  if (agg.daysWithData) {
    p(`- Moyennes sur ${pl(agg.daysWithData, 'jour')} complet(s) (hors aujourd'hui) : maintien de base ${fmt(agg.mean.base)} · consommé ${fmt(agg.mean.consumed)} · dépensé ≈ ${fmt(agg.mean.spent)} · bilan ${fmtSigned(agg.mean.balance)} kcal/jour`);
    p(`- Bilan cumulé ${fmtSigned(agg.sum.balance)} kcal (≈ ${fmtSigned(agg.sum.balance / 7700, 1)} kg en théorie)`);
  } else p('- Pas assez de données (repas notés + pesée)');
  p('');

  p('## Repas');
  const dev = deviations(mealLogs);
  p(`- Repas notés : ${mealLogs.length} · comme prévu ${ad.mealsConformRate == null ? '—' : Math.round(ad.mealsConformRate * 100) + ' %'}`);
  p(`- Écarts ${dev.ecarts} · ajouts ${dev.ajouts} · retraits ${dev.retraits} · remplacements ${dev.remplacements}`);
  for (const l of mealLogs.filter(l => l.status !== 'conforme' && (l.note || l.items?.length)))
    p(`- ${shortDate(l.date)} ${l.moment} (${l.status}) : ${(l.items || []).map(i => i.name).join(', ')}${l.note ? ` — « ${l.note} »` : ''}`);
  p('');

  p('## Poids');
  const weighIns = (await repo.all('weighIns')).sort((a, b) => (a.date < b.date ? -1 : 1));
  const inRange = weighIns.filter(w => w.date >= range.from && w.date <= range.to);
  const before = weighIns.filter(w => w.date < range.from).at(-1);
  if (inRange.length) {
    for (const w of inRange) p(`- ${shortDate(w.date)} : ${fmtNum(w.kg, 1)} kg`);
    const ref = before ?? (inRange.length > 1 ? inRange[0] : null);
    if (ref) p(`- Évolution : ${fmtSigned(inRange.at(-1).kg - ref.kg, 1)} kg depuis le ${shortDate(ref.date)}`);
  } else p(`- Pas de pesée sur la période${before ? ` (dernière : ${fmtNum(before.kg, 1)} kg le ${shortDate(before.date)})` : ''}`);
  p('');

  p('## Mensurations');
  const measures = (await repo.all('measures')).filter(m => m.date <= range.to).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-2);
  if (measures.length) for (const m of measures)
    p(`- ${shortDate(m.date)} : ${MEASURES.filter(x => m[x.key] != null).map(x => `${x.label.toLowerCase()} ${fmtNum(m[x.key], 1)} cm`).join(' · ')}`);
  else p('- Aucune');

  return out.join('\n');
}
