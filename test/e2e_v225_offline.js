// v2.25 · F7 en navegador: descarga del sector, modo avión (context.setOffline), GPS y anotación sin señal. Servidor estático en :8769; servidor de mosaicos de prueba en :8771.
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { abrir } = require('./lib_e2e224.js');
// servidor de la app (con la política CSP ampliada solo para el servidor de mosaicos de prueba) en :8779
function servidorApp() {
  const raiz = path.join(__dirname, '..'), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
  return http.createServer((q, r) => {
    let f = path.join(raiz, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end('no'); } if (f.endsWith('index.html')) d = Buffer.from(d.toString().replace("img-src 'self'", "img-src 'self' http://localhost:8771").replace("connect-src 'self'", "connect-src 'self' http://localhost:8771")); r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  }).listen(8779);
}
async function correr(ancho, alto) {
  const app = servidorApp(); process.env.BASE_URL = 'http://localhost:8779/';
  let pedidos = 0; const jpg = fs.readFileSync(__dirname + '/datos/tile256.jpg');
  const srv = http.createServer((q, r) => { pedidos++; r.writeHead(200, { 'content-type': 'image/jpeg', 'access-control-allow-origin': '*' }); r.end(jpg); }).listen(8771);
  const t = await abrir({ viewport: { width: ancho, height: alto }, ctx: { serviceWorkers: 'allow', permissions: ['geolocation'], geolocation: { latitude: -30.7145, longitude: -71.3546 } } }), p = t.p, cap = n => p.screenshot({ path: `/tmp/f1_${ancho}_${n}.png` });
  await p.addInitScript(() => { let v; Object.defineProperty(window, 'CREA_CONFIG', { configurable: true, get: () => v, set: x => { x.mosaicosOffline = { url: 'http://localhost:8771/t/{z}/{y}/{x}.jpg', atribucion: '© Prueba', zmin: 15, zmax: 19 }; x.firebase = null; v = x; } }); });
  await t.demo();
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForSelector('#hdr-finca'); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  await p.waitForFunction(() => APP.P && APP.P.sectores.length > 0);
  await p.evaluate(() => APP.visitaTerreno.abrir()); await p.waitForSelector('[data-ss=bajar]');
  await p.click('[data-ss=bajar]'); await p.waitForTimeout(4000); await p.waitForSelector('[data-ss-ok]', { timeout: 30000 });
  const n = await p.evaluate(async () => (await (await caches.open('mosaicos-crea')).keys()).length); assert(n > 5, 'mosaicos en el Cache Storage: ' + n);
  assert(/zoom 15 a 19/.test(await p.textContent('[data-ss-ok]'))); await cap('f7_descargado');
  const antes = pedidos; await p.evaluate(() => APP.visitaTerreno.cerrar());
  // modo avión
  await t.ctx.setOffline(true); await p.reload(); await p.waitForSelector('#hdr-finca', { timeout: 20000 }); await p.waitForFunction(() => APP.P && APP.P.sectores.length > 0);
  await p.evaluate(() => APP.visitaTerreno.abrir()); await p.waitForSelector('.vt-bg .leaflet-tile-loaded', { timeout: 20000 }); await p.waitForTimeout(1500);
  const ok = await p.evaluate(() => [...document.querySelectorAll('.vt-bg img.leaflet-tile')].filter(i => i.complete && i.naturalWidth > 0).length); assert(ok > 0, 'mosaicos desde la caché sin internet: ' + ok);
  assert.strictEqual(pedidos, antes, 'sin internet no se pidió nada a la red'); await cap('f7_modo_avion');
  const gps = await p.evaluate(() => new Promise(r => navigator.geolocation.getCurrentPosition(x => r(x.coords.latitude), () => r(null)))); assert(gps != null, 'el GPS funciona sin internet');
  await p.fill('[data-vt-f=obs]', 'Anotado sin señal'); await p.click('.vt-form button[type=submit]'); await p.waitForTimeout(800);
  assert(await p.evaluate(() => APP.P.registros.some(r => /Anotado sin señal/.test(r.nota || ''))), 'lo anotado queda en el equipo');
  await p.evaluate(() => APP.guardarYa && APP.guardarYa()); await t.ctx.setOffline(false); await t.cerrar(); srv.close(); app.close(); return t.errs;
}
(async () => { let f = 0; for (const [w, h] of [[1280, 900], [380, 800]]) { const e = await correr(w, h); console.log(w, e.length ? e : 'sin errores'); if (e.length) f++; } process.exit(f ? 1 : 0); })().catch(e => { console.error(e); process.exit(1); });
