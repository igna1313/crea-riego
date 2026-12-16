// v2.36 · Huecos del mapa del índice (mosaico + rayado gris + cobertura) y KMZ de puntos de muestreo, con Sentinel-2 REAL (Earth Search).
// Uso: python3 -m http.server 8766 (en la raíz) y  node test/e2e_v236.js   (URL=… TAG=antes|despues para las capturas /tmp/m1_<TAG>_*.png). Necesita red.
const assert = require('assert'), { chromium } = require('playwright'), fs = require('fs');
const URL = process.env.URL || 'http://localhost:8766/', TAG = process.env.TAG || 'despues', FECHA = process.env.FECHA || '2026-10-24', NUEVO = TAG !== 'antes';
// Polígonos de prueba (lon, lat, lado en m) sobre el borde del barrido de la órbita del 24-oct-2026 en el tile 19JBG (el dato termina en una diagonal)
const PRUEBAS = [['Grande en el borde', -71.9227, -30.30, 3000], ['Casi vacío (esquina)', -71.9548, -30.40, 1200]];
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  console.log('versión', await p.evaluate(() => APP.VERSION));
  const res = await p.evaluate(async ({ pruebas, fecha }) => {
    const A = APP; await Geo.ensureProj4();
    const cuad = (lo, la, m) => { const d = m / 2 / 111320, dl = d / Math.cos(la * Math.PI / 180); return { type: 'Polygon', coordinates: [[[lo - dl, la - d], [lo + dl, la - d], [lo + dl, la + d], [lo - dl, la + d], [lo - dl, la - d]]] }; };
    A.P.sectores = pruebas.map(([n, lo, la, m]) => Estado.sectorNuevo({ nombre: n, variedad: 'Chardonnay', geom: cuad(lo, la, m), areaHa: +(m * m / 1e4).toFixed(2) }));
    A.P.finca.lat = pruebas[0][2]; A.P.finca.lon = pruebas[0][1]; A.P.ndvi.mapas = {}; A.P.ndvi.porSector = {}; A.P.muestreo = {}; A.P.ndvi.auto = { activo: false, confirmado: 'despues' };
    const sec = A.P.sectores, out = [];
    const es = (await Geo.buscarEscenas(sec, fecha, fecha, 100, 'earth-search')).find(x => x.fecha === fecha); if (!es) throw new Error('sin escena');
    const r = await Geo.indicesEscena(es, sec, ['ndvi'], () => { }, A.opcionesCalc()); A.registrarNDVI(r, 'Sentinel-2'); A.P.ndvi.mapas[r.fecha].escena = { id: es.id, tile: es.tile, nubes: es.nubes };
    sec.forEach(s => { const q = r.porSector[s.id]; out.push({ sector: s.nombre, total: q.total, validos: q.vals.length, nubes: q.nubes, sinDato: q.sinDato, borde: q.borde, cobertura: Math.round(q.vals.length / (q.total - q.borde) * 100) }); });
    A.cambio(); return { escena: es.id, mosaico: (es.mosaico || []).map(o => o.tile), out };
  }, { pruebas: PRUEBAS, fecha: FECHA });
  console.log(TAG, JSON.stringify(res));
  await p.evaluate(() => { location.hash = 'campo'; }); await p.waitForSelector('#map-holder .leaflet-container', { timeout: 30000 }); await p.waitForTimeout(3500);
  await p.evaluate(() => { const g = Geo.bboxGeoms([APP.P.sectores[0].geom]); Geo.map.fitBounds([[g[1], g[0]], [g[3], g[2]]], { padding: [30, 30], animate: false }); document.querySelector('#map-holder').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(5500);
  await p.screenshot({ path: `/tmp/m1_${TAG}_hueco_mapa.png` });
  if (NUEVO) {
    assert(await p.$('.leyenda-sindato'), 'la leyenda dice «Sin dato: nube/borde de escena»'); assert((await p.innerText('.leyenda-sindato')).includes('Sin dato: nube/borde de escena'));
    assert(await p.$('path.sin-dato'), 'hay rayado gris en el mapa');
  }
  // panel del sector (cobertura y rayado en el mini mapa)
  await p.evaluate(() => APP.abrirSector(APP.P.sectores[1].id)); await p.waitForSelector('.sp .leaflet-container', { timeout: 20000 }); await p.waitForTimeout(5000);
  await p.screenshot({ path: `/tmp/m1_${TAG}_hueco_sector.png` });
  if (NUEVO) { const t = await p.innerText('.sp'); console.log('panel:', (/Cobertura del sector: \d+ %/.exec(t) || ['(no aparece)'])[0]); assert(/Cobertura del sector: \d+ %/.test(t)); assert(await p.$('.sp path.sin-dato')); }
  await p.evaluate(() => APP.cerrarSector());
  if (NUEVO) {
    // KMZ: puntos de muestreo del sector con índice real → botón visible → descarga → KMZ válido
    const info = await p.evaluate(async fecha => {
      const A = APP, s = A.P.sectores[0], cap = A.capaActual({ fecha, indice: 'ndvi' }), zs = A.zonasSuaves(cap, 'grupos'), si = cap.sids.indexOf(s.id);
      const ctx = { sid: s.id, nombre: s.nombre, cap, zs, si, tipo: 'fecha', etiqueta: `${cap.D.nombre} · ${fecha}`, fecha, onPintar: () => { } };
      const ns = await A.generarMuestreo(ctx, { modo: 'mayor', n: 6, sepM: 20 }); A.guardarMuestreo(s.id, ns); ns.ver = true; A.cambio();
      const s2 = A.P.sectores[1], cap2 = A.capaActual({ fecha, indice: 'ndvi' }), zs2 = A.zonasSuaves(cap2, 'grupos'), si2 = cap2.sids.indexOf(s2.id);
      let n2 = 0; try { const ns2 = await A.generarMuestreo({ sid: s2.id, nombre: s2.nombre, cap: cap2, zs: zs2, si: si2, tipo: 'fecha', etiqueta: `${cap2.D.nombre} · ${fecha}`, fecha, onPintar: () => { } }, { modo: 'mayor', n: 4, sepM: 20 }); A.guardarMuestreo(s2.id, ns2); n2 = ns2.puntos.length; } catch (e) { n2 = 'err ' + e.message; }
      return { n1: ns.puntos.length, n2 };
    }, FECHA);
    console.log('puntos', JSON.stringify(info));
    await p.evaluate(() => APP.abrirSector(APP.P.sectores[0].id, { seccion: 'muestreo' })); await p.waitForSelector('[data-kmz="sec"]', { timeout: 20000 }); await p.waitForTimeout(1500);
    await p.locator('[data-kmz="sec"]').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/m1_boton_kmz.png' });
    const [d1] = await Promise.all([p.waitForEvent('download'), p.click('[data-kmz="sec"]')]); const f1 = '/tmp/m1_kmz_sector.kmz'; await d1.saveAs(f1);
    const [d2] = await Promise.all([p.waitForEvent('download'), p.click('[data-kmz="todos"]')]); const f2 = '/tmp/m1_kmz_todos.kmz'; await d2.saveAs(f2);
    console.log('KMZ', d1.suggestedFilename(), fs.statSync(f1).size, '|', d2.suggestedFilename(), fs.statSync(f2).size);
    const z1 = fs.readFileSync(f1); assert(z1[0] === 0x50 && z1[1] === 0x4b, 'KMZ es un ZIP');
    await p.evaluate(() => APP.cerrarSector());
    // la interfaz de puntos de muestreo es la misma en el panel del sector, en Suelo y en Zonas y grupos (A.muestreoUI): los botones salen en todas
    const nb = await p.evaluate(() => { const d = document.createElement('div'); document.body.appendChild(d); APP.muestreoUI(d, null, APP.P.sectores[0]); const n = d.querySelectorAll('[data-kmz]').length; d.remove(); return n; }); console.log('botones KMZ en muestreoUI:', nb); assert.strictEqual(nb, 2);
  }
  console.log('errores de consola/página:', errs.length ? errs : 'ninguno'); assert.strictEqual(errs.length, 0, errs.join(' | '));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
