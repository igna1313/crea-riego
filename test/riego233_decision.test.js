// v2.33 · Algoritmo de decisión según el agua disponible: tabla de decisión (umbrales editables), elección del método, anticipación y evaluación con la finca de ejemplo.
const assert = require('assert'); global.window = global;
const E = require('../js/engine.js'); require('../js/calc213.js'); const S = require('../js/state.js'), D = require('../js/riego233.js');
const U = D.UMBRALES_DEF;
// ---- 1) niveles con los umbrales por defecto (1,0 y 0,7) y límites inclusivos hacia arriba ----
assert.deepStrictEqual(U, { suficiente: 1, escasa: 0.7 });
assert.strictEqual(D.nivelAgua(1.2), 'suficiente'); assert.strictEqual(D.nivelAgua(1), 'suficiente');
assert.strictEqual(D.nivelAgua(0.9999), 'ajustada'); assert.strictEqual(D.nivelAgua(0.7), 'ajustada');
assert.strictEqual(D.nivelAgua(0.6999), 'escasa'); assert.strictEqual(D.nivelAgua(0), 'escasa');
// umbrales editables y saneados (escasa siempre bajo suficiente)
assert.strictEqual(D.nivelAgua(0.85, { suficiente: 0.9, escasa: 0.8 }), 'ajustada'); assert.strictEqual(D.nivelAgua(0.75, { suficiente: 0.9, escasa: 0.8 }), 'escasa');
assert.deepStrictEqual(D.umbrales({ suficiente: 0.8, escasa: 0.9 }), { suficiente: 0.8, escasa: 0.75 }); assert.deepStrictEqual(D.umbrales({ suficiente: 'x', escasa: -1 }), U);
// ---- 2) método según nivel y datos propios ----
const todo = { fi: true, ndvi: true, iaf: true, tabla: true }, nada = { tabla: true };
assert.strictEqual(D.elegirMetodo('suficiente', todo).m, 'fi');                                  // FI con sonda > NDVI > IAF > Tabulado
assert.strictEqual(D.elegirMetodo('suficiente', { ndvi: true, iaf: true, tabla: true }).m, 'ndvi');
assert.strictEqual(D.elegirMetodo('suficiente', { iaf: true, tabla: true }).m, 'iaf');
assert.strictEqual(D.elegirMetodo('suficiente', nada).m, 'tabla');
assert.strictEqual(D.elegirMetodo('ajustada', todo).m, 'fi');                                    // vigor real: FI o NDVI
assert.strictEqual(D.elegirMetodo('ajustada', { ndvi: true, iaf: true, tabla: true }).m, 'ndvi');
assert.strictEqual(D.elegirMetodo('escasa', { ndvi: true, tabla: true }).m, 'ndvi');
const sinVigor = D.elegirMetodo('ajustada', { iaf: true, tabla: true }); assert.strictEqual(sinVigor.m, 'iaf'); assert(sinVigor.faltaVigor && /NDVI/.test(sinVigor.motivo));
assert.strictEqual(D.elegirMetodo('escasa', nada).m, 'tabla'); assert(D.elegirMetodo('escasa', nada).faltaVigor);
// ---- 3) decisión: estrategia, anticipación y avisos ----
let d = D.decidir({ cSem: 1.3, cResto: 1.1, datos: todo }); assert.strictEqual(d.nivel, 'suficiente'); assert.strictEqual(d.estrategia, 'completo'); assert(!d.anticipar);
d = D.decidir({ cSem: 0.85, cResto: 0.9, datos: todo }); assert.strictEqual(d.nivel, 'ajustada'); assert.strictEqual(d.estrategia, 'rdc'); assert.strictEqual(d.cRef, 0.85);
d = D.decidir({ cSem: 0.5, cResto: 0.6, datos: todo }); assert.strictEqual(d.nivel, 'escasa'); assert.strictEqual(d.estrategia, 'rds'); assert(d.notas.some(x => /Si el agua no alcanza/.test(x)));
d = D.decidir({ cSem: 1.0, cResto: 0.8, datos: todo, tranque: true });                             // la semana alcanza, la temporada no → RDC antes
assert(d.anticipar); assert.strictEqual(d.nivel, 'ajustada'); assert.strictEqual(d.estrategia, 'rdc'); assert(d.notas.some(x => /tranque/.test(x)));
d = D.decidir({ cSem: 1.0, cResto: 0.8, datos: todo, tranque: false }); assert(d.anticipar && !d.notas.some(x => /guardar agua en el tranque/.test(x)));
d = D.decidir({ cSem: 0.8, cResto: 1.2, datos: todo }); assert(!d.anticipar); assert.strictEqual(d.nivel, 'ajustada');           // semana corta pero temporada holgada: no es «anticipar»
d = D.decidir({ cSem: 1.0, cResto: 0.9 }, { suficiente: 0.9, escasa: 0.5 }); assert.strictEqual(d.nivel, 'suficiente'); assert(!d.anticipar);
// la tabla documentada tiene las tres reglas y el aviso, con los umbrales vigentes
const T = D.tablaDecision({ suficiente: 1, escasa: 0.7 }); assert.deepStrictEqual(T.map(x => x.nivel), ['suficiente', 'ajustada', 'escasa', 'anticipar']);
assert(/1,0/.test(T[0].cond) && /0,7/.test(T[2].cond) && T[2].est === 'rds' && T[1].est === 'rdc' && T[0].est === 'completo');
// ---- 4) evaluación con la finca de ejemplo: coherencia de coberturas y de la decisión ----
const P = S.demo(), Q = S.paraMotor(P), R = E.calcular(Q), ev = D.evaluarAgua(Q, R, { hoy: R.semanas[12].inicio });
assert.strictEqual(ev.semana, 12); assert.strictEqual(ev.sectores.length, P.sectores.length); assert(!ev.sinOferta);
const F = ev.finca; assert(F.cSem >= 0 && F.cResto >= 0 && F.cTemp >= 0 && F.metodos.length >= 1);
assert.strictEqual(F.nivel, D.nivelAgua(Math.min(F.cSem, F.cResto)));
assert.strictEqual(F.estrategia, { suficiente: 'completo', ajustada: 'rdc', escasa: 'rds' }[F.nivel]);
F.metodos.forEach(m => { assert(m.cSem >= 0 && m.cSem <= 1 + 1e-9 && m.cResto <= 1 + 1e-9 && m.cTemp <= 1 + 1e-9, m.m); });
assert(Math.abs(F.cTemp - F.metodos.filter(m => m.propio).reduce((a, m) => Math.min(a, m.cTemp), 9)) < 1e-9 || F.metodos.every(m => !m.propio));
ev.sectores.forEach(s => { assert(['suficiente', 'ajustada', 'escasa'].includes(s.nivel)); assert(s.datos.tabla); assert(s.metodo && s.lamina && s.lamina.mm >= 0); assert(s.estrategias.completo.pct <= s.estrategias.rds.pct + 40); assert(s.perdida.pct >= 0 && s.perdida.pct <= 100); });
// con más agua que demanda → agua suficiente y riego completo; con muy poca → escasa y RDS
const Qr = JSON.parse(JSON.stringify(Q)); Qr.oferta.tranque.volIni = Qr.oferta.tranque.volMax = 1e9; Qr.oferta.acciones = 1e5;
const Rr = E.calcular(Qr), er = D.evaluarAgua(Qr, Rr, { hoy: Rr.semanas[12].inicio }); assert.strictEqual(er.finca.nivel, 'suficiente'); assert.strictEqual(er.finca.estrategia, 'completo');
const Qp = JSON.parse(JSON.stringify(Q)); Qp.oferta.acciones = 2; Qp.oferta.tranque.volIni = 0; Qp.oferta.pozo.activo = false;
const Rp = E.calcular(Qp), ep = D.evaluarAgua(Qp, Rp, { hoy: Rp.semanas[12].inicio }); assert.strictEqual(ep.finca.nivel, 'escasa'); assert.strictEqual(ep.finca.estrategia, 'rds');
assert(ep.finca.perdida.pct > er.finca.estrategias.completo.pct, 'con poca agua la pérdida estimada es mayor');
// con NDVI propio en un sector (≥ 3 imágenes recientes) el método de un sector con agua ajustada pasa a NDVI
const Qn = JSON.parse(JSON.stringify(Q)), hoy = Rr.semanas[12].inicio; Qn.sectores[0].ndviSerie = [0, 10, 20, 30].map(k => ({ fecha: E.addDays(hoy, -k), ndvi: 0.6 }));
const en = D.evaluarAgua(Qn, E.calcular(Qn), { hoy }); assert(en.sectores[0].datos.ndvi && !en.sectores[1].datos.ndvi);
if (en.sectores[0].nivel !== 'suficiente') assert.strictEqual(en.sectores[0].metodo, 'ndvi'); else assert.strictEqual(en.sectores[0].metodo, 'ndvi');
// sin oferta ingresada: se avisa y no se decide por falta de agua
const Qv = JSON.parse(JSON.stringify(Q)); Qv.oferta.acciones = 0; Qv.oferta.tranque.activo = false; Qv.oferta.pozo.activo = false; Qv.oferta.entregasExtra = [];
Qv.oferta.modoCanal = 'm3'; Qv.oferta.m3PorAccion = 0; const ev0 = D.evaluarAgua(Qv, E.calcular(Qv), { hoy }); assert(ev0.sinOferta);
console.log('riego233_decision ok · finca de ejemplo semana', ev.semanaLabel, '→', F.nivel, '(C_sem ' + F.cSem.toFixed(2) + ', C_resto ' + F.cResto.toFixed(2) + ')', F.metodo, F.estrategia);
