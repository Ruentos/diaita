// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

function loadSW({ cached = {} } = {}) {
  const handlers = {};
  const store = new Map(Object.entries(cached));
  const cache = {
    addAll: vi.fn(async reqs => { for (const r of reqs) store.set(typeof r === 'string' ? r : r.url, 'net:' + (r.url ?? r)); }),
    match: vi.fn(async req => store.get(req.url ?? req)),
    put: vi.fn(async (req, res) => { store.set(req.url ?? req, res); }),
  };
  const env = {
    self: { addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting: vi.fn(), clients: { claim: vi.fn() } },
    caches: { open: vi.fn(async () => cache), keys: vi.fn(async () => []), delete: vi.fn() },
    fetch: vi.fn(async req => {
      if (String(req.url ?? req).endsWith('precache.json')) return { json: async () => ['./', 'assets/app.js'] };
      return { ok: true, clone() { return this; }, body: 'net' };
    }),
    location: { origin: 'https://ruentos.github.io', href: 'https://ruentos.github.io/diaita/sw.js' },
  };
  new Function('self', 'caches', 'fetch', 'location', 'Request', SRC)(env.self, env.caches, env.fetch, env.location,
    class { constructor(u, o = {}) { this.url = new URL(u, env.location.href).href; this.cache = o.cache; this.method = 'GET'; } });
  const run = async (type, request) => {
    let p; let resp;
    handlers[type]({ request, waitUntil: x => { p = x; }, respondWith: x => { resp = x; } });
    await p; return resp && (await resp);
  };
  return { env, cache, store, run };
}

describe('service worker', () => {
  it('installe en contournant le cache HTTP (pas d\'ancien index.html avec les nouveaux fichiers)', async () => {
    const { cache, run } = loadSW();
    await run('install');
    const reqs = cache.addAll.mock.calls[0][0];
    expect(reqs.length).toBe(2);
    for (const r of reqs) expect(r.cache).toBe('reload');
  });
  it('fichier en cache : servi tel quel, sans réécriture en arrière-plan', async () => {
    const url = 'https://ruentos.github.io/diaita/';
    const { env, cache, run } = loadSW({ cached: { [url]: 'cached-index' } });
    const res = await run('fetch', { url, method: 'GET' });
    expect(res).toBe('cached-index');
    expect(env.fetch).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });
  it('fichier absent du cache : réseau, puis mis en cache', async () => {
    const url = 'https://ruentos.github.io/diaita/icon-512.png';
    const { env, cache, run } = loadSW();
    const res = await run('fetch', { url, method: 'GET' });
    expect(env.fetch).toHaveBeenCalled();
    expect(res.body).toBe('net');
    expect(cache.put).toHaveBeenCalled();
  });
});
