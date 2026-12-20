/* =====================================================================
   Water Budget · v2.13 · Cálculos nuevos (sin DOM; funciona en navegador y en Node)
   Se agregan al motor (Engine): IAF/Costanza/Munitz con historial, intervalos NDVI,
   priorización de sectores con agua escasa, sondas (eventos, Kcs por balance, líneas de gestión)
   y balance de oferta (canal × prorrata × eficiencia + pozo − evaporación del tranque).
   ===================================================================== */
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.Engine;
  const { addDays, diffDays, iso, mean, sum, quantile, month, daysInMonth, ms } = E;
  const esNum = v => typeof v === 'number' && isFinite(v);
  const med = a => { const v = a.filter(esNum); return v.length ? quantile(v, 0.5) : NaN; };
  const r2 = (v, d) => esNum(v) ? +v.toFixed(d ?? 2) : v;

  /* ============================================================
     A) IAF · Costanza (Ec. 3) → IAF (Ec. 4/6) → Kc (Munitz, Ec. 7)
     ============================================================ */
  /** Largos de brote de una medición: 'plantas' (4 plantas × 5 brotes) o lista plana 'lbp' */
  function lbpDeMedicion(m) {
    if (m && Array.isArray(m.plantas) && m.plantas.some(p => Array.isArray(p) && p.length)) return m.plantas.flat().filter(esNum);
    return ((m && m.lbp) || []).filter(esNum);
  }
  /** Superficie de suelo por planta (m²) = entre hileras × sobre hilera (2,2 × 0,8 = 1,76) */
  const marcoSector = s => (+s.entreHilera || 2.2) * (+s.sobreHilera || 0.8);
  /** Una medición → LBP promedio, AF por brote, AF por planta, IAF y Kc (todo el detalle para mostrarlo) */
  function iafMedicion(m, sector, cfg) {
    cfg = cfg || {};
    const l = lbpDeMedicion(m), lbp = mean(l);
    const brotes = +(m.brotes || sector.brotesPlanta) || 1, marco = marcoSector(sector);
    if (!l.length) return { n: 0, lbp: NaN, afBrote: NaN, brotes, afPlanta: NaN, marco, iaf: NaN, kc: NaN };
    const afB = E.afBrote(lbp, E.costanzaDe ? E.costanzaDe(cfg, sector.variedad) : cfg.costanza); // v2.45: regresión propia por variedad si existe                 // cm² por brote
    const afP = afB * brotes / 10000;                         // m² por planta
    const iaf = afP / marco;
    return { n: l.length, lbp, afBrote: afB, brotes, afPlanta: afP, marco, iaf, kc: E.kcIAF(iaf, cfg.munitz) };
  }
  /** Historial ordenado por fecha, con el cálculo de cada medición */
  function iafHistorial(sector, cfg) {
    return (sector.iafMediciones || []).map((m, i) => Object.assign({ i, fecha: m.fecha || '', nota: m.nota || '' }, iafMedicion(m, sector, cfg)))
      .filter(r => r.n > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.fecha)).sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  /**
   * IAF y Kc de una fecha, declarando de dónde sale:
   *  · en la fecha medida → la medición; entre dos fechas → interpolación lineal del IAF;
   *  · después de la última → se mantiene el IAF de la última medición;
   *  · antes de la primera → LBP de la etapa (planilla) si existe, si no el Kc tabulado.
   * (Es exactamente la regla que aplica el motor en kcDia.)
   */
  function iafEnFecha(sector, cfg, fecha, etapaFeno) {
    const h = iafHistorial(sector, cfg);
    if (h.length && h[0].fecha <= fecha) {
      const ant = h.filter(x => x.fecha <= fecha).pop(), sig = h.find(x => x.fecha > fecha);
      if (ant.fecha === fecha) return { fuente: 'medición del ' + fecha, iaf: ant.iaf, kc: E.kcIAF(ant.iaf, cfg.munitz), desde: fecha, hasta: fecha };
      if (!sig) return { fuente: 'última medición (' + ant.fecha + ') mantenida', iaf: ant.iaf, kc: E.kcIAF(ant.iaf, cfg.munitz), desde: ant.fecha, hasta: null };
      const f = diffDays(ant.fecha, fecha) / diffDays(ant.fecha, sig.fecha), v = ant.iaf + (sig.iaf - ant.iaf) * f;
      return { fuente: 'interpolado entre ' + ant.fecha + ' y ' + sig.fecha, iaf: v, kc: E.kcIAF(v, cfg.munitz), desde: ant.fecha, hasta: sig.fecha };
    }
    const lb = sector.lbpEtapa && esNum(+sector.lbpEtapa[etapaFeno]) ? +sector.lbpEtapa[etapaFeno] : NaN;
    if (esNum(lb)) { const v = E.iaf(lb, sector.brotesPlanta, sector.entreHilera, sector.sobreHilera, E.costanzaDe ? E.costanzaDe(cfg, sector.variedad) : cfg.costanza); return { fuente: 'LBP de la etapa ' + etapaFeno + ' (planilla, sin mediciones previas)', iaf: v, kc: E.kcIAF(v, cfg.munitz), desde: null, hasta: h.length ? h[0].fecha : null }; }
    return { fuente: 'sin datos: se usa el Kc tabulado', iaf: NaN, kc: NaN, desde: null, hasta: null };
  }

  /* ============================================================
     B) NDVI Sentinel-2 → Kc (Al-Bakri): fechas usadas e intervalo que representa cada valor
     ============================================================ */
  /** Imágenes del sector con su estado (usada / descartada por nubes o sin NDVI) */
  function ndviImagenes(reg, opts) {
    const lim = (opts && opts.umbralNubes) ?? 40;
    return ((reg && reg.serie) || []).slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map(r => {
      const ok = !r.nubosa && esNum(r.ndviDom);
      return { fecha: r.fecha, nubesPct: esNum(r.nubesPct) ? r.nubesPct : null, ndvi: esNum(r.ndviDom) ? r.ndviDom : null, usada: ok, motivo: ok ? '' : (r.nubosa ? 'nubes > ' + lim + ' % del sector' : 'sin NDVI dominante') };
    });
  }
  /**
   * Intervalo de tiempo que representa cada imagen usada.
   *  · escalón ('último valor disponible', planilla): desde la imagen hasta el día anterior a la siguiente imagen usada.
   *  · interpolado: el valor es el vértice de la recta; influye entre la imagen anterior y la siguiente
   *    (la recta va de una imagen a la siguiente).
   * Antes de la primera imagen y después de la última se mantiene ese valor (así lo hace el motor).
   */
  function ndviIntervalos(imgs, escalon, ini, fin) {
    const u = imgs.filter(i => i.usada);
    return imgs.map(im => {
      if (!im.usada) return Object.assign({}, im, { desde: null, hasta: null, texto: 'No se usa (' + im.motivo + ')' });
      const k = u.findIndex(x => x.fecha === im.fecha), sig = u[k + 1], ant = u[k - 1];
      if (escalon) {
        const desde = k === 0 ? ini : im.fecha, hasta = sig ? addDays(sig.fecha, -1) : fin;
        return Object.assign({}, im, { desde, hasta, dias: diffDays(desde, hasta) + 1, texto: 'Constante desde ' + desde + ' hasta ' + hasta });
      }
      const desde = ant ? ant.fecha : ini, hasta = sig ? sig.fecha : fin;
      return Object.assign({}, im, { desde, hasta, dias: diffDays(desde, hasta) + 1, texto: 'Vértice de la recta; influye entre ' + desde + ' y ' + hasta });
    });
  }
  /** NDVI y Kc por semana desde las imágenes usadas (promedio de los 7 días; origen declarado) */
  function ndviSemanal(imgs, semanas, escalon, cfg) {
    const u = imgs.filter(i => i.usada).map(i => ({ fecha: i.fecha, v: i.ndvi }));
    if (!u.length) return semanas.map(w => ({ i: w.i, inicio: w.inicio, fin: w.fin, ndvi: NaN, kc: NaN, origen: 'sin imágenes usables' }));
    return semanas.map(w => {
      const dias = E.rangeDays(w.inicio, w.fin), vals = dias.map(d => E.valorEnFecha ? E.valorEnFecha(u, d, escalon) : NaN);
      const v = mean(vals), ant = u.filter(x => x.fecha <= w.fin).pop(), sig = u.find(x => x.fecha > w.inicio);
      let origen;
      const dentro = u.filter(x => x.fecha >= w.inicio && x.fecha <= w.fin);
      if (w.fin < u[0].fecha) origen = 'primera imagen (' + u[0].fecha + ') mantenida';
      else if (w.inicio > u[u.length - 1].fecha) origen = 'última imagen (' + u[u.length - 1].fecha + ') mantenida';
      else if (escalon) { const prev = u.filter(x => x.fecha < w.inicio).pop(); origen = dentro.length ? (prev ? 'imagen del ' + prev.fecha + ' y, desde el ' + dentro[0].fecha + ', la de esa fecha' : 'imagen del ' + dentro[0].fecha) : 'imagen del ' + ant.fecha; }
      else { const a0 = u.filter(x => x.fecha <= w.inicio).pop(); origen = 'interpolado ' + (a0 ? a0.fecha : ant.fecha) + ' → ' + (sig ? sig.fecha : ''); }
      return { i: w.i, inicio: w.inicio, fin: w.fin, ndvi: v, kc: E.kcNDVI(v, cfg && cfg.ndviKc), origen };
    });
  }

  /* ============================================================
     C) Si el agua no alcanza: prioridad de sectores, RDC/RDS y apagado
     ============================================================ */
  const PESOS_DEF = { rend: 4, valorM3: 4, etapa: 3, valor: 2, vigor: 1, edad: 1, eficiencia: 1 };
  /**
   * Ky de la vid (FAO-33, Doorenbos y Kassam 1979, Tabla 1: vid, Ky total = 0,85; valores por etapa de la ficha «Grape» de FAO Land & Water,
   * derivada de FAO-33/FAO-66: inicial 0,20 · desarrollo 0,70 · mediados 0,85 · final 0,40). Se asignan a las etapas de la plataforma:
   * S1 Brotación → cuaje = promedio de inicial y desarrollo (0,45); S2 Cuaje → envero = mediados de temporada (0,85);
   * S3 Envero → cosecha = final de temporada (0,40); S4 Postcosecha = 0 (no afecta el rendimiento de la temporada). Editables.
   */
  const KY_DEF = { S1: 0.45, S2: 0.85, S3: 0.4, S4: 0, total: 0.85 };
  /**
   * Función de respuesta al agua FAO-33: 1 − Ya/Ym = Ky·(1 − ETa/ETc). Con etapas se pondera por la ETc de cada una:
   * 1 − Ya/Ym = Σ Kyᵢ·(ETcᵢ − ETaᵢ) / Σ ETcᵢ  (con una sola etapa es exactamente la fórmula de FAO-33). Etapa sin Ky → Ky total.
   * etapas: { S1:{etc, eta}, … } (en cualquier unidad común, p. ej. m³). Devuelve { perdida (0–1), ya (Ya/Ym) }.
   */
  function perdidaFAO33(etapas, ky) {
    ky = Object.assign({}, KY_DEF, ky || {}); const es = Object.entries(etapas || {}), tot = sum(es.map(([, e]) => +e.etc || 0));
    if (!(tot > 0)) return { perdida: 0, ya: 1 };
    const p = sum(es.map(([k, e]) => { const kk = esNum(+ky[k]) && ky[k] !== '' && ky[k] !== null ? +ky[k] : +ky.total; return kk * Math.max(0, (+e.etc || 0) - Math.min(+e.eta || 0, +e.etc || 0)); })) / tot;
    const per = Math.max(0, Math.min(1, p)); return { perdida: per, ya: 1 - per };
  }
  /** Rendimiento esperado del sector (kg/ha): el de la temporada; si falta, el promedio de hasta 3 temporadas históricas. { kgHa, fuente, hist[], histProm } */
  function rendimientoSector(sec, precioKg) {
    const r = (sec && sec.rend213) || {}, hist = (r.hist || []).map(Number).filter(x => esNum(x) && x > 0).slice(0, 3), prom = hist.length ? mean(hist) : NaN;
    const kg = esNum(+r.kgHa) && r.kgHa !== '' && r.kgHa !== null && +r.kgHa > 0 ? +r.kgHa : NaN;
    const kgHa = esNum(kg) ? kg : prom, precio = esNum(+precioKg) && precioKg !== '' && precioKg !== null && +precioKg > 0 ? +precioKg : NaN;
    return { kgHa, fuente: esNum(kg) ? 'esperado de la temporada' : esNum(prom) ? 'promedio de ' + hist.length + ' temporada' + (hist.length > 1 ? 's' : '') + ' histórica' + (hist.length > 1 ? 's' : '') : '', hist, histProm: prom, precio };
  }
  /**
   * D: demanda (E.demanda) con estrategia 'completo'; P: proyecto del motor (reglas RDC/RDS en P.demanda.reglas).
   * i0..i1: semanas incluidas; oferta: m³ brutos disponibles en el período.
   * opts: {pesos, valorVariedad:{var:n}, precio:{var:CLP/kg}, ky:{S1..S4,total}, piso (fracción, def. 0,35 = RDS post-envero), anioActual}
   * Devuelve { prioridad[], pasos[], sectores[] (con m3Completo, m3Rdc, m3Rds, m3Final, frac, estado, color, ahorro, porque), resumen }
   */
  function planAguaEscasa(P, D, i0, i1, oferta, opts) {
    opts = opts || {};
    const pesos = Object.assign({}, PESOS_DEF, opts.pesos || {}), piso = opts.piso ?? 0.35, reglas = P.demanda.reglas;
    const valor = Object.assign({}, opts.valorVariedad || {}), precios = opts.precio || {}, ky = Object.assign({}, KY_DEF, opts.ky || {});
    const anio = opts.anioActual || +(P.finca.inicio || '2025').slice(0, 4);
    const rg = k => Array.from({ length: i1 - i0 + 1 }, (_, j) => k(i0 + j));
    const ef = D.sectores.map(s => s.efTotal), efMin = Math.min(...ef), efMax = Math.max(...ef);
    const ndv = D.sectores.map(s => { const sec = (P.sectores || []).find(x => x.id === s.id) || {}; const ser = (sec.ndviSerie || []).filter(p => esNum(p.ndvi)); return ser.length ? ser[ser.length - 1].ndvi : NaN; });
    const nMin = Math.min(...ndv.filter(esNum)), nMax = Math.max(...ndv.filter(esNum));
    // rendimiento, producción e ingreso esperados por sector (la demanda de TODA la temporada da los m³ de agua del año)
    const rendI = D.sectores.map(s => {
      const sec = (P.sectores || []).find(x => x.id === s.id) || {}, r = rendimientoSector(sec, precios[s.variedad]), m3Temp = sum(s.semanas.map(w => w.m3));
      const prodKg = esNum(r.kgHa) ? r.kgHa * s.area : NaN, ingreso = esNum(prodKg) && esNum(r.precio) ? prodKg * r.precio : NaN;
      return Object.assign(r, { areaHa: s.area, prodKg, prodT: prodKg / 1000, ingreso, m3Temp, kgM3: m3Temp > 0 ? prodKg / m3Temp : NaN, clpM3: m3Temp > 0 ? ingreso / m3Temp : NaN });
    });
    const maxKg = Math.max(...rendI.map(r => r.kgHa).filter(esNum), 0), maxClpM3 = Math.max(...rendI.map(r => r.clpM3).filter(esNum), 0);
    const avisos = [], sinRend = D.sectores.filter((s, k) => !esNum(rendI[k].kgHa)).map(s => s.nombre), sinPrecio = D.sectores.filter((s, k) => esNum(rendI[k].kgHa) && !esNum(rendI[k].precio)).map(s => s.nombre);
    if (sinRend.length === D.sectores.length) avisos.push('Faltan los datos de rendimiento de todos los sectores: la prioridad usa solo los demás criterios y no se estima la pérdida de rendimiento.');
    else if (sinRend.length) avisos.push('Sin datos de rendimiento: ' + sinRend.join(', ') + '. Esos sectores se puntúan solo con los demás criterios y el apagado se ordena por prioridad, sin estimar pérdida.');
    if (sinPrecio.length) avisos.push('Sin precio (CLP/kg) para: ' + sinPrecio.join(', ') + '. No se calcula el valor (CLP) de esos sectores' + (sinPrecio.length === D.sectores.length - sinRend.length ? '; la pérdida se expresa en kg.' : '.'));
    const filas = D.sectores.map((s, k) => {
      const sec = (P.sectores || []).find(x => x.id === s.id) || {}, rd = rendI[k];
      const ws = rg(i => s.semanas[i]);
      const m3Completo = sum(ws.map(w => w.m3));
      // % de la ETc de cada semana según RDC / RDS (reglas de la tesis; si la ETc es 0 la semana pesa 0)
      const pct = (est, w) => E.pctEstrategia(est, s.variedad, (w.etapa || 'S1'), reglas);
      const m3Rdc = sum(ws.map(w => w.m3 * pct('rdc', w) / 100)), m3Rds = sum(ws.map(w => w.m3 * pct('rds', w) / 100));
      // sensibilidad de la etapa: fracción de la ETc que el RDC repone en la etapa dominante (100 % = etapa crítica, no se recorta)
      const pesoSem = sum(ws.map(w => w.m3)), pctEtapa = pesoSem > 0 ? sum(ws.map(w => pct('rdc', w) * w.m3)) / pesoSem : 100;
      const etapasSem = [...new Set(ws.filter(w => w.m3 > 0).map(w => w.etapaFeno))];
      const sEtapa = pctEtapa / 100;
      const vv = esNum(+valor[s.variedad]) ? +valor[s.variedad] : 1, vMax = Math.max(1, ...Object.values(valor).map(Number).filter(esNum), 1);
      const sValor = Math.max(0, Math.min(1, vv / vMax));
      const sVigor = esNum(ndv[k]) && nMax > nMin ? (ndv[k] - nMin) / (nMax - nMin) : 0.5;
      const edad = esNum(+sec.anioPlantacion) && +sec.anioPlantacion > 1900 ? anio - +sec.anioPlantacion : NaN;
      const sEdad = esNum(edad) ? Math.max(0.3, Math.min(1, 1 - (edad - 3) / 15)) : 0.65;
      const sEf = efMax > efMin ? (s.efTotal - efMin) / (efMax - efMin) : 0.5;
      const sRend = esNum(rd.kgHa) && maxKg > 0 ? rd.kgHa / maxKg : NaN, sValM3 = esNum(rd.clpM3) && maxClpM3 > 0 ? rd.clpM3 / maxClpM3 : NaN;
      const sc = { rend: sRend, valorM3: sValM3, etapa: sEtapa, valor: sValor, vigor: sVigor, edad: sEdad, eficiencia: sEf };
      // los criterios sin dato (NaN) no cuentan: el promedio se hace con los pesos de los que sí tienen dato
      const usados = Object.keys(sc).filter(q => esNum(sc[q])), W = sum(usados.map(q => pesos[q] || 0)), score = W > 0 ? sum(usados.map(q => sc[q] * (pesos[q] || 0))) / W : 0;
      // etapas (S1–S4): ETc de toda la temporada y de las semanas del período con riego completo / RDC / RDS (para la pérdida FAO-33)
      const etapaDe = w => w.etapa || 'S1', et = { todo: {}, comp: {}, rdc: {}, rds: {} }, ac = (o, e, v) => { o[e] = (o[e] || 0) + v; };
      s.semanas.forEach(w => ac(et.todo, etapaDe(w), w.m3));
      ws.forEach(w => { ac(et.comp, etapaDe(w), w.m3); ac(et.rdc, etapaDe(w), w.m3 * pct('rdc', w) / 100); ac(et.rds, etapaDe(w), w.m3 * pct('rds', w) / 100); });
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, areaHa: s.area, etapas: etapasSem, pctEtapa, scores: sc, edad, ndvi: ndv[k], ef: s.efTotal, prioridad: score, m3Completo, m3Rdc, m3Rds, rend: rd, et };
    });
    const T = k => sum(filas.map(f => f[k]));
    const pasos = [];
    // pérdida de rendimiento FAO-33 de un sector si en el período recibe m3 (el resto de la temporada se riega completo).
    // perfil = cómo se reparte el agua entre etapas: riego completo, RDC o RDS (el que gasta menos); al recortar más se reduce proporcionalmente.
    const perfilDe = (f, modo) => modo === 'completo' ? f.et.comp : modo === 'rdc' ? f.et.rdc : (f.m3Rds < f.m3Rdc ? f.et.rds : f.et.rdc);
    const perdidaDe = (f, modo, m3) => {
      const per = perfilDe(f, modo), tot = sum(Object.values(per)), sc = tot > 0 ? Math.max(0, Math.min(1, m3 / tot)) : 0, es = {};
      Object.keys(f.et.todo).forEach(e => { es[e] = { etc: f.et.todo[e], eta: f.et.todo[e] - (f.et.comp[e] || 0) + (per[e] || 0) * sc }; });
      const r = perdidaFAO33(es, ky), kg = r.perdida * f.rend.prodKg; return { pct: r.perdida, kg, clp: kg * f.rend.precio };
    };
    const todosRend = filas.every(f => esNum(f.rend.kgHa)), todosPrecio = todosRend && filas.every(f => esNum(f.rend.precio)), unidad = todosPrecio ? 'clp' : todosRend ? 'kg' : null;
    let ordenPor = 'prioridad';
    let modo, alloc;
    if (oferta >= T('m3Completo') - 1e-6) { modo = 'completo'; alloc = filas.map(f => f.m3Completo); pasos.push({ paso: 0, txt: 'La oferta cubre la demanda bruta completa: todos los sectores con riego completo.', m3: T('m3Completo') }); }
    else {
      pasos.push({ paso: 1, txt: 'Riego deficitario controlado (RDC) por variedad según la tesis: ' + Math.round(T('m3Rdc')).toLocaleString('es-CL') + ' m³ frente a ' + Math.round(oferta).toLocaleString('es-CL') + ' m³ disponibles.', m3: T('m3Rdc') });
      if (T('m3Rdc') <= oferta + 1e-6) { modo = 'rdc'; alloc = filas.map(f => f.m3Rdc); pasos.push({ paso: 1, txt: 'El RDC por variedad alcanza: ningún sector se apaga.', m3: T('m3Rdc') }); }
      else {
        // RDS solo si ahorra más que el RDC; se aplica sector a sector con el menor de los dos
        const minimo = filas.map(f => Math.min(f.m3Rdc, f.m3Rds));
        pasos.push({ paso: 2, txt: 'Riego deficitario sostenido (RDS 70 % pre / 35 % post-envero) o RDC, el que gaste menos en cada sector: ' + Math.round(sum(minimo)).toLocaleString('es-CL') + ' m³.', m3: sum(minimo) });
        if (sum(minimo) <= oferta + 1e-6) { modo = 'rds'; alloc = minimo; pasos.push({ paso: 2, txt: 'Con RDS en los sectores donde ahorra más alcanza: ningún sector se apaga.', m3: sum(minimo) }); }
        else {
          modo = 'recorte'; alloc = minimo.slice();
          let falta = sum(alloc) - oferta;
          const porPrior = filas.map((f, k) => k).sort((a, b) => filas[a].prioridad - filas[b].prioridad || a - b);
          // con datos de rendimiento: se recorta primero donde se pierde menos valor (o kg) por cada m³ que se libera; si no, de menor a mayor prioridad
          const minKs = filas.map((f, k) => Math.min(alloc[k], f.m3Completo * piso));
          const tasa = (k, desde, hasta) => { const f = filas[k], ahorra = desde - hasta; if (ahorra <= 1e-6) return Infinity; const a = perdidaDe(f, modo, desde), b = perdidaDe(f, modo, hasta); return (b[unidad] - a[unidad]) / ahorra; };
          const ordenar = fn => unidad ? porPrior.slice().sort((a, b) => fn(a) - fn(b) || porPrior.indexOf(a) - porPrior.indexOf(b)) : porPrior;
          const orden = ordenar(k => tasa(k, alloc[k], minKs[k])), orden2 = ordenar(k => tasa(k, minKs[k], 0));
          filas.forEach((f, k) => { f.tasaRecorte = tasa(k, alloc[k], minKs[k]); f.tasaApagado = tasa(k, minKs[k], 0); });
          if (unidad) { ordenPor = unidad === 'clp' ? 'pérdida de valor por m³' : 'pérdida de kg por m³'; pasos.push({ paso: 2.5, txt: 'Orden de recorte: primero los sectores que pierden menos ' + (unidad === 'clp' ? 'valor (CLP)' : 'rendimiento (kg)') + ' por cada m³ que liberan (función FAO-33), después de aplicar el RDC/RDS de la tesis.', m3: 0 }); }
          // 3a) reducir hasta el piso (fracción mínima de la demanda completa) empezando por la menor prioridad
          for (const k of orden) { if (falta <= 1e-6) break; const minK = Math.min(alloc[k], filas[k].m3Completo * piso), cut = Math.min(falta, alloc[k] - minK); if (cut > 1e-6) { alloc[k] -= cut; falta -= cut; filas[k].accion = 'reducido'; } }
          if (falta > 1e-6) pasos.push({ paso: 3, txt: 'Reducir sectores de menor prioridad hasta un mínimo de ' + Math.round(piso * 100) + ' % de su demanda: no basta, faltan ' + Math.round(falta).toLocaleString('es-CL') + ' m³.', m3: falta });
          else pasos.push({ paso: 3, txt: 'Reducir sectores de menor prioridad hasta un mínimo de ' + Math.round(piso * 100) + ' % de su demanda: alcanza.', m3: 0 });
          // 3b) apagar de menor a mayor prioridad
          for (const k of orden2) { if (falta <= 1e-6) break; const cut = Math.min(falta, alloc[k]); if (cut > 1e-6) { alloc[k] -= cut; falta -= cut; filas[k].accion = alloc[k] <= 1e-6 ? 'apagado' : 'reducido'; } }
          if (falta <= 1e-6 && orden2.some(k => alloc[k] <= 1e-6)) pasos.push({ paso: 4, txt: 'Apagar temporalmente, ' + (unidad ? 'de menor a mayor pérdida por m³ liberado: ' : 'de menor a mayor prioridad: ') + orden2.filter(k => alloc[k] <= 1e-6).map(k => filas[k].nombre).join(', ') + '.', m3: 0 });
        }
      }
    }
    filas.forEach((f, k) => {
      f.m3Final = Math.max(0, alloc[k]); f.frac = f.m3Completo > 0 ? f.m3Final / f.m3Completo : 1; f.ahorro = f.m3Completo - f.m3Final;
      f.estado = f.m3Completo <= 0 ? 'completo' : f.m3Final <= 1e-6 ? 'apagado' : f.frac >= 0.995 ? 'completo' : 'deficitario';
      f.color = { completo: '#2e9d5b', deficitario: '#e6b422', apagado: '#d1453b' }[f.estado];
      const pd = perdidaDe(f, modo, f.m3Final), rd = f.rend, fmt = v => Math.round(v).toLocaleString('es-CL');
      f.perdida = { pct: pd.pct, kg: esNum(rd.prodKg) ? pd.kg : NaN, clp: esNum(rd.ingreso) ? pd.clp : NaN, kgM3: f.ahorro > 1e-6 && esNum(rd.prodKg) ? pd.kg / f.ahorro : NaN, clpM3: f.ahorro > 1e-6 && esNum(rd.ingreso) ? pd.clp / f.ahorro : NaN };
      const txtRend = esNum(rd.kgHa) ? ` Rendimiento ${fmt(rd.kgHa)} kg/ha (${fmt(rd.prodT * 1000 / 1000)} t esperadas${esNum(rd.clpM3) ? ', ' + fmt(rd.clpM3) + ' CLP por m³ de agua' : ''}); pérdida estimada FAO-33 ${(pd.pct * 100).toFixed(1).replace('.', ',')} %${esNum(rd.prodKg) ? ' = ' + fmt(pd.kg) + ' kg' : ''}${esNum(rd.ingreso) ? ' = $' + fmt(pd.clp) : ''}${esNum(f.perdida.clpM3) ? ' ($' + fmt(f.perdida.clpM3) + ' por m³ liberado)' : esNum(f.perdida.kgM3) ? ' (' + f.perdida.kgM3.toFixed(2).replace('.', ',') + ' kg por m³ liberado)' : ''}.` : ' Sin datos de rendimiento: no se estima la pérdida.';
      const base = modo === 'completo' ? 'riego completo' : modo === 'rdc' ? 'RDC de ' + f.variedad : modo === 'rds' ? 'RDC/RDS (el menor)' : 'RDC/RDS y recorte por prioridad';
      f.porque = (f.estado === 'apagado' ? `Se apaga: ${unidad && modo === 'recorte' ? 'pierde de los menores ' + (unidad === 'clp' ? 'valor' : 'kg') + ' por cada m³ que libera' : 'es de las menores prioridades'} (prioridad ${r2(f.prioridad, 2)}) y el agua no alcanza ni con RDC/RDS y piso de ${Math.round(piso * 100)} %.`
        : f.estado === 'deficitario' ? `Recibe ${Math.round(f.frac * 100)} % de su demanda (${base}); prioridad ${r2(f.prioridad, 2)}.` : `Riego completo; prioridad ${r2(f.prioridad, 2)}${modo !== 'completo' ? ' (etapa crítica o alta prioridad)' : ''}.`) + txtRend;
    });
    const resumen = { modo, oferta, completo: T('m3Completo'), rdc: T('m3Rdc'), rds: T('m3Rds'), final: T('m3Final'), ahorro: T('m3Completo') - T('m3Final'), faltante: Math.max(0, T('m3Final') - oferta), ordenPor, ingresoEsp: sum(filas.map(f => f.rend.ingreso).filter(esNum)), prodT: sum(filas.map(f => f.rend.prodT).filter(esNum)), perdidaKg: sum(filas.map(f => f.perdida.kg).filter(esNum)), perdidaClp: sum(filas.map(f => f.perdida.clp).filter(esNum)), conRend: filas.filter(f => esNum(f.rend.kgHa)).length, nApagados: filas.filter(f => f.estado === 'apagado').length, nDef: filas.filter(f => f.estado === 'deficitario').length };
    return { filas: filas.slice().sort((a, b) => b.prioridad - a.prioridad), pasos, resumen, pesos, piso, ky, avisos };
  }

  /* ============================================================
     D) Sondas de capacitancia estilo DropControl
     ============================================================ */
  /** Serie 'Sumado' (suma de profundidades) en mm, o en % (promedio volumétrico del perfil) */
  function serieSumado(lect, unidad, nProf, espMm) {
    const k = unidad === 'pct' ? 100 / (Math.max(1, nProf) * (espMm || 100)) : 1;
    return lect.map(r => ({ t: r.t, v: r.mm * k }));
  }
  /** Capas apiladas: cada profundidad en mm (si la sonda se cargó con profundidades) */
  function capasApiladas(lect) { return lect.length && Array.isArray(lect[0].p) ? lect[0].p.map((_, j) => lect.map(r => (r.p && r.p[j]) || 0)) : null; }
  /**
   * Eventos de aporte (riego o lluvia): corridas de lecturas que suben.
   * ev = {t0, t1, tPico, desde (mm antes), pico (mm), subida (mm), tipo, mm24 (nivel 24 h después del pico)}
   * Tipo: 'lluvia' si el día tuvo lluvia efectiva; 'riego (registro)' si hay registro de riego ese día; si no 'riego (detectado)'.
   */
  function eventosSonda(lect, opts) {
    opts = opts || {};
    const L = lect.filter(r => esNum(r.t) && esNum(r.mm)).sort((a, b) => a.t - b.t), min = opts.minSubida ?? 1.5, ruido = opts.ruido ?? 0.05, evs = [];
    let i = 1;
    while (i < L.length) {
      if (L[i].mm - L[i - 1].mm > ruido && (L[i].t - L[i - 1].t) / 3600000 <= 6) {
        let j = i, planas = 0;
        while (j + 1 < L.length && (L[j + 1].t - L[j].t) / 3600000 <= 6 && (L[j + 1].mm - L[j].mm > ruido || (L[j + 1].mm - L[j].mm >= -ruido && planas < 2 && L[j + 2] && L[j + 2].mm - L[j + 1].mm > ruido))) { if (L[j + 1].mm - L[j].mm <= ruido) planas++; j++; }
        const desde = L[i - 1].mm, pico = L[j].mm, sub = pico - desde;
        if (sub >= min) {
          const r24 = L.find(x => x.t >= L[j].t + 24 * 3600000);
          evs.push({ t: L[j].t, t0: L[i - 1].t, t1: L[j].t, tPico: L[j].t, desde, pico, subida: sub, mm24: r24 ? r24.mm : NaN, fecha: iso(L[j].t) });
        }
        i = j + 1;
      } else i++;
    }
    const reg = new Set(opts.diasRiego || []), pp = opts.ppPorFecha || new Map();
    evs.forEach(e => { const llu = (pp.get(e.fecha) || 0) > (opts.ppMin ?? 2); e.tipo = llu ? 'lluvia' : reg.has(e.fecha) ? 'riego (registro)' : 'riego (detectado)'; });
    return evs;
  }
  /** Líneas de gestión sugeridas: NLL = pico típico, CCS = nivel estable 24 h después, PR = nivel bajo de la serie (p10). Con < 3 eventos usa el método de percentiles. */
  function lineasGestion(lect, evs) {
    const all = lect.map(r => r.mm).filter(esNum);
    if (!all.length) return null;
    const base = E.procesarSonda(lect).lineas;
    const picos = (evs || []).map(e => e.pico), c24 = (evs || []).map(e => e.mm24).filter(esNum);
    if (picos.length >= 3 && c24.length >= 3) {
      const nll = quantile(picos, 0.75), ccs = Math.min(med(c24), nll), pr = Math.min(quantile(all, 0.1), ccs);
      return { nll: r2(nll, 1), ccs: r2(ccs, 1), pr: r2(pr, 1), metodo: `NLL = percentil 75 de ${picos.length} picos de riego; CCS = mediana del nivel 24 h después del pico; PR = percentil 10 de toda la serie.` };
    }
    return { nll: r2(base.nll, 1), ccs: r2(base.ccs, 1), pr: r2(base.pr, 1), metodo: 'Pocos eventos de riego: NLL = percentil 97, CCS = percentil 80 (o nivel 24 h tras los picos), PR = percentil 10 de toda la serie.' };
  }
  /**
   * Kcs (factor de irrigación) por semana con el balance de la sonda (Ec. 9):
   *   ETc = R + Pef − Pprof − ΔS   (Ac = 0, Es = 0)
   * R = subidas atribuidas a riego; Pef = subidas atribuidas a lluvia; Pprof = lo que sube por encima del NLL
   * (por definición, el NLL es el agua máxima sin percolación); ΔS = nivel final − nivel inicial de la semana.
   * Kcs = ETc / ETo de la semana. Semanas con < minCob de cobertura de lecturas se descartan.
   */
  function kcsSemanal(lect, evs, lineas, semanas, climaPorFecha, opts) {
    opts = opts || {};
    const L = lect.filter(r => esNum(r.t) && esNum(r.mm)).sort((a, b) => a.t - b.t), minCob = opts.minCob ?? 0.8, nll = lineas && esNum(+lineas.nll) ? +lineas.nll : Infinity;
    return semanas.map(w => {
      const t0 = ms(w.inicio), t1 = ms(addDays(w.fin, 1));
      const l = L.filter(r => r.t >= t0 && r.t < t1);
      const out = { i: w.i, inicio: w.inicio, fin: w.fin, ok: false };
      if (l.length < 2) return Object.assign(out, { motivo: 'sin lecturas' });
      const dias = diffDays(w.inicio, w.fin) + 1, cob = (l[l.length - 1].t - l[0].t) / (dias * 86400000);
      if (cob < minCob) return Object.assign(out, { motivo: 'lecturas cubren ' + Math.round(cob * 100) + ' % de la semana' });
      const dS = l[l.length - 1].mm - l[0].mm;
      const ev = evs.filter(e => e.tPico >= t0 && e.tPico < t1);
      const R = sum(ev.filter(e => /^riego/.test(e.tipo)).map(e => e.subida)), Pef = sum(ev.filter(e => e.tipo === 'lluvia').map(e => e.subida));
      const Pprof = sum(ev.map(e => Math.max(0, e.pico - nll)));
      const etc = R + Pef - Pprof - dS;
      let eto = 0, nEto = 0; E.rangeDays(w.inicio, w.fin).forEach(d => { const c = climaPorFecha.get(d); if (c && esNum(c.eto)) { eto += c.eto; nEto++; } });
      const kcs = nEto === dias && eto > 0 && etc >= 0 ? etc / eto : NaN;
      return Object.assign(out, { ok: esNum(kcs), R, Pef, Pprof, dS, etc, eto, kcs, nEventos: ev.length, motivo: esNum(kcs) ? '' : (etc < 0 ? 'balance negativo (revisar eventos)' : 'sin ETo completa') });
    });
  }
  /** Frecuencia de riego: días de la CCS al PR con el consumo de la semana; días hasta el PR desde el nivel actual */
  function frecuenciaRiego(lineas, etcDia, nivelActual) {
    if (!lineas || !(etcDia > 0)) return null;
    return { lamina: Math.max(0, lineas.nll - lineas.pr), util: Math.max(0, lineas.ccs - lineas.pr), diasEntreRiegos: Math.max(0, lineas.ccs - lineas.pr) / etcDia, diasHastaPR: esNum(nivelActual) ? Math.max(0, nivelActual - lineas.pr) / etcDia : NaN, etcDia };
  }
  /** Parte un CSV con formato DropControl (fecha;hora;Sensor 10 cm (%);…) en lecturas con perfil. Devuelve null si no tiene ese formato. */
  function leerCsvDropControl(texto, opts) {
    opts = opts || {};
    const ls = texto.replace(/^﻿/, '').split(/\r?\n/).filter(x => x.trim());
    if (ls.length < 3) return null;
    const sep = (ls[0].match(/;/g) || []).length >= (ls[0].match(/,/g) || []).length && ls[0].includes(';') ? ';' : ',';
    const cab = ls[0].split(sep).map(x => x.trim());
    const iF = cab.findIndex(h => /^fecha|date/i.test(h)), iH = cab.findIndex(h => /^hora|time/i.test(h));
    const cols = cab.map((h, i) => ({ h, i })).filter(c => /(\d+)\s*cm/i.test(c.h) || /sensor|prof/i.test(c.h)).filter(c => c.i !== iF && c.i !== iH);
    if (iF < 0 || !cols.length) return null;
    const esp = (opts.espMm || 100), pct = opts.unidad !== 'mm', out = [];
    ls.slice(1).forEach(ln => {
      const c = ln.split(sep), ts = E.parseFecha(iH >= 0 ? c[iF] + ' ' + c[iH] : c[iF]);
      if (!ts) return; const v = cols.map(x => E.num(c[x.i])); if (v.some(x => !esNum(x))) return;
      const p = v.map(x => pct ? x / 100 * esp : x); out.push({ t: ts, mm: r2(sum(p), 2), p: p.map(x => r2(x, 2)) });
    });
    return { lecturas: out.sort((a, b) => a.t - b.t), columnas: cols.map(x => x.h) };
  }

  /* ============================================================
     E) Balance de oferta (Objetivo 1): canal + pozo − evaporación del tranque
     ============================================================ */
  /** Prorrata vigente en una fecha según los comunicados de la Junta (el último con 'desde' ≤ fecha); si no hay, null */
  function prorrataComunicado(fecha, comunicados) {
    const c = (comunicados || []).filter(x => x && x.desde && x.desde <= fecha && esNum(+x.prorrata)).sort((a, b) => a.desde.localeCompare(b.desde)).pop();
    return c ? +c.prorrata : null;
  }
  /** Canal de un día (m³ que llegan al predio). Con comunicado: acciones × l/s × prorrata × 86,4 × eficiencia; sin comunicado: el cálculo vigente de la plataforma */
  function canalDia(fecha, o, t) {
    const pr = prorrataComunicado(fecha, t && t.comunicados);
    if (pr == null) return E.ofertaCanalDia(fecha, o);
    return (+o.acciones || 0) * (+o.lsPorAccion || 1) * pr / 100 * 86.4 * ((o.efConduccion ?? 60) / 100);
  }
  /** Pozo: tope = derechos inscritos (l/s); caudal = el medido si existe, si no el configurado; horas × días de bombeo. m³/día */
  function pozoDia(o, t) {
    const p = o.pozo || {}; if (!p.activo || (t && t.incluirPozo === false)) return 0;
    const q = esNum(+(t && t.pozoCaudalMedido)) && +t.pozoCaudalMedido > 0 ? +t.pozoCaudalMedido : (+p.ls || 0), der = esNum(+(t && t.pozoDerechoLs)) && +t.pozoDerechoLs > 0 ? +t.pozoDerechoLs : Infinity;
    return Math.min(q, der) * 3.6 * (+p.horasDia || 0) * ((+p.diasSemana || 7) / 7) * ((p.eficiencia ?? 100) / 100);
  }
  /** Costo de la energía del pozo ($/m³): facturas reales si hay (Σ monto / Σ m³), si no kWh/m³ × $/kWh */
  function costoPozo(o, t) {
    const f = ((t && t.facturas) || []).filter(x => esNum(+x.monto) && esNum(+x.m3) && +x.m3 > 0);
    if (f.length) return { m3: sum(f.map(x => +x.m3)), costoM3: sum(f.map(x => +x.monto)) / sum(f.map(x => +x.m3)), kwhM3: sum(f.map(x => +x.kwh || 0)) / sum(f.map(x => +x.m3)), fuente: 'facturas (' + f.length + ')' };
    const p = o.pozo || {}; return { m3: NaN, costoM3: (+p.kwhM3 || 0) * (+p.costoKwh || 0), kwhM3: +p.kwhM3 || 0, fuente: 'kWh/m³ × $/kWh configurados' };
  }
  /** Evaporación mensual del tranque (Ec. 1): V = A·E·D/1000 con E de Penman simplificada (Valiantzas) promedio del mes */
  function evapMensual(clima, area) {
    const por = {};
    clima.forEach(d => { const k = d.fecha.slice(0, 7); (por[k] = por[k] || []).push(d.evap); });
    return Object.keys(por).sort().map(k => { const v = por[k].filter(esNum), Em = v.length ? mean(v) : 0, D = por[k].length; return { mes: k, E: Em, D, V: E.evapVolumen(area, Em, D) }; });
  }
  /**
   * Balance semanal de la oferta neta.
   * t = P.oferta.t213: {comunicados, pozoDerechoLs, pozoCaudalMedido, incluirPozo, facturas, registros:[{mes:'YYYY-MM',canal,pozo,atipico,nota}], fuente:'derechos'|'historico', usarReales, atipicos:[{fecha,m3,nota}]}
   * Devuelve semanas con entradas (canal, pozo, atípicos) − salidas (evaporación) = neto y totales.
   */
  function balanceOferta(P, clima, semanas, t) {
    t = t || {}; const o = P.oferta, tq = o.tranque || {}, area = tq.activo ? (+tq.area || 0) : 0, ef = (o.efConduccion ?? 60) / 100;
    const hist = histPromedio(t, P.finca.inicio), nHist = (hist._temps || []).length;
    const usaHist = t.fuente === 'historico' && nHist > 0;
    const mesDe = f => +f.slice(5, 7);
    const dc = (d, key) => { // m³ del día: historial (promedio/mes ÷ días) o cálculo por derechos
      if (usaHist && hist[mesDe(d)] && esNum(hist[mesDe(d)][key])) return hist[mesDe(d)][key] / daysInMonth(d);
      return key === 'canal' ? canalDia(d, o, t) : pozoDia(o, t);
    };
    const filas = semanas.map(w => {
      const ds = clima.filter(d => d.fecha >= w.inicio && d.fecha <= w.fin);
      let canal = sum(ds.map(d => dc(d.fecha, 'canal'))), pozo = sum(ds.map(d => dc(d.fecha, 'pozo')));
      const extraC = sum((o.entregasExtra || []).filter(e => e.fecha >= w.inicio && e.fecha <= w.fin).map(e => (+e.m3 || 0) * ef));
      canal += extraC;
      const atip = sum((t.atipicos || []).filter(e => e.fecha >= w.inicio && e.fecha <= w.fin).map(e => +e.m3 || 0));
      const evMm = ds.length ? mean(ds.map(d => d.evap)) : 0, evap = E.evapVolumen(area, esNum(evMm) ? evMm : 0, ds.length);
      return { i: w.i, inicio: w.inicio, fin: w.fin, corta: w.corta, label: w.label, canal, pozo, atip, evap, evMm, dias: ds.length, real: false };
    });
    // datos reales de la temporada (por mes): reemplazan la proyección de ese mes, repartidos en sus días
    if (t.usarReales) {
      Object.entries(realesTemporada(t, P.finca.inicio)).forEach(([mk, v]) => {
        const dm = daysInMonth(mk + '-01');
        filas.forEach(f => { const ds = clima.filter(d => d.fecha >= f.inicio && d.fecha <= f.fin && d.fecha.slice(0, 7) === mk).length; if (!ds) return;
          const ya = clima.filter(d => d.fecha >= f.inicio && d.fecha <= f.fin && d.fecha.slice(0, 7) === mk);
          if (esNum(v.canal)) { f.canal += +v.canal * ds / dm - sum(ya.map(d => dc(d.fecha, 'canal'))); f.real = true; }
          if (esNum(v.pozo)) { f.pozo += +v.pozo * ds / dm - sum(ya.map(d => dc(d.fecha, 'pozo'))); f.real = true; } });
      });
    }
    filas.forEach(f => { f.entradas = f.canal + f.pozo + Math.max(0, f.atip); f.salidas = f.evap + Math.max(0, -f.atip); f.neto = f.entradas - f.salidas; });
    let ac = 0; filas.forEach(f => { ac += f.neto; f.acum = ac; });
    const T = k => sum(filas.map(f => f[k])), c = costoPozo(o, t);
    return { filas, canal: T('canal'), pozo: T('pozo'), atip: T('atip'), evap: T('evap'), entradas: T('entradas'), salidas: T('salidas'), neto: T('neto'), costoPozoM3: c.costoM3, costoPozo: c.costoM3 * T('pozo'), costoFuente: c.fuente, fuente: usaHist ? 'Promedio histórico (' + nHist + ' temporada' + (nHist > 1 ? 's' : '') + ')' : 'Derechos × prorrata × eficiencia', evapMes: evapMensual(clima, area) };
  }
  /** Temporada (año de inicio) a la que pertenece un mes 'YYYY-MM' según el inicio de la temporada de la finca */
  function temporadaDe(mes, inicio) { const y = +mes.slice(0, 4), m = +mes.slice(5, 7), m0 = +inicio.slice(5, 7); return m >= m0 ? y : y - 1; }
  /** Promedio por mes calendario de los registros de las 3 últimas temporadas ANTERIORES a la actual, sin los marcados como atípicos */
  function histPromedio(t, inicio) {
    const reg = ((t && t.registros) || []).filter(r => r && /^\d{4}-\d{2}$/.test(r.mes || '')), cur = +(inicio || '2000').slice(0, 4);
    const temps = [...new Set(reg.map(r => temporadaDe(r.mes, inicio)).filter(y => y < cur))].sort().slice(-3), out = {};
    for (let m = 1; m <= 12; m++) {
      const r = {};
      ['canal', 'pozo'].forEach(k => { const v = reg.filter(x => temps.includes(temporadaDe(x.mes, inicio)) && +x.mes.slice(5, 7) === m && !x.atipico && esNum(+x[k]) && x[k] !== '' && x[k] !== null).map(x => +x[k]); if (v.length) r[k] = mean(v); });
      if (Object.keys(r).length) out[m] = r;
    }
    out._temps = temps;
    return out;
  }
  /** Datos reales de la temporada en curso (registros con mes dentro de ella) */
  function realesTemporada(t, inicio) {
    const cur = +(inicio || '2000').slice(0, 4), o = {};
    ((t && t.registros) || []).forEach(r => { if (r && /^\d{4}-\d{2}$/.test(r.mes || '') && temporadaDe(r.mes, inicio) === cur) o[r.mes] = { canal: r.canal === '' || r.canal == null ? NaN : +r.canal, pozo: r.pozo === '' || r.pozo == null ? NaN : +r.pozo }; });
    return o;
  }

  const API = { lbpDeMedicion, marcoSector, iafMedicion, iafHistorial, iafEnFecha, ndviImagenes, ndviIntervalos, ndviSemanal, planAguaEscasa, PESOS_DEF, KY_DEF, perdidaFAO33, rendimientoSector, serieSumado, capasApiladas, eventosSonda, lineasGestion, kcsSemanal, frecuenciaRiego, leerCsvDropControl, prorrataComunicado, canalDia, pozoDia, costoPozo, evapMensual, balanceOferta, histPromedio, realesTemporada, temporadaDe };
  Object.assign(E, API);
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
