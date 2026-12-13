// v2.35 · e2e: frecuencias variadas con el criterio «ETc máxima semanal» (finca de ejemplo y planilla importada); escritorio y 380 px. Capturas /tmp/r5_*.png
const assert = require('assert'), { abrir } = require('./lib_e2e224.js'), { buscarPlanilla } = require('./lib_planilla.js');
const distr = () => {
  const R = APP.R, hoy = APP.semanaHoy(), out = { modo: APP.P.programa.modoFrecuencia, hoy, sectores: [] };
  R.prog.forEach(s => {
    const f = { semana: {}, temporada: {} };
    s.semanas.forEach((w, i) => { if (!w.riegos) { f.temporada.sin = (f.temporada.sin || 0) + 1; return; } const k = w.frec.principal; f.temporada[k] = (f.temporada[k] || 0) + 1; if (i === hoy) f.semana = { riegos: w.riegos, cada: w.frec.cada, t: w.tRiego }; });
    out.sectores.push({ nombre: s.nombre, f });
  });
  return out;
};
async function revisar(t, etq) {
  const p = t.p; await p.evaluate(() => APP.ir('programa')); await p.waitForTimeout(2500);
  const d = await p.evaluate(distr); console.log(etq, JSON.stringify(d));
  assert.strictEqual(d.modo, 'etcmax');
  const todos7 = d.sectores.every(s => Object.keys(s.f.temporada).every(k => k === '7' || k === 'sin')); assert(!todos7, 'no todo cada 7 días');
  const claves = new Set(d.sectores.flatMap(s => Object.keys(s.f.temporada))); assert(claves.size >= 3, 'variedad de frecuencias ' + [...claves]);
  const W = await p.evaluate(() => innerWidth), anc = await p.evaluate(() => document.documentElement.scrollWidth); assert(anc <= W + 4, `desborda ${anc} > ${W}`);
  await p.evaluate(() => { APP.temp.sem = Math.min(20, APP.R.semanas.length - 1); APP.ir('programa'); }); await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('table.prog').scrollIntoView()); await p.screenshot({ path: `/tmp/r5_${etq}_plan.png` });
  await p.evaluate(() => APP.ir('inicio')); await p.waitForTimeout(1500); await p.screenshot({ path: `/tmp/r5_${etq}_inicio.png` });
}
(async () => {
  for (const [w, etq] of [[1280, 'ej_esc'], [380, 'ej_m380']]) { const t = await abrir({ viewport: { width: w, height: 900 } }); await t.demo(); await revisar(t, etq); assert.strictEqual(t.errs.length, 0, t.errs.join('|')); await t.cerrar(); }
  const xlsx = buscarPlanilla();
  if (xlsx) for (const [w, etq] of [[1280, 'plan_esc'], [380, 'plan_m380']]) {
    const t = await abrir({ viewport: { width: w, height: 900 } }); await t.entrar();
    await t.p.waitForSelector('#btn-proto'); const [fc] = await Promise.all([t.p.waitForEvent('filechooser'), t.p.click('#btn-proto')]); await fc.setFiles(xlsx);
    await t.p.waitForFunction(() => APP.P.sectores.length >= 5, null, { timeout: 60000 }); await t.p.waitForTimeout(1500);
    await revisar(t, etq); assert.strictEqual(t.errs.length, 0, t.errs.join('|')); await t.cerrar();
  } else console.log('planilla: se omite');
  console.log('e2e_v235 ok');
})().catch(e => { console.error(e); process.exit(1); });
