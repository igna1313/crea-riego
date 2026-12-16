/* =====================================================================
   Water Budget · v2.19 · Objetivo 4 de la tesis (sin DOM; navegador y Node): comparación de la distribución hídrica de la plataforma con los riegos
   históricos de hasta 3 temporadas, por sector y para la finca, con la misma oferta y el mismo clima de cada temporada.
   · Riegos históricos: volumen (m³) o frecuencia × tiempo de riego (riegos × horas × pp × área) → distribución semanal por sector.
   · Para cada temporada se desplaza la finca (fechas) y se ejecuta la plataforma con el clima de esa temporada y su oferta (registros reales de canal y pozo
     de «Agua disponible» si existen; si no, la oferta configurada: derechos × prorrata).
   · Distribución propuesta elegible: «Plataforma» (reparto optimizado por prioridad del Programa de riego), «Prioridad» o «Programación lineal».
   · Déficit semanal = máx(0, demanda − agua aplicada); se acumula por sector y finca y se cuantifica su reducción al final de la temporada (mm, m³, %).
   · Estadística de la tesis: t de Student pareada semana a semana (E.tPareada) y descriptivos.
   ===================================================================== */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine;
  if (isNode) require('./calc213.js');
  const S = isNode ? require('./state.js') : root.Estado;
  const LPR = isNode ? require('./lpriego.js') : root.LPR;
  const esNum = v => typeof v === 'number' && isFinite(v);
  const sum = a => a.reduce((x, y) => x + y, 0), mean = a => a.length ? sum(a) / a.length : NaN;
  const sd = a => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(sum(a.map(v => (v - m) ** 2)) / (a.length - 1)); };

  const COLUMNAS = ['temporada', 'sector', 'fecha', 'semana', 'volumen_m3', 'riegos', 'horas_por_riego'];
  const PROPUESTAS = { plataforma: 'Plataforma (reparto optimizado por prioridad)', prioridad: 'Prioridad (Si el agua no alcanza)', lp: 'Programación lineal (óptimo)' };

  /* ---------------- temporadas ---------------- */
  /** Año de inicio de la temporada a la que pertenece una fecha (la temporada parte en el mes de `inicio`, p. ej. agosto) */
  const temporadaDeFecha = (f, inicio) => { const y = +f.slice(0, 4), m = +f.slice(5, 7), m0 = +inicio.slice(5, 7); return m >= m0 ? y : y - 1; };
  const desplazar = (f, n) => (+f.slice(0, 4) + n) + f.slice(4);
  const fechasTemporada = (finca, anio) => { const n = anio - (+finca.inicio.slice(0, 4)); return { inicio: desplazar(finca.inicio, n), fin: desplazar(finca.fin, n) }; };

  /* ---------------- registros históricos ---------------- */
  /** Volumen (m³) de un registro para un sector: el volumen informado; si no, riegos × horas × pp (mm/h) × área (ha) × 10 */
  function volumenRegistro(r, sec) {
    if (esNum(r.m3) && r.m3 >= 0) return r.m3;
    if (esNum(r.horas) && r.horas >= 0 && sec) return (esNum(r.riegos) && r.riegos > 0 ? r.riegos : 1) * r.horas * E.ppSistema(sec) * (+sec.areaHa || 0) * 10;
    return NaN;
  }
  /**
   * Filas de una tabla → registros. mapa: índices de columna (sector, fecha, semana, temporada, m3, riegos, horas) o -1.
   * Devuelve { regs:[{temp, fecha, sectorId, m3, riegos, horas}], descartados:n, motivos:{} }
   */
  function importar(filas, mapa, P) {
    const regs = [], motivos = {}; let desc = 0; const ini = P.finca.inicio, sectores = P.sectores || [];
    const nota = m => { motivos[m] = (motivos[m] || 0) + 1; desc++; };
    filas.forEach(r => {
      const cel = k => (mapa[k] != null && mapa[k] >= 0 ? r[mapa[k]] : undefined);
      let fecha = cel('fecha') !== undefined && cel('fecha') !== '' && cel('fecha') !== null ? E.parseFecha(cel('fecha')) : null; fecha = fecha ? E.iso(fecha) : null;
      let temp = E.num(cel('temporada')); temp = esNum(temp) ? Math.round(temp) : NaN;
      const sem = E.num(cel('semana'));
      if (!fecha && esNum(temp) && esNum(sem) && sem >= 1) fecha = E.addDays(desplazar(P.finca.inicio, temp - (+ini.slice(0, 4))), (Math.round(sem) - 1) * 7 + 2);
      if (!fecha) return nota('sin fecha (ni temporada y semana)');
      const nm = String(cel('sector') ?? '').trim().toLowerCase(), sec = nm ? sectores.find(s => String(s.nombre).trim().toLowerCase() === nm) : null;
      if (nm && !sec) return nota('sector no reconocido');
      const m3 = E.num(cel('m3')), riegos = E.num(cel('riegos')), horas = E.num(cel('horas'));
      const reg = { temp: temporadaDeFecha(fecha, ini), fecha, sectorId: sec ? sec.id : null, m3: esNum(m3) ? m3 : NaN, riegos: esNum(riegos) ? riegos : NaN, horas: esNum(horas) ? horas : NaN };
      if (!sec && !esNum(reg.m3)) return nota('sin sector y sin volumen');
      if (!esNum(volumenRegistro(reg, sec || sectores[0]))) return nota('sin volumen ni tiempos de riego');
      regs.push(reg);
    });
    return { regs, descartados: desc, motivos };
  }
  /** Agua aplicada por semana y sector (m³) de una temporada: [sector][semana]. Un registro sin sector se reparte por superficie. */
  function semanalHistorico(regs, sectores, semanas) {
    const H = sectores.map(() => semanas.map(() => 0)), areaTot = sum(sectores.map(s => +s.areaHa || 0)) || 1; let fuera = 0, usados = 0;
    regs.forEach(r => {
      const i = semanas.findIndex(w => r.fecha >= w.inicio && r.fecha <= w.fin); if (i < 0) { fuera++; return; }
      if (r.sectorId) { const k = sectores.findIndex(s => s.id === r.sectorId); if (k < 0) return; const v = volumenRegistro(r, sectores[k]); if (esNum(v)) { H[k][i] += v; usados++; } }
      else sectores.forEach((s, k) => { H[k][i] += r.m3 * (+s.areaHa || 0) / areaTot; usados++; });
    });
    return { H, fuera, usados };
  }
  /** Años de temporada con registros (los 3 más recientes) */
  const temporadasConDatos = (P, regs) => [...new Set((regs || []).map(r => r.temp))].filter(esNum).sort((a, b) => a - b).slice(-3);

  /* ---------------- oferta de cada temporada ---------------- */
  /** Oferta semanal de la temporada: la configurada (derechos × prorrata) y, en los meses con registros reales de canal / pozo («Agua disponible»), esos volúmenes */
  function ofertaTemporada(P, Qk, clima) {
    const o = Qk.oferta, of = E.oferta(Qk, clima), sem = E.semanas(Qk.finca.inicio, Qk.finca.fin), t = (P.oferta && P.oferta.t213) || {};
    const ini = Qk.finca.inicio.slice(0, 7), fin = Qk.finca.fin.slice(0, 7), meses = new Set();
    ((t.registros) || []).filter(r => r && /^\d{4}-\d{2}$/.test(r.mes || '') && r.mes >= ini && r.mes <= fin).forEach(r => {
      const dm = E.daysInMonth(r.mes + '-01'), tiene = v => v !== '' && v != null && esNum(+v);
      sem.forEach((w, i) => {
        const ds = E.rangeDays(w.inicio, w.fin).filter(d => d.slice(0, 7) === r.mes); if (!ds.length) return;
        if (tiene(r.canal)) of[i].canal += +r.canal * ds.length / dm - sum(ds.map(d => E.ofertaCanalDia(d, o)));
        if (tiene(r.pozo)) of[i].pozo += +r.pozo * ds.length / dm - ds.length * E.ofertaPozoDia(o);
      });
      if (tiene(r.canal) || tiene(r.pozo)) meses.add(r.mes);
    });
    of.forEach(w => { w.canal = Math.max(0, w.canal); w.pozo = Math.max(0, w.pozo); });
    return { of, mesesReales: meses.size };
  }

  /** ¿Hay serie NDVI utilizable (≥ 3 fechas sin nubes) dentro de la temporada f = {inicio, fin}? */
  function ndviEnTemporada(Qk, f) { return (Qk.sectores || []).some(s => (s.ndviSerie || []).filter(p => p.fecha >= f.inicio && p.fecha <= f.fin && isFinite(p.ndvi)).length >= 3); }
  /* ---------------- una temporada ---------------- */
  /**
   * Ejecuta la plataforma para la temporada `anio` y la compara con lo regado.
   * o: { metodo:'tabla'|'iaf'|'ndvi'|'fi', ref:'completo'|'rdc'|'rds'|'actual', propuesta:'plataforma'|'prioridad'|'lp', cfg:{precio,ky,pesos,valor,piso}, lp:{piso,minApagado,modo} }
   */
  function correrTemporada(P, anio, o) {
    o = Object.assign({ metodo: 'tabla', ref: 'completo', propuesta: 'plataforma', cfg: {}, lp: {} }, o || {});
    const f = fechasTemporada(P.finca, anio), Pk = Object.assign({}, P, { finca: Object.assign({}, P.finca, f) }), Qk = S.paraMotor(Pk);
    // v2.21 · método «auto»: NDVI de Sentinel-2 en las temporadas que lo tienen (≥ 3 fechas en la temporada) y tabulado en el resto
    o.metodoPedido = o.metodo; if (o.metodo === 'auto') o.metodo = ndviEnTemporada(Qk, f) ? 'ndvi' : 'tabla';
    const clima = E.serieTemporada(Pk.clima.dias, f.inicio, f.fin, +Pk.finca.lat || -30.71, +Pk.finca.elev || 200, Pk.oferta && Pk.oferta.lluviasAtipicas, Pk.demanda && Pk.demanda.gdd);
    const { of, mesesReales } = ofertaTemporada(P, Qk, clima), ref = o.ref === 'actual' ? (Qk.demanda.estrategia || 'completo') : o.ref;
    const dem = (est) => E.demanda(Qk, clima, est, { metodoForzado: o.metodo }), Dref = dem(ref), D100 = ref === 'completo' ? Dref : dem('completo');
    const secs = P.sectores, semanas = Dref.semanas, T = semanas.length;
    const ids = Dref.sectores.map(s => s.id), sectoresP = ids.map(id => secs.find(s => s.id === id)), area = Dref.sectores.map(s => s.area);
    // lo regado
    const regs = (P.hist4 && P.hist4.regs || []).filter(r => r.temp === anio), hh = semanalHistorico(regs, sectoresP, semanas);
    // propuesto
    const ofd = E.ofertaDisponible(Qk, of);
    let X, extra = {}, t0 = Date.now();
    const inp = LPR.desdeProyecto(Qk, { of }, D100, o.cfg, o.lp);
    if (o.propuesta === 'lp' || o.propuesta === 'prioridad') {
      if (o.propuesta === 'lp') { const r = LPR.resolver(inp, o.lp); X = r.x || inp.sec.map(s => Array(T).fill(0)); extra = { estado: r.estado, nodos: r.nodos, heuristica: r.heuristica, gap: r.gap, ms: r.ms, unidad: inp.unidad, perdida: r.perdida, energiaClp: r.energiaClp }; }
      else { const r = LPR.evaluarPrioridad(Qk, D100, inp, o.cfg); X = r.x; extra = { falta: r.falta, ms: r.ms, unidad: inp.unidad, perdida: r.perdida, energiaClp: r.energiaClp }; }
    } else {
      const opt = E.optimizar(Qk, of, Dref);
      X = Dref.sectores.map((s, k) => s.semanas.map((w, i) => w.m3 * (opt.factoresSem ? opt.factoresSem[k][i] : opt.factores[k])));
      extra = { factible: opt.factible, ms: Date.now() - t0 };
    }
    // pérdida de rendimiento estimada (FAO-33 por etapas, respecto de la ETc al 100 %) con lo regado y con lo propuesto
    const tope = x => x.map((row, k) => row.map((v, i) => Math.min(Math.max(0, v || 0), inp.sec[k].dm[i])));
    extra.perdidaH = LPR.perdidaPlan(inp, tope(hh.H)); extra.perdidaP = LPR.perdidaPlan(inp, tope(X)); extra.unidadPerdida = inp.unidad;
    const dm = Dref.sectores.map(s => s.semanas.map(w => w.m3));
    const ofSem = ofd.semanal;
    // series por sector
    const sectoresR = Dref.sectores.map((s, k) => {
      const defH = dm[k].map((d, i) => Math.max(0, d - hh.H[k][i])), defP = dm[k].map((d, i) => Math.max(0, d - (X[k][i] || 0)));
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, area: area[k], dem: dm[k], hist: hh.H[k], prop: X[k].map(v => v || 0), defH, defP, mm: v => v / area[k] / 10 };
    });
    const fincaDem = semanas.map((w, i) => sum(sectoresR.map(s => s.dem[i]))), fincaHist = semanas.map((w, i) => sum(sectoresR.map(s => s.hist[i]))), fincaProp = semanas.map((w, i) => sum(sectoresR.map(s => s.prop[i])));
    const fincaDefH = semanas.map((w, i) => sum(sectoresR.map(s => s.defH[i]))), fincaDefP = semanas.map((w, i) => sum(sectoresR.map(s => s.defP[i])));
    const areaTot = sum(area) || 1;
    const fracKc = (() => { const n = Dref.sectores.map(s => { const act = s.dias.filter(d => d.kcFuente !== 'reposo'); const fuentes = { tabla: ['tabla'], iaf: ['IAF'], ndvi: ['NDVI'], fi: ['FI sonda', 'FI por etapa'] }[o.metodo]; return act.length ? act.filter(d => fuentes.includes(d.kcFuente)).length / act.length : 0; }); return mean(n); })();
    const res = { anio, inicio: f.inicio, fin: f.fin, semanas, T, sectores: sectoresR, ids, areaTot, area,
      finca: { dem: fincaDem, hist: fincaHist, prop: fincaProp, defH: fincaDefH, defP: fincaDefP, oferta: ofSem, ofertaSector: sectoresR.map(s => ofSem.map(v => v * s.area / areaTot)) },
      nRegs: regs.length, fuera: hh.fuera, mesesReales, metodoFraccion: fracKc, ref, propuesta: o.propuesta, metodo: o.metodo, metodoPedido: o.metodoPedido, extra };
    res.resumen = resumirTemporada(res); return res;
  }

  /* ---------------- resumen y estadística ---------------- */
  const acum = a => { let s = 0; return a.map(v => (s += v)); };
  function tPar(a, b) {
    const d = a.map((v, i) => v - b[i]); if (d.length < 3) return null;
    if (d.every(v => Math.abs(v) < 1e-12)) return { t: 0, gl: d.length - 1, p: 1, mediaDif: 0, sdDif: 0, n: d.length, d: 0 };
    return E.tPareada(a, b);
  }
  function resumirTemporada(r) {
    const fila = (nombre, area, dem, hist, prop, defH, defP) => {
      const mm = v => v / area / 10, aH = acum(defH), aP = acum(defP), dH = aH[aH.length - 1] || 0, dP = aP[aP.length - 1] || 0, red = dH - dP;
      const wH = defH.map(mm), wP = defP.map(mm), t = tPar(wH, wP);
      return { nombre, area, dem: sum(dem), hist: sum(hist), prop: sum(prop), defH: dH, defP: dP, defHmm: mm(dH), defPmm: mm(dP), red, redMm: mm(red), redPct: dH > 1e-9 ? red / dH * 100 : NaN, acH: aH.map(mm), acP: aP.map(mm), t,
        desc: { mediaH: mean(wH), sdH: sd(wH), maxH: Math.max(...wH), semDefH: wH.filter(v => v > 1e-9).length, mediaP: mean(wP), sdP: sd(wP), maxP: Math.max(...wP), semDefP: wP.filter(v => v > 1e-9).length, n: wH.length } };
    };
    const sectores = r.sectores.map(s => Object.assign({ id: s.id, variedad: s.variedad }, fila(s.nombre, s.area, s.dem, s.hist, s.prop, s.defH, s.defP)));
    const f = r.finca, finca = fila('Finca', r.areaTot, f.dem, f.hist, f.prop, f.defH, f.defP);
    return { sectores, finca };
  }
  /** Estadística de varias temporadas: t pareada (semanas de todas las temporadas, por sector y finca) y descriptivos por sector */
  function estadistica(temps) {
    if (!temps.length) return null;
    const ids = temps[0].ids, porSector = ids.map((id, k) => {
      const wH = [], wP = []; temps.forEach(r => { const s = r.sectores[k]; s.defH.forEach((v, i) => { wH.push(s.mm(v)); wP.push(s.mm(s.defP[i])); }); });
      const reds = temps.map(r => r.resumen.sectores[k].redPct).filter(esNum);
      return { id, nombre: temps[0].sectores[k].nombre, t: tPar(wH, wP), n: wH.length, mediaH: mean(wH), sdH: sd(wH), mediaP: mean(wP), sdP: sd(wP), redPctMedia: mean(reds), redPctSd: sd(reds) };
    });
    const wH = [], wP = []; temps.forEach(r => { r.finca.defH.forEach((v, i) => { wH.push(v / r.areaTot / 10); wP.push(r.finca.defP[i] / r.areaTot / 10); }); });
    const reds = temps.map(r => r.resumen.finca.redPct).filter(esNum);
    const sw = [], sp = []; temps.forEach(r => r.sectores.forEach(s => s.defH.forEach((v, i) => { sw.push(s.mm(v)); sp.push(s.mm(s.defP[i])); })));
    return { porSector, finca: { t: tPar(wH, wP), n: wH.length, mediaH: mean(wH), sdH: sd(wH), mediaP: mean(wP), sdP: sd(wP), redPctMedia: mean(reds), redPctSd: sd(reds) }, sectoresSemanas: { t: tPar(sw, sp), n: sw.length } };
  }

  /**
   * Pares semanales para repetir la prueba t en R (u otro programa): una fila por temporada, sector y semana con el déficit semanal (mm)
   * histórico y propuesto. Es exactamente lo que usa estadistica() (mm por sector, semana a semana). Se agrega la fila «Finca» (déficit de toda la finca en mm).
   */
  function pares(temps) {
    const out = [];
    temps.forEach(r => {
      r.sectores.forEach(s => s.defH.forEach((v, i) => out.push({ temporada: r.anio + '-' + (r.anio + 1), sector: s.nombre, semana: r.semanas[i].label, inicio: r.semanas[i].inicio, defHist: s.mm(v), defProp: s.mm(s.defP[i]) })));
      r.finca.defH.forEach((v, i) => out.push({ temporada: r.anio + '-' + (r.anio + 1), sector: 'Finca', semana: r.semanas[i].label, inicio: r.semanas[i].inicio, defHist: v / r.areaTot / 10, defProp: r.finca.defP[i] / r.areaTot / 10 }));
    });
    return out;
  }
  /** CSV (coma y punto decimal, UTF-8) de los pares: temporada,sector,semana,inicio,deficit_historico_mm,deficit_propuesto_mm */
  function paresCSV(temps) {
    const q = x => { const t = String(x == null ? '' : x); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const f = v => isFinite(v) ? (+v).toFixed(9) : '';
    return ['temporada,sector,semana,inicio,deficit_historico_mm,deficit_propuesto_mm'].concat(pares(temps).map(r => [r.temporada, r.sector, r.semana, r.inicio, f(r.defHist), f(r.defProp)].map(q).join(','))).join('\n') + '\n';
  }

  /* ---------------- datos sintéticos de prueba (3 temporadas) ---------------- */
  /**
   * Genera riegos «de productor» sintéticos: reparto casi uniforme en el tiempo (no sigue la curva de la demanda), con ~82 % del agua de la demanda a 100 % ETc,
   * sesgo a favor de algunos sectores y ruido determinista. El total de cada temporada se limita a ≤ 92 % del agua disponible esa temporada. Sirve para probar la vista; NO son datos reales.
   */
  function sintetico(P, o) {
    o = o || {}; const n = o.n || 3, y0 = +P.finca.inicio.slice(0, 4), regs = []; let sem = 20260 + y0;
    const rnd = () => { sem = (sem * 1664525 + 1013904223) >>> 0; return sem / 4294967296; };
    for (let j = n; j >= 1; j--) {
      const anio = y0 - j, f = fechasTemporada(P.finca, anio), Pk = Object.assign({}, P, { finca: Object.assign({}, P.finca, f) }), Qk = S.paraMotor(Pk);
      const clima = E.serieTemporada(Pk.clima.dias, f.inicio, f.fin, +Pk.finca.lat || -30.71, +Pk.finca.elev || 200, Pk.oferta && Pk.oferta.lluviasAtipicas, Pk.demanda && Pk.demanda.gdd), D = E.demanda(Qk, clima, 'completo');
      const filas = [];
      D.sectores.forEach((s, k) => {
        const sec = P.sectores.find(x => x.id === s.id), pp = E.ppSistema(sec), tot = sum(s.semanas.map(w => w.m3)), nAct = s.semanas.filter(w => w.m3 > 1).length || 1;
        const sesgo = 0.72 + 0.2 * ((k * 7 + j * 3) % 5) / 4;          // 0,72 … 0,92 de la demanda de la temporada
        s.semanas.forEach((w, i) => {
          if (w.m3 <= 1) return;
          const plano = tot / nAct, v = (0.35 * w.m3 + 0.65 * plano) * sesgo * (0.9 + 0.2 * rnd());   // casi parejo en el tiempo
          filas.push({ sec, pp, s, i, v });
        });
      });
      // el productor solo puede regar lo que tiene esa semana: el reparto casi uniforme se entrega con la física real (tranque, pozo por necesidad, horas de riego)
      // y el total se limita al 92 % del agua disponible de la temporada (tranque inicial + canal + pozo)
      const of = ofertaTemporada(P, Qk, clima).of, inp = LPR.desdeProyecto(Qk, { of }, D, {}, {}), disp = E.ofertaDisponible(Qk, of).total;
      const totF = sum(filas.map(q => q.v)), esc = totF > 0 ? Math.min(1, 0.92 * disp / totF) : 1, req = D.sectores.map(s => s.semanas.map(() => 0));
      filas.forEach(q => { req[D.sectores.indexOf(q.s)][q.i] = q.v * esc; });
      const ent = LPR.simularPlan(inp, req).x;
      filas.forEach(q => { const k = D.sectores.indexOf(q.s), v = ent[k][q.i]; if (!(v > 0.5)) return; const riegos = 2 + Math.floor(rnd() * 2), horas = v / (q.pp * q.s.area * 10) / riegos; regs.push({ temp: anio, fecha: E.addDays(D.semanas[q.i].inicio, 2), sectorId: q.s.id, m3: +v.toFixed(1), riegos, horas: +horas.toFixed(2) }); });
    }
    return regs;
  }

  const API = { COLUMNAS, PROPUESTAS, temporadaDeFecha, desplazar, fechasTemporada, volumenRegistro, importar, semanalHistorico, temporadasConDatos, ofertaTemporada, correrTemporada, resumirTemporada, estadistica, pares, paresCSV, sintetico, tPar };
  if (isNode) module.exports = API; else root.Hist4 = API;
})(typeof window !== 'undefined' ? window : globalThis);
