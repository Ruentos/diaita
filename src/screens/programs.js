import { h, toast } from '../ui/dom.js';
import { card, field, numField, header, emptyState, segmented, chips } from '../ui/components.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { segmentsEditor } from '../ui/segmentsEditor.js';
import { repo } from '../db/repo.js';
import { getPrograms, getActiveProgram, setActiveProgram, allExercises, latestWeight } from '../state.js';
import { uid, todayKey, shortDate } from '../domain/dates.js';
import { makeSets, setsSummary, order } from '../domain/strength.js';
import { nextSession } from '../domain/rotation.js';
import { durationMin, distanceKm, CARDIO_KINDS, cardioChoices } from '../domain/cardio.js';
import { fmtNum, fmtDuration } from '../domain/num.js';
import { navigate } from '../router.js';
import { openCardioSheet, cardioRow } from './cardio.js';
import { plannedItems } from '../workouts.js';
import { pendingIssues, syncNames, freeSessionName, renameSession } from '../sessionTypes.js';
import { issueCard } from './sessionFix.js';
import { renderHistory, renderExercises } from './history.js';

export function cardioItemSummary(it) {
  const k = CARDIO_KINDS[it.kind]?.label ?? 'Cardio';
  if (it.kind === 'distance' && it.targetKm) return `${k} · ${fmtNum(it.targetKm, 1)} km`;
  return `${k} · ${fmtDuration(durationMin(it.segments))} · ${fmtNum(distanceKm(it.segments), 1)} km`;
}

export function itemSummary(it) {
  return it.type === 'cardio' ? cardioItemSummary(it) : `${it.name} · ${setsSummary(it.sets)}`;
}

/** Durée estimée d'une séance type (minutes) : ~45 s par série + repos, + cardio. */
export function estimateMinutes(session) {
  return Math.round((session.items || []).reduce((t, it) => t + (it.type === 'cardio'
    ? durationMin(it.segments) || 30
    : it.sets.length * (0.75 + (it.restSec || 90) / 60)), 0));
}

/* ---------- Onglet Séances : s'entraîner, historique, exercices ---------- */
const TABS = [{ value: 'faire', label: 'S\'entraîner' }, { value: 'historique', label: 'Historique' }, { value: 'exercices', label: 'Exercices' }];

