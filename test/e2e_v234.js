// v2.34 · e2e: criterio «Planilla · semana completa (dinámico)» por defecto, factor f e intervalos, umbral U por semana, comparador de métodos (interruptores, gráficos, totales) en Programa y Demanda;
// finca de ejemplo y planilla importada; escritorio y 380 px. Capturas en /tmp/r2_*.png
const assert = require('assert'), { abrir } = require('./lib_e2e224.js'), { buscarPlanilla } = require('./lib_planilla.js');
async function programa(t, etq) {
  const p = t.p, W = await p.evaluate(() => innerWidth);
  await p.evaluate(() => APP.ir('programa')); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => ({ crit: document.querySelector('#tf233 select[data-b="programa.criterio233"]').value, txt: [...document.querySelectorAll('#tf233 select[data-b="programa.criterio233"] option')].map(o => o.textContent), u: document.querySelectorAll('#tf233 .tf-u').length, graf: document.querySelectorAll('#cmp233 svg').length, sw: document.querySelectorAll('#cmp233 [data-cmp-m]').length, ancho: document.scrollingElement.scrollWidth, vent: !!document.querySelector('#tf233 select[data-b="programa.ventana233"]'), f: !!document.querySelector('#tf233 input[data-b="programa.factor233"]') }));
  assert.strictEqual(r.crit, 'semanal'); assert(r.txt[0] === 'Planilla · semana completa (dinámico)' && r.txt.some(x => /Planilla exacta/.test(x)) && r.txt.some(x => /MAD/.test(x)), r.txt.join('|'));
  assert(r.u > 10 && r.graf >= 2 && r.sw === 4 && r.vent && r.f, JSON.stringify(r)); assert(r.ancho <= W + 4, `${etq} programa desborda ${r.ancho} > ${W}`);
  await p.evaluate(() => document.querySelector('#tf233').scrollIntoView()); await p.screenshot({ path: `/tmp/r2_${etq}_programa.png` });
  await p.evaluate(() => document.querySelector('#cmp233').scrollIntoView()); await p.screenshot({ path: `/tmp/r2_${etq}_comparador.png` });
  return p;
}
async function interacciones(t) {
  const p = t.p, cols = () => p.evaluate(() => document.querySelectorAll('#tf233 thead th').length - 1);
  assert.strictEqual(await cols(), 4);
  // factor f: f = 3 espacia los riegos (cambia la tabla); se restablece
  const t0 = await p.textContent('#tf233 tbody'); await p.fill('#tf233 input[data-b="programa.factor233"]', '3'); await p.press('#tf233 input[data-b="programa.factor233"]', 'Tab'); await p.waitForTimeout(1200);
  assert.notStrictEqual(await p.textContent('#tf233 tbody'), t0, 'f cambia la tabla'); assert.strictEqual(await p.evaluate(() => APP.P.programa.factor233), 3);
  const t1 = await p.textContent('#tf233 tbody');
  await p.fill('#tf233 input[data-b="programa.factor233"]', ''); await p.press('#tf233 input[data-b="programa.factor233"]', 'Tab'); await p.waitForTimeout(1200); assert.strictEqual(await p.textContent('#tf233 tbody'), t0, 'f vacío = 1');
  // factor por sector e intervalos
  await p.fill('#tf233 input[data-b="programa.intMax233"]', '2'); await p.press('#tf233 input[data-b="programa.intMax233"]', 'Tab'); await p.waitForTimeout(1200);
  assert.strictEqual(await p.evaluate(() => APP.P.programa.intMax233), 2); assert((await p.textContent('#tf233 .tf-int')).length > 10);
  await p.fill('#tf233 input[data-b="programa.intMax233"]', ''); await p.press('#tf233 input[data-b="programa.intMax233"]', 'Tab'); await p.waitForTimeout(800);
  // interruptores: apagar NDVI y FI → desaparecen de la tabla, de los gráficos y de los totales
  await p.uncheck('#cmp233 [data-cmp-m="ndvi"]'); await p.waitForTimeout(900); await p.uncheck('#cmp233 [data-cmp-m="fi"]'); await p.waitForTimeout(900);
  assert.strictEqual(await cols(), 2); assert(!(await p.textContent('#tf233 thead')).includes('NDVI'));
  const c = await p.evaluate(() => ({ leg: [...document.querySelectorAll('#cmp233 .ch-legend')].map(x => x.textContent).join('|'), tot: [...document.querySelectorAll('#cmp233 .cmp-tot tbody tr')].map(x => x.textContent).join('|'), act: APP.P.programa.activos233 }));
  assert(!/NDVI|FI\b/.test(c.leg) && !/NDVI/.test(c.tot) && /Tabulado/.test(c.leg) && /Oferta/.test(c.leg), JSON.stringify(c)); assert.strictEqual(c.act.ndvi, false);
  await p.screenshot({ path: '/tmp/r2_esc_apagados.png' });
  // se recuerda: otra vista y volver
  await p.evaluate(() => APP.ir('demanda')); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => document.querySelectorAll('#cmpd233 [data-cmp-m]:checked').length), 2, 'recordado en Demanda');
  assert(await p.evaluate(() => document.querySelectorAll('#cmpd233 svg').length >= 2)); await p.evaluate(() => document.querySelector('#cmpd233').scrollIntoView()); await p.screenshot({ path: '/tmp/r2_esc_demanda.png' });
  await p.check('#cmpd233 [data-cmp-m="ndvi"]'); await p.check('#cmpd233 [data-cmp-m="fi"]'); await p.waitForTimeout(900);
  assert.strictEqual(await p.evaluate(() => document.querySelectorAll('#cmpd233 [data-cmp-m]:checked').length), 4);
  // sector concreto en el comparador
  await p.selectOption('#cmpd233 [data-cmp-sec]', { index: 1 }); await p.waitForTimeout(700);
  await p.selectOption('#cmpd233 [data-cmp-sec]', 'todos');
  // criterios alternativos
  await p.evaluate(() => APP.ir('programa')); await p.waitForTimeout(2000);
  for (const c of ['planilla', 'mad', 'semanal']) { await p.selectOption('#tf233 select[data-b="programa.criterio233"]', c); await p.waitForTimeout(1000); assert.strictEqual(await p.evaluate(() => APP.P.programa.criterio233), c); assert(await p.evaluate(() => document.querySelectorAll('#tf233 tbody tr').length > 10)); }
}
(async () => {
  for (const [w, etq] of [[1280, 'esc'], [380, 'm380']]) {
    const t = await abrir({ viewport: { width: w, height: 900 } }); await t.demo(); await programa(t, 'ej_' + etq); if (w === 1280) await interacciones(t);
    assert.strictEqual(t.errs.length, 0, 'errores de consola: ' + t.errs.join('|')); await t.cerrar();
  }
  const xlsx = buscarPlanilla();
  if (xlsx) for (const [w, etq] of [[1280, 'esc'], [380, 'm380']]) {
    const t = await abrir({ viewport: { width: w, height: 900 } }); await t.entrar();
    await t.p.waitForSelector('#btn-proto'); const [fc] = await Promise.all([t.p.waitForEvent('filechooser'), t.p.click('#btn-proto')]); await fc.setFiles(xlsx);
    await t.p.waitForFunction(() => APP.P.sectores.length >= 5, null, { timeout: 60000 }); await t.p.waitForTimeout(1500);
    await programa(t, 'plan_' + etq); assert.strictEqual(t.errs.length, 0, 'errores (planilla): ' + t.errs.join('|')); await t.cerrar();
  } else console.log('planilla: se omite');
  console.log('e2e_v234 ok');
})().catch(e => { console.error(e); process.exit(1); });
