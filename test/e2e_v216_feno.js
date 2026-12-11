// v2.16 · frío invernal, brotación unificada y fases por variedad en la interfaz (datos reales de la estación Ovalle [Talhuén] de data/clima). Capturas /tmp/v216_feno_*.png
// Uso: python3 -m http.server 8769 (raíz del repo) y  node test/e2e_v216_feno.js
const assert = require('assert'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  await p.evaluate(async () => { await APP.usarEstacion('TLH', { reemplazar: true, manual: true }); APP.recalc(); });
  const F = await p.evaluate(() => { const R = APP.R; return Object.fromEntries(Object.entries(R.feno).map(([v, x]) => [v, [x.metodo, x.fecha, x.frioCumplido, x.fases['Floración'], x.fases['Cuaje'], x.fases['Envero'], x.fases['Madurez']]])); });
  console.log('fechas estimadas (TLH 2026):', JSON.stringify(F)); assert.strictEqual(F.Chardonnay[0], 'frio');
  // Clima: tarjeta de frío + KPI con la fecha unificada (ya no la fija del 15 de septiembre)
  await p.evaluate(() => { location.hash = 'clima'; }); await p.waitForSelector('#v216-clima .kpis', { timeout: 20000 }); await p.waitForTimeout(1500);
  const t = await p.innerText('#view'); assert(/Frío invernal y brotación/.test(t) && /Horas frío base 7/.test(t) && /Unidades Utah/.test(t) && /GDD base 10 plataforma/.test(t), 'tarjeta de frío');
  const kpi = await p.innerText('.kpi.sol'); console.log('KPI GDD:', kpi.replace(/\s+/g, ' ')); assert(/desde brotación: \d\d-\d\d-2026/.test(kpi) && !/15-09/.test(kpi), kpi);
  const fp = await p.evaluate(() => APP.fenoPrincipal()); assert(kpi.includes(fp.fecha.slice(8, 10) + '-' + fp.fecha.slice(5, 7)), 'KPI con la fecha unificada ' + fp.fecha);
  await p.evaluate(() => document.querySelector('#v216-clima').scrollIntoView()); await p.waitForTimeout(600); await p.screenshot({ path: '/tmp/v216_feno_clima.png' });
  // Demanda: requerimientos, brotación observada con prioridad, fechas por variedad
  await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForSelector('#v216-demanda #v216-fases table', { timeout: 20000 }); await p.waitForTimeout(1200);
  const t2 = await p.textContent('#v216-demanda'); assert(/Requerimiento de frío/.test(t2) && /Chardonnay/.test(t2) && /Floración/.test(t2) && /Anzanello/.test(t2));
  await p.evaluate(() => document.querySelector('#v216-demanda').scrollIntoView()); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/v216_feno_demanda.png' });
  await p.fill('[data-brotobs="Chardonnay"]', '2026-09-05'); await p.dispatchEvent('[data-brotobs="Chardonnay"]', 'change'); await p.waitForTimeout(900);
  const m = await p.evaluate(() => ({ f: APP.R.feno.Chardonnay, d: APP.R.dem.sectores.find(s => s.variedad === 'Chardonnay').dias.find(x => x.etapaFeno !== 'Dormancia').fecha }));
  assert.strictEqual(m.f.metodo, 'manual'); assert.strictEqual(m.f.fecha, '2026-09-05'); assert.strictEqual(m.d, '2026-09-05', 'las etapas del motor usan la fecha observada');
  const t3 = await p.innerText('#v216-fases'); assert(/05-09-2026/.test(t3) && /observada/.test(t3), t3.slice(0, 300));
  await p.evaluate(() => { location.hash = 'clima'; }); await p.waitForTimeout(1500);
  const kpi2 = await p.innerText('.kpi.sol'); console.log('KPI tras la fecha observada:', kpi2.replace(/\s+/g, ' ')); if ((await p.evaluate(() => APP.fenoPrincipal().variedad)) === 'Chardonnay') assert(/05-09-2026/.test(kpi2), kpi2);
  assert(!errs.length, errs.join('\n')); console.log('OK e2e v2.17 fenología'); await b.close();
})().catch(e => { console.error('FALLO', e); process.exit(1); });