/** #/seances[/faire|historique|exercices][/idSéanceType] */
export async function render(app, [tab = 'faire', filter]) {
  const workouts = await syncNames(await repo.all('workouts'), await getPrograms());
  app.append(header('Séances'),
    segmented({ options: TABS, value: tab, onChange: v => navigate(v === 'faire' ? 'seances' : `seances/${v}`) }),
    h('div', { style: { height: '12px' } }));
  if (tab !== 'exercices') {
    const reload = () => navigate(tab === 'faire' ? 'seances' : 'seances/historique');
    for (const i of await pendingIssues(workouts, await getPrograms())) app.append(issueCard(i, reload));
  }
  if (tab === 'historique') return renderHistory(app, workouts, filter);
  if (tab === 'exercices') return renderExercises(app, workouts);

  const programs = await getPrograms();
  const active = await getActiveProgram();
  const next = active ? nextSession(active, workouts) : null;
  const draft = (await repo.get('meta', 'draft'))?.value;

  if (draft) {
    app.append(card({ hero: true, label: 'Séance en cours' }, h('div', { style: { fontWeight: 800, fontSize: '20px' } }, draft.sessionName),
      h('button', { class: 'btn white block', onclick: () => navigate('seance') }, 'Reprendre')));
  }

  if (!programs.length) {
    app.append(emptyState('Aucun programme pour l\'instant. Crée ton premier, par exemple Push / Pull / Legs.',
      h('button', { class: 'btn primary', onclick: () => newProgram() }, 'Créer un programme')));
  } else {
    app.append(h('h2', {}, active.name));
    if (!active.sessions.length) app.append(emptyState('Ce programme n\'a pas encore de séance.'));
    for (const s of active.sessions) app.append(sessionCard(s));
    app.append(h('button', { class: 'btn block', onclick: () => newSession(active) }, '+ Nouvelle séance'));
    app.append(h('div', { class: 'row', style: { alignItems: 'center', marginTop: '18px' } }, h('h2', { style: { margin: 0 } }, 'Programmes'),
      h('button', { class: 'btn small', onclick: () => newProgram() }, '+ Programme')));
    app.append(h('ul', { class: 'list' }, programs.map(p => h('li', { onclick: () => navigate(`programme/${p.id}`) },
      h('div', { class: 'grow' }, h('b', {}, p.name), h('div', { class: 'small muted' }, p.sessions.map(s => s.name).join(' → ') || 'Aucune séance')),
      active.id === p.id ? h('span', { class: 'badge ok' }, 'actif') : null, h('span', { class: 'acc' }, '✎')))));
  }

  /** Une séance type : ce qui sera pré-rempli, la dernière fois, et le bouton pour y aller. */
  function sessionCard(s) {
    const done = workouts.filter(w => w.status === 'done' && w.sessionId === s.id).sort(order);
    const last = done.at(-1);
    const isNext = next?.id === s.id;
    return card({ cls: isNext ? 'next' : '' },
      h('div', { class: 'row' }, h('b', { style: { fontSize: '18px' } }, s.name), isNext ? h('span', { class: 'badge bad' }, 'prochaine') : null),
      h('div', { class: 'small muted' }, last ? `Dernière fois le ${shortDate(last.date)} · pré-remplie avec tes derniers résultats` : 'Pas encore faite', estimateMinutes(s) ? ` · ~${estimateMinutes(s)} min` : null),
      h('div', { style: { margin: '8px 0' } },
        plannedItems(s, workouts).map(it => h('div', { class: 'row small' }, h('span', { class: 'muted' }, it.name), h('span', { class: 'num', style: { textAlign: 'right' } }, setsSummary(it.done)))),
        s.items.filter(it => it.type === 'cardio').map(it => h('div', { class: 'small muted' }, '🏃 ' + cardioItemSummary(it)))),
      h('div', { class: last ? 'grid2' : '' },
        h('button', { class: `btn ${isNext ? 'primary' : ''} ${last ? '' : 'block'}`, onclick: () => navigate(`seance/${active.id}/${s.id}`) }, draft?.sessionId === s.id ? 'Reprendre' : 'Commencer'),
        last ? h('button', { class: 'btn ghost', onclick: () => navigate(`seances/historique/${s.id}`) }, `Historique (${done.length})`) : null));
  }

  const freeCardio = (await repo.all('cardio')).filter(c => !c.workoutId).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 20);
  const kgNow = (await latestWeight(todayKey()))?.kg;
  app.append(h('div', { class: 'row', style: { alignItems: 'center', marginTop: '18px' } }, h('h2', { style: { margin: 0 } }, 'Cardio libre'),
    h('button', { class: 'btn small', onclick: async () => { if (await openCardioSheet()) navigate('seances'); } }, '+ Cardio')));
  if (freeCardio.length) {
    app.append(h('ul', { class: 'list' }, freeCardio.map(c => cardioRow(c, kgNow, async () => { if (await openCardioSheet({ log: c })) navigate('seances'); }))));
  } else app.append(h('p', { class: 'small muted' }, 'Marche en ville, footing un jour de repos… ajoute-les ici ou depuis l\'accueil.'));

  /** Autant de séances que voulu, au nom libre ; exercices choisis avant, ou ajoutés pendant la séance. */
  async function newSession(p) {
    const input = h('input', { value: await freeSessionName() });
    const go = await openSheet(close => h('div', {}, h('h2', {}, 'Nouvelle séance'),
      field('Nom (Jambes, Dos, Haut du corps…)', input),
      h('button', { class: 'btn primary block', onclick: () => close('modele') }, 'Choisir les exercices'),
      h('button', { class: 'btn block', onclick: () => close('seance') }, 'Commencer tout de suite'),
      h('p', { class: 'small muted' }, '« Commencer tout de suite » : tu ajoutes les exercices au fur et à mesure, ils seront pré-remplis la prochaine fois.')));
    if (!go) return;
    const s = { id: uid(), name: input.value.trim() || await freeSessionName(), items: [] };
    p.sessions.push(s);
    await repo.put('programs', p);
    navigate(`${go}/${p.id}/${s.id}`);
  }

  async function newProgram() {
    const name = await openSheet(close => {
      const input = h('input', { placeholder: 'Push / Pull / Legs' });
      setTimeout(() => input.focus(), 50);
      return h('div', {}, h('h2', {}, 'Nouveau programme'), field('Nom', input),
        h('button', { class: 'btn primary block', onclick: () => close(input.value.trim() || 'Mon programme') }, 'Créer'));
    });
    if (!name) return;
    const p = { id: uid(), name, sessions: [], createdAt: Date.now() };
    await repo.put('programs', p);
    if (!active) await setActiveProgram(p.id);
    navigate(`programme/${p.id}`);
  }
}

