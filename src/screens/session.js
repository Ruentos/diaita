import { h, toast } from '../ui/dom.js';
import { card, field, stepper, numField, header, emptyState } from '../ui/components.js';
import { openSheet, confirmSheet } from '../ui/sheet.js';
import { restTimer, stopTimer } from '../ui/timer.js';
import { segmentsEditor } from '../ui/segmentsEditor.js';
import { repo } from '../db/repo.js';
import { getProfile, latestWeight } from '../state.js';
import { startWorkout, saveDraft, loadDraft, finishWorkout, skipWorkout, discardDraft, loadDone, saveDone } from '../workouts.js';
import { setsSummary, epley, lastPerformance, compareSets, suggestIncrease, topKg, order } from '../domain/strength.js';
import { cardioKcal, strengthKcal, workoutMinutes, strengthMinutes } from '../domain/calories.js';
import { durationMin, effectiveDistanceKm, CARDIO_KINDS } from '../domain/cardio.js';
import { todayKey, longDate, shortDate } from '../domain/dates.js';
import { fmtNum, fmtKcal, fmtDuration } from '../domain/num.js';
import { navigate } from '../router.js';
import { pickExercise } from './programs.js';
import { changeSessionType } from './sessionFix.js';
import { openExerciseSheet, diffBadge } from './history.js';

const kgTxt = v => fmtNum(v, 2);

/** #/seance (reprendre) ou #/seance/:programId/:sessionId (commencer). */
export async function render(app, [programId, sessionId]) {
  let w = await loadDraft();

  if (programId) {
    const program = await repo.get('programs', programId);
    const session = program?.sessions.find(s => s.id === sessionId);
    if (!session) return navigate('seances');
    if (w && w.sessionId !== sessionId) {
      const replace = await confirmSheet(`Une séance « ${w.sessionName} » est déjà en cours. L'abandonner pour commencer « ${session.name} » ?`, { ok: 'Abandonner l\'autre', danger: true });
      if (!replace) return navigate('seance');
      w = null;
    }
    if (!w) {
      w = startWorkout(program, session, await repo.all('workouts'), todayKey());
      await saveDraft(w);
    }
    history.replaceState(null, '', '#/seance');
  }
  if (!w) return navigate('seances');
  return editor(app, w);
}

/** #/seance-modif/:id : corriger une séance déjà terminée. */
export async function renderEdit(app, [id]) {
  const w = await loadDone(id);
  if (!w) return navigate('seances/historique');
  return editor(app, w, true);
}

