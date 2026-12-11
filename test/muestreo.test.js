// Pruebas de js/muestreo.js (reparto proporcional, mancha mayor, interior, separación mínima). Uso: node test/muestreo.test.js
const assert = require('assert'), M = require('../js/muestreo.js');
const suma = a => a.reduce((s, v) => s + v, 0);

// --- Reparto proporcional (restos mayores)
assert.deepStrictEqual(M.repartir([50, 30, 20], 10), [5, 3, 2]);
assert.deepStrictEqual(M.repartir([1, 1, 1], 3), [1, 1, 1]);
assert.deepStrictEqual(M.repartir([80, 15, 5], 10), [8, 1, 1], 'mínimo 1 por zona aunque la cuota sea 0,5');
assert.deepStrictEqual(M.repartir([60, 25, 15], 7), [4, 2, 1]);                 // cuotas 4,2 / 1,75 / 1,05 → restos mayores
assert.deepStrictEqual(M.repartir([97, 2, 1], 5), [3, 1, 1], 'se quita a la zona que más se pasa');
assert.strictEqual(suma(M.repartir([33, 33, 34], 20)), 20);
// total < n.º de zonas: 1 punto a las zonas de mayor superficie
assert.deepStrictEqual(M.repartir([10, 50, 30, 20], 2), [0, 1, 1, 0]);
assert.deepStrictEqual(M.repartir([10, 50, 30, 20], 1), [0, 1, 0, 0]);
assert.deepStrictEqual(M.repartir([5, 5], 1), [1, 0], 'empate: la primera');
assert.deepStrictEqual(M.repartir([10, 20], 0), [0, 0]);
for (let t = 0; t < 300; t++) { // propiedades: suma exacta, mínimo 1 si alcanza, nunca se aleja más de 1 de la cuota exacta (+ ajuste por el mínimo)
  const k = 1 + Math.floor(Math.random() * 6), a = Array.from({ length: k }, () => 1 + Math.random() * 100), n = 1 + Math.floor(Math.random() * 20), r = M.repartir(a, n);
  assert.strictEqual(suma(r), n); if (n >= k) assert(r.every(v => v >= 1)); else assert(r.every(v => v <= 1));
  const S = suma(a); if (n >= k) r.forEach((v, i) => assert(Math.abs(v - n * a[i] / S) < 1 + (n >= k ? 1 : 0) + 1e-9, 'cuota ' + [a, n, r]));
}

// --- Mancha mayor e interior
const res = 10, mk = (celdas, z) => celdas.map(([cx, cy]) => ({ cx, cy, z }));
function grid(f, W, H) { const px = [], py = [], lab = [], vals = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const r = f(x, y); if (!r) continue; px.push(x * res + res / 2 + 400000); py.push(y * res + res / 2 + 6600000); lab.push(r[0]); vals.push(r[1]); } return { px, py, lab, vals, res }; }
// zona 0: dos manchas separadas (isla pequeña 3×3 y mancha grande 12×10); zona 1: franja
const G = grid((x, y) => { if (x >= 1 && x <= 3 && y >= 1 && y <= 3) return [0, 10]; if (x >= 8 && x <= 19 && y >= 0 && y <= 9) return [0, 10 + (x + y) % 3 * 0.1]; if (x >= 0 && x <= 19 && y >= 10 && y <= 15) return [1, 20]; return null; }, 20, 16);
const r1 = M.generar(G, { porZona: 1 });
assert.strictEqual(r1.puntos.length, 2);
const p0 = r1.puntos.find(p => p.zona === 0), cx0 = (p0.x - 400000) / res, cy0 = (p0.y - 6600000) / res;
assert(cx0 >= 8 && cy0 < 10, 'el punto de la zona 0 está en la mancha grande, no en la isla');
assert(p0.dBordeM >= 20, 'interior: ≥ 2 celdas del borde de la mancha, dBorde=' + p0.dBordeM);
assert.strictEqual(r1.zonas[0].nManchas, 2); assert(Math.abs(r1.zonas[0].manchaHa - 120 * 100 / 10000) < 1e-9, 'la mancha mayor tiene 120 celdas');
// con 8 vecinos: celdas unidas en diagonal son una sola mancha
const dg = M.manchas([{ cx: 0, cy: 0 }, { cx: 1, cy: 1 }, { cx: 2, cy: 2 }, { cx: 5, cy: 5 }]); assert.deepStrictEqual(dg.map(c => c.length), [3, 1]);
// distancia al borde: el centro de un cuadrado 5×5 está a 3 celdas
const cuad = []; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) cuad.push({ cx: x, cy: y }); const dd = M.distBorde(cuad, cuad.map((_, i) => i)); assert.strictEqual(dd[12], 3); assert.strictEqual(dd[0], 1);
// el valor cercano a la mediana pesa cuando el interior es parejo: bloque 9×9, el centro vale la mediana
const G2 = grid((x, y) => [0, x === 4 && y === 4 ? 5 : (x + y) % 2 ? 4.9 : 5.1], 9, 9); const r2 = M.generar(G2, { porZona: 1, margenM: 0 }); assert(Math.abs((r2.puntos[0].x - 400000) / res - 4.5) < 1e-6 && Math.abs((r2.puntos[0].y - 6600000) / res - 4.5) < 1e-6, 'centro del bloque');

