/* JustePrix — Service Worker : cache hors-ligne des dernières recherches.
 * Stratégie : network-first pour /api/search (fallback cache), cache-first pour l'app. */

const CACHE = 'justeprix-v2';
const APP_ASSETS = [
  '/', '/index.html', '/app.js', '/style.css', '/manifest.json',
  '/i18n.js', '/offline.html',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // Réponses API : réseau d'abord, cache en secours (hors-ligne)
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request).then(hit => hit || new Response(
          JSON.stringify({ status: 'hors_ligne', message: 'Hors connexion : aucune donnée en cache pour cette recherche.' }),
          { headers: { 'Content-Type': 'application/json' } }
        )))
    );
    return;
  }

  // Fichiers de l'app : cache d'abord (rapide même en connexion lente)
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match('/offline.html')))
  );
});
