import { describe, it, expect } from 'vitest';
import { epley, recordsFor, newRecords, suggestIncrease, prefill, makeSets, setsSummary } from '../src/domain/strength.js';
import { nextSession } from '../src/domain/rotation.js';

const w = (id, date, done, planned = [{ reps: 8, kg: 80 }, { reps: 8, kg: 80 }]) => ({
  id, date, status: 'done', startedAt: Date.parse(date), programId: 'p',
  items: [{ exerciseId: 'squat', name: 'Squat', planned, done }],
});
const full = [{ reps: 8, kg: 80, ok: true }, { reps: 8, kg: 80, ok: true }];

describe('muscu', () => {
  it('1RM d\'Epley', () => { expect(epley(100, 10)).toBeCloseTo(133.3, 1); });
  it('records : charge max et meilleur 1RM', () => {
    const r = recordsFor('squat', [w('a', '2026-12-01', full), w('b', '2026-12-03', [{ reps: 5, kg: 90, ok: true }])]);
    expect(r.maxKg).toBe(90);
    expect(r.best1RM).toBeCloseTo(105, 1);
  });
  it('détecte un nouveau record', () => {
    const hist = [w('a', '2026-12-01', full)];
    const recs = newRecords(w('b', '2026-12-03', [{ reps: 8, kg: 85, ok: true }]), hist);
    expect(recs.map(r => r.type).sort()).toEqual(['1RM', 'maxKg']);
  });
  it('pas de record sur la toute première séance', () => {
    expect(newRecords(w('a', '2026-12-01', full), [])).toEqual([]);
  });
  it('suggère d\'augmenter après deux séances complètes', () => {
    expect(suggestIncrease('squat', [w('a', '2026-12-01', full), w('b', '2026-12-03', full)])).toBe(true);
  });
  it('pas de suggestion si une série est manquée', () => {
    const miss = [{ reps: 8, kg: 80, ok: true }, { reps: 6, kg: 80, ok: true }];
    expect(suggestIncrease('squat', [w('a', '2026-12-01', full), w('b', '2026-12-03', miss)])).toBe(false);
    expect(suggestIncrease('squat', [w('a', '2026-12-01', full)])).toBe(false);
  });
  it('préremplit avec la dernière perf, sinon la cible', () => {
    const item = { exerciseId: 'squat', sets: [{ reps: 8, kg: 80 }, { reps: 8, kg: 80 }, { reps: 8, kg: 80 }] };
    expect(prefill(item, [])).toEqual(item.sets);
    const last = w('a', '2026-12-01', [{ reps: 8, kg: 82.5, ok: true }, { reps: 7, kg: 82.5, ok: true }]);
    expect(prefill(item, [last])).toEqual([{ reps: 8, kg: 82.5 }, { reps: 7, kg: 82.5 }, { reps: 8, kg: 80 }]);
  });
});

describe('résumé des séries', () => {
  it('séries identiques', () => {
    expect(makeSets(4, 8, 80)).toEqual([{ reps: 8, kg: 80 }, { reps: 8, kg: 80 }, { reps: 8, kg: 80 }, { reps: 8, kg: 80 }]);
    expect(setsSummary(makeSets(4, 8, 80)).replace(/\s/g, ' ')).toBe('4 × 8 × 80 kg');
    expect(setsSummary(makeSets(3, 12, 0))).toBe('3 × 12');
  });
  it('séries différentes', () => {
    expect(setsSummary([{ reps: 10, kg: 60 }, { reps: 8, kg: 70 }, { reps: 6, kg: 80 }]).replace(/\s/g, ' ')).toBe('10/8/6 × 60→80 kg');
  });
});

describe('rotation', () => {
  const program = { id: 'p', sessions: [{ id: 'A' }, { id: 'B' }, { id: 'C' }] };
  const log = (sessionId, status, date) => ({ programId: 'p', sessionId, status, date, startedAt: Date.parse(date) });
  it('aucun historique : première séance', () => { expect(nextSession(program, []).id).toBe('A'); });
  it('après B sautée : C', () => {
    expect(nextSession(program, [log('A', 'done', '2026-12-01'), log('B', 'skipped', '2026-12-02')]).id).toBe('C');
  });
  it('après C : retour à A', () => {
    expect(nextSession(program, [log('C', 'done', '2026-12-05'), log('A', 'done', '2026-12-01')]).id).toBe('A');
  });
  it('ignore les séances d\'un autre programme', () => {
    expect(nextSession(program, [{ ...log('A', 'done', '2026-12-09'), programId: 'x' }]).id).toBe('A');
  });
});

import { progression } from '../src/domain/strength.js';
describe('progression par exercice', () => {
  const w = (id, date, sets, status = 'done') => ({ id, date, status, items: [{ exerciseId: 'x', done: sets }] });
  it('un point par séance terminée : meilleur 1RM estimé et charge max, dans l\'ordre', () => {
    const ws = [
      w('b', '2026-12-03', [{ kg: 62.5, reps: 8, ok: true }, { kg: 65, reps: 5, ok: true }]),
      w('a', '2026-12-01', [{ kg: 60, reps: 8, ok: true }, { kg: 70, reps: 1, ok: false }]),
      w('c', '2026-12-05', [{ kg: 80, reps: 5, ok: true }], 'skipped'),
    ];
    const p = progression('x', ws);
    expect(p.map(x => x.date)).toEqual(['2026-12-01', '2026-12-03']);
    expect(p[0].maxKg).toBe(60);
    expect(p[0].oneRM).toBeCloseTo(76, 5);
    expect(p[1].maxKg).toBe(65);
    expect(p[1].oneRM).toBeCloseTo(62.5 * (1 + 8 / 30), 5);
  });
});
