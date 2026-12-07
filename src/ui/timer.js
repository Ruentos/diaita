import { h } from './dom.js';

let active = null;

/** Chrono de repos en bandeau. Un seul à la fois ; relancer remplace l'ancien. */
export function restTimer(seconds, onEnd) {
  stopTimer();
  let end = Date.now() + seconds * 1000;
  const big = h('div', { class: 'big num' });
  const bar = h('div', { class: 'timerbar' },
    h('div', { class: 'grow' }, h('div', { class: 'lab', style: { margin: 0 } }, 'Repos'), big),
    h('button', { class: 'btn small', onclick: () => { end += 15000; tick(); } }, '+15 s'),
    h('button', { class: 'btn small primary', onclick: () => finish(false) }, 'Passer'));
  const tick = () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    big.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (left <= 0) finish(true);
  };
  const finish = rang => {
    clearInterval(id);
    bar.remove();
    active = null;
    if (rang) navigator.vibrate?.([200, 100, 200]);
    onEnd?.(rang);
  };
  const id = setInterval(tick, 250);
  tick();
  document.body.append(bar);
  active = { finish };
  return active;
}

export function stopTimer() { active?.finish(false); }
