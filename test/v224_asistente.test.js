// v2.24 · P19 asistente de inicio: estado de los 5 pasos (puro)
const assert = require('assert'), S = require('../js/state.js'), AS = require('../js/asistente.js');
const V = S.proyectoVacio('Nueva');
let e = AS.estado(V);
assert.strictEqual(e.total, 5); assert.deepStrictEqual(e.ok, [false, false, false, false, false]); assert.strictEqual(e.siguiente, 0); assert(AS.debeOfrecer(V));
V.finca.ubicada = true; e = AS.estado(V); assert.strictEqual(e.ok[0], true); assert.strictEqual(e.siguiente, 1);
V.sectores.push(S.sectorNuevo({ nombre: 'A', areaHa: 1 })); e = AS.estado(V); assert.strictEqual(e.ok[1], true); assert.strictEqual(e.siguiente, 2); assert(!AS.debeOfrecer(V), 'con sectores ya no se ofrece sola');
V._aguaRevisada = true; V.clima.dias = new Array(40).fill({}); e = AS.estado(V); assert.deepStrictEqual(e.ok, [true, true, true, true, false]); assert.strictEqual(e.siguiente, 4);
// el clima puede exigir confirmación de la estación (ayuda inyectada)
e = AS.estado(V, { climaListo: () => false }); assert.strictEqual(e.ok[3], false); assert.strictEqual(e.siguiente, 3);
V.asistente = { paso: 4, metodo: true }; e = AS.estado(V); assert(e.completo); assert.strictEqual(e.hechos, 5);
// recuerda el avance y respeta «saltado»
const W = S.proyectoVacio('x'); W.asistente = { saltado: true }; assert(!AS.debeOfrecer(W)); assert.strictEqual(AS.estado(W).a.paso, 0);
// una finca de ejemplo ya tiene sectores, ubicación y oferta: falta marcar el agua como revisada y el método
const D = S.demo(); e = AS.estado(D); assert.deepStrictEqual([e.ok[0], e.ok[1], e.ok[3]], [true, true, true]);
console.log('asistente ok');
