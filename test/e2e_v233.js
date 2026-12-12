// v2.33 · e2e: decisión del agua, tiempo y frecuencia por método, fuente de los riegos, datos de campo y de entrada; finca de ejemplo y planilla importada; escritorio y 380 px. Capturas en /tmp/r1_*.png
const assert = require('assert'), { abrir } = require('./lib_e2e224.js'), { buscarPlanilla } = require('./lib_planilla.js');
async function recorrer(t, etq) {
  const p = t.p, W = await p.evaluate(() => innerWidth);
  for (const v of ['demanda', 'metodos', 'programa', 'balance', 'sectores']) {
    await p.evaluate(v => APP.ir(v), v); await p.waitForTimeout(2200);
    const r = await p.evaluate(v => ({ kcv: !!document.querySelector('#kcv222'), dec: !!document.querySelector('#guia-metodos [data-dec233]'), tf: !!document.querySelector('#tf233 table'), fte: !!document.querySelector('#fte233 select'), campo: !!document.querySelector('#campo233'), din: !!document.querySelector('#din233 #din-iaf'), ancho: document.scrollingElement.scrollWidth }), v);
    assert(!r.kcv, 'sin «Kc vigente por sector»');
    if (v === 'demanda') assert(r.dec, 'decisión arriba de Demanda');
    if (v === 'programa') assert(r.tf && r.fte, 'tiempo/frecuencia y fuente en Programa');
    if (v === 'metodos') assert(r.campo && r.din, 'datos de campo y de entrada en Métodos');
    assert(r.ancho <= W + 4, `${etq} ${v}: desborda horizontalmente (${r.ancho} > ${W})`);
    await p.screenshot({ path: `/tmp/r1_${etq}_${v}.png`, fullPage: false });
  }
}
async function interacciones(t) {
  const p = t.p;
  // umbrales editables: con C ≥ 0,2 todo es «agua suficiente»
  await p.evaluate(() => APP.ir('demanda')); await p.waitForTimeout(1500);
  const antes = await p.evaluate(() => document.querySelector('[data-dec233-nivel]').dataset.dec233Nivel);
  await p.fill('input[data-b="demanda.decision233.suficiente"]', '0.2'); await p.press('input[data-b="demanda.decision233.suficiente"]', 'Tab'); await p.fill('input[data-b="demanda.decision233.escasa"]', '0.1'); await p.press('input[data-b="demanda.decision233.escasa"]', 'Tab');
  await p.waitForFunction(() => document.querySelector('[data-dec233-nivel]') && document.querySelector('[data-dec233-nivel]').dataset.dec233Nivel === 'suficiente', null, { timeout: 8000 });
  await p.evaluate(() => { APP.P.demanda.decision233 = { suficiente: 1, escasa: 0.7 }; APP.cambio(); });
  // fuente de los riegos
  await p.evaluate(() => APP.ir('programa')); await p.waitForTimeout(1500);
  await p.selectOption('[data-fte-todos]', 'manual'); await p.waitForTimeout(900);
  assert.strictEqual(await p.evaluate(() => APP.P.programa.fuente233.porSector[APP.P.sectores[0].id]), 'manual');
  assert((await p.textContent('#fte233')).includes('Activo: Ingresado por el usuario'));
  await p.selectOption('[data-fte-todos]', 'plataforma'); await p.waitForTimeout(600);
  // criterio MAD cambia la tabla
  const t1 = await p.textContent('#tf233 tbody'); await p.selectOption('#tf233 select[data-b="programa.criterio233"]', 'mad'); await p.waitForTimeout(900);
  assert.notStrictEqual(await p.textContent('#tf233 tbody'), t1); await p.selectOption('#tf233 select[data-b="programa.criterio233"]', 'planilla');
  // datos de entrada: editar el Kc de una etapa en la sección nueva actualiza el proyecto
  await p.evaluate(() => APP.ir('metodos')); await p.waitForTimeout(1500);
  await p.fill('#din-tabla input[data-b="demanda.kcEtapa.Floración"]', '0.65'); await p.press('#din-tabla input[data-b="demanda.kcEtapa.Floración"]', 'Tab');
  assert.strictEqual(await p.evaluate(() => APP.P.demanda.kcEtapa['Floración']), 0.65); await p.evaluate(() => { APP.P.demanda.kcEtapa['Floración'] = 0.6; APP.cambio(); });
  // Ea/CU/Es: sin ingresar → aviso; al ingresar el sector queda como medido
  assert(await p.evaluate(() => !!document.querySelector('#campo233 .din-falta')));
  const sid = await p.evaluate(() => APP.P.sectores[0].id);
  for (const [k, v] of [['ea', '0.88'], ['cu', '0.84'], ['es', '1']]) { await p.fill(`#campo233 tr[data-sid="${sid}"] input[data-b="${k}"]`, v); await p.press(`#campo233 tr[data-sid="${sid}"] input[data-b="${k}"]`, 'Tab'); }
  assert.deepStrictEqual(await p.evaluate(() => { const s = APP.P.sectores[0]; return [s.ea, s.cu, s.es]; }), [0.88, 0.84, 1]);
  await p.evaluate(() => APP.ir('demanda')); await p.waitForTimeout(1800);
  assert((await p.textContent('[data-out="dm-info"]')).includes('Faltan datos de campo: ingresa Ea, CU y Es medidos'));
  await p.evaluate(() => APP.ir('sectores')); await p.waitForTimeout(1200);
  assert((await p.textContent('#detalles')).includes('Eficiencia de aplicación (Ea)'));
}
(async () => {
  for (const [w, etq] of [[1280, 'esc'], [380, 'm380']]) {
    const t = await abrir({ viewport: { width: w, height: 900 } }); await t.demo(); await recorrer(t, 'ej_' + etq); if (w === 1280) await interacciones(t);
    assert.strictEqual(t.errs.length, 0, 'errores de consola: ' + t.errs.join('|')); await t.cerrar();
  }
  const xlsx = buscarPlanilla();
  if (xlsx) for (const [w, etq] of [[1280, 'esc'], [380, 'm380']]) {
    const t = await abrir({ viewport: { width: w, height: 900 } }); await t.entrar();
    await t.p.waitForSelector('#btn-proto'); const [fc] = await Promise.all([t.p.waitForEvent('filechooser'), t.p.click('#btn-proto')]); await fc.setFiles(xlsx);
    await t.p.waitForFunction(() => APP.P.sectores.length >= 5, null, { timeout: 60000 }); await t.p.waitForTimeout(1500);
    await recorrer(t, 'plan_' + etq); assert.strictEqual(t.errs.length, 0, 'errores (planilla): ' + t.errs.join('|')); await t.cerrar();
  } else console.log('planilla: se omite');
  console.log('e2e_v233 ok');
})().catch(e => { console.error(e); process.exit(1); });
