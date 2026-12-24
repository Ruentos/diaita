// Séances types : noms uniques, et réparation des séances faites rangées sous le mauvais nom.
import { repo, getMeta, setMeta } from './db/repo.js';
import { uid } from './domain/dates.js';
import { order } from './domain/strength.js';

/** Premier « Séance X » libre (A, B… Z, puis AA). */
export function nextSessionName(names) {
  const taken = new Set([...names].map(n => n.trim().toLowerCase()));
  for (let i = 0; ; i++) {
    const letter = (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
    if (!taken.has(`séance ${letter}`.toLowerCase())) return `Séance ${letter}`;
  }
}

const doneIds = w => new Set((w.items || []).filter(i => (i.done || []).some(s => s.ok)).map(i => i.exerciseId));
const templateIds = s => new Set((s?.items || []).filter(i => i.type !== 'cardio').map(i => i.exerciseId));

/** Part d'exercices communs (0 à 1). */
function overlap(a, b) {
  const common = [...a].filter(x => b.has(x)).length;
  return common / (a.size + b.size - common || 1);
}
const SAME = 1 / 3; // au moins un tiers d'exercices en commun : c'est la même séance

/**
 * Séances faites qui portent le même nom sans avoir les mêmes exercices.
 * Renvoie [{ key, name, workouts, sessionId, kind }] : `workouts` est le groupe à renommer.
 * kind 'split' : même modèle, exercices différents ; 'rename' : deux modèles au même nom.
 */
export function namingIssues(workouts, programs) {
  const done = workouts.filter(w => w.status === 'done' && doneIds(w).size).sort(order);
  const templates = new Map(programs.flatMap(p => p.sessions.map(s => [s.id, s])));
  const issues = [];
  const owner = new Map(); // nom -> premier sessionId qui le porte
  for (const id of new Set(done.map(w => w.sessionId))) {
    const mine = done.filter(w => w.sessionId === id);
    const groups = [];
    for (const w of mine) {
      const g = groups.find(x => overlap(doneIds(x.at(-1)), doneIds(w)) >= SAME);
      if (g) g.push(w); else groups.push([w]);
    }
    // Le groupe le plus proche du modèle garde le nom (à égalité, le plus ancien).
    const score = g => overlap(doneIds(g.at(-1)), templateIds(templates.get(id)));
    const keep = groups.reduce((b, g) => (score(g) > score(b) ? g : b));
    for (const g of groups) if (g !== keep) issues.push({ key: `split:${g[0].id}`, kind: 'split', name: g[0].sessionName, sessionId: id, workouts: g });
    const name = (templates.get(id)?.name ?? mine.at(-1).sessionName).trim().toLowerCase();
    if (owner.has(name)) issues.push({ key: `rename:${id}`, kind: 'rename', name: mine.at(-1).sessionName, sessionId: id, workouts: keep });
    else owner.set(name, id);
  }
  return issues;
}

/** Problèmes de nom à proposer (hors ceux que l'utilisateur a choisi de laisser). */
export async function pendingIssues(workouts, programs) {
  const ignored = (await getMeta('namingIgnored')) || [];
  return namingIssues(workouts, programs).filter(i => !ignored.includes(i.key));
}
export const ignoreIssue = async key => setMeta('namingIgnored', [...((await getMeta('namingIgnored')) || []), key]);

const allNames = (workouts, programs) => [...programs.flatMap(p => p.sessions.map(s => s.name)), ...workouts.map(w => w.sessionName || '')];

/** Nom libre parmi les modèles et l'historique. */
export async function freeSessionName() {
  return nextSessionName(allNames(await repo.all('workouts'), await repo.all('programs')));
}

/** Range des séances faites sous une séance type existante. */
export async function assignWorkouts(list, program, session) {
  for (const w of list) await repo.put('workouts', { ...w, programId: program.id, sessionId: session.id, sessionName: session.name });
}

/** Crée une séance type dans le programme à partir de séances faites (exercices et charges de la plus récente), et les y range. */
export async function createTypeFrom(list, program, name) {
  const last = [...list].sort(order).at(-1);
  const items = last.items.filter(i => i.done.some(s => s.ok)).map(i => ({
    type: 'strength', exerciseId: i.exerciseId, name: i.name, sets: i.done.filter(s => s.ok).map(({ reps, kg }) => ({ reps, kg })),
    ...(i.restSec ? { restSec: i.restSec } : {}), ...(i.stepKg ? { stepKg: i.stepKg } : {}) }));
  const session = { id: uid(), name, items };
  await repo.put('programs', { ...program, sessions: [...program.sessions, session] });
  await assignWorkouts(list, program, session);
  return session;
}

/** Renomme une séance type partout : modèle, séances faites, séance en cours. */
export async function renameSession(sessionId, name) {
  for (const p of await repo.all('programs')) {
    const s = p.sessions.find(x => x.id === sessionId);
    if (s && s.name !== name) { s.name = name; await repo.put('programs', p); }
  }
  for (const w of await repo.all('workouts')) if (w.sessionId === sessionId && w.sessionName !== name) await repo.put('workouts', { ...w, sessionName: name });
  const draft = await getMeta('draft');
  if (draft?.sessionId === sessionId) await setMeta('draft', { ...draft, sessionName: name });
}

/** Aligne le nom des séances faites sur celui de leur modèle (modèle renommé autrefois). Renvoie les séances à jour. */
export async function syncNames(workouts, programs) {
  const names = new Map(programs.flatMap(p => p.sessions.map(s => [s.id, s.name])));
  return Promise.all(workouts.map(async w => {
    const name = names.get(w.sessionId);
    return name && name !== w.sessionName ? repo.put('workouts', { ...w, sessionName: name }) : w;
  }));
}

/** Corrige un problème de nom. Renvoie le nouveau nom. */
export async function fixIssue(issue, fallbackProgram) {
  const name = await freeSessionName();
  if (issue.kind === 'rename') { await renameSession(issue.sessionId, name); return name; }
  const program = (await repo.get('programs', issue.workouts[0].programId)) || fallbackProgram;
  if (!program) return null;
  // Un autre modèle du programme correspond déjà à ces exercices : on y range les séances.
  const match = program.sessions.find(s => s.id !== issue.sessionId && overlap(templateIds(s), doneIds(issue.workouts.at(-1))) >= SAME);
  if (match) { await assignWorkouts(issue.workouts, program, match); return match.name; }
  return (await createTypeFrom(issue.workouts, program, name)).name;
}
