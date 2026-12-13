/* République du Bénin — MEMP — Application CP — Service worker (mode hors ligne)
   Conception : Maître Aimé FACHOLA — Tél. +229 01 96 51 03 33 */
// Préfixe propre à chaque application (même domaine github.io pour l'application CP et ses jumelles)
const PREFIX = 'memp-cp-' + new URL(self.registration.scope).pathname.replace(/[^a-z0-9]+/gi, '-') + '-';
// Empreinte de la publication (écrite par tools/gen-assets.mjs) : sw.js change à chaque mise à jour, les appareils la reçoivent.
const BUILD = 'a23975472164';
const CACHE = PREFIX + BUILD;   // une seule version servie à la fois : jamais de mélange ancien / nouveau

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const res = await fetch('sw-assets.json', { cache: 'no-store' });
    const { files } = await res.json();
    const cache = await caches.open(CACHE);
    await Promise.all(files.map(async (f) => { try { await cache.add(new Request(f, { cache: 'reload' })); } catch (e) { /* fichier optionnel manquant */ } }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // application jumelle publiée dans un sous-dossier (dosp/) : elle a son propre service worker
  const sousApp = new URL(req.url).pathname.slice(new URL(self.registration.scope).pathname.length).split('/')[0];
  if (['dosp', 'edugestion', 'edugestion-master'].includes(sousApp)) return;   // applications publiées dans un sous-dossier : leur propre service worker
  // contenu pédagogique (gros fichiers par cours) : mis en cache par le module lui-même (js/pedagogie.js), version par version
  if (new URL(req.url).pathname.includes('/data/pedagogie/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.status === 200) cache.put(req, res.clone());
      return res;
    } catch (e) {
      if (req.mode === 'navigate') return (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
      return Response.error();
    }
  })());
});

// mise a jour automatique : la page peut demander l'activation immediate de la nouvelle version
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