/** Saisie des séries. editing : séance déjà terminée, chaque correction est enregistrée tout de suite. */
async function editor(app, w, editing = false) {
  const original = structuredClone(w);
  const profile = await getProfile();
  const kg = (await latestWeight(w.date))?.kg;
  const history_ = (await repo.all('workouts')).filter(x => !editing || (x.id !== w.id && order(x, w) < 0));
  let saving = Promise.resolve();
  const save = () => (editing ? (saving = saving.then(() => saveDone(w))) : saveDraft(w));
  const rest = it => { if (!editing) restTimer(restFor(it)); };
  const touch = () => { if (!editing) w.lastActivityAt = Date.now(); };
  const restFor = it => it.restSec || profile.restSecDefault || 90;
  const stepFor = it => it.stepKg || profile.stepKgDefault || 2.5;
  const anyDone = () => w.items.some(i => i.done.some(s => s.ok)) || w.cardio.some(c => c.done);

  // Référence : la dernière fois dans cette même séance type, sinon dans une autre.
  const lastTime = exerciseId => lastPerformance(exerciseId, history_, w.sessionId);

  const draw = () => {
    app.innerHTML = '';
    const elapsed = h('span', { class: 'num' }, editing ? 'séance terminée' : '');
    const tick = () => { elapsed.textContent = fmtDuration((Date.now() - w.startedAt) / 60000); };
    clearInterval(draw.t);
    if (!editing) tick();
    if (!editing) draw.t = setInterval(() => (document.contains(elapsed) ? tick() : clearInterval(draw.t)), 30000);

    app.append(header(w.sessionName, { back: editing ? finishEdit : () => navigate('seances'),
      right: editing ? h('button', { class: 'btn small ghost', onclick: undoEdit }, 'Annuler') : h('button', { class: 'btn small ghost', onclick: menu }, '•••') }),
    h('div', { class: 'small muted', style: { marginTop: '-6px', marginBottom: '12px' } }, longDate(w.date), ' · ', elapsed));

    w.items.forEach((it, idx) => app.append(exerciseCard(it, idx)));
    w.cardio.forEach((c, idx) => app.append(cardioCard(c, idx)));
    if (!w.items.length && !w.cardio.length) app.append(emptyState('Séance vide : ajoute un exercice.'));

    const note = h('textarea', { placeholder: 'Note (sensations, douleur, matériel…)' });
    note.value = w.note || '';
    note.addEventListener('change', () => { w.note = note.value; save(); });

    app.append(
      h('button', { class: 'btn block', onclick: addExercise }, '+ Exercice'),
      h('h2', {}, 'Note'), note,
      h('button', { class: 'btn primary block', style: { marginTop: '18px' }, onclick: editing ? finishEdit : finish }, editing ? 'Enregistrer les modifications' : 'Terminer la séance'),
      !editing && !anyDone() ? h('button', { class: 'btn ghost block', onclick: skip }, 'Sauter cette séance') : null);
  };

  function exerciseCard(it, idx) {
    const last = lastTime(it.exerciseId);
    const canBump = last && topKg(last.sets) > 0 && !it.done.some(s => s.ok) && topKg(it.done) === topKg(last.sets) && suggestIncrease(it.exerciseId, history_, w.sessionId);
    const rows = it.done.map((s, k) => {
      const p = last?.sets[k];
      const val = (key, text, before) => h('button', { class: `val ${p && s[key] > p[key] ? 'up' : p && s[key] < p[key] ? 'down' : ''}`, onclick: () => editSet(it, k) },
        text, p && before ? h('span', { class: 'before' }, `avant ${before}`) : null);
      return h('div', { class: `set ${s.ok ? 'done' : ''}` },
        h('b', { class: 'muted' }, k + 1),
        val('reps', `${s.reps} reps`, p?.reps),
        val('kg', s.kg ? `${kgTxt(s.kg)} kg` : '— kg', p?.kg ? `${kgTxt(p.kg)} kg` : s.kg ? 'sans' : null),
        h('button', { class: 'ok', 'aria-label': s.ok ? 'Annuler la série' : 'Valider la série', onclick: () => toggle(it, k) }, s.ok ? '✓' : ''));
    });
    return card({},
      h('div', { class: 'row', style: { alignItems: 'baseline' } },
        h('b', { style: { fontSize: '17px' } }, it.name),
        it.planned.length ? h('span', { class: 'small muted' }, 'programme ' + setsSummary(it.planned)) : null),
      last ? h('button', { class: 'linkbtn small', onclick: () => openExerciseSheet(it.exerciseId, it.name, history_) },
        `${last.workout.sessionId === w.sessionId ? 'Dernière fois' : last.workout.sessionName}, ${shortDate(last.workout.date)} : ${setsSummary(last.sets)} ›`)
        : h('div', { class: 'small muted' }, 'Première fois pour cet exercice.'),
      canBump ? h('div', { class: 'bumprow' },
        h('button', { class: 'btn small bump', onclick: () => { it.done.forEach(s => { if (s.kg) s.kg = Math.round((s.kg + stepFor(it)) * 100) / 100; }); save(); draw(); } },
          `Réussi 2 fois de suite : +${kgTxt(stepFor(it))} kg`),
        h('button', { class: 'btn small', 'aria-label': 'Modifier la hausse de charge', onclick: () => editStep(it) }, '✎')) : null,
      h('div', { style: { marginTop: '6px' } }, rows),
      h('div', { class: 'row', style: { justifyContent: 'flex-start', gap: '8px', marginTop: '6px' } },
        h('button', { class: 'btn small', onclick: () => { it.done.push({ ...(it.done.at(-1) || { reps: 10, kg: 0 }), ok: false }); save(); draw(); } }, '+ série'),
        it.done.length > 1 ? h('button', { class: 'btn small ghost', onclick: () => { it.done.pop(); save(); draw(); } }, '− série') : null,
        h('button', { class: 'btn small ghost', onclick: async () => {
          if (await confirmSheet(`Retirer « ${it.name} » de cette séance ?`, { ok: 'Retirer', danger: true })) { w.items.splice(idx, 1); save(); draw(); }
        } }, 'Retirer')));
  }

  function toggle(it, k) {
    const s = it.done[k];
    s.ok = !s.ok;
    touch();
    save(); draw();
    if (s.ok) rest(it);
    else if (!editing) stopTimer();
  }

  /** Hausse de charge de cet exercice : retenue pour cette séance et, s'il est au programme, pour les suivantes. */
  async function editStep(it) {
    let v = stepFor(it);
    const ok = await openSheet(close => h('div', {},
      h('h2', {}, `${it.name} · hausse de charge`),
      field('Hausse (kg)', stepper({ value: v, step: 0.5, decimals: 2, onChange: x => (v = x) })),
      h('p', { class: 'small muted' }, 'Retenue pour cet exercice. La valeur par défaut des autres se règle dans Réglages.'),
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer')));
    if (!ok || !(v > 0)) return;
    it.stepKg = v;
    await save();
    const program = await repo.get('programs', w.programId);
    const items = program?.sessions.find(s => s.id === w.sessionId)?.items.filter(x => x.exerciseId === it.exerciseId) ?? [];
    if (items.length) { items.forEach(x => (x.stepKg = v)); await repo.put('programs', program); }
    draw();
  }

  async function editSet(it, k) {
    const s = { ...it.done[k] };
    const ok = await openSheet(close => h('div', {},
      h('h2', {}, `${it.name} · série ${k + 1}`),
      field('Répétitions', stepper({ value: s.reps, step: 1, decimals: 0, onChange: v => (s.reps = v) })),
      field('Poids (kg)', stepper({ value: s.kg, step: stepFor(it), decimals: 2, onChange: v => (s.kg = v) })),
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Valider la série'),
      h('button', { class: 'btn ghost block', onclick: () => close('apply') }, 'Juste corriger (sans valider)')));
    if (!ok) return;
    const { ok: wasOk, kg: wasKg } = it.done[k];
    it.done[k] = { reps: s.reps, kg: s.kg, ok: ok === true ? true : wasOk };
    if (ok === true) touch();
    // Propage la nouvelle charge aux séries suivantes non validées qui avaient la même.
    for (let j = k + 1; j < it.done.length; j++) if (!it.done[j].ok && it.done[j].kg === wasKg) it.done[j].kg = s.kg;
    await save(); draw();
    if (ok === true && !wasOk) rest(it);
  }

  function cardioCard(c, idx) {
    const label = CARDIO_KINDS[c.kind]?.label ?? 'Cardio';
    return card({ cls: c.done ? '' : '' },
      h('div', { class: 'row' }, h('b', { style: { fontSize: '17px' } }, '🏃 ' + label), c.done ? h('span', { class: 'badge ok' }, 'fait') : null),
      h('div', { class: 'small muted' },
        `${fmtDuration(durationMin(c.segments))} · ${fmtNum(effectiveDistanceKm(c), 2)} km · ${fmtKcal(cardioKcal(c, kg), true)}`),
      h('div', { class: 'grid2', style: { marginTop: '10px' } },
        h('button', { class: 'btn', onclick: () => editCardio(c) }, 'Modifier'),
        h('button', { class: `btn ${c.done ? 'ghost' : 'primary'}`, onclick: () => { c.done = !c.done; touch(); save(); draw(); } }, c.done ? 'Annuler' : 'Fait comme prévu')),
      h('button', { class: 'btn small ghost', style: { marginTop: '8px' }, onclick: () => { w.cardio.splice(idx, 1); save(); draw(); } }, 'Retirer'));
  }

  async function editCardio(c) {
    const copy = structuredClone(c);
    const ok = await openSheet(close => h('div', {},
      h('h2', {}, CARDIO_KINDS[c.kind]?.label ?? 'Cardio'),
      h('p', { class: 'small muted' }, 'Indique ce que tu as vraiment fait.'),
      segmentsEditor({ segments: copy.segments, kg, onChange: v => (copy.segments = v) }),
      field('Distance affichée par la machine (km, facultatif)', numField({ value: copy.distanceKmOverride, decimals: 2, onChange: v => (copy.distanceKmOverride = v) })),
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer (fait)')));
    if (!ok) return;
    Object.assign(c, copy, { done: true });
    touch();
    await save(); draw();
  }

  async function addExercise() {
    const ex = await pickExercise();
    if (!ex) return;
    const sets = lastTime(ex.id)?.sets ?? [{ reps: 10, kg: 0 }];
    w.items.push({ exerciseId: ex.id, name: ex.name, restSec: null, planned: [], done: sets.map(s => ({ reps: s.reps, kg: s.kg, ok: false })) });
    await save(); draw();
  }

  async function menu() {
    const choice = await openSheet(close => h('div', {},
      h('button', { class: 'btn block', onclick: () => close('quit') }, 'Quitter (la séance reste en cours)'),
      h('button', { class: 'btn danger block', onclick: () => close('discard') }, 'Abandonner la séance')));
    if (choice === 'quit') navigate('accueil');
    if (choice === 'discard' && await confirmSheet('Abandonner ? Rien ne sera enregistré.', { ok: 'Abandonner', danger: true })) {
      stopTimer(); await discardDraft(); navigate('seances');
    }
  }

  async function skip() {
    if (!(await confirmSheet(`Sauter « ${w.sessionName} » ? Elle sera notée comme sautée et la rotation passera à la suivante.`, { ok: 'Sauter' }))) return;
    const program = await repo.get('programs', w.programId);
    stopTimer();
    await skipWorkout(program || { id: w.programId }, { id: w.sessionId, name: w.sessionName }, w.date);
    await discardDraft();
    toast('Séance notée comme sautée');
    navigate('accueil');
  }

  async function finishEdit() {
    const pending = w.items.reduce((t, i) => t + i.done.filter(s => !s.ok).length, 0);
    if (pending) {
      const choice = await openSheet(close => h('div', {},
        h('p', { style: { fontSize: '17px' } }, `${pending} série${pending > 1 ? 's' : ''} sans ✓. ${pending > 1 ? 'Tu les as faites' : 'Tu l’as faite'} ?`),
        h('button', { class: 'btn primary block', onclick: () => close('done') }, 'Oui, tout valider'),
        h('button', { class: 'btn block', onclick: () => close('keep') }, 'Non, compter comme non faites')));
      if (!choice) return;
      if (choice === 'done') w.items.forEach(i => i.done.forEach(s => (s.ok = true)));
    }
    await save();
    toast('Séance modifiée');
    navigate(`seance-vue/${w.id}`);
  }

  async function undoEdit() {
    if (!(await confirmSheet('Annuler tes modifications et remettre la séance comme avant ?', { ok: 'Remettre comme avant', danger: true }))) return;
    w = structuredClone(original);
    await save();
    navigate(`seance-vue/${w.id}`);
  }

  async function finish() {
    const pending = w.items.reduce((t, i) => t + i.done.filter(s => !s.ok).length, 0);
    if (pending && !(await confirmSheet(`${pending} série(s) non validée(s). Terminer quand même ? Elles compteront comme non faites.`, { ok: 'Terminer' }))) return;
    stopTimer();
    const res = await finishWorkout(w);
    sessionStorage.setItem('diaita-last-result', JSON.stringify({ records: res.records, suggestions: res.suggestions }));
    navigate(`seance-vue/${res.workout.id}/fin`);
  }

  draw();
}

/** Saisie de la durée réelle d'une séance terminée (minutes). null si annulé. */
async function editDuration(current) {
  let v = current;
  const ok = await openSheet(close => {
    const input = numField({ value: v, decimals: 0, placeholder: '45', onChange: x => { v = x; } });
    setTimeout(() => input.focus(), 80);
    return h('div', {}, h('h2', {}, 'Durée de la séance'),
      h('p', { class: 'small muted' }, 'Du début de l’échauffement à la dernière série, cardio de la séance compris.'),
      field('Minutes', input),
      h('button', { class: 'btn primary block', onclick: () => close(true) }, 'Enregistrer'));
  });
  return ok && v > 0 ? Math.min(Math.round(v), 300) : null;
}

/** #/seance-vue/:id[/fin] : récap prévu vs fait. */
export async function renderView(app, [id, justFinished]) {
  const w = await repo.get('workouts', id);
  if (!w) return navigate('seances');
  const kg = (await latestWeight(w.date))?.kg;
  const profile = await getProfile();
  const cardio = (w.cardioIds || []).length ? (await repo.byDateRange('cardio', w.date, w.date)).filter(c => c.workoutId === w.id) : [];
  let extra = null;
  if (justFinished) {
    try { extra = JSON.parse(sessionStorage.getItem('diaita-last-result')); } catch { extra = null; }
    sessionStorage.removeItem('diaita-last-result');
  }

  app.append(header(justFinished ? 'Séance terminée' : w.sessionName, { back: () => navigate(justFinished ? 'accueil' : 'seances/historique') }));
  const subtitle = h('div', { class: 'small muted', style: { marginBottom: '12px' } });
  const showSubtitle = () => { subtitle.textContent = `${w.sessionName} · ${longDate(w.date)}${w.status === 'done' ? ' · ' + fmtDuration(workoutMinutes(w)) : ''}`; };
  showSubtitle();
  app.append(subtitle);
  if (w.status === 'done') app.append(h('button', { class: 'btn primary block', style: { marginTop: 0, marginBottom: '8px' }, onclick: () => navigate(`seance-modif/${w.id}`) }, '✎ Modifier la séance'),
    h('button', { class: 'btn small ghost', style: { marginBottom: '12px' }, onclick: async () => { if (await changeSessionType(w)) navigate(`seance-vue/${w.id}`); } }, '✎ Changer le nom de séance'));

  // Séances voisines de la même séance type : passer de l'une à l'autre.
  const all = await repo.all('workouts');
  const same = all.filter(x => x.status === 'done' && x.sessionId === w.sessionId).sort(order);
  const at = same.findIndex(x => x.id === w.id);
  if (at >= 0 && same.length > 1) {
    const go = (x, text) => h('button', { class: 'btn small ghost', disabled: !x, onclick: () => navigate(`seance-vue/${x.id}`) }, x ? text(shortDate(x.date)) : '—');
    app.append(h('div', { class: 'row', style: { alignItems: 'center', marginBottom: '12px' } },
      go(same[at - 1], d => `‹ ${d}`), h('span', { class: 'small muted' }, `${w.sessionName} n° ${at + 1} sur ${same.length}`), go(same[at + 1], d => `${d} ›`)));
  }
  const before = all.filter(x => x.id !== w.id && order(x, w) < 0);

  if (w.status === 'skipped') app.append(card({}, h('b', {}, 'Séance sautée.')));

  if (extra?.records?.length) {
    app.append(card({ hero: true, cls: 'celebrate', label: '🏆 Nouveaux records' },
      extra.records.map(r => h('div', { style: { fontWeight: 700 } },
        `${r.name} : ${r.type === 'maxKg' ? `charge max ${kgTxt(r.value)} kg` : `1RM estimé ${fmtNum(r.value, 1)} kg`}`))));
    navigator.vibrate?.([80, 60, 80, 60, 160]);
  }
  if (extra?.suggestions?.length) {
    app.append(card({ label: 'Prochaine fois' }, extra.suggestions.map(n => h('div', {}, `${n} : toutes les reps faites deux fois de suite, tente +${kgTxt(w.items.find(i => i.name === n)?.stepKg || profile.stepKgDefault || 2.5)} kg.`))));
  }

  for (const it of w.items) {
    const done = it.done.filter(s => s.ok);
    const best = done.reduce((b, s) => Math.max(b, epley(s.kg, s.reps)), 0);
    const prev = lastPerformance(it.exerciseId, before, w.sessionId);
    app.append(card({ onclick: () => openExerciseSheet(it.exerciseId, it.name, all) },
      h('div', { class: 'row' }, h('b', {}, it.name), prev && done.length ? diffBadge(compareSets(prev.sets, done)) : null),
      prev ? h('div', { class: 'row small' }, h('span', { class: 'muted' }, `Avant (${shortDate(prev.workout.date)})`), h('span', {}, setsSummary(prev.sets))) : null,
      h('div', { class: 'row small' }, h('span', { class: 'muted' }, 'Programme'), h('span', {}, it.planned.length ? setsSummary(it.planned) : '—')),
      h('div', { class: 'row small' }, h('span', { class: 'muted' }, 'Fait'), h('span', { class: done.length < it.planned.length ? 'warn' : 'good' }, done.length ? setsSummary(done) : 'rien')),
      best ? h('div', { class: 'small muted' }, `1RM estimé : ${fmtNum(best, 1)} kg`) : null));
  }
  for (const c of cardio) {
    app.append(card({},
      h('b', {}, '🏃 ' + (CARDIO_KINDS[c.kind]?.label ?? 'Cardio')),
      h('div', { class: 'row small' }, h('span', { class: 'muted' }, 'Prévu'), h('span', {}, c.planned ? `${fmtDuration(durationMin(c.planned))}` : '—')),
      h('div', { class: 'row small' }, h('span', { class: 'muted' }, 'Fait'), h('span', {}, `${fmtDuration(durationMin(c.segments))} · ${fmtNum(effectiveDistanceKm(c), 2)} km · ${fmtKcal(cardioKcal(c, kg), true)}`))));
  }
  if (w.status === 'done') {
    const durTxt = h('b', {}), kcalTxt = h('b', {}), estNote = h('div', { class: 'small muted' });
    const showDone = () => {
      durTxt.textContent = `${fmtDuration(workoutMinutes(w))} ›`;
      kcalTxt.textContent = fmtKcal(strengthKcal({ minutes: strengthMinutes(w, cardio), kg, met: profile.advanced.metStrength }), true);
      estNote.textContent = w.durationEstimated ? 'Durée estimée d’après tes séries (séance saisie après coup). Touche-la pour mettre la vraie.' : '';
      showSubtitle();
    };
    app.append(card({},
      h('div', { class: 'row', style: { cursor: 'pointer' }, onclick: async () => {
        const min = await editDuration(Math.round(workoutMinutes(w)));
        if (min == null) return;
        w.endedAt = w.startedAt + min * 60000;
        delete w.durationEstimated;
        w.durationManual = true;
        await repo.put('workouts', w);
        showDone();
        toast('Durée enregistrée');
      } }, h('span', { class: 'muted' }, 'Durée de la séance'), durTxt),
      estNote,
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Muscu'), kcalTxt)));
    showDone();
  }
  if (w.note) app.append(card({ label: 'Note' }, w.note));

  app.append(h('button', { class: 'btn block', onclick: () => navigate('accueil') }, 'Retour à l\'accueil'),
    h('button', { class: 'btn danger block', onclick: async () => {
      if (!(await confirmSheet('Supprimer cette séance de l\'historique ?', { ok: 'Supprimer', danger: true }))) return;
      for (const c of cardio) await repo.del('cardio', c.id);
      await repo.del('workouts', w.id); navigate('seances/historique');
    } }, 'Supprimer'));
}
