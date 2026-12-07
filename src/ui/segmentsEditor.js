import { h } from './dom.js';
import { numField } from './components.js';
import { durationMin, distanceKm } from '../domain/cardio.js';
import { cardioKcal } from '../domain/calories.js';
import { fmtNum, fmtKcal, fmtDuration } from '../domain/num.js';

const seg = (s = {}) => ({ min: s.min ?? 10, kmh: s.kmh ?? 5, grade: s.grade ?? 0 });

/**
 * Éditeur de segments {min, kmh, grade} et de blocs répétés {repeat, of}.
 * onChange(segments) à chaque modification. kg sert à l'aperçu des calories.
 */
export function segmentsEditor({ segments, onChange, kg }) {
  let list = structuredClone(segments?.length ? segments : [seg()]);
  const wrap = h('div', { class: 'stack' });
  const summary = h('div', { class: 'small muted', style: { marginTop: '8px' } });

  const changed = () => {
    onChange(structuredClone(list));
    const d = distanceKm(list);
    summary.textContent = `${fmtDuration(durationMin(list))} · ${fmtNum(d, 2)} km · ${fmtKcal(cardioKcal({ segments: list }, kg), true)}`;
  };

  const segRow = (arr, i, inBlock) => {
    const s = arr[i];
    const num = (key, dec, label) => h('div', { class: 'grow' },
      h('div', { class: 'small muted' }, label),
      numField({ value: s[key], decimals: dec, onChange: v => { if (v != null) { s[key] = v; changed(); } } }));
    return h('div', { class: 'row', style: { alignItems: 'flex-end', gap: '6px' } },
      num('min', 1, 'min'), num('kmh', 1, 'km/h'), num('grade', 1, 'pente %'),
      h('button', { class: 'iconbtn', 'aria-label': 'Supprimer', onclick: () => {
        arr.splice(i, 1);
        if (!inBlock && !list.length) list.push(seg());
        draw(); changed();
      } }, '×'));
  };

  const draw = () => {
    wrap.innerHTML = '';
    list.forEach((s, i) => {
      if (s.repeat) {
        wrap.append(h('div', { class: 'card block', style: { background: 'var(--card-2)', marginBottom: 0 } },
          h('div', { class: 'row', style: { alignItems: 'center' } },
            h('b', {}, 'Bloc répété'),
            h('div', { style: { width: '90px' } }, numField({ value: s.repeat, decimals: 0, onChange: v => { if (v > 0) { s.repeat = v; changed(); } } })),
            h('span', { class: 'muted' }, 'fois'),
            h('button', { class: 'iconbtn', onclick: () => { list.splice(i, 1); if (!list.length) list.push(seg()); draw(); changed(); } }, '×')),
          h('div', { class: 'stack', style: { marginTop: '8px' } }, s.of.map((_, k) => segRow(s.of, k, true))),
          h('button', { class: 'btn small ghost', style: { marginTop: '8px' }, onclick: () => { s.of.push(seg(s.of.at(-1))); draw(); changed(); } }, '+ segment dans le bloc')));
      } else wrap.append(segRow(list, i, false));
    });
    wrap.append(h('div', { class: 'row', style: { gap: '8px', justifyContent: 'flex-start' } },
      h('button', { class: 'btn small', onclick: () => { const last = [...list].reverse().find(x => !x.repeat); list.push(seg(last)); draw(); changed(); } }, '+ segment'),
      h('button', { class: 'btn small', onclick: () => {
        list.push({ repeat: 6, of: [{ min: 1, kmh: 10, grade: 0 }, { min: 1, kmh: 6, grade: 0 }] }); draw(); changed();
      } }, '+ alterné')),
    summary);
  };
  draw();
  changed();
  return wrap;
}
