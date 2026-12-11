import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setupAutoUpdate } from '../src/updater.js';

function fakeSW(hasController) {
  const listeners = {};
  const reg = { update: vi.fn(async () => {}) };
  return {
    controller: hasController ? {} : null,
    addEventListener: (t, f) => { listeners[t] = f; },
    getRegistration: vi.fn(async () => reg),
    fire: t => listeners[t]?.(),
    reg,
  };
}

describe('mise à jour automatique', () => {
  let reload, sw;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    location.hash = '#/accueil';
    reload = vi.fn();
  });
  afterEach(() => vi.useRealTimers());

  const setup = (hasController = true) => { sw = fakeSW(hasController); return setupAutoUpdate({ sw, reload }); };

  it('recharge quand une nouvelle version prend la main', () => {
    setup();
    sw.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ne recharge pas à la toute première installation', () => {
    setup(false);
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
  });

  it('attend qu’une fenêtre de saisie soit fermée', () => {
    setup();
    const bg = document.createElement('div'); bg.className = 'sheet-bg'; document.body.append(bg);
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    bg.remove();
    vi.advanceTimersByTime(5000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('attend la fin d’une séance en cours (minuteur de repos)', () => {
    location.hash = '#/seance';
    setup();
    sw.fire('controllerchange');
    vi.advanceTimersByTime(60000);
    expect(reload).not.toHaveBeenCalled();
    location.hash = '#/accueil';
    vi.advanceTimersByTime(5000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ne recharge pas pendant la frappe dans un champ', () => {
    setup();
    const input = document.createElement('input'); document.body.append(input); input.focus();
    sw.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    input.blur();
    vi.advanceTimersByTime(5000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('cherche une mise à jour quand on revient dans l’appli', async () => {
    setup();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.runOnlyPendingTimersAsync();
    expect(sw.reg.update).toHaveBeenCalled();
  });
});