// --- Separación mínima y reparto por manchas grandes
const G3 = grid((x, y) => (x < 30 && y < 12) ? [0, 7 + Math.sin(x / 5) * 0.1] : (x >= 33 && x < 40 && y < 12) ? [0, 7] : null, 40, 12); // mancha A 30×12 + B 7×12 (no contiguas)
for (const sep of [20, 40, 60]) {
  const r = M.generar(G3, { porZona: 3, sepM: sep });
  assert.strictEqual(r.puntos.length, 3, 'caben 3 con ' + sep + ' m');
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert(Math.hypot(r.puntos[i].x - r.puntos[j].x, r.puntos[i].y - r.puntos[j].y) >= sep - 1e-6, 'separación ' + sep);
}
const r3 = M.generar(G3, { porZona: 3, sepM: 20 }); assert(r3.puntos.some(p => (p.x - 400000) / res >= 33), 'una de las manchas grandes (B es 19 % de la zona ≥ 15 %) recibe punto'); // A 360 celdas, B 84 → B ≥ 15 % del total 444
// una mancha pequeña (< 15 %) no recibe puntos mientras la grande tenga sitio
const G4 = grid((x, y) => (x < 30 && y < 12) ? [0, 7] : (x >= 33 && x < 35 && y < 12) ? [0, 7] : null, 36, 12); const r4 = M.generar(G4, { porZona: 2, sepM: 20 }); assert(r4.puntos.every(p => (p.x - 400000) / res < 30), 'solo la mancha grande');
// si no cabe la separación, avisa (faltan) y no inventa puntos
const G5 = grid(() => [0, 1], 3, 3); const r5 = M.generar(G5, { porZona: 3, sepM: 60 }); assert(r5.puntos.length < 3 && r5.faltan > 0, 'faltan ' + r5.faltan);
// total repartido entre zonas por superficie, mínimo 1 por zona y separación global
const G6 = grid((x, y) => y < 10 ? [0, 1 + (x % 3) * 0.01] : y < 14 ? [1, 5] : [2, 9], 30, 16);
const r6 = M.generar(G6, { total: 8, sepM: 20 }); assert.strictEqual(r6.puntos.length, 8); assert.deepStrictEqual(r6.zonas.map(z => z.cuota), M.repartir([300, 120, 60], 8));
r6.puntos.forEach((p, i) => assert.strictEqual(p.n, i + 1)); for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) assert(Math.hypot(r6.puntos[i].x - r6.puntos[j].x, r6.puntos[i].y - r6.puntos[j].y) >= 20 - 1e-6);
// total menor que el n.º de zonas: solo las zonas más grandes
const r7 = M.generar(G6, { total: 2, sepM: 20 }); assert.deepStrictEqual(r7.puntos.map(p => p.zona).sort(), [0, 1]);
// determinista
assert.deepStrictEqual(M.generar(G6, { total: 8 }), M.generar(G6, { total: 8 }));
console.log('muestreo.test.js ok');
// comparación con puntos de referencia
{
  const G = grid((x, y) => x < 10 ? [0, 1] : [1, 2], 20, 6), r = M.generar(G, { porZona: 1, sepM: 20 });
  const refs = [{ x: 400000 + 25, y: 6600000 + 25 }, { x: 400000 + 175, y: 6600000 + 25 }, { x: 399000, y: 6600000 }], c = M.compararRefs(refs, G, r.puntos);
  assert.strictEqual(c[0].zona, 0); assert.strictEqual(c[1].zona, 1); assert.strictEqual(c[2].zona, null); assert.strictEqual(c[2].dZona, null);
  assert(c[0].dZona >= c[0].dMin - 1e-9 && c[0].nZona != null);
  console.log('comparación con referencias ok');
}

