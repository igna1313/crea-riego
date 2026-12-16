// v2.24 · recorrido de P19–P24 en navegador (escritorio y 380 px): sin errores de consola. Capturas en /tmp/w3_<ancho>_*.png. Uso: node test/e2e_v224.js (servidor estático en :8769)
const assert = require('assert'), { abrir } = require('./lib_e2e224.js');
async function recorrido(ancho, alto) {
  const t = await abrir({ viewport: { width: ancho, height: alto }, ctx: { permissions: ['notifications', 'clipboard-read', 'clipboard-write'] } }), p = t.p, cap = n => p.screenshot({ path: `/tmp/w3_${ancho}_${n}.png` });
  await p.addInitScript(() => { window.__notifs = []; function F(t, o) { window.__notifs.push([t, o && o.body]); } F.permission = 'granted'; F.requestPermission = async () => 'granted'; window.Notification = F; });
  // P19 · finca nueva: asistente
  await t.entrar(); await p.waitForSelector('#card-asistente'); await cap('p19_inicio');
  await p.click('[data-asi-abrir]'); await p.waitForSelector('#asi-bg'); await cap('p19_paso1');
  await p.fill('#asi-bg #ub-lat', '-30.71'); await p.fill('#asi-bg #ub-lon', '-71.35'); await p.click('#asi-bg #ub-coord'); await p.waitForTimeout(600);
  await p.click('[data-asi=sig]'); await cap('p19_paso2');
  await p.click('[data-asi=sig]'); await p.fill('#asi-bg [data-b="oferta.acciones"]', '30'); await p.dispatchEvent('#asi-bg [data-b="oferta.acciones"]', 'change'); await cap('p19_paso3');
  assert(await p.evaluate(() => APP.P._aguaRevisada), 'el paso de agua queda revisado');
  await p.click('[data-asi=sig]'); await p.waitForTimeout(1500); await cap('p19_paso4');
  await p.click('[data-asi=sig]'); await cap('p19_paso5'); await p.click('[data-asi=cerrar]');
  assert.strictEqual(await p.evaluate(() => APP.P.asistente.paso), 4, 'recuerda el avance');
  // finca de ejemplo para el resto
  await p.evaluate(() => APP.cargarDemo()); await p.waitForFunction(() => APP.P.sectores.length > 0); await p.waitForTimeout(800);
  await p.evaluate(() => { APP.P.demanda.estrategia = 'rdc'; APP.recalc(); });
  // P20 · aviso semanal
  await p.evaluate(() => APP.ir('inicio')); await p.waitForSelector('#card-aviso'); await p.evaluate(() => document.querySelector('#card-aviso').scrollIntoView()); await cap('p20_aviso');
  await p.click('#card-aviso [data-av=copiar]'); assert(/Water Budget/.test(await p.evaluate(() => navigator.clipboard.readText())));
  await p.click('#card-aviso [data-av=on]'); await p.waitForTimeout(600); assert.strictEqual(await p.evaluate(() => window.__notifs.length), 1);
  // P21 · plan vs aplicado
  await p.evaluate(() => APP.ir('programa')); await p.waitForSelector('[data-apl]'); await p.click('[data-apl]'); await p.waitForTimeout(600);
  assert.strictEqual(await p.evaluate(() => APP.P.registros.filter(r => r.tipo === 'riego').length), 1);
  await p.evaluate(() => document.querySelector('#card-plan-apl').scrollIntoView()); await cap('p21_plan_vs_aplicado');
  // P22 · xilema
  await p.evaluate(() => APP.ir('cuaderno')); await p.waitForSelector('#xl-nuevo'); await p.click('#xl-nuevo'); await p.waitForSelector('[data-xn=valor]'); await p.selectOption('[data-xn=sector]', { index: 4 }); await p.fill('[data-xn=valor]', '-1,5'); await p.click('.modal-f .primary'); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#card-xilema').scrollIntoView()); await cap('p22_xilema'); assert(await p.$('[data-xil-aviso]'));
  // P23 · reporte de temporada
  await p.evaluate(() => APP.ir('balance')); await p.waitForSelector('#rep-temp'); const [pop] = await Promise.all([p.context().waitForEvent('page'), p.click('#rep-temp')]);
  await pop.waitForLoadState(); assert.strictEqual(await pop.$$eval('h2', e => e.length), 8); await pop.screenshot({ path: `/tmp/w3_${ancho}_p23_reporte.png`, fullPage: true }); await pop.close();
  // P24 · visita a terreno
  await p.evaluate(() => { const s = APP.P.sectores[0], c = Geo.centroide(s.geom); APP.P.muestreo = { [s.id]: [{ id: 'set1', sid: s.id, fuente: 'ndvi', etiqueta: 'NDVI', fecha: '2026-11-20', modo: 'mayor', gen: 216, ver: true, k: 2, info: null, puntos: [0, 1, 2].map(i => ({ n: i + 1, zona: i % 2, lat: c[1] + i * 0.0004, lon: c[0] })) }] }; APP.cambio(); APP.ir('inicio'); });
  await p.waitForSelector('[data-vt-abrir]'); await p.click('[data-vt-abrir]'); await p.waitForSelector('.vt-pt'); await p.waitForTimeout(1500);
  await p.fill('[data-vt-f=brote]', '55'); await p.fill('[data-vt-f=obs]', 'prueba'); await p.click('.vt-form button[type=submit]'); await p.waitForTimeout(600); await cap('p24_visita');
  assert(await p.evaluate(() => APP.P.registros.some(r => r.variable === 'Largo de brote')));
  await p.click('[data-vt=x]');
  const e = t.errs.slice(); await t.cerrar(); return e;
}
(async () => {
  for (const [w, h] of [[1280, 900], [380, 800]]) { const errs = await recorrido(w, h); console.log(`${w} px · errores de consola: ${errs.length}`, errs); assert.strictEqual(errs.length, 0); }
  console.log('e2e v2.24 ok');
})().catch(e => { console.error(e); process.exit(1); });
