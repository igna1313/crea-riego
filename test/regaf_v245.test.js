// v2.45 · Regresión propia largo de brote → área foliar (CI-203) por variedad
const assert = require('assert'); global.window = global; const E = require('../js/engine.js');
const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) < t, `${a} ≈ ${b}`);
// ajuste exacto sobre una recta conocida
const pares = [10, 30, 50, 70, 90].map(l => ({ variedad: 'Malbec', largo: l, af: 15 * l - 100 }));
const a = E.ajusteAF(pares); near(a.a, 15); near(a.b, -100); near(a.r2, 1); assert.strictEqual(a.n, 5);
// con menos de 3 brotes no hay ajuste; con 3–4 hay ajuste pero no se usa (mínimo 5)
assert.strictEqual(E.ajusteAF(pares.slice(0, 2)), null);
const dem = { costanza: { a: 17.184, b: -325.03 }, regAF: { usar: true, pares: pares.slice(0, 4) } };
assert.strictEqual(E.costanzaDe(dem, 'Malbec').fuente, 'Costanza (2004)');
dem.regAF.pares = pares; let c = E.costanzaDe(dem, 'Malbec'); near(c.a, 15); near(c.b, -100); assert.ok(/regresión propia Malbec/.test(c.fuente));
// otra variedad sin datos → Costanza, salvo que se pida usar la de todas
assert.strictEqual(E.costanzaDe(dem, 'Chardonnay').a, 17.184);
dem.regAF.sinPropia = 'todas'; near(E.costanzaDe(dem, 'Chardonnay').a, 15);
// desactivada → Costanza
dem.regAF.usar = false; assert.strictEqual(E.costanzaDe(dem, 'Malbec').a, 17.184);
// sin regAF el IAF es idéntico al de antes
assert.strictEqual(E.iaf(60, 12, 2.2, 0.8, E.costanzaDe({ costanza: { a: 17.184, b: -325.03 } }, 'Malbec')), E.iaf(60, 12, 2.2, 0.8, { a: 17.184, b: -325.03 }));
// con regresión propia el IAF cambia según la recta: AF brote 60 cm = 15·60−100 = 800 cm²; 12 brotes → 0,96 m²; marco 1,76 → 0,5455
dem.regAF.usar = true; near(E.iaf(60, 12, 2.2, 0.8, E.costanzaDe(dem, 'Malbec')), 0.96 / 1.76, 1e-9);
console.log('regaf_v245: ok');
