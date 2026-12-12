// v2.21 con Sentinel-2 REAL (red + servidor estático en :8769): al abrir la finca de ejemplo sin tocar nada se calculan las fechas desde el 1-jul de la temporada
// pasada; informa escenas revisadas/calculadas por temporada, tiempo y tamaño; recargar no repite; gráficos de ambas temporadas. Capturas /tmp/v221_*.png
const assert = require('assert'), { chromium } = require('playwright');
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load|tile|403|404/.test(m.text())) errs.push(m.text().slice(0, 200)); if (/compactadas/.test(m.text())) console.log('LOG', m.text()); });
  const ent = async () => { await p.goto('http://localhost:8769/'); await p.waitForSelector('#lg-nombre, #lg-local, #btn-demo'); if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else if (await p.$('#lg-nombre')) { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); } };
  await ent(); await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); const t0 = Date.now();
  await p.waitForFunction(() => APP.temp.auto && APP.temp.auto.corriendo, null, { timeout: 60000 });
  console.log('desde por defecto:', await p.evaluate(() => Auto.config(APP.P.ndvi.auto, new Date().toISOString().slice(0, 10)).desde)); await p.screenshot({ path: '/tmp/v221_01_calculando.png' });
  await p.waitForFunction(() => !APP.temp.auto.corriendo && APP.P.ndvi.auto.ultimaRevision, null, { timeout: 3000000, polling: 3000 });
  const tTot = (Date.now() - t0) / 1000;
  const info = () => p.evaluate(() => {
    const P = APP.P, au = P.ndvi.auto, ini = f => Auto.inicioTemporada(f), por = {};
    Object.keys(au.info).forEach(id => { const f = au.info[id][0], st = au.revisadas[id], t = Auto.etiquetaTemporada(ini(f)); por[t] = por[t] || { revisadas: 0, ok: 0, nublada: 0, error: 0, fuera: 0 }; por[t].revisadas++; por[t][st]++; });
    const fechas = Object.values(au.info).map(x => x[0]).sort(), tam = JSON.stringify(P).length, cl = JSON.parse(JSON.stringify(P));
    const c = Auto.compactarAnteriores(cl, new Date().toISOString().slice(0, 10));
    return { por, minF: fechas[0], maxF: fechas[fechas.length - 1], tam, serie: JSON.stringify(P.ndvi.porSector).length, mapas: JSON.stringify(P.ndvi.mapas).length, tamSiCompacta: JSON.stringify(cl).length, compactadas: c, temps: Auto.resumenTemporadas(P, new Date().toISOString().slice(0, 10)), nRev: Object.keys(au.revisadas).length };
  });
  const r = await info(); console.log('TIEMPO total (s):', tTot.toFixed(0)); console.log(JSON.stringify(r, null, 1));
  assert(r.minF >= '2025-07-01', 'no revisa nada anterior al 1-jul-2025'); assert(r.maxF > '2026-10-01');
  await p.evaluate(() => APP.ir('satelite')); await p.waitForSelector('#auto-card'); await p.waitForTimeout(2500);
  await p.evaluate(() => document.querySelector('#auto-card').scrollIntoView()); await p.screenshot({ path: '/tmp/v221_02_tarjeta.png' });
  await p.evaluate(() => { const c = document.querySelector('#ch-serie'); c && c.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(1000); await p.screenshot({ path: '/tmp/v221_03_serie_ambas.png' });
  const ts = await p.$$eval('[data-ts]', e => e.map(x => x.dataset.ts)); console.log('selector de temporada:', ts); assert(ts.length >= 3);
  await p.click(`[data-ts="${ts[2]}"]`); await p.waitForTimeout(1000); await p.evaluate(() => document.querySelector('#ch-serie').scrollIntoView({ block: 'center' })); await p.screenshot({ path: '/tmp/v221_04_serie_pasada.png' });
  await p.click(`[data-ts="todas"]`);
  // botón manual del historial
  await p.evaluate(() => document.querySelector('[data-auto=historial]').scrollIntoView({ block: 'center' })); await p.click('[data-auto=historial]'); await p.waitForSelector('#hist-desde'); await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/v221_05_historial.png' }); console.log('aviso historial:', await p.innerText('#hist-aviso')); await p.click('.modal-f button.ghost');
  // comparar con histórico (objetivo 4)
  const h4 = await p.evaluate(() => { const P = APP.P, y0 = +P.finca.inicio.slice(0, 4), H4 = window.Hist4; return [y0, y0 - 1].map(y => { const t = H4.correrTemporada(P, y, { metodo: 'auto' }); return { anio: y, metodo: t.metodo, fraccion: +t.metodoFraccion.toFixed(2) }; }); }); console.log('objetivo 4 (auto):', JSON.stringify(h4));
  // Kc←NDVI: serie de la temporada pasada disponible
  const kc = await p.evaluate(() => { const Q = Estado.paraMotor(APP.P); const s = Q.sectores[0]; const sp = s.ndviSerie.filter(x => x.fecha < '2026-07-01'); return { sector: s.nombre, puntosPasada: sp.length, puntosTotal: s.ndviSerie.length, kcEj: sp.length ? +Engine.kcNDVI(sp[sp.length - 1].ndvi, APP.P.demanda.ndviKc).toFixed(3) : null }; }); console.log('Kc←NDVI:', JSON.stringify(kc)); assert(kc.puntosPasada > 0);
  // recargar no repite
  await p.evaluate(() => APP.guardarYa()); await p.waitForTimeout(2000);
  const antes = await p.evaluate(() => JSON.stringify(APP.P.ndvi.auto.revisadas)), ult = await p.evaluate(() => APP.P.ndvi.auto.ultimaRevision), reqs = [];
  p.on('request', q => { if (/sentinel-cogs|planetarycomputer|blob\.core/.test(q.url())) reqs.push(q.url()); });
  await p.reload(); await p.waitForSelector('#hdr-finca', { timeout: 30000 }); await p.waitForFunction(() => window.APP && APP.P && APP.P.ndvi.auto && APP.P.ndvi.auto.ultimaRevision, null, { timeout: 30000 });
  await p.waitForFunction(u => APP.P.ndvi.auto.ultimaRevision !== u && !APP.temp.auto.corriendo, ult, { timeout: 900000, polling: 3000 });
  const desp = await p.evaluate(() => JSON.stringify(APP.P.ndvi.auto.revisadas)), A0 = JSON.parse(antes), A1 = JSON.parse(desp);
  const cambiadas = Object.keys(A0).filter(k => A0[k] === 'ok' && A1[k] !== 'ok'), nuevas = Object.keys(A1).length - Object.keys(A0).length;
  console.log('Tras recargar: lecturas de bandas', reqs.length, '· ok que cambiaron', cambiadas.length, '· fechas nuevas', nuevas); await p.screenshot({ path: '/tmp/v221_06_recarga.png' });
  assert(cambiadas.length === 0 && reqs.length < 40, 'no repite lo ya revisado');
  console.log('errores de consola:', errs); assert.deepStrictEqual(errs, []); await b.close(); console.log('e2e_v221 ok');
})().catch(e => { console.error('FALLO', e); process.exit(1); });
