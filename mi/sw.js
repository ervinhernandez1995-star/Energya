/* Mi ENERGYA · service worker: abre sin internet (la guía de urgencias y
   tus servicios guardados siguen visibles). Red primero, copia de respaldo. */
const CACHE = 'mi-energya-v14';
const MANDO = 'https://barolt666-mando-central-agentes-2.hf.space';
const BASICO = ['/mi/', '/mi/index.html', '/tarifas.js', '/mi/manifest.webmanifest', '/mi/icono-192.png', '/mi/assets/iconos.css', '/mi/assets/Phosphor.woff2', '/mi/assets/Phosphor-Fill.woff2', '/mi/assets/geist-sans-latin-400-normal.woff2', '/mi/assets/geist-sans-latin-600-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASICO)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'mi-energya-iid').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // la API del Mando nunca se cachea
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/pagar') || u.pathname.startsWith('/cuenta')) return;   // cobros y cuenta: siempre directo a la red
  e.respondWith(fetch(e.request).then(n => { const c = n.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return n; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/mi/'))));
});

/* v35 · avisos de beneficios: el aviso llega vacío y aquí se pregunta cuál es */
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let titulo = 'Tienes algo nuevo en Mi ENERGYA', cuerpo = 'Toca para verlo.', tag = 'energya';
    try {
      const r = await (await caches.open('mi-energya-iid')).match('/mi/__iid');
      const iid = r ? await r.text() : '';
      if (iid) {
        const d = await (await fetch(MANDO + '/api/app/ofertas?iid=' + iid, { cache: 'no-store' })).json();
        const o = (d.ofertas || []).find(x => x.estado === 'enviada') || (d.ofertas || [])[0];
        if (o) { titulo = o.titulo; cuerpo = o.texto; tag = 'oferta-' + o.id; }
      }
    } catch (_) {}
    await self.registration.showNotification(titulo, { body: cuerpo, tag, icon: '/mi/icono-192.png', badge: '/mi/icono-192.png', data: { url: '/mi/#inicio' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/mi/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(c => c.url.includes('/mi/'));
    return w ? w.focus().then(c => c.navigate ? c.navigate(url) : c) : self.clients.openWindow(url);
  }));
});
