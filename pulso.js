/* pulso.js — v26 · cuenta visitas e interacciones para el Mando Central.
   Sin cookies ni datos personales: un id aleatorio guardado en este navegador
   sirve sólo para contar "personas distintas". Ver /legal/privacidad/. */
(function () {
  var API = 'https://barolt666-mando-central-agentes-2.hf.space/api/web/evento';
  if (/bot|crawl|spider|lighthouse|headless/i.test(navigator.userAgent)) return;
  function id(k, store) {
    try {
      var v = store.getItem(k);
      if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); store.setItem(k, v); }
      return v;
    } catch (e) { return 'x' + Math.random().toString(36).slice(2); }
  }
  var V = id('energya_v', window.localStorage), S = id('energya_s', window.sessionStorage);
  var q = new URLSearchParams(location.search), utm = ['utm_source', 'utm_medium', 'utm_campaign']
    .map(function (k) { return q.get(k) || ''; }).filter(Boolean).join(' / ');
  function enviar(tipo, detalle) {
    var b = JSON.stringify({ tipo: tipo, ruta: location.pathname, ref: document.referrer || '', v: V, s: S,
                             utm: utm, detalle: (detalle || '').toString().slice(0, 400) });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(API, new Blob([b], { type: 'text/plain' }))) return;
    } catch (e) {}
    try { fetch(API, { method: 'POST', body: b, keepalive: true, mode: 'no-cors' }); } catch (e) {}
  }
  window.energyaPulso = enviar;
  enviar('visita');
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    var h = a.getAttribute('href') || '';
    if (/wa\.me|whatsapp\.com/i.test(h)) enviar('whatsapp', a.textContent.trim().slice(0, 60));
    else if (/^tel:/i.test(h)) enviar('llamada', h.slice(4));
    else if (/^mailto:/i.test(h)) enviar('correo', '');
  }, true);
})();
