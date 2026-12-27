import './styles/tokens.css';
import './styles/base.css';
import { routes, current, onRoute, navigate } from './router.js';
import { getProfile } from './state.js';
import * as onboarding from './screens/onboarding.js';
import * as settings from './screens/settings.js';
import * as programs from './screens/programs.js';
import * as session from './screens/session.js';
import * as meals from './screens/meals.js';
import * as body from './screens/body.js';
import * as home from './screens/home.js';
import * as stats from './screens/stats.js';
import { setupAutoUpdate } from './updater.js';

// Chaque écran exporte render(container, params).
const screens = {
  bienvenue: onboarding,
  reglages: settings,
  seances: programs,
  programme: { render: programs.renderProgram },
  modele: { render: programs.renderTemplate },
  seance: session,
  'seance-vue': { render: session.renderView },
  'seance-modif': { render: session.renderEdit },
  repas: meals,
  corps: body,
  accueil: home,
  stats,
};

const app = document.getElementById('app');
const tabs = document.getElementById('tabs');
const TAB_OF = { seance: 'seances', 'seance-vue': 'seances', 'seance-modif': 'seances', programme: 'seances', modele: 'seances', reglages: 'accueil' };

function renderTabs(path) {
  tabs.innerHTML = '';
  const on = TAB_OF[path] || path;
  for (const r of routes) {
    const a = document.createElement('a');
    a.href = '#/' + r.path;
    a.className = on === r.path ? 'on' : '';
    a.innerHTML = `<span>${r.icon}</span>${r.label}`;
    tabs.append(a);
  }
}

let rendering = 0;
async function show({ path, params }) {
  const ticket = ++rendering;
  if (path !== 'bienvenue' && !(await getProfile())) return navigate('bienvenue');
  renderTabs(path);
  const screen = screens[path];
  // Conteneur neuf par affichage : les écrans peuvent s'y redessiner eux-mêmes.
  const view = document.createElement('div');
  app.replaceChildren(view);
  scrollTo(0, 0);
  if (screen) await screen.render(view, params);
  else view.innerHTML = `<h1>${routes.find(r => r.path === path)?.label ?? 'Diaita'}</h1><p class="muted">Bientôt.</p>`;
  if (ticket !== rendering) view.remove(); // une autre navigation a eu lieu entre-temps
  if (path === 'bienvenue') tabs.innerHTML = '';
}

export function refresh() { return show(current()); }

onRoute(show);
refresh();
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js');
  setupAutoUpdate();
}
