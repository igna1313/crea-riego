// v2.24 · P21 plan vs aplicado: tabla semanal, diferencia y acumulado, registro a partir del plan (puro)
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js'), PL = require('../js/plan.js');
const P = S.demo(), R = E.calcular(S.paraMotor(P)), hoy = R.semanas[10].fin;
const id0 = P.sectores[0].id;
// sin registros: aplicado 0, diferencia = −plan acumulado, semanas futuras fuera del acumulado
let T = PL.tabla(P, R, hoy);
assert.strictEqual(T.hasta, 10); assert.strictEqual(T.sectores.length, P.sectores.length);
const f0 = T.sectores[0]; assert.strictEqual(f0.aplicadoAFecha, 0); assert(f0.planAFecha > 0);
assert(Math.abs(f0.difAFecha + f0.planAFecha) < 1e-9); assert(f0.filas[11].futura && f0.filas[10].futura === false);
assert(Math.abs(f0.planAFecha - R.prog[0].semanas.slice(0, 11).reduce((a, x) => a + x.m3, 0)) < 1e-6);
// el plan usa el ajuste del productor
const w3 = PL.valorPlan(P, R, id0, 3); P.programa.ajustes = { [id0 + '|3']: { riegos: 2, tRiego: 4 } };
const w3a = PL.valorPlan(P, R, id0, 3); assert(w3a.ajustado && w3a.riegos === 2 && Math.abs(w3a.horas - 8) < 1e-9 && Math.abs(w3a.m3 - 8 * R.prog[0].pp * R.prog[0].area * 10) < 1e-6); assert(!w3.ajustado);
delete P.programa.ajustes;
// registro desde el plan (1 clic): horas del plan, fecha dentro de la semana y no futura
const w = R.semanas[5], r = PL.registroDePlan(P, R, id0, 5, hoy);
assert.strictEqual(r.tipo, 'riego'); assert.deepStrictEqual(r.sectores, [id0]); assert(r.fecha >= w.inicio && r.fecha <= w.fin); assert(Math.abs(r.horas - PL.valorPlan(P, R, id0, 5).horas) < 0.01); assert.strictEqual(r.m3, '');
assert(/Programa/.test(r.nota));
// semana futura: no se puede anotar
assert.strictEqual(PL.registroDePlan(P, R, id0, 12, hoy), null);
// editable en horas o en m³
const re = PL.registroDePlan(P, R, id0, 5, hoy, { modo: 'm3', valor: 123.4 }); assert.strictEqual(re.m3, 123.4); assert.strictEqual(re.horas, '');
const rh = PL.registroDePlan(P, R, id0, 5, hoy, { modo: 'horas', valor: 7.5, fecha: w.inicio }); assert.strictEqual(rh.horas, 7.5); assert.strictEqual(rh.fecha, w.inicio);
// plan semanal > 48 h: se anota por volumen
P.programa.ajustes = { [id0 + '|5']: { riegos: 7, tRiego: 10 } }; const rg = PL.registroDePlan(P, R, id0, 5, hoy); assert.strictEqual(rg.horas, ''); assert(rg.m3 > 0); delete P.programa.ajustes;
// pasa por el cuaderno: validarRegistro (misma validación que A.agregarRegistro) y el motor lo cuenta como aplicado
const calc = (reg) => { P.registros = P.registros || []; P.registros.push(Object.assign({ id: 'r' + P.registros.length }, reg)); };
const pp = R.prog[0].pp, area = R.prog[0].area;
calc({ tipo: 'riego', fecha: w.inicio, sectores: [id0], horas: r.horas, mm: +(r.horas * pp).toFixed(2), m3: null });
T = PL.tabla(P, R, hoy); const f = T.sectores[0].filas[5];
assert(Math.abs(f.aplicado - r.horas * pp * area * 10) < 0.5, 'aplicado = horas × precipitación × área'); assert(Math.abs(f.dif - (f.aplicado - f.plan)) < 1e-9);
assert(Math.abs(T.sectores[0].aplicadoAFecha - f.aplicado) < 1e-9); assert(Math.abs(T.finca.aplicadoAFecha - f.aplicado) < 1e-9, 'la finca suma los sectores');
assert(T.sectores[0].cumplimiento > 0 && T.sectores[0].cumplimiento < 100);
// los acumulados son sumas corridas
let ap = 0, aa = 0; T.sectores[0].filas.slice(0, 11).forEach(x => { ap += x.plan; aa += x.aplicado; assert(Math.abs(x.planAc - ap) < 1e-6 && Math.abs(x.aplAc - aa) < 1e-6 && Math.abs(x.difAc - (aa - ap)) < 1e-6); });
// un riego de otra temporada no cuenta
calc({ tipo: 'riego', fecha: '2020-01-10', sectores: [id0], horas: 5 }); assert(Math.abs(PL.tabla(P, R, hoy).sectores[0].aplicadoAFecha - f.aplicado) < 1e-9);
// Excel
const x = PL.filasExcel(T, id0); assert.strictEqual(x.length, R.semanas.length + 1); assert.strictEqual(x[0][3], 'Plan (m³)');
// finca sin registros ni sectores no revienta
const V = S.proyectoVacio('x'); const RV = E.calcular(S.paraMotor(V)); assert.strictEqual(PL.tabla(V, RV, hoy).sectores.length, 0);
console.log('plan vs aplicado ok');
