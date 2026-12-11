// v2.19 · «Si el agua no alcanza» con programación lineal: modelo verificado por fuerza bruta (rejilla exhaustiva con simulación independiente del tranque),
// pérdida FAO-33 por etapas, precios sombra por diferencias finitas, factibilidad, tiempo de resolución y comparación con «Prioridad» en la finca de ejemplo.
const assert = require('assert'), E = require('../js/engine.js'); require('../js/calc213.js');
const S = require('../js/state.js'), LP = require('../js/lp.js'), LPR = require('../js/lpriego.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= (t ?? 1e-6) * (1 + Math.abs(b)), `${m || ''} ${a} ≠ ${b}`);

/* ---------- 1) fuerza bruta: 2 sectores × 3 semanas, tranque, mínimo RDC/RDS y mínimo de semanas apagado ---------- */
function mini(K, canal, vini) {
  const mk = (id, dm, ky, val, fmin) => ({ id, nombre: id, variedad: 'X', area: 1, pp: 1, hk: 0.1, prodKg: val, precio: 1, peso: 1, dm, etapa: ['S1', 'S2', 'S3'], ky, fmin });
  return { S: 2, T: 3, semanas: [{ label: 'S1' }, { label: 'S2' }, { label: 'S3' }], sec: [mk('A', [20, 20, 10], [0.4, 0.8, 0.4], 100, [0.5, 0.5, 0.5]), mk('B', [10, 20, 20], [0.4, 0.8, 0.4], 70, [0.5, 0.5, 0.5])],
    canal, evap: [0, 0, 0], pozoPot: [0, 0, 0], pozoMax: Infinity, pozoCostoM3: 0, vmax: 15, vini, capH: null, minApagado: K, modo: 'valor' };
}
function brute(inp) {
  const S = inp.S, T = inp.T, niveles = (d, f) => { const v = [0]; for (let x = f * d; x <= d + 1e-9; x += 5) v.push(x); return v; };
  const listas = []; inp.sec.forEach(s => s.dm.forEach((d, t) => listas.push(niveles(d, s.fmin[t])))); let mejor = Infinity, mejorX = null;
  const x = inp.sec.map(() => Array(T).fill(0));
  (function rec(i) {
    if (i === S * T) {
      if (!LPR.factible(inp, x, [0, 0, 0], 1e-9)) return;
      // mínimo de semanas apagado (solo en el interior de la temporada)
      if (inp.minApagado > 1) for (let k = 0; k < S; k++) { const on = x[k].map(v => v > 1e-9); for (let a = 1; a < T; a++) if (on[a - 1] && !on[a]) { let b = a; while (b + 1 < T && !on[b + 1]) b++; if (b + 1 < T && b - a + 1 < inp.minApagado) return; } }
      let p = 0; inp.sec.forEach((s, k) => { const tot = s.dm.reduce((q, v) => q + v, 0); for (let t = 0; t < T; t++) p += s.prodKg * s.precio * s.ky[t] * (s.dm[t] - x[k][t]) / tot; });
      if (p < mejor - 1e-9) { mejor = p; mejorX = x.map(r => r.slice()); }
      return;
    }
    const k = Math.floor(i / T), t = i % T; for (const v of listas[i]) { x[k][t] = v; rec(i + 1); } x[k][t] = 0;
  })(0);
  return { p: mejor, x: mejorX };
}
let nb = 0;
for (const [K, canal, vini] of [[1, [15, 15, 15], 0], [1, [30, 10, 5], 10], [1, [10, 5, 30], 15], [2, [25, 5, 20], 5], [2, [15, 10, 10], 15], [3, [20, 0, 35], 0], [1, [40, 40, 40], 0], [1, [5, 5, 5], 0]]) {
  const inp = mini(K, canal, vini), ref = brute(inp), r = LPR.resolver(inp, { msMax: 4000 });
  assert.strictEqual(r.estado, 'optimo', 'estado ' + r.estado);
  near(r.perdida.valor, ref.p, 1e-7, `K=${K} canal=${canal} vini=${vini}: LP ${r.perdida.valor} vs fuerza bruta ${ref.p}`);
  assert.ok(LPR.factible(inp, r.x, r.pozo, 1e-6), 'el plan del LP es factible según la simulación independiente'); nb++;
}
console.log(nb + ' casos pequeños: el óptimo del LP coincide con la fuerza bruta (incluye mínimo RDC/RDS y apagado mínimo)');

/* ---------- 2) pozo con costo: bombear solo si el agua vale más que la energía; tope de temporada ---------- */
{
  const inp = mini(1, [10, 10, 10], 0); inp.pozoPot = [10, 10, 10]; inp.pozoMax = 12;
  inp.pozoCostoM3 = 1e9; let r = LPR.resolver(inp); near(r.pozo.reduce((a, b) => a + b, 0), 0, 1e-9, 'sin pozo si cuesta más que el agua');
  inp.pozoCostoM3 = 0.5; r = LPR.resolver(inp); near(r.pozo.reduce((a, b) => a + b, 0), 12, 1e-9, 'pozo hasta el tope de temporada'); assert.ok(r.perdida.clp > 0 || r.perdida.valor > 0);
}
/* ---------- 3) finca de ejemplo ---------- */
const P = S.demo(), KG = { Chardonnay: 12000, 'Pinot Noir': 8500, Malbec: 10500 }, PRECIO = { Chardonnay: 450, 'Pinot Noir': 650, Malbec: 520 };
P.sectores.forEach(s => { s.rend213 = { kgHa: KG[s.variedad], hist: [] }; });
function escenario(acciones, extra) {
  const P2 = JSON.parse(JSON.stringify(P)); P2.oferta.acciones = acciones; P2.oferta.turnos = {}; const Q = S.paraMotor(P2), R = E.calcular(Q), D = E.demandaMetodos(Q, R.clima, 'completo').find(m => m.m === 'tabla').D;
  return { P2, Q, R, D, cfg: { precio: PRECIO, ky: {}, valor: {}, piso: 35 } };
}
const resumenes = [];
for (const acc of [30, 15, 8]) {
  const sc = escenario(acc), c = LPR.comparar(sc.Q, sc.R, sc.D, sc.cfg, {});
  assert.ok(c.lp.estado === 'optimo', 'LP óptimo con ' + acc + ' acciones'); assert.ok(c.lp.ms < 2000, 'tiempo ' + c.lp.ms);
  assert.strictEqual(c.inp.S, 12); assert.ok(c.inp.T >= 40);
  assert.ok(LPR.factible(c.inp, c.lp.x, c.lp.pozo, 1e-6), 'plan LP factible');
  // el plan nunca pide más que la demanda ni menos que el mínimo cuando está encendido
  c.inp.sec.forEach((s, k) => c.lp.x[k].forEach((v, t) => { assert.ok(v <= s.dm[t] + 1e-6); if (v > 1e-6) assert.ok(v >= s.fmin[t] * s.dm[t] - 1e-5, 'mínimo RDC/RDS'); }));
  // la pérdida del modelo es la FAO-33 por etapas de la plataforma (E.perdidaFAO33)
  c.inp.sec.forEach((s, k) => { const es = {}; s.dm.forEach((d, t) => { const e = s.etapa[t]; es[e] = es[e] || { etc: 0, eta: 0 }; es[e].etc += d; es[e].eta += c.lp.x[k][t]; }); near(E.perdidaFAO33(es, {}).perdida, c.lp.perdida.porSector[k].frac, 1e-9, 'FAO-33 ' + s.nombre); });
  const tot = r => r.perdida.clp + r.energiaClp;
  resumenes.push({ acc, lp: tot(c.lp), prio: tot(c.prio), ms: c.lp.ms, apagLP: c.lp.sectoresApagados, semApag: c.lp.semanasApagadas, apagPrio: c.prio.sectoresApagados, falta: c.prio.falta });
  // con la misma física y sin mínimos, el óptimo no puede ser peor que «Prioridad»
  const c0 = LPR.comparar(sc.Q, sc.R, sc.D, sc.cfg, { piso: 'ninguno' });
  assert.ok(tot(c0.lp) <= tot(c0.prio) + 1, `LP ${tot(c0.lp)} ≤ Prioridad ${tot(c0.prio)} (${acc} acciones)`);
  assert.ok(LPR.explicar(c.inp, c.lp, c.prio).length >= 3);
}
console.log(JSON.stringify(resumenes));
/* ---------- 4) precios sombra = derivada del objetivo respecto del agua disponible esa semana (diferencias finitas) ---------- */
{
  const sc = escenario(15), inp = LPR.desdeProyecto(sc.Q, sc.R, sc.D, sc.cfg, { piso: 'ninguno' }), r0 = LPR.resolver(inp), h = 1;
  let ok = 0, n = 0; [3, 10, 18, 25, 30, 35].forEach(t => { const i2 = JSON.parse(JSON.stringify(inp)); i2.canal[t] += h; const r1 = LPR.resolver(i2), fd = (r0.objetivo - r1.objetivo) / h; n++; if (Math.abs(fd - r0.lam[t]) <= 0.02 * (1 + Math.abs(fd))) ok++; });
  assert.ok(ok >= n - 1, `precios sombra coherentes con diferencias finitas (${ok}/${n})`); console.log(`precios sombra: ${ok}/${n} semanas coinciden con la diferencia finita`);
}
/* ---------- 5) sin precios: se minimiza el déficit ponderado; mínimo de apagado; tiempo ---------- */
{
  const sc = escenario(12), c = LPR.comparar(sc.Q, sc.R, sc.D, sc.cfg, { modo: 'deficit' }); assert.strictEqual(c.inp.unidad, 'rel'); assert.ok(c.lp.estado === 'optimo' && LPR.factible(c.inp, c.lp.x, c.lp.pozo, 1e-6));
  const t0 = Date.now(), k3 = LPR.comparar(sc.Q, sc.R, sc.D, sc.cfg, { minApagado: 3 }); assert.ok(Date.now() - t0 < 2500, 'tiempo con apagado mínimo: ' + (Date.now() - t0));
  k3.inp.sec.forEach((s, k) => { const on = k3.lp.x[k].map((v, t) => v > 1e-6); const ts = on.map((v, t) => s.dm[t] > 1e-6 ? t : -1).filter(t => t >= 0); for (let a = 1; a < ts.length; a++) if (on[ts[a - 1]] && !on[ts[a]]) { let b = a; while (b + 1 < ts.length && !on[ts[b + 1]]) b++; if (b + 1 < ts.length) assert.ok(b - a + 1 >= 3, 'apagado de al menos 3 semanas: ' + s.nombre + ' S' + ts[a]); } });
  console.log('apagado mínimo 3 semanas:', k3.lp.estado, Math.round(k3.lp.ms) + ' ms', 'heurística:', k3.lp.heuristica, 'brecha', (k3.lp.gap * 100).toFixed(2) + ' %');
}
console.log('lpriego.test.js ok');
