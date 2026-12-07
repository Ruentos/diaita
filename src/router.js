// Routeur à hash : #/accueil, #/seance, #/reglages…
export const routes = [
  { path: 'accueil', label: 'Accueil', icon: '⌂' },
  { path: 'seances', label: 'Séances', icon: '◆' },
  { path: 'repas', label: 'Repas', icon: '◐' },
  { path: 'corps', label: 'Corps', icon: '◎' },
  { path: 'stats', label: 'Stats', icon: '▲' },
];

const handlers = [];

/** Lit le hash courant : { path, params: string[] } */
export function current() {
  const raw = (location.hash || '#/accueil').replace(/^#\/?/, '');
  const [path, ...params] = raw.split('/').map(decodeURIComponent);
  return { path: path || 'accueil', params };
}

export function navigate(path) {
  const target = '#/' + path.replace(/^#?\/?/, '');
  if (location.hash === target) handlers.forEach(h => h(current()));
  else location.hash = target;
}

export function onRoute(handler) {
  handlers.push(handler);
  if (handlers.length === 1) addEventListener('hashchange', () => handlers.forEach(h => h(current())));
}
