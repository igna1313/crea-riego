// v2.19 · solver propio de LP/MILP (js/lp.js): casos chicos verificados por fuerza bruta (enumeración de vértices y de patrones semicontinuos/enteros)
const assert = require('assert'), LP = require('../js/lp.js');
let sem = 12345; const rnd = () => { sem = (sem * 1664525 + 1013904223) >>> 0; return sem / 4294967296; };
// resuelve A x = b (n×n) por Gauss; null si singular
function gauss(A, b) {
  const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null; [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// mínimo de un LP chico por enumeración de vértices
function vertices(n, c, filas, lb, ub) {
  const pool = []; // [a, b]
  filas.forEach(f => { const a = new Array(n).fill(0); f.i.forEach((j, k) => a[j] += f.v[k]); pool.push([a, f.b]); });
  for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; pool.push([e, lb[j]]); pool.push([e, ub[j]]); }
  const fact = x => { for (let j = 0; j < n; j++) if (x[j] < lb[j] - 1e-7 || x[j] > ub[j] + 1e-7) return false;
    return filas.every(f => { let s = 0; f.i.forEach((j, k) => s += f.v[k] * x[j]); return f.t === '<' ? s <= f.b + 1e-7 : f.t === '>' ? s >= f.b - 1e-7 : Math.abs(s - f.b) <= 1e-7; }); };
  let best = Infinity; const idx = [];
  (function rec(s) { if (idx.length === n) { const x = gauss(idx.map(i => pool[i][0]), idx.map(i => pool[i][1])); if (x && fact(x)) best = Math.min(best, x.reduce((a, v, j) => a + v * c[j], 0)); return; } for (let i = s; i < pool.length; i++) { idx.push(i); rec(i + 1); idx.pop(); } })(0);
  return best;
}
// MILP chico: enumera patrones de semicontinuas (0 / [lo,ub]) y valores enteros
function fuerzaBruta(m) {
  const sc = m.sc || [], ent = m.ent || []; let best = Infinity;
  const lb = m.lb.slice(), ub = m.ub.slice();
  const escs = j => { if (j === sc.length) return enteros(0); [0, 1].forEach(on => { const s = sc[j], l0 = lb[s.j], u0 = ub[s.j]; if (on) lb[s.j] = s.lo; else ub[s.j] = 0; escs(j + 1); lb[s.j] = l0; ub[s.j] = u0; }); };
  const enteros = k => { if (k === ent.length) { best = Math.min(best, vertices(m.n, m.c, m.filas, lb, ub)); return; } const j = ent[k], l0 = lb[j], u0 = ub[j]; for (let v = Math.ceil(l0); v <= Math.floor(u0); v++) { lb[j] = v; ub[j] = v; enteros(k + 1); } lb[j] = l0; ub[j] = u0; };
  escs(0); return best;
}
let n0 = 0, inf = 0;
for (let caso = 0; caso < 150; caso++) {
  const n = 3 + Math.floor(rnd() * 3), nr = 2 + Math.floor(rnd() * 3);
  const m = { n, c: Array.from({ length: n }, () => Math.round((rnd() - 0.6) * 20) / 2), lb: Array(n).fill(0), ub: Array.from({ length: n }, () => 3 + Math.floor(rnd() * 8)), filas: [], sc: [], ent: [] };
  for (let i = 0; i < nr; i++) { const idx = [], v = []; for (let j = 0; j < n; j++) if (rnd() < 0.75) { idx.push(j); v.push(Math.round((rnd() * 4 - 0.8) * 2) / 2 || 1); } if (!idx.length) { idx.push(0); v.push(1); } const t = rnd() < 0.6 ? '<' : rnd() < 0.5 ? '>' : '='; m.filas.push({ i: idx, v, t, b: Math.round(rnd() * 12 * 2) / 2 }); }
  for (let j = 0; j < n; j++) { const r = rnd(); if (r < 0.35) m.sc.push({ j, lo: 1 + Math.floor(rnd() * 2) + 0.5 }); else if (r < 0.5) m.ent.push(j); }
  const ref = fuerzaBruta(m), r = LP.resolver(m);
  if (!isFinite(ref)) { assert.strictEqual(r.estado, 'infactible', 'caso ' + caso + ' debía ser infactible'); inf++; continue; }
  assert.strictEqual(r.estado, 'optimo', 'caso ' + caso + ' ' + r.estado);
  assert.ok(Math.abs(r.obj - ref) < 1e-5 * (1 + Math.abs(ref)), `caso ${caso}: simplex ${r.obj} ≠ fuerza bruta ${ref}`);
  // la solución devuelta cumple todo
  m.filas.forEach(f => { let s = 0; f.i.forEach((j, k) => s += f.v[k] * r.x[j]); assert.ok(f.t === '<' ? s <= f.b + 1e-5 : f.t === '>' ? s >= f.b - 1e-5 : Math.abs(s - f.b) <= 1e-5, 'fila'); });
  m.sc.forEach(s => assert.ok(Math.abs(r.x[s.j]) < 1e-6 || r.x[s.j] >= s.lo - 1e-6, 'semicontinua'));
  m.ent.forEach(j => assert.ok(Math.abs(r.x[j] - Math.round(r.x[j])) < 1e-6, 'entera'));
  n0++;
}
console.log(`LP/MILP aleatorios: ${n0} óptimos y ${inf} infactibles coinciden con la fuerza bruta`);
assert.ok(n0 > 80);
// precios sombra = derivada del óptimo respecto del lado derecho (LP continuo, sin degeneración): diferencias finitas
{
  const m = { n: 3, c: [-3, -2, -4], lb: [0, 0, 0], ub: [4, 5, 6], filas: [{ i: [0, 1, 2], v: [1, 1, 1], t: '<', b: 8 }, { i: [0, 2], v: [1, 2], t: '<', b: 9 }] };
  const a = LP.resolverLP(m), h = 1e-3;
  [0, 1].forEach(i => { const m2 = JSON.parse(JSON.stringify(m)); m2.filas[i].b += h; const b = LP.resolverLP(m2); assert.ok(Math.abs((b.obj - a.obj) / h - a.duales[i]) < 1e-4, `dual ${i}: ${a.duales[i]} vs ${(b.obj - a.obj) / h}`); });
}
console.log('lp.test.js ok');
