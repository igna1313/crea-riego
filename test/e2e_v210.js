// v2.10 extremo a extremo con Sentinel-2 REAL (red + servidor estático en :8769): al abrir la finca de ejemplo sin tocar nada se calculan varias fechas,
// la serie NDVI por sector crece, el Kc←NDVI aparece en Demanda y Kc, y al recargar no se recalcula lo ya revisado. Capturas /tmp/v210_*.png
const assert = require('assert'), { chromium } = require('playwright');
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load|tile|403|404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  const ent = async () => { await p.goto('http://localhost:8769/'); await p.waitForSelector('#lg-nombre, #lg-local, #btn-demo'); if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else if (await p.$('#lg-nombre')) { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); } };
  await ent(); await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); const t0 = Date.now();
  await p.waitForFunction(() => document.querySelector('#hdr-sat') && document.querySelector('#hdr-sat').style.display !== 'none', null, { timeout: 60000 });
  console.log('Indicador visible a los', ((Date.now() - t0) / 1000).toFixed(0), 's:', await p.innerText('#hdr-sat')); await p.screenshot({ path: '/tmp/v210_01_actualizando.png' });
  const resumen = () => p.evaluate(() => { const P = APP.P, au = P.ndvi.auto, ser = P.sectores.map(s => ((P.ndvi.porSector[s.id] || {}).serie || []).filter(x => /^Sentinel/.test(x.fuente || '')).length); return { ok: Object.values(au.revisadas || {}).filter(v => v === 'ok').length, nub: Object.values(au.revisadas || {}).filter(v => v === 'nublada').length, err: Object.values(au.revisadas || {}).filter(v => v === 'error').length, rev: Object.keys(au.revisadas || {}).length, serieMin: Math.min(...ser), serieMax: Math.max(...ser), mapas: Object.keys(P.ndvi.mapas || {}).length, corr: APP.temp.auto.corriendo }; });
  await p.waitForFunction(() => { const au = APP.P.ndvi.auto; return Object.values(au.revisadas || {}).filter(v => v === 'ok').length >= 4; }, null, { timeout: 180000 });
  const tOk = (Date.now() - t0) / 1000; console.log('>= 4 fechas calculadas a los', tOk.toFixed(0), 's', JSON.stringify(await resumen()), '·', await p.innerText('#hdr-sat'));
  await p.evaluate(() => APP.ir('satelite')); await p.waitForSelector('#auto-card'); await p.waitForTimeout(1200); await p.screenshot({ path: '/tmp/v210_02_satelite.png', fullPage: false });
  await p.waitForFunction(() => !APP.temp.auto.corriendo && APP.P.ndvi.auto.ultimaRevision, null, { timeout: 600000 });
  const fin = await resumen(); const tFin = (Date.now() - t0) / 1000; console.log('Pasada completa a los', tFin.toFixed(0), 's', JSON.stringify(fin), '·', await p.innerText('#hdr-sat'));
  assert(fin.ok >= 3 && fin.serieMin >= 3, 'varias fechas calculadas y serie con varios puntos por sector');
  await p.waitForTimeout(3500); await p.evaluate(() => document.querySelector('#hdr-sat').scrollIntoView()); await p.screenshot({ path: '/tmp/v210_03_al_dia.png' });
  // gráficos de series por sector y evolución, ndviSerie para el Kc
  await p.evaluate(() => APP.ir('satelite')); await p.waitForTimeout(2500); await p.evaluate(() => { const c = document.querySelector('[data-out="res"]'); c && c.scrollIntoView(); }); await p.screenshot({ path: '/tmp/v210_04_series.png' });
  const kc = await p.evaluate(() => { const Q = Estado.paraMotor(APP.P); const s = Q.sectores.find(x => x.metodoKc === 'ndvi'); const reales = APP.P.ndvi.porSector[s.id].serie.filter(x => /^Sentinel/.test(x.fuente)).map(x => x.fecha); return { nombre: s.nombre, puntos: s.ndviSerie.length, reales: reales.length, semanasNDVI: APP.R.dem.sectores.find(x => x.id === s.id).semanas.filter(w => (w.kcFuente || w.fuente) === 'NDVI').length }; });
  console.log('Kc←NDVI', JSON.stringify(kc)); assert(kc.reales >= 3 && kc.puntos >= kc.reales && kc.semanasNDVI >= 10, 'el Kc de los sectores con método NDVI sale de la serie automática');
  await p.evaluate(() => APP.ir('demanda')); await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/v210_05_demanda.png' });
  const txtD = await p.innerText('#view'); assert(/NDVI/.test(txtD), 'Demanda y Kc muestra el método NDVI');
  await p.click('#hdr-sat'); await p.waitForSelector('#auto-lista'); const filas = await p.$$eval('#auto-lista tbody tr', r => r.map(x => x.innerText.replace(/\s+/g, ' '))); console.log('Lista de fechas:', filas.length, filas.slice(0, 4)); await p.screenshot({ path: '/tmp/v210_06_lista.png' }); await p.click('.modal-f button.ghost');
  // tamaño del proyecto
  const tam = await p.evaluate(() => ({ total: JSON.stringify(APP.P).length, series: JSON.stringify(APP.P.ndvi.porSector).length, mapas: JSON.stringify(APP.P.ndvi.mapas).length, auto: JSON.stringify(APP.P.ndvi.auto).length }));
  console.log('Tamaño del proyecto (bytes):', JSON.stringify(tam), 'MB total', (tam.total / 1e6).toFixed(2)); assert(tam.total < 8.4e6 * 0.8);
  // guardado y recarga: no recalcula lo ya revisado
  await p.evaluate(() => APP.guardarYa()); await p.waitForTimeout(1500);
  const antes = await p.evaluate(() => JSON.stringify(APP.P.ndvi.auto.revisadas));
  await p.reload(); await p.waitForSelector('#hdr-finca', { timeout: 30000 }); await p.waitForFunction(() => window.APP && APP.P && APP.P.ndvi.auto && APP.P.ndvi.auto.ultimaRevision, null, { timeout: 30000 });
  const lec = await p.evaluate(() => ({ n: Object.keys(APP.P.ndvi.auto.revisadas).length, ult: APP.P.ndvi.auto.ultimaRevision })); console.log('Tras recargar, revisadas guardadas:', lec.n);
  const llamadas = []; p.on('request', r => { if (/sentinel-cogs|planetarycomputer|blob\.core/.test(r.url())) llamadas.push(r.url()); });
  await p.waitForFunction(ult => APP.P.ndvi.auto.ultimaRevision !== ult && !APP.temp.auto.corriendo, lec.ult, { timeout: 300000 }); // la pasada de la recarga terminó
  const desp = await p.evaluate(() => JSON.stringify(APP.P.ndvi.auto.revisadas)), r2 = await resumen();
  const cambiadas = Object.keys(JSON.parse(antes)).filter(k => JSON.parse(antes)[k] === 'ok' && JSON.parse(desp)[k] !== 'ok');
  console.log('Descargas de bandas al recargar:', llamadas.length, '· fechas ok que cambiaron:', cambiadas.length, JSON.stringify(r2)); await p.screenshot({ path: '/tmp/v210_07_recarga.png' });
  assert(cambiadas.length === 0 && llamadas.length < 40, 'no recalcula lo ya revisado');
  assert(!errs.length, errs.join('\n')); console.log('OK sin errores de consola'); await b.close();
})().catch(e => { console.error('FALLO', e); process.exit(1); });
