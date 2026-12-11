// v2.16 · puntos de muestreo SIEMPRE en la zona de mayor área, con imagen Sentinel-2 REAL (Earth Search) del sector de la finca de ejemplo,
// y migración de un proyecto con conjuntos guardados con versiones anteriores (repartidos por todas las zonas). Capturas /tmp/v216_*.png
// Uso: python3 -m http.server 8769 (en la raíz del repo) y  node test/e2e_v216.js   (necesita red hacia earth-search.aws.element84.com y sentinel-cogs)
const assert = require('assert'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/', FECHA = process.env.FECHA || '2026-10-24';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => APP.VERSION), '2.19.0');
  // 1) imagen Sentinel-2 real del Sector 1 (~2,6 ha) → zonas por silueta
  const r1 = await p.evaluate(async fecha => {
    const A = APP, s = A.P.sectores[0]; await Geo.ensureProj4();
    const esc = (await Geo.buscarEscenas([s], fecha, fecha, 60, 'earth-search')).find(x => x.fecha === fecha); if (!esc) throw new Error('no hay escena ' + fecha);
    const res = await Geo.indicesEscena(esc, [s], ['ndvi'], () => { }, A.opcionesCalc()); A.registrarNDVI(res, 'Sentinel-2'); A.P.ndvi.mapas[res.fecha].escena = { id: esc.id, tile: esc.tile, nubes: esc.nubes };
    const cap = A.capaActual({ fecha, indice: 'ndvi' }), zs = A.zonasSuaves(cap, 'grupos'), si = cap.sids.indexOf(s.id);
    return { sid: s.id, escena: esc.id, nubes: esc.nubes, areaHa: s.areaHa, zonas: zs.zonas[si].map(z => ({ c: z.c, ha: +z.areaHa.toFixed(3), media: +z.media.toFixed(3) })), pix: cap.pix.filter(q => q[2] === si).length, res: cap.res };
  }, FECHA);
  console.log('imagen real:', JSON.stringify(r1)); assert(r1.zonas.length >= 2, 'el sector debe tener al menos 2 zonas');
  const mayor = r1.zonas.slice().sort((a, b) => b.ha - a.ha)[0].c, sid = r1.sid;
  // 2) conjuntos antiguos (repartidos por zonas) como los guardados antes de v2.14: sin marca gen/usr
  const viejo = await p.evaluate(async ({ fecha, sid }) => {
    const A = APP, s = A.P.sectores[0], cap = A.capaActual({ fecha, indice: 'ndvi' }), zs = A.zonasSuaves(cap, 'grupos'), si = cap.sids.indexOf(sid);
    const ctx = { sid, nombre: s.nombre, cap, zs, si, tipo: 'fecha', etiqueta: `${cap.D.nombre} · ${fecha}`, fecha, onPintar: () => { } };
    const a = await A.generarMuestreo(ctx, { modo: 'total', n: 6, sepM: 20 }), b = await A.generarMuestreo(Object.assign({}, ctx, { etiqueta: 'NDVI · otra' }), { modo: 'zona', n: 1, sepM: 20 });
    [a, b].forEach(x => { delete x.gen; delete x.usr; delete x.info; x.modo = x === a ? 'total' : 'zona'; });
    b.ver = false; A.P.muestreo = A.P.muestreo || {}; A.P.muestreo[sid] = [a, b]; A.pintarPuntosMapa();
    return { zonasA: a.puntos.map(q => q.zona), zonasB: b.puntos.map(q => q.zona), colores: a.colores };
  }, { fecha: FECHA, sid });
  console.log('conjunto antiguo (zona de cada punto):', JSON.stringify(viejo)); assert(new Set(viejo.zonasA).size >= 2, 'el conjunto antiguo debe estar disperso en varias zonas (reproduce el error)');
  // 3) guardar → JSON → reabrir el proyecto (carga y migración)
  await p.evaluate(async () => { const A = APP, copia = JSON.parse(JSON.stringify(A.P)); await A.abrirProyecto(Estado.validarProyecto(copia) && copia, false); });
  await p.waitForFunction(sid => { const L = (APP.P.muestreo || {})[sid] || []; return L.length && L.every(x => x.modo === 'mayor'); }, sid, { timeout: 60000 });
  const d = await p.evaluate(sid => (APP.P.muestreo[sid] || []).map(x => ({ modo: x.modo, gen: x.gen, usr: x.usr, n: x.puntos.length, zonas: [...new Set(x.puntos.map(q => q.zona))], infoZona: x.info && x.info.zona, antiguo: APP.muestreoAntiguo(x), colores: [...new Set(x.puntos.map(q => q.zona))].length })), sid);
  console.log('tras abrir el proyecto:', JSON.stringify(d));
  d.forEach(x => { assert(!x.antiguo && x.modo === 'mayor' && x.gen === 216 && x.zonas.length === 1 && x.zonas[0] === mayor && x.infoZona === mayor, 'todos los puntos en la zona de mayor área ' + JSON.stringify(x)); });
  assert.strictEqual(d[0].n, 6);
  // 4) panel del sector (botón de la barra / lista / popup abren el mismo panel): pines del mismo color y numerados
  await p.evaluate(sid => { location.hash = 'campo'; APP.abrirSector(sid, { seccion: 'muestreo' }); }, sid);
  await p.waitForSelector('#sp-pm-box [data-zmayor]', { timeout: 60000 }); await p.waitForTimeout(3500);
  const pins = await p.evaluate(() => [...document.querySelectorAll('#sp-bg .pin-ico svg')].map(s => ({ fill: s.querySelector('path').getAttribute('fill'), n: s.querySelector('text').textContent })));
  console.log('pines en el mapa del sector:', JSON.stringify(pins)); assert.strictEqual(pins.length, 6); assert.strictEqual(new Set(pins.map(q => q.fill)).size, 1, 'mismo color'); assert.deepStrictEqual(pins.map(q => q.n).sort(), ['1', '2', '3', '4', '5', '6']);
  const txt = await p.innerText('#sp-pm-box'); assert(/Zona de mayor área: Z\d/.test(txt), txt.slice(0, 400));
  await p.evaluate(() => { const e = document.querySelector('#sp-sec-pm'); e && e.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(600);
  await p.screenshot({ path: '/tmp/v216_muestreo.png' });
  // 5) repartir solo si el usuario lo elige: se marca y no se migra al reabrir
  const u = await p.evaluate(async ({ fecha, sid }) => {
    const A = APP, s = A.P.sectores[0], cap = A.capaActual({ fecha, indice: 'ndvi' }), zs = A.zonasSuaves(cap, 'grupos'), si = cap.sids.indexOf(sid);
    const ctx = { sid, nombre: s.nombre, cap, zs, si, tipo: 'fecha', etiqueta: `${cap.D.nombre} · repartido`, fecha, onPintar: () => { } };
    A.guardarMuestreo(sid, await A.generarMuestreo(ctx, { modo: 'total', n: 6, sepM: 20 }));
    const copia = JSON.parse(JSON.stringify(A.P)); await A.abrirProyecto(copia, false); await new Promise(r => setTimeout(r, 4000));
    const x = A.P.muestreo[sid].find(q => q.etiqueta.endsWith('repartido')); return { modo: x.modo, usr: x.usr, gen: x.gen, zonas: [...new Set(x.puntos.map(q => q.zona))].length, antiguo: A.muestreoAntiguo(x) };
  }, { fecha: FECHA, sid });
  console.log('repartir elegido por el usuario:', JSON.stringify(u)); assert(u.modo === 'total' && u.usr === true && u.gen === 216 && !u.antiguo);
  assert(!errs.length, errs.join('\n')); console.log('OK e2e v2.17 muestreo'); await b.close();
})().catch(e => { console.error('FALLO', e); process.exit(1); });
