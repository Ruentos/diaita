import { describe, it, expect } from 'vitest';
import { parseNum, fmt, fmtKcal, fmtNum, fmtPace } from '../src/domain/num.js';
import { lineChart } from '../src/ui/chart.js';

const sp = s => s.replace(/\s/g, ' ');

describe('nombres en français', () => {
  it('lit la virgule et le point', () => {
    expect(parseNum('82,5')).toBe(82.5);
    expect(parseNum('82.5')).toBe(82.5);
    expect(parseNum(' 12 000 ')).toBe(12000);
  });
  it('vide ou invalide : null', () => {
    expect(parseNum('')).toBeNull();
    expect(parseNum('abc')).toBeNull();
    expect(parseNum(null)).toBeNull();
  });
  it('affiche avec espace des milliers et virgule', () => {
    expect(sp(fmt(1450))).toBe('1 450');
    expect(sp(fmtNum(5.1667, 1))).toBe('5,2');
    expect(sp(fmtKcal(421.3, true))).toBe('≈ 421 kcal');
    expect(sp(fmtKcal(600))).toBe('600 kcal');
    expect(fmt(null)).toBe('—');
  });
  it('allure en min:s par km', () => {
    expect(fmtPace(7.74)).toBe('7:44 /km');
    expect(fmtPace(null)).toBe('—');
  });
});

describe('graphique', () => {
  it('trace une ligne SVG', () => {
    const svg = lineChart({ points: [{ x: '2026-12-01', y: 82 }, { x: '2026-12-08', y: 81.5 }, { x: '2026-12-15', y: 81.2 }] });
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.querySelector('path').getAttribute('d').startsWith('M')).toBe(true);
  });
  it('sans point : message vide, pas d\'erreur', () => {
    expect(lineChart({ points: [] }).textContent).toContain('Pas encore');
  });
});
