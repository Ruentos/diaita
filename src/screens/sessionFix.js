// Corriger le nom d'une séance faite : proposition automatique et changement à la main.
import { h, toast } from '../ui/dom.js';
import { card, field } from '../ui/components.js';
import { openSheet } from '../ui/sheet.js';
import { shortDate } from '../domain/dates.js';
import { repo } from '../db/repo.js';
import { getActiveProgram } from '../state.js';
import { fixIssue, ignoreIssue, assignWorkouts, createTypeFrom, freeSessionName } from '../sessionTypes.js';

/** « Même nom, exercices différents » : un bouton pour séparer. */
export function issueCard(issue, onDone) {
  const last = issue.workouts.at(-1);
  const names = last.items.filter(i => i.done.some(s => s.ok)).map(i => i.name).join(', ');
  return card({ cls: 'insight waist_up' },
    h('b', {}, 'Même nom, exercices différents'),
    h('p', { class: 'small muted', style: { margin: '4px 0 10px' } },
      `La « ${issue.name} » du ${issue.workouts.map(w => shortDate(w.date)).join(', ')} (${names}) ne ressemble pas à tes autres « ${issue.name} ».`),
    h('button', { class: 'btn primary block', onclick: async () => {
      const name = await fixIssue(issue, await getActiveProgram());
      toast(name ? `Rangée sous « ${name} »` : 'Crée d\'abord un programme');
      onDone();
    } }, 'En faire une séance à part'),
    h('button', { class: 'btn ghost block', onclick: async () => { await ignoreIssue(issue.key); onDone(); } }, 'Laisser comme ça'));
}

/** Range une séance faite sous une autre séance type, existante ou nouvelle. Renvoie true si changé. */
export async function changeSessionType(w) {
  const program = (await repo.get('programs', w.programId)) || (await getActiveProgram());
  if (!program) { toast('Crée d\'abord un programme'); return false; }
  const input = h('input', { value: await freeSessionName() });
  const canCreate = w.items?.some(i => i.done.some(s => s.ok));
  const choice = await openSheet(close => h('div', {},
    h('h2', {}, `C'était quelle séance ?`),
    h('div', { class: 'chips' }, program.sessions.map(s => h('button', { class: `chip ${s.id === w.sessionId ? 'on' : ''}`, onclick: () => close(s) }, s.name))),
    canCreate ? h('div', { style: { marginTop: '18px' } }, field('Ou une nouvelle séance, avec ces exercices', input),
      h('button', { class: 'btn primary block', onclick: () => input.value.trim() && close({ create: input.value.trim() }) }, 'Créer et y ranger cette séance')) : null));
  if (!choice || choice.id === w.sessionId) return false;
  if (choice.create) await createTypeFrom([w], program, choice.create);
  else await assignWorkouts([w], program, choice);
  toast(`Rangée sous « ${choice.create ?? choice.name} »`);
  return true;
}
