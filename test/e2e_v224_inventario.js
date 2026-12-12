// v2.24 · Inventario de controles por vista: lo que había antes (BASE_ANTES, p. ej. la versión 2.23.0 servida en :8770) debe seguir estando después (BASE_DESPUES, :8769).
// Se compara, por vista, el conjunto de controles (botones, enlaces, campos, listas) con su tipo, identificador y texto. Uso: node test/e2e_v224_inventario.js
const assert = require('assert'), { abrir } = require('./lib_e2e224.js');
const ANTES = process.env.BASE_ANTES || 'http://localhost:8770/', DESPUES = process.env.BASE_DESPUES || 'http://localhost:8769/';
const VISTAS = ['inicio', 'campo', 'sectores', 'satelite', 'suelo', 'vigorcem', 'agrupar', 'clima', 'sondas', 'agua', 'demanda', 'metodos', 'programa', 'balance', 'historico', 'cuaderno', 'bitacora', 'ayuda', 'perfil'];
const INV = () => {
  const txt = e => (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || e.value || '').replace(/\s+/g, ' ').replace(/[0-9.,]+/g, '#').trim().slice(0, 40);
  const set = new Set();
  document.querySelectorAll('#view button, #view a[href], #view input, #view select, #view textarea, #view summary, #nav a, header button').forEach(e => {
    if (e.closest('#toasts')) return;
    const da = [...e.attributes].filter(a => /^data-(b|k|s|f|x|fen|ajr|ajt|ajx|st|pre|sp|estr|out|col|gprog|rf|rs|kcprog|kcdel|ts|auto|ev|todos)$/.test(a.name)).map(a => a.name + '=' + (/^data-(b|k|f|s|x)$/.test(a.name) ? a.value : '')).join(',');
    const id = e.id ? '#' + e.id : '';
    const t = /^(button|a|summary)$/i.test(e.tagName) ? txt(e) : (e.getAttribute('placeholder') || '');
    set.add([e.tagName.toLowerCase(), e.type || '', id, da, /^(input|select|textarea)$/i.test(e.tagName) ? '' : t].join('|'));
  });
  return [...set];
};
async function inventario(base, vacia) {
  const t = await abrir({ base }); const p = t.p;
  if (vacia) await t.entrar(); else await t.demo();
  const res = {};
  for (const v of (vacia ? ['inicio', 'campo', 'sectores', 'clima', 'agua', 'demanda', 'programa', 'cuaderno', 'perfil'] : VISTAS)) {
    await p.evaluate(v => APP.ir(v), v); await p.waitForTimeout(vacia ? 400 : 900); res[v] = await p.evaluate(INV);
  }
  await t.cerrar(); return res;
}
(async () => {
  let fallas = 0;
  for (const vacia of [false, true]) {
    const a = await inventario(ANTES, vacia), d = await inventario(DESPUES, vacia);
    for (const v of Object.keys(a)) {
      const faltan = a[v].filter(x => !d[v].includes(x)), nuevos = d[v].filter(x => !a[v].includes(x));
      console.log(`${vacia ? 'finca vacía' : 'finca de ejemplo'} · ${v}: antes ${a[v].length} · después ${d[v].length} · nuevos ${nuevos.length}${faltan.length ? ' · FALTAN ' + faltan.length : ''}`);
      if (faltan.length) { fallas++; console.log('  faltan:', faltan.slice(0, 8)); }
    }
  }
  assert.strictEqual(fallas, 0, 'faltan controles respecto de la versión anterior');
  console.log('inventario: antes ⊆ después en todas las vistas');
})().catch(e => { console.error(e); process.exit(1); });
