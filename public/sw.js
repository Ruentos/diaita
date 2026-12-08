// Cache hors connexion de Diaita. Le build ajoute une empreinte à VERSION (vite.config.js) :
// chaque mise en ligne installe un cache neuf. Incrémenter VERSION seulement si ce fichier change de logique.
const VERSION = "diaita-v1";

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const list = await fetch("precache.json", { cache: "no-store" }).then(r => r.json());
    const cache = await caches.open(VERSION);
    // cache: 'reload' : jamais une vieille copie du cache HTTP (Pages garde 10 min) mélangée aux nouveaux fichiers.
    await cache.addAll(list.map(u => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cache d'abord. Un fichier déjà en cache n'est jamais réécrit ici : les mises à jour arrivent
// uniquement par l'installation d'un nouveau service worker (VERSION change à chaque build),
// ce qui garde index.html et ses fichiers toujours assortis, même hors connexion.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok) cache.put(e.request, res.clone());
    return res;
  }));
});
