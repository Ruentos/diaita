import './styles/tokens.css';
import './styles/base.css';
import { routes, current, onRoute } from './router.js';

// Chaque écran exporte render(container, params). Les écrans sont branchés ici au fur et à mesure.
const screens = {};
export function registerScreen(path, mod) { screens[path] = mod; }

const app = document.getElementById('app');
const tabs = document.getElementById('tabs');

function renderTabs(path) {
  tabs.innerHTML = '';
  for (const r of routes) {
    const a = document.createElement('a');
    a.href = '#/' + r.path;
    a.className = path === r.path ? 'on' : '';
    a.innerHTML = `<span>${r.icon}</span>${r.label}`;
    tabs.append(a);
  }
}

async function show({ path, params }) {
  renderTabs(path);
  const screen = screens[path];
  app.innerHTML = '';
  scrollTo(0, 0);
  if (screen) await screen.render(app, params);
  else app.innerHTML = `<h1>${routes.find(r => r.path === path)?.label ?? 'Diaita'}</h1><p class="muted">Bientôt.</p>`;
}

export function refresh() { return show(current()); }

export function start() {
  onRoute(show);
  refresh();
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js');
  }
}

start();
