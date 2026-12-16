// v2.36.1 · Mapa COMPLETO del índice (máscara SCL a 10 m + compuesto temporal + interpolación) con Sentinel-2 REAL (Earth Search), sobre la finca de ejemplo (12 sectores, Ovalle).
// Uso: python3 -m http.server 8766 (en la raíz) y  URL=http://localhost:8766/ TAG=antes|despues FECHA=2026-12-13 node test/e2e_v2361.js   → /tmp/m2_<TAG>.png (antes) o /tmp/m2_mapa_completo.png. Necesita red.
const assert = require('assert'), { chromium } = require('playwright'), fs = require('fs');
const URL = process.env.URL || 'http://localhost:8766/', TAG = process.env.TAG || 'despues', FECHA = process.env.FECHA || '2026-12-13', NUEVO = TAG !== 'antes';
const FOTO = NUEVO ? '/tmp/m2_mapa_completo.png' : '/tmp/m2_antes.png';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, opt = { executablePath: process.env.PW_CHROME || undefined }; if (px) opt.proxy = { server: px, bypass: 'localhost,127.0.0.1' };
  const b = await chromium.launch(opt), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1100 }, ignoreHTTPSErrors: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  console.log('versión', await p.evaluate(() => APP.VERSION));
  const res = await p.evaluate(async ({ fecha, fechas }) => {
    const A = APP; await Geo.ensureProj4(); const sec = A.P.sectores.filter(s => s.geom);
    A.P.ndvi.mapas = {}; A.P.ndvi.porSector = {}; A.P.muestreo = {}; A.P.ndvi.auto = { activo: false, confirmado: 'despues' };
    const escenas = await Geo.buscarEscenas(sec, '2026-09-01', '2026-12-16', 100, 'earth-search');
    const cob = f => { const m = A.P.ndvi.mapas[f], c = Geo.celdasSinDato(m, sec), o = {}; sec.forEach(s => { const q = c.porSector[s.id]; o[s.nombre.replace('Sector ', 'S')] = q ? Math.round((q.total - q.sin) / q.total * 1000) / 10 : null; }); return { porSector: o, total: Math.round((c.total - c.sin) / c.total * 1000) / 10 }; };
    const out = {};
    for (const f of [fecha].concat(fechas)) {
      const es = escenas.find(x => x.fecha === f); if (!es) { out[f] = 'sin escena'; continue; }
      const r = await Geo.indicesEscena(es, sec, ['ndvi'], () => { }, A.opcionesCalcFecha(f, escenas)); A.registrarNDVI(r, 'Sentinel-2', { auto: f !== fecha }); A.P.ndvi.mapas[r.fecha].escena = { id: es.id, tile: es.tile, nubes: es.nubes };
      out[f] = Object.assign({ escena: es.id, nubesEscena: es.nubes, opciones: r.opciones, rellenadas: r.rellenadas, interpolados: r.interpolados }, cob(f));
      out[f].resumen = A.compuestoTxt ? A.compuestoTxt(A.P.ndvi.mapas[f], null, f) : '';
    }
    A.temp.fechaMapa = null; A.cambio();
    out.porDefecto = { ultimaFechaMapa: A.ultimaFechaMapa(), mejor: A.fechaMejorCobertura ? A.fechaMejorCobertura() : null, fechasGuardadas: Object.keys(A.P.ndvi.mapas).sort() };
    A.temp.fechaMapa = fecha; return out;
  }, { fecha: FECHA, fechas: NUEVO ? ['2026-12-06', '2026-11-08', '2026-10-24'] : [] });
  console.log(TAG, JSON.stringify(res, null, 1));
  fs.writeFileSync(`/tmp/m2_${TAG}_cobertura.json`, JSON.stringify(res, null, 1));
  await p.evaluate(() => { location.hash = 'campo'; }); await p.waitForSelector('#map-holder .leaflet-container', { timeout: 30000 }); await p.waitForTimeout(3000);
  await p.evaluate(f => { APP.temp.fechaMapa = f; APP.temp.estilo = 'pix'; }, FECHA);
  await p.evaluate(() => { const g = Geo.bboxGeoms(APP.P.sectores.map(s => s.geom)); Geo.map.fitBounds([[g[1], g[0]], [g[3], g[2]]], { padding: [20, 20], animate: false }); document.querySelector('#map-holder').scrollIntoView({ block: 'center' }); });
  await p.waitForTimeout(500); if (await p.$('[data-pc-f]')) await p.selectOption('[data-pc-f]', FECHA); await p.waitForTimeout(5500);
  await p.evaluate(() => { const g = Geo.bboxGeoms(APP.P.sectores.map(s => s.geom)); Geo.map.fitBounds([[g[1], g[0]], [g[3], g[2]]], { padding: [20, 20], animate: false }); document.querySelector('#map-holder').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(3500);
  await p.locator('#map-holder').screenshot({ path: FOTO }); await p.screenshot({ path: FOTO.replace('.png', '_pagina.png') });
  const nRay = await p.evaluate(() => document.querySelectorAll('path.sin-dato').length); console.log('polígonos rayados en el mapa:', nRay);
  if (NUEVO) {
    const t = await p.innerText('[data-pc-ley]'); console.log('leyenda:', t.replace(/\n/g, ' | ')); assert(/Compuesto:/.test(t), 'la leyenda muestra el compuesto');
    // popup de un píxel del compuesto: fecha del dato
    const info = await p.evaluate(async f => { const A = APP, m = A.P.ndvi.mapas[f], i = m.pix.findIndex(q => q[5] > 0); if (i < 0) return null; const [lo, la] = Geo.projector(m.epsg).inv(m.pix[i][0], m.pix[i][1]); Geo.map.fire('click', { latlng: L.latLng(la, lo), containerPoint: Geo.map.latLngToContainerPoint([la, lo]), originalEvent: {} }); await new Promise(r => setTimeout(r, 800)); const pp = document.querySelector('.pop-pix'); return pp ? pp.innerText : 'sin popup'; }, FECHA);
    console.log('popup píxel compuesto:', JSON.stringify(info)); if (info) assert(/Fecha del dato/.test(info));
    await p.screenshot({ path: '/tmp/m2_popup.png' });
    await p.evaluate(f => { APP.abrirSector(APP.P.sectores[1].id); }, FECHA); await p.waitForSelector('.sp .leaflet-container', { timeout: 20000 }); await p.waitForTimeout(5000);
    const tp = await p.innerText('.sp'); console.log('panel sector:', (/Cobertura del sector: \d+ %/.exec(tp) || ['-'])[0], '|', (/Compuesto:[^\n]*/.exec(tp) || ['sin compuesto'])[0]); await p.screenshot({ path: '/tmp/m2_sector.png' });
    await p.evaluate(() => APP.cerrarSector());
  }
  console.log('errores de consola/página:', errs.length ? errs : 'ninguno'); assert.strictEqual(errs.length, 0, errs.join(' | '));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
