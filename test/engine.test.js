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