/* ---------- Programme : liste des séances types ---------- */
export async function renderProgram(app, [id]) {
  const p = await repo.get('programs', id);
  if (!p) return navigate('seances');
  const active = await getActiveProgram();
  const save = () => repo.put('programs', p);

  const draw = () => {
    app.innerHTML = '';
    app.append(header(p.name, { back: () => navigate('seances') }));
    app.append(active?.id === p.id
      ? h('p', { class: 'small good' }, 'Programme actif : ses séances tournent dans l\'ordre ci-dessous.')
      : h('button', { class: 'btn block', onclick: async () => { await setActiveProgram(p.id); toast('Programme activé'); navigate('seances'); } }, 'Utiliser ce programme'));
    app.append(h('h2', {}, 'Séances (ordre de rotation)'));
    if (!p.sessions.length) app.append(emptyState('Ajoute ta première séance type.'));
    p.sessions.forEach((s, i) => app.append(card({},
      h('div', { class: 'row', style: { alignItems: 'center' } },
        h('div', { class: 'grow', onclick: () => navigate(`modele/${p.id}/${s.id}`) },
          h('b', {}, `${i + 1}. ${s.name}`), h('div', { class: 'small muted' }, s.items.map(itemSummary).join(' · ') || 'vide')),
        h('button', { class: 'iconbtn', disabled: i === 0, 'aria-label': 'Monter', onclick: async () => { [p.sessions[i - 1], p.sessions[i]] = [p.sessions[i], p.sessions[i - 1]]; await save(); draw(); } }, '↑'),
        h('button', { class: 'iconbtn', disabled: i === p.sessions.length - 1, 'aria-label': 'Descendre', onclick: async () => { [p.sessions[i + 1], p.sessions[i]] = [p.sessions[i], p.sessions[i + 1]]; await save(); draw(); } }, '↓')))));
    app.append(
      h('button', { class: 'btn primary block', onclick: async () => {
        const s = { id: uid(), name: await freeSessionName(), items: [] };
        p.sessions.push(s); await save(); navigate(`modele/${p.id}/${s.id}`);
      } }, '+ Séance type'),
      h('h2', {}, 'Programme'),
      field('Nom', (() => { const i = h('input', { value: p.name }); i.onchange = async () => { p.name = i.value.trim() || p.name; await save(); draw(); }; return i; })()),
      h('button', { class: 'btn danger block', onclick: async () => {
        if (!(await confirmSheet(`Supprimer le programme « ${p.name} » ? L'historique des séances faites est conservé.`, { ok: 'Supprimer', danger: true }))) return;
        await repo.del('programs', p.id); navigate('seances');
      } }, 'Supprimer le programme'));
  };
  draw();
}

