// Cache hors connexion de Diaita. Le build ajoute une empreinte à VERSION (vite.config.js) :
// chaque mise en ligne installe un cache neuf. Incrémenter VERSION seulement si ce fichier change de logique.
const VERSION = "diaita-v1";

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const list = await fetch("precache.json", { cache: "no-store" }).then(r => r.json());
    const cache = await caches.open(VERSION);
    await cache.addAll(list);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cache d'abord (marche hors connexion), puis rafraîchit le cache en arrière-plan.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true, ignoreVary: true });
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
