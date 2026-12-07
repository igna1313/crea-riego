// v2.8 extremo a extremo: finca de ejemplo → estación automática + tarjeta "Ahora" (Clima e Inicio).
// Necesita un servidor estático del repo en :8767 (python3 -m http.server 8767) y datos en data/clima/hora/
const assert = require('assert');
const { chromium } = require('playwright');
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto('http://localhost:8767/'); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForTimeout(1500);
  await p.click('#btn-demo'); await p.waitForTimeout(5000);
  await p.waitForFunction(() => APP.P.clima.estacionAuto, null, { timeout: 30000 });
  const est = await p.evaluate(() => [APP.P.clima.estacionAuto, APP.P.clima.estacionNombre, APP.P.clima.estacionManual]);
  console.log('estación automática:', JSON.stringify(est)); assert(est[0] && !est[2]);
  // Inicio: tarjeta Ahora
  await p.waitForSelector('[data-ahora] .kpis.ahora', { timeout: 20000 });
  console.log('INICIO:', (await p.innerText('[data-ahora]')).replace(/\s+/g, ' ')); assert(/Ahora en/.test(await p.innerText('[data-ahora]')));
  // Clima
  await p.evaluate(() => location.hash = 'clima'); await p.waitForSelector('#est-actual [data-est-linea] button', { timeout: 20000 }); await p.waitForSelector('[data-ahora] .kpis.ahora');
  const linea = (await p.innerText('#est-actual')).replace(/\s+/g, ' '), ahora = (await p.innerText('[data-ahora]')).replace(/\s+/g, ' ');
  console.log('CLIMA línea:', linea); console.log('CLIMA ahora:', ahora);
  assert(/Estación: .+ a [\d.,]+ km · último dato/.test(linea) && /Cambiar/.test(linea));
  assert(/Temperatura/.test(ahora) && /ETo acumulada hoy/.test(ahora) && /hace \d+/.test(ahora));
  await p.screenshot({ path: '/tmp/v28_clima.png', fullPage: true });
  // elegir otra a mano → manual
  await p.waitForSelector('[data-est]'); const otra = await p.evaluate(() => { const c = [...document.querySelectorAll('[data-est]')].map(t => t.dataset.est).find(c => c !== APP.P.clima.estacionAuto); return c; });
  if (otra) { await p.click(`[data-est="${otra}"] td:nth-child(2)`); await p.click('#b-est-usar'); await p.waitForFunction(c => APP.P.clima.estacionAuto === c, otra, { timeout: 30000 }); assert(await p.evaluate(() => APP.P.clima.estacionManual === true)); console.log('manual respetada:', otra); }
  assert(!errs.length, errs.join('\n'));
  await b.close(); console.log('e2e v28 OK');
})().catch(e => { console.error(e); process.exit(1); });
