/* ENERGYA Campo · service worker: la app abre sin señal; los datos viven en IndexedDB */
const CACHE = 'energya-campo-v10';
const BASICO = ['/campo/', '/campo/index.html', '/campo/manifest.webmanifest', '/campo/icono-192.png', '/campo/iconos.css?v=34', '/mi/assets/Phosphor.woff2', '/mi/assets/Phosphor-Fill.woff2', '/mi/assets/geist-sans-latin-400-normal.woff2', '/mi/assets/geist-sans-latin-600-normal.woff2',
  '/campo/imagenes.js?v=6', '/campo/motor.js?v=6', '/campo/pdf.js?v=6', '/campo/app-presupuestos.js?v=6',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASICO)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/') || u.hostname.endsWith('hf.space') || u.hostname.includes('nominatim')) return;
  if (u.hostname.includes('tile.openstreetmap.org')) {               // mapas: primero caché
    e.respondWith(caches.open(CACHE + '-tiles').then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { c.put(e.request, n.clone()); return n; }))));
    return;
  }
  e.respondWith(fetch(e.request).then(n => { const copia = n.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return n; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/campo/'))));
});
