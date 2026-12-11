// v2.18 · brotación con compensación frío-calor, método de riego por sector, puntos EM38 (CSV con coordenadas). Capturas /tmp/v218_*.png
// Uso: python3 -m http.server 8769 (raíz del repo) y  node test/e2e_v218.js
const assert = require('assert'), fs = require('fs'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localfo' + 'rm, #lg-local').catch(() => { }); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  await p.evaluate(async () => { await APP.usarEstacion('TLH', { reemplazar: true, manual: true }); APP.recalc(); });
  // 1) Demanda y Kc: compensación frío-calor
  await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForSelector('#v216-demanda #v216-fases table', { timeout: 20000 }); await p.waitForTimeout(1200);
  const t = await p.textContent('#v216-demanda');
  assert(/Compensación frío-calor/.test(t) && /Pinot Noir/.test(t) && /Malbec/.test(t) && /Cannell/.test(t), 'tarjeta de compensación y filas Pinot Noir / Malbec');
  const F = await p.evaluate(() => Object.fromEntries(Object.entries(APP.R.feno).map(([v, x]) => [v, [x.metodo, x.forzModelo, x.fecha, x.frioPct, x.disparejaProbable]]))); console.log('feno UI', JSON.stringify(F));
  Object.values(F).forEach(x => assert(x[0] === 'frio' && x[1] === 'comp'));
  await p.evaluate(() => document.querySelector('#v216-demanda').scrollIntoView()); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/v218_demanda_frio.png' });
  // poco frío: baja las horas frío a la tercera parte y comprueba aviso y atraso
  const antes = await p.evaluate(() => APP.R.feno['Cabernet Sauvignon'] && APP.R.feno['Cabernet Sauvignon'].fecha);
  await p.evaluate(() => { APP.P.clima.dias.forEach(d => { if (d.hf7 != null) d.hf7 = d.hf7 / 3; }); APP.recalc(); }); await p.waitForTimeout(1500);
  const poco = await p.evaluate(() => { const v = Object.keys(APP.R.feno).find(k => APP.R.feno[k].disparejaProbable); return v && [v, APP.R.feno[v].fecha, APP.R.feno[v].frioPct, APP.R.feno[v].nota.slice(0, 160)]; }); console.log('poco frío', JSON.stringify(poco)); assert(poco, 'aviso de brotación dispareja');
  await p.evaluate(() => { location.hash = 'clima'; }); await p.waitForTimeout(800); await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForSelector('#v216-fases table'); await p.waitForTimeout(900);
  const tf = await p.innerText('#v216-fases'); assert(/Brotación dispareja probable/i.test(tf) && /% del requerimiento/.test(tf), tf.slice(0, 300));
  await p.evaluate(() => document.querySelector('#v216-fases').scrollIntoView()); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/v218_dispareja.png' });
  // 2) Método de riego por sector
  await p.evaluate(() => { location.hash = 'sectores'; }); await p.waitForTimeout(1200);
  const det = await p.$('details.det'); assert(det, 'detalle de sector'); await det.evaluate(d => { d.open = true; d.dispatchEvent(new Event('toggle')); }); await p.waitForTimeout(500);
  await p.selectOption('select[data-b="metodoRiego"] >> nth=0', 'surco'); await p.waitForTimeout(800);
  const mr = await p.evaluate(() => [APP.P.sectores[0].metodoRiego, APP.R.dem.sectores[0].efTotal, APP.P.demanda.es]); console.log('método de riego', JSON.stringify(mr)); assert.strictEqual(mr[0], 'surco'); assert(Math.abs(mr[1] - 0.6 * 0.7 * 1) < 1e-6, 'demanda bruta usa Ea del método');
  const txt = await p.innerText('.det-suelo-out >> nth=0'); assert(/Demanda bruta = Demanda neta[\s\S]*Ea \(del método Surco/.test(txt), txt);
  await p.evaluate(() => document.querySelector('select[data-b="metodoRiego"]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/v218_metodo_riego.png' });
  await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForTimeout(1200);
  assert(/Ea · Goteo/.test(await p.innerText('#view')), 'Ea por método editable en Demanda y Kc');
  // 3) EM38: puntos CSV con coordenadas → CEM
  await p.evaluate(() => { location.hash = 'suelo'; }); await p.waitForSelector('#b-cem'); await p.waitForTimeout(1200);
  const pts = await p.evaluate(() => { const s = APP.P.sectores.find(x => x.geom), c = Geo.centroide(s.geom), o = []; for (let i = 0; i < 30; i++) o.push([(c[1] + (i % 6 - 3) * 0.00008).toFixed(6), (c[0] + (Math.floor(i / 6) - 2) * 0.00008).toFixed(6), (20 + i * 1.5).toFixed(1)]); return o; });
  fs.writeFileSync('/tmp/em38_v218.csv', 'lat,lon,CEa_mS_m\n' + pts.map(r => r.join(',')).join('\n'));
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cem')]); await fc.setFiles('/tmp/em38_v218.csv');
  await p.waitForSelector('.modal-b .map-grid', { timeout: 20000 }); await p.screenshot({ path: '/tmp/v218_em38_mapeo.png' }); await p.click('.modal-f button.primary'); await p.waitForTimeout(2500);
  for (let i = 0; i < 4 && await p.$('.modal-f button.primary'); i++) { await p.click('.modal-f button.primary'); await p.waitForTimeout(1500); }
  const cem = await p.evaluate(() => (APP.P.cem.capas || []).map(c => [c.nombre, c.origen, (c.puntos || []).length])); console.log('capas CEM', JSON.stringify(cem)); assert(cem.some(c => c[0] === 'CEa_mS_m' && c[2] === 30), 'puntos EM38 importados');
  await p.waitForTimeout(1500); await p.screenshot({ path: '/tmp/v218_em38_cem.png' });
  assert(!errs.length, errs.join('\n')); console.log('OK e2e v2.18'); await b.close();
})().catch(e => { console.error('FALLO', e); process.exit(1); });
