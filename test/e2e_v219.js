// v2.19 · «Si el agua no alcanza» con programación lineal y Objetivo 4 (histórico de 3 temporadas) en la finca de ejemplo. Capturas /tmp/v219_*.png
// Uso: python3 -m http.server 8769 (en la raíz del repo) y  node test/e2e_v219.js
const assert = require('assert'), fs = require('fs'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => APP.VERSION), '2.19.0');
  // rendimiento y precios de ejemplo (para estimar la pérdida en CLP) y una oferta más escasa
  await p.evaluate(() => {
    const KG = { Chardonnay: 12000, 'Pinot Noir': 8500, Malbec: 10500 }; APP.P.sectores.forEach(s => { s.rend213 = { kgHa: KG[s.variedad], hist: [] }; });
    const c = APP.P.demanda.apagar213 = APP.P.demanda.apagar213 || {}; c.precio = { Chardonnay: 450, 'Pinot Noir': 650, Malbec: 520 }; c.periodo = 'temporada'; c.metodo = 'tabla';
    APP.P.oferta.acciones = 15; APP.P.oferta.turnos = {}; APP.cambio();
  });
  await p.waitForTimeout(800);
  /* ---- 1) Si el agua no alcanza: Prioridad + Programación lineal ---- */
  await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForSelector('#v213-apagar'); await p.waitForSelector('#v219-lp-out table', { timeout: 20000 });
  await p.waitForTimeout(800);
  const lp = await p.evaluate(() => { const c = APP.temp.lpComp; return { estado: c.lp.estado, ms: c.lp.ms, nodos: c.lp.nodos, vars: c.lp.vars, filas: c.lp.filas, unidad: c.inp.unidad, lpClp: c.lp.perdida.clp, lpEn: c.lp.energiaClp, prClp: c.prio.perdida.clp, prEn: c.prio.energiaClp, apLP: c.lp.sectoresApagados, conLP: c.lp.sectoresConApagado, semLP: c.lp.semanasApagadas, apPr: c.prio.sectoresApagados, semPr: c.prio.semanasApagadas, S: c.inp.S, T: c.inp.T, fact: LPR.factible(c.inp, c.lp.x, c.lp.pozo, 1e-6) }; });
  console.log('LP vs Prioridad:', JSON.stringify(lp)); assert.strictEqual(lp.estado, 'optimo'); assert(lp.ms < 2000 && lp.S === 12 && lp.fact); assert(lp.lpClp + lp.lpEn < lp.prClp + lp.prEn, 'el óptimo pierde menos');
  assert((await p.$$('.lp-grid')).length === 2, 'dos cuadrículas lado a lado'); assert((await p.$$('.lp-grid .lp-c')).length >= 2 * 12 * 40);
  await p.evaluate(() => document.querySelector('#v219-lp').scrollIntoView({ block: 'start' })); await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/v219_lp_comparacion.png' });
  await p.evaluate(() => document.querySelector('#v219-lp .lp-grid').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/v219_lp_plan.png' });
  await p.evaluate(() => document.querySelector('#lp-ch1').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/v219_lp_curvas.png' });
  // solo LP, solo Prioridad, opciones (apagado mínimo 3 semanas, sin precios)
  for (const m of ['lp', 'prioridad', 'ambos']) { await p.evaluate(m => { const r = document.querySelector(`[name=lp-metodo][value=${m}]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, m); await p.waitForTimeout(900); }
  await p.evaluate(() => { const i = document.querySelector('[data-lp=minApagado]'); i.value = 3; i.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForFunction(() => APP.temp.lpComp && APP.temp.lpComp.lp.K === 3, null, { timeout: 20000 }).catch(async e => { console.log('DEBUG', errs, await p.evaluate(() => document.querySelector('#v219-lp-out').innerText.slice(0, 300)), await p.evaluate(() => JSON.stringify([APP.P.demanda.lp219, APP.temp.lpComp && APP.temp.lpComp.lp.K, APP.temp.lpCache && APP.temp.lpCache.k.slice(0,120)]))); throw e; }); await p.waitForTimeout(500);
  console.log('apagado mínimo 3:', await p.evaluate(() => { const l = APP.temp.lpComp.lp; return JSON.stringify({ estado: l.estado, ms: Math.round(l.ms), heur: l.heuristica, gap: l.gap }); }));
  await p.evaluate(() => { const i = document.querySelector('[data-lp=modo]'); i.value = 'deficit'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForFunction(() => APP.temp.lpComp && APP.temp.lpComp.inp.unidad === 'rel', null, { timeout: 20000 }); await p.waitForTimeout(500);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#lp-xls')]); assert(/reparto_optimo/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await p.evaluate(() => { const i = document.querySelector('[data-lp=modo]'); i.value = 'valor'; i.dispatchEvent(new Event('change', { bubbles: true })); const k = document.querySelector('[data-lp=minApagado]'); k.value = 1; k.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(1500);
  /* ---- 2) Objetivo 4: histórico de 3 temporadas ---- */
  await p.evaluate(() => { location.hash = 'historico'; }); await p.waitForSelector('#h4-sec');
  await p.screenshot({ path: '/tmp/v219_hist_vacio.png', fullPage: false });
  const [pl] = await Promise.all([p.waitForEvent('download'), p.click('#h4-plantilla')]); assert(/plantilla_riegos_historicos/.test(pl.suggestedFilename()), pl.suggestedFilename());
  await pl.saveAs('/tmp/v219_plantilla.xlsx');
  // importar un archivo CSV con frecuencia × tiempo y volumen (flujo real: selector de archivo + asignación de columnas)
  const y0 = await p.evaluate(() => +APP.P.finca.inicio.slice(0, 4)), csv = ['temporada;sector;fecha;semana;volumen_m3;riegos;horas_por_riego'];
  for (let i = 0; i < 20; i++) { csv.push(`${y0 - 1};Sector 1;${y0}-${String(8 + Math.floor(i / 4)).padStart(2, '0')}-${String(3 + (i % 4) * 7).padStart(2, '0')};;${i % 2 ? '' : 400};${i % 2 ? 3 : ''};${i % 2 ? 5 : ''}`); }
  fs.writeFileSync('/tmp/v219_riegos.csv', csv.join('\n'));
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), (async () => { await p.click('#b-hist'); await p.click('.modal-f [data-v=h4]'); })()]); await fc.setFiles('/tmp/v219_riegos.csv');
  await p.waitForSelector('.modal-bg .map-grid'); await p.screenshot({ path: '/tmp/v219_hist_importar.png' }); await p.click('.modal-bg button.primary'); await p.waitForSelector('#h4-sec table', { timeout: 20000 }); await p.waitForTimeout(2500);
  const nImp = await p.evaluate(() => APP.P.hist4.regs.length); assert.strictEqual(nImp, 20, 'registros importados ' + nImp);
  // ejemplo sintético de 3 temporadas
  await p.click('#h4-ejemplo'); await p.waitForSelector('#h4-out .kpis', { timeout: 30000 }); await p.waitForSelector('#h4-c1-2 svg', { timeout: 30000 }); await p.waitForTimeout(600);
  const o4 = {}; for (const prop of ['lp', 'plataforma', 'prioridad']) {
    await p.selectOption('#h4-prop', prop); await p.waitForFunction(pr => APP.temp.h4cache && JSON.parse(APP.temp.h4cache.k)[0].propuesta === pr && document.querySelector('#h4-out .kpis'), prop, { timeout: 30000 }); await p.waitForTimeout(500);
    o4[prop] = await p.evaluate(() => APP.temp.h4cache.c.temps.map(r => ({ a: r.anio, redPct: +r.resumen.finca.redPct.toFixed(1), redMm: +r.resumen.finca.redMm.toFixed(1), redM3: Math.round(r.resumen.finca.red), p: r.resumen.finca.t.p }))); 
    await p.evaluate(() => document.querySelector('#h4-sec').scrollIntoView({ block: 'start' })); await p.screenshot({ path: `/tmp/v219_hist_${prop}.png` });
  }
  console.log('Objetivo 4:', JSON.stringify(o4)); Object.values(o4).forEach(a => assert.strictEqual(a.length, 3)); o4.lp.forEach(t => assert(t.redPct > 0, 'la programación lineal reduce el déficit ' + JSON.stringify(t)));
  await p.selectOption('#h4-prop', 'lp'); await p.waitForFunction(() => APP.temp.h4cache && JSON.parse(APP.temp.h4cache.k)[0].propuesta === 'lp' && document.querySelector('#h4-out .kpis'), null, { timeout: 30000 }); await p.waitForTimeout(800); await p.selectOption('#h4-sector', await p.evaluate(() => APP.P.sectores[2].id)); await p.waitForTimeout(800); await p.selectOption('#h4-anio', String(y0 - 1)); await p.waitForTimeout(800);
  await p.evaluate(() => document.querySelector('#h4-out .kpis').scrollIntoView({ block: 'start' })); await p.screenshot({ path: '/tmp/v219_hist_sector.png' });
  await p.evaluate(() => document.querySelector('#h4-c1-0').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/v219_hist_curvas.png' });
  await p.selectOption('#h4-anio', 'todas'); await p.waitForTimeout(800);
  await p.evaluate(() => document.querySelector('#h4-xls').scrollIntoView({ block: 'center' })); await p.screenshot({ path: '/tmp/v219_hist_tabla.png' });
  const [dx] = await Promise.all([p.waitForEvent('download'), p.click('#h4-xls')]); assert(/objetivo4/.test(dx.suggestedFilename())); await dx.saveAs('/tmp/v219_objetivo4.xlsx');
  // las demás vistas siguen sin errores
  for (const v of ['inicio', 'agua', 'programa', 'balance', 'sectores']) { await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(700); }
  console.log('errores:', JSON.stringify(errs)); assert.strictEqual(errs.length, 0, errs.join('\n'));
  await b.close(); console.log('e2e_v219 ok');
})().catch(e => { console.error(e); process.exit(1); });
