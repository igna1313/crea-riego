/* Water Budget · Service worker: la aplicación abre sin conexión (en el campo) y siempre prefiere la versión más nueva.
 * Estrategia: red primero (con 6 s de espera) y, si no hay conexión, la copia guardada.
 * Solo guarda archivos de este sitio; nunca datos de Firebase, mapas ni imágenes satelitales. */
const VERSION = '2.48.0';
const CACHE = 'crea-riego-' + VERSION;
const BASE = [
  './', 'index.html', 'config.js', 'manifest.webmanifest', 'css/style.css', 'css/v219.css', 'css/v220.css', 'css/v222.css', 'css/v224.css', 'css/v225.css', 'css/v233.css', 'css/v2351.css', 'css/v236.css', 'css/v247.css', 'css/v248.css', 'css/seguridad.css', 'privacidad.html', 'terminos.html', 'js/tema.js',
  'js/engine.js', 'js/state.js', 'js/charts.js', 'js/io.js', 'js/cdse.js', 'js/geo.js', 'js/kml.js', 'js/muestreo.js', 'js/almacen.js', 'js/uso.js', 'js/auth.js', 'js/app.js',
  'js/vistas1.js', 'js/vistas2.js', 'js/vistas3.js', 'js/cem.js', 'js/agrupar.js', 'js/sector.js', 'js/sector2.js', 'js/auto.js', 'js/puntos.js', 'js/navegar.js', 'js/exportar.js', 'js/registro.js', 'js/cuenta.js', 'js/admin.js', 'js/mapacampo.js', 'js/calc213.js', 'js/ui213.js', 'js/ui222.js', 'js/sonda213.js', 'js/frio.js', 'js/lp.js', 'js/lpriego.js', 'js/lpui.js', 'js/hist4.js', 'js/hist4ui.js', 'js/editar220.js', 'js/vigorcem.js', 'js/ubicar.js', 'js/guia.js', 'js/reportes.js', 'js/planilla_xlsx.js', 'js/validar.js', 'js/asistente.js', 'js/aviso.js', 'js/plan.js', 'js/xilema.js', 'js/temporada.js', 'js/visita.js', 'js/pronostico.js', 'js/comparar.js', 'js/sinsenal.js', 'js/push.js', 'js/riego233.js', 'js/riego233ui.js', 'js/turnos.js', 'js/calendario.js', 'js/anexo3.js', 'js/zonas.js', 'js/regaf.js', 'js/afvariedad.js', 'js/cartografia.js', 'js/tablas.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/geoman/leaflet-geoman.min.js', 'vendor/geoman/leaflet-geoman.css',
  'vendor/proj4.js', 'vendor/geotiff.js', 'vendor/xlsx.full.min.js', 'img/icono-192.png', 'img/icono-512.png',
  'data/clima/estaciones.json'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(BASE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => { })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('crea-riego-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Mapa sin conexión (F7): los mosaicos que el usuario descargó con «Descargar el sector para usar sin internet» viven en la caché 'mosaicos-crea'
 * (nombre sin el prefijo 'crea-riego-' para que no se borre al actualizar). Se sirven primero desde ahí; lo que no está se pide a la red como siempre. */
const MOSAICOS = 'mosaicos-crea';
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method === 'GET' && u.origin !== self.location.origin && r.destination === 'image') {
    e.respondWith(caches.open(MOSAICOS).then(c => c.match(r, { ignoreVary: true })).then(m => m || fetch(r)).catch(() => fetch(r)));
    return;
  }
  if (r.method !== 'GET' || u.origin !== self.location.origin || u.pathname.endsWith('/sw.js') || u.pathname.endsWith('/version.json') || u.pathname.includes('/data/clima/hora/') || u.pathname.includes('/data/clima/inia/hora/')) return; // datos horarios: siempre de la red, nunca precache ni copia
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const red = fetch(r).then(resp => { if (resp && resp.ok && resp.type === 'basic') cache.put(r, resp.clone()); return resp; });
    const guardada = () => cache.match(r, { ignoreSearch: true }).then(c => c || (r.mode === 'navigate' ? cache.match('index.html') : null));
    // si la red tarda más de 6 s y hay copia, se usa la copia (la red sigue actualizándola por detrás)
    const lenta = new Promise(res => setTimeout(async () => { const c = await guardada(); if (c) res(c); }, 6000));
    try { return await Promise.race([red, lenta]); }
    catch (err) { const c = await guardada(); if (c) return c; throw err; }
  })());
});

/* Avisos push con la app cerrada (F6): el servidor (scripts/avisos.js) manda solo datos {title, body, url, fid}; aquí se arma la notificación. */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { data: { body: e.data ? e.data.text() : '' } }; }
  const n = d.notification || {}, dt = d.data || {};
  e.waitUntil(self.registration.showNotification(dt.title || n.title || 'Water Budget', { body: dt.body || n.body || '', icon: 'img/icono-192.png', badge: 'img/icono-192.png', tag: 'crea-semana-' + (dt.fid || ''), data: { url: dt.url || './#inicio' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const c = l.find(x => 'focus' in x); return c ? c.focus() : self.clients.openWindow(url); }));
});
