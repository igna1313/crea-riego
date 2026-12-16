/* =====================================================================
   Water Budget · v2.19 · Solver propio de programación lineal y entera mixta (sin DOM ni librerías; navegador y Node)
   · Símplex DUAL con variables acotadas (tableau denso). Parte de la base de holguras; cada variable no básica se ubica en la cota que
     deja el punto «dual factible» (costo < 0 → cota superior), y el símplex dual elimina las infactibilidades primales.
   · Ramificación y acotamiento (branch-and-bound) en profundidad con ARRANQUE EN CALIENTE: al ramificar solo cambian cotas, así que el
     tableau del padre se copia y se re-resuelve con unas pocas iteraciones duales.
   · Variables SEMICONTINUAS (x = 0  ó  lo ≤ x ≤ ub): se ramifican sin variables binarias adicionales (apagado / mínimo de riego).
   · Variables enteras (binarias) opcionales. Límite de tiempo: si se agota, devuelve la mejor solución entera encontrada o, si no hay
     ninguna, la heurística de «inmersión» (fija a 0 lo semicontinuo infactible y redondea lo entero, y re-resuelve el LP).
   Modelo (minimizar c·x):
     { n, c[n], lb[n], ub[n] (Infinity permitido salvo con costo < 0 → se acota en 1e9),
       filas: [{ i:[índices], v:[coeficientes], t:'<'|'>'|'=', b }],
       sc: [{ j, lo }]   // x_j = 0 ó x_j ≥ lo
       ent: [j] }        // x_j entero
   Ramificación personalizada (opcional, opts.ramificar(x) → null | { hijos:[[{j,lb,ub},…],…], buceo:índice }): permite restricciones lógicas
   (p. ej. «mínimo de K semanas apagado») sin agrandar el tableau con binarios; cada hijo es un conjunto de cambios de cotas que juntos cubren todo lo factible.
   Resultado: { estado:'optimo'|'infactible'|'limite', x[n], obj, duales[filas] (= ∂obj/∂b de cada fila, con las decisiones enteras fijas),
                cota (mejor cota inferior), nodos, iter, ms, heuristica }
   ===================================================================== */
