import { describe, it, expect } from 'vitest';
import { flatten, durationMin, distanceKm, effectiveDistanceKm, strideM, estimatedSteps, paceMinPerKm } from '../src/domain/cardio.js';

const course = [{ min: 10, kmh: 7, grade: 0 }, { min: 30, kmh: 8, grade: 0 }];
const fractionne = [{ repeat: 8, of: [{ min: 1, kmh: 10, grade: 0 }, { min: 1, kmh: 6, grade: 0 }] }];

describe('segments cardio', () => {
  it('durée et distance d\'une course en deux allures', () => {
    expect(durationMin(course)).toBe(40);
    expect(distanceKm(course)).toBeCloseTo(5.167, 2);
  });
  it('déplie un bloc répété', () => {
    expect(flatten(fractionne).length).toBe(16);
    expect(durationMin(fractionne)).toBe(16);
    expect(distanceKm(fractionne)).toBeCloseTo(2.133, 2);
  });
  it('la distance corrigée remplace la distance calculée', () => {
    expect(effectiveDistanceKm({ segments: course, distanceKmOverride: 5.4 })).toBe(5.4);
    expect(effectiveDistanceKm({ segments: course, distanceKmOverride: null })).toBeCloseTo(5.167, 2);
  });
  it('foulée, pas estimés et allure', () => {
    expect(strideM(180)).toBeCloseTo(0.747, 3);
    expect(estimatedSteps({ segments: course }, 180)).toBe(Math.round(5166.67 / 0.747));
    expect(paceMinPerKm({ segments: course })).toBeCloseTo(7.74, 2);
  });
  it('segments vides : zéro, pas de NaN', () => {
    expect(distanceKm([])).toBe(0);
    expect(paceMinPerKm({ segments: [] })).toBeNull();
  });
});

import { cardioChoices } from '../src/domain/cardio.js';
describe('types de cardio proposés', () => {
  it('la marche extérieure n\'est plus proposée (elle passe par les pas)', () => {
    expect(cardioChoices('incline').map(o => o.value)).toEqual(['incline', 'run', 'distance']);
  });
  it('une ancienne saisie de marche extérieure reste modifiable', () => {
    expect(cardioChoices('walk_out').map(o => o.value)).toContain('walk_out');
  });
});
