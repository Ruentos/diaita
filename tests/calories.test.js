import { describe, it, expect } from 'vitest';
import { bmr, baseMaintenance, segmentKcal, cardioKcal, stepsKcal, strengthKcal, workoutMinutes, dailySummary } from '../src/domain/calories.js';

const homme = { sex: 'h', kg: 80, heightCm: 180, age: 35 };

describe('maintien', () => {
  it('Mifflin-St Jeor', () => {
    expect(bmr(homme)).toBeCloseTo(1755, 1);
    expect(bmr({ ...homme, sex: 'f' })).toBeCloseTo(1589, 1);
  });
  it('maintien de base = BMR × 1,2 × facteur', () => {
    expect(baseMaintenance(homme)).toBeCloseTo(2106, 1);
    expect(baseMaintenance({ ...homme, maintenanceFactor: 0.91 })).toBeCloseTo(1916.5, 1);
  });
});

describe('cardio (ACSM, coût net)', () => {
  it('marche inclinée 40 min à 5 km/h et 12 %', () => {
    expect(segmentKcal({ min: 40, kmh: 5, grade: 12 }, 80)).toBeCloseTo(421.3, 1);
  });
  it('course 30 min à 8 km/h', () => {
    expect(segmentKcal({ min: 30, kmh: 8, grade: 0 }, 80)).toBeCloseTo(320, 1);
  });
  it('cardioKcal additionne les segments dépliés', () => {
    const log = { segments: [{ repeat: 2, of: [{ min: 30, kmh: 8, grade: 0 }] }] };
    expect(cardioKcal(log, 80)).toBeCloseTo(640, 1);
  });
});

describe('pas', () => {
  it('tous les pas du podomètre comptent, moins ceux des séances de cardio', () => {
    // (12 000 − 6 693) pas × 0,747 m = 3,964 km × 0,5 × 80 kg
    expect(stepsKcal({ steps: 12000, treadmillSteps: 6693, kg: 80, heightCm: 180 })).toBeCloseTo(158.57, 1);
  });
  it('petite journée : comptée aussi, plus de seuil de 4 000', () => {
    expect(stepsKcal({ steps: 3000, treadmillSteps: 0, kg: 80, heightCm: 180 })).toBeCloseTo(89.64, 1);
  });
  it('plus de pas de cardio que de pas notés : zéro, jamais négatif', () => {
    expect(stepsKcal({ steps: 3000, treadmillSteps: 5000, kg: 80, heightCm: 180 })).toBe(0);
  });
});

describe('muscu', () => {
  it('(MET − 1) × kg × heures', () => {
    expect(strengthKcal({ minutes: 60, kg: 80 })).toBeCloseTo(320, 1);
  });
  it('durée d\'une séance depuis startedAt / endedAt', () => {
    expect(workoutMinutes({ startedAt: 0, endedAt: 3_600_000 })).toBe(60);
    expect(workoutMinutes({ startedAt: 0 })).toBe(0);
  });
});

describe('dailySummary', () => {
  const profile = { sex: 'h', birthYear: 1991, heightCm: 180, deficit: 500, advanced: {} };
  it('assemble le jour', () => {
    const s = dailySummary({
      profile, kg: 80, date: '2026-12-07', steps: 3000,
      cardioLogs: [{ indoor: true, segments: [{ min: 30, kmh: 8, grade: 0 }] }],
      workouts: [{ status: 'done', startedAt: 0, endedAt: 3_600_000 }],
      consumed: 1800,
    });
    expect(s.complete).toBe(true);
    expect(s.base).toBeCloseTo(2106, 0);
    expect(s.cardioKcal).toBeCloseTo(320, 1);
    expect(s.strengthKcal).toBeCloseTo(320, 1);
    expect(s.stepsKcal).toBe(0);
    expect(s.spent).toBeCloseTo(2746, 0);
    expect(s.target).toBeCloseTo(2246, 0); // dépense réelle (cardio et muscu compris) − déficit de 500
    expect(s.balance).toBeCloseTo(1800 - 2746, 0);
  });
  it('cible : sans activité notée, dépense au repos − déficit', () => {
    const s = dailySummary({ profile, kg: 80, date: '2026-12-07', steps: null });
    expect(s.target).toBeCloseTo(s.base - 500, 0);
  });
  it('le temps de cardio fait pendant la séance n\'est pas compté en muscu', () => {
    const s = dailySummary({
      profile, kg: 80, date: '2026-12-07', steps: 0,
      cardioLogs: [{ workoutId: 'w1', indoor: true, segments: [{ min: 20, kmh: 5, grade: 0 }] }],
      workouts: [{ id: 'w1', status: 'done', startedAt: 0, endedAt: 80 * 60000 }],
      consumed: 0,
    });
    expect(s.strengthKcal).toBeCloseTo(320, 1); // 60 min de muscu, pas 80
  });
  it('profil incomplet et sans pesée : pas de NaN', () => {
    const s = dailySummary({ profile: {}, kg: null, date: '2026-12-07', steps: null, cardioLogs: [], workouts: [], consumed: 0 });
    expect(s.complete).toBe(false);
    for (const v of Object.values(s)) expect(Number.isNaN(v)).toBe(false);
    expect(s.base).toBeNull();
    expect(s.consumed).toBe(0);
  });
});

