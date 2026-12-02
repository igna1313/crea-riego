// v2.7: paleta CEM, kMax por clases y agrupamiento de sectores (categóricas, determinismo)
const E = require('../js/engine.js'), assert = require('assert');
// --- paleta espectral: extremos exactos y continuidad
assert.deepStrictEqual(E.colorPaleta(0, 'espectral'), [0x2b, 0x83, 0xba]);
assert.deepStrictEqual(E.colorPaleta(1, 'espectral'), [0xd7, 0x19, 0x1c]);
assert.deepStrictEqual(E.colorPaleta(0.6, 'espectral'), [0xff, 0xff, 0xbf]); // amarillo en 3/5
assert.deepStrictEqual(E.colorPaleta(0.2, 'espectral'), [0x74, 0xad, 0xd1]);
assert.deepStrictEqual(E.colorPaleta(-5, 'espectral'), E.colorPaleta(0, 'espectral')); assert.deepStrictEqual(E.colorPaleta(NaN, 'viridis'), E.colorPaleta(0, 'viridis'));
for (const n of Object.keys(E.PALETAS)) { let prev = E.colorPaleta(0, n); for (let i = 1; i <= 100; i++) { const c = E.colorPaleta(i / 100, n); assert(c.every((v, q) => Math.abs(v - prev[q]) < 60), 'salto brusco en ' + n); prev = c; } }
assert.deepStrictEqual(E.colorPaleta(0.5, 'desconocida'), E.colorPaleta(0.5, 'espectral'));
// --- kMax por clases
assert.strictEqual(E.kMaxClases(5, 8), 4); assert.strictEqual(E.kMaxClases(12, 8), 8); assert.strictEqual(E.kMaxClases(2, 8), 1); assert.strictEqual(E.kMaxClases(1, 8), 1); assert.strictEqual(E.kMaxClases(0, 8), 1);
const clases = [10, 12.5, 15, 17.5, 20, 22.5];
const vals = [].concat(Array(500).fill(10), Array(400).fill(12.5), Array(300).fill(15), Array(3).fill(17.5), [13.1, 11.2, 14.9]); // 17,5 ocupa 0,3 %: no cuenta; los valores mezclados tampoco
assert.strictEqual(E.clasesPresentes(vals, clases, 0.01), 3);
assert.strictEqual(E.clasesPresentes([], clases), 0);
// el valor escalonado inflaba la silueta: con k limitado a clases-1 no puede salir k=8
const esc = vals.map(v => [v]), kM = E.kMaxClases(E.clasesPresentes(vals, clases, 0.01), 8), cl = E.clusterAuto(esc, { kMax: kM, pixelHa: 0.01 });
assert(cl.k <= 2, 'k=' + cl.k + ' con kMax ' + kM);
// --- agrupar sectores
const mk = (i, o) => Object.assign({ id: 's' + i, nombre: 'Sector ' + (i + 1), variedad: 'A', ha: 2 + (i % 3), vigor: 0.5, suelo: 20, cv: 10, kc: 0.6 }, o);
const S = Array.from({ length: 12 }, (_, i) => mk(i, { variedad: ['Chardonnay', 'Pinot', 'Malbec'][i % 3], vigor: i < 6 ? 0.45 + 0.01 * i : 0.78 + 0.01 * i, suelo: i % 4 < 2 ? 18 + i * 0.2 : 40 + i * 0.2 }));
const r1 = E.agruparSectores(S, { vars: ['vigor', 'suelo'], variedad: 'peso' }), r2 = E.agruparSectores(S, { vars: ['vigor', 'suelo'], variedad: 'peso' });
assert.deepStrictEqual(r1, r2, 'determinista');
assert(r1.ok && r1.k >= 2 && r1.k <= 8); assert.strictEqual(r1.asignacion.length, 12); assert.strictEqual(r1.grupos.reduce((a, g) => a + g.sectores.length, 0), 12);
assert.strictEqual(r1.metodo, 'k-means++ (10 reinicios)'); assert(r1.silScores.length >= 1 && r1.silScores.every(q => q.k >= 2 && q.k <= 8));
// una sola variable numérica sin variedad → Ckmeans 1D exacto: dos poblaciones claras → k=2
const r3 = E.agruparSectores(S, { vars: ['vigor'], variedad: 'no' }); assert.strictEqual(r3.k, 2); assert(/Ckmeans/.test(r3.metodo)); assert(r3.silueta > 0.8);
assert.deepStrictEqual(r3.grupos[0].sectores, S.slice(0, 6).map(s => s.id)); // G1 = menor vigor
// categórica: con mucho peso, ningún grupo mezcla variedades
const r4 = E.agruparSectores(S, { vars: ['suelo'], variedad: 'peso', peso: 10 });
r4.grupos.forEach(g => assert.strictEqual(new Set(g.variedades).size, 1, 'mezcló variedades: ' + g.variedades));
// "solo dentro de la misma variedad": nunca mezcla, sin importar los datos
const r5 = E.agruparSectores(S, { vars: ['vigor', 'suelo'], variedad: 'dentro' });
r5.grupos.forEach(g => assert.strictEqual(new Set(g.variedades).size, 1)); assert(r5.porVariedad.length === 3 && r5.grupos.length >= 3);
assert.deepStrictEqual(r5, E.agruparSectores(S, { vars: ['vigor', 'suelo'], variedad: 'dentro' }));
// solo variedad
const r6 = E.agruparSectores(S, { vars: [], variedad: 'peso' }); assert(r6.ok && r6.k === 3, 'solo variedad k=' + r6.k);
// k manual y sectores sin datos
assert.strictEqual(E.agruparSectores(S, { vars: ['vigor'], variedad: 'no', kFijo: 4 }).k, 4);
const S2 = S.map((s, i) => i < 3 ? Object.assign({}, s, { suelo: null }) : s), r7 = E.agruparSectores(S2, { vars: ['suelo'], variedad: 'no' });
assert.strictEqual(r7.excluidos.length, 3); assert.strictEqual(r7.n, 9);
// menos de 3 sectores con datos: explica y no falla
const r8 = E.agruparSectores(S.slice(0, 2), { vars: ['vigor'], variedad: 'no' }); assert(!r8.ok && /al menos 3/.test(r8.msg));
assert(!E.agruparSectores(S, { vars: [], variedad: 'no' }).ok);
// todos iguales → un grupo homogéneo
const r9 = E.agruparSectores(S.map(s => mk(+s.id.slice(1))), { vars: ['vigor', 'suelo'], variedad: 'no' }); assert(r9.ok && r9.k === 1 && r9.homogeneo);
console.log('v27 ok · k ejemplo', r1.k, 'silueta', r1.silueta.toFixed(3), '· dentro de variedad k', r5.k);
