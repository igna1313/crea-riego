const E = require('../js/engine.js'), S = require('../js/state.js');
const assert = require('assert');
// FAO-56 ejemplo 18 (Bruselas 6 jul): Tmax 21.5 Tmin 12.3 RH ~ (ea=1.409 → RHmean ≈ 70%?) u2 2.078 Rs 22.07 lat 50.8 z 100 → ETo 3.9
const eto = E.etoPM({tmax:21.5,tmin:12.3,hr:null,u2:2.078,rs:22.07}, 50.8, 100, 187);
console.log('ETo FAO ej.18 (esperado ~3.9 con ea de Tmin):', eto.toFixed(2));
console.log('Ra lat -20 sep 3 (FAO ej.8 esperado 32.2):', E.Ra(-20, 246).toFixed(1));
console.log('Valiantzas T25 RH50 Rs25 Ra40:', E.evapValiantzas(25,50,25,40).toFixed(2));
// kmeans + silhouette
const X=[]; for(let i=0;i<100;i++) X.push([0.4+Math.random()*0.03]); for(let i=0;i<60;i++) X.push([0.7+Math.random()*0.03]);
const c = E.clusterAuto(X,{kMax:5}); console.log('k elegido', c.k, 'sil', c.silScores.map(s=>s.k+':'+s.s.toFixed(2)).join(' '), 'dominante', c.dominante, c.clusters.map(x=>x.n+'px '+x.media.toFixed(2)));
assert.equal(c.k,2); assert.equal(c.clusters[c.dominante].n,100);
// proyecto demo
const P = S.demo(); const Q = S.paraMotor(P);
// procesar sonda
const son = P.sondas[0]; const pr = E.procesarSonda(son.lecturas); 
const clim = new Map(P.clima.dias.map(d=>[d.fecha,E.completarDia(d,P.finca.lat,P.finca.elev)]));
const fi = E.factorIrrigacion(pr.dias, clim); console.log('lineas', pr.lineas, 'FI mensual', fi.mensual);
Q.sectores[8].fiMensual = fi.mensual;
const t0=Date.now(); const R = E.calcular(Q); console.log('calc ms', Date.now()-t0);
console.log('semanas', R.semanas.length, 'demanda total m3', Math.round(R.dem.total), 'canal', Math.round(R.sim.canal), 'cobertura', R.sim.cobertura.toFixed(2));
['completo','rdc','rds'].forEach(k=>console.log(k, Math.round(R.estrategias[k].dem.total), 'cob', R.estrategias[k].sim.cobertura.toFixed(3)));
console.log('optim x', R.optim.x.toFixed(3), R.optim.factores.map(f=>f.toFixed(2)).join(','), 'deficit opt', Math.round(R.optim.sim.deficit));
R.dem.sectores.forEach(s=>console.log(s.nombre, s.variedad, s.area.toFixed(2), Math.round(s.totalMm)+' mm', 'kc pico', Math.max(...s.semanas.map(w=>w.kc)).toFixed(2), s.semanas[18].kcFuente));
const p=R.prog[0]; console.log('pp', p.pp.toFixed(2), 'sem 18', JSON.stringify(p.semanas[18]));
console.log(R.recomendaciones.map(r=>r.tipo+': '+r.titulo).join('\n'));
const z=E.zonasSectores(Q.sectores.map(s=>({id:s.id,variedad:s.variedad,ndviDom:P.ndvi.porSector[s.id].serie[3].ndviDom,cemMedia:20+Math.random()*20})));
console.log('zonas', z.k, z.criterios, z.asignacion.map(a=>a.zona).join(''));
console.log('ttest', E.tPareada([5,6,7,8,9,10],[4,5,5,6,8,7]));
console.log(E.parseFecha('15/01/2026 13:30'), E.iso(E.parseFecha('15/01/2026 13:30')), E.iso(E.parseFecha(46037)), E.num('1.234,5'), E.num('3,2'));

// ---- Índices espectrales Sentinel-2 ----
{
  const b = { B02: 0.04, B03: 0.07, B04: 0.05, B05: 0.11, B07: 0.30, B08: 0.35, B8A: 0.36, B11: 0.22 };
  const r = E.calcIndices(b);
  const cerca = (a, x, t = 1e-9) => Math.abs(a - x) < t;
  if (!cerca(r.ndvi, 0.75) || !cerca(r.evi, 0.75 / 1.35) || !cerca(r.savi, 0.5) || !cerca(r.msavi, 0.5) || !cerca(r.ndmi, 0.14 / 0.58) || !cerca(r.ndwi, -r.gndvi)) throw new Error('índices espectrales incorrectos ' + JSON.stringify(r));
  if (!isNaN(E.calcIndices(Object.assign({}, b, { B02: -0.01 }), ['evi']).evi)) throw new Error('EVI debe ser NaN con azul negativo');
  const st = E.statsIndice([0.1, 0.2, 0.3, 0.4, NaN]);
  if (st.n !== 4 || !cerca(st.media, 0.25) || !cerca(st.p10, 0.13)) throw new Error('estadística de índice incorrecta');
  console.log('índices', Object.keys(r).length, 'ok');
}

