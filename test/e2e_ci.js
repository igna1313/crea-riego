// v2.27 · Pruebas de navegador para CI (Playwright + Chromium). No dependen de la red externa: se ignoran los errores de teselas, Firebase y fuentes.
//  1) recorrido de todas las vistas con la finca de ejemplo, sin errores de consola, en escritorio y a 380 px
//  2) inventario de controles: lo que está en test/inventario_base.json debe seguir existiendo (node test/e2e_ci.js --escribir regenera la base)
//  3) páginas de privacidad y términos, aceptación en el ingreso, descargar mis datos y borrar mi cuenta (diálogo)
//  4) importar la planilla .xlsx (se omite si no hay planilla local)
// Uso: servidor estático en :8769 (python3 -m http.server 8769) y  node test/e2e_ci.js   · Capturas: /tmp/s1_*.png
const assert = require('assert'), fs = require('fs'), path = require('path'), { abrir } = require('./lib_e2e224.js'), { buscarPlanilla } = require('./lib_planilla.js');
const BASE_JSON = path.join(__dirname, 'inventario_base.json'), ESCRIBIR = process.argv.includes('--escribir');
const VISTAS = ['inicio', 'campo', 'sectores', 'satelite', 'suelo', 'vigorcem', 'agrupar', 'clima', 'sondas', 'agua', 'demanda', 'metodos', 'programa', 'balance', 'historico', 'cuaderno', 'bitacora', 'ayuda', 'perfil'];
const INV = () => {
  const set = new Set();
  document.querySelectorAll('#view button, #view a[href], #view input, #view select, #view textarea, #view summary, #nav a, header button').forEach(e => {
    if (e.closest('#toasts')) return;
    const id = e.id ? '#' + e.id : '', b = e.getAttribute('data-b') ? '[b=' + e.getAttribute('data-b') + ']' : '';
    if (id || b) set.add(e.tagName.toLowerCase() + id + b);
  });
  return [...set].sort();
};
const FIJO = new Date('2026-12-12T12:00:00-03:00');
async function sesion(ancho, alto) {
  const t = await abrir({ viewport: { width: ancho, height: alto } });
  await t.ctx.clock.setFixedTime(FIJO); return t;
}
(async () => {
  const inv = {}, fallas = [];
  for (const [ancho, alto] of [[1280, 900], [380, 800]]) {
    const t = await sesion(ancho, alto), p = t.p; await t.demo();
    for (const v of VISTAS) {
      await p.evaluate(v => APP.ir(v), v); await p.waitForTimeout(700);
      assert(await p.evaluate(() => document.querySelector('#view').children.length > 0), `la vista ${v} no dibujó nada`);
      if (ancho === 1280) inv[v] = await p.evaluate(INV);
    }
    console.log(`${ancho} px · ${VISTAS.length} vistas · errores de consola: ${t.errs.length}`, t.errs.slice(0, 3));
    assert.strictEqual(t.errs.length, 0, 'errores de consola a ' + ancho + ' px');
    await t.cerrar();
  }
  if (ESCRIBIR) { fs.writeFileSync(BASE_JSON, JSON.stringify(inv, null, 1) + '\n'); console.log('inventario base escrito'); }
  else {
    const base = JSON.parse(fs.readFileSync(BASE_JSON, 'utf8'));
    for (const v of Object.keys(base)) { const f = base[v].filter(x => !inv[v].includes(x)); if (f.length) fallas.push(`${v}: faltan ${f.join(', ')}`); }
    console.log('inventario de controles:', Object.values(base).reduce((a, x) => a + x.length, 0), 'controles de la base; faltan', fallas.length ? fallas : 'ninguno');
    assert.deepStrictEqual(fallas, [], 'faltan controles respecto de la base');
  }

  // 3) privacidad, términos, aceptación, mis datos y borrar cuenta
  let t = await sesion(1280, 900), p = t.p;
  for (const pg of ['privacidad', 'terminos']) {
    await p.goto(`http://localhost:8769/${pg}.html`); assert(/Borrador, revísalo/.test(await p.textContent('.borrador')), pg + ' lleva el aviso de borrador');
    if (pg === 'privacidad') await p.screenshot({ path: '/tmp/s1_privacidad.png', fullPage: false });
  }
  await p.goto('http://localhost:8769/'); await p.waitForSelector('#lg-nombre, #lg-local, #lg-acepto', { timeout: 30000 });
  if (await p.$('#lg-acepto')) {
    assert(await p.$('a[href="privacidad.html"]') && await p.$('a[href="terminos.html"]'), 'enlaces legales en el ingreso');
    await p.screenshot({ path: '/tmp/s1_aceptacion_login.png' });
  }
  await t.entrar(); await p.waitForFunction(() => window.APP && APP.pedirAceptacion);
  const modal = p.evaluate(() => APP.pedirAceptacion());   // el diálogo obligatorio: no deja seguir sin marcar la casilla
  await p.waitForSelector('#acp-ok'); await p.waitForTimeout(700); await p.screenshot({ path: '/tmp/s1_aceptacion_modal.png' });
  await p.evaluate(() => { Auth.aceptarTerminos = async () => { }; }); await p.click('.modal-bg button.primary'); await p.waitForTimeout(300);
  assert(await p.$('#acp-ok'), 'sin marcar la casilla el diálogo sigue abierto'); await p.check('#acp-ok'); await p.click('.modal-bg button.primary');
  assert.strictEqual(await modal, true, 'acepta y continúa');
  await p.evaluate(() => APP.ir('perfil')); await p.waitForSelector('#b-mis-datos');
  assert(await p.$('a[href="privacidad.html"]'), 'enlace a la política en Mi cuenta');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#b-mis-datos')]);
  const datos = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert(datos.aplicacion === 'Water Budget' && Array.isArray(datos.fincasEnEsteNavegador), 'descarga de datos');
  await p.evaluate(() => { document.querySelector('#priv-legal').scrollIntoView(); }); await p.screenshot({ path: '/tmp/s1_mis_datos.png' });
  // diálogo de borrar cuenta (con fincas simuladas, sin tocar ninguna nube)
  await p.evaluate(() => { Auth.resumenBorrado = async () => ({ propias: [{ id: 'a', nombre: 'Viña Norte', otros: ['Ana Pérez', 'Luis Soto'] }, { id: 'b', nombre: 'Viña Sur', otros: [] }], compartidas: [{ id: 'c', nombre: 'Fundo Lo Rojas', rol: 'editor' }] }); APP.user = Object.assign({}, APP.user, { proveedores: ['password'], nube: true }); });
  p.evaluate(() => APP.dialogoBorrarCuenta()); await p.waitForSelector('#bc-texto'); await p.waitForTimeout(700); await p.screenshot({ path: '/tmp/s1_borrar_cuenta.png' });
  await p.fill('#bc-texto', 'borrar'); await p.fill('#bc-clave', 'x'); await p.click('.modal-bg button.danger'); await p.waitForTimeout(300);
  assert(/BORRAR/.test(await p.textContent('#bc-err')), 'exige escribir BORRAR'); await p.click('.modal-bg button.ghost');
  // recordatorio de respaldo (más de 30 días)
  await p.evaluate(() => APP.cargarDemo()); await p.waitForFunction(() => APP.P.sectores.length > 0); await p.waitForTimeout(500);
  await p.evaluate(() => { localStorage.setItem('crea_ultimo_respaldo', new Date(Date.now() - 45 * 86400000).toISOString()); APP.ir('inicio'); });
  await p.waitForTimeout(500); await p.evaluate(() => APP.ir('perfil'));
  await p.waitForSelector('#aviso-respaldo'); assert(/45 días/.test(await p.textContent('#aviso-respaldo')));
  await p.screenshot({ path: '/tmp/s1_respaldo_aviso.png' });
  await p.evaluate(() => { document.querySelector('#b-exp').click(); }); await p.waitForTimeout(400);
  assert.strictEqual(await p.$('#aviso-respaldo'), null, 'el aviso desaparece al descargar');
  assert.strictEqual(t.errs.length, 0, 'sin errores de consola en privacidad/cuenta: ' + t.errs.join('|'));

  // 4) importar la planilla
  const xlsx = buscarPlanilla();
  if (xlsx) {
    await t.cerrar(); t = await sesion(1280, 900); p = t.p; await t.entrar();
    await p.waitForSelector('#btn-proto'); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#btn-proto')]); await fc.setFiles(xlsx);
    await p.waitForFunction(() => APP.P.sectores.length >= 5, null, { timeout: 60000 });
    assert.strictEqual(await p.evaluate(() => APP.P.sectores.length), 13, '13 sectores importados');
    await p.waitForTimeout(800); await p.screenshot({ path: '/tmp/s1_importar_planilla.png' });
    await p.evaluate(() => APP.ir('ayuda')); await p.waitForSelector('#val-run'); await p.click('#val-run'); await p.waitForSelector('#val-out table', { timeout: 60000 });
    assert.strictEqual(t.errs.length, 0, 'sin errores al importar: ' + t.errs.join('|'));
  } else console.log('importar planilla: se omite (no hay planilla local)');
  await t.cerrar(); console.log('e2e_ci ok');
})().catch(e => { console.error(e); process.exit(1); });
