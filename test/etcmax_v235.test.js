// v2.35 · Frecuencia de riego «ETc máxima semanal» (planilla) por defecto en E.programa; migración; recorte de agua; numeración de semanas
const assert = require('assert');
global.window = global; const E = require('../js/engine.js'), S = require('../js/state.js'), R = require('../js/riego233.js');
// 1) por defecto y opciones
assert.strictEqual(E.MODO_FREC_DEF, 'etcmax'); assert.strictEqual(S.proyectoVacio('x').programa.modoFrecuencia, 'etcmax');
assert(/ETc máxima semanal/.test(E.MODOS_FRECUENCIA.etcmax) && /MAD/.test(E.MODOS_FRECUENCIA.suelo) && E.MODOS_FRECUENCIA.lamina);
// 2) migración (una sola vez; 'lamina' se respeta; 'suelo' elegido después de migrar se respeta)
let P = { programa: { modoFrecuencia: 'suelo' } }; assert.strictEqual(S.migrarModoFrecuencia(P), true); assert.strictEqual(P.programa.modoFrecuencia, 'etcmax'); assert.strictEqual(P.programa.modoFrec235, true);
P.programa.modoFrecuencia = 'suelo'; assert.strictEqual(S.migrarModoFrecuencia(P), false); assert.strictEqual(P.programa.modoFrecuencia, 'suelo');
P = { programa: { modoFrecuencia: 'lamina' } }; S.migrarModoFrecuencia(P); assert.strictEqual(P.programa.modoFrecuencia, 'lamina');
P = { programa: {} }; S.migrarModoFrecuencia(P); assert.strictEqual(P.programa.modoFrecuencia, 'etcmax');
// 3) proyecto de ejemplo con clima sintético: frecuencias variadas, semanas numeradas desde el inicio de temporada
P = S.demo(); const Q = S.paraMotor(P); assert.strictEqual(Q.programa.modoFrecuencia, 'etcmax');
const Rr = E.calcular(Q), ini = Q.finca.inicio;
const dist = {}; Rr.prog.forEach(s => s.semanas.forEach(w => { if (w.riegos) dist[w.frec.principal] = (dist[w.frec.principal] || 0) + 1; }));
const nR = new Set(); Rr.prog.forEach(s => s.semanas.forEach(w => { if (w.riegos) nR.add(w.riegos); }));
assert(Object.keys(dist).length >= 2 || nR.size >= 2, 'varias frecuencias o n.º de riegos: ' + JSON.stringify(dist) + ' ' + [...nR]); // v2.41.2: no depende de la fecha del día assert(!(Object.keys(dist).length === 1 && dist[7]), 'no todo cada 7 días');
Rr.dem.semanas.forEach((w, i) => assert.strictEqual(w.inicio, E.addDays(ini, 7 * i), 'semana N = días (N−1)·7+1 a N·7'));
// 4) el plan usa el balance diario: n.º de riegos = riegos233, tiempo = ETc máx. / (PP·Ea·CU·Es), horas = n · tiempo, lámina = n · tiempo · PP (sin optimizar)
const Q2 = JSON.parse(JSON.stringify(Q)); Q2.programa.aplicarOptimizacion = false; Q2.programa.minRiegosSemana = 0; Q2.programa.maxRiegosSemana = 7;
const R2 = E.calcular(Q2); let vistos = 0;
R2.prog.forEach((s, k) => s.semanas.forEach((w, i) => {
  const d = R2.dem.sectores[k].semanas[i]; if (!w.riegos) return; vistos++;
  assert.strictEqual(w.riegos, d.riegos233); assert.deepStrictEqual(w.frec.offsets, d.offsets233);
  assert(Math.abs(w.tRiego - d.etcMax233 / (R2.dem.sectores[k].pp * R2.dem.sectores[k].efTotal)) < 1e-9);
  assert(Math.abs(w.horas - w.riegos * w.tRiego) < 1e-9 && Math.abs(w.db - w.horas * s.pp) < 1e-9 && Math.abs(w.m3 - w.db * s.area * 10) < 1e-6);
  assert(w.dbDemanda > 0);
}));
assert(vistos > 50);
// misma lógica que el criterio B (tabla «Tiempo y frecuencia por método») con el método del sector: mismos riegos por semana
const an = E.demandaMetodos(Q2, R2.clima, 'completo'), T = R.tablaTiempoFrecuencia(Q2, an, {}); const sec0 = R2.prog[0], ts = T.sectores[0].metodos[Q2.sectores[0].metodoKc || 'tabla'];
if (ts) { let ig = 0, n = 0; sec0.semanas.forEach((w, i) => { const t = ts.semanas[i]; if (!t) return; n++; if (t.riegos === w.riegos) ig++; }); assert(ig / n > 0.9, `coincide con el criterio B ${ig}/${n}`); }
// 5) recorte de agua: baja el tiempo por riego y se mantienen los días y el n.º de riegos
const i0 = R2.prog[0].semanas.findIndex(w => w.riegos >= 2), fs = R2.dem.sectores.map(s => s.semanas.map(() => 1)); fs[0][i0] = 0.5;
const R3 = E.programa(Q2, R2.dem, null, fs), a = R2.prog[0].semanas[i0], b = R3[0].semanas[i0];
assert.strictEqual(b.riegos, a.riegos); assert.deepStrictEqual(b.frec.offsets, a.frec.offsets); assert(Math.abs(b.tRiego - a.tRiego / 2) < 1e-9 && Math.abs(b.m3 - a.m3 / 2) < 1e-6 && Math.abs(b.recorte - 0.5) < 1e-9);
// 6) riegos mín./máx. por semana siguen aplicando
Q2.programa.maxRiegosSemana = 2; const R4 = E.programa(Q2, R2.dem, null, null); assert(R4.every(s => s.semanas.every(w => w.riegos <= 2)));
Q2.programa.maxRiegosSemana = 7; Q2.programa.minRiegosSemana = 3; const R5 = E.programa(Q2, R2.dem, null, null); assert(R5.every(s => s.semanas.every(w => w.riegos === 0 || w.riegos >= 3)));
// 7) los modos antiguos siguen funcionando
['suelo', 'lamina'].forEach(m => { Q2.programa.modoFrecuencia = m; Q2.programa.minRiegosSemana = 1; const r = E.programa(Q2, R2.dem, null, null); assert(r[0].semanas.some(w => w.riegos > 0)); assert(r[0].semanas.every(w => w.dbDemanda == null)); });
console.log('etcmax_v235 ok', JSON.stringify(dist));
