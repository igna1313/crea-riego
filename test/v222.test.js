// v2.22: finca nueva sin datos de la tesis (P1), RDC de Chardonnay (P15), reportes (P18), pares para R (P16), versión
const assert = require('assert');
const E = require('../js/engine.js'), S = require('../js/state.js'), H4 = require('../js/hist4.js'), RP = require('../js/reportes.js');
// P1: finca nueva = oferta y ubicación en blanco
const V = S.proyectoVacio('Nueva');
assert.strictEqual(V.finca.ubicada, false); assert.strictEqual(V.finca.ubicacion, ''); assert.strictEqual(V.clima.requiereConfirmar, true);
['acciones', 'desmarque', 'horasTurno', 'efConduccion'].forEach(k => assert.strictEqual(V.oferta[k], '', k));
assert.deepStrictEqual(V.oferta.turnos, {}); assert.strictEqual(V.oferta.tranque.activo, false); assert.strictEqual(V.oferta.tranque.area, ''); assert.strictEqual(V.oferta.pozo.ls, ''); assert.strictEqual(V.oferta.pozo.maxTemporada, '');
assert(!V.oferta.ejemplo);
const D = S.demo(); assert.strictEqual(D.oferta.ejemplo, true); assert.strictEqual(D.oferta.desmarque, 12.5); assert.strictEqual(D.oferta.tranque.activo, true); assert.strictEqual(D.finca.ubicada, true); assert.strictEqual(D.clima.requiereConfirmar, false);
assert.strictEqual(S.ofertaTesis().turnos[1].acciones, 70);
// sin oferta ingresada: oferta 0 y una sola recomendación (pedir los datos)
const Pv = S.demo(); Pv.oferta = S.ofertaVacia(); const Rv = E.calcular(S.paraMotor(Pv));
assert.strictEqual(Rv.sim.canal, 0); assert.strictEqual(Rv.recomendaciones.length, 1); assert(/Falta ingresar/.test(Rv.recomendaciones[0].titulo));
// finca nueva sin sectores no revienta
E.calcular(S.paraMotor(S.proyectoVacio('x')));
// P15: Chardonnay 50 % desde el cuaje hasta el 60 % del envero, luego 100 %
const P = S.demo(); const clima = E.serieTemporada(P.clima.dias, P.finca.inicio, P.finca.fin, P.finca.lat, P.finca.elev, [], P.demanda.gdd);
const dem = E.demanda(S.paraMotor(P), clima, 'rdc'); const ch = dem.sectores.find(s => s.variedad === 'Chardonnay');
const env = ch.dias.filter(d => d.etapaFeno === 'Envero'), pct = env.map(d => d.pct);
assert(ch.dias.filter(d => d.etapaFeno === 'Cuaje').every(d => d.pct === 50), 'cuaje al 50 %');
const k50 = pct.filter(p => p === 50).length, k100 = pct.filter(p => p === 100).length; assert(k50 > 0 && k100 > 0 && k50 + k100 === pct.length, 'envero: 50 % y luego 100 %');
assert(pct.indexOf(100) === k50, 'primero todo el 50 %'); assert(Math.abs(k50 / pct.length - 0.6) < 0.08, 'cerca del 60 % del envero: ' + k50 / pct.length);
assert(ch.dias.filter(d => d.etapaFeno === 'Madurez').every(d => d.pct === 100));
// una finca guardada con la regla anterior (sin enveroHasta) no cambia
const Pa = S.demo(); delete Pa.demanda.reglas.rdc.Chardonnay.enveroHasta; const da = E.demanda(S.paraMotor(Pa), clima, 'rdc'); assert(da.sectores.find(s => s.variedad === 'Chardonnay').dias.filter(d => d.etapaFeno === 'Envero').every(d => d.pct === 100));
// Malbec y Pinot sin cambios
assert(dem.sectores.find(s => s.variedad === 'Malbec').dias.filter(d => d.etapaFeno === 'Envero').every(d => d.pct === 70));
// P18: reportes
const R = E.calcular(S.paraMotor(D)); const rep = RP.construir(D, R);
assert.strictEqual(rep.semanal.length, 12); assert(rep.semanal[0].filas.length === R.semanas.length); assert(rep.metodos.some(m => m.disponible && m.sector === 'Toda la finca' && isFinite(m.etc.cv)));
const H = RP.hojas(D, R, rep); assert(H['Resumen'] && H['Estadística por método'] && H['Sector 1'].length === R.semanas.length + 1);
const ref = rep.semanal[0].filas[10]; assert(ref.referencia >= ref.optimizado - 1e-6 || ref.optimizado >= 0);
assert(/<table>/.test(RP.htmlImpresion(D, R, rep)));
// P16: pares para R
D.hist4 = { regs: H4.sintetico(D).map(x => Object.assign({ id: Math.random().toString(36).slice(2, 8) }, x)), cfg: { metodo: 'tabla', ref: 'completo', propuesta: 'plataforma' } };
const temps = H4.temporadasConDatos(D, D.hist4.regs).map(y => H4.correrTemporada(D, y, { metodo: 'tabla', ref: 'completo', propuesta: 'plataforma' }));
const csv = H4.paresCSV(temps).trim().split('\n'); assert.strictEqual(csv[0], 'temporada,sector,semana,inicio,deficit_historico_mm,deficit_propuesto_mm'); assert.strictEqual(csv.length - 1, H4.pares(temps).length);
const est = H4.estadistica(temps); assert(isFinite(est.finca.t.d) && isFinite(est.porSector[0].t.d));
console.log('v222.test OK');