// ---- Interpolación IDW de CEM ----
{
  const pts = []; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) pts.push({ x, y, v: x < 50 ? 10 : 30 });
  const r = E.interpolarIDW(pts, [[0, 0], [5, 5], [95, 95], [1000, 1000]]);
  if (r[0] !== 10 || !(Math.abs(r[1] - 10) < 1e-9) || !(Math.abs(r[2] - 30) < 1e-9) || !isNaN(r[3])) throw new Error('IDW incorrecto ' + r);
  const mid = E.interpolarIDW(pts, [[50, 50]])[0]; if (mid !== 30) throw new Error('IDW en punto exacto');
  const m2 = E.interpolarIDW(pts, [[45, 52]])[0]; if (!(m2 > 10 && m2 < 30)) throw new Error('IDW intermedio ' + m2);
  console.log('idw ok', r.map(v => isNaN(v) ? 'NaN' : v.toFixed(1)).join(' '), m2.toFixed(1));
}
// Zonas continuas: suavizado de etiquetas por mayoría 3×3 + absorción de islas, sin cruzar sectores
{
  const grilla = (w, h, s, x0 = 0) => { const a = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.push([(x0 + x) * 10, y * 10, s]); return a; };
  // sal y pimienta: mitad izquierda 0, mitad derecha 1, con 4 píxeles sueltos invertidos lejos del borde y entre sí
  const pix = grilla(12, 12, 0), limpio = pix.map(p => p[0] < 60 ? 0 : 1), sucio = limpio.slice();
  [[1, 1], [3, 8], [8, 2], [9, 9]].forEach(([x, y]) => { const i = y * 12 + x; sucio[i] = 1 - sucio[i]; });
  const res = E.suavizarZonas(pix, sucio, 10);
  assert.deepStrictEqual(res, limpio); assert.notStrictEqual(res, sucio);
  assert.ok(sucio.some((v, i) => v !== limpio[i]), 'la entrada no se modifica');
  // islas pequeñas: sin filtro de mayoría, 3 px se absorben y un bloque de 2×2 (4 px) se conserva
  const p2 = grilla(10, 10, 0), l2 = p2.map(() => 0); [[2, 2], [3, 2], [2, 3]].forEach(([x, y]) => l2[y * 10 + x] = 1); [[6, 6], [7, 6], [6, 7], [7, 7]].forEach(([x, y]) => l2[y * 10 + x] = 1);
  const r2 = E.suavizarZonas(p2, l2, 10, { pasadas: 0, minPx: 4 });
  assert.ok([[2, 2], [3, 2], [2, 3]].every(([x, y]) => r2[y * 10 + x] === 0), 'isla de 3 px absorbida');
  assert.ok([[6, 6], [7, 6], [6, 7], [7, 7]].every(([x, y]) => r2[y * 10 + x] === 1), 'bloque de 4 px se conserva');
  // no cruza sectores: dos sectores contiguos, uno todo 0 y otro todo 1 con un píxel 0 pegado al límite
  const p3 = grilla(5, 5, 0).concat(grilla(5, 5, 1, 5)), l3 = p3.map(p => p[2] === 0 ? 0 : 1);
  assert.deepStrictEqual(E.suavizarZonas(p3, l3, 10), l3);
  l3[25 + 2 * 5] = 0; // píxel del sector 1 pegado al sector 0, rodeado de 1 en su sector
  const r3 = E.suavizarZonas(p3, l3, 10); assert.equal(r3[25 + 2 * 5], 1); assert.ok(r3.slice(0, 25).every(v => v === 0));
  // un sector con todo null o de un solo grupo no falla; resumen y bordes
  assert.deepStrictEqual(E.suavizarZonas(p2.slice(0, 3), [null, null, 0], 10), [null, null, 0]);
  const v = limpio.map((l, i) => l ? 0.8 : 0.4), z = E.resumenZonas(pix, limpio, v, 10)[0];
  assert.equal(z.length, 2); assert.equal(z[0].n, 72); assert.ok(Math.abs(z[0].areaHa - 0.72) < 1e-9); assert.ok(Math.abs(z[1].media - 0.8) < 1e-9);
  assert.ok(limpio[pix.findIndex(p => p[0] === z[0].x && p[1] === z[0].y)] === 0 && z[0].x < 60, 'punto interior dentro de su zona');
  const b = E.bordesZonas(pix, limpio, 10); assert.equal(b.length, 12 * 4 + 12); // perímetro 48 + 12 lados de la frontera entre zonas
  console.log('zonas continuas ok');
}
// --- zonas suaves: gauss normalizado, bilineal, umbrales, sieve ---
{
  const w = 6, h = 5, g = new Float32Array(w * h).fill(0.5); g[8] = NaN;
  const o = E.gaussNorm(g, w, h, 1); assert(o.every(v => Math.abs(v - 0.5) < 1e-5), 'gauss normalizado conserva constante y rellena el hueco');
  const iso = new Float32Array(w * h).fill(NaN); iso[14] = 1; const o2 = E.gaussNorm(iso, w, h, 1, 0.15);
  assert(Math.abs(o2[14] - 1) < 1e-6 && isNaN(o2[0]), 'sin dato lejos del píxel real queda NaN');
  const ramp = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) ramp[j * w + i] = i + 10 * j;
  assert(Math.abs(E.bilineal(ramp, w, h, 2.5, 1.25) - 15) < 1e-5, 'bilineal lineal exacta');
  assert(isNaN(E.bilineal(iso, w, h, 0, 0)) && E.bilineal(iso, w, h, 2.4, 2.1) === 1, 'bilineal ignora NaN');
  const f = E.remuestrearBilineal(ramp, w, h, 3, 2, [2, 0, 0, 0, 2, 0]); assert.equal(f[1 * 3 + 2], 4 + 20);
  assert.deepEqual(E.umbralesMedias([0.2, 0.4, 0.8]).map(v => +v.toFixed(2)), [0.3, 0.6]);
  assert.deepEqual([...E.clasificarUmbrales([0.1, 0.35, 0.7, NaN], [0.3, 0.6])], [0, 1, 2, -1]);
  // sieve: una isla de 2 celdas dentro de una clase se absorbe; una región grande se conserva; -1 se respeta
  const W = 20, H = 20, L = new Int8Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) L[j * W + i] = i < 10 ? 0 : 1;
  L[5 * W + 3] = 1; L[5 * W + 4] = 1; L[0] = -1;
  const S = E.sieve(L, W, H, { radio: 0, minCeldas: 5 });
  assert.equal(S[5 * W + 3], 0); assert.equal(S[5 * W + 4], 0); assert.equal(S[10 * W + 15], 1); assert.equal(S[0], -1); assert.equal(L[5 * W + 3], 1, 'no modifica la entrada');
  const M = E.sieve(L, W, H, { radio: 1, minCeldas: 1 }); assert.equal(M[5 * W + 3], 0, 'mayoría quita celdas sueltas');
  const pi = E.puntoInteriorGrilla(S, W, H, 0); assert(pi[0] >= 3 && pi[0] <= 6, 'punto interior lejos del borde');
  console.log('zonas suaves ok');
}
// --- agrupamiento 1D óptimo (ckmeans) y silueta exacta ---
{
  const rnd = (() => { let s = 12345; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();
  // ckmeans = óptimo: compara con fuerza bruta (todas las particiones contiguas) en n pequeño
  const sse = (a, i, j) => { const s = a.slice(i, j), m = s.reduce((p, q) => p + q, 0) / s.length; return s.reduce((p, q) => p + (q - m) ** 2, 0); };
  const brute = (a, k, ini = 0) => { if (k === 1) return sse(a, ini, a.length); let b = Infinity; for (let j = ini + 1; j <= a.length - (k - 1); j++) b = Math.min(b, sse(a, ini, j) + brute(a, k - 1, j)); return b; };
  for (let t = 0; t < 30; t++) {
    const n = 8 + Math.floor(rnd() * 8), a = Array.from({ length: n }, () => Math.round(rnd() * 20) / 10 + (rnd() < 0.4 ? 3 : 0)).sort((p, q) => p - q), ck = E.ckmeans1d(a, 5);
    for (let k = 1; k <= 5; k++) { assert(Math.abs(ck.sse[k] - brute(a, k)) < 1e-9, `ckmeans óptimo k=${k} n=${n}`); const ini = ck.cortes(k); assert.equal(ini.length, k); assert.equal(ini[0], 0); }
  }
  // silueta 1D exacta == referencia O(n²) con todos los puntos
  const sil2 = (v, l) => { const k = Math.max(...l) + 1; let tot = 0; for (let i = 0; i < v.length; i++) { const ds = new Array(k).fill(0), c = new Array(k).fill(0); for (let j = 0; j < v.length; j++) { if (i === j) continue; ds[l[j]] += Math.abs(v[i] - v[j]); c[l[j]]++; } if (!c[l[i]]) continue; const a = ds[l[i]] / c[l[i]]; let b = Infinity; for (let q = 0; q < k; q++) if (q !== l[i] && c[q]) b = Math.min(b, ds[q] / c[q]); tot += Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0; } return tot / v.length; };
  const v = Array.from({ length: 300 }, () => rnd() < 0.5 ? 0.3 + rnd() * 0.1 : rnd() < 0.5 ? 0.6 + rnd() * 0.1 : 0.85 + rnd() * 0.05), lab = v.map(x => x < 0.5 ? 0 : x < 0.78 ? 1 : 2);
  assert(Math.abs(E.silueta1D(v, lab) - sil2(v, lab)) < 1e-9, 'silueta 1D exacta igual a la referencia');
  const lab2 = v.map((x, i) => i % 3); assert(Math.abs(E.silueta1D(v, lab2) - sil2(v, lab2)) < 1e-9, 'silueta 1D con etiquetas no contiguas');
  // clusterAuto: decide k por silueta (no 5 fijo), determinista, y descarta zonas < 5 % de superficie
  const dos = [].concat(Array.from({ length: 200 }, () => 0.3 + rnd() * 0.05), Array.from({ length: 200 }, () => 0.8 + rnd() * 0.05)).map(x => [x]);
  const r1 = E.clusterAuto(dos, { pixelHa: 0.01 }), r2 = E.clusterAuto(dos, { pixelHa: 0.01 });
  assert.equal(r1.k, 2); assert.deepStrictEqual(r1.labels, r2.labels); assert.deepStrictEqual(r1.silScores, r2.silScores); assert(r1.silScores.length === 7 && r1.silScores[0].k === 2 && r1.silScores.at(-1).k === 8, 'curva k=2..8');
  const tres = [].concat(dos.map(x => x[0]), Array.from({ length: 200 }, () => 0.55 + rnd() * 0.03)).map(x => [x]); assert.equal(E.clusterAuto(tres, { pixelHa: 0.01 }).k, 3);
  const raro = dos.map(x => x).concat(Array.from({ length: 10 }, () => [0.05 + rnd() * 0.01])); // 10 de 410 px = 2,4 % → zona descartada
  const rr = E.clusterAuto(raro, { pixelHa: 0.01 }); assert(rr.silScores.find(q => q.k === 3).ok === false, 'k=3 con zona < 5 % no es válido'); assert.equal(rr.k, 2);
  const chica = E.clusterAuto(dos.slice(0, 30).concat(dos.slice(-30)), { pixelHa: 0.001 }); assert(chica.homogeneo && chica.k === 1, 'sector < 0,05 ha por zona → k = 1');
  assert.equal(E.clusterAuto(dos, { kFijo: 4, pixelHa: 0.01 }).k, 4); assert.equal(E.clusterAuto(dos, { kFijo: 4, pixelHa: 0.01 }).kAuto, 2);
  assert.equal(E.clusterAuto(dos.map(() => [0.5]), {}).k, 1);
  // se agrupa sobre X pero las medias salen de los valores originales
  const orig = dos.map(x => x[0] + 0.1), ro = E.clusterAuto(dos, { pixelHa: 0.01, valsOrig: orig }); assert(Math.abs(ro.clusters[0].media - (r1.clusters[0].media + 0.1)) < 1e-9);
  // multivariable determinista
  const mv = dos.map((x, i) => [x[0], i % 7 / 10]), m1 = E.clusterAuto(mv, { kMax: 5, muestraSil: 3000 }), m2 = E.clusterAuto(mv, { kMax: 5, muestraSil: 3000 }); assert.deepStrictEqual(m1.labels, m2.labels);
  // suavizado por píxel conserva constantes y no mezcla sectores
  const xs = [], ys = [], gs = [], vs = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { xs.push(i * 10); ys.push(j * 10); gs.push(0); vs.push(0.2); xs.push(i * 10); ys.push(j * 10 + 100); gs.push(1); vs.push(0.9); }
  const sm = E.suavizarPix(xs, ys, gs, vs, 10, 1); assert(sm.every((q, i) => Math.abs(q - vs[i]) < 1e-5), 'suavizado no mezcla sectores');
  console.log('ckmeans / silueta exacta ok');
}

// ================= v2.4: auditoría de la silueta 1D, selección de k y funciones nuevas =================
{
  const mul = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // referencias O(n²): silueta (Rousseeuw: grupo de 1 punto → 0; a = b = 0 → 0) y k-medias 1D óptimo por programación dinámica O(n²k)
  const silRef = (v, l) => { const n = v.length, k = Math.max(...l) + 1, cnt = new Array(k).fill(0); l.forEach(x => cnt[x]++); let tot = 0;
    for (let i = 0; i < n; i++) { if (cnt[l[i]] === 1) continue; const ds = new Array(k).fill(0); for (let j = 0; j < n; j++) if (j !== i) ds[l[j]] += Math.abs(v[i] - v[j]);
      const a = ds[l[i]] / (cnt[l[i]] - 1); let b = Infinity; for (let c = 0; c < k; c++) if (c !== l[i] && cnt[c]) b = Math.min(b, ds[c] / cnt[c]); const m = Math.max(a, b); tot += m > 1e-15 && isFinite(b) ? (b - a) / m : 0; }
    return tot / n; };
  const sseRef = (x, kMax) => { const n = x.length, P = [0], Q = [0]; x.forEach((v, i) => { P.push(P[i] + v); Q.push(Q[i] + v * v); }); const c = (j, i) => { const m = i - j, s = P[i] - P[j]; return Q[i] - Q[j] - s * s / m; };
    let prev = Array.from({ length: n + 1 }, (_, i) => i ? c(0, i) : Infinity); const out = [null, prev[n]];
    for (let m = 2; m <= Math.min(kMax, n); m++) { const cur = new Array(n + 1).fill(Infinity); for (let i = m; i <= n; i++) for (let j = m - 1; j < i; j++) cur[i] = Math.min(cur[i], prev[j] + c(j, i)); out[m] = cur[n]; prev = cur; } return out; };
  const etiq = (ck, n, k) => { const ini = ck.cortes(k), ls = new Int32Array(n); ini.forEach((j, c) => { const f = c + 1 < k ? ini[c + 1] : n; for (let q = j; q < f; q++) ls[q] = c; }); return ls; };
  let casos = 0;
  for (let seed = 1; seed <= 8; seed++) for (const n of [50, 97, 180, 260, 400]) for (const empates of [false, true]) {
    const R = mul(seed * 7919 + n), v = Array.from({ length: n }, () => { const c = R(); let x = c < 0.4 ? 0.25 + R() * 0.12 : c < 0.75 ? 0.5 + R() * 0.1 : 0.78 + R() * 0.08; return empates ? Math.round(x * 40) / 40 : x; });
    const xs = Float64Array.from(v.slice().sort((a, b) => a - b)), kMax = 8, ck = E.ckmeans1d(xs, kMax), ref = sseRef(Array.from(xs), kMax), dist = new Set(v).size;
    const cl = E.clusterAuto(v.map(x => [x]), { kMax, pixelHa: 0.01 }); let mejor = null;
    for (let k = 2; k <= Math.min(kMax, dist); k++) {
      assert(Math.abs(ck.sse[k] - ref[k]) < 1e-8 * Math.max(1, ref[k]) + 1e-9, `ckmeans no es óptimo (semilla ${seed}, n=${n}, k=${k})`);
      const ls = etiq(ck, n, k); for (let q = 1; q < n; q++) if (xs[q] === xs[q - 1]) assert.equal(ls[q], ls[q - 1], 'un empate quedó repartido entre dos grupos');
      const sr = silRef(xs, Array.from(ls)), s1 = E.silueta1D(xs, ls); assert(Math.abs(s1 - sr) < 1e-9, `silueta exacta ≠ referencia O(n²) (semilla ${seed}, n=${n}, k=${k}): ${s1} vs ${sr}`);
      const q = cl.silScores.find(o => o.k === k); assert(q && Math.abs(q.s - sr) < 1e-9, 'silScores de clusterAuto ≠ referencia');
      const cnt = new Array(k).fill(0); ls.forEach(l => cnt[l]++); const ok = cnt.every(c => c / n >= 0.05 && c * 0.01 >= 0.05); assert.equal(q.ok, ok, 'regla de superficie mínima');
      if (ok && (!mejor || sr > mejor.s + 1e-12)) mejor = { k, s: sr }; casos++;
    }
    assert.equal(cl.kAuto, mejor ? mejor.k : 1, `k elegido ≠ máximo de silueta entre los k válidos (semilla ${seed}, n=${n}, empates=${empates})`);
    if (mejor) assert(Math.abs(cl.silAuto - mejor.s) < 1e-9);
  }
  console.log('auditoría silueta: ' + casos + ' (semilla, n, k) comparados con referencia O(n²) ok');
  // casos límite de la silueta (Rousseeuw)
  assert.equal(E.silueta1D([0.1, 0.2, 0.9, 0.95, 0.5], [0, 0, 1, 1, 2]), (() => { const s = silRef([0.1, 0.2, 0.9, 0.95, 0.5], [0, 0, 1, 1, 2]); return s; })(), 'grupo de un punto cuenta como 0 en el promedio');
  assert.equal(E.silueta1D([0.3, 0.3, 0.3, 0.3], [0, 0, 1, 1]), 0, 'valores idénticos → 0');
  assert.equal(E.silueta1D([0.1, 0.9], [0, 1]), 0, 'dos grupos de un punto → 0');
  assert.equal(E.silueta1D([1, 2, 3], [0, 0, 0]), 0, 'un solo grupo → 0');
  assert(Math.abs(E.silueta1D([0.1, 0.2, NaN, 0.9, 0.95], [0, 0, 0, 1, 1]) - silRef([0.1, 0.2, 0.9, 0.95], [0, 0, 1, 1])) < 1e-12, 'NaN se ignora');
  assert(Math.abs(E.silueta1D([1e6 + 0.1, 1e6 + 0.2, 1e6 + 0.9, 1e6 + 0.95], [0, 0, 1, 1]) - silRef([0.1, 0.2, 0.9, 0.95], [0, 0, 1, 1])) < 1e-6, 'estable con valores grandes');
  const conNaN = E.clusterAuto([[0.3], [0.31], [NaN], [0.8], [0.82], [0.29], [0.81], [0.3]], { pixelHa: 0.5, minHa: 0 }); assert.equal(conNaN.labels[2], -1); assert.equal(conNaN.k, 2);
  assert.equal(E.clusterAuto([[1], [1], [1], [1], [1]], {}).k, 1); assert.equal(E.clusterAuto([[1], [2]], {}).k, 1);
  // multivariable: grupo de un punto → 0 y muestra estratificada determinista
  const Xm = Array.from({ length: 40 }, (_, i) => [i < 20 ? 0 : 5, i % 3]).concat([[50, 50]]), lm = Xm.map((_, i) => i < 20 ? 0 : i < 40 ? 1 : 2);
  assert(isFinite(E.silhouette(Xm, lm)) && E.silhouette(Xm, lm) > 0);
  const big = Array.from({ length: 4000 }, (_, i) => [i % 2 ? 0 : 9, (i * 7) % 11]), lb = big.map((_, i) => i % 2); assert.equal(E.silhouette(big, lb, 3000), E.silhouette(big, lb, 3000));
  console.log('silueta: casos límite ok');
}
{ // margen interior
  const cuad = [[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]];
  assert(Math.abs(E.distBorde(50, 50, cuad) - 50) < 1e-9 && Math.abs(E.distBorde(3, 40, cuad) - 3) < 1e-9 && Math.abs(E.distSegmento(5, 5, 0, 0, 10, 0) - 5) < 1e-9 && Math.abs(E.distSegmento(-3, 4, 0, 0, 10, 0) - 5) < 1e-9);
  const c = []; for (let x = 5; x < 100; x += 10) for (let y = 5; y < 100; y += 10) c.push({ x, y, d: E.distBorde(x, y, cuad) });
  const f5 = E.filtrarMargen(c, 5, 10); assert.equal(f5.sel.length, 100, 'un centro a exactamente B m del borde se conserva (d ≥ B)'); assert.equal(f5.B, 5);
  const f10 = E.filtrarMargen(c, 10, 10); assert.equal(f10.sel.length, 64); assert.equal(f10.excluidos, 36); assert(f10.sel.every(q => q.d >= 10) && f10.B === 10 && !f10.sinMargen);
  const f0 = E.filtrarMargen(c, 0, 10); assert.equal(f0.sel.length, 100); assert.equal(f0.B, 0); assert(!f0.sinMargen);
  const fg = E.filtrarMargen(c, 45, 10); assert.equal(fg.sel.length, 100); assert(fg.sinMargen && fg.B === 0 && fg.Bpedido === 45, 'con < 10 píxeles se usa sin margen y se avisa');
  console.log('margen interior ok');
}
{ // dilatación de nubes
  const w = 7, h = 7, m = new Uint8Array(w * h); m[3 * w + 3] = 1;
  assert.equal(E.dilatarMascara(m, w, h, 0).reduce((a, b) => a + b), 1); assert.equal(E.dilatarMascara(m, w, h, 1).reduce((a, b) => a + b), 9); assert.equal(E.dilatarMascara(m, w, h, 2).reduce((a, b) => a + b), 25); assert.equal(E.dilatarMascara(m, w, h, 5).reduce((a, b) => a + b), 25, 'máximo 2');
  const e = new Uint8Array(w * h); e[0] = 1; assert.equal(E.dilatarMascara(e, w, h, 1).reduce((a, b) => a + b), 4, 'borde de la ventana');
  assert.equal(E.pctNubes([4, 4, 3, null, 8], [0, 1, 3, 8, 9, 10, 11]), 60); assert.equal(E.pctNubes([], [3]), null);
  console.log('dilatación de nubes ok');
}
{ // apilado de temporada y zonas de temporada
  const res = 10, mk = (f, off, ff) => { const x = [], y = [], v = []; for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) { if (f === 'B' && i === 3 && j === 3) continue; x.push(i * res + 5 + off); y.push(j * res + 5); v.push(ff(i, j)); } return { fecha: f, x, y, v }; };
  const a = mk('A', 0, (i, j) => i < 10 ? 0.4 : 0.7), b = mk('B', 0.2, (i, j) => (i < 10 ? 0.5 : 0.8) + 0.001 * j), c = mk('C', 0, (i, j) => i < 10 ? 0.3 : 0.6);
  const ap = E.apilarTemporada([a, b, c], res); assert.equal(ap.n, 399, 'solo píxeles presentes en todas las fechas'); assert.equal(ap.X[0].length, 3);
  for (let t = 0; t < 3; t++) { const col = ap.X.map(r => r[t]); assert(Math.abs(E.mean(col)) < 1e-9 && Math.abs(E.sd(col) - 1) < 1e-9, 'z-score por fecha'); }
  const zt = E.zonasTemporada(ap, { kMax: 5, pixelHa: 0.01, minHa: 0 }), zt2 = E.zonasTemporada(ap, { kMax: 5, pixelHa: 0.01, minHa: 0 });
  assert.equal(zt.k, 2); assert.deepStrictEqual(zt.labels, zt2.labels); assert(zt.silueta > 0.8); assert(zt.clusters[0].media < zt.clusters[1].media, 'zona 1 = menor valor medio');
  assert(ap.x.every((x, i) => zt.labels[i] === (x < 100 ? 0 : 1)), 'las zonas siguen el patrón estable');
  assert.equal(E.apilarTemporada([a, { fecha: 'Z', x: [5000], y: [5000], v: [1] }], res).n, 0, 'sin píxeles comunes');
  console.log('temporada ok');
}
{ // diferencia
  const fa = Float32Array.from([0.5, 0.5, 0.5, 0.5, NaN, 0.5]), fb = Float32Array.from([0.4, 0.7, 0.52, 0.44, 0.5, NaN]), d = E.diferenciaCampos(fa, fb, 0.05);
  assert.equal(d.n, 4); assert.equal(d.pctBaja, 50); assert.equal(d.pctSube, 25); assert.equal(d.pctIgual, 25); assert(Math.abs(d.diff[0] + 0.1) < 1e-6 && isNaN(d.diff[4]));
  assert.deepStrictEqual(E.rampaDivergente(0), [255, 255, 255]); assert.deepStrictEqual(E.rampaDivergente(-1), [215, 38, 43]); assert.deepStrictEqual(E.rampaDivergente(1), [27, 138, 75]); assert.deepStrictEqual(E.rampaDivergente(-5), [215, 38, 43]);
  console.log('diferencia ok');
}
{ // puntos de muestreo
  const px = [], py = [], lab = [], v = []; for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) { px.push(i * 10 + 5); py.push(j * 10 + 5); lab.push(i < 6 ? 0 : 1); v.push(i < 6 ? 0.4 + 0.01 * ((i * 7 + j * 3) % 5) : 0.7 + 0.01 * ((i + j) % 4)); }
  const mean0 = E.mean(v.filter((_, k) => lab[k] === 0)), pts = E.puntosMuestreo(px, py, lab, v, 10, { n: 3 });
  assert.equal(pts.filter(p => p.zona === 0).length, 3); assert.equal(pts.filter(p => p.zona === 1).length, 3);
  pts.forEach(p => { assert(p.interior); const i = p.i, ci = Math.round((px[i] - 5) / 10), cj = Math.round((py[i] - 5) / 10); assert(cj >= 1 && cj <= 10 && ci >= 1 && ci <= 10 && !(ci === 5 || ci === 6), 'a ≥ 1 píxel del borde de zona y de sector'); });
  const z0 = pts.filter(p => p.zona === 0); z0.forEach(p => assert(Math.abs(p.valor - mean0) <= 0.03)); assert(z0[0].valor !== undefined && Math.abs(z0[0].valor - mean0) <= Math.abs(z0[1].valor - mean0) + 1e-12, 'ordenados por cercanía a la media');
  for (let a = 0; a < z0.length; a++) for (let b = a + 1; b < z0.length; b++) assert(Math.hypot(z0[a].x - z0[b].x, z0[a].y - z0[b].y) >= 20 - 1e-9, 'separación ≥ 2 píxeles');
  const chica = E.puntosMuestreo([5, 15], [5, 5], [0, 0], [0.5, 0.52], 10, { n: 2 }); assert.equal(chica.length, 1); assert(!chica[0].interior, 'zona sin interior → punto más interior, marcado');
  assert.equal(E.puntosMuestreo(px, py, lab.map(() => null), v, 10).length, 0);
  console.log('muestreo ok');
}
{ // vectorización: área ≈ suma de celdas, huecos, contornos cerrados, Douglas–Peucker
  const mul = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (const seed of [1, 2, 3]) {
    const W = 120, H = 90, R = mul(seed), L = new Int32Array(W * H).fill(-1), bl = Array.from({ length: 5 }, () => [R() * W, R() * H, 8 + R() * 25]);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const dx = i - W / 2, dy = j - H / 2; if (dx * dx / 3600 + dy * dy / 1600 > 1) continue; let s = 0, b = -1, bd = 1e9; bl.forEach(([x, y, r], q) => { const d = Math.hypot(i - x, j - y) / r; if (d < bd) { bd = d; b = q; } }); L[j * W + i] = b % 3 + (bd < 0.25 ? 3 : 0); }
    const v = E.vectorizarZonas(L, W, H, {}), vs = E.vectorizarZonas(L, W, H, { tol: 1 });
    Object.keys(v).forEach(c => { const cel = Array.from(L).filter(q => q === +c).length, ar = polis => polis.reduce((a, p) => a + Math.abs(E.areaAnillo(p.ext)) - p.holes.reduce((s, h) => s + Math.abs(E.areaAnillo(h)), 0), 0), a0 = ar(v[c]), a1 = ar(vs[c]);
      assert(Math.abs(a0 - cel) / cel < 0.05, `área vectorizada ${a0} vs ${cel} celdas (clase ${c})`); if (cel >= 300) assert(Math.abs(a1 - cel) / cel < 0.05, `área simplificada ${a1} vs ${cel}`);
      assert(vs[c].reduce((n, p) => n + p.ext.length, 0) < v[c].reduce((n, p) => n + p.ext.length, 0), 'Douglas–Peucker reduce vértices'); });
    const total = Object.keys(v).reduce((a, c) => a + v[c].reduce((s, p) => s + Math.abs(E.areaAnillo(p.ext)) - p.holes.reduce((q, h) => q + Math.abs(E.areaAnillo(h)), 0), 0), 0), celdas = Array.from(L).filter(q => q >= 0).length; assert(Math.abs(total - celdas) / celdas < 0.05);
  }
  const L = new Int32Array(100).fill(-1); for (let j = 2; j < 8; j++) for (let i = 2; i < 8; i++) L[j * 10 + i] = (i >= 4 && i < 6 && j >= 4 && j < 6) ? 1 : 0;
  const v = E.vectorizarZonas(L, 10, 10, {}); assert.equal(v[0].length, 1); assert.equal(v[0][0].holes.length, 1, 'zona con isla → hueco'); assert.equal(v[1][0].holes.length, 0);
  assert(Math.abs(E.areaAnillo([[0, 0], [10, 0], [10, 10], [0, 10]])) === 100); assert.equal(E.simplificarDP([[0, 0], [5, 0.1], [10, 0], [10, 10], [5, 10.1], [0, 10]], 0.5).length, 4);
  console.log('vectorización ok');
}
{ // lámina por zona y media por zona
  const r = E.laminaZona({ eto: 5, kc: 0.8, pct: 100, pefSem: 0, ef: 0.8, pp: 2, lamMax: 8, minR: 1, maxR: 7 }); assert(Math.abs(r.etc - 4) < 1e-9 && Math.abs(r.netaSem - 28) < 1e-9 && Math.abs(r.brutaSem - 35) < 1e-9 && Math.abs(r.horasSem - 17.5) < 1e-9 && r.riegos === 5 && Math.abs(r.tRiego - 3.5) < 1e-9);
  assert.equal(E.laminaZona({ eto: 5, kc: 0.8, pct: 100, pefSem: 40, ef: 0.8, pp: 2 }).riegos, 0, 'lluvia cubre la demanda'); assert.equal(E.laminaZona({ eto: null, kc: 1 }).brutaSem, null); assert.equal(E.laminaZona({ eto: 3, kc: 1, ef: 0, pp: 2 }).brutaSem, null);
  const zd = new Map([[E.claveCelda(5, 5, 10), 0], [E.claveCelda(15, 5, 10), 1]]), mz = E.mediasPorZona(zd, 10, [5, 15, 25, 6], [5, 5, 5, 6], [0.4, 0.8, 0.9, 0.6]); assert.equal(mz[0].n, 2); assert(Math.abs(mz[0].media - 0.5) < 1e-9 && mz[1].media === 0.8 && !mz[2]);
  console.log('lámina por zona ok');
}
{ // exportadores
  const X = require('../js/exportar.js'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
  const items = [{ polis: [{ ext: [[-70.1, -30.1], [-70.1, -30.0], [-70.0, -30.0], [-70.0, -30.1]], holes: [[[-70.07, -30.07], [-70.05, -30.07], [-70.05, -30.05], [-70.07, -30.05]]] }], props: { sector: 'Sec é1', zona: 1, media: 0.61, min: 0.5, max: 0.7, ha: 12.3, kc: 0.56, fecha: '2026-11-20', k: 2, silueta: 0.7, color: '#d7262b' } },
    { polis: [{ ext: [[-70.0, -30.1], [-69.9, -30.1], [-69.9, -30.0]] }, { ext: [[-69.8, -30.1], [-69.7, -30.1], [-69.7, -30.0]] }], props: { sector: 'Sec é1', zona: 2, media: 0.8, min: 0.7, max: 0.9, ha: 5, kc: 0.76, fecha: '2026-11-20', k: 2, silueta: 0.7, color: '#1b8a4b' } }];
  const gj = X.geojson(items), val = X.validarGeoJSON(gj); assert(val.ok, val.errores.join(';')); assert.equal(gj.features[0].geometry.type, 'Polygon'); assert.equal(gj.features[1].geometry.type, 'MultiPolygon');
  JSON.parse(JSON.stringify(gj)); gj.features.forEach(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).forEach(p => p.forEach((r, i) => { assert.deepStrictEqual(r[0], r[r.length - 1]); }))); 
  const mal = JSON.parse(JSON.stringify(gj)); mal.features[0].geometry.coordinates[0].reverse(); assert(!X.validarGeoJSON(mal).ok, 'detecta exterior horario'); const ab = JSON.parse(JSON.stringify(gj)); ab.features[0].geometry.coordinates[0].pop(); assert(!X.validarGeoJSON(ab).ok, 'detecta anillo abierto');
  const kml = X.kml(items, 'T'); assert(/<Placemark>/.test(kml) && kml.includes('Sec é1') && (kml.match(/<innerBoundaryIs>/g) || []).length === 1 && kml.includes('<MultiGeometry>')); assert(/^<\?xml/.test(kml)); const tk = fs.mkdtempSync(path.join(os.tmpdir(), 'kml-')); fs.writeFileSync(path.join(tk, 'z.kml'), kml); try { cp.execSync('python3 -I -c "import sys,xml.dom.minidom as m; m.parse(sys.argv[1])" ' + path.join(tk, 'z.kml')); } catch (e) { if (e.status === 127) console.log('(sin python3 para validar el KML)'); else assert.fail('KML mal formado'); }

  const gpx = X.gpx([{ lat: -30.1, lon: -70.2, nombre: 'P1 <a>', desc: 'x & y' }]); assert(gpx.includes('lat="-30.1"') && gpx.includes('P1 &lt;a&gt;'));
  assert.equal(X.crc32(new TextEncoder().encode('123456789')), 0xCBF43926, 'CRC32');
  const campos = [{ nombre: 'SECTOR', tipo: 'C', largo: 20 }, { nombre: 'ZONA', tipo: 'N', largo: 3 }, { nombre: 'MEDIA', tipo: 'N', largo: 10, dec: 4 }];
  const sh = X.shapefile(items.map(it => ({ polis: it.polis, props: { SECTOR: it.props.sector, ZONA: it.props.zona, MEDIA: it.props.media } })), campos, 'zonas');
  const dv = new DataView(sh.shp.buffer); assert.equal(dv.getInt32(0), 9994); assert.equal(dv.getInt32(24) * 2, sh.shp.length); assert.equal(dv.getInt32(32, true), 5); assert.equal(new DataView(sh.shx.buffer).getInt32(24) * 2, sh.shx.length); assert.equal(sh.shx.length, 100 + 16);
  assert.equal(new DataView(sh.dbf.buffer).getUint32(4, true), 2);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shp-')); fs.writeFileSync(path.join(tmp, 'z.zip'), sh.zip);
  try { const salida = cp.execSync(`cd ${tmp} && python3 -I -c "import zipfile,sys;z=zipfile.ZipFile('z.zip');assert z.testzip() is None;print(sorted(z.namelist()))"`).toString(); assert(salida.includes('zonas.shp') && salida.includes('zonas.prj'));
    const py = `import zipfile,io,sys\ntry:\n import shapefile\nexcept ImportError:\n print('SIN_PYSHP'); sys.exit(0)\nz=zipfile.ZipFile('z.zip')\nr=shapefile.Reader(shp=io.BytesIO(z.read('zonas.shp')),shx=io.BytesIO(z.read('zonas.shx')),dbf=io.BytesIO(z.read('zonas.dbf')))\nprint(len(r), r.shapeType, [s.points[0] for s in r.shapes()][:1], r.records()[0][:], len(r.shape(1).parts))`;
    fs.writeFileSync(path.join(tmp, 'r.py'), py); const o = cp.execSync(`cd ${tmp} && python3 -I r.py`).toString(); if (o.includes('SIN_PYSHP')) console.log('(pyshp no instalado: shapefile validado por estructura y zip con python)'); else { assert(o.startsWith('2 5 '), o); assert(o.includes('Sec é1') && o.endsWith('2\n'), o); console.log('shapefile leído con pyshp:', o.trim()); }
  } catch (e) { if (/zipfile|python3/.test(String(e.message)) && !/AssertionError/.test(e.name)) console.log('(sin python3 para validar el zip)'); else throw e; }
  console.log('exportadores ok');
}
