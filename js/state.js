/* Water Budget · Estado por defecto del proyecto y datos de ejemplo */
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.Engine;

  function uid() { return Math.random().toString(36).slice(2, 10); }

  const VARIEDADES = ['Chardonnay', 'Pinot Noir', 'Malbec', 'Cabernet Sauvignon', 'Syrah', 'Carménère', 'Sauvignon Blanc', 'Merlot', 'Otra'];

  /** Temporada siguiente a la fecha actual (sep → abr) */
  function temporadaActual(hoy) {
    const d = hoy || new Date().toISOString().slice(0, 10);
    const y = +d.slice(0, 4), m = +d.slice(5, 7);
    const y0 = m >= 6 ? y : y - 1;
    return { inicio: `${y0}-08-01`, fin: `${y0 + 1}-05-31` };
  }


  /** Oferta de agua EN BLANCO (finca nueva): el usuario ingresa sus acciones, desmarque, pozo y tranque. */
  function ofertaVacia() {
    return {
      modoCanal: 'turnos', acciones: '', lsPorAccion: 1, desmarque: '', horasTurno: '', turnosMes: '',
      turnos: {}, m3PorAccion: '', efConduccion: '',
      prorrataMensual: { 9: 40, 10: 40, 11: 40, 12: 40, 1: 40, 2: 40, 3: 40, 4: 40, 5: 40, 6: 0, 7: 0, 8: 40 },
      diasTurnoMes: {},
      distribMensual: { 8: 4, 9: 7, 10: 10, 11: 13, 12: 16, 1: 17, 2: 14, 3: 10, 4: 6, 5: 3 },
      entregasExtra: [],
      pozo: { activo: false, ls: '', horasDia: '', diasSemana: '', eficiencia: 100, uso: 'necesidad', maxTemporada: '', kwhM3: '', costoKwh: '' },
      tranque: { activo: false, area: '', volMax: '', volIni: '' },
      lluviasAtipicas: []
    };
  }
  /** Valores de ejemplo de la tesis (predio de Ovalle, hoja OFERTA_2 de TESIS_EXCEL). Solo para la finca de ejemplo y «Cargar datos de mi planilla». */
  function ofertaTesis() {
    return {
      // Modo de la planilla: acciones × l/s por acción × desmarque × eficiencia × horas de turno × turnos
      modoCanal: 'turnos', acciones: 34, lsPorAccion: 1, desmarque: 12.5, horasTurno: 10, turnosMes: '',
      turnos: { 1: { acciones: 70 } }, m3PorAccion: 4000, efConduccion: 60,
      prorrataMensual: { 9: 40, 10: 40, 11: 40, 12: 40, 1: 40, 2: 40, 3: 40, 4: 40, 5: 40, 6: 0, 7: 0, 8: 40 },
      diasTurnoMes: {},
      distribMensual: { 8: 4, 9: 7, 10: 10, 11: 13, 12: 16, 1: 17, 2: 14, 3: 10, 4: 6, 5: 3 },
      entregasExtra: [],
      pozo: { activo: false, ls: 8, horasDia: 12, diasSemana: 6, eficiencia: 100, uso: 'necesidad', maxTemporada: 40000, kwhM3: 0.6, costoKwh: 160 },
      tranque: { activo: true, area: 1500, volMax: 6000, volIni: 3000 },
      lluviasAtipicas: [], ejemplo: true
    };
  }

  function proyectoVacio(nombre) {
    const t = temporadaActual();
    return {
      version: 1,
      id: uid(),
      creado: new Date().toISOString(),
      // v2.22: una finca nueva NO trae el predio de la tesis: la ubicación queda pendiente (lat/lon solo centran el mapa) hasta que el usuario la fije
      finca: { nombre: nombre || 'Mi viñedo', ubicacion: '', lat: -33.45, lon: -70.66, elev: 300, inicio: t.inicio, fin: t.fin, region: '', ubicada: false },
      sectores: [],
      clima: { fuente: '', dias: [], requiereConfirmar: true },
      ndvi: { proveedor: 'earth-search', ultimaFecha: null, escenas: [], porSector: {}, mapa: null, auto: { activo: true } },
      cem: { puntos: [], campo: '', unidad: 'mS/m', capas: [] },
      sondas: [],
      registros: [],
      bitacora: [],
      zonas: null,
      oferta: ofertaVacia(),
      demanda: {
        estrategia: 'completo',
        // Tiempo térmico (grados-día). La planilla usa promedio simple, base 10 °C, desde el 1 de agosto.
        gdd: { metodo: 'promedio', tb: 10, tsup: 30 },
        fenoModo: 'gdd', usarCosecha: false,
        umbralesGDD: { 'Brotación': 80, 'Floración': 350, 'Cuaje': 450, 'Envero': 850, 'Madurez': 1200 },
        // Kc tabulado: 'curva' = Anexo 2 (Fidelibus et al., 2022, espaldera 2,13 m) vs GDD desde brotación; 'etapa' = tabla por etapa (planilla)
        kcModo: 'curva',
        kcTabla: [[0, 0.13], [100, 0.15], [200, 0.19], [300, 0.235], [400, 0.285], [500, 0.34], [600, 0.40], [700, 0.46], [800, 0.52], [900, 0.57], [1000, 0.61], [1100, 0.645], [1200, 0.67], [1300, 0.69], [1400, 0.70], [1500, 0.71], [1600, 0.72], [1750, 0.725], [1900, 0.73]],
        kcEtapa: { 'Dormancia': 0.15, 'Brotación': 0.3, 'Floración': 0.6, 'Cuaje': 0.8, 'Envero': 1.0, 'Madurez': 0.85, 'Postcosecha': 0.6 },
        fiEtapa: { 'Dormancia': 0.15, 'Brotación': 0.3, 'Floración': 0.6, 'Cuaje': 0.8, 'Envero': 1.0, 'Madurez': 0.85, 'Postcosecha': 0.6 },
        kcReposo: 0.15, kcMax: 1.6, ndviEscalon: true,
        costanza: { a: 17.184, b: -325.03 },
        munitz: { a: 0.54, b: 0.16, verificado: true },
        ndviKc: { a: 1.048, b: -0.080, verificado: true },
        sueloDef: { cc: 28, pmp: 14, da: 1.35, prof: 400, mad: 0.3 },
        pef: { umbral: 5, factor: 0.8 },
        ea: 0.9, cu: 0.85, es: 1.0,
        metodosEa: Object.fromEntries(Object.entries(E.METODOS_RIEGO).map(([k, m]) => [k, m.ea])), // v2.18: Ea por método de riego (editable)
        metodosCu: Object.fromEntries(Object.entries(E.METODOS_RIEGO).map(([k, m]) => [k, m.cu])), // v2.18: CU por método de riego (editable)
        frio: JSON.parse(JSON.stringify(E.FRIO_DEF)), // v2.16: frío invernal (horas frío / Utah), requerimientos por variedad y GDD de forzamiento
        fenologia: {
          'Chardonnay': { brotacion: '09-05', cuaja: '11-10', envero: '01-10', cosecha: '02-25' },
          'Pinot Noir': { brotacion: '09-10', cuaja: '11-15', envero: '01-12', cosecha: '03-01' },
          'Malbec': { brotacion: '09-20', cuaja: '11-25', envero: '01-25', cosecha: '03-25' },
          '_todas': { brotacion: '09-15', cuaja: '11-20', envero: '01-20', cosecha: '03-15' }
        },
        reglas: E.reglasDefecto()
      },
      programa: { modoFrecuencia: 'etcmax', modoFrec235: true, lamMaxRiego: 8, maxRiegosSemana: 7, minRiegosSemana: 1, horasDia: 20, sectoresSimultaneos: 3, aplicarOptimizacion: true, tiempoMinRiego: 1 },
      historico: []
    };
  }

  /** Convierte 'MM-DD' de fenología a fecha ISO dentro de la temporada */
  function fechaEnTemporada(mmdd, inicio) {
    if (!mmdd) return null;
    if (mmdd.length === 10) return mmdd;
    const y0 = +inicio.slice(0, 4), m0 = +inicio.slice(5, 7), m = +mmdd.slice(0, 2);
    return `${m >= m0 ? y0 : y0 + 1}-${mmdd}`;
  }
  /** Proyecto listo para el motor (fenología en fechas ISO) */
  /** v2.35 · Migración: los proyectos anteriores quedaron con 'suelo' por defecto (todo «cada 7 días»). Sin marca de elección (modoFrec235) pasan a 'etcmax'; 'lamina' se respeta. Se aplica una sola vez. */
  function migrarModoFrecuencia(P) {
    if (!P || !P.programa || typeof P.programa !== 'object' || P.programa.modoFrec235) return false;
    P.programa.modoFrec235 = true;
    if (P.programa.modoFrecuencia === 'lamina') return false;
    const cambio = P.programa.modoFrecuencia !== 'etcmax'; P.programa.modoFrecuencia = 'etcmax'; return cambio;
  }
  function paraMotor(P) {
    const Q = JSON.parse(JSON.stringify(P));
    const fen = {};
    Object.entries(Q.demanda.fenologia || {}).forEach(([v, f]) => { fen[v] = {}; Object.entries(f).forEach(([k, x]) => fen[v][k] = fechaEnTemporada(x, Q.finca.inicio)); });
    Q.demanda.fenologia = fen;
    // NDVI de entrada a la ecuación: media del cluster de mayor superficie en cada fecha
    Q.sectores.forEach(s => {
      const reg = (P.ndvi.porSector || {})[s.id];
      if (reg && reg.serie) s.ndviSerie = reg.serie.filter(r => !r.nubosa && isFinite(r.ndviDom)).map(r => ({ fecha: r.fecha, ndvi: r.ndviDom }));
      const son = (P.sondas || []).find(x => x.sectorId === s.id && x.fiMensual);
      if (son && !s.fiMensualManual) s.fiMensual = son.fiMensual;
      if (son && son.lineas && !s.lamMaxRiego) s.lamMaxRiego = Math.max(2, son.lineas.nll - son.lineas.pr);
    });
    return Q;
  }

  /* ------------------------------------------------------------
     Datos de ejemplo (sintéticos) · Ovalle, Valle del Limarí
     ------------------------------------------------------------ */
  function demo() {
    const P = proyectoVacio('Viña ejemplo · Limarí');
    P.finca.ubicacion = 'Ovalle, Región de Coquimbo'; P.finca.region = 'Valle del Limarí'; P.finca.elev = 220; P.finca.ubicada = true; P.clima.requiereConfirmar = false;
    P.finca.lat = -30.6845; P.finca.lon = -71.4046;
    P.oferta = ofertaTesis();
    Object.assign(P.oferta, { modoCanal: 'ls', acciones: 30, lsPorAccion: 1, efConduccion: 60 });
    P.oferta.pozo.activo = true; P.oferta.tranque = { activo: true, area: 4000, volMax: 12000, volIni: 8000 };
    P.demanda.cu = 0.9;
    const R = rngSeed(2026);
    // 12 sectores, ≈33 ha, cuadrícula 4×3 de ~166 m
    const lat0 = P.finca.lat + 0.0025, lon0 = P.finca.lon - 0.0034;
    const dLat = 166 / 111320, dLon = 166 / (111320 * Math.cos(P.finca.lat * Math.PI / 180));
    const vars = ['Chardonnay', 'Chardonnay', 'Pinot Noir', 'Pinot Noir', 'Malbec', 'Malbec', 'Chardonnay', 'Pinot Noir', 'Malbec', 'Chardonnay', 'Pinot Noir', 'Malbec'];
    let n = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      n++;
      const la = lat0 - r * dLat, lo = lon0 + c * dLon;
      const ring = [[lo, la], [lo + dLon * 0.97, la], [lo + dLon * 0.97, la - dLat * 0.97], [lo, la - dLat * 0.97], [lo, la]];
      P.sectores.push(sectorNuevo({
        nombre: 'Sector ' + n, variedad: vars[n - 1], geom: { type: 'Polygon', coordinates: [ring] }, areaHa: 2.6 + R() * 0.3,
        prioridad: vars[n - 1] === 'Pinot Noir' ? 1 : 2, metodoKc: n <= 4 ? 'ndvi' : (n <= 8 ? 'tabla' : (n === 9 ? 'fi' : 'iaf')),
        iafMediciones: n >= 10 ? [{ fecha: P.finca.inicio.slice(0, 4) + '-11-15', lbp: [62, 70, 58, 66, 71], brotes: 14 }, { fecha: (+P.finca.inicio.slice(0, 4) + 1) + '-01-05', lbp: [118, 125, 110, 122, 130], brotes: 14 }] : []
      }));
    }
    // clima sintético 3 temporadas
    const y0 = +P.finca.inicio.slice(0, 4);
    const ini = `${y0 - 3}-07-01`, hoy = new Date().toISOString().slice(0, 10);
    P.clima.fuente = 'Ejemplo sintético';
    P.clima.dias = E.rangeDays(ini, hoy < P.finca.fin ? E.addDays(hoy, -1) : P.finca.fin).map(f => {
      const j = E.doy(f), x = Math.cos(2 * Math.PI * (j - 15) / 365);
      const tmax = 22 + 6 * x + (R() - 0.5) * 3, tmin = 8 + 5 * x + (R() - 0.5) * 2.5;
      const rs = 17 + 10 * x + (R() - 0.5) * 3;
      const pp = (j > 140 && j < 230 && R() < 0.06) ? R() * 25 : 0;
      return { fecha: f, tmax: +tmax.toFixed(1), tmin: +tmin.toFixed(1), hr: +(68 - 8 * x + (R() - 0.5) * 10).toFixed(0), rs: +rs.toFixed(1), u2: +(1.8 + R() * 0.8).toFixed(2), pp: +pp.toFixed(1) };
    }).map(d => Object.assign(d, { eto: +E.etoPM(d, P.finca.lat, P.finca.elev, E.doy(d.fecha)).toFixed(2) }));
    // CEM sintético: gradiente + mancha
    const pts = [];
    for (let i = 0; i < 260; i++) {
      const la = lat0 - R() * 3 * dLat, lo = lon0 + R() * 4 * dLon;
      const v = 18 + 25 * ((lo - lon0) / (4 * dLon)) + 20 * Math.exp(-(((la - (lat0 - 2.2 * dLat)) / dLat) ** 2 + ((lo - (lon0 + 1 * dLon)) / dLon) ** 2)) + (R() - 0.5) * 6;
      pts.push({ lat: la, lon: lo, v: +v.toFixed(1) });
    }
    P.cem = { puntos: pts, campo: 'CEa 0–75 cm', unidad: 'mS/m' };
    // NDVI sintético por sector: dos o tres poblaciones de vigor (para mostrar clustering)
    const fechas = [`${y0}-10-20`, `${y0}-11-25`, `${y0}-12-20`, `${y0 + 1}-01-15`];
    P.sectores.forEach((s, k) => {
      const base = 0.48 + 0.12 * Math.sin(k * 1.7);
      const serie = fechas.map((f, t) => {
        const crec = [0.55, 0.8, 0.95, 1.0][t];
        const vals = [];
        const fr = 0.35 + 0.4 * R();
        for (let i = 0; i < 260; i++) { const alto = R() < fr; vals.push(Math.min(0.92, Math.max(0.1, (alto ? base + 0.14 : base - 0.05) * crec + (R() - 0.5) * 0.05))); }
        const cl = E.clusterAuto(vals.map(v => [v]), { pixelHa: 0.01 });
        return { fecha: f, n: vals.length, nubesPct: 0, silueta: cl.silueta, k: cl.k, silScores: cl.silScores, clusters: cl.clusters, dominante: cl.dominante, ndviDom: cl.clusters[cl.dominante].media, ndviMedio: E.mean(vals), fuente: 'ejemplo' };
      });
      P.ndvi.porSector[s.id] = { serie };
    });
    P.ndvi.ultimaFecha = fechas[fechas.length - 1];
    // sonda sintética (Sector 9), temporada anterior, horaria
    const son = { id: uid(), nombre: 'Sonda S9 (ejemplo)', sectorId: P.sectores[8].id, archivo: 'ejemplo', unidad: 'mm' };
    const PESOS_SONDA = [0.22, 0.2, 0.18, 0.16, 0.14, 0.1]; // reparto del perfil entre 6 profundidades (ejemplo sintético)
    const lect = []; let mm = 120; let t0 = Date.UTC(y0 - 1, 9, 1);
    for (let h = 0; h < 24 * 150; h++) {
      const t = t0 + h * 3600000, f = E.iso(t), j = E.doy(f), x = Math.cos(2 * Math.PI * (j - 15) / 365);
      const hr = new Date(t).getUTCHours();
      const etHora = (3.4 + 2.1 * x) * 0.62 * Math.max(0, Math.sin(Math.PI * (hr - 6) / 14)) / 8.9;
      mm -= etHora;
      if (hr === 22 && Math.floor(h / 24) % 3 === 0) mm += 9;
      if (mm > 128) mm -= (mm - 128) * 0.25;
      { const tot = +(mm + (R() - 0.5) * 0.15).toFixed(2); lect.push({ t, mm: tot, p: PESOS_SONDA.map(w => +(tot * w).toFixed(2)) }); }
    }
    son.lecturas = lect; son.columnas = ['Sensor 10 cm', 'Sensor 20 cm', 'Sensor 30 cm', 'Sensor 40 cm', 'Sensor 50 cm', 'Sensor 60 cm']; son.esp = 100;
    P.sondas.push(son);
    return P;
  }
  function rngSeed(s) { let x = s; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; }

  function sectorNuevo(o) {
    return Object.assign({
      id: uid(), nombre: 'Sector', variedad: 'Chardonnay', portainjerto: '1103 Paulsen', anioPlantacion: '', geom: null, areaHa: 0, areaManual: false,
      entreHilera: 2.2, sobreHilera: 0.8, distGotero: 0.8, caudalGotero: 4, lineasPorHilera: 1, brotesPlanta: 14,
      lbpEtapa: { 'Brotación': 25, 'Floración': 45, 'Cuaje': 75, 'Envero': 140, 'Madurez': 150 }, suelo: {}, metodoRiego: '', ea: '', cu: '', es: '',
      metodoKc: 'tabla', prioridad: 2, kcMensual: {}, fiMensual: {}, fiMensualManual: false, iafMediciones: [], lamMaxRiego: '', notas: ''
    }, o || {});
  }

  /** Proyecto con los datos reales de la planilla TESIS_EXCEL (clima 2022–2025, 13 sectores, NDVI, oferta) */
  function prototipo() {
    const X = root.PROTOTIPO; if (!X) return null;
    const P = proyectoVacio('Viña Limarí · datos de la planilla');
    P.finca.ubicacion = 'Ovalle, Valle del Limarí'; P.finca.region = 'Valle del Limarí'; P.finca.elev = 220; P.finca.ubicada = true; P.clima.requiereConfirmar = false; P.finca.lat = -30.6845; P.finca.lon = -71.4046;
    P.oferta = ofertaTesis();
    P.finca.inicio = '2024-08-01'; P.finca.fin = '2025-05-31';
    P.clima = { fuente: 'Planilla TESIS_EXCEL (estación del predio / Agromet)', dias: X.dias.map(d => Object.assign({}, d)) };
    P.oferta.acciones = 34; P.oferta.desmarque = X.oferta.desmarque; P.oferta.horasTurno = X.oferta.horas; P.oferta.efConduccion = X.oferta.ef;
    P.oferta.turnos = {}; Object.entries(X.oferta.acciones).forEach(([m, a]) => { if (+a !== 34) P.oferta.turnos[m] = { acciones: a }; });
    P.oferta.tranque.area = X.oferta.area;
    X.sectores.forEach((x, i) => {
      const s = sectorNuevo({ nombre: x.nombre, variedad: x.variedad, areaHa: x.areaHa, areaManual: true, distGotero: x.distGotero, sobreHilera: x.sobreHilera, entreHilera: x.entreHilera, caudalGotero: x.caudalGotero, lineasPorHilera: x.lineasPorHilera, ea: x.ea, cu: x.cu, es: x.es, suelo: x.suelo, lbpEtapa: x.lbpEtapa, metodoKc: 'tabla', notas: x.clusters ? `Planilla NDVI-DATOS: ${x.clusters.k} clusters; el de mayor área cubre ${Math.round(x.clusters.pctMayor * 100)}% del sector.` : '' });
      P.sectores.push(s);
      P.ndvi.porSector[s.id] = { serie: x.ndvi.map(([f, v]) => ({ fecha: f, k: 1, silScores: [], clusters: [{ id: 0, n: 1, areaHa: s.areaHa, media: v, min: v, max: v, sd: 0 }], dominante: 0, ndviDom: v, ndviMedio: v, fuente: 'planilla' })) };
    });
    P._aguaRevisada = true;
    return P;
  }

  /**
   * Valida un respaldo importado (JSON). Lanza un error si no tiene la forma de un proyecto Water Budget.
   * Fuerza tipos básicos para que datos extraños no rompan la app.
   */
  function validarProyecto(N) {
    const esObj = x => x && typeof x === 'object' && !Array.isArray(x);
    const fecha = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
    if (!esObj(N) || !esObj(N.finca) || !Array.isArray(N.sectores)) throw new Error('El archivo no es un respaldo de Water Budget.');
    if (!fecha(N.finca.inicio) || !fecha(N.finca.fin) || N.finca.fin <= N.finca.inicio) throw new Error('Las fechas de la temporada del respaldo no son válidas.');
    if (N.sectores.length > 500) throw new Error('El respaldo tiene demasiados sectores (máximo 500).');
    const txt = (x, n) => String(x ?? '').slice(0, n || 120);
    N.finca.nombre = txt(N.finca.nombre, 120); N.finca.ubicacion = txt(N.finca.ubicacion, 200);
    ['lat', 'lon', 'elev'].forEach(k => { const v = +N.finca[k]; N.finca[k] = isFinite(v) ? v : (k === 'elev' ? 200 : null); });
    N.sectores = N.sectores.filter(esObj).map(s => { s.nombre = txt(s.nombre, 60) || 'Sector'; s.variedad = txt(s.variedad, 40); s.notas = txt(s.notas, 1000); s.id = txt(s.id, 20) || uid(); if (s.grupoRiego != null) s.grupoRiego = txt(s.grupoRiego, 12); s.metodoRiego = E.METODOS_RIEGO[s.metodoRiego] ? s.metodoRiego : ''; return s; });
    if (N.clima && !Array.isArray(N.clima.dias)) N.clima.dias = [];
    if (N.sondas && !Array.isArray(N.sondas)) N.sondas = [];
    if (N.historico && !Array.isArray(N.historico)) N.historico = [];
    // Registro de campo y bitácora: solo objetos con campos de texto acotados
    N.registros = Array.isArray(N.registros) ? N.registros.filter(r => esObj(r) && fecha(r.fecha) && Array.isArray(r.sectores)).slice(-20000).map(r => { ['nota', 'producto', 'objetivo', 'labor', 'variable', 'unidad', 'via', 'u'].forEach(k => { if (r[k] != null) r[k] = txt(r[k], k === 'nota' ? 500 : 80); }); r.sectores = r.sectores.map(x => txt(x, 20)); return r; }) : [];
    N.bitacora = Array.isArray(N.bitacora) ? N.bitacora.filter(esObj).slice(-3000).map(b => ({ t: txt(b.t, 30), u: txt(b.u, 80), uid: txt(b.uid, 64), e: txt(b.e, 120), s: txt(b.s, 30), a: txt(b.a, 400) })) : [];
    if (N.cem && N.cem.capas && !Array.isArray(N.cem.capas)) N.cem.capas = [];
    if (N.cem && Array.isArray(N.cem.capas)) N.cem.capas = N.cem.capas.filter(esObj).slice(0, 20).map(c => { c.nombre = txt(c.nombre, 40); c.unidad = txt(c.unidad, 12); c.id = txt(c.id, 20); c.puntos = Array.isArray(c.puntos) ? c.puntos.filter(q => esObj(q) && isFinite(+q.lat) && isFinite(+q.lon) && isFinite(+q.v)).slice(0, 60000) : []; return c; });
    if (N.cem && N.cem.refs != null) N.cem.refs = Array.isArray(N.cem.refs) ? N.cem.refs.filter(r => esObj(r) && Array.isArray(r.bounds) && r.bounds.length === 4 && r.bounds.every(x => isFinite(+x)) && (r.url == null || /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+$/.test(r.url))).slice(0, 10).map(r => ({ id: txt(r.id, 20), nombre: txt(r.nombre, 40), bounds: r.bounds.map(Number), op: Math.min(1, Math.max(0.1, +r.op || 0.7)), ver: r.ver !== false, archivo: txt(r.archivo, 80), guardada: !!r.url, url: r.url || undefined })) : [];
    // Puntos de referencia (calicatas) y puntos de muestreo guardados (v2.6)
    const num = (x, d) => isFinite(+x) ? +x : (d == null ? null : d);
    // v2.24 (visita a terreno): fotos de los registros del cuaderno, solo JPEG en data URL de menos de 700 000 caracteres y con identificador simple
    if (N.fotos != null) { const f = esObj(N.fotos) ? N.fotos : {}; N.fotos = {}; Object.keys(f).slice(0, 100).forEach(k => { if (/^[A-Za-z0-9_-]{1,40}$/.test(k) && typeof f[k] === 'string' && f[k].length < 700000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f[k])) N.fotos[k] = f[k]; }); }
    if (N.puntosRef != null) N.puntosRef = Array.isArray(N.puntosRef) ? N.puntosRef.filter(r => esObj(r) && isFinite(+r.lat) && isFinite(+r.lon) && Math.abs(+r.lat) <= 90 && Math.abs(+r.lon) <= 180).slice(0, 3000).map(r => ({ id: txt(r.id, 20), grupo: txt(r.grupo, 60), n: num(r.n), nombre: txt(r.nombre, 60), lat: +r.lat, lon: +r.lon, props: esObj(r.props) ? Object.fromEntries(Object.entries(r.props).slice(0, 12).map(([k, v]) => [txt(k, 40), txt(v, 80)])) : {} })) : [];
    if (N.puntosRefVer != null && !esObj(N.puntosRefVer)) N.puntosRefVer = {};
    if (N.muestreo != null) {
      const m = esObj(N.muestreo) ? N.muestreo : {}; N.muestreo = {};
      Object.keys(m).slice(0, 500).forEach(sid => { if (!Array.isArray(m[sid]) || ['__proto__', 'constructor', 'prototype'].includes(sid)) return; N.muestreo[txt(sid, 20)] = m[sid].filter(x => esObj(x) && Array.isArray(x.puntos)).slice(0, 12).map(x => ({ id: txt(x.id, 20), sid: txt(x.sid, 20), fecha: txt(x.fecha, 12), creado: txt(x.creado, 12), fuente: txt(x.fuente, 12), etiqueta: txt(x.etiqueta, 120), indice: txt(x.indice, 40), epsg: num(x.epsg), modo: x.modo === 'zona' ? 'zona' : x.modo === 'mayor' ? 'mayor' : 'total', gen: num(x.gen, 0), usr: x.usr === true, n: num(x.n, 1), sepM: num(x.sepM, 20), k: num(x.k, 2), ver: !!x.ver, faltan: num(x.faltan, 0),
        info: esObj(x.info) ? { zona: num(x.info.zona, 0), areaHa: num(x.info.areaHa, 0), pctSector: num(x.info.pctSector, 0), manchaHa: num(x.info.manchaHa, 0), sepPedidaM: num(x.info.sepPedidaM, 20), sepUsadaM: num(x.info.sepUsadaM, 20), avisos: (Array.isArray(x.info.avisos) ? x.info.avisos : []).slice(0, 5).map(a => txt(a, 240)) } : undefined,
        colores: esObj(x.colores) ? Object.fromEntries(Object.entries(x.colores).slice(0, 12).filter(([k, v]) => /^#[0-9a-f]{6}$/i.test(v)).map(([k, v]) => [txt(k, 3), v])) : undefined,
        zonas: (Array.isArray(x.zonas) ? x.zonas : []).filter(esObj).slice(0, 12).map(z => ({ zona: num(z.zona, 0), areaHa: num(z.areaHa, 0), cuota: num(z.cuota, 0), colocados: num(z.colocados, 0), nManchas: num(z.nManchas, 0), manchaHa: num(z.manchaHa, 0) })),
        puntos: x.puntos.filter(p => esObj(p) && isFinite(+p.lat) && isFinite(+p.lon)).slice(0, 100).map(p => ({ n: num(p.n, 0), zona: num(p.zona, 0), lat: +p.lat, lon: +p.lon, valor: num(p.valor, 0), mediana: num(p.mediana, 0), zonaHa: num(p.zonaHa, 0), manchaHa: num(p.manchaHa, 0), dBordeM: num(p.dBordeM, 0), huso: txt(p.huso, 4), este: num(p.este, 0), norte: num(p.norte, 0), x: num(p.x, 0), y: num(p.y, 0) })) })); });
    }
    ['__proto__', 'constructor', 'prototype', '_ext'].forEach(k => { delete N[k]; });
    return N;
  }

  const API = { uid, ofertaVacia, ofertaTesis, prototipo, validarProyecto, VARIEDADES, proyectoVacio, demo, sectorNuevo, migrarModoFrecuencia, paraMotor, fechaEnTemporada, temporadaActual };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Estado = API;
})(typeof window !== 'undefined' ? window : globalThis);
