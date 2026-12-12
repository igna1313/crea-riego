// v2.31 · indicador de uso: barras y aviso al 80 % frente a los límites del plan Spark (puro)
const assert = require('assert'), U = require('../js/uso.js');
const hoy = U.dia(), ayer = U.dia(Date.now() - 864e5);
let e = U.evaluar([{ dia: ayer, r: 100, w: 5, u: 1 }, { dia: hoy, r: 12000, w: 3000, u: 4 }], 200e6, 9);
assert.strictEqual(e.lecturas.pct, 24); assert.strictEqual(e.escrituras.pct, 15); assert.strictEqual(e.activosHoy, 4); assert(!e.avisos.length); assert.strictEqual(e.dias.length, 2);
e = U.evaluar([{ dia: hoy, r: 40000, w: 16000, u: 2 }], 900e6, 3); // 80 %, 80 % y 84 %
assert(e.lecturas.aviso && e.escrituras.aviso && e.espacio.aviso && !e.lecturas.excedido); assert.strictEqual(e.avisos.length, 3); assert(/80/.test(e.avisos[0]));
e = U.evaluar([{ dia: hoy, r: 60000, w: 1, u: 1 }], 0, 0); assert(e.lecturas.excedido && e.lecturas.pct === 100 && /superado/.test(e.avisos[0]));
e = U.evaluar([], 0, 0); assert.strictEqual(e.lecturas.valor, 0); assert.strictEqual(e.avisos.length, 0);
assert.strictEqual(U.LIMITES.lecturas, 50000); assert.strictEqual(U.LIMITES.escrituras, 20000); assert.strictEqual(U.LIMITES.bytes, 1073741824);
U.sumar(3, 2); U.sumar(1, 0); assert.deepStrictEqual([U.pendiente.r, U.pendiente.w], [4, 2]);
console.log('uso ok');
