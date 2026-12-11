// v2.14.1: rendimiento, valor por m³ y pérdida FAO-33 en «Si el agua no alcanza»
const assert = require('assert');
const E = require('../js/engine.js'); require('../js/calc213.js'); const S = require('../js/state.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= (t ?? 1e-6), `${m || ''} ${a} ≠ ${b}`);

// 1) FAO-33: 1 − Ya/Ym = Ky·(1 − ETa/ETc)
near(E.perdidaFAO33({ total: { etc: 100, eta: 70 } }, { total: 0.85 }).perdida, 0.85 * 0.3, 1e-12, 'una etapa = fórmula FAO-33');
near(E.perdidaFAO33({ S2: { etc: 100, eta: 100 } }).perdida, 0, 1e-12, 'sin déficit no hay pérdida');
const pe = E.perdidaFAO33({ S1: { etc: 100, eta: 50 }, S2: { etc: 200, eta: 150 }, S3: { etc: 100, eta: 100 } }, { S1: 0.45, S2: 0.85, S3: 0.4 });
near(pe.perdida, (0.45 * 50 + 0.85 * 50) / 400, 1e-12, 'ponderado por etapa'); near(pe.ya, 1 - pe.perdida, 1e-12);
near(E.perdidaFAO33({ S9: { etc: 10, eta: 0 } }).perdida, 0.85, 1e-12, 'etapa sin Ky usa el Ky total');
assert.strictEqual(E.perdidaFAO33({ S1: { etc: 10, eta: 0 } }, { S1: 5 }).perdida, 1, 'acotada a 100 %');

// 2) rendimiento esperado / histórico
near(E.rendimientoSector({ rend213: { kgHa: 12000, hist: [10000, 14000] } }, 900).kgHa, 12000);
const rh = E.rendimientoSector({ rend213: { kgHa: '', hist: [10000, 14000, 12000, 99999] } }, ''); near(rh.kgHa, 12000); assert.ok(/3 temporadas/.test(rh.fuente)); assert.ok(isNaN(rh.precio));
assert.ok(isNaN(E.rendimientoSector({}, 500).kgHa));

// 3) plan con datos
const P = S.demo(), Q0 = S.paraMotor(P), R = E.calcular(Q0), D = R.estrategias.completo.dem, tot = E.sum(D.totalSem.slice(20, 24));
const vars = [...new Set(P.sectores.map(s => s.variedad))], precio = {}; vars.forEach((v, i) => precio[v] = 600 + 300 * i);
// datos faltantes: avisa, no estima y mantiene el comportamiento de antes
let pl = E.planAguaEscasa(Q0, D, 20, 23, tot * 0.2);
assert.ok(pl.avisos.length && /Faltan los datos de rendimiento/.test(pl.avisos[0])); assert.strictEqual(pl.resumen.perdidaClp, 0); assert.strictEqual(pl.resumen.ordenPor, 'prioridad');
assert.ok(pl.filas.every(f => isNaN(f.rend.kgHa) && isNaN(f.perdida.kg) && isNaN(f.scores.rend) && f.perdida.pct >= 0));
// rendimiento distinto por sector
P.sectores.forEach((s, i) => { s.rend213 = { kgHa: 8000 + 1500 * (i % 5), hist: [] }; }); const Q = S.paraMotor(P);
const d0 = E.planAguaEscasa(Q, D, 20, 23, tot * 1.1, { precio }); assert.strictEqual(d0.avisos.length, 0); assert.strictEqual(d0.resumen.modo, 'completo');
assert.ok(d0.filas.every(f => f.perdida.pct < 1e-9 && Math.abs(f.perdida.kg) < 1e-6), 'riego completo: sin pérdida'); near(d0.resumen.perdidaClp, 0, 1e-6);
near(d0.resumen.prodT, E.sum(d0.filas.map(f => f.rend.kgHa * f.areaHa)) / 1000, 1e-9);
d0.filas.forEach(f => { near(f.rend.ingreso, f.rend.kgHa * f.areaHa * precio[f.variedad], 1e-6); near(f.rend.clpM3 * f.rend.m3Temp, f.rend.ingreso, 1e-4); near(f.rend.kgM3 * f.rend.m3Temp, f.rend.prodKg, 1e-6); });
// pesos por defecto: rendimiento y valor por m³ son los mayores
const W = E.PESOS_DEF; assert.ok(W.rend >= Math.max(...Object.keys(W).map(k => W[k])) && W.valorM3 >= Math.max(...Object.keys(W).map(k => W[k])));
// puntaje con solo el rendimiento: el de mayor kg/ha tiene prioridad 1
const sr = E.planAguaEscasa(Q, D, 20, 23, tot * 0.5, { precio, pesos: { rend: 1, valorM3: 0, etapa: 0, valor: 0, vigor: 0, edad: 0, eficiencia: 0 } });
near(sr.filas[0].prioridad, 1, 1e-12); assert.strictEqual(sr.filas[0].rend.kgHa, Math.max(...sr.filas.map(f => f.rend.kgHa)));

// 4) orden por pérdida de valor por m³ liberado
const ap = E.planAguaEscasa(Q, D, 20, 23, tot * 0.2, { precio }); assert.strictEqual(ap.resumen.modo, 'recorte'); assert.strictEqual(ap.resumen.ordenPor, 'pérdida de valor por m³');
near(ap.resumen.final, tot * 0.2, 1e-3); assert.ok(ap.resumen.perdidaClp > 0 && ap.resumen.perdidaKg > 0);
near(ap.resumen.perdidaClp, E.sum(ap.filas.map(f => f.perdida.clp)), 1e-6);
const off = ap.filas.filter(f => f.estado === 'apagado'), on = ap.filas.filter(f => f.estado !== 'apagado'); assert.ok(off.length > 0);
assert.ok(Math.max(...off.map(f => f.tasaApagado)) <= Math.min(...on.filter(f => f.m3Completo > 0).map(f => f.tasaApagado)) + 1e-9, 'se apaga lo que pierde menos por m³ liberado');
ap.filas.forEach(f => { near(f.m3Final + f.ahorro, f.m3Completo, 1e-6); assert.ok(/pérdida estimada FAO-33/.test(f.porque) && /kg\/ha/.test(f.porque)); if (f.ahorro > 1e-6) near(f.perdida.clpM3, f.perdida.clp / f.ahorro, 1e-6); });
// un sector con rendimiento absurdamente alto (mucho valor por m³) se protege aunque su prioridad sea baja
const idx = ap.filas.find(f => f.estado === 'apagado'); const Q2 = JSON.parse(JSON.stringify(Q)); Q2.sectores.find(s => s.id === idx.id).rend213.kgHa = 400000;
const ap2 = E.planAguaEscasa(Q2, D, 20, 23, tot * 0.2, { precio }); assert.notStrictEqual(ap2.filas.find(f => f.id === idx.id).estado, 'apagado', 'alto valor por m³: no se apaga primero');
// datos parciales: avisa y ordena por prioridad
const Q3 = JSON.parse(JSON.stringify(Q)); Q3.sectores[0].rend213 = {}; const ap3 = E.planAguaEscasa(Q3, D, 20, 23, tot * 0.2, { precio });
assert.ok(/Sin datos de rendimiento: /.test(ap3.avisos[0])); assert.strictEqual(ap3.resumen.ordenPor, 'prioridad'); assert.ok(isNaN(ap3.filas.find(f => f.id === Q3.sectores[0].id).perdida.kg));
// sin precio: pérdida en kg
const ap4 = E.planAguaEscasa(Q, D, 20, 23, tot * 0.2, {}); assert.strictEqual(ap4.resumen.ordenPor, 'pérdida de kg por m³'); assert.ok(ap4.resumen.perdidaKg > 0 && ap4.avisos.some(a => /Sin precio/.test(a))); assert.strictEqual(ap4.resumen.perdidaClp, 0);
// los Ky se pueden editar: Ky = 0 → sin pérdida
const k0 = E.planAguaEscasa(Q, D, 20, 23, tot * 0.2, { precio, ky: { S1: 0, S2: 0, S3: 0, S4: 0, total: 0 } }); near(k0.resumen.perdidaClp, 0, 1e-6);
console.log('rend ok');
