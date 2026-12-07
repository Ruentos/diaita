import { h } from './dom.js';
import { parseNum, fmtNum } from '../domain/num.js';

export function card({ label, hero = false, cls = '', onclick } = {}, ...children) {
  return h('div', { class: `card ${hero ? 'hero' : ''} ${cls}`, onclick }, label ? h('div', { class: 'lab' }, label) : null, ...children);
}

export function progressBar(value, max) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return h('div', { class: `bar ${max > 0 && value > max ? 'over' : ''}` }, h('i', { style: { width: pct + '%' } }));
}

export function bigNumber(value, unit = '', approx = false) {
  return h('div', { class: 'big' }, approx ? h('span', { class: 'muted', style: { fontSize: '20px' } }, '≈ ') : null, value,
    unit ? h('span', { class: 'muted', style: { fontSize: '15px', fontWeight: 600 } }, ' ' + unit) : null);
}

/** Champ numérique (clavier décimal), accepte la virgule. onChange(number|null). */
export function numField({ value, decimals = 1, placeholder = '', onChange, id, plain = false }) {
  const shown = value == null ? '' : plain ? String(value) : fmtNum(value, decimals).replace(/[  ]/g, ' ');
  const input = h('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder, value: shown });
  input.addEventListener('input', () => onChange?.(parseNum(input.value)));
  input.addEventListener('focus', () => input.select());
  return input;
}

/** Champ avec libellé. */
export function field(label, control) {
  return h('div', { class: 'field' }, h('label', {}, label), control);
}

/** Gros boutons − / + autour d'un champ. */
export function stepper({ value, step = 1, min = 0, decimals = 1, onChange }) {
  let v = value ?? 0;
  const input = numField({ value: v, decimals, onChange: x => { if (x != null) { v = x; onChange(v); } } });
  const set = nv => { v = Math.max(min, Math.round(nv * 1000) / 1000); input.value = fmtNum(v, decimals).replace(/[  ]/g, ' '); onChange(v); };
  return h('div', { class: 'stepper' },
    h('button', { class: 'iconbtn', type: 'button', onclick: () => set(v - step), 'aria-label': 'moins' }, '−'),
    input,
    h('button', { class: 'iconbtn', type: 'button', onclick: () => set(v + step), 'aria-label': 'plus' }, '+'));
}

/** Contrôle segmenté. options : [{value, label}]. */
export function segmented({ options, value, onChange }) {
  const wrap = h('div', { class: 'seg', role: 'tablist' });
  const draw = () => {
    wrap.innerHTML = '';
    for (const o of options) wrap.append(h('button', { type: 'button', class: o.value === value ? 'on' : '',
      onclick: () => { value = o.value; draw(); onChange(o.value); } }, o.label));
  };
  draw();
  return wrap;
}

export function chips({ options, value, onChange, multi = false }) {
  const wrap = h('div', { class: 'chips' });
  let sel = multi ? new Set(value || []) : value;
  const draw = () => {
    wrap.innerHTML = '';
    for (const o of options) {
      const on = multi ? sel.has(o.value) : sel === o.value;
      wrap.append(h('button', { type: 'button', class: `chip ${on ? 'on' : ''}`, onclick: () => {
        if (multi) { on ? sel.delete(o.value) : sel.add(o.value); onChange([...sel]); } else { sel = o.value; onChange(o.value); }
        draw();
      } }, o.label));
    }
  };
  draw();
  return wrap;
}

export function emptyState(text, action) {
  return h('div', { class: 'empty' }, h('p', {}, text), action || null);
}

export function header(title, { back, right } = {}) {
  return h('div', { class: 'row', style: { alignItems: 'center', marginBottom: '10px' } },
    back ? h('button', { class: 'iconbtn', onclick: back, 'aria-label': 'Retour' }, '‹') : null,
    h('h1', { class: 'grow', style: { margin: 0 } }, title),
    right || null);
}
