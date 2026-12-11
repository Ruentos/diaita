// Mise à jour automatique : quand une nouvelle version a été téléchargée et prend la main,
// on recharge la page, mais seulement à un moment sans risque (aucune saisie ouverte,
// pas de séance en cours). Au retour dans l'appli, on vérifie s'il existe une nouvelle version.

const RETRY_MS = 5000;

export function setupAutoUpdate({ sw = navigator.serviceWorker, reload = () => location.reload(), doc = document, win = window } = {}) {
  let hadController = !!sw.controller;
  let pending = false;
  let timer = null;

  const safe = () =>
    !doc.querySelector('.sheet-bg')
    && !['INPUT', 'TEXTAREA', 'SELECT'].includes(doc.activeElement?.tagName)
    && !/^#\/seance(\/|$)/.test(win.location.hash); // séance en cours : minuteur de repos en mémoire

  const tryReload = () => {
    if (!pending || !safe()) return;
    pending = false;
    clearInterval(timer);
    reload();
  };

  sw.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; } // première installation : rien à recharger
    pending = true;
    tryReload();
    if (pending && !timer) timer = setInterval(tryReload, RETRY_MS);
  });

  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState !== 'visible') return;
    Promise.resolve(sw.getRegistration?.()).then(r => r?.update()).catch(() => {});
    tryReload();
  });
  win.addEventListener('hashchange', tryReload);

  return { tryReload };
}