(function (root) {
  'use strict';
  const BIG = 1e9, PIV = 1e-9;
  const ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function crear(m) {
    const n = m.n, R = m.filas.length, N = n + R;
    const T = new Array(R), lb = new Float64Array(N), ub = new Float64Array(N), d = new Float64Array(N), st = new Uint8Array(N), xv = new Float64Array(N), basis = new Int32Array(R), signo = new Float64Array(R);
    for (let j = 0; j < n; j++) {
      lb[j] = m.lb ? m.lb[j] : 0; ub[j] = m.ub && m.ub[j] != null ? m.ub[j] : Infinity; d[j] = m.c[j] || 0;
      if (d[j] < 0 && !(ub[j] < BIG)) ub[j] = BIG;
      if (d[j] < 0 && ub[j] > lb[j]) { st[j] = 2; xv[j] = ub[j]; } else { st[j] = 1; xv[j] = lb[j]; }
    }
    for (let i = 0; i < R; i++) {
      const f = m.filas[i], row = new Float64Array(N + 1), s = f.t === '>' ? -1 : 1; signo[i] = s;
      for (let k = 0; k < f.i.length; k++) row[f.i[k]] += s * f.v[k];
      row[n + i] = 1; row[N] = s * f.b; T[i] = row;
      lb[n + i] = 0; ub[n + i] = f.t === '=' ? 0 : Infinity; basis[i] = n + i; st[n + i] = 0;
    }
    return { n, R, N, T, lb, ub, d, st, xv, basis, signo, iter: 0 };
  }
  function clonar(S) {
    return { n: S.n, R: S.R, N: S.N, T: S.T.map(r => Float64Array.from(r)), lb: Float64Array.from(S.lb), ub: Float64Array.from(S.ub), d: Float64Array.from(S.d), st: Uint8Array.from(S.st), xv: Float64Array.from(S.xv), basis: Int32Array.from(S.basis), signo: S.signo, iter: S.iter };
  }
  /** valores de las variables básicas a partir de las no básicas */
  function calcularBasicas(S) {
    const { R, N, T, st, xv, basis } = S, nz = [];
    for (let j = 0; j < N; j++) if (st[j] !== 0 && xv[j] !== 0) nz.push(j);
    for (let i = 0; i < R; i++) { const row = T[i]; let v = row[N]; for (let k = 0; k < nz.length; k++) v -= row[nz[k]] * xv[nz[k]]; xv[basis[i]] = v; }
  }
  function pivotear(S, r, q) {
    const { R, N, T, d } = S, row = T[r], p = row[q], nz = [];
    for (let j = 0; j <= N; j++) { if (row[j] !== 0) { row[j] /= p; if (j < N && Math.abs(row[j]) < 1e-13) row[j] = 0; if (row[j] !== 0 || j === N) nz.push(j); } }
    row[q] = 1;
    for (let i = 0; i < R; i++) {
      if (i === r) continue; const ri = T[i], f = ri[q]; if (f === 0) continue;
      for (let k = 0; k < nz.length; k++) ri[nz[k]] -= f * row[nz[k]];
      ri[q] = 0;
    }
    const fd = d[q]; if (fd !== 0) { for (let k = 0; k < nz.length; k++) { const j = nz[k]; if (j < N) d[j] -= fd * row[j]; } d[q] = 0; }
  }
  /** Símplex dual con cotas. Devuelve 'optimo' | 'infactible' | 'limite' */
  function dual(S, tope, limiteMs) {
    const { R, N, T, d, lb, ub, st, xv, basis } = S; let it = 0;
    for (; ; it++) {
      calcularBasicas(S);
      // fila de salida: mayor violación de cotas
      let r = -1, viol = 0, haciaArriba = false;
      for (let i = 0; i < R; i++) {
        const b = basis[i], v = xv[b], tl = 1e-7 * (1 + Math.abs(lb[b])), tu = 1e-7 * (1 + (ub[b] < BIG ? Math.abs(ub[b]) : 0));
        if (v < lb[b] - tl && lb[b] - v > viol) { viol = lb[b] - v; r = i; haciaArriba = true; }
        else if (v > ub[b] + tu && v - ub[b] > viol) { viol = v - ub[b]; r = i; haciaArriba = false; }
      }
      if (r < 0) { S.iter += it; return 'optimo'; }
      if (it >= tope || (limiteMs && (it & 15) === 0 && ahora() > limiteMs)) { S.iter += it; return 'limite'; }
      const row = T[r]; let q = -1, mejor = Infinity, aMax = 0;
      for (let j = 0; j < N; j++) {
        if (st[j] === 0 || ub[j] - lb[j] <= 1e-12) continue;
        const a = row[j]; if (Math.abs(a) < PIV) continue;
        const ok = haciaArriba ? (st[j] === 1 ? a < 0 : a > 0) : (st[j] === 1 ? a > 0 : a < 0);
        if (!ok) continue;
        const rat = Math.abs(d[j]) / Math.abs(a);
        if (rat < mejor - 1e-12 || (rat < mejor + 1e-12 && Math.abs(a) > aMax)) { mejor = rat; q = j; aMax = Math.abs(a); }
      }
      if (q < 0) { S.iter += it; return 'infactible'; }
      const p = basis[r];
      pivotear(S, r, q);
      st[p] = haciaArriba ? 1 : 2; xv[p] = haciaArriba ? lb[p] : ub[p];
      st[q] = 0; basis[r] = q;
    }
  }
  /** cambios de cotas [{j, lb, ub}] sobre un estado (si la variable no es básica, se reubica en su cota) */
  function aplicarCotas(S, cambios) {
    cambios.forEach(ch => { const j = ch.j; if (ch.lb != null) S.lb[j] = Math.max(S.lb[j], ch.lb); if (ch.ub != null) S.ub[j] = Math.min(S.ub[j], ch.ub); if (S.st[j] === 1) S.xv[j] = S.lb[j]; else if (S.st[j] === 2) S.xv[j] = S.ub[j]; });
  }
  const objetivo = (S, c) => { let o = 0; for (let j = 0; j < S.n; j++) o += c[j] * S.xv[j]; return o; };

  function resolver(modelo, opts) {
    opts = opts || {};
    const t0 = ahora(), limiteMs = opts.msMax ? t0 + opts.msMax : 0, tolX = 1e-6;
    const c = Float64Array.from(modelo.c), n = modelo.n, sc = modelo.sc || [], ent = modelo.ent || [];
    const S0 = crear(modelo);
    const tope = 60 * (S0.R + n) + 2000;
    let est = dual(S0, tope, limiteMs);
    const salida = { estado: est, x: null, obj: NaN, duales: null, cota: NaN, nodos: 1, iter: 0, ms: 0, heuristica: false, relajado: null };
    const llenar = (S, o) => { salida.x = Array.from(S.xv.subarray(0, n)); salida.obj = o; salida.duales = Array.from({ length: S.R }, (_, i) => -S.signo[i] * S.d[n + i]); };
    if (est !== 'optimo') { salida.iter = S0.iter; salida.ms = ahora() - t0; return salida; }
    const raiz = objetivo(S0, c); salida.cota = raiz; salida.relajado = { x: Array.from(S0.xv.subarray(0, n)), obj: raiz, duales: Array.from({ length: S0.R }, (_, i) => -S0.signo[i] * S0.d[n + i]) };
    const violaciones = S => {
      let mejor = null, v = 0;
      for (const s of sc) { const j = s.j, x = S.xv[j]; if (S.lb[j] >= s.lo - 1e-9) continue; if (x > tolX && x < s.lo - tolX) { const f = Math.min(x, s.lo - x); if (f > v) { v = f; mejor = { tipo: 'sc', j, lo: s.lo, x }; } } }
      if (mejor) return mejor;
      v = 0;
      for (const j of ent) { const x = S.xv[j], f = Math.abs(x - Math.round(x)); if (f > 1e-6 && f > v) { v = f; mejor = { tipo: 'ent', j, x }; } }
      return mejor;
    };
    let mejor = Infinity, mejorS = null, nodos = 1, agotado = false;
    const raizS = clonar(S0), pila = [S0];
    const cumple = x => modelo.filas.every(f => { let v = 0; for (let k = 0; k < f.i.length; k++) v += f.v[k] * x[f.i[k]]; const tl = 1e-5 * (1 + Math.abs(f.b)); return f.t === '<' ? v <= f.b + tl : f.t === '>' ? v >= f.b - tl : Math.abs(v - f.b) <= tl; }) && x.every((v, j) => v >= (modelo.lb ? modelo.lb[j] : 0) - 1e-6 && v <= (modelo.ub && modelo.ub[j] != null ? modelo.ub[j] : Infinity) + 1e-6);
    /** inmersión: fija lo infactible (semicontinua → 0, entera → redondeo, ramificación lógica → su hijo de buceo) y re-resuelve hasta que no queden violaciones */
    const inmersion = () => {
      const H = clonar(raizS); let ok = true;
      for (let rep = 0; rep < 600 && ok; rep++) {
        const br = violaciones(H);
        if (!br) { const cb = opts.ramificar ? opts.ramificar(Array.from(H.xv.subarray(0, n))) : null; if (!cb) break; aplicarCotas(H, cb.hijos[cb.buceo || 0]); }
        else if (br.tipo === 'sc') H.ub[br.j] = 0; else { const v = Math.round(br.x); H.lb[br.j] = v; H.ub[br.j] = v; }
        const e = dual(H, tope, 0); if (e !== 'optimo') ok = false;
      }
      return ok && !violaciones(H) && !(opts.ramificar && opts.ramificar(Array.from(H.xv.subarray(0, n)))) && cumple(Array.from(H.xv.subarray(0, n))) ? H : null;
    };
    // con restricciones lógicas o enteras se busca primero una solución de partida por inmersión (cota superior para podar)
    if ((sc.length || ent.length || opts.ramificar) && (violaciones(S0) || (opts.ramificar && opts.ramificar(Array.from(S0.xv.subarray(0, n)))))) { const H = inmersion(); if (H) { mejor = objetivo(H, c); mejorS = H; salida.heuristica = true; } }
    // trabajo con S0 ya resuelto: se procesa como primer nodo
    let primero = true;
    while (pila.length) {
      const S = pila.pop();
      if (!primero) {
        nodos++;
        if (limiteMs && ahora() > limiteMs || (opts.nodosMax && nodos > opts.nodosMax)) { agotado = true; break; }
        const e = dual(S, tope, limiteMs); if (e === 'limite') { agotado = true; break; } if (e !== 'optimo') continue;
      }
      primero = false;
      const o = objetivo(S, c); if (o >= mejor - 1e-9 * (1 + Math.abs(mejor))) continue;
      const br = violaciones(S);
      if (!br) {
        const cb = opts.ramificar ? opts.ramificar(Array.from(S.xv.subarray(0, n))) : null;
        if (!cb) { mejor = o; mejorS = S; continue; }
        const hs = cb.hijos.map(ch => { const H = clonar(S); aplicarCotas(H, ch); return H; });
        for (let k = hs.length - 1; k >= 0; k--) pila.push(hs[k]);
        continue;
      }
      const L = clonar(S), Rr = S;
      if (br.tipo === 'sc') {
        L.ub[br.j] = 0; if (L.st[br.j] === 0) { /* básica: la violación se corrige en el dual */ }
        Rr.lb[br.j] = br.lo;
        // primero la rama más cercana a la solución actual
        if (br.x / br.lo < 0.5) { pila.push(Rr); pila.push(L); } else { pila.push(L); pila.push(Rr); }
      } else {
        const f = Math.floor(br.x); L.ub[br.j] = f; Rr.lb[br.j] = f + 1;
        if (br.x - f < 0.5) { pila.push(Rr); pila.push(L); } else { pila.push(L); pila.push(Rr); }
      }
    }
    salida.nodos = nodos;
    if (mejorS) { llenar(mejorS, mejor); salida.estado = agotado ? 'limite' : 'optimo'; salida.cota = agotado ? raiz : mejor; salida.heuristica = agotado && salida.heuristica; if (!agotado) salida.heuristica = false; }
    else salida.estado = agotado ? 'limite' : 'infactible';
    salida.iter = S0.iter; salida.ms = ahora() - t0;
    return salida;
  }

  /** Atajo para LP continuo */
  const resolverLP = (m, o) => resolver(Object.assign({}, m, { sc: [], ent: [] }), o);

  const API = { resolver, resolverLP };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.LP = API;
})(typeof window !== 'undefined' ? window : globalThis);
