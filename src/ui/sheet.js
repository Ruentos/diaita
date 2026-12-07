import { h } from './dom.js';

/**
 * Ouvre un panneau en bas d'écran. build(close) renvoie le contenu.
 * La promesse se résout avec la valeur passée à close(value) (undefined si on tape à côté).
 */
export function openSheet(build) {
  return new Promise(resolve => {
    const bg = h('div', { class: 'sheet-bg' });
    const sheet = h('div', { class: 'sheet', role: 'dialog' }, h('div', { class: 'grab' }));
    const close = value => {
      bg.remove();
      document.body.style.overflow = '';
      removeEventListener('popstate', onBack);
      resolve(value);
    };
    const onBack = () => close();
    bg.addEventListener('click', e => { if (e.target === bg) close(); });
    sheet.append(build(close));
    bg.append(sheet);
    document.body.append(bg);
    document.body.style.overflow = 'hidden';
    addEventListener('popstate', onBack, { once: true });
  });
}

export function confirmSheet(text, { ok = 'Confirmer', danger = false } = {}) {
  return openSheet(close => h('div', {},
    h('p', { style: { fontSize: '17px' } }, text),
    h('button', { class: `btn block ${danger ? 'danger' : 'primary'}`, onclick: () => close(true) }, ok),
    h('button', { class: 'btn block ghost', onclick: () => close(false) }, 'Annuler')));
}
