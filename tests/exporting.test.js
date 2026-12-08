import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { _resetForTests, STORES } from '../src/db/db.js';
import { repo, setMeta } from '../src/db/repo.js';
import { exportAll, importAll, toCSV, claudeSummary } from '../src/domain/exporting.js';

beforeEach(async () => { await _resetForTests(); });

async function seed() {
  await setMeta('profile', { sex: 'h', birthYear: 1991, heightCm: 180, deficit: 500, sessionsPerWeek: 4, cardioMinPerWeek: 150 });
  await repo.put('weighIns', { date: '2026-11-30', kg: 83.1 });
  await repo.put('weighIns', { date: '2026-12-07', kg: 82.4 });
  await repo.put('measures', { date: '2026-12-07', waist: 94.5 });
  await repo.put('steps', { date: '2026-12-07', count: 11200 });
  await repo.put('cardio', { id: 'c1', date: '2026-12-08', kind: 'incline', indoor: true, segments: [{ min: 40, kmh: 5, grade: 12 }] });
  await repo.put('workouts', { id: 'w1', date: '2026-12-07', status: 'done', programId: 'p', sessionId: 's', sessionName: 'Push A',
    startedAt: 1, endedAt: 3600001, items: [{ exerciseId: 'ref-dc', name: 'Développé couché', done: [{ kg: 80, reps: 8, ok: true }] }], cardio: [] });
  await repo.put('mealLog', { date: '2026-12-07', moment: 'déjeuner', status: 'conforme', items: [{ name: 'Riz', kcal: 650 }] });
  await repo.put('mealLog', { date: '2026-12-07', moment: 'dîner', status: 'écart', items: [{ name: 'Pizza', kcal: 900 }], note: 'resto' });
}

const snapshot = async () => Object.fromEntries(await Promise.all(STORES.map(async s => [s, await repo.all(s)])));

describe('sauvegarde complète', () => {
  it('aller-retour : export → base vidée → import → données identiques', async () => {
    await seed();
    const before = await snapshot();
    const dump = await exportAll();
    expect(dump.app).toBe('diaita');
    expect(dump.schema).toBe(1);
    expect(typeof dump.exportedAt).toBe('string');
    for (const s of STORES) await repo.clear(s);
    await importAll(JSON.stringify(dump));
    expect(await snapshot()).toEqual(before);
  });

  it('un fichier d\'une autre app est refusé, données intactes', async () => {
    await seed();
    const before = await snapshot();
    await expect(importAll({ app: 'autre', schema: 1, data: {} })).rejects.toThrow(/Diaita/);
    expect(await snapshot()).toEqual(before);
  });

  it('un JSON tronqué est refusé, données intactes', async () => {
    await seed();
    const before = await snapshot();
    const txt = JSON.stringify(await exportAll());
    await expect(importAll(txt.slice(0, txt.length / 2))).rejects.toThrow(/illisible/);
    expect(await snapshot()).toEqual(before);
  });

  it('un fichier sans données (data vide) est refusé au lieu de tout effacer', async () => {
    await seed();
    const before = await snapshot();
    await expect(importAll({ app: 'diaita', schema: 1, data: {} })).rejects.toThrow(/incomplète/);
    expect(await snapshot()).toEqual(before);
  });

  it('une ligne invalide au milieu : rien n\'est écrit', async () => {
    await seed();
    const before = await snapshot();
    const dump = await exportAll();
    dump.data.weighIns = [{ date: '2026-01-01', kg: 90 }, { kg: 91 }]; // la seconde n'a pas de date
    await expect(importAll(dump)).rejects.toThrow(/weighIns/);
    expect(await snapshot()).toEqual(before);
  });
});

describe('CSV', () => {
  it('séparateur ; et décimales à la virgule, BOM pour Excel', () => {
    expect(toCSV([{ date: '2026-12-07', kg: 82.4 }], ['date', 'kg'])).toBe('﻿date;kg\n2026-12-07;82,4');
  });
  it('libellés de colonnes et texte avec ; entre guillemets', () => {
    const csv = toCSV([{ n: 'a;b "c"', v: null }], [{ key: 'n', label: 'Nom' }, { key: 'v', label: 'Valeur' }]);
    expect(csv).toBe('﻿Nom;Valeur\n"a;b ""c""";');
  });
});

describe('bilan pour Claude', () => {
  it('texte Markdown avec séances, charges, cardio, pas, calories, écarts, poids, mensurations', async () => {
    await seed();
    const md = await claudeSummary({ from: '2026-12-07', to: '2026-12-13' });
    expect(md).toMatch(/^# Bilan Diaita/);
    expect(md).toContain('Push A');
    expect(md).toContain('Développé couché');
    expect(md).toContain('80 kg × 8');
    expect(md).toMatch(/Cardio.*40 min/);
    expect(md).toMatch(/11\s200/);
    expect(md).toMatch(/Écarts.*1/);
    expect(md).toContain('resto');
    expect(md).toContain('82,4 kg');
    expect(md).toContain('94,5 cm');
  });
});