describe('pas du cardio dehors', () => {
  it('la course dehors est retirée des pas du jour (le téléphone l\'a comptée) : pas compté deux fois', () => {
    const profile = { sex: 'h', birthYear: 1991, heightCm: 180, deficit: 500, advanced: { strideFactor: 0.415, metStrength: 5, maintenanceFactor: 1 } };
    const walk = { kind: 'run', indoor: false, segments: [{ min: 40, kmh: 9, grade: 0 }] };
    const s = dailySummary({ profile, kg: 80, date: '2026-12-08', steps: 12000, cardioLogs: [walk] });
    expect(s.treadmillSteps).toBeGreaterThan(4000);
    const alone = dailySummary({ profile, kg: 80, date: '2026-12-08', steps: 12000 - s.treadmillSteps, cardioLogs: [] });
    expect(s.stepsKcal).toBeCloseTo(alone.stepsKcal, 5);
  });
});

import { spentDetail } from '../src/domain/calories.js';
describe('détail de la dépense', () => {
  const profile = { sex: 'h', birthYear: 1991, heightCm: 180, deficit: 500, advanced: { strideFactor: 0.415, metStrength: 5, maintenanceFactor: 1 } };
  const s = dailySummary({ profile, kg: 80, date: '2026-12-08', steps: 12000,
    cardioLogs: [{ id: 'c', kind: 'incline', indoor: true, segments: [{ min: 30, kmh: 5, grade: 10 }] }],
    workouts: [{ id: 'w', status: 'done', startedAt: 0, endedAt: 3600000 }] });
  it('une ligne par source, dans l\'ordre, et le total égal au dépensé', () => {
    const d = spentDetail(s, { steps: 12000 });
    expect(d.lines.map(l => l.key)).toEqual(['base', 'steps', 'cardio', 'strength']);
    expect(d.lines.reduce((t, l) => t + l.kcal, 0)).toBeCloseTo(s.spent, 6);
    expect(d.total).toBe(s.spent);
  });
  it('explique les pas comptés : notés moins ceux du cardio', () => {
    const steps = spentDetail(s, { steps: 12000 }).lines.find(l => l.key === 'steps');
    expect(steps.countedSteps).toBe(12000 - s.treadmillSteps);
  });
  it('sans pesée : rien à détailler', () => {
    expect(spentDetail(dailySummary({ profile, kg: null, date: '2026-12-08' }), {})).toBeNull();
  });
});

describe('cardio avec distance réelle', () => {
  const kg = 80;
  it('vitesse à 0 + distance réelle : calories calculées sur la distance (bug du 7 déc.)', () => {
    const log = { kind: 'run', segments: [{ min: 40, kmh: 0, grade: 0 }], distanceKmOverride: 5 };
    expect(cardioKcal(log, kg)).toBeCloseTo(segmentKcal({ min: 40, kmh: 7.5, grade: 0 }, kg), 6);
    expect(cardioKcal(log, kg)).toBeGreaterThan(300);
  });
  it('les vitesses sont ajustées à la distance réelle', () => {
    const log = { segments: [{ min: 40, kmh: 8, grade: 0 }], distanceKmOverride: 5 };
    expect(cardioKcal(log, kg)).toBeCloseTo(segmentKcal({ min: 40, kmh: 7.5, grade: 0 }, kg), 6);
  });
  it('sans distance réelle, rien ne change', () => {
    const log = { segments: [{ min: 40, kmh: 8, grade: 2 }], distanceKmOverride: null };
    expect(cardioKcal(log, kg)).toBeCloseTo(segmentKcal({ min: 40, kmh: 8, grade: 2 }, kg), 6);
  });
  it('dans le bilan du jour, le cardio ne vaut plus 0', () => {
    const s = dailySummary({ profile: { sex: 'm', birthYear: 1990, heightCm: 178 }, kg, date: '2026-12-07', steps: 11035,
      cardioLogs: [{ kind: 'run', segments: [{ min: 40, kmh: 0, grade: 0 }], distanceKmOverride: 5 }] });
    expect(s.cardioKcal).toBeGreaterThan(300);
    expect(s.stepsKcal).toBeGreaterThan(0);
  });
});

describe('HIIT / cross training (METs, coût net)', () => {
  const hiit = intensity => ({ kind: 'hiit', intensity, segments: [{ min: 45 }] });
  it('105 kg, 45 min : (MET − 1) × kg × h', () => {
    expect(cardioKcal(hiit('intense'), 105)).toBeCloseTo(551.25, 2);
    expect(cardioKcal(hiit('moderate'), 105)).toBeCloseTo(393.75, 2);
    expect(cardioKcal(hiit('light'), 105)).toBeCloseTo(275.625, 2);
  });
  it('intensité absente = modérée ; poids inconnu = 0', () => {
    expect(cardioKcal(hiit(undefined), 105)).toBeCloseTo(393.75, 2);
    expect(cardioKcal(hiit('intense'), null)).toBe(0);
  });
  it('entre dans la dépense du jour et retire les pas notés pendant la séance', () => {
    const profile = { sex: 'h', heightCm: 180, birthYear: 1990 };
    const base = dailySummary({ profile, kg: 105, date: '2026-12-12', steps: 8000 });
    const avec = dailySummary({ profile, kg: 105, date: '2026-12-12', steps: 8000,
      cardioLogs: [{ ...hiit('intense'), phoneSteps: 1000 }] });
    expect(avec.cardioKcal).toBeCloseTo(551.25, 2);
    expect(avec.treadmillSteps).toBe(1000);
    expect(avec.stepsKcal).toBeLessThan(base.stepsKcal);
  });
});
