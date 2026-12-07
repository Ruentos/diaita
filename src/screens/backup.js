import { h } from '../ui/dom.js';

// Section sauvegarde des réglages (complétée en Task 15).
export async function backupSection() {
  return h('div', {}, h('h2', {}, 'Sauvegarde'), h('p', { class: 'muted small' }, 'Bientôt.'));
}