// --- v2.14: modo por defecto, todos los puntos en la zona de mayor área y en su mancha mayor
{
  const res = 10, X0 = 400000, Y0 = 6600000;
  const mkg = (f, W, H) => { const px = [], py = [], lab = [], vals = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const r = f(x, y); if (!r) continue; px.push(x * res + res / 2 + X0); py.push(y * res + res / 2 + Y0); lab.push(r[0]); vals.push(r[1]); } return { px, py, lab, vals, res }; };
  const cc = p => [Math.floor((p.x - X0) / res), Math.floor((p.y - Y0) / res)];
  // zona 1 (mayor): mancha grande 20×14 + isla 4×4; zona 0: 8×14 (más chica); zona 2: franja
  const G = mkg((x, y) => { if (x < 8 && y < 14) return [0, 3]; if (x >= 8 && x < 28 && y < 14) return [1, 5 + ((x * 7 + y * 3) % 5) * 0.05]; if (x >= 30 && x < 34 && y < 4) return [1, 5]; if (x >= 8 && x < 28 && y >= 14 && y < 18) return [2, 8]; return null; }, 36, 18);
  const r = M.generarMayor(G, { n: 6, sepM: 20 });
  assert.strictEqual(r.puntos.length, 6); assert.strictEqual(r.faltan, 0);
  assert.strictEqual(r.info.zona, 1); assert(r.puntos.every(p => p.zona === 1), 'todos en la zona de mayor área');
  assert(r.puntos.every(p => { const [cx] = cc(p); return cx >= 8 && cx < 28; }), 'todos en la mancha mayor (no en la isla)');
  assert(Math.abs(r.info.areaHa - 296 * 100 / 10000) < 1e-9 && Math.abs(r.info.manchaHa - 280 * 100 / 10000) < 1e-9);
  assert(Math.abs(r.info.pctSector - 296 / (112 + 296 + 80) * 100) < 1e-6);
  for (let i = 0; i < 6; i++) { assert(r.puntos[i].dBordeM >= 10, 'interior'); for (let j = i + 1; j < 6; j++) assert(Math.hypot(r.puntos[i].x - r.puntos[j].x, r.puntos[i].y - r.puntos[j].y) >= 20 - 1e-6, 'separación 20 m'); }
  // agrupados: cabe en un círculo mucho menor que la mancha
  const cx = r.puntos.reduce((s, p) => s + p.x, 0) / 6, cy = r.puntos.reduce((s, p) => s + p.y, 0) / 6; assert(Math.max(...r.puntos.map(p => Math.hypot(p.x - cx, p.y - cy))) <= 70, 'agrupados');
  assert.deepStrictEqual(r.zonas.map(z => z.colocados), [0, 6, 0]);
  // separación configurable
  const r40 = M.generarMayor(G, { n: 4, sepM: 40 }); r40.puntos.forEach((p, i) => r40.puntos.slice(i + 1).forEach(q => assert(Math.hypot(p.x - q.x, p.y - q.y) >= 40 - 1e-6))); assert.strictEqual(r40.info.avisos.length, 0);
  // no cabe a 60 m: se reduce hasta 10 m y avisa
  const Gm = mkg((x, y) => x < 12 && y < 5 ? [0, 1] : null, 12, 5), rr = M.generarMayor(Gm, { n: 5, sepM: 60, margenM: 0 });
  assert(rr.info.sepUsadaM < 60 && rr.info.sepUsadaM >= 10 && rr.info.avisos.length >= 1, 'reduce la separación y avisa'); rr.puntos.forEach((p, i) => rr.puntos.slice(i + 1).forEach(q => assert(Math.hypot(p.x - q.x, p.y - q.y) >= rr.info.sepUsadaM - 1e-6)));
  // aún no caben a 10 m: coloca los que quepan y lo dice
  const Gc = mkg(() => [0, 1], 2, 2), rc = M.generarMayor(Gc, { n: 8, sepM: 20 }); assert(rc.puntos.length < 8 && rc.faltan === 8 - rc.puntos.length && rc.info.avisos.some(a => /cupieron/.test(a)), 'avisa lo que no cupo');
  // mancha mayor chica: usa la segunda mancha de la misma zona y avisa
  const Gs = mkg((x, y) => (x < 2 && y < 2) ? [0, 1] : (x >= 5 && x < 8 && y < 1) ? [0, 1] : null, 8, 2), rs = M.generarMayor(Gs, { n: 6, sepM: 20, margenM: 0 });
  assert(rs.puntos.length === 6 && rs.info.manchasUsadas.length === 2 && rs.puntos.some(p => p.mancha === 1) && rs.info.avisos.length >= 1, 'usa la segunda mancha');
  assert.deepStrictEqual(M.generarMayor(G, { n: 6 }), M.generarMayor(G, { n: 6 }), 'determinista');
  // el modo anterior sigue disponible
  assert.strictEqual(M.generar(G, { total: 6 }).puntos.length, 6);
  console.log('muestreo v2.14 (zona de mayor área) ok');
}