/* ---------- Séance type : exercices et blocs cardio ---------- */
export async function renderTemplate(app, [programId, sessionId]) {
  const p = await repo.get('programs', programId);
  const s = p?.sessions.find(x => x.id === sessionId);
  if (!s) return navigate('seances');
  const kg = (await latestWeight(todayKey()))?.kg;
  const save = () => repo.put('programs', p);

  const draw = () => {
    app.innerHTML = '';
    const name = h('input', { value: s.name });
    name.onchange = async () => { s.name = name.value.trim() || s.name; await save(); await renameSession(s.id, s.name); };
    app.append(header(s.name, { back: () => navigate(`programme/${p.id}`) }), field('Nom de la séance', name));
    if (!s.items.length) app.append(emptyState('Ajoute des exercices et, si tu veux, un bloc de cardio.'));
    s.items.forEach((it, i) => app.append(card({},
      h('div', { class: 'row', style: { alignItems: 'center' } },
        h('div', { class: 'grow', onclick: () => editItem(it, i) },
          h('b', {}, it.type === 'cardio' ? '🏃 ' + (CARDIO_KINDS[it.kind]?.label ?? 'Cardio') : it.name),
          h('div', { class: 'small muted' }, it.type === 'cardio' ? cardioItemSummary(it) : `${setsSummary(it.sets)} · repos ${it.restSec || 90} s${it.stepKg ? ` · hausse ${fmtNum(it.stepKg, 2)} kg` : ''}`)),
        h('button', { class: 'iconbtn', disabled: i === 0, onclick: async () => { [s.items[i - 1], s.items[i]] = [s.items[i], s.items[i - 1]]; await save(); draw(); } }, '↑'),
        h('button', { class: 'iconbtn', onclick: async () => { s.items.splice(i, 1); await save(); draw(); } }, '×')))));
    app.append(
      h('div', { class: 'grid2' },
        h('button', { class: 'btn primary', onclick: addExercise }, '+ Exercice'),
        h('button', { class: 'btn', onclick: () => editItem({ type: 'cardio', kind: 'incline', indoor: true, segments: [{ min: 20, kmh: 5, grade: 12 }], targetKm: null }, -1) }, '+ Cardio')),
      h('button', { class: 'btn danger block', style: { marginTop: '24px' }, onclick: async () => {
        if (!(await confirmSheet(`Supprimer la séance « ${s.name} » ?`, { ok: 'Supprimer', danger: true }))) return;
        p.sessions = p.sessions.filter(x => x.id !== s.id); await save(); navigate(`programme/${p.id}`);
      } }, 'Supprimer cette séance'));
  };

  async function addExercise() {
    const ex = await pickExercise();
    if (!ex) return;
    await editItem({ type: 'strength', exerciseId: ex.id, name: ex.name, sets: makeSets(3, 10, 0), restSec: null }, -1);
  }

  async function editItem(it, index) {
    const copy = structuredClone(it);
    const ok = await openSheet(close => h('div', {},
      copy.type === 'cardio' ? cardioForm(copy, kg) : strengthForm(copy),
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer')));
    if (!ok) return;
    if (copy.type === 'strength' && copy.restSec == null) delete copy.restSec;
    if (!(copy.stepKg > 0)) delete copy.stepKg;
    if (index < 0) s.items.push(copy); else s.items[index] = copy;
    await save(); draw();
  }
  draw();
}

/** Formulaire d'exercice de muscu : séries × reps × kg, ou séries une par une. */
export function strengthForm(it) {
  const wrap = h('div', {});
  let detailed = !it.sets.every(x => x.reps === it.sets[0].reps && x.kg === it.sets[0].kg);
  const draw = () => {
    wrap.innerHTML = '';
    wrap.append(h('h2', {}, it.name),
      segmented({ options: [{ value: false, label: 'Séries identiques' }, { value: true, label: 'Série par série' }], value: detailed, onChange: v => { detailed = v; draw(); } }));
    if (!detailed) {
      const f = it.sets[0];
      wrap.append(h('div', { class: 'row', style: { gap: '8px', marginTop: '12px', alignItems: 'flex-end' } },
        h('div', { class: 'grow' }, field('Séries', numField({ value: it.sets.length, decimals: 0, onChange: v => { if (v > 0) it.sets = makeSets(v, f.reps, f.kg); } }))),
        h('div', { class: 'grow' }, field('Reps', numField({ value: f.reps, decimals: 0, onChange: v => { if (v != null) it.sets = makeSets(it.sets.length, v, it.sets[0].kg); } }))),
        h('div', { class: 'grow' }, field('Poids (kg)', numField({ value: f.kg, decimals: 2, onChange: v => { it.sets = makeSets(it.sets.length, it.sets[0].reps, v ?? 0); } })))));
    } else {
      it.sets.forEach((x, i) => wrap.append(h('div', { class: 'row', style: { gap: '8px', alignItems: 'flex-end' } },
        h('b', { style: { width: '24px' } }, i + 1),
        h('div', { class: 'grow' }, field('Reps', numField({ value: x.reps, decimals: 0, onChange: v => { if (v != null) x.reps = v; } }))),
        h('div', { class: 'grow' }, field('Poids (kg)', numField({ value: x.kg, decimals: 2, onChange: v => { x.kg = v ?? 0; } }))),
        h('button', { class: 'iconbtn', style: { marginBottom: '12px' }, onclick: () => { if (it.sets.length > 1) { it.sets.splice(i, 1); draw(); } } }, '×'))));
      wrap.append(h('button', { class: 'btn small', onclick: () => { it.sets.push({ ...it.sets.at(-1) }); draw(); } }, '+ série'));
    }
    wrap.append(field('Repos (secondes, vide = réglage par défaut)', numField({ value: it.restSec, decimals: 0, onChange: v => { it.restSec = v; } })),
      field('Hausse de charge (kg, vide = réglage par défaut)', numField({ value: it.stepKg, decimals: 2, onChange: v => { it.stepKg = v; } })));
  };
  draw();
  return wrap;
}

/** Formulaire de bloc cardio (type, intérieur, segments, objectif km). */
export function cardioForm(it, kg, { title = 'Cardio' } = {}) {
  const wrap = h('div', {});
  const draw = () => {
    wrap.innerHTML = '';
    wrap.append(h('h2', {}, title),
      chips({ options: cardioChoices(it.kind), value: it.kind,
        onChange: v => { it.kind = v; it.indoor = CARDIO_KINDS[v].indoor; draw(); } }));
    if (it.kind === 'run' || it.kind === 'distance') {
      wrap.append(h('div', { style: { marginTop: '10px' } }, segmented({ options: [{ value: true, label: 'Tapis' }, { value: false, label: 'Dehors' }], value: it.indoor, onChange: v => { it.indoor = v; } })));
    }
    if (it.kind === 'distance') {
      wrap.append(h('div', { style: { marginTop: '10px' } }, field('Objectif (km)', numField({ value: it.targetKm, decimals: 2, onChange: v => { it.targetKm = v; } }))));
    }
    wrap.append(h('div', { class: 'lab', style: { marginTop: '12px' } }, 'Segments (durée, vitesse, pente)'),
      segmentsEditor({ segments: it.segments, kg, onChange: v => { it.segments = v; } }));
  };
  draw();
  return wrap;
}

/** Choix d'un exercice dans la liste, avec création libre. */
export async function pickExercise() {
  const list = await allExercises();
  return openSheet(close => {
    const q = h('input', { placeholder: 'Rechercher ou créer…', type: 'search' });
    const ul = h('ul', { class: 'list' });
    const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const draw = () => {
      const t = norm(q.value.trim());
      ul.innerHTML = '';
      if (t && !list.some(e => norm(e.name) === t)) {
        ul.append(h('li', { onclick: async () => {
          const ex = { id: uid(), name: q.value.trim(), group: 'Perso', custom: true };
          await repo.put('exercises', ex); close(ex);
        } }, h('b', { class: 'acc' }, `+ Créer « ${q.value.trim()} »`)));
      }
      for (const e of list.filter(e => !t || norm(e.name).includes(t)).slice(0, 60)) {
        ul.append(h('li', { onclick: () => close(e) }, h('div', { class: 'grow' }, e.name), h('span', { class: 'small muted' }, e.group)));
      }
    };
    q.addEventListener('input', draw);
    draw();
    return h('div', {}, h('h2', {}, 'Exercice'), q, ul);
  });
}
