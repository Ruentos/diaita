/** Lit un nombre saisi en français ("82,5", "12 000"). null si vide ou invalide. */
export function parseNum(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[\s  ]/g, '').replace(',', '.');
  if (s === '' || !/^-?\d*\.?\d+$/.test(s)) return null;
  return Number(s);
}

const nf = {};
export function fmtNum(v, decimals = 0) {
  if (v == null || !Number.isFinite(+v)) return '—';
  nf[decimals] ??= new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
  return nf[decimals].format(+v);
}
export const fmt = v => fmtNum(v, 0);

export function fmtKcal(v, approx = false) {
  if (v == null || !Number.isFinite(+v)) return '—';
  return `${approx ? '≈ ' : ''}${fmt(Math.round(v))} kcal`;
}

export function fmtSigned(v, decimals = 0) {
  if (v == null || !Number.isFinite(+v)) return '—';
  const r = Math.round(v * 10 ** decimals) / 10 ** decimals;
  return (r > 0 ? '+' : r < 0 ? '−' : '') + fmtNum(Math.abs(r), decimals);
}

export function fmtPace(minPerKm) {
  if (minPerKm == null || !Number.isFinite(minPerKm)) return '—';
  let m = Math.floor(minPerKm);
  let s = Math.round((minPerKm - m) * 60);
  if (s === 60) { m++; s = 0; }
  return `${m}:${String(s).padStart(2, '0')} /km`;
}

export function fmtDuration(min) {
  if (!min) return '0 min';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}
