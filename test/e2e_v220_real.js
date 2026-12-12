// v2.20 · «Vigor + CEM» con el KMZ REAL del usuario (privado, no está en el repo): se omite si no existe. Servidor estático en :8769.
// Importa el KMZ en un proyecto nuevo, intenta bajar NDVI real de Sentinel-2 y, si no llega, usa NDVI SINTÉTICO (se avisa). Capturas /tmp/v220_real_*.png
const fs = require('fs'), assert = require('assert');
const REAL = process.env.KMZ_REAL || '/mnt/user-data/uploads/aec37919-CEM_Parcela35_Dic2018.kmz';
if (!fs.existsSync(REAL)) { console.log('e2e_v220_real omitido: no existe', REAL); process.exit(0); }
const { chromium } = require('playwright');
(async () => {
  const URL = process.env.URL || 'http://localhost:8769/', px = process.env.HTTPS_PROXY || process.env.https_proxy, SS = '/tmp/v220_real_';
  const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
  const p = await (await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true })).newPage(), errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local'); if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); } await p.waitForTimeout(1500);
  await p.evaluate(() => location.hash = 'suelo'); await p.waitForSelector('#b-cemk'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(1500);
  await p.evaluate(() => { APP.P.ndvi.auto = APP.P.ndvi.auto || {}; APP.P.ndvi.auto.confirmado = 'despues'; }); // v2.22: la búsqueda satelital de una finca nueva se confirma; las pruebas la posponen
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cemk')]); await fc.setFiles(REAL);
  await p.waitForSelector('.modal-b input[data-w="sec"]', { timeout: 60000 });
  await p.click('.modal-f button:has-text("Importar lo marcado")');
  { await p.waitForSelector('.lista-res', { timeout: 60000 }); await p.click('.modal-f button.primary'); await p.waitForTimeout(500); } // v2.22: un solo resumen con todas las capas
  await p.waitForFunction(() => APP.temp.kmzTiempos && APP.temp.kmzTiempos.total, null, { timeout: 120000 }); await p.waitForTimeout(3000);
  const st = await p.evaluate(() => ({ sec: APP.P.sectores.length, capas: APP.P.cem.capas.map(c => c.nombre) })); console.log('importado:', JSON.stringify(st)); assert(st.sec >= 2 && st.capas.length >= 1);
  // a) sin índice por píxel todavía: la pestaña avisa y ofrece el automático
  await p.evaluate(() => location.hash = 'vigorcem'); await p.waitForSelector('#vc-calcular-vigor, #vc-ctrl-card', { timeout: 60000 }); await p.waitForTimeout(2500); await p.screenshot({ path: SS + '01_sin_indice.png' });
  // b) NDVI real si Sentinel responde (hasta 90 s); si no, sintético
  let real = false;
  if (await p.$('#b-vc-auto')) { await p.click('#b-vc-auto').catch(() => { }); for (let i = 0; i < 45 && !real; i++) { await p.waitForTimeout(2000); real = await p.evaluate(() => Object.values(APP.P.ndvi.mapas || {}).some(m => m.pix && m.pix.length > 50)); } }
  console.log('NDVI real de Sentinel-2 disponible:', real);
  if (!real) {
    const n = await p.evaluate(async () => {
      const P = APP.P, g = P.cem.grilla, cem = g.vals[P.cem.capas[0].id], vs = cem.filter(v => v != null), mu = vs.reduce((a, c) => a + c, 0) / vs.length, sd = Math.sqrt(vs.reduce((a, c) => a + (c - mu) ** 2, 0) / vs.length) || 1;
      const pix = [], porSector = {}; g.sids.forEach(id => porSector[id] = { vals: [], total: 0, nubes: 0 });
      g.pix.forEach((q, i) => { const sid = g.sids[q[2]], z = cem[i] != null ? (cem[i] - mu) / sd : 0, v = Math.max(0.15, Math.min(0.85, 0.5 + 0.09 * Math.sin(q[0] / 90) + 0.06 * Math.cos(q[1] / 70) - 0.06 * z)); pix.push({ x: q[0], y: q[1], v, sid }); porSector[sid].vals.push(v); porSector[sid].total++; });
      APP.registrarNDVI({ fecha: '2018-12-10', epsg: g.epsg, res: g.res, pix, porSector }, 'Sintético (prueba)'); APP.cambio(); return pix.length;
    }); console.log('NDVI SINTÉTICO inyectado, píxeles:', n);
    await p.evaluate(() => { location.hash = 'inicio'; }); await p.waitForTimeout(500); await p.evaluate(() => { location.hash = 'vigorcem'; });
  }
  await p.waitForSelector('#vc-mapa-card', { timeout: 120000 }); await p.waitForTimeout(4000);
  const r = await p.evaluate(() => { const R = APP.temp.vcR, S = APP.P.sectores; return { fecha: R.fechaTxt, sectores: R.r.porSector.map((q, i) => ({ s: S.find(x => x.id === R.g.sids[i]).nombre, k: q.k, sil: q.silueta != null ? +q.silueta.toFixed(2) : null })), zonas: R.filas.length }; });
  console.log('VIGOR+CEM por sector (k, silueta):', JSON.stringify(r)); assert(r.sectores.length >= 2 && r.zonas >= r.sectores.length);
  await p.evaluate(() => document.querySelector('#vc-mapa-card').scrollIntoView()); await p.waitForTimeout(800); await p.screenshot({ path: SS + '02_zonas.png' });
  await p.evaluate(() => document.querySelector('#vc-tab-zonas').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: SS + '03_tabla.png' });
  const sim = await p.evaluate(() => { const x = APP.temp.vcSim && APP.temp.vcSim.r; return x && { ok: x.ok, k: x.k, sil: x.silueta, motivo: x.motivo }; }); console.log('sectores similares:', JSON.stringify(sim));
  await p.evaluate(() => document.querySelector('#vc-sim-card').scrollIntoView()); await p.waitForTimeout(1200); await p.screenshot({ path: SS + '04_similares.png' });
  await p.selectOption('[data-vc=ambito]', 'campo'); await p.waitForTimeout(4000); const campo = await p.evaluate(() => { const c = APP.temp.vcR.r.campo; return c && { k: c.k, sil: +c.silueta.toFixed(2) }; }); console.log('todo el campo:', JSON.stringify(campo));
  await p.evaluate(() => document.querySelector('#vc-mapa-card').scrollIntoView()); await p.waitForTimeout(800); await p.screenshot({ path: SS + '05_todo_el_campo.png' });
  console.log('errores de consola:', errs); assert.deepStrictEqual(errs, []); await b.close(); console.log('e2e_v220_real ok');
})().catch(e => { console.error('FALLÓ', e); process.exit(1); });
