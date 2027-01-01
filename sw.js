/* Garde l'app utilisable hors ligne. Les données d'Intervals ne passent jamais par ce cache. */
const CACHE = 'forme-sante-v2';
const FICHIERS = ['./', 'index.html', 'app.css', 'd3.js', 'moteur.js', 'app.js', 'manifest.webmanifest', 'icones/icone-192.png', 'icones/icone-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('forme-sante-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, k))); } return r; })
    .catch(async () => (await caches.match(e.request, {ignoreSearch: true})) || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
