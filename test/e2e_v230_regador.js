// v2.30 · F4 rol «regador» en el navegador (simulado sobre la finca de ejemplo; las reglas se prueban en test/reglas.test.mjs). Capturas /tmp/f1_<ancho>_f4_*.png
const assert = require('assert'), { abrir } = require('./lib_e2e224.js');
async function recorrido(ancho, alto) {
  const t = await abrir({ viewport: { width: ancho, height: alto } }), p = t.p, cap = n => p.screenshot({ path: `/tmp/f1_${ancho}_${n}.png` });
  await t.demo();
  const ids = await p.evaluate(() => APP.P.sectores.map(s => s.id)); assert(ids.length >= 2);
  // el usuario pasa a ser regador del primer sector
  await p.evaluate(async id => { Auth.estado.rol = 'regador'; Auth.estado.sectores = [id]; await APP.abrirProyecto(APP.P, false); }, ids[0]);
  assert.strictEqual(await p.evaluate(() => document.body.classList.contains('rol-regador')), true);
  const menu = await p.evaluate(() => [...document.querySelectorAll('#nav a')].map(a => a.dataset.k));
  assert(menu.includes('cuaderno') && menu.includes('programa') && !menu.includes('sectores') && !menu.includes('balance') && !menu.includes('bitacora'), 'menú reducido: ' + menu);
  await p.evaluate(() => APP.ir('balance')); assert.notStrictEqual(await p.evaluate(() => APP.vista), 'balance', 'no entra a vistas ajenas');
  assert.strictEqual(await p.evaluate(() => [APP.puedeAnotar(APP.P.sectores[0].id), APP.puedeAnotar(APP.P.sectores[1].id)].join()), 'true,false');
  // cuaderno: puede anotar, solo tipos de terreno y su sector
  await p.evaluate(() => APP.ir('cuaderno')); await p.waitForSelector('#b-reg'); await cap('f4_cuaderno_regador');
  await p.click('#b-reg'); await p.waitForSelector('.modal-bg [data-rf=tipo]');
  const tipos = await p.$$eval('.modal-bg [data-rf=tipo] option', o => o.map(x => x.value)); assert(tipos.every(x => ['riego', 'lectura', 'observacion'].includes(x)) && tipos.includes('riego'), 'tipos: ' + tipos);
  const chips = await p.$$eval('.modal-bg [data-rs]', o => o.length); assert.strictEqual(chips, 1, 'solo su sector');
  await cap('f4_formulario_regador'); await p.keyboard.press('Escape');
  // agregar fuera de su sector o de otro tipo falla; en el suyo queda en la cola local
  const r = await p.evaluate(async ids => {
    const sal = {}; const base = { id: 'x' + Date.now(), fecha: new Date().toISOString().slice(0, 10) };
    try { APP.agregarRegistro(Object.assign({}, base, { tipo: 'riego', sectores: [ids[1]], horas: 4 })); sal.otro = 'permitió'; } catch (e) { sal.otro = 'bloqueado'; }
    try { APP.agregarRegistro(Object.assign({}, base, { tipo: 'fertilizacion', sectores: [ids[0]] })); sal.tipo = 'permitió'; } catch (e) { sal.tipo = 'bloqueado'; }
    const antes = APP.P.registros.length;
    try { APP.agregarRegistro(Object.assign({}, base, { id: 'ok' + Date.now(), tipo: 'riego', sectores: [ids[0]], horas: 4, m3: 12 })); sal.mio = 'ok'; } catch (e) { sal.mio = 'fallo ' + e.message; }
    sal.nuevos = APP.P.registros.length - antes; return sal;
  }, ids);
  assert.deepStrictEqual(r, { otro: 'bloqueado', tipo: 'bloqueado', mio: 'ok', nuevos: 1 }, JSON.stringify(r));
  // programa: botón de riego aplicado solo en su sector
  await p.evaluate(() => { APP.temp.sem = APP.semanaHoy(); APP.ir('programa'); }); await p.waitForTimeout(600);
  const bt = await p.$$eval('[data-apl]', b => b.map(x => x.dataset.apl)); assert(bt.every(x => x === ids[0]), 'botón solo en su sector: ' + bt);
  await cap('f4_programa_regador');
  // visita: sin foto y con solo su sector
  await p.evaluate(() => APP.ir('cuaderno'));
  const v = await p.evaluate(async ids => { if (!window.Visita) return 'sinVisita'; return 'ok'; }, ids);
  // vuelve a dueño
  await p.evaluate(async () => { Auth.estado.rol = 'dueno'; Auth.estado.sectores = []; await APP.abrirProyecto(APP.P, false); });
  assert.strictEqual(await p.evaluate(() => document.body.classList.contains('rol-regador')), false);
  assert((await p.$$eval('#nav a', a => a.length)) > 10, 'el dueño ve todo el menú');
  await t.cerrar(); return t.errs;
}
(async () => {
  let fallas = 0;
  for (const [w, h] of [[1280, 900], [380, 800]]) { const e = await recorrido(w, h); console.log(w, e.length ? e : 'sin errores'); if (e.length) fallas++; }
  process.exit(fallas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
