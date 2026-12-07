import { daysBetween, shortDate } from '../domain/dates.js';
import { fmtNum } from '../domain/num.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

/**
 * Courbe simple. points : [{x: 'YYYY-MM-DD', y: number}], triés ou non.
 * Options : height, decimals, unit, color, target (ligne horizontale).
 */
export function lineChart({ points, height = 160, decimals = 1, unit = '', color = 'var(--accent)', target = null }) {
  const W = 340, H = height, P = { l: 36, r: 10, t: 12, b: 22 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  const pts = points.filter(p => p.y != null && Number.isFinite(+p.y)).sort((a, b) => (a.x < b.x ? -1 : 1));
  if (!pts.length) {
    const t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 13 });
    t.textContent = 'Pas encore de données';
    svg.append(t);
    return svg;
  }
  const ys = pts.map(p => +p.y).concat(target != null ? [target] : []);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const span = Math.max(1, daysBetween(pts[0].x, pts.at(-1).x));
  const X = p => P.l + (pts.length === 1 ? (W - P.l - P.r) / 2 : daysBetween(pts[0].x, p.x) / span * (W - P.l - P.r));
  const Y = v => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);

  for (const v of [lo + pad, (lo + hi) / 2, hi - pad]) {
    svg.append(el('line', { x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), stroke: 'var(--line)', 'stroke-width': 1 }));
    const t = el('text', { x: P.l - 6, y: Y(v) + 4, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 10 });
    t.textContent = fmtNum(v, decimals);
    svg.append(t);
  }
  if (target != null) svg.append(el('line', { x1: P.l, x2: W - P.r, y1: Y(target), y2: Y(target), stroke: 'var(--good)', 'stroke-dasharray': '4 4' }));
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(1)},${Y(+p.y).toFixed(1)}`).join(' ');
  svg.append(el('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  for (const p of pts) svg.append(el('circle', { cx: X(p), cy: Y(+p.y), r: 3.5, fill: color }));
  for (const p of [pts[0], pts.at(-1)]) {
    const t = el('text', { x: X(p), y: H - 6, 'text-anchor': p === pts[0] ? 'start' : 'end', fill: 'var(--muted)', 'font-size': 10 });
    t.textContent = shortDate(p.x);
    svg.append(t);
    if (pts.length === 1) break;
  }
  const last = pts.at(-1);
  svg.setAttribute('aria-label', `Dernière valeur ${fmtNum(last.y, decimals)} ${unit}`);
  return svg;
}

/** Barres verticales (bilan par jour, par exemple). bars : [{label, value}] ; valeurs négatives vers le bas. */
export function barChart({ bars, height = 140 }) {
  const W = 340, H = height, P = { t: 10, b: 20 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' });
  if (!bars.length) return svg;
  const max = Math.max(1, ...bars.map(b => Math.abs(b.value || 0)));
  const hasNeg = bars.some(b => b.value < 0);
  const zero = hasNeg ? P.t + (H - P.t - P.b) / 2 : H - P.b;
  const scale = (hasNeg ? (H - P.t - P.b) / 2 : H - P.t - P.b) / max;
  const bw = W / bars.length;
  svg.append(el('line', { x1: 0, x2: W, y1: zero, y2: zero, stroke: 'var(--line)' }));
  bars.forEach((b, i) => {
    const v = b.value || 0;
    const h = Math.abs(v) * scale;
    svg.append(el('rect', { x: i * bw + bw * 0.18, width: bw * 0.64, y: v >= 0 ? zero - h : zero, height: Math.max(h, 0.5), rx: 3,
      fill: b.color || (v < 0 ? 'var(--good)' : 'var(--accent)') }));
    const t = el('text', { x: i * bw + bw / 2, y: H - 5, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 10 });
    t.textContent = b.label;
    svg.append(t);
  });
  return svg;
}
