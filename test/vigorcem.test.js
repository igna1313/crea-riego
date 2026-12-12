// v2.20 · parte numérica de «Vigor + CEM» (js/vigorcem.js): ponderación, zonas por píxel, k por silueta, regla de superficie mínima. Uso: node test/vigorcem.test.js
const assert = require('assert'), V = require('../js/vigorcem.js');
// ponderación: 50/50 = pesos iguales; extremos = una sola variable
assert.deepStrictEqual(V.pesos(50), [1, 1]); assert.deepStrictEqual(V.pesos(0), [2, 0]); assert.deepStrictEqual(V.pesos(100), [0, 2]); assert.deepStrictEqual(V.pesos('x'), [1, 1]); assert.deepStrictEqual(V.pesos(250), [0, 2]);
// datos sintéticos: 2 sectores en grilla; el sector 0 tiene 3 manchas bien separadas en (vigor, CEM); el sector 1 es homogéneo
let s = 12345; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
const si = [], vig = [], cem = [];
const centros = [[0.35, 20], [0.55, 45], [0.75, 70]];
for (let i = 0; i < 600; i++) { const c = centros[i % 3]; si.push(0); vig.push(c[0] + 0.02 * rnd()); cem.push(c[1] + 3 * rnd()); }
for (let i = 0; i < 300; i++) { si.push(1); vig.push(0.6); cem.push(40); } // sector sin variación alguna
si.push(0); vig.push(null); cem.push(30); si.push(0); vig.push(0.5); cem.push(NaN); // sin dato: no entran
const ent = { si, vig, cem, res: 10 };
let r = V.agruparPixeles(ent, { ambito: 'sector', pesoCEM: 50, kMax: 8, nSectores: 2 });
assert.strictEqual(r.porSector[0].k, 3, 'k=3 por silueta'); assert(r.porSector[0].silueta > 0.8, 'silueta alta: ' + r.porSector[0].silueta);
assert.strictEqual(r.porSector[0].n, 600); assert.strictEqual(r.labels[600 + 300], null); assert.strictEqual(r.labels[600 + 300 + 1], null);
// Z1 = menor vigor; las medias suben con la zona y el área suma el total
const cl = r.porSector[0].clusters; assert(cl[0].vig < cl[1].vig && cl[1].vig < cl[2].vig); assert(cl[0].cem < cl[2].cem);
assert(Math.abs(cl.reduce((a, c) => a + c.areaHa, 0) - 600 * 0.01) < 1e-9);
// sector homogéneo: 1 zona
assert.strictEqual(r.porSector[1].k, 1); assert(r.porSector[1].homogeneo);
// k manual
r = V.agruparPixeles(ent, { ambito: 'sector', pesoCEM: 50, kMax: 8, kFijo: 2, nSectores: 2 }); assert.strictEqual(r.porSector[0].k, 2); assert(r.porSector[0].manual); assert.strictEqual(r.porSector[0].kAuto, 3);
// regla de superficie mínima: una mancha de 3 % queda fuera (k pasa a 3 → con 5 % mínimo no se permite el cuarto grupo)
const si2 = [], v2 = [], c2 = [];
for (let i = 0; i < 970; i++) { const c = centros[i % 3]; si2.push(0); v2.push(c[0] + 0.02 * rnd()); c2.push(c[1] + 3 * rnd()); }
for (let i = 0; i < 30; i++) { si2.push(0); v2.push(0.95 + 0.005 * rnd()); c2.push(95 + rnd()); }
r = V.agruparPixeles({ si: si2, vig: v2, cem: c2, res: 10 }, { ambito: 'sector', pesoCEM: 50, kMax: 8, nSectores: 1 });
const p0 = r.porSector[0]; assert(p0.silScores.some(q => q.k === 4 && q.ok === false), 'k=4 descartado por tener un grupo < 5 %'); assert.strictEqual(p0.k, 3);
r = V.agruparPixeles({ si: si2, vig: v2, cem: c2, res: 10 }, { ambito: 'sector', pesoCEM: 50, kMax: 8, minFrac: 0.02, minHa: 0.01, nSectores: 1 }); assert.strictEqual(r.porSector[0].k, 4, 'con mínimo 2 % sí aparece la mancha chica');
// ponderación: con 0 % de CEM solo manda el vigor (las zonas se ordenan por vigor y la CEM no separa)
const sx = [], vx = [], cx = []; for (let i = 0; i < 400; i++) { sx.push(0); vx.push(i < 200 ? 0.4 + 0.01 * rnd() : 0.7 + 0.01 * rnd()); cx.push(30 + 40 * (i % 2) + rnd()); } // el CEM alterna 30/70 sin relación con el vigor
let rv = V.agruparPixeles({ si: sx, vig: vx, cem: cx, res: 10 }, { ambito: 'sector', pesoCEM: 0, kMax: 4, nSectores: 1 }).porSector[0];
assert.strictEqual(rv.k, 2); assert(Math.abs(rv.clusters[0].n - 200) <= 2, 'solo vigor: 2 zonas de 200');
let rc = V.agruparPixeles({ si: sx, vig: vx, cem: cx, res: 10 }, { ambito: 'sector', pesoCEM: 100, kMax: 4, nSectores: 1 }).porSector[0];
assert.strictEqual(rc.k, 2); const cc = rc.clusters.map(c => c.cem).sort((a, b) => a - b); assert(cc[0] < 40 && cc[1] > 60, 'solo CEM: se separan los de CEM 30 y 70');
// todo el campo: zonas comunes a los dos sectores
const campo = V.agruparPixeles(ent, { ambito: 'campo', pesoCEM: 50, kMax: 8, nSectores: 2 });
assert(campo.campo && campo.campo.k >= 3); assert.strictEqual(campo.porSector[0].k, campo.campo.k); assert(campo.porSector[1].clusters.length === campo.campo.k);
assert(Math.abs(campo.porSector.reduce((a, p) => a + p.clusters.reduce((b, c) => b + c.n, 0), 0) - 900) < 1e-9, 'los 900 píxeles con datos están en alguna zona');
// determinista (semilla fija)
const r1 = V.agruparPixeles(ent, { ambito: 'sector', pesoCEM: 40, nSectores: 2 }), r2 = V.agruparPixeles(ent, { ambito: 'sector', pesoCEM: 40, nSectores: 2 }); assert.deepStrictEqual(r1.labels, r2.labels);
// sector con pocos píxeles
const pq = V.agruparPixeles({ si: [0, 0, 0], vig: [0.5, 0.6, 0.4], cem: [1, 2, 3], res: 10 }, { ambito: 'sector', nSectores: 1 }); assert.strictEqual(pq.porSector[0].k, null); assert(pq.porSector[0].motivo);
console.log('vigorcem.test.js ok');
