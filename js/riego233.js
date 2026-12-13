/* CREA RIEGO · v2.34 · Núcleo del módulo de riego (sin DOM; funciona en navegador y en Node). Se AGREGA al motor: no cambia ninguna fórmula existente.
 *
 *  A) ALGORITMO DE DECISIÓN según el agua disponible (cobertura C = oferta disponible / demanda bruta, por sector y para la finca):
 *       C_sem   = riego posible / demanda de la semana en curso (con tranque, pozo y evaporación, como «Agua disponible»)
 *       C_resto = riego posible / demanda desde la semana en curso hasta fin de temporada (proyección con oferta, tranque y demanda futura)
 *       C_temp  = lo mismo para la temporada completa
 *     C de decisión = el menor de C_sem y C_resto, con el método más exigente (mayor demanda) entre los que tienen datos propios.
 *     Tabla de decisión (umbrales editables, por defecto 1,0 y 0,7): ver TABLA_DECISION.
 *  B) PLANILLA («TESIS EXCEL», hoja por sector): frecuencia y tiempo de riego por semana y método, diario:
 *       ETc = Kc·ETo;  Hw parte en CC_perfil = (CC/100)·Da·prof;  Hw = Hw_anterior − ETc;
 *       si (CC_perfil − Hw) ≥ máx. ETc diaria de la semana → «RIEGO» y Hw vuelve a CC_perfil;
 *       FRECUENCIA = días de la semana / días con RIEGO;  TIEMPO (h) = máx. ETc diaria de la semana / (PP·Ea·CU·Es)  (la planilla divide la ETc, no la bruta).
 *  B2) v2.34 · CRITERIO POR DEFECTO «Planilla · semana completa (dinámico)» (criterio 'semanal'): el criterio de la planilla, pero con la ventana de la ETc máxima fija a la SEMANA COMPLETA
 *       (los 7 días de esa semana; cada semana tiene su propia ETc máxima diaria). Diario, por sector y método: Hw parte en CC_perfil (primer día o GDD = 0 → lleno, «RIEGO»);
 *       Hw_hoy = Hw_ayer − ETc_hoy; se riega (Hw vuelve a CC_perfil) cuando (CC_perfil − Hw_hoy) ≥ U_semana, con U_semana = f · ETc máx. diaria de la semana;
 *       si no, «NO RIEGO». EMPATES: la comparación lleva tolerancia numérica, déficit ≥ U − 1e‑9, para que una igualdad exacta (p. ej. el día de la ETc máxima tras un riego) se resuelva
 *       siempre igual, a favor de regar, sin depender del último decimal. Parámetros: f (por defecto 1,0 = la planilla; global y opcional por sector: «riega cuando el déficit acumulado
 *       alcanza f veces la ETc máxima diaria de la semana») e intervalo mínimo y máximo entre riegos en días (por defecto sin límite; el mínimo impide regar antes, el máximo obliga a regar).
 *       Frecuencia = días de la semana / días con riego; tiempo (h/riego) = ETc máx. de la semana / (PP·Ea·CU·Es), igual que la planilla.
 *       Se mantienen 'planilla' (exacta: ventana del Excel, para validar) y 'mad' (agotamiento permitido).
 *  C) FUENTE DE LOS RIEGOS por sector: plataforma | histórico | ingresado por el usuario. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine;
  if (isNode) require('./calc213.js');
  const sum = E.sum, esNum = v => typeof v === 'number' && isFinite(v);
  const hoyISO = () => new Date().toISOString().slice(0, 10);
  const NOM = { tabla: 'Tabulado', iaf: 'IAF', ndvi: 'NDVI', fi: 'FI' };
  const METODOS = ['tabla', 'iaf', 'ndvi', 'fi'];
  /** Orden de precisión (tesis): FI con sonda > NDVI > IAF > Tabulado */
  const ORDEN_PRECISION = ['fi', 'ndvi', 'iaf', 'tabla'];

  /* =================== B) Planilla: frecuencia y tiempo de riego =================== */
  /** Equipo de riego: precipitación (mm/h) = (caudal emisor / distancia entre goteros / distancia entre hileras) · n.º de líneas (ej. 4 L/h, 0,8 m, 2,2 m, 1 línea → 2,27 mm/h) */
  const r15 = x => +x.toPrecision(15);
  const DESFASE = { tabla: 1, fi: 1, ndvi: 2, iaf: 2 };
  const ppEquipo = (q, dg, eh, lineas) => (+q / +dg / +eh) * (+lineas || 1);
  /** Agua en el perfil a capacidad de campo (mm) = (CC_vol/100)·Da·prof_raíz (ej. 28 %, 1,35, 400 mm → 151,2 mm) */
  const ccPerfil = (ccVol, da, prof) => ccVol / 100 * da * prof;
  /**
   * Balance diario y resumen semanal de UN método de un sector.
   * dias: [{ sem (n.º de semana, desde 1 o 0), etc (mm/d), reset? (true = Hw vuelve a CC, p. ej. GDD acumulados = 0) }]
   * o: { cc (mm), pp (mm/h), ea, cu, es, criterio: 'semanal' (v2.34: semana completa, factor f, intervalos) | 'planilla' | 'mad', factor, intMin, intMax, ventana: 'resto' (como la planilla, por defecto) | 'semana', desfase (días, 1 Tabulado/FI, 2 NDVI/IAF), nap (mm, solo MAD), umbral (mm, solo MAD) }
   * Devuelve { dias:[{ hw, riego }], semanas:[{ sem, dias, riegos, frecuencia, etcMax, etcSem, umbral, tiempo }], intervalos:[días entre riegos consecutivos] }.
   */
  /** Umbral de la planilla en el día i: máx. ETc de los días de la misma semana desde k días antes */
  function umbralResto(dias, i, k) { let m = -Infinity; for (let j = Math.max(0, i - k); j < dias.length; j++) { if (dias[j].sem === dias[i].sem && dias[j].etc > m) m = dias[j].etc; } return m; }
  const EPS_EMPATE = 1e-9;
  const CRITERIOS = { semanal: 'Planilla · semana completa (dinámico)', planilla: 'Planilla exacta (ventana del Excel, para validar)', mad: 'Agotamiento permitido (MAD)' };
  const CRITERIO_DEF = 'semanal';
  const critDe = prog => { const c = prog && prog.criterio233; return CRITERIOS[c] ? c : CRITERIO_DEF; };
  const posNum = v => v != null && v !== '' && isFinite(+v) && +v > 0;
  /** Factor f de un sector: el del sector si existe, si no el global, si no 1,0 */
  const factorDe = (prog, sid) => { prog = prog || {}; const ps = (prog.factorSec233 || {})[sid]; return posNum(ps) ? +ps : posNum(prog.factor233) ? +prog.factor233 : 1; };
  /** Intervalo mínimo y máximo entre riegos (días); null = sin límite */
  const intervalosDe = prog => { prog = prog || {}; const a = posNum(prog.intMin233) ? Math.round(+prog.intMin233) : null, b = posNum(prog.intMax233) ? Math.round(+prog.intMax233) : null; return { min: a, max: b }; };
  function planillaMetodo(dias, o) {
    const crit = CRITERIOS[o.criterio] ? o.criterio : 'planilla', ef = o.ea * o.cu * o.es, denom = o.pp * ef, k = o.desfase == null ? 1 : +o.desfase, completa = o.ventana === 'semana';
    const f = crit === 'semanal' && posNum(o.factor) ? +o.factor : 1, iMin = posNum(o.intMin) ? Math.round(+o.intMin) : null, iMax = posNum(o.intMax) ? Math.round(+o.intMax) : null;
    const maxSem = {}, etcSem = {}; dias.forEach(d => { maxSem[d.sem] = Math.max(maxSem[d.sem] ?? -Infinity, d.etc); etcSem[d.sem] = (etcSem[d.sem] || 0) + d.etc; });
    // Umbral de reposición del día i. «semana»: máx. ETc de toda la semana. «resto» (como la planilla): máx. ETc de los días de la semana desde k días antes
    // (en la hoja, MAXIFS(O{r-k}:O…, semana, semana) parte k filas sobre el día: k = 1 en Tabulado y FI, 2 en NDVI e IAF).
    const umbral = i => crit === 'semanal' ? f * maxSem[dias[i].sem] : completa ? maxSem[dias[i].sem] : umbralResto(dias, i, k);
    let hw = o.cc, ult = 0; const out = [], gaps = [];
    dias.forEach((d, i) => {
      let riego;
      if (i === 0 || d.reset) { hw = o.cc; riego = true; }
      else {
        const h = hw - d.etc, desde = i - ult;
        if (crit === 'semanal') {
          riego = (o.cc - h) >= umbral(i) - EPS_EMPATE;                // empate exacto → riega
          if (iMin != null && desde < iMin) riego = false;             // intervalo mínimo: aún no se puede regar
          if (iMax != null && desde >= iMax) riego = true;             // intervalo máximo: hay que regar
        } else riego = crit === 'planilla' ? r15(o.cc - h) >= r15(umbral(i)) : h < o.nap;  // Excel compara con 15 cifras significativas (hay igualdades exactas: el día de ETc máxima tras un riego)
        hw = riego ? h + (o.cc - h) : h;  // la planilla lo escribe así: (Hw − ETc) + (CC − (Hw − ETc))
      }
      if (riego) { if (i > 0) gaps.push(i - ult); ult = i; }
      out.push({ hw, riego });
    });
    const sems = [...new Set(dias.map(d => d.sem))].sort((a, b) => a - b).map(s => {
      const idx = dias.map((d, i) => d.sem === s ? i : -1).filter(i => i >= 0), nR = idx.filter(i => out[i].riego).length, etcMax = maxSem[s];
      const tiempo = crit !== 'mad' ? etcMax / denom : (nR && o.umbral != null ? o.umbral / denom : null);
      // v2.34.1: calendario entero de la semana (días con riego, desde 0 = primer día) → n.º de riegos e intervalos enteros; «frecuencia» sigue siendo el promedio de la planilla
      const offs = idx.map((g, j) => out[g].riego ? j : -1).filter(j => j >= 0), fe = E.frecuenciaEntera({ riegos: nR, dias: idx.length, offsets: offs, inicio: dias[idx[0]].fecha });
      return { sem: s, dias: idx.length, riegos: nR, frec: fe, frecuencia: nR ? idx.length / nR : null, etcMax, etcSem: etcSem[s], umbral: crit === 'semanal' ? f * etcMax : crit === 'planilla' ? etcMax : o.umbral ?? null, tiempo };
    });
    return { dias: out, semanas: sems, intervalos: gaps };
  }
  /** Histograma de intervalos entre riegos: { dias: n.º de riegos con ese intervalo } */
  function distribucionIntervalos(gaps) { const h = {}; gaps.forEach(g => { h[g] = (h[g] || 0) + 1; }); return h; }
  /**
   * Tabla «Tiempo y frecuencia de riego por método» de todos los sectores.
   * an: Engine.demandaMetodos(Q, clima, 'completo') (ETc al 100 %, sin lluvia). Devuelve { sectores:[{ id, nombre, metodos:{ tabla:{ semanas:[…] }, … }, pp, ef, cc }] }.
   */
  function tablaTiempoFrecuencia(Q, an, o) {
    o = o || {}; const prog = Q.programa || {}, crit = CRITERIOS[o.criterio] ? o.criterio : critDe(prog), ini = Q.finca.inicio, iv = intervalosDe({ intMin233: o.intMin ?? prog.intMin233, intMax233: o.intMax ?? prog.intMax233 });
    return {
      criterio: crit, intMin: iv.min, intMax: iv.max,
      sectores: (Q.sectores || []).map(sec => {
        const su = E.sueloSector(sec, Q.demanda), efs = E.eficienciaSector(sec, Q.demanda), pp = E.ppSistema(sec), metodos = {}, factor = o.factor != null ? (posNum(o.factor) ? +o.factor : 1) : factorDe(prog, sec.id);
        an.forEach(M => {
          const s = M.D.sectores.find(x => x.id === sec.id); if (!s) return;
          const dias = s.dias.map((d, i) => ({ sem: Math.floor(E.diffDays(ini, d.fecha) / 7) + 1, etc: d.etc, reset: d.gdd === 0, fecha: d.fecha }));
          const r = planillaMetodo(dias, { cc: su.ccPerfil, pp, ea: efs.ea, cu: efs.cu, es: efs.es, criterio: crit, factor, intMin: iv.min, intMax: iv.max, ventana: o.ventana || prog.ventana233 || 'resto', desfase: DESFASE[M.m], nap: su.nap, umbral: su.umbral });
          metodos[M.m] = { semanas: r.semanas, intervalos: r.intervalos, ok: (M.sectores[sec.id] || {}).ok !== false, origen: (M.sectores[sec.id] || {}).origen || '' };
        });
        return { id: sec.id, nombre: sec.nombre, variedad: sec.variedad, areaHa: +sec.areaHa || 0, metodos, pp, ef: efs.ef, ea: efs.ea, cu: efs.cu, es: efs.es, cc: su.ccPerfil, factor };
      })
    };
  }

  /* =================== B3) v2.34 · Comparador de los 4 métodos de demanda =================== */
  const METODOS_CMP = ['tabla', 'iaf', 'ndvi', 'fi'];
  /** Métodos encendidos (por defecto los 4). prog.activos233 = { tabla:bool, … } */
  const activosDe = prog => { const a = (prog && prog.activos233) || {}; return METODOS_CMP.filter(m => a[m] !== false); };
  /**
   * Comparador por sector y semana a partir de la tabla de tiempo y frecuencia (T) — solo los métodos encendidos.
   * Por método y semana: frecuencia (cada X días), tiempo (h/riego), riegos por semana, lámina bruta = riegos·tiempo·PP (mm), volumen = lámina·superficie·10 (m³), ETc semanal (mm).
   * Totales de temporada por método y por unidad (sector o finca). Oferta semanal (m³) repartida por superficie. o: { activos:[…], oferta:[{canal,pozo}], recomendados:{ id: método } }
   */
  function compararMetodos(T, o) {
    o = o || {}; const act = o.activos || METODOS_CMP, nSem = Math.max(0, ...T.sectores.flatMap(s => Object.values(s.metodos).flatMap(m => m.semanas.map(w => w.sem))));
    const areaTot = sum(T.sectores.map(s => s.areaHa)) || 1, of = (o.oferta || []).map(w => (w.canal || 0) + (w.pozo || 0));
    const sectores = T.sectores.map(sec => {
      const metodos = {};
      act.forEach(m => {
        const M = sec.metodos[m]; if (!M) return;
        const sem = Array.from({ length: nSem }, (_, i) => {
          const w = M.semanas.find(q => q.sem === i + 1); if (!w) return { sem: i + 1, frecuencia: null, frec: E.frecuenciaEntera({ riegos: 0 }), tiempo: null, riegos: 0, laminaMm: 0, volM3: 0, etcMm: 0, umbral: null };
          const lam = w.riegos * (w.tiempo || 0) * sec.pp;
          return { sem: i + 1, frecuencia: w.frecuencia, frec: w.frec, tiempo: w.tiempo, riegos: w.riegos, laminaMm: lam, volM3: lam * sec.areaHa * 10, etcMm: w.etcSem || 0, umbral: w.umbral, dias: w.dias };
        });
        metodos[m] = { semanas: sem, total: { etcMm: sum(sem.map(x => x.etcMm)), laminaMm: sum(sem.map(x => x.laminaMm)), volM3: sum(sem.map(x => x.volM3)), riegos: sum(sem.map(x => x.riegos)), horas: sum(sem.map(x => x.riegos * (x.tiempo || 0))) } };
      });
      return { id: sec.id, nombre: sec.nombre, areaHa: sec.areaHa, metodos, oferta: Array.from({ length: nSem }, (_, i) => (of[i] || 0) * sec.areaHa / areaTot), recomendado: (o.recomendados || {})[sec.id] || null };
    });
    // finca: suma de sectores (volumen, riegos, horas) por método
    const fm = {}; act.forEach(m => {
      const ss = sectores.filter(x => x.metodos[m]); if (!ss.length) return;
      const sem = Array.from({ length: nSem }, (_, i) => ({ sem: i + 1, volM3: sum(ss.map(x => x.metodos[m].semanas[i].volM3)), riegos: sum(ss.map(x => x.metodos[m].semanas[i].riegos)), tiempo: sum(ss.map(x => x.metodos[m].semanas[i].tiempo || 0)) / ss.length,
        laminaMm: sum(ss.map(x => x.metodos[m].semanas[i].laminaMm * x.areaHa)) / (sum(ss.map(x => x.areaHa)) || 1), etcMm: sum(ss.map(x => x.metodos[m].semanas[i].etcMm * x.areaHa)) / (sum(ss.map(x => x.areaHa)) || 1) }));
      fm[m] = { semanas: sem, total: { volM3: sum(ss.map(x => x.metodos[m].total.volM3)), riegos: sum(ss.map(x => x.metodos[m].total.riegos)), horas: sum(ss.map(x => x.metodos[m].total.horas)), etcMm: sum(ss.map(x => x.metodos[m].total.etcMm * x.areaHa)) / (sum(ss.map(x => x.areaHa)) || 1), laminaMm: sum(ss.map(x => x.metodos[m].total.laminaMm * x.areaHa)) / (sum(ss.map(x => x.areaHa)) || 1) } };
    });
    return { activos: act, nSem, sectores, finca: { metodos: fm, oferta: Array.from({ length: nSem }, (_, i) => of[i] || 0), recomendado: o.recomendadoFinca || null } };
  }

  /* =================== A) Algoritmo de decisión =================== */
  const UMBRALES_DEF = { suficiente: 1.0, escasa: 0.7 };
  const umbrales = u => { u = u || {}; const a = +u.suficiente, b = +u.escasa; const s = a > 0 && isFinite(a) ? a : UMBRALES_DEF.suficiente; let e = b > 0 && isFinite(b) ? b : UMBRALES_DEF.escasa; if (e >= s) e = Math.max(0.05, s - 0.05); return { suficiente: s, escasa: e }; };
  /** Tabla de decisión documentada (se muestra en pantalla). `u` = umbrales vigentes. */
  function tablaDecision(u) {
    u = umbrales(u); const f = v => v.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    return [
      { nivel: 'suficiente', etiqueta: 'Agua suficiente', cond: `C ≥ ${f(u.suficiente)} con el método más exigente`, metodo: 'El más preciso con datos propios: FI con sonda > NDVI > IAF > Tabulado', estrategia: 'Riego completo (100 % ETc) para mantener la producción', est: 'completo' },
      { nivel: 'ajustada', etiqueta: 'Agua ajustada', cond: `${f(u.escasa)} ≤ C < ${f(u.suficiente)}`, metodo: 'El que mejor refleja el vigor real (FI con sonda o NDVI) para no sobre‑regar; si no hay, IAF o Tabulado con aviso', estrategia: 'RDC por variedad en las etapas tolerantes (proteger floración‑cuaje, según la tesis)', est: 'rdc' },
      { nivel: 'escasa', etiqueta: 'Agua escasa', cond: `C < ${f(u.escasa)}`, metodo: 'Igual que en agua ajustada (vigor real) para no gastar agua de más', estrategia: 'RDS + priorización de sectores (programación lineal de «Si el agua no alcanza») y pérdida de rendimiento FAO‑33', est: 'rds' },
      { nivel: 'anticipar', etiqueta: 'Aviso de temporada', cond: 'La semana alcanza (C_sem ≥ umbral) pero la proyección del resto de la temporada no (C_resto < umbral)', metodo: 'Sin cambio', estrategia: 'Empezar el RDC antes para guardar agua en el tranque para las etapas críticas', est: null }
    ];
  }
  const nivelAgua = (C, u) => { u = umbrales(u); return !isFinite(C) ? 'suficiente' : C >= u.suficiente - 1e-9 ? 'suficiente' : C >= u.escasa - 1e-9 ? 'ajustada' : 'escasa'; };
  /** Método de Kc recomendado según el nivel de agua y los datos propios del sector (datos: { fi, ndvi, iaf, tabla }) */
  function elegirMetodo(nivel, datos) {
    const tiene = k => k === 'tabla' || !!(datos && datos[k]);
    if (nivel === 'suficiente') {
      const m = ORDEN_PRECISION.find(tiene);
      return { m, faltaVigor: false, motivo: `hay agua de sobra: se usa el método más preciso con datos propios (${NOM[m]}) para regar completo y mantener la producción` };
    }
    const m = ['fi', 'ndvi'].find(tiene);
    if (m) return { m, faltaVigor: false, motivo: `el agua ${nivel === 'escasa' ? 'es escasa' : 'está ajustada'}: ${NOM[m]} refleja el vigor real del viñedo y evita sobre‑regar` };
    const m2 = ['iaf', 'tabla'].find(tiene);
    return { m: m2, faltaVigor: true, motivo: `el agua ${nivel === 'escasa' ? 'es escasa' : 'está ajustada'} y no hay NDVI ni sonda: se usa ${NOM[m2]}, que puede sobre‑regar. Consigue imágenes NDVI (Satélite) o una sonda para afinar` };
  }
  const ESTRATEGIA = { suficiente: 'completo', ajustada: 'rdc', escasa: 'rds' };
  /**
   * Decisión pura de una unidad (sector o finca).
   * e: { cSem, cResto, cTemp, datos:{fi,ndvi,iaf,tabla}, tranque:boolean } con C del método más exigente.
   */
  function decidir(e, u) {
    u = umbrales(u); const cRef = Math.min(isFinite(e.cSem) ? e.cSem : 1, isFinite(e.cResto) ? e.cResto : 1);
    const nivel = nivelAgua(cRef, u), met = elegirMetodo(nivel, e.datos), est = ESTRATEGIA[nivel];
    const anticipar = (isFinite(e.cSem) ? e.cSem : 1) >= u.suficiente - 1e-9 && isFinite(e.cResto) && e.cResto < u.suficiente - 1e-9;
    const notas = [];
    if (anticipar) notas.push(e.tranque ? 'La semana alcanza pero la temporada no: empieza el RDC antes para guardar agua en el tranque para floración‑cuaje y envero.' : 'La semana alcanza pero la temporada no: empieza el RDC antes (no hay tranque; el ahorro evita llegar sin agua al envero).');
    if (nivel === 'escasa') notas.push('Prioriza sectores con «Si el agua no alcanza» (Balance) y contrasta la pérdida de rendimiento con la producción.');
    if (nivel === 'ajustada') notas.push('Aplica el RDC solo en las etapas tolerantes; no recortes floración‑cuaje.');
    return { nivel, cRef, metodo: met.m, motivoMetodo: met.motivo, faltaVigor: met.faltaVigor, estrategia: est, anticipar, notas };
  }

  /** Datos propios por sector (no cuenta los valores supuestos de la planilla) */
  function datosSector(s, hoy, o) {
    o = o || {}; const N = o.nFechas ?? 3, vent = o.ventana ?? 60;
    return {
      tabla: true,
      iaf: (s.iafMediciones || []).some(x => x.lbp && x.lbp.length),
      ndvi: (s.ndviSerie || []).filter(p => esNum(p.ndvi) && p.fecha <= hoy && E.diffDays(p.fecha, hoy) <= vent).length >= N,
      fi: !!(s.fiMensual && Object.values(s.fiMensual).some(v => +v > 0))
    };
  }
  const ratio = (riego, dem) => dem > 1e-9 ? riego / dem : 1;
  const semIdx = (R, hoy) => { const i = R.semanas.findIndex(w => hoy >= w.inicio && hoy <= w.fin); return i >= 0 ? i : (hoy < R.semanas[0].inicio ? 0 : R.semanas.length - 1); };

  /** Pérdida de rendimiento FAO‑33 de un sector con una estrategia, dada la oferta que le corresponde (repartida por superficie) */
  function perdidaEstrategia(Q, R, sec, M, est, ky) {
    const s = M.D.sectores.find(x => x.id === sec.id); if (!s) return null;
    const reglas = Q.demanda.reglas, areaTot = sum((Q.sectores || []).map(x => +x.areaHa || 0)), f = areaTot > 0 ? (+sec.areaHa || 0) / areaTot : 1;
    const etc = {}, serie = s.semanas.map(w => { const e = w.etapa === 'S0' ? 'S1' : w.etapa, p = E.pctEstrategia(est, s.variedad, e, reglas); if (w.m3 > 0) etc[e] = (etc[e] || 0) + w.m3; return w.m3 * p / 100; });
    const e0 = E.escalarOferta(Q, R.of, f), sim = E.simular(e0.P, e0.of, serie), cob = sim.cobertura, et = {};
    // ETa de cada etapa = lo que la estrategia pide cada semana × la fracción de esa semana que el agua alcanza a cubrir (el déficit cae donde el agua se acaba, no parejo)
    s.semanas.forEach((w, i) => { const e = w.etapa === 'S0' ? 'S1' : w.etapa; if (!(w.m3 > 0)) return; const r = sim.rows[i], fr = r.demanda > 1e-9 ? r.riego / r.demanda : 1; et[e] = et[e] || { etc: etc[e], eta: 0 }; et[e].eta += serie[i] * fr; });
    const r = E.perdidaFAO33(et, ky), rd = E.rendimientoSector(sec), prodKg = esNum(rd.kgHa) ? rd.kgHa * (+sec.areaHa || 0) : NaN;
    return { est, pct: r.perdida * 100, kg: esNum(prodKg) ? r.perdida * prodKg : NaN, prodKg, m3: sum(serie), cobertura: cob };
  }
  /**
   * Evaluación completa: situación del agua, método y estrategia por sector y para la finca.
   * Q: proyecto para el motor (Estado.paraMotor); R: Engine.calcular(Q). o: { hoy, an, conLP }.
   */
  function evaluarAgua(Q, R, o) {
    o = o || {}; const hoy = o.hoy || hoyISO(), u = umbrales(Q.demanda && Q.demanda.decision233), i = semIdx(R, hoy);
    const secs = Q.sectores || [], of = R.of, ofTot = sum(of.map(w => w.canal + w.pozo)) + (Q.oferta && Q.oferta.tranque && Q.oferta.tranque.activo ? (+Q.oferta.tranque.volIni || 0) : 0);
    const base = { umbrales: u, semana: i, hoy, semanaLabel: R.semanas[i] ? R.semanas[i].label : '', sectores: [], finca: null, sinOferta: !(ofTot > 0), tabla: tablaDecision(u) };
    if (!secs.length) return base;
    const an = o.an || E.demandaMetodos(Q, R.clima, 'completo'), ky = Object.assign({}, E.KY_DEF, (Q.demanda.apagar213 && Q.demanda.apagar213.ky) || {});
    const tranque = !!(Q.oferta && Q.oferta.tranque && Q.oferta.tranque.activo), datos = {}; secs.forEach(s => { datos[s.id] = datosSector(s, hoy); });
    const unidad = (id, nombre) => {
      const sel = E.seleccionDemanda(Q, of, an, id), ids = sel.ids, dat = id === 'todos' ? Object.fromEntries(METODOS.map(m => [m, ids.every(x => datos[x][m])])) : datos[id];
      const metodos = sel.metodos.filter(x => x.disponible && x.sim).map(x => {
        const rows = x.sim.rows, dem = rows.map(r => r.demanda), rg = rows.map(r => r.riego);
        return { m: x.m, nombre: x.nombre, propio: !!dat[x.m] && !x.parcial, parcial: x.parcial, origen: x.origen, brutaM3: x.brutaM3, brutaMm: x.brutaMm,
          cSem: ratio(rg[i], dem[i]), cResto: ratio(sum(rg.slice(i)), sum(dem.slice(i))), cTemp: x.cobertura, demSemM3: dem[i], demSemMm: x.serie.bruta[i], ofertaTemp: x.sim.canal + x.sim.pozo, deficitM3: x.deficit };
      });
      const propios = metodos.filter(x => x.propio), ref = propios.length ? propios : metodos.filter(x => x.m === 'tabla');
      const peor = ref.slice().sort((a, b) => Math.min(a.cSem, a.cResto) - Math.min(b.cSem, b.cResto))[0] || { cSem: 1, cResto: 1, cTemp: 1, m: 'tabla' };
      const cSem = Math.min(...ref.map(x => x.cSem)), cResto = Math.min(...ref.map(x => x.cResto)), cTemp = Math.min(...ref.map(x => x.cTemp));
      const d = decidir({ cSem, cResto, cTemp, datos: dat, tranque }, u);
      return Object.assign({ id, nombre, ids, metodos, cSem, cResto, cTemp, exigente: peor.m, areaHa: sel.areaSel, datos: dat }, d);
    };
    const lista = secs.map(s => unidad(s.id, s.nombre));
    // lámina de la semana en curso y pérdida de rendimiento con la estrategia decidida y con las demás
    const perd = {}, lam = {};
    lista.forEach(U => {
      const sec = secs.find(s => s.id === U.id), M = an.find(x => x.m === U.metodo), dS = M && M.D.sectores.find(x => x.id === U.id);
      U.estrategias = {}; ['completo', 'rdc', 'rds'].forEach(est => { U.estrategias[est] = perdidaEstrategia(Q, R, sec, M, est, ky); });
      U.perdida = U.estrategias[U.estrategia]; perd[U.id] = U.estrategias;
      if (dS) { const w = dS.semanas[i], p = E.pctEstrategia(U.estrategia, dS.variedad, w.etapa === 'S0' ? 'S1' : w.etapa, Q.demanda.reglas); U.lamina = { pct: p, mm: w.db * p / 100, m3: w.m3 * p / 100, completoMm: w.db, completoM3: w.m3, etapa: w.etapa }; lam[U.id] = U.lamina; }
    });
    const F = unidad('todos', 'Toda la finca');
    const pesoKg = lista.every(U => U.perdida && esNum(U.perdida.prodKg) && U.perdida.prodKg > 0), peso = U => pesoKg ? U.perdida.prodKg : (+U.areaHa || 0);
    const agg = est => { const W = sum(lista.map(peso)); if (!(W > 0)) return null; const p = sum(lista.map(U => (U.estrategias[est] ? U.estrategias[est].pct : 0) * peso(U))) / W; return { est, pct: p, kg: pesoKg ? sum(lista.map(U => U.estrategias[est].kg)) : NaN, prodKg: pesoKg ? sum(lista.map(U => U.perdida.prodKg)) : NaN }; };
    F.estrategias = { completo: agg('completo'), rdc: agg('rdc'), rds: agg('rds') }; F.perdida = F.estrategias[F.estrategia];
    F.lamina = { mm: sum(lista.map(U => U.lamina ? U.lamina.m3 : 0)) / Math.max(1e-9, sum(lista.map(U => +U.areaHa || 0)) * 10), m3: sum(lista.map(U => U.lamina ? U.lamina.m3 : 0)), completoM3: sum(lista.map(U => U.lamina ? U.lamina.completoM3 : 0)) };
    // programación lineal (solo con agua escasa): pérdida con el reparto óptimo vs «Prioridad»
    if (F.nivel === 'escasa' && o.conLP !== false) {
      try {
        const LPR = isNode ? require('./lpriego.js') : root.LPR; const ap = Q.demanda.apagar213 || {}, Dm = an.find(x => x.m === (ap.metodo || F.metodo)) || an[0];
        const comp = LPR.comparar(Q, R, Dm.D, { precio: ap.precio, ky: ap.ky, pesos: ap.pesos, valor: ap.valor, piso: ap.piso }, { piso: 'min', minApagado: 1, modo: 'valor', usarPozo: true, usarHoras: true });
        if (comp && comp.lp && comp.lp.x) F.lp = { unidad: comp.inp.unidad, lp: comp.lp.perdida, prioridad: comp.prio.perdida };
      } catch (e) { F.lp = null; }
    }
    return Object.assign(base, { sectores: lista, finca: F, an });
  }

  /* =================== C) Fuente de los riegos =================== */
  const FUENTES = { plataforma: 'Plataforma (se actualiza con clima, NDVI, sondas)', historico: 'Histórico (riegos registrados de temporadas anteriores)', manual: 'Ingresado por el usuario (tiempos y frecuencias manuales)' };
  /** Fuente del sector: la elegida; si no hay elección, «manual» cuando ya hay ajustes del productor (comportamiento anterior) y «plataforma» en el resto */
  function fuenteDe(P, sid) {
    const f = ((P.programa || {}).fuente233 || {}).porSector || {}; if (FUENTES[f[sid]]) return f[sid];
    const aj = (P.programa || {}).ajustes || {}; return Object.keys(aj).some(k => k.startsWith(sid + '|')) ? 'manual' : 'plataforma';
  }
  /** Riego histórico (m³ por sector y semana): promedio de las temporadas anteriores con registros, alineadas por semana de la temporada */
  const memoH = { regs: null, key: '', val: null };
  function histSemanal(P, sectores, semanas) {
    const regs0 = (P.hist4 && P.hist4.regs) || [], key = sectores.map(s => s.id + ':' + (+s.areaHa || 0)).join(',') + '|' + semanas.length + '|' + (semanas[0] ? semanas[0].inicio : '') + '|' + regs0.length;
    if (memoH.regs === regs0 && memoH.key === key) return memoH.val;
    const val = histSemanal0(P, sectores, semanas); memoH.regs = regs0; memoH.key = key; memoH.val = val; return val;
  }
  function histSemanal0(P, sectores, semanas) {
    const H4 = isNode ? require('./hist4.js') : root.Hist4, regs = (P.hist4 && P.hist4.regs) || [], cur = +P.finca.inicio.slice(0, 4);
    const temps = [...new Set(regs.map(r => r.temp))].filter(t => esNum(t) && t < cur).sort((a, b) => a - b);
    if (!temps.length || !H4) return { temps: [], H: sectores.map(() => semanas.map(() => null)), n: sectores.map(() => 0) };
    const desp = (f, d) => { const y = +f.slice(0, 4) - d; const x = y + f.slice(4); return x === (y + '-02-29') && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? y + '-02-28' : x; };
    const acc = sectores.map(() => semanas.map(() => 0)), cnt = sectores.map(() => semanas.map(() => 0)), nReg = sectores.map(() => 0);
    temps.forEach(t => {
      const sT = semanas.map(w => ({ inicio: desp(w.inicio, cur - t), fin: desp(w.fin, cur - t) })), r = H4.semanalHistorico(regs.filter(x => x.temp === t), sectores, sT);
      sectores.forEach((s, k) => { const tiene = regs.some(x => x.temp === t && (!x.sectorId || x.sectorId === s.id)); if (!tiene) return; nReg[k]++; semanas.forEach((_, i) => { acc[k][i] += r.H[k][i]; cnt[k][i]++; }); });
    });
    return { temps, H: acc.map((a, k) => a.map((v, i) => cnt[k][i] ? v / cnt[k][i] : null)), n: nReg };
  }
  /**
   * Volumen efectivo (m³) por sector y semana según la fuente de cada sector. Con «plataforma» (sin ajustes) es el plan; con «manual», el ajuste del productor
   * (y el plan en las semanas sin ajuste); con «histórico», el promedio de temporadas anteriores (y el plan donde no hay registros).
   */
  function efectivoPorFuente(R, P) {
    const aj = (P.programa && P.programa.ajustes) || {}; let hist = null;
    return R.prog.map((s, k) => s.semanas.map((w, i) => {
      const f = fuenteDe(P, s.id);
      if (f === 'plataforma') return w.m3;
      if (f === 'historico') { if (!hist) hist = histSemanal(P, R.prog.map(x => (P.sectores || []).find(q => q.id === x.id) || { id: x.id }), R.semanas); const v = hist.H[k][i]; return v == null ? w.m3 : v; }
      const a = aj[s.id + '|' + i]; if (!a) return w.m3; return (+a.riegos || 0) * (+a.tRiego || 0) * s.pp * s.area * 10;
    }));
  }

  const API = { NOM, ORDEN_PRECISION, UMBRALES_DEF, umbrales, tablaDecision, nivelAgua, elegirMetodo, decidir, datosSector, evaluarAgua, perdidaEstrategia,
    DESFASE, r15, umbralResto, ppEquipo, ccPerfil, planillaMetodo, tablaTiempoFrecuencia, CRITERIOS, CRITERIO_DEF, critDe, factorDe, intervalosDe, distribucionIntervalos, EPS_EMPATE, METODOS_CMP, activosDe, compararMetodos, FUENTES, fuenteDe, histSemanal, efectivoPorFuente };
  Object.assign(E, { riego233: API });
  if (isNode) module.exports = API; else root.Riego233 = API;
})(typeof window !== 'undefined' ? window : globalThis);
