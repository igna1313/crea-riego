/* =====================================================================
   Water Budget · v2.19 · «Si el agua no alcanza» con programación lineal (óptimo) frente a «Prioridad». Sin DOM (navegador y Node).
   Modelo MILP de la temporada completa, por semana (t) y sector (s):
     x[s,t]  m³ brutos asignados (0 ≤ x ≤ demanda bruta);  x = 0  ó  x ≥ fmin[s,t]·demanda   (semicontinua = el binario «encendido» y[s,t])
     V[t]    volumen del tranque al final de la semana (0 ≤ V ≤ Vmáx; V[-1] = volumen inicial)
     pw[t]   m³ de pozo bombeados (≤ potencial semanal; Σ ≤ máximo de temporada)   sp[t] agua que rebalsa / no se usa   fe[t] holgura de evaporación
   Balance:  V[t] = V[t-1] + canal[t] + pw[t] − evap[t] − Σ_s x[s,t] − sp[t]
   Capacidad de riego:  Σ_s x[s,t] / (10·área_s·pp_s) ≤ horas/semana · sectores simultáneos
   Pérdida (FAO-33 por etapas, EXACTAMENTE lineal en x):  1 − Ya/Ym = Σ_t Ky_etapa(t)·(dem[s,t] − x[s,t]) / Σ_t dem[s,t]
        pérdida CLP = precio · rendimiento · área · (1 − Ya/Ym)       →  se minimiza la suma de todos los sectores (+ energía del pozo).
   Sin precios: se minimiza la pérdida relativa de rendimiento ponderada por superficie y prioridad del sector.
   Opcional: mínimo de K semanas consecutivas apagado (ramificación lógica sobre el patrón encendido/apagado; no agranda el modelo con binarios).
   ===================================================================== */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine;
  if (isNode) require('./calc213.js');
  const LP = isNode ? require('./lp.js') : root.LP;
  const esNum = v => typeof v === 'number' && isFinite(v);
  const sum = a => a.reduce((x, y) => x + y, 0);
  const EPS = 1e-6;
  const PESO_PRIO = { 1: 1.5, 2: 1, 3: 0.5 };           // prioridad del sector: alta / media / baja

  /* ---------------------------------------------------------------
     1) Datos de entrada → coeficientes
     --------------------------------------------------------------- */
  /** Completa en cada sector kyfrac[t] (fracción de rendimiento que se pierde por m³ no aplicado) y valor[t] (coeficiente del objetivo) */
  function valores(inp) {
    const sec = inp.sec, todosRend = sec.every(s => esNum(s.prodKg)), todosPrecio = todosRend && sec.every(s => esNum(s.precio) && s.precio > 0);
    inp.unidad = inp.modo === 'deficit' ? 'rel' : todosPrecio ? 'clp' : todosRend ? 'kg' : 'rel';
    const areaTot = sum(sec.map(s => s.area)) || 1;
    sec.forEach(s => {
      const tot = sum(s.dm); s.dmTot = tot;
      s.kyfrac = s.dm.map((d, t) => tot > 0 ? s.ky[t] / tot : 0);
      const f = inp.unidad === 'clp' ? s.prodKg * s.precio : inp.unidad === 'kg' ? s.prodKg : s.area / areaTot;
      s.val = s.kyfrac.map(k => k * f);                             // unidad de pérdida por m³
      s.obj = inp.unidad === 'rel' ? s.val.map(v => v * (s.peso || 1)) : s.val;   // coeficiente del objetivo
    });
    return inp;
  }

  /* ---------------------------------------------------------------
     2) Construcción del modelo y solución
     --------------------------------------------------------------- */
  /**
   * Mínimo de K semanas consecutivas apagado: si un sector se enciende de nuevo antes de K semanas de apagado (patrón encendido, apagado × (< K), encendido),
   * se ramifica en casos disjuntos que cubren todo lo factible: (a) «apagado» se prolonga, (b) la semana previa se apaga, (c) alguna semana del hueco se enciende.
   * «Encendido» = x ≥ mínimo (RDC/RDS) de la semana (o 10 % de la demanda si no hay mínimo). El apagado al inicio o al final de la temporada no cuenta.
   */
  function ramificarApagado(inp, idx, K) {
    const lo = (s, t) => Math.max(s.fmin[t] || 0, 0.1) * s.dm[t];
    return x => {
      for (let k = 0; k < inp.S; k++) {
        const s = inp.sec[k], ts = []; for (let t = 0; t < inp.T; t++) if (idx.x[k][t] >= 0) ts.push(t);
        const on = ts.map(t => x[idx.x[k][t]] > 1e-6);
        for (let a = 1; a < ts.length; a++) {
          if (!(on[a - 1] && !on[a])) continue;
          let b = a; while (b + 1 < ts.length && !on[b + 1]) b++;
          if (b + 1 >= ts.length || b - a + 1 >= K) { a = b; continue; }
          const J = i => idx.x[k][ts[i]], ON = i => ({ j: J(i), lb: lo(s, ts[i]) }), OFF = i => ({ j: J(i), ub: 0 });
          const hijos = [];
          const largo = []; for (let i = a; i <= b + 1; i++) largo.push(OFF(i)); hijos.push([ON(a - 1)].concat(largo));      // el apagado se prolonga (b+1 también apagado)
          hijos.push([OFF(a - 1)]);                                                                                         // la semana previa no estaba encendida
          for (let m = a; m <= b; m++) { const ch = [ON(a - 1)]; for (let i = a; i < m; i++) ch.push(OFF(i)); ch.push(ON(m)); hijos.push(ch); } // se enciende la semana m del hueco
          return { hijos, buceo: 0 };
        }
      }
      return null;
    };
  }
  function construir(inp) {
    valores(inp);
    const S = inp.S, T = inp.T, idx = { x: [], V: [], pw: [], sp: [], fe: [] }, c = [], lb = [], ub = [], sc = [], ent = [], filas = [];
    const nuevo = (cc, l, u) => { c.push(cc); lb.push(l); ub.push(u); return c.length - 1; };
    const mayorObj = Math.max(1e-9, ...inp.sec.flatMap(s => s.obj));
    const K = Math.max(1, Math.round(inp.minApagado || 1));
    const usaPozo = sum(inp.pozoPot) > EPS, penalFe = 100 * mayorObj + 1;
    const costoPozo = inp.unidad === 'clp' ? (inp.pozoCostoM3 || 0) : 1e-4 * mayorObj;
    inp.sec.forEach((s, k) => {
      idx.x[k] = [];
      for (let t = 0; t < T; t++) {
        if (!(s.dm[t] > EPS)) { idx.x[k][t] = -1; continue; }
        const j = nuevo(-s.obj[t], 0, s.dm[t]); idx.x[k][t] = j;
        const lo = Math.max(s.fmin[t] || 0, K > 1 ? 0.1 : 0) * s.dm[t]; if (lo > EPS) sc.push({ j, lo });
      }
    });
    for (let t = 0; t < T; t++) {
      idx.V[t] = nuevo(0, 0, inp.vmax > 0 ? inp.vmax : 0);
      idx.pw[t] = nuevo(costoPozo, 0, usaPozo ? inp.pozoPot[t] : 0);
      idx.sp[t] = nuevo(0, 0, Infinity);
      idx.fe[t] = nuevo(penalFe, 0, Infinity);
    }
    for (let t = 0; t < T; t++) {
      const i = [idx.V[t], idx.pw[t], idx.sp[t], idx.fe[t]], v = [1, -1, 1, -1];
      if (t > 0) { i.push(idx.V[t - 1]); v.push(-1); }
      for (let k = 0; k < S; k++) if (idx.x[k][t] >= 0) { i.push(idx.x[k][t]); v.push(1); }
      filas.push({ i, v, t: '=', b: inp.canal[t] - inp.evap[t] + (t === 0 ? inp.vini : 0), rol: 'balance', semana: t });
    }
    const filaBalance = Array.from({ length: T }, (_, t) => t);
    if (esNum(inp.capH) && inp.capH > 0) for (let t = 0; t < T; t++) {
      const i = [], v = []; inp.sec.forEach((s, k) => { if (idx.x[k][t] >= 0 && s.hk > 0) { i.push(idx.x[k][t]); v.push(s.hk); } });
      if (i.length) filas.push({ i, v, t: '<', b: inp.capH, rol: 'capacidad', semana: t });
    }
    if (usaPozo && isFinite(inp.pozoMax)) filas.push({ i: idx.pw.slice(), v: idx.pw.map(() => 1), t: '<', b: inp.pozoMax, rol: 'pozoMax' });
    return { modelo: { n: c.length, c, lb, ub, filas, sc, ent }, idx, filaBalance, K, ramificar: K > 1 ? ramificarApagado(inp, idx, K) : null };
  }

  function resolver(inp, opts) {
    opts = opts || {};
    const M = construir(inp), r = LP.resolver(M.modelo, { msMax: opts.msMax || 1500, nodosMax: opts.nodosMax || 20000, ramificar: M.ramificar });
    return Object.assign(extraer(inp, M, r), { _modelo: opts.guardarModelo ? M : undefined });
  }

  /** Pérdida de un plan x[s][t] (misma fórmula que el modelo y que FAO-33 por etapas) */
  function perdidaPlan(inp, x) {
    valores(inp);
    const porSector = inp.sec.map((s, k) => {
      let frac = 0, val = 0; for (let t = 0; t < inp.T; t++) { const d = Math.max(0, s.dm[t] - (x[k][t] || 0)); frac += s.kyfrac[t] * d; val += s.val[t] * d; }
      frac = Math.max(0, Math.min(1, frac));
      const kg = esNum(s.prodKg) ? frac * s.prodKg : NaN, clp = esNum(kg) && esNum(s.precio) ? kg * s.precio : NaN;
      return { id: s.id, nombre: s.nombre, frac, kg, clp, valor: val, m3: sum(x[k].map(v => v || 0)), dem: s.dmTot };
    });
    const tot = f => { const v = porSector.map(f).filter(esNum); return v.length ? sum(v) : NaN; };
    const areaTot = sum(inp.sec.map(s => s.area)) || 1;
    return { porSector, kg: tot(p => p.kg), clp: tot(p => p.clp), valor: sum(porSector.map(p => p.valor)), pct: sum(porSector.map((p, k) => p.frac * inp.sec[k].area)) / areaTot * 100, m3: sum(porSector.map(p => p.m3)), dem: sum(porSector.map(p => p.dem)) };
  }

  function estadoSemana(s, t, xv) { const d = s.dm[t]; if (!(d > EPS)) return 'sin'; if (xv <= 1e-6 * Math.max(1, d)) return 'apagado'; return xv >= d * 0.995 ? 'completo' : 'deficitario'; }

  function extraer(inp, M, r) {
    const S = inp.S, T = inp.T, out = { estado: r.estado, ms: r.ms, nodos: r.nodos, heuristica: r.heuristica, unidad: inp.unidad, K: M.K, vars: M.modelo.n, filas: M.modelo.filas.length, cota: r.cota, gap: r.x && isFinite(r.cota) && Math.abs(r.obj) > 1e-9 ? Math.max(0, (r.obj - r.cota) / Math.abs(r.obj)) : 0 };
    if (!r.x) return out;
    const X = (j) => Math.max(0, r.x[j]);
    const x = inp.sec.map((s, k) => Array.from({ length: T }, (_, t) => { const j = M.idx.x[k][t]; return j >= 0 ? Math.min(s.dm[t], X(j)) : 0; }));
    const pozo = Array.from({ length: T }, (_, t) => X(M.idx.pw[t])), V = Array.from({ length: T }, (_, t) => X(M.idx.V[t])), spill = Array.from({ length: T }, (_, t) => X(M.idx.sp[t]));
    const plan = inp.sec.map((s, k) => x[k].map((v, t) => ({ x: v, frac: s.dm[t] > EPS ? v / s.dm[t] : 1, estado: estadoSemana(s, t, v) })));
    // precio sombra: valor marginal del agua en cada semana = −∂obj/∂(agua disponible esa semana) (unidad de pérdida por m³)
    const lam = M.filaBalance.map(i => -(r.duales[i] || 0)), capDual = Array(T).fill(0);
    M.modelo.filas.forEach((f, i) => { if (f.rol === 'capacidad') capDual[f.semana] = -(r.duales[i] || 0); });
    const per = perdidaPlan(inp, x), energia = sum(pozo) * (inp.pozoCostoM3 || 0);
    const apagSect = inp.sec.map((s, k) => plan[k].filter((p, t) => p.estado !== 'sin').length > 0 && plan[k].every(p => p.estado === 'apagado' || p.estado === 'sin'));
    const semApag = plan.map(row => row.filter(p => p.estado === 'apagado').length);
    return Object.assign(out, { x, plan, pozo, V, spill, perdida: per, energiaClp: energia, lam, capDual, sectoresApagados: apagSect.filter(Boolean).length, sectoresConApagado: semApag.filter(n => n > 0).length, semanasApagadas: sum(semApag), semApagPorSector: semApag,
      sectoresApagadosIds: inp.sec.filter((s, k) => apagSect[k]).map(s => s.nombre), objetivo: r.obj });
  }

  /* ---------------------------------------------------------------
     3) Simulación independiente de un plan pedido (para evaluar «Prioridad» con la misma física)
     Entrega lo pedido semana a semana con el tranque, el pozo «por necesidad» (o el bombeo indicado) y el límite de horas de riego. Devuelve lo realmente entregado.
     --------------------------------------------------------------- */
  function simularPlan(inp, req, pozoFijo) {
    const S = inp.S, T = inp.T; let V = inp.vini, pozoRest = isFinite(inp.pozoMax) ? inp.pozoMax : Infinity; const x = inp.sec.map(() => Array(T).fill(0)), pozo = Array(T).fill(0), Vs = Array(T).fill(0), faltaSem = Array(T).fill(0);
    for (let t = 0; t < T; t++) {
      let need = 0, horas = 0; inp.sec.forEach((s, k) => { need += req[k][t] || 0; horas += (req[k][t] || 0) * (s.hk || 0); });
      let f = 1; if (esNum(inp.capH) && inp.capH > 0 && horas > inp.capH) f = inp.capH / horas;
      need *= f;
      let avail = Math.max(0, V + inp.canal[t] - inp.evap[t]);
      let pw = 0; if (pozoFijo) pw = pozoFijo[t] || 0; else if (need > avail) pw = Math.min(inp.pozoPot[t] || 0, pozoRest, need - avail);
      pozoRest -= pw; avail += pw; pozo[t] = pw;
      const dar = Math.min(need, avail), g = need > 0 ? dar / need : 0; faltaSem[t] = need - dar;
      inp.sec.forEach((s, k) => { x[k][t] = (req[k][t] || 0) * f * g; });
      const resto = avail - dar; V = inp.vmax > 0 ? Math.min(inp.vmax, resto) : 0; Vs[t] = V;
    }
    return { x, pozo, V: Vs, falta: sum(faltaSem), faltaSem };
  }
  /** ¿El plan x cumple el balance del tranque (sin pedir más de lo disponible)? Usado en las pruebas */
  function factible(inp, x, pozo, tol) {
    tol = tol ?? 1e-4; const r = simularPlan(inp, x, pozo);
    return r.falta <= tol * Math.max(1, sum(inp.canal)) && r.x.every((row, k) => row.every((v, t) => Math.abs(v - (x[k][t] || 0)) <= tol * Math.max(1, inp.sec[k].dm[t])));
  }

  /* ---------------------------------------------------------------
     4) Adaptador: proyecto de la plataforma → entrada del modelo
     --------------------------------------------------------------- */
  const FLOOR = { min: (p1, p2) => Math.min(p1, p2), rdc: p1 => p1, rds: (p1, p2) => p2, ninguno: () => 0 };
  /**
   * Q: proyecto listo para el motor; R: E.calcular(Q) (R.of = oferta semanal potencial); D: demanda bruta (estrategia 100 % ETc) del método de Kc elegido;
   * cfg: configuración de «Si el agua no alcanza» (precio, ky, pesos…); o: {piso:'min'|'rdc'|'rds'|'ninguno', minApagado, modo:'valor'|'deficit', usarPozo, usarHoras}
   */
  function desdeProyecto(Q, R, D, cfg, o) {
    o = o || {}; cfg = cfg || {};
    const T = D.semanas.length, reglas = Q.demanda.reglas, ky = Object.assign({}, E.KY_DEF, cfg.ky || {});
    const kyDe = et => { const v = ky[et]; return esNum(+v) && v !== '' && v !== null ? +v : +ky.total; };
    const of = R.of, ofd = E.ofertaDisponible(Q, of), p = (Q.oferta && Q.oferta.pozo) || {}, tq = (Q.oferta && Q.oferta.tranque) || {};
    const usaPozo = o.usarPozo !== false && !!p.activo && (p.uso || 'necesidad') !== 'no';
    const costo = (() => { try { return E.costoPozo(Q.oferta, Q.oferta.t213 || {}).costoM3 || 0; } catch (e) { return (+p.kwhM3 || 0) * (+p.costoKwh || 0); } })();
    const pr = Q.programa || {};
    const sec = D.sectores.map(s => {
      const ps = (Q.sectores || []).find(x => x.id === s.id) || {}, rd = E.rendimientoSector(ps, (cfg.precio || {})[s.variedad]), pp = E.ppSistema(ps);
      const f = FLOOR[o.piso || 'min'] || FLOOR.min;
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, area: s.area, pp, hk: pp > 0 && s.area > 0 ? 1 / (10 * s.area * pp) : 0,
        prodKg: esNum(rd.kgHa) ? rd.kgHa * s.area : NaN, precio: rd.precio, peso: PESO_PRIO[ps.prioridad || 2] || 1,
        dm: s.semanas.map(w => w.m3), etapa: s.semanas.map(w => w.etapa || 'S1'), etapaFeno: s.semanas.map(w => w.etapaFeno || ''), ky: s.semanas.map(w => kyDe(w.etapa || 'S1')),
        fmin: s.semanas.map(w => { const et = w.etapa || 'S1'; return Math.max(0, Math.min(1, f(E.pctEstrategia('rdc', s.variedad, et, reglas), E.pctEstrategia('rds', s.variedad, et, reglas)) / 100)); }) };
    });
    return { S: sec.length, T, semanas: D.semanas.map(w => ({ label: w.label, inicio: w.inicio, corta: w.corta })), sec, canal: of.map(w => w.canal), evap: of.map(w => w.evap), pozoPot: of.map(w => usaPozo ? w.pozo : 0),
      pozoMax: usaPozo && esNum(+p.maxTemporada) && +p.maxTemporada > 0 ? +p.maxTemporada : Infinity, pozoCostoM3: costo,
      vmax: tq.activo ? (+tq.volMax || 0) : 0, vini: tq.activo ? Math.min(+tq.volIni || 0, +tq.volMax || 0) : 0,
      capH: o.usarHoras === false ? null : (+pr.horasDia || 20) * 7 * (+pr.sectoresSimultaneos || 1), minApagado: o.minApagado || 1, modo: o.modo || 'valor', ofertaTotal: ofd.total };
  }

  /* ---------------------------------------------------------------
     5) «Prioridad» (planAguaEscasa) llevada a un plan semanal y evaluada con la misma física
     --------------------------------------------------------------- */
  function planPrioridad(Q, D, inp, cfg, ofertaTotal) {
    const plan = E.planAguaEscasa(Q, D, 0, D.semanas.length - 1, ofertaTotal, { pesos: cfg.pesos, valorVariedad: cfg.valor, precio: cfg.precio, ky: cfg.ky, piso: (cfg.piso ?? 35) / 100 });
    const reglas = Q.demanda.reglas, modo = plan.resumen.modo;
    const req = inp.sec.map((s, k) => {
      const f = plan.filas.find(q => q.id === s.id), D0 = s.dm;
      if (!f) return D0.slice();
      const pctSem = (t, m) => E.pctEstrategia(m, s.variedad, s.etapa[t], reglas) / 100;
      const sel = modo === 'completo' ? 'completo' : modo === 'rdc' ? 'rdc' : (f.m3Rds < f.m3Rdc ? 'rds' : 'rdc');
      const base = D0.map((d, t) => sel === 'completo' ? d : d * pctSem(t, sel)), tot = sum(base);
      if (modo === 'completo') return base;
      const esc = tot > 0 ? f.m3Final / tot : 0;       // recorte adicional (reducción / apagado) proporcional
      return base.map((v, t) => Math.min(D0[t], v * esc));
    });
    return { plan, req };
  }
  function evaluarPrioridad(Q, D, inp, cfg) {
    const t0 = Date.now(), P = planPrioridad(Q, D, inp, cfg, inp.ofertaTotal), sim = simularPlan(inp, P.req), per = perdidaPlan(inp, sim.x);
    const plan = inp.sec.map((s, k) => sim.x[k].map((v, t) => ({ x: v, frac: s.dm[t] > EPS ? v / s.dm[t] : 1, estado: estadoSemana(s, t, v) })));
    const semApag = plan.map(row => row.filter(p => p.estado === 'apagado').length), apag = plan.map(row => row.every(p => p.estado === 'apagado' || p.estado === 'sin') && row.some(p => p.estado === 'apagado'));
    return { x: sim.x, req: P.req, plan, pozo: sim.pozo, V: sim.V, perdida: per, energiaClp: sum(sim.pozo) * (inp.pozoCostoM3 || 0), falta: sim.falta, resumen: P.plan.resumen, filas: P.plan.filas, sectoresApagados: apag.filter(Boolean).length, sectoresApagadosIds: inp.sec.filter((s, k) => apag[k]).map(s => s.nombre), semanasApagadas: sum(semApag), sectoresConApagado: semApag.filter(n => n > 0).length, ms: Date.now() - t0, unidad: inp.unidad };
  }

  /** Compara ambos métodos con la misma entrada: devuelve { inp, lp, prio, dif } */
  function comparar(Q, R, D, cfg, o) {
    const inp = desdeProyecto(Q, R, D, cfg, o), lp = resolver(inp, o), prio = evaluarPrioridad(Q, D, inp, cfg);
    const f = r => r.perdida[inp.unidad === 'clp' ? 'clp' : inp.unidad === 'kg' ? 'kg' : 'pct'];
    const costo = r => (inp.unidad === 'clp' ? r.perdida.clp + r.energiaClp : f(r));
    return { inp, lp, prio, dif: lp.x ? { perdida: f(prio) - f(lp), costoTotal: costo(prio) - costo(lp), pct: costo(prio) > 0 ? (costo(prio) - costo(lp)) / costo(prio) * 100 : 0 } : null };
  }

  /* ---------------------------------------------------------------
     6) Explicación en lenguaje simple
     --------------------------------------------------------------- */
  function explicar(inp, lp, prio) {
    const fmt = v => Math.round(v).toLocaleString('es-CL'), u = inp.unidad, mon = v => u === 'clp' ? '$' + fmt(v) : u === 'kg' ? fmt(v) + ' kg' : v.toFixed(2).replace('.', ',') + ' %';
    const L = []; if (!lp || !lp.x) return ['No se encontró un reparto factible con los datos entregados.'];
    const dem = sum(inp.sec.map(s => s.dmTot)), usado = lp.perdida.m3;
    L.push(`El modelo mira toda la temporada de una vez: sabe cuánta agua entra cada semana (canal, pozo y lo que hay en el tranque) y decide cuánto regar cada sector cada semana para perder lo menos posible de ${u === 'clp' ? 'dinero (CLP)' : u === 'kg' ? 'fruta (kg)' : 'rendimiento'}. Con el agua disponible alcanza para el ${Math.round(usado / dem * 100)} % de la demanda bruta (${fmt(usado)} de ${fmt(dem)} m³).`);
    const lam = lp.lam.map((v, t) => ({ v, t })).filter(o => isFinite(o.v)), may = lam.slice().sort((a, b) => b.v - a.v)[0], men = lam.slice().sort((a, b) => a.v - b.v)[0];
    if (may && may.v > 1e-9) L.push(u === 'rel' ? `El agua vale más en la ${inp.semanas[may.t].label} (${inp.semanas[may.t].corta}): ahí cada 1.000 m³ adicionales evitarían perder ${(may.v * 1000).toFixed(2).replace('.', ',')} % de rendimiento (ponderado). Es el «precio sombra» de esa semana.` : `El agua vale más en la ${inp.semanas[may.t].label} (${inp.semanas[may.t].corta}): cada m³ adicional ese momento evitaría perder ${u === 'clp' ? '$' + may.v.toFixed(1).replace('.', ',') : may.v.toFixed(3).replace('.', ',') + ' kg'} (precio sombra). Es la semana donde más conviene conseguir agua extra.`);
    if (men && men.v <= 1e-9) L.push(`En la ${inp.semanas[men.t].label} el agua sobra o no mejora nada: regar más no reduce la pérdida.`);
    inp.sec.forEach((s, k) => {
      const pl = lp.plan[k], off = pl.map((p, t) => p.estado === 'apagado' ? t : -1).filter(t => t >= 0), def = pl.filter(p => p.estado === 'deficitario').length, comp = pl.filter(p => p.estado === 'completo').length;
      if (!off.length && !def) return;
      const rangos = []; off.forEach(t => { const l = rangos[rangos.length - 1]; if (l && l[1] === t - 1) l[1] = t; else rangos.push([t, t]); });
      const txt = rangos.slice(0, 3).map(r => r[0] === r[1] ? inp.semanas[r[0]].label : inp.semanas[r[0]].label + '–' + inp.semanas[r[1]].label).join(', ') + (rangos.length > 3 ? '…' : '');
      const gmed = off.length ? sum(off.map(t => s.val[t])) / off.length : 0, lmed = off.length ? sum(off.map(t => lp.lam[t])) / off.length : 0;
      L.push(`${s.nombre} (${s.variedad}): ${off.length ? 'se apaga ' + off.length + ' semana' + (off.length > 1 ? 's' : '') + ' (' + txt + ')' : 'no se apaga'}${def ? ', queda deficitario ' + def + ' semana' + (def > 1 ? 's' : '') : ''} y riega completo ${comp}. ${off.length ? 'Ahí un m³ le devuelve ' + (u === 'rel' ? (gmed * 1000).toFixed(2).replace('.', ',') + ' % por 1.000 m³' : mon(gmed)) + (u === 'rel' ? '' : ' por m³') + ', menos que lo que el agua rinde en otros sectores o semanas' + (lmed > 0 ? ' (' + (u === 'rel' ? (lmed * 1000).toFixed(2).replace('.', ',') + ' %' : mon(lmed)) + ')' : '') + '.' : ''}`);
    });
    const hc = lp.capDual.map((v, t) => v > 1e-9 ? t : -1).filter(t => t >= 0); if (hc.length) L.push(`En ${hc.length} semana${hc.length > 1 ? 's' : ''} (${hc.slice(0, 4).map(t => inp.semanas[t].label).join(', ')}${hc.length > 4 ? '…' : ''}) el límite no es el agua sino las horas de riego disponibles.`);
    const pz = sum(lp.pozo); if (pz > 1) L.push(`Se bombean ${fmt(pz)} m³ del pozo (energía ${'$' + fmt(lp.energiaClp)}), porque en esas semanas el agua vale más que el costo de bombear.`); else if (sum(inp.pozoPot) > 1) L.push('No conviene bombear el pozo: el agua extra que daría vale menos que su costo de energía.');
    if (prio && prio.perdida) { const a = u === 'clp' ? prio.perdida.clp + prio.energiaClp : u === 'kg' ? prio.perdida.kg : prio.perdida.pct, b = u === 'clp' ? lp.perdida.clp + lp.energiaClp : u === 'kg' ? lp.perdida.kg : lp.perdida.pct; if (a > 0) L.push(`Frente a «Prioridad» (que decide por sector y para toda la temporada), el reparto óptimo ${b <= a ? 'pierde ' + Math.round((a - b) / a * 100) + ' % menos' : 'pierde ' + Math.round((b - a) / a * 100) + ' % más'} (${mon(b)} contra ${mon(a)}), porque además decide en qué semana regar y en cuál no.`); }
    if (lp.heuristica) L.push('Aviso: el solver no alcanzó a demostrar el óptimo en el tiempo permitido; se muestra la mejor solución encontrada (heurística de redondeo).');
    return L;
  }

  const API = { construir, resolver, perdidaPlan, simularPlan, factible, desdeProyecto, planPrioridad, evaluarPrioridad, comparar, explicar, valores, PESO_PRIO };
  if (isNode) module.exports = API; else root.LPR = API;
})(typeof window !== 'undefined' ? window : globalThis);
