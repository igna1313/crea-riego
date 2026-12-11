// v2.18.0 · método de riego por sector y Ea. Uso: node test/v218.test.js
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js');
assert.deepStrictEqual(Object.keys(E.METODOS_RIEGO), ['goteo', 'microaspersion', 'aspersion', 'surco', 'subterraneo']);
const cfg = { ea: 0.9, cu: 0.85, es: 1 };
assert.strictEqual(E.eficienciaSector({}, cfg).origenEa, 'general');
let x = E.eficienciaSector({ metodoRiego: 'surco' }, cfg); assert.strictEqual(x.ea, 0.6); assert.strictEqual(x.origenEa, 'metodo'); assert.strictEqual(x.cu, 0.7); assert.strictEqual(x.origenCu, 'metodo'); assert(Math.abs(x.ef - 0.6 * 0.7) < 1e-9);
x = E.eficienciaSector({ metodoRiego: 'surco', cu: 0.95 }, cfg); assert.strictEqual(x.cu, 0.95); assert.strictEqual(x.origenCu, 'sector'); // el método nunca reemplaza el CU ingresado
x = E.eficienciaSector({ metodoRiego: 'goteo' }, Object.assign({ metodosCu: { goteo: 0.8 } }, cfg)); assert.strictEqual(x.cu, 0.8); assert.strictEqual(x.claseCu, 'óptimo'); assert.strictEqual(E.claseCU(0.65), 'deficiente'); assert.strictEqual(E.eficienciaSector({}, cfg).origenCu, 'general');
x = E.eficienciaSector({ metodoRiego: 'surco', ea: 0.7 }, cfg); assert.strictEqual(x.ea, 0.7); assert.strictEqual(x.origenEa, 'sector');
x = E.eficienciaSector({ metodoRiego: 'aspersion' }, Object.assign({ metodosEa: { aspersion: 0.8 } }, cfg)); assert.strictEqual(x.ea, 0.8);
// la demanda bruta usa esa eficiencia: surco pide más agua que goteo
const P = S.demo(); P.sectores = [0, 1].map(i => Object.assign(JSON.parse(JSON.stringify(P.sectores[0])), { id: 's' + i }));
P.sectores[0].metodoRiego = 'goteo'; P.sectores[1].metodoRiego = 'surco'; P.sectores.forEach(s => { s.ea = ''; s.cu = ''; });
const R = E.calcular(S.paraMotor(P)), d = R.dem.sectores; assert(Math.abs(d[0].efTotal - 0.9 * 0.9 * P.demanda.es) < 1e-9, d[0].efTotal);
assert(d[1].totalM3 > d[0].totalM3 * 1.4, `${d[1].totalM3} vs ${d[0].totalM3}`); assert(Math.abs(d[1].totalM3 / d[0].totalM3 - (0.9 * 0.9) / (0.6 * 0.7)) < 0.01);
// validación de respaldo: método desconocido se descarta
const N = S.validarProyecto(JSON.parse(JSON.stringify(Object.assign({}, P, { sectores: [Object.assign({}, P.sectores[0], { metodoRiego: '<x>' })] })))); assert.strictEqual(N.sectores[0].metodoRiego, '');
console.log('v218 ok · Ea por método', Object.entries(E.METODOS_RIEGO).map(([k, m]) => k + ' ' + m.ea).join(', '));
