/* Mi ENERGYA · service worker: abre sin internet (la guía de urgencias y
   tus servicios guardados siguen visibles). Red primero, copia de respaldo. */
const CACHE = 'mi-energya-v2';
const BASICO = ['/mi/', '/mi/index.html', '/tarifas.js', '/mi/manifest.webmanifest', '/mi/icono-192.png', '/mi/assets/iconos.css', '/mi/assets/Phosphor.woff2', '/mi/assets/Phosphor-Fill.woff2', '/mi/assets/geist-sans-latin-400-normal.woff2', '/mi/assets/geist-sans-latin-600-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASICO)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // la API del Mando nunca se cachea
  e.respondWith(fetch(e.request).then(n => { const c = n.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return n; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/mi/'))));
});
