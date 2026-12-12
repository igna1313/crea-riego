// v2.12: la sección «Mapa del campo» (Polígonos | Satélite e índices | Suelo · CEM y zonas) conserva todos los controles de las tres vistas.
// Uso: URL=http://localhost:8769/ TAG=despues node test/e2e_v212.js   (TAG=antes sobre la versión 2.11.0 para el inventario). Escribe /tmp/inv_<TAG>_*.json y /tmp/v212_<TAG>_*.png
// Con el KMZ real (KMZ_REAL, privado, no está en el repo) además importa CEM, calcula zonas y recorre exportaciones.
const fs = require('fs'), assert = require('assert'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/', TAG = process.env.TAG || 'despues', REAL = process.env.KMZ_REAL || '/mnt/user-data/uploads/aec37919-CEM_Parcela35_Dic2018.kmz';
const SS = `/tmp/v212_${TAG}_`, NUEVA = TAG !== 'antes';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const run = async (nombre, ancho, fn) => {
    const ctx = await b.newContext({ viewport: { width: ancho, height: ancho < 500 ? 800 : 950 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
    p.on('pageerror', e => errs.push(nombre + ' PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push(nombre + ' CONSOLE ' + m.text().slice(0, 300)); });
    await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local, #btn-demo'); if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else if (await p.$('#lg-localform')) { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); } await p.waitForSelector('#btn-demo'); await fn(p); await ctx.close();
  };
  const inv = p => p.evaluate(() => [...document.querySelectorAll('#view button, #view a[href], #view input, #view select, #view textarea, #view summary')].map(e => {
    const da = [...e.attributes].filter(a => /^(data-|id$|type$)/.test(a.name) && a.name !== 'data-i').map(a => a.name + (a.name === 'id' || a.name === 'type' ? '=' + a.value : '')).sort().join(','), t = (e.textContent || '').replace(/\s+/g, ' ').trim().replace(/[0-9]+/g, '#').slice(0, 40);
    return e.tagName.toLowerCase() + '|' + da + '|' + t + (e.tagName === 'A' ? '|' + e.getAttribute('href') : ''); }).sort());
  const vista = async (p, v, sel) => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForSelector(sel, { timeout: 30000 }); await p.waitForSelector('.leaflet-container', { timeout: 30000 }); await p.waitForTimeout(1800); };
  const guardar = (k, a) => fs.writeFileSync(`/tmp/inv_${TAG}_${k}.json`, JSON.stringify(a, null, 1));
  const VS = [['campo', '#b-kml'], ['satelite', '#b-esc'], ['suelo', '#b-cem']];

  // ---- finca de ejemplo
  await run('demo', 1280, async p => {
    await p.click('#btn-demo'); await p.waitForTimeout(1200);
    for (const [v, s] of VS) { await vista(p, v, s); guardar('demo_' + v, await inv(p)); await p.screenshot({ path: SS + `demo_${v}.png` }); }
    // dibujar un sector en Polígonos
    await vista(p, 'campo', '#b-kml'); const n0 = await p.evaluate(() => APP.P.sectores.length);
    await p.click('.leaflet-pm-icon-polygon'); const bb = await (await p.$('#map-holder')).boundingBox(), pts = [[.82, .15], [.95, .15], [.95, .3], [.82, .3]];
    for (const [x, y] of pts) { await p.mouse.click(bb.x + bb.width * x, bb.y + bb.height * y); await p.waitForTimeout(150); } await p.mouse.click(bb.x + bb.width * pts[0][0], bb.y + bb.height * pts[0][1]); await p.waitForSelector('.modal-f button.primary'); await p.click('.modal-f button.primary'); await p.waitForTimeout(800);
    assert.strictEqual(await p.evaluate(() => APP.P.sectores.length), n0 + 1, 'sector dibujado'); console.log(TAG, 'sector dibujado OK');
    // panel del sector desde la lista
    await p.click('.sec-item >> nth=0'); await p.waitForTimeout(800); const panel = await p.evaluate(() => document.querySelectorAll('.modal-bg, .sector-panel, #sector-panel, .panel-sector').length); console.log(TAG, 'panel de sector elementos:', panel); await p.screenshot({ path: SS + 'demo_sector.png' }); await p.keyboard.press('Escape');
    await p.evaluate(() => { const m = document.querySelector('.modal-bg [data-v="__x"]'); if (m) m.click(); });
    // alias y enlaces internos
    for (const [h, esp] of [['satelite', 'satelite'], ['suelo', 'suelo'], ['campo', 'campo']]) { await p.evaluate(h => APP.ir(h), h); assert.strictEqual(await p.evaluate(() => APP.vista), esp); }
    if (NUEVA) {
      for (const h of ['mapa', 'poligonos']) { await p.evaluate(h => APP.ir(h), h); assert.strictEqual(await p.evaluate(() => APP.vista), 'campo', h); }
      await p.evaluate(() => APP.ir('suelo')); await p.evaluate(() => APP.ir('mapa')); assert.strictEqual(await p.evaluate(() => APP.vista), 'suelo', 'recuerda la última pestaña');
      assert.strictEqual(await p.$$eval('#nav a', a => a.map(x => x.textContent.trim()).filter(t => /Mapa|Satélite|Suelo/.test(t)).length), 1, 'una sola entrada de menú');
      // cambiar de pestaña con clic
      await p.click('[data-tabmapa="satelite"]'); await p.waitForSelector('#b-esc'); assert.strictEqual(await p.evaluate(() => APP.vista), 'satelite');
      await p.click('[data-tabmapa="campo"]'); await p.waitForSelector('#b-kml'); await p.waitForSelector('.leaflet-container');
      // el zoom/centro se conserva al cambiar de pestaña
      await p.waitForTimeout(1500); await p.evaluate(() => Geo.map.setView([Geo.map.getCenter().lat + 0.002, Geo.map.getCenter().lng], 16)); const c0 = await p.evaluate(() => [Geo.map.getZoom(), +Geo.map.getCenter().lat.toFixed(4)]);
      await p.click('[data-tabmapa="satelite"]'); await p.waitForSelector('#b-esc'); await p.waitForTimeout(4000); const c1 = await p.evaluate(() => [Geo.map.getZoom(), +Geo.map.getCenter().lat.toFixed(4)]); console.log('zoom/centro antes y después de cambiar de pestaña', c0, c1); assert(c1[0] === c0[0] && Math.abs(c1[1] - c0[1]) < 0.001, 'conserva zoom y centro');
    }
  });

  // ---- KMZ real
  if (fs.existsSync(REAL)) await run('real', 1280, async p => {
    const btn = t => p.click(`.modal-f button:has-text("${t}")`);
    await p.evaluate(() => { location.hash = 'suelo'; }); await p.waitForSelector('#b-cemk'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(1500);
    guardar('real_suelo_vacio', await inv(p));
    await p.evaluate(() => { APP.P.ndvi.auto = APP.P.ndvi.auto || {}; APP.P.ndvi.auto.confirmado = 'despues'; }); // v2.22: la búsqueda satelital de una finca nueva se confirma; las pruebas la posponen
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cemk')]); await fc.setFiles(REAL);
    await p.waitForSelector('.modal-b input[data-w="sec"]', { timeout: 90000 }); await btn('Importar lo marcado');
    { await p.waitForSelector('.lista-res', { timeout: 90000 }); await p.click('.modal-f button.primary'); await p.waitForTimeout(500); } // v2.22: un solo resumen con todas las capas
    await p.waitForFunction(() => APP.temp.kmzTiempos && APP.temp.kmzTiempos.total, null, { timeout: 180000 }); await p.waitForTimeout(3000);
    console.log(TAG, 'KMZ:', await p.evaluate(() => [APP.P.sectores.length, APP.P.cem.capas.length, (APP.P.puntosRef || []).length]));
    await p.screenshot({ path: SS + 'real_suelo.png' });
    // popup de píxel + panel de sector
    const clicPix = async () => { const sec = await p.evaluate(() => { const s = APP.P.sectores.find(x => x.geom), c = Geo.centroide(s.geom), pt = Geo.map.latLngToContainerPoint([c[1], c[0]]), r = Geo.map.getContainer().getBoundingClientRect(); return [r.x + pt.x, r.y + pt.y]; }); await p.mouse.click(sec[0], sec[1]); await p.waitForTimeout(1200); };
    await p.evaluate(() => document.querySelector('#map-holder').scrollIntoView()); await clicPix(); console.log(TAG, 'popup de píxel:', await p.$$eval('.leaflet-popup .pop-pix, .leaflet-popup .pop-ind', e => e.length)); await p.screenshot({ path: SS + 'real_popup.png' });
    await p.click('.leaflet-popup [data-pp="sec"]'); await p.waitForTimeout(1200); await p.screenshot({ path: SS + 'real_panel_sector.png' }); console.log(TAG, 'panel del sector:', await p.evaluate(() => document.body.innerText.includes('Puntos de muestreo') && !!document.querySelector('.modal-bg, .drawer, .panel, [class*=sector]'))); await p.evaluate(() => { const x = document.querySelector('.modal-bg [data-v="__x"], .drawer .icon-btn, [class*=sector-panel] .icon-btn'); if (x) x.click(); }); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    // calcular zonas
    await p.click('#b-zpix'); await p.waitForSelector('#ch-zsil', { timeout: 120000, state: 'attached' }); await p.waitForTimeout(2500); await p.screenshot({ path: SS + 'real_zonas.png' });
    // cambiar modo de visualización y capa
    for (const m of ['v:grupos', 'v:campo', 'v:valores']) { const e = await p.$(`[data-pc="${m}"]`); if (e) { await e.click(); await p.waitForTimeout(900); } }
    const caps = await p.$$('[data-pc^="c:"]'); if (caps.length > 1) { await caps[1].click(); await p.waitForTimeout(900); }
    // exportaciones
    for (const id of ['#b-cem-xls', '#b-cem-csv']) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(id)]); console.log(TAG, 'descarga', d.suggestedFilename()); }
    // puntos de muestreo (sección de la vista Suelo)
    await p.evaluate(() => { const e = document.querySelector('[data-out="muestreo"]'); e && e.scrollIntoView(); }); await p.waitForTimeout(500); await p.screenshot({ path: SS + 'real_muestreo.png' });
    guardar('real_suelo', await inv(p));
    await p.evaluate(() => APP.ir('campo')); await p.waitForSelector('#b-kml'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(2500); guardar('real_campo', await inv(p)); await clicPix(); await p.screenshot({ path: SS + 'real_campo.png' });
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#b-gj')]); console.log(TAG, 'descarga', d.suggestedFilename());
    await p.evaluate(() => APP.ir('satelite')); await p.waitForSelector('#b-esc'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(2500); guardar('real_satelite', await inv(p)); await p.screenshot({ path: SS + 'real_satelite.png' });
    // abrir panel de sector desde el botón de muestreo
    await p.evaluate(() => APP.ir('campo')); await p.waitForSelector('#b-pmmapa'); await p.waitForTimeout(2000); await p.click('.sec-item >> nth=0'); await p.waitForTimeout(1200); await p.screenshot({ path: SS + 'real_sector.png' });
    // sondeo: otras vistas intactas
    for (const v of ['inicio', 'sectores', 'agrupar', 'agua']) { await p.evaluate(v => APP.ir(v), v); await p.waitForTimeout(900); await p.screenshot({ path: SS + 'otra_' + v + '.png' }); }
  });

  // ---- 380 px
  await run('movil', 380, async p => {
    await p.click('#btn-demo'); await p.waitForTimeout(1200);
    for (const [v, s] of VS) { await vista(p, v, s); await p.screenshot({ path: SS + `380_${v}.png` }); }
    await p.click('#menu-btn'); await p.waitForTimeout(400); await p.screenshot({ path: SS + '380_menu.png' });
  });
  console.log(TAG, 'errores de consola:', errs.length, errs.slice(0, 5)); await b.close(); if (errs.length) process.exit(1); console.log('OK');
})().catch(e => { console.error('FALLO', e); process.exit(1); });
