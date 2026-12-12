// v2.34 · Criterio «Planilla · semana completa (dinámico)» (B): ventana semanal, factor f, intervalos mínimo y máximo, empates, y comparador de métodos.
// Pruebas sintéticas (siempre) + informe del sector 10, temporada 2022-23, contra la planilla exacta (si hay planilla local).
const assert = require('assert'), fs = require('fs');
global.window = global; const R = require('../js/riego233.js'), { buscarPlanilla } = require('./lib_planilla.js');
const base = { cc: 100, pp: 2, ea: 1, cu: 1, es: 1 };
const mk = (etcs, sem) => etcs.map((e, i) => ({ sem: sem ? sem[i] : Math.floor(i / 7) + 1, etc: e, reset: false }));
const riegos = r => r.dias.map(d => d.riego ? 1 : 0).join('');
// 1) criterio por defecto y documentación
assert.strictEqual(R.CRITERIO_DEF, 'semanal'); assert.strictEqual(R.critDe({}), 'semanal'); assert.strictEqual(R.critDe({ criterio233: 'planilla' }), 'planilla'); assert.strictEqual(R.critDe({ criterio233: 'mad' }), 'mad'); assert.strictEqual(R.critDe({ criterio233: 'x' }), 'semanal');
assert.strictEqual(R.CRITERIOS.semanal, 'Planilla · semana completa (dinámico)'); assert(/Planilla exacta/.test(R.CRITERIOS.planilla)); assert(/MAD/.test(R.CRITERIOS.mad));
// 2) ventana = semana completa: el máximo de la semana vale desde el primer día (el modo exacto lo toma «desde k días antes»)
let d = mk([10, 10, 10, 10, 10, 10, 10,  20, 5, 5, 5, 5, 5, 5], null); // semana 2: el máximo (20) es el primer día
let r = R.planillaMetodo(d, Object.assign({ criterio: 'semanal' }, base));
assert.strictEqual(r.semanas[1].etcMax, 20); assert.strictEqual(r.semanas[1].umbral, 20);
assert.strictEqual(r.semanas[0].umbral, 10);
// semana 1: U = 10 → riega cada día (déficit 10 ≥ 10 con empate exacto)
assert.strictEqual(riegos(r).slice(0, 7), '1111111');
// semana 2: U = 20; día 8 (ETc 20) déficit 20 ≥ 20 → riego; luego 5, 5, 5, 5 (20 ≥ 20 al cuarto) → riego
assert.strictEqual(riegos(r).slice(7, 12), '10001');
// 3) tiempo = ETc máx. de la semana / (PP·Ea·CU·Es) (igual que la planilla) y frecuencia = días / riegos
const o2 = Object.assign({}, base, { ea: 0.9, cu: 0.8, es: 1 });
r = R.planillaMetodo(d, Object.assign({ criterio: 'semanal' }, o2));
assert(Math.abs(r.semanas[1].tiempo - 20 / (2 * 0.9 * 0.8)) < 1e-12);
const s2 = r.semanas[1]; assert.strictEqual(s2.frecuencia, s2.dias / s2.riegos);
// 4) primer día y GDD = 0 → lleno y «RIEGO»
d = mk([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]); d[9].reset = true;
r = R.planillaMetodo(d, Object.assign({ criterio: 'semanal', factor: 5 }, base));
assert(r.dias[0].riego && r.dias[0].hw === 100 && r.dias[9].riego && r.dias[9].hw === 100);
// 5) factor f: f = 1 es la planilla; f = 2 espacia, f = 0,5 acerca; sin factor o inválido = 1
d = mk([4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
const cuenta = f => R.planillaMetodo(d, Object.assign({ criterio: 'semanal', factor: f }, base)).dias.filter(x => x.riego).length;
assert(cuenta(3) < cuenta(2) && cuenta(2) < cuenta(1) && cuenta(0.5) === cuenta(1), 'más f = menos riegos (f < 1 no puede regar más de una vez al día)');
assert.strictEqual(cuenta(undefined), cuenta(1)); assert.strictEqual(cuenta(0), cuenta(1)); assert.strictEqual(cuenta(-3), cuenta(1)); assert.strictEqual(cuenta('x'), cuenta(1));
r = R.planillaMetodo(d, Object.assign({ criterio: 'semanal', factor: 2 }, base)); assert.strictEqual(r.semanas[0].umbral, 8); assert.strictEqual(r.semanas[0].tiempo, 4 / 2);  // el tiempo no depende de f
// f = 2, ETc 4 → riega cada 2 días (déficit 8 ≥ 8)
assert.strictEqual(riegos(r).slice(0, 6), '101010'); assert.strictEqual(r.intervalos.every(x => x === 2), true);
// 6) EMPATES: déficit exactamente igual a U (con ruido de coma flotante) se resuelve siempre regando
const ruido = [0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1]; // 0.1+0.2 ≠ 0.3 en coma flotante
d = mk(ruido.concat(ruido)); r = R.planillaMetodo(d, Object.assign({ criterio: 'semanal', factor: 2 }, { cc: 0.6, pp: 1, ea: 1, cu: 1, es: 1 }));  // U = 2·0,3 = 0,6: 0,1+0,2+0,3 = 0,6000000000000001
assert(r.intervalos.length > 0 && r.intervalos.every(x => x === 3), 'el empate 0,1+0,2+0,3 = U se resuelve regando: cada 3 días');
const r_a = R.planillaMetodo(d, Object.assign({ criterio: 'semanal', factor: 2 }, { cc: 0.6, pp: 1, ea: 1, cu: 1, es: 1 })); assert.deepStrictEqual(r_a.dias.map(x => x.riego), r.dias.map(x => x.riego), 'determinista');
// un déficit un pelo por debajo de U (más que la tolerancia) NO riega; uno dentro de la tolerancia SÍ
let rr = R.planillaMetodo(mk([10, 4.9999, 5.0001 - 1e-12, 1, 1, 1, 1]), Object.assign({ criterio: 'semanal' }, base)); assert.strictEqual(rr.dias[1].riego, false); // 4,9999 < 10
rr = R.planillaMetodo(mk([10, 5, 5 - 5e-10, 1, 1, 1, 1]), Object.assign({ criterio: 'semanal' }, base)); assert.strictEqual(rr.dias[2].riego, true, 'déficit 10 − 5e‑10 ≥ U − 1e‑9 → riega');
rr = R.planillaMetodo(mk([10, 5, 5 - 5e-8, 1, 1, 1, 1]), Object.assign({ criterio: 'semanal' }, base)); assert.strictEqual(rr.dias[2].riego, false, 'déficit 10 − 5e‑8 < U − 1e‑9 → no riega');
// 7) intervalos mínimo y máximo
d = mk(new Array(21).fill(4));
const iv = (a, b, f) => R.planillaMetodo(d, Object.assign({ criterio: 'semanal', factor: f || 1, intMin: a, intMax: b }, base));
assert(Math.min(...iv(3, null).intervalos) >= 3, 'mínimo 3 días'); assert(iv(3, null).intervalos.length < iv(null, null).intervalos.length);
assert(Math.max(...iv(null, 3, 5).intervalos) <= 3, 'máximo 3 días (f alto obligaría a espaciar más)'); assert(iv(null, 3, 5).intervalos.length > iv(null, null, 5).intervalos.length);
assert(Math.max(...iv(null, 3, 5).intervalos) === 3);
assert.deepStrictEqual(iv(2, 2).intervalos.filter(x => x !== 2), []); assert.deepStrictEqual(iv(null, null).intervalos, iv(undefined, 0).intervalos, 'sin límite = vacío o 0');
assert.deepStrictEqual(R.intervalosDe({ intMin233: '', intMax233: '4' }), { min: null, max: 4 });
// 8) factor por sector > global > 1
assert.strictEqual(R.factorDe({}, 'a'), 1); assert.strictEqual(R.factorDe({ factor233: 1.5 }, 'a'), 1.5); assert.strictEqual(R.factorDe({ factor233: 1.5, factorSec233: { a: 0.8 } }, 'a'), 0.8); assert.strictEqual(R.factorDe({ factor233: 1.5, factorSec233: { a: '' } }, 'a'), 1.5); assert.strictEqual(R.factorDe({ factor233: 1.5, factorSec233: { a: 0.8 } }, 'b'), 1.5);
// 9) el modo exacto y MAD no cambian con f ni intervalos
d = mk([10, 10, 10, 10, 10, 10, 10, 20, 5, 5, 5, 5, 5, 5]);
assert.deepStrictEqual(R.planillaMetodo(d, Object.assign({ criterio: 'planilla', factor: 3, intMin: 5 }, base)).dias, R.planillaMetodo(d, Object.assign({ criterio: 'planilla' }, base)).dias);
const mad = R.planillaMetodo(d, Object.assign({ criterio: 'mad', nap: 60, umbral: 40, factor: 3 }, base)); assert(mad.semanas[0].tiempo === 40 / 2);
// 10) comparador: solo métodos encendidos; totales; oferta por superficie
const T = { criterio: 'semanal', sectores: ['a', 'b'].map((id, k) => ({ id, nombre: id, areaHa: 1 + k, pp: 2, metodos: Object.fromEntries(R.METODOS_CMP.map((m, j) => [m, { intervalos: [], semanas: [1, 2].map(s => ({ sem: s, dias: 7, riegos: 3 + j, frecuencia: 7 / (3 + j), tiempo: 2, etcMax: 5, etcSem: 20 + j, umbral: 5 })) }])) })) };
let C = R.compararMetodos(T, { oferta: [{ canal: 30, pozo: 0 }, { canal: 60, pozo: 30 }], recomendados: { a: 'ndvi' }, recomendadoFinca: 'iaf' });
assert.deepStrictEqual(C.activos, ['tabla', 'iaf', 'ndvi', 'fi']); assert.strictEqual(C.nSem, 2);
const sa = C.sectores[0]; assert.strictEqual(sa.metodos.tabla.semanas[0].laminaMm, 3 * 2 * 2); assert.strictEqual(sa.metodos.tabla.semanas[0].volM3, 12 * 1 * 10); assert.strictEqual(sa.metodos.tabla.total.etcMm, 40);
assert.deepStrictEqual(sa.oferta, [10, 30]); assert.deepStrictEqual(C.sectores[1].oferta, [20, 60]); assert.strictEqual(sa.recomendado, 'ndvi'); assert.strictEqual(C.finca.recomendado, 'iaf');
assert.strictEqual(C.finca.metodos.tabla.total.volM3, sa.metodos.tabla.total.volM3 + C.sectores[1].metodos.tabla.total.volM3);
assert.deepStrictEqual(R.activosDe({}), R.METODOS_CMP); assert.deepStrictEqual(R.activosDe({ activos233: { ndvi: false, fi: false } }), ['tabla', 'iaf']); assert.deepStrictEqual(R.activosDe({ activos233: { tabla: false, iaf: false, ndvi: false, fi: false } }), []);
C = R.compararMetodos(T, { activos: R.activosDe({ activos233: { ndvi: false } }) }); assert(!C.sectores[0].metodos.ndvi && !C.finca.metodos.ndvi && C.sectores[0].metodos.fi);
const sumaTot = Object.values(C.finca.metodos).reduce((a, m) => a + m.total.volM3, 0); const sinFi = R.compararMetodos(T, { activos: ['tabla', 'iaf'] }); assert(Object.values(sinFi.finca.metodos).reduce((a, m) => a + m.total.volM3, 0) < sumaTot, 'al apagar un método bajan los totales');
console.log('riego234_semanal (sintéticas) ok');

// 11) informe del sector 10 (temporada 2022-23, f = 1): intervalos y frecuencia semanal vs la planilla exacta (con la ETc diaria de la propia planilla)
const xlsx = buscarPlanilla(); if (!xlsx) { console.log('informe sector 10: se omite (no hay planilla local)'); process.exit(0); }
const XLSX = require('../vendor/xlsx.full.min.js'), wb = XLSX.read(fs.readFileSync(xlsx), { type: 'buffer' }), nom = wb.SheetNames.find(h => h.trim().replace(/\.$/, '') === '10');
if (!nom) { console.log('informe sector 10: sin hoja 10'); process.exit(0); }
const w = wb.Sheets[nom], num = a => { const c = w[a]; return c && typeof c.v === 'number' ? c.v : NaN; };
const P = { cc: num('L12'), pp: num('L17'), ea: num('L18'), cu: num('L19'), es: num('L20') }, filas = []; for (let q = 28; q < 400; q++) { if (!isFinite(num('I' + q))) break; filas.push(q); }
for (const [m, col] of [['tabla', 'O'], ['ndvi', 'Y'], ['iaf', 'AF'], ['fi', 'T']]) {
  const dias = filas.map(q => ({ sem: num('I' + q), etc: num(col + q), reset: num('J' + q) === 0 }));
  const ex = R.planillaMetodo(dias, Object.assign({ criterio: 'planilla', desfase: R.DESFASE[m] }, P)), b = R.planillaMetodo(dias, Object.assign({ criterio: 'semanal', factor: 1 }, P));
  let igual = 0; ex.semanas.forEach((s, i) => { if (Math.abs((s.frecuencia ?? -1) - (b.semanas[i].frecuencia ?? -1)) < 1e-9) igual++; });
  const dif = ex.semanas.map((s, i) => Math.abs((s.frecuencia || 0) - (b.semanas[i].frecuencia || 0))), prom = a => a.reduce((x, y) => x + y, 0) / a.length;
  assert(b.intervalos.length > 0 && Math.max(...b.intervalos) <= 7);
  console.log(`sector 10 · ${m}: riegos ${ex.dias.filter(x => x.riego).length} (exacta) vs ${b.dias.filter(x => x.riego).length} (semanal) · misma frecuencia ${igual}/${ex.semanas.length} semanas · dif. media ${prom(dif).toFixed(2)} d · intervalos B: ${JSON.stringify(R.distribucionIntervalos(b.intervalos))} · exacta: ${JSON.stringify(R.distribucionIntervalos(ex.intervalos))}`);
}
console.log('riego234_semanal ok');
