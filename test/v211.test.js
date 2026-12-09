// v2.11: demanda bruta por método, clasificación de estrategia, aplicado real y selector de Kc del programa
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js');
const P = S.demo(), Q = S.paraMotor(P), R = E.calcular(Q);
// 1) Selector de Kc para el programa: "auto"/ausente = comportamiento anterior exacto
const base = JSON.stringify(R.dem.sectores.map(s => s.semanas.map(w => w.db)));
Q.sectores.forEach(s => s.kcPrograma = 'auto');
assert.strictEqual(JSON.stringify(E.calcular(Q).dem.sectores.map(s => s.semanas.map(w => w.db))), base, 'auto = actual');
const s5 = Q.sectores[4]; s5.kcPrograma = 'ndvi';
const D2 = E.demanda(Q, R.clima, 'completo'), Dn = E.demanda(Q, R.clima, 'completo', { metodoForzado: 'ndvi' });
assert.notStrictEqual(D2.sectores[4].totalM3, R.estrategias.completo.dem.sectores[4].totalM3);
assert.ok(Math.abs(D2.sectores[4].totalM3 - Dn.sectores[4].totalM3) < 1e-6, 'el programa usa el método elegido');
s5.kcPrograma = 'auto';
// 2) Demanda bruta por método = neta / (Ea·CU·Es); m3 = mm · ha · 10
const an = E.demandaMetodos(Q, R.clima, 'completo'), sel = E.seleccionDemanda(Q, R.of, an, Q.sectores[0].id);
assert.strictEqual(sel.metodos.map(m => m.m).join(), 'tabla,iaf,ndvi,fi');
const ef = E.eficienciaSector(Q.sectores[0], Q.demanda).ef;
sel.metodos.forEach(m => {
  assert.ok(m.disponible, m.m);
  assert.ok(Math.abs(m.brutaMm - m.netaMm / ef) < 1e-6, 'bruta = neta/ef ' + m.m);
  assert.ok(Math.abs(m.brutaM3 - m.brutaMm * Q.sectores[0].areaHa * 10) < 1e-6 * m.brutaM3, 'm3');
  assert.ok(Math.abs(m.serie.m3Acum[m.serie.m3Acum.length - 1] - m.brutaM3) < 1e-6);
  assert.ok(m.peMm >= 0 && m.etcMm >= m.netaMm - 1e-9);
});
const t = sel.metodos[0], i = sel.metodos[1];
assert.ok(i.kcMax > t.kcMax && i.brutaM3 > t.brutaM3, 'IAF > tabulado en el ejemplo');
// toda la finca = suma de sectores
const all = E.seleccionDemanda(Q, R.of, an, 'todos');
assert.ok(Math.abs(all.metodos[0].brutaM3 - an[0].D.total) < 1e-6 * an[0].D.total);
// 3) Clasificación
assert.strictEqual(E.clasificarEstrategia(1).clase, 'completo');
assert.strictEqual(E.clasificarEstrategia(1.2).clase, 'completo');
assert.strictEqual(E.clasificarEstrategia(0.999).clase, 'controlado');
assert.strictEqual(E.clasificarEstrategia(0.7).clase, 'controlado');
assert.strictEqual(E.clasificarEstrategia(0.699).clase, 'severo');
assert.strictEqual(E.clasificarEstrategia(null), null);
// 4) Recomendación: recorta primero lo no crítico y cubre el déficit
sel.metodos.forEach(m => {
  const r = E.recomendarEstrategia(m, { lamMax: 8 });
  assert.strictEqual(r.clase, m.estado.clase);
  const reg = r.etapas.reduce((a, x) => a + x.demandaMm * x.pct / 100, 0);
  if (r.clase === 'completo') assert.ok(r.etapas.every(x => x.pct === 100));
  else { assert.ok(r.reduccionTotalPct > 0); assert.ok(Math.abs((r.demandaMm - reg) * m.area * 10 - m.deficit) < 0.01 * m.deficit + 1, 'recorte = déficit'); const s1 = r.etapas.find(x => x.e === 'S1'), s3 = r.etapas.find(x => x.e === 'S3'); if (r.clase === 'controlado') assert.ok(s1.pct >= s3.pct); }
});
// 5) Aplicado real desde el cuaderno
const sid = Q.sectores[0].id, w = sel.semanas;
Q.registros = [{ id: 'a', tipo: 'riego', fecha: w[10].inicio, sectores: [sid], mm: 10 }, { id: 'b', tipo: 'riego', fecha: w[12].fin, sectores: [sid, Q.sectores[1].id], m3: 100 }, { id: 'c', tipo: 'fertilizacion', fecha: w[10].inicio, sectores: [sid] }];
const ap = E.aplicadoRiego(Q, [sid], w), a0 = Q.sectores[0].areaHa, a1 = Q.sectores[1].areaHa;
assert.strictEqual(ap.n, 2); assert.ok(Math.abs(ap.m3[10] - 10 * a0 * 10) < 1e-9); assert.ok(Math.abs(ap.m3[12] - 100 * a0 / (a0 + a1)) < 1e-9); assert.strictEqual(ap.ultimaSem, 12);
const sel2 = E.seleccionDemanda(Q, R.of, an, sid); assert.ok(sel2.metodos[0].aplicadoM3 > 0 && sel2.metodos[0].difAplicado != null);
assert.strictEqual(sel.metodos[0].aplicadoM3, null, 'sin registros → null');
// 6) Método sin datos → no disponible
const Q2 = JSON.parse(JSON.stringify(Q)); Q2.sectores[0].ndviSerie = [];
const an2 = E.demandaMetodos(Q2, R.clima, 'completo'), s2 = E.seleccionDemanda(Q2, R.of, an2, Q2.sectores[0].id);
assert.strictEqual(s2.metodos[2].disponible, false); assert.ok(s2.metodos[2].falta);
assert.strictEqual(E.recomendarEstrategia(s2.metodos[2]), null);
// 7) Método de referencia
const hoy = '2026-12-09', serie = n => Array.from({ length: n }, (_, k) => ({ fecha: E.addDays(hoy, -5 - 10 * k), ndvi: 0.5 }));
Q.sectores[0].ndviSerie = serie(4); assert.strictEqual(E.metodoReferencia(Q, [sid], hoy).m, 'ndvi');
Q.sectores[0].ndviSerie = serie(1); assert.strictEqual(E.metodoReferencia(Q, [sid], hoy).m, 'tabla');
Q.sectores[0].iafMediciones = [{ fecha: hoy, lbp: [40, 50] }]; assert.strictEqual(E.metodoReferencia(Q, [sid], hoy).m, 'iaf');
// 8) Exportación
const h = E.filasExportDemanda(sel, 'Sector 1'); assert.strictEqual(h['Resumen por método'].length, 5); assert.strictEqual(h['Serie semanal'].length, sel.semanas.length + 1);
console.log('v211 ok');
