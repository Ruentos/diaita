import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { syncNames, nextSessionName, namingIssues, fixIssue, renameSession } from '../src/sessionTypes.js';
import { nextSession } from '../src/domain/rotation.js';
import { _resetForTests } from '../src/db/db.js';
import { repo } from '../src/db/repo.js';

const ex = (...ids) => ids.map(id => ({ exerciseId: id, name: id, planned: [], done: [{ reps: 10, kg: 20, ok: true }] }));
const w = (id, date, sessionId, ids, programId = 'p') => ({ id, date, programId, sessionId, sessionName: 'Séance A', status: 'done', startedAt: Date.parse(date), items: ex(...ids) });
const tpl = (id, ids, name = 'Séance A') => ({ id, name, items: ids.map(e => ({ type: 'strength', exerciseId: e, name: e, sets: [{ reps: 10, kg: 0 }] })) });
const push = ['dc', 'di', 'dips', 'lat'], pull = ['row', 'curl', 'traction', 'lat'];

beforeEach(async () => { await _resetForTests(); });

describe('nom des séances', () => {
  it('première lettre libre', () => {
    expect(nextSessionName([])).toBe('Séance A');
    expect(nextSessionName(['séance a', 'Séance C'])).toBe('Séance B');
  });
  it('un seul exercice en commun : deux séances différentes ; petites variations : la même', () => {
    const p = { id: 'p', sessions: [tpl('A', push)] };
    const issues = namingIssues([w('1', '2026-12-18', 'A', push), w('2', '2026-12-21', 'A', pull)], [p]);
    expect(issues.map(i => [i.kind, i.workouts.map(x => x.id)])).toEqual([['split', ['2']]]);
    expect(namingIssues([w('1', '2026-12-18', 'A', push), w('2', '2026-12-21', 'A', ['dc', 'di', 'lat', 'curl'])], [p])).toEqual([]);
  });
  it('séparer : crée la séance B avec ses exercices et y range la séance, la rotation suit', async () => {
    await repo.put('programs', { id: 'p', name: 'P', sessions: [tpl('A', push)] });
    for (const x of [w('1', '2026-12-18', 'A', push), w('2', '2026-12-21', 'A', pull)]) await repo.put('workouts', x);
    const [issue] = namingIssues(await repo.all('workouts'), await repo.all('programs'));
    expect(await fixIssue(issue)).toBe('Séance B');
    const [p] = await repo.all('programs');
    expect(p.sessions.map(s => s.name)).toEqual(['Séance A', 'Séance B']);
    expect(p.sessions[1].items.map(i => i.exerciseId)).toEqual(pull);
    const ws = await repo.all('workouts');
    expect(ws.map(x => x.sessionName)).toEqual(['Séance A', 'Séance B']);
    expect(ws[1].sessionId).toBe(p.sessions[1].id);
    expect(namingIssues(ws, [p])).toEqual([]);
    expect(nextSession(p, ws).name).toBe('Séance A');
  });
  it('deux programmes avec chacun une « Séance A » : la seconde est renommée partout', async () => {
    await repo.put('programs', { id: 'p', sessions: [tpl('A', push)] });
    await repo.put('programs', { id: 'q', sessions: [tpl('A2', pull)] });
    for (const x of [w('1', '2026-12-18', 'A', push), w('2', '2026-12-21', 'A2', pull, 'q')]) await repo.put('workouts', x);
    const issues = namingIssues(await repo.all('workouts'), await repo.all('programs'));
    expect(issues.map(i => i.kind)).toEqual(['rename']);
    expect(await fixIssue(issues[0])).toBe('Séance B');
    expect((await repo.get('programs', 'q')).sessions[0].name).toBe('Séance B');
    expect((await repo.get('workouts', '2')).sessionName).toBe('Séance B');
    expect(namingIssues(await repo.all('workouts'), await repo.all('programs'))).toEqual([]);
  });
  it('range sous un modèle existant s\'il correspond', async () => {
    await repo.put('programs', { id: 'p', sessions: [tpl('A', push), tpl('B', pull, 'Séance B')] });
    for (const x of [w('1', '2026-12-18', 'A', push), w('2', '2026-12-21', 'A', pull)]) await repo.put('workouts', x);
    const [issue] = namingIssues(await repo.all('workouts'), await repo.all('programs'));
    expect(await fixIssue(issue)).toBe('Séance B');
    expect((await repo.get('workouts', '2')).sessionId).toBe('B');
    expect((await repo.all('programs'))[0].sessions).toHaveLength(2);
  });
  it('modèle renommé autrefois : la séance faite prend son nom', async () => {
    const p = { id: 'p', sessions: [tpl('A', push, 'Séance B')] };
    const [x] = await syncNames([w('1', '2026-12-18', 'A', push)], [p]);
    expect(x.sessionName).toBe('Séance B');
    expect((await repo.get('workouts', '1')).sessionName).toBe('Séance B');
  });
  it('renommer un modèle renomme ses séances faites', async () => {
    await repo.put('programs', { id: 'p', sessions: [tpl('A', push)] });
    await repo.put('workouts', w('1', '2026-12-18', 'A', push));
    await renameSession('A', 'Haut du corps');
    expect((await repo.get('workouts', '1')).sessionName).toBe('Haut du corps');
  });
});
