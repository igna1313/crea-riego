// v2.34.1 · La frecuencia de riego se muestra en DÍAS ENTEROS (el promedio de la planilla queda como dato secundario)
const assert = require('assert');
global.window = global; const E = require('../js/engine.js'), R = require('../js/riego233.js'), S = require('../js/state.js');
// 1) intervalos enteros: suman los días de la semana (ciclo cerrado)
const casos = [[[0, 2, 4, 6], 7, [2, 2, 2, 1]], [[0, 1, 3, 5], 7, [1, 2, 2, 2]], [[0], 7, [7]], [[0, 3], 7, [3, 4]], [[0, 1, 2, 3, 4, 5, 6], 7, [1, 1, 1, 1, 1, 1, 1]], [[1, 2], 5, [1, 4]]];
casos.forEach(([o, d, esp]) => { const g = E.intervalosEnteros(o, d); assert.deepStrictEqual(g, esp); assert.strictEqual(g.reduce((a, b) => a + b, 0), d); assert(g.every(Number.isInteger)); });
assert.deepStrictEqual(E.intervalosEnteros([], 7), []);
// 2) reparto en días enteros cuando no hay calendario: n riegos, días únicos y suma 7, para todo n de 1 a 7
for (let n = 1; n <= 7; n++) { const o = E.repartirRiegos(n, 7), f = E.frecuenciaEntera({ riegos: n, dias: 7 }); assert.strictEqual(o.length, n); assert.strictEqual(new Set(o).size, n); assert(o.every(x => Number.isInteger(x) && x >= 0 && x < 7)); assert.strictEqual(f.riegos, n); assert.strictEqual(f.intervalos.reduce((a, b) => a + b, 0), 7); assert(Number.isInteger(f.principal)); assert(Math.abs(f.promedio - 7 / n) < 1e-12); }
// 3) texto: «4 riegos · cada 2 días (uno cada 1 día)» y «cada 2 días» cuando todos son iguales
let f = E.frecuenciaEntera({ riegos: 4, dias: 7, offsets: [0, 2, 4, 6], inicio: '2026-11-02' });  // lun, mié, vie, dom
assert.strictEqual(f.texto, '4 riegos · cada 2 días (uno cada 1 día)'); assert.strictEqual(f.diasTxt, 'lun, mié, vie, dom'); assert.deepStrictEqual(f.fechas, ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-08']); assert.strictEqual(f.principal, 2);
assert(/^lun 2-nov, mié 4-nov/.test(f.diasFechas));
f = E.frecuenciaEntera({ riegos: 7, dias: 7, inicio: '2026-11-02' }); assert.strictEqual(f.texto, '7 riegos · cada 1 día'); assert.strictEqual(f.excepciones.length, 0);
f = E.frecuenciaEntera({ riegos: 1, dias: 7 }); assert.strictEqual(f.texto, '1 riego · cada 7 días');
f = E.frecuenciaEntera({ riegos: 0, dias: 7 }); assert.strictEqual(f.texto, 'sin riego'); assert.strictEqual(f.principal, null); assert.strictEqual(f.promedio, null);
f = E.frecuenciaEntera({ riegos: 3, dias: 7, offsets: [0, 2, 4] }); assert.strictEqual(f.texto, '3 riegos · cada 2 días (uno cada 3 días)');
// 4) el HTML muestra el entero como principal y el promedio como dato pequeño; nunca «cada 1,8»
const h = E.frecuenciaHtml(E.frecuenciaEntera({ riegos: 4, dias: 7, offsets: [0, 2, 4, 6], inicio: '2026-11-02' }));
assert(/cada <b>2 días<\/b>/.test(h) && /promedio 1,8 d/i.test(h) && /lun, mié, vie, dom/i.test(h) && !/cada 1,8/.test(h));
assert(/sin riego/i.test(E.frecuenciaHtml(E.frecuenciaEntera({ riegos: 0 }))));
assert(/promedio/.test(E.NOTA_FRECUENCIA) && /1,8/.test(E.NOTA_FRECUENCIA) && /días enteros/.test(E.NOTA_FRECUENCIA));
assert.strictEqual(E.frecuenciaEtapaEntera(1.8), 2); assert.strictEqual(E.frecuenciaEtapaEntera(0.4), 1); assert.strictEqual(E.frecuenciaEtapaEntera(null), null);
// 5) calendario de la planilla (criterio B): cada semana trae sus días de riego reales; los intervalos suman los días de la semana y el promedio no cambia
const mk = (etcs, ini) => etcs.map((e, i) => ({ sem: Math.floor(i / 7) + 1, etc: e, reset: false, fecha: E.addDays(ini, i) }));
const d = mk([4, 6, 5, 8, 3, 7, 5, 6, 6, 6, 6, 6, 6, 6, 2, 2, 2, 2, 2, 2, 2], '2026-11-02');
for (const crit of ['semanal', 'planilla', 'mad']) {
  const r = R.planillaMetodo(d, { cc: 30, pp: 2, ea: 0.9, cu: 0.9, es: 1, criterio: crit, factor: 1, nap: 18, umbral: 12 });
  r.semanas.forEach(w => {
    assert(Number.isInteger(w.riegos) && w.frec.riegos === w.riegos, crit + ' riegos enteros');
    assert.strictEqual(w.frec.offsets.length, w.riegos);
    assert.strictEqual(w.frec.intervalos.reduce((a, b) => a + b, 0), w.riegos ? w.dias : 0, crit + ': los intervalos suman los días de la semana');
    assert(w.frec.intervalos.every(Number.isInteger));
    assert(w.frecuencia == null || Math.abs(w.frecuencia - w.dias / w.riegos) < 1e-12, 'el promedio de la planilla no cambia');
    // los días de riego del calendario coinciden con los días marcados en el balance diario
    const ini = (w.sem - 1) * 7, marcados = []; for (let j = 0; j < w.dias; j++) if (r.dias[ini + j].riego) marcados.push(j);
    assert.deepStrictEqual(w.frec.offsets, marcados); assert.deepStrictEqual(w.frec.fechas, marcados.map(j => E.addDays('2026-11-02', ini + j)));
  });
}
// 6) plan de la plataforma (finca de ejemplo): toda semana con riego trae días enteros que suman 7 (o los días de la semana)
const P = S.demo(), res = E.calcular(P), pr = res.prog || E.programa(P, res.dem);
let nSem = 0; pr.forEach(s => s.semanas.forEach((x, i) => { assert(x.frec, 'cada semana del plan trae su frecuencia entera'); if (x.riegos > 0) { nSem++; assert.strictEqual(x.frec.riegos, Math.min(x.riegos, x.frec.dias)); assert.strictEqual(x.frec.intervalos.reduce((a, b) => a + b, 0), x.frec.dias); assert(Math.abs(x.intervalo - 7 / x.riegos) < 1e-12, 'el promedio del plan no cambia'); const fp = E.frecuenciaPlan(x, res.semanas[i].inicio, null); assert.strictEqual(fp.diasTxt.split(', ').length, fp.riegos); } }));
assert(nSem > 10, 'hay semanas con riego');
// ajuste manual del productor: se reparten en días enteros
const x0 = pr[0].semanas.find(x => x.riegos > 0), fa = E.frecuenciaPlan(x0, '2026-11-02', { riegos: 3, tRiego: 2 }); assert.strictEqual(fa.riegos, 3); assert.strictEqual(fa.intervalos.reduce((a, b) => a + b, 0), 7);
console.log('frecuencia en días enteros ok · semanas del plan con riego:', nSem);
