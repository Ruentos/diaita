import { describe, it, expect } from 'vitest';
import { stepGoal } from '../src/domain/steps.js';
import { weighInDue, measuresDue, bodyInsight } from '../src/domain/body.js';
import { recalibrate } from '../src/domain/recalibrate.js';
import { addDays } from '../src/domain/dates.js';

describe('objectif de pas', () => {
  const cfg = { start: 10000, target: 15000, step: 1000, everyWeeks: 2, startDate: '2026-12-07', heldAt: null };
  it('monte de 1 000 toutes les deux semaines', () => {
    expect(stepGoal(cfg, '2026-12-07')).toBe(10000);
    expect(stepGoal(cfg, '2026-12-20')).toBe(10000);
    expect(stepGoal(cfg, '2026-12-21')).toBe(11000);
  });
  it('plafonne à la cible', () => { expect(stepGoal(cfg, '2027-06-01')).toBe(15000); });
  it('reste au palier quand on le garde', () => {
    expect(stepGoal({ ...cfg, heldAt: '2026-12-21' }, '2027-02-01')).toBe(11000);
  });
  it('avant la date de départ : valeur de départ', () => { expect(stepGoal(cfg, '2026-11-01')).toBe(10000); });
});

describe('pesée et mensurations', () => {
  const profile = { weighDay: 1 }; // lundi
  it('pesée due le lundi et les jours suivants tant qu\'elle n\'est pas faite', () => {
    expect(weighInDue(profile, [], '2026-12-07')).toBe(true);
    expect(weighInDue(profile, [{ date: '2026-12-07', kg: 82 }], '2026-12-09')).toBe(false);
    expect(weighInDue(profile, [{ date: '2026-11-30', kg: 82 }], '2026-12-09')).toBe(true);
  });
  it('mensurations toutes les deux semaines', () => {
    expect(measuresDue(profile, [], '2026-12-07')).toBe(true);
    expect(measuresDue(profile, [{ date: '2026-12-07', waist: 90 }], '2026-12-14')).toBe(false);
    expect(measuresDue(profile, [{ date: '2026-12-07', waist: 90 }], '2026-12-21')).toBe(true);
  });
});

describe('lecture croisée', () => {
  const today = '2026-12-28';
  const W = (a, b) => [{ date: '2026-12-07', kg: a }, { date: '2026-12-28', kg: b }];
  const M = (a, b, arm) => [{ date: '2026-12-07', waist: a, arm: arm?.[0] }, { date: '2026-12-28', waist: b, arm: arm?.[1] }];
  it('recomposition : poids stable, taille en baisse', () => {
    const r = bodyInsight(W(82, 82.3), M(92, 90, [36, 36.5]), today);
    expect(r.kind).toBe('recompo');
    expect(r.text).toContain('tour de taille −2 cm');
  });
  it('alerte si la taille monte', () => {
    expect(bodyInsight(W(82, 81.8), M(90, 91.5), today).kind).toBe('waist_up');
  });
  it('perte de poids', () => { expect(bodyInsight(W(83, 81.5), M(92, 91.5), today).kind).toBe('loss'); });
  it('une seule pesée : insuffisant', () => {
    expect(bodyInsight([{ date: '2026-12-28', kg: 82 }], M(92, 90), today).kind).toBe('insufficient');
  });
  it('ignore ce qui a plus de 4 semaines', () => {
    expect(bodyInsight([{ date: '2026-10-01', kg: 90 }, { date: '2026-12-28', kg: 82 }], [], today).kind).toBe('insufficient');
  });
});

describe('recalibrage', () => {
  const days = Array.from({ length: 28 }, (_, i) => ({ date: addDays('2026-12-01', i), consumed: 2000, spent: 2500 }));
  const weights = [{ date: '2026-12-01', kg: 82 }, { date: '2026-12-15', kg: 81.5 }, { date: '2026-12-28', kg: 81 }];
  it('compare le bilan au poids réel', () => {
    const r = recalibrate(days, weights);
    expect(r.realTdee).toBeCloseTo(2000 + 7700 / 27, 0);
    expect(r.factor).toBeCloseTo((2000 + 7700 / 27) / 2500, 2);
  });
  it('donne le facteur à appliquer au maintien de base (activité exclue)', () => {
    const withBase = days.map(d => ({ ...d, base: 2100 }));
    const r = recalibrate(withBase, weights);
    expect(r.baseFactor).toBeCloseTo((2000 + 7700 / 27 - 400) / 2100, 3);
  });
  it('pas assez de données : null', () => {
    expect(recalibrate(days.slice(0, 10), weights)).toBeNull();
    expect(recalibrate(days, weights.slice(0, 2))).toBeNull();
  });
});

import { nextMaintenanceFactor } from '../src/domain/recalibrate.js';
describe('nouveau facteur de maintien', () => {
  it('multiplie le facteur actuel par le facteur mesuré', () => {
    expect(nextMaintenanceFactor(1, 0.95)).toBeCloseTo(0.95, 5);
    expect(nextMaintenanceFactor(0.95, 1.02)).toBeCloseTo(0.969, 3);
  });
  it('borné entre 0,8 et 1,2 : une mesure aberrante ne casse pas tout', () => {
    expect(nextMaintenanceFactor(1, 0.5)).toBe(0.8);
    expect(nextMaintenanceFactor(1.1, 1.3)).toBe(1.2);
  });
  it('facteur actuel absent : 1', () => { expect(nextMaintenanceFactor(undefined, 0.9)).toBeCloseTo(0.9, 5); });
});
