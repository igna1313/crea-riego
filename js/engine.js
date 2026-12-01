/* =====================================================================
   CREA RIEGO · Motor de cálculo
   Fórmulas del proyecto de AFE (I. Palominos, U. de Chile, 2026)
   Archivo puro (sin dependencias). Funciona en navegador y en Node.
   ===================================================================== */
(function (root) {
  'use strict';

  /* ---------------------------------------------------------------
     Utilidades de fechas (todas en 'YYYY-MM-DD', UTC, sin husos)
     --------------------------------------------------------------- */
  const DAY = 86400000;
  const esNum = v => typeof v === 'number' && isFinite(v);
  function iso(d) { return new Date(d).toISOString().slice(0, 10); }
  function ms(isoStr) { return Date.parse(isoStr + 'T00:00:00Z'); }
  function addDays(isoStr, n) { return iso(ms(isoStr) + n * DAY); }
  function diffDays(a, b) { return Math.round((ms(b) - ms(a)) / DAY); }
  function doy(isoStr) { const d = new Date(ms(isoStr)); return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / DAY); }
  function month(isoStr) { return +isoStr.slice(5, 7); }
  function daysInMonth(isoStr) { const y = +isoStr.slice(0, 4), m = +isoStr.slice(5, 7); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function rangeDays(a, b) { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }
  const MESES = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  function fmtCorta(isoStr) { return (+isoStr.slice(8, 10)) + '-' + MESES[month(isoStr)].toLowerCase(); }

  /** Interpreta fechas en formatos comunes de Chile y de exportadores (DropControl, WeatherLink, CEAZA, Excel). */
  function parseFecha(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return v.getTime();
    if (typeof v === 'number') {
      if (v > 20000 && v < 80000) return Math.round((v - 25569) * DAY); // serial Excel
      if (v > 1e11) return v; // ms
      if (v > 1e9) return v * 1000; // s unix
      return null;
    }
    let s = String(v).trim().replace(/\s+/g, ' ');
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?)?/i);
    if (m) {
      let y = +m[3]; if (y < 100) y += 2000;
      let h = +(m[4] || 0); const ap = (m[7] || '').toLowerCase();
      if (ap.startsWith('p') && h < 12) h += 12; if (ap.startsWith('a') && h === 12) h = 0;
      return Date.UTC(y, +m[2] - 1, +m[1], h, +(m[5] || 0), +(m[6] || 0));
    }
    const t = Date.parse(s);
    return isNaN(t) ? null : t;
  }
  /** Número con coma o punto decimal. */
  function num(v) {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return v;
    let s = String(v).trim().replace(/\s/g, '');
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(',', '.');
    const n = parseFloat(s);
    return isNaN(n) ? NaN : n;
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const sum = a => a.reduce((s, x) => s + (esNum(x) ? x : 0), 0);
  const mean = a => { const v = a.filter(esNum); return v.length ? sum(v) / v.length : NaN; };
  const sd = a => { const v = a.filter(esNum), m = mean(v); return v.length > 1 ? Math.sqrt(sum(v.map(x => (x - m) ** 2)) / (v.length - 1)) : 0; };
  function quantile(a, q) { const v = a.filter(esNum).sort((x, y) => x - y); if (!v.length) return NaN; const p = (v.length - 1) * q, i = Math.floor(p); return v[i] + (v[Math.min(i + 1, v.length - 1)] - v[i]) * (p - i); }
  function interp(points, x) { // points [[x,y],...] ordenados
    if (!points || !points.length) return NaN;
    const p = points.slice().sort((a, b) => a[0] - b[0]);
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[p.length - 1][0]) return p[p.length - 1][1];
    for (let i = 1; i < p.length; i++) if (x <= p[i][0]) { const [x0, y0] = p[i - 1], [x1, y1] = p[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0 || 1); }
    return NaN;
  }

  /* ---------------------------------------------------------------
     Clima: radiación extraterrestre, ETo FAO-56, Evaporación Valiantzas
     --------------------------------------------------------------- */
  /** Ra (MJ m-2 d-1), FAO-56 ec. 21 */
  function Ra(latDeg, j) {
    const phi = latDeg * Math.PI / 180, Gsc = 0.0820;
    const dr = 1 + 0.033 * Math.cos(2 * Math.PI * j / 365);
    const dec = 0.409 * Math.sin(2 * Math.PI * j / 365 - 1.39);
    const ws = Math.acos(clamp(-Math.tan(phi) * Math.tan(dec), -1, 1));
    return 24 * 60 / Math.PI * Gsc * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
  }
  const esat = T => 0.6108 * Math.exp(17.27 * T / (T + 237.3));
  /** Viento a 2 m desde altura z (FAO-56 ec. 47) */
  function u2From(uz, z) { return uz * 4.87 / Math.log(67.8 * z - 5.42); }
  /** ETo Penman-Monteith FAO-56 diaria (mm/d). d = {tmax,tmin,hr,rs,u2}; si falta Rs se estima por Hargreaves-Samani. */
  function etoPM(d, latDeg, elev, j) {
    const Tmax = d.tmax, Tmin = d.tmin;
    if (!esNum(Tmax) || !esNum(Tmin)) return NaN;
    const T = esNum(d.tmed) ? d.tmed : (Tmax + Tmin) / 2;
    const ra = Ra(latDeg, j);
    let rs = d.rs; if (!esNum(rs)) rs = 0.16 * Math.sqrt(Math.max(Tmax - Tmin, 0)) * ra;
    const P = 101.3 * Math.pow((293 - 0.0065 * (elev || 0)) / 293, 5.26), gam = 0.000665 * P;
    const delta = 4098 * esat(T) / Math.pow(T + 237.3, 2);
    const es = (esat(Tmax) + esat(Tmin)) / 2;
    const ea = esNum(d.hr) ? es * d.hr / 100 : esat(Tmin);
    const u2 = esNum(d.u2) ? d.u2 : 2;
    const rso = (0.75 + 2e-5 * (elev || 0)) * ra;
    const rns = 0.77 * rs;
    const rnl = 4.903e-9 * (Math.pow(Tmax + 273.16, 4) + Math.pow(Tmin + 273.16, 4)) / 2 * (0.34 - 0.14 * Math.sqrt(Math.max(ea, 0))) * (1.35 * Math.min(rs / rso, 1) - 0.35);
    const rn = rns - rnl;
    const eto = (0.408 * delta * rn + gam * 900 / (T + 273) * u2 * (es - ea)) / (delta + gam * (1 + 0.34 * u2));
    return Math.max(0, eto);
  }
  /** Ec. 2 · Evaporación de superficie libre, Penman simplificada (Valiantzas, 2006), mm/d */
  function evapValiantzas(T, RH, Rs, ra) {
    if (!esNum(T) || !esNum(Rs) || !esNum(ra) || ra <= 0) return NaN;
    const rh = esNum(RH) ? RH : 50;
    const e = 0.047 * Rs * Math.sqrt(T + 9.5) - 2.4 * Math.pow(Rs / ra, 2) + 0.09 * (T + 20) * (1 - rh / 100);
    return Math.max(0, e);
  }
  /** Ec. 1 · Volumen evaporado (m3) = A (m2) · E (mm/d) · D (d) / 1000 */
  const evapVolumen = (A, E, D) => A * E * D / 1000;

  /* ---------------------------------------------------------------
     Tiempo térmico: grados-día (GDD) por métodos clásicos
     --------------------------------------------------------------- */
  /**
   * GDD diario. cfg = {metodo, tb, tsup}
   *  - 'promedio'   : máx(0, (Tmáx+Tmín)/2 − Tb)  (Winkler; el de la planilla prototipo)
   *  - 'modificado' : Tmáx ≤ Tsup y Tmín ≥ Tb antes de promediar (umbral horizontal)
   *  - 'seno'       : seno simple de Baskerville y Emin (1969) con corte horizontal en Tsup
   *  - 'triangulo'  : triángulo simple (Lindsey y Newman, 1956) con corte horizontal en Tsup
   */
  function gddDia(tmax, tmin, cfg) {
    cfg = cfg || {}; const tb = cfg.tb ?? 10, tsup = cfg.tsup ?? 30, met = cfg.metodo || 'promedio';
    if (!esNum(tmax) || !esNum(tmin)) return NaN;
    if (tmin > tmax) { const x = tmin; tmin = tmax; tmax = x; }
    if (met === 'promedio') return Math.max(0, (tmax + tmin) / 2 - tb);
    if (met === 'modificado') return Math.max(0, (Math.min(tmax, tsup) + Math.max(tmin, tb)) / 2 - tb);
    const sobre = met === 'triangulo' ? triangSobre : senoSobre;
    return Math.max(0, sobre(tmax, tmin, tb) - (tsup > tb ? sobre(tmax, tmin, tsup) : 0));
  }
  function senoSobre(tmax, tmin, u) { // grados-día sobre el umbral u (seno simple)
    if (tmin >= u) return (tmax + tmin) / 2 - u;
    if (tmax <= u) return 0;
    const M = (tmax + tmin) / 2, a = (tmax - tmin) / 2, th = Math.asin(clamp((u - M) / a, -1, 1));
    return ((M - u) * (Math.PI / 2 - th) + a * Math.cos(th)) / Math.PI;
  }
  function triangSobre(tmax, tmin, u) {
    if (tmin >= u) return (tmax + tmin) / 2 - u;
    if (tmax <= u) return 0;
    return Math.pow(tmax - u, 2) / (2 * (tmax - tmin));
  }
  const GDD_METODOS = { promedio: 'Promedio simple (Winkler)', modificado: 'Promedio con umbrales (Tmáx ≤ Tsup, Tmín ≥ Tb)', seno: 'Seno simple (Baskerville y Emin, 1969)', triangulo: 'Triángulo simple (Lindsey y Newman, 1956)' };

  /** Completa un día de clima: ETo (si falta), evaporación (Valiantzas) y GDD. */
  function completarDia(d, lat, elev, gcfg) {
    const j = doy(d.fecha), ra = esNum(d.ra) ? d.ra : Ra(lat, j);
    const tmed = esNum(d.tmed) ? d.tmed : (esNum(d.tmax) && esNum(d.tmin) ? (d.tmax + d.tmin) / 2 : NaN);
    let rs = d.rs; if (!esNum(rs) && esNum(d.tmax) && esNum(d.tmin)) rs = 0.16 * Math.sqrt(Math.max(d.tmax - d.tmin, 0)) * ra;
    const eto = esNum(d.eto) ? d.eto : etoPM(d, lat, elev, j);
    let gdd = gddDia(d.tmax, d.tmin, gcfg);
    if (!esNum(gdd) && esNum(tmed)) gdd = Math.max(0, tmed - ((gcfg && gcfg.tb) ?? 10));
    return Object.assign({}, d, { tmed, rs, eto, ra, evap: evapValiantzas(tmed, d.hr, rs, ra), gdd, pp: esNum(d.pp) ? d.pp : 0 });
  }

  /**
   * Serie diaria para la temporada: usa datos reales si existen;
   * para días sin datos usa el promedio histórico del mismo día del año (ventana ±3 d).
   */
  function serieTemporada(diasClima, inicio, fin, lat, elev, eventos, gcfg) {
    const byDate = new Map();
    (diasClima || []).forEach(d => { if (d && d.fecha) byDate.set(d.fecha, completarDia(d, lat, elev, gcfg)); });
    const clim = Array.from({ length: 367 }, () => ({ eto: [], tmed: [], gdd: [], evap: [], pp: [] }));
    byDate.forEach(d => { const j = doy(d.fecha); for (let k = -3; k <= 3; k++) { const jj = ((j + k - 1 + 366) % 366) + 1; ['eto', 'tmed', 'gdd', 'evap', 'pp'].forEach(f => { if (esNum(d[f])) clim[jj][f].push(d[f]); }); } });
    const fallbackEto = j => { const x = Math.cos(2 * Math.PI * (j - 15) / 365); return 3.4 + 2.1 * x; };
    const out = rangeDays(inicio, fin).map(f => {
      if (byDate.has(f) && esNum(byDate.get(f).eto)) return Object.assign({ origen: 'real' }, byDate.get(f));
      const j = doy(f), c = clim[j];
      const t = c.tmed.length ? mean(c.tmed) : 12 + 7 * Math.cos(2 * Math.PI * (j - 20) / 365);
      return { fecha: f, eto: c.eto.length ? mean(c.eto) : fallbackEto(j), tmed: t, gdd: c.gdd.length ? mean(c.gdd) : Math.max(0, t - 10), evap: c.evap.length ? mean(c.evap) : fallbackEto(j) * 1.1, pp: c.pp.length ? mean(c.pp) : 0, origen: c.eto.length ? 'promedio' : 'supuesto' };
    });
    (eventos || []).forEach(ev => { const d = out.find(o => o.fecha === ev.fecha); if (d) { d.pp = (d.pp || 0) + (+ev.mm || 0); d.origen += '+evento'; } });
    return out;
  }

  /** Precipitación efectiva diaria simple: P > umbral → P·factor */
  function pef(pp, cfg) { cfg = cfg || {}; const u = cfg.umbral ?? 5, f = cfg.factor ?? 0.8; return pp > u ? pp * f : 0; }

  /* ---------------------------------------------------------------
     Demanda: Kc por 4 métodos + estrategias RDC / RDS
     --------------------------------------------------------------- */
  /** Ec. 3 · Costanza et al. (2004): área foliar por brote (cm²) desde largo de brote primario (cm) */
  function afBrote(lbp, cfg) { const a = cfg?.a ?? 17.184, b = cfg?.b ?? -325.03; return Math.max(0, a * lbp + b); }
  /** Ec. 4 · IAF = AF planta (m²) / superficie de suelo por planta (m²) */
  function iaf(lbpProm, brotesPlanta, entreHilera, sobreHilera, cfg) {
    const afPlanta = afBrote(lbpProm, cfg) * (brotesPlanta || 1) / 10000;
    return afPlanta / ((entreHilera || 2.2) * (sobreHilera || 0.8));
  }
  /** Ec. 5 · Kc = 0,54·IAF + 0,16 (Munitz et al., 2019) */
  const kcIAF = (IAF, cfg) => (cfg?.a ?? 0.54) * IAF + (cfg?.b ?? 0.16);
  /** Ec. 6 · Kc = 1,048·NDVI − 0,080 (Al-Bakri et al., 2022) */
  const kcNDVI = (ndvi, cfg) => (cfg?.a ?? 1.048) * ndvi + (cfg?.b ?? -0.08);

  /* ---------- Índices espectrales Sentinel-2 (reflectancia de superficie L2A, 0–1) ----------
   * Bandas: B02 azul, B03 verde, B04 rojo, B05/B06/B07 borde rojo, B08 NIR (10 m),
   * B8A NIR angosto (20 m), B11/B12 SWIR (20 m). */
  const nd = (a, b) => { const s = a + b; return s > 0 ? (a - b) / s : NaN; };
  const INDICES = {
    ndvi: { bajo: 'menor vigor', alto: 'mayor vigor', nombre: 'NDVI', titulo: 'Vigor general', bandas: ['B04', 'B08'], formula: '(B8 − B4) / (B8 + B4)', rango: [0.1, 0.85], rampa: 'vigor',
      uso: 'Índice de vigor clásico. Es el que alimenta el Kc (Al-Bakri) y los clusters de cada sector.', f: b => nd(b.B08, b.B04) },
    evi: { bajo: 'menor vigor', alto: 'mayor vigor', nombre: 'EVI', titulo: 'Vigor sin saturación', bandas: ['B02', 'B04', 'B08'], formula: '2,5 · (B8 − B4) / (B8 + 6·B4 − 7,5·B2 + 1)', rango: [0.05, 0.7], rampa: 'vigor',
      uso: 'Corrige el efecto de la atmósfera y no se satura con follaje denso: separa mejor los sectores muy vigorosos.', f: b => { const d = b.B08 + 6 * b.B04 - 7.5 * b.B02 + 1; const v = d > 0 ? 2.5 * (b.B08 - b.B04) / d : NaN; return Math.abs(v) > 2 ? NaN : v; } },
    savi: { bajo: 'menor vigor', alto: 'mayor vigor', nombre: 'SAVI', titulo: 'Vigor corregido por suelo', bandas: ['B04', 'B08'], formula: '1,5 · (B8 − B4) / (B8 + B4 + 0,5)', rango: [0.05, 0.6], rampa: 'vigor',
      uso: 'Reduce el efecto del suelo desnudo entre hileras (L = 0,5); útil en viñedos jóvenes o con poca cobertura.', f: b => { const d = b.B08 + b.B04 + 0.5; return d > 0 ? 1.5 * (b.B08 - b.B04) / d : NaN; } },
    msavi: { bajo: 'menor vigor', alto: 'mayor vigor', nombre: 'MSAVI2', titulo: 'Vigor con ajuste automático de suelo', bandas: ['B04', 'B08'], formula: '(2·B8 + 1 − √((2·B8 + 1)² − 8·(B8 − B4))) / 2', rango: [0.05, 0.6], rampa: 'vigor',
      uso: 'Como SAVI, pero ajusta solo el factor de suelo. Bueno al inicio de temporada (brotación).', f: b => { const a = 2 * b.B08 + 1, q = a * a - 8 * (b.B08 - b.B04); return q >= 0 ? (a - Math.sqrt(q)) / 2 : NaN; } },
    gndvi: { bajo: 'menos clorofila', alto: 'más clorofila', nombre: 'GNDVI', titulo: 'Clorofila (verde)', bandas: ['B03', 'B08'], formula: '(B8 − B3) / (B8 + B3)', rango: [0.2, 0.8], rampa: 'vigor',
      uso: 'Más sensible a la clorofila que el NDVI; ayuda a detectar diferencias de nitrógeno.', f: b => nd(b.B08, b.B03) },
    ndre: { bajo: 'menos clorofila', alto: 'más clorofila', nombre: 'NDRE', titulo: 'Clorofila / nitrógeno (borde rojo)', bandas: ['B05', 'B8A'], formula: '(B8A − B5) / (B8A + B5)', rango: [0.05, 0.45], rampa: 'vigor',
      uso: 'Usa el borde rojo: sigue la clorofila aun con follaje denso (cuaja–envero). Resolución 20 m.', f: b => nd(b.B8A, b.B05) },
    cire: { bajo: 'menos clorofila', alto: 'más clorofila', nombre: 'CIre', titulo: 'Contenido de clorofila', bandas: ['B05', 'B07'], formula: 'B7 / B5 − 1', rango: [0.3, 3.5], rampa: 'vigor',
      uso: 'Índice de clorofila de borde rojo (Gitelson). Relacionado con el contenido de clorofila del follaje. Resolución 20 m.', f: b => b.B05 > 0 ? b.B07 / b.B05 - 1 : NaN },
    ndmi: { bajo: 'menos agua en el follaje', alto: 'más agua en el follaje', nombre: 'NDMI', titulo: 'Agua en el follaje', bandas: ['B8A', 'B11'], formula: '(B8A − B11) / (B8A + B11)', rango: [-0.15, 0.45], rampa: 'agua',
      uso: 'Contenido de agua de las hojas. Valores que bajan entre fechas o sectores más bajos que el resto pueden indicar estrés hídrico. Resolución 20 m.', f: b => nd(b.B8A, b.B11) },
    ndwi: { bajo: 'más seco', alto: 'más agua', nombre: 'NDWI', titulo: 'Agua superficial', bandas: ['B03', 'B08'], formula: '(B3 − B8) / (B3 + B8)', rango: [-0.7, 0.2], rampa: 'agua',
      uso: 'Detecta agua libre (tranques, canales, sectores anegados): positivo = agua. En follaje sano es negativo.', f: b => nd(b.B03, b.B08) }
  };
  const INDICES_CLAVES = Object.keys(INDICES);
  function bandasIndices(claves) { const s = new Set(['B04', 'B08']); (claves || []).forEach(k => INDICES[k] && INDICES[k].bandas.forEach(x => s.add(x))); return [...s]; }
  /** Calcula los índices pedidos a partir de reflectancias {B02:…, B04:…}. Devuelve {clave: valor|NaN} */
  function calcIndices(b, claves) {
    const o = {};
    (claves || INDICES_CLAVES).forEach(k => { const d = INDICES[k]; if (!d) return; if (d.bandas.some(x => !(b[x] > 0))) { o[k] = NaN; return; } const v = d.f(b); o[k] = isFinite(v) ? v : NaN; });
    return o;
  }
  /** Estadística de un índice dentro de un sector */
  function statsIndice(vals) {
    const v = vals.filter(x => esNum(x)); if (!v.length) return null;
    const s = v.slice().sort((a, b) => a - b), n = s.length, q = p => { const i = (n - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.min(n - 1, lo + 1)] - s[lo]) * (i - lo); };
    const media = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, n - 1));
    return { n, media, mediana: q(0.5), sd, p10: q(0.1), p90: q(0.9), cv: media ? Math.abs(sd / media) * 100 : null };
  }

  /** Etapas fenológicas (planilla prototipo) y su agrupación para riego deficitario */
  const FENO = ['Dormancia', 'Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez', 'Postcosecha'];
  const FENO_S = { 'Dormancia': 'S0', 'Brotación': 'S1', 'Floración': 'S1', 'Cuaje': 'S2', 'Envero': 'S3', 'Madurez': 'S3', 'Postcosecha': 'S4' };
  const ETAPAS = { S1: 'Brotación → cuaje', S2: 'Cuaje → envero', S3: 'Envero → cosecha', S4: 'Postcosecha' };
  /** Umbrales de grados-día por defecto (planilla): brotación 80, floración 350, cuaje 450, envero 850, madurez 1200 */
  const UMBRALES_GDD = { 'Brotación': 80, 'Floración': 350, 'Cuaje': 450, 'Envero': 850, 'Madurez': 1200 };
  /**
   * Estado fenológico del día.
   * modo 'gdd': por GDD acumulados desde el inicio de temporada y umbrales; modo 'fechas': por fechas.
   */
  function fenologiaDia(fecha, acc, fen, cfg) {
    fen = fen || {};
    if (fen.cosecha && fecha >= fen.cosecha && (cfg.fenoModo === 'fechas' || cfg.usarCosecha)) return 'Postcosecha';
    if ((cfg.fenoModo || 'gdd') === 'gdd') {
      const U = Object.assign({}, UMBRALES_GDD, cfg.umbralesGDD || {});
      let e = 'Dormancia';
      ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'].forEach(k => { if (acc >= U[k]) e = k; });
      return e;
    }
    if (fen.envero && fecha >= fen.envero) return 'Envero';
    if (fen.cuaja && fecha >= fen.cuaja) return 'Cuaje';
    if (fen.brotacion && fecha >= fen.brotacion) return 'Brotación';
    return 'Dormancia';
  }
  function etapa(fecha, fen) { // compatibilidad: etapa S1..S4 por fechas
    const e = fenologiaDia(fecha, 0, fen, { fenoModo: 'fechas' }); return FENO_S[e] === 'S0' ? 'S1' : FENO_S[e];
  }

  /** Reglas por defecto según el proyecto (Shellie 2019; Kar et al. 2025; Basile et al. 2012) */
  function reglasDefecto() {
    return {
      rdc: {
        'Malbec': { S1: 100, S2: 100, S3: 70, S4: 70 },
        'Pinot Noir': { S1: 100, S2: 100, S3: 75, S4: 75 },
        'Chardonnay': { S1: 100, S2: 50, S3: 100, S4: 100 },
        '_otra': { S1: 100, S2: 100, S3: 75, S4: 75 }
      },
      rds: { '_todas': { S1: 70, S2: 70, S3: 35, S4: 35 } },
      completo: { '_todas': { S1: 100, S2: 100, S3: 100, S4: 100 } }
    };
  }
  function pctEstrategia(estrategia, variedad, et, reglas) {
    if (et === 'S0') et = 'S1';
    reglas = reglas || reglasDefecto();
    if (estrategia === 'rdc') { const r = reglas.rdc[variedad] || reglas.rdc['_otra']; return r[et] ?? 100; }
    if (estrategia === 'rds') return reglas.rds['_todas'][et] ?? 100;
    if (estrategia === 'personalizada' && reglas.personalizada) { const r = reglas.personalizada[variedad] || reglas.personalizada['_todas']; return r ? (r[et] ?? 100) : 100; }
    return 100;
  }

  /** Serie temporal (fecha, valor) → valor interpolado/sostenido para una fecha */
  function valorEnFecha(serie, fecha, escalon) {
    if (!serie || !serie.length) return NaN;
    const pts = serie.filter(p => esNum(p.v)).map(p => [ms(p.fecha), p.v]).sort((a, b) => a[0] - b[0]);
    if (!pts.length) return NaN;
    if (escalon) { const t = ms(fecha); let v = pts[0][1]; for (const p of pts) { if (p[0] <= t) v = p[1]; else break; } return v; }
    return interp(pts, ms(fecha));
  }

  /** Kc tabulado: curva continua vs GDD desde brotación (Fidelibus et al., 2022) o Kc por etapa (planilla) */
  function kcTabulado(cfg, fenoNombre, gddBrot) {
    if ((cfg.kcModo || 'curva') === 'etapa') { const t = cfg.kcEtapa || {}; return esNum(+t[fenoNombre]) ? +t[fenoNombre] : 0.15; }
    if (fenoNombre === 'Dormancia') return cfg.kcReposo ?? 0.15;
    return interp(cfg.kcTabla, gddBrot);
  }

  /**
   * Kc diario de un sector según su método.
   * ctx: {cfg (demanda), sector, fecha, feno (nombre etapa), gddBrot}
   */
  function kcDia(ctx) {
    const { cfg, sector, fecha, feno, gddBrot } = ctx;
    const kcTab = kcTabulado(cfg, feno, gddBrot);
    const metodo = sector.metodoKc || 'tabla';
    let kc = kcTab, fuente = 'tabla';
    if (feno === 'Dormancia' && metodo !== 'manual') return { kc: kcTab, kcTab, fuente: 'reposo' };
    if (metodo === 'iaf') {
      let ser = (sector.iafMediciones || []).filter(m => m.lbp && m.lbp.length).map(m => ({ fecha: m.fecha, v: iaf(mean(m.lbp), m.brotes || sector.brotesPlanta, sector.entreHilera, sector.sobreHilera, cfg.costanza) }));
      let v = NaN;
      if (ser.some(s => s.fecha <= fecha)) v = valorEnFecha(ser, fecha);
      else if (sector.lbpEtapa && esNum(+sector.lbpEtapa[feno])) v = iaf(+sector.lbpEtapa[feno], sector.brotesPlanta, sector.entreHilera, sector.sobreHilera, cfg.costanza);
      if (esNum(v)) { kc = kcIAF(v, cfg.munitz); fuente = 'IAF'; }
    } else if (metodo === 'ndvi') {
      const ser = (sector.ndviSerie || []).map(p => ({ fecha: p.fecha, v: p.ndvi }));
      const v = valorEnFecha(ser, fecha, cfg.ndviEscalon);
      if (esNum(v)) { kc = kcNDVI(v, cfg.ndviKc); fuente = 'NDVI'; }
    } else if (metodo === 'fi') {
      const m = month(fecha);
      let v = sector.fiMensual && esNum(+sector.fiMensual[m]) && +sector.fiMensual[m] > 0 ? +sector.fiMensual[m] : NaN;
      if (esNum(v)) fuente = 'FI sonda';
      else if (cfg.fiEtapa && esNum(+cfg.fiEtapa[feno])) { v = +cfg.fiEtapa[feno]; fuente = 'FI por etapa'; }
      if (esNum(v)) kc = v;
    } else if (metodo === 'manual') {
      const m = month(fecha);
      const v = sector.kcMensual && +sector.kcMensual[m];
      if (esNum(v) && v > 0) { kc = v; fuente = 'manual'; }
    }
    return { kc: clamp(kc, 0, cfg.kcMax ?? 1.6), kcTab, fuente };
  }

  /** Precipitación del sistema por goteo (mm/h) */
  function ppSistema(s) {
    const q = +s.caudalGotero || 4, dg = +s.distGotero || 0.8, eh = +s.entreHilera || 2.2, l = +s.lineasPorHilera || 1;
    return q * l / (dg * eh);
  }

  /** Suelo: lámina de reposición (umbral de riego) como en la planilla: (CC − PMP)/100 · Da · prof · MAD */
  function sueloSector(s, cfg) {
    const d = Object.assign({ cc: 28, pmp: 14, da: 1.35, prof: 400, mad: 0.3 }, cfg && cfg.sueloDef || {}, s && s.suelo || {});
    const ccP = d.cc / 100 * d.da * d.prof, pmpP = d.pmp / 100 * d.da * d.prof;
    return { cc: +d.cc, pmp: +d.pmp, da: +d.da, prof: +d.prof, mad: +d.mad, ccPerfil: ccP, pmpPerfil: pmpP, umbral: (ccP - pmpP) * d.mad, nap: ccP - (ccP - pmpP) * d.mad };
  }
  /**
   * Balance diario de agua en el suelo (cubeta): Hw = Hw − ETc + Pef; si Hw cae bajo el nivel de agotamiento
   * permitido (CC − umbral) se riega y se vuelve a CC. Devuelve eventos de riego por día.
   */
  function balanceSuelo(dias, suelo) {
    let Hw = suelo.ccPerfil; const out = [];
    for (const d of dias) {
      if (d.etapaFeno === 'Dormancia') { Hw = suelo.ccPerfil; out.push({ fecha: d.fecha, hw: Hw, riego: false, lamina: 0 }); continue; }
      let h = Math.min(suelo.ccPerfil, Hw - d.etcAj + d.pef);
      let riego = false, lam = 0;
      if (h < suelo.nap) { riego = true; lam = suelo.ccPerfil - h; h = suelo.ccPerfil; }
      Hw = h; out.push({ fecha: d.fecha, hw: Hw, riego, lamina: lam });
    }
    return out;
  }

  /** Semanas de la temporada. */
  function semanas(inicio, fin) {
    const out = []; let i = 0;
    for (let d = inicio; d <= fin; d = addDays(d, 7), i++) { const f = addDays(d, 6) > fin ? fin : addDays(d, 6); out.push({ i, inicio: d, fin: f, label: 'S' + (i + 1), corta: fmtCorta(d), dias: diffDays(d, f) + 1 }); }
    return out;
  }

  /**
   * Demanda diaria y semanal de todos los sectores.
   * opts.metodoForzado: calcula todos los sectores con un método de Kc (para comparar métodos).
   */
  function demanda(P, clima, estrategia, opts) {
    opts = opts || {};
    const cfg = P.demanda, temp = P.finca;
    const sem = semanas(temp.inicio, temp.fin);
    const sectores = (P.sectores || []).map(s0 => {
      const s = opts.metodoForzado ? Object.assign({}, s0, { metodoKc: opts.metodoForzado }) : s0;
      const ea = esNum(+s.ea) && +s.ea > 0 ? +s.ea : (cfg.ea ?? 0.9), cu = esNum(+s.cu) && +s.cu > 0 ? +s.cu : (cfg.cu ?? 0.9), es = esNum(+s.es) && +s.es > 0 ? +s.es : (cfg.es ?? 1);
      const efTotal = ea * cu * es;
      const fen = (cfg.fenologia || {})[s.variedad] || (cfg.fenologia || {})['_todas'] || {};
      const modoGdd = (cfg.fenoModo || 'gdd') === 'gdd';
      const U = Object.assign({}, UMBRALES_GDD, cfg.umbralesGDD || {});
      let acc = 0, accBrot = 0, brotado = false;
      const dias = clima.map(d => {
        acc += esNum(d.gdd) ? d.gdd : 0;
        const feno = fenologiaDia(d.fecha, acc, fen, cfg);
        if (!brotado && feno !== 'Dormancia') brotado = true;
        if (brotado) accBrot += esNum(d.gdd) ? d.gdd : 0;
        const gddBrot = modoGdd ? Math.max(0, acc - U['Brotación']) : accBrot;
        const k = kcDia({ cfg, sector: s, fecha: d.fecha, feno, gddBrot });
        const et = FENO_S[feno];
        const pct = pctEstrategia(estrategia || cfg.estrategia || 'completo', s.variedad, et, cfg.reglas);
        const etc = d.eto * k.kc;
        const etcAj = etc * pct / 100;
        const pe = pef(d.pp, cfg.pef);
        const dn = Math.max(0, etcAj - pe);
        return { fecha: d.fecha, eto: d.eto, kc: k.kc, kcTab: k.kcTab, kcFuente: k.fuente, etc, pct, etcAj, pef: pe, dn, gdd: acc, gddBrot, etapaFeno: feno, etapa: et === 'S0' ? 'S1' : et };
      });
      const suelo = sueloSector(s, cfg);
      const bal = balanceSuelo(dias, suelo);
      bal.forEach((b, i) => { dias[i].hw = b.hw; dias[i].riego = b.riego; dias[i].laminaRiego = b.lamina; });
      const area = +s.areaHa || 0;
      const semS = sem.map(w => {
        const ds = dias.filter(d => d.fecha >= w.inicio && d.fecha <= w.fin);
        const dn = sum(ds.map(d => d.dn));
        const db = dn / efTotal;
        return {
          eto: sum(ds.map(d => d.eto)), etc: sum(ds.map(d => d.etc)), etcAj: sum(ds.map(d => d.etcAj)), pef: sum(ds.map(d => d.pef)),
          kc: mean(ds.map(d => d.kc)), kcFuente: ds.length ? ds[ds.length - 1].kcFuente : '', pct: mean(ds.map(d => d.pct)), etapa: ds.length ? ds[ds.length - 1].etapa : '',
          etapaFeno: ds.length ? ds[ds.length - 1].etapaFeno : '', gdd: ds.length ? ds[ds.length - 1].gdd : 0, dn, db, m3: db * area * 10,
          riegosSuelo: ds.filter(d => d.riego).length, etcMax: Math.max(0, ...ds.map(d => d.etcAj))
        };
      });
      // recomendación por etapa fenológica (como la planilla): frecuencia y tiempo de riego
      const pp = ppSistema(s);
      const porEtapa = FENO.filter(f => f !== 'Dormancia').map(f => {
        const ds = dias.filter(d => d.etapaFeno === f); if (!ds.length) return null;
        const nR = ds.filter(d => d.riego).length;
        const etcMax = Math.max(...ds.map(d => d.etcAj));
        return { etapa: f, dias: ds.length, desde: ds[0].fecha, hasta: ds[ds.length - 1].fecha, riegos: nR, frecuencia: nR ? ds.length / nR : null, tiempoRiego: suelo.umbral / (pp * efTotal), tiempoDiario: etcMax / (pp * efTotal), etcMedia: mean(ds.map(d => d.etcAj)), etcMax, kc: mean(ds.map(d => d.kc)) };
      }).filter(Boolean);
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, area, semanas: semS, dias, suelo, porEtapa, efTotal, pp, totalMm: sum(semS.map(w => w.db)), totalM3: sum(semS.map(w => w.m3)) };
    });
    const totalSem = sem.map((w, i) => sum(sectores.map(s => s.semanas[i].m3)));
    return { semanas: sem, sectores, totalSem, total: sum(totalSem), efTotal: sectores.length ? mean(sectores.map(s => s.efTotal)) : (cfg.ea ?? 0.9) * (cfg.cu ?? 0.9) * (cfg.es ?? 1) };
  }

  /* ---------------------------------------------------------------
     Oferta: canal (acciones, desmarque, prorrata), pozo, tranque
     --------------------------------------------------------------- */
  /** Oferta diaria de canal en m3 (llega al predio, ya corregida por conducción) */
  function ofertaCanalDia(fecha, o) {
    const m = month(fecha), acc = +o.acciones || 0, ef = (o.efConduccion ?? 60) / 100;
    if ((o.modoCanal || 'turnos') === 'turnos') {
      // Planilla: Q (m³/h) = acciones × l/s por acción × desmarque × Ef × 3,6 ; V = Q × horas de turno × turnos del mes
      const r = turnoMes(o, m, daysInMonth(fecha));
      return r.acciones * (+o.lsPorAccion || 1) * r.desmarque / 100 * ef * 3.6 * r.horas * r.turnos / daysInMonth(fecha);
    }
    if (o.modoCanal === 'm3') { // desmarque: m3 por acción en la temporada, distribuido por mes (%)
      const vol = acc * (+o.m3PorAccion || 0);
      const pctMes = (o.distribMensual && +o.distribMensual[m]) || 0;
      return vol * pctMes / 100 / daysInMonth(fecha) * ef;
    }
    // modo caudal: l/s por acción × prorrata mensual (%) × fracción de días con turno
    const ls = acc * (+o.lsPorAccion || 1) * (((o.prorrataMensual && o.prorrataMensual[m]) ?? 100) / 100);
    const diasTurno = (o.diasTurnoMes && esNum(+o.diasTurnoMes[m]) && o.diasTurnoMes[m] !== '') ? +o.diasTurnoMes[m] : daysInMonth(fecha);
    return ls * 86.4 * (diasTurno / daysInMonth(fecha)) * ef;
  }
  /** Valores del mes para el modo desmarque y turnos (vacío = valor general) */
  function turnoMes(o, m, dm) {
    const t = (o.turnos && o.turnos[m]) || {};
    const v = (x, def) => (x === '' || x == null || !esNum(+x)) ? def : +x;
    return { acciones: v(t.acciones, +o.acciones || 0), desmarque: v(t.desmarque, o.desmarque ?? 100), horas: v(t.horas, o.horasTurno ?? 24), turnos: v(t.turnos, (o.turnosMes === '' || o.turnosMes == null) ? (dm || 30) : +o.turnosMes) };
  }
  function ofertaPozoDia(o) {
    const p = o.pozo || {}; if (!p.activo) return 0;
    return (+p.ls || 0) * 3.6 * (+p.horasDia || 0) * ((+p.diasSemana || 7) / 7) * ((p.eficiencia ?? 100) / 100);
  }
  /** Oferta semanal: canal, pozo potencial, evaporación potencial del tranque, entregas extra (compras / arriendos) */
  function oferta(P, clima) {
    const o = P.oferta, sem = semanas(P.finca.inicio, P.finca.fin);
    const A = o.tranque && o.tranque.activo ? (+o.tranque.area || 0) : 0;
    const extras = o.entregasExtra || [];
    return sem.map(w => {
      const ds = clima.filter(d => d.fecha >= w.inicio && d.fecha <= w.fin);
      const canal = sum(ds.map(d => ofertaCanalDia(d.fecha, o))) + sum(extras.filter(e => e.fecha >= w.inicio && e.fecha <= w.fin).map(e => (+e.m3 || 0) * ((o.efConduccion ?? 60) / 100)));
      const pozo = ds.length * ofertaPozoDia(o);
      const evapMm = sum(ds.map(d => d.evap));
      const evap = evapVolumen(A, evapMm / Math.max(ds.length, 1), ds.length);
      return { canal, pozo, evapMm, evap };
    });
  }
  function ofertaResumen(P, clima) {
    const of = oferta(P, clima), o = P.oferta;
    const bruto = (o.modoCanal === 'm3') ? (+o.acciones || 0) * (+o.m3PorAccion || 0) : null;
    return { semanas: of, canal: sum(of.map(w => w.canal)), pozo: sum(of.map(w => w.pozo)), evapPot: sum(of.map(w => w.evap)), brutoDerechos: bruto };
  }

  /**
   * Simulación semanal del balance con tranque y pozo.
   * dem: array m3/semana objetivo. opts.usoPozo: 'no'|'siempre'|'necesidad'
   */
  function simular(P, of, dem) {
    const o = P.oferta, t = o.tranque || {};
    const conT = !!t.activo, vMax = conT ? (+t.volMax || 0) : 0;
    let S = conT ? Math.min(+t.volIni || 0, vMax) : 0;
    const p = o.pozo || {}, uso = p.activo ? (p.uso || 'necesidad') : 'no';
    let pozoRest = esNum(+p.maxTemporada) && +p.maxTemporada > 0 ? +p.maxTemporada : Infinity;
    const A = conT ? (+t.area || 0) : 0;
    const rows = of.map((w, i) => {
      const d = dem[i] || 0;
      let pozo = 0;
      const evap = conT ? Math.min(w.evap * (vMax > 0 ? Math.min(1, (S + w.canal) / vMax) ** 0.5 : 0), S + w.canal) : 0; // superficie se reduce con el nivel
      let avail = S + w.canal - evap;
      if (uso === 'siempre') { pozo = Math.min(w.pozo, pozoRest); }
      else if (uso === 'necesidad' && avail < d) { pozo = Math.min(w.pozo, d - avail, pozoRest); }
      pozoRest -= pozo; avail += pozo;
      const riego = Math.min(d, avail);
      let rem = avail - riego;
      const spill = conT ? Math.max(0, rem - vMax) : rem; // sin tranque: lo no usado se pierde (o se puede vender/ceder)
      S = conT ? Math.min(vMax, rem) : 0;
      return { demanda: d, canal: w.canal, pozo, evap, riego, deficit: d - riego, almacen: S, sobrante: spill };
    });
    const tot = k => sum(rows.map(r => r[k]));
    return { rows, demanda: tot('demanda'), riego: tot('riego'), deficit: tot('deficit'), pozo: tot('pozo'), evap: tot('evap'), sobrante: tot('sobrante'), canal: tot('canal'), cobertura: tot('demanda') > 0 ? tot('riego') / tot('demanda') : 1, A };
  }

  /**
   * Plan optimizado: reduce la demanda por prioridad de sector (1 alta … 3 baja) hasta que sea factible.
   * f_s = max(0, 1 − x·w_p), w = {1:0.5, 2:1, 3:1.5}; bisección sobre x.
   */
  function optimizar(P, of, demRes) {
    const W = { 1: 0.5, 2: 1, 3: 1.5 };
    const secs = demRes.sectores;
    const prio = id => { const s = (P.sectores || []).find(x => x.id === id); return W[(s && s.prioridad) || 2] || 1; };
    const build = x => {
      const fs = secs.map(s => Math.max(0, 1 - x * prio(s.id)));
      const dem = demRes.semanas.map((w, i) => sum(secs.map((s, k) => s.semanas[i].m3 * fs[k])));
      return { fs, dem };
    };
    const base = simular(P, of, demRes.totalSem);
    if (base.deficit <= 1e-6 * Math.max(1, base.demanda)) return { x: 0, factores: secs.map(() => 1), sim: base, factible: true };
    let lo = 0, hi = 2 / 0.5, best = null;
    for (let it = 0; it < 40; it++) {
      const mid = (lo + hi) / 2, b = build(mid), sim = simular(P, of, b.dem);
      if (sim.deficit <= 0.001 * Math.max(1, sim.demanda) + 1) { hi = mid; best = { x: mid, factores: b.fs, sim, dem: b.dem }; } else lo = mid;
    }
    if (!best) { const b = build(hi); best = { x: hi, factores: b.fs, sim: simular(P, of, b.dem), dem: b.dem }; }
    // 2ª pasada: el agua que rebalsaría (tranque lleno o sin tranque) se usa para regar más esa semana,
    // sin afectar las semanas siguientes. Así el recorte se concentra donde realmente falta agua.
    const full = demRes.totalSem, plan = best.dem.slice();
    for (let pass = 0; pass < 4; pass++) {
      const sm = simular(P, of, plan); let ch = false;
      sm.rows.forEach((r, i) => { if (r.sobrante > 0.5 && plan[i] < full[i] - 0.5) { plan[i] += Math.min(r.sobrante, full[i] - plan[i]); ch = true; } });
      if (!ch) break;
    }
    best.factoresSem = secs.map((s, k) => demRes.semanas.map((w, i) => {
      const base = sum(secs.map((q, j) => q.semanas[i].m3 * best.factores[j])), gap = full[i] - base;
      const alpha = gap > 1e-9 ? clamp((plan[i] - base) / gap, 0, 1) : 0;
      return best.factores[k] + (1 - best.factores[k]) * alpha;
    }));
    best.dem = plan; best.sim = simular(P, of, plan);
    best.factible = true;
    return best;
  }

  /* ---------------------------------------------------------------
     Programa de riego: tiempos y frecuencias por sector y semana
     --------------------------------------------------------------- */
  function programa(P, demRes, factores, factoresSem) {
    const pr = P.programa || {};
    return demRes.sectores.map((s, k) => {
      const sec = (P.sectores || []).find(x => x.id === s.id) || {};
      const pp = ppSistema(sec);
      // lámina por riego: sonda (NLL − PR) > suelo (umbral de la planilla) > valor general
      const modo = pr.modoFrecuencia || 'suelo';
      const lamMax = +sec.lamMaxRiego || (modo === 'suelo' && s.suelo ? s.suelo.umbral / (s.efTotal || 1) : 0) || +pr.lamMaxRiego || 8;
      const maxR = +pr.maxRiegosSemana || 7, minR = +pr.minRiegosSemana || 1;
      const sem = s.semanas.map((w, i) => {
        const f = factoresSem ? factoresSem[k][i] : (factores ? factores[k] : 1);
        const db = w.db * f;
        if (db < 0.05) return { db: 0, m3: 0, horas: 0, riegos: 0, tRiego: 0, intervalo: null };
        let n = (modo === 'suelo' && !+sec.lamMaxRiego && w.riegosSuelo > 0) ? w.riegosSuelo : Math.ceil(db / lamMax);
        n = clamp(n, minR, maxR);
        const horas = db / pp;
        return { db, m3: db * s.area * 10, horas, riegos: n, tRiego: horas / n, intervalo: 7 / n };
      });
      const totalM3 = sum(sem.map(w => w.m3));
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, area: s.area, pp, lamMax, semanas: sem, totalHoras: sum(sem.map(w => w.horas)), totalM3, factor: s.totalM3 > 0 ? totalM3 / s.totalM3 : 1 };
    });
  }
  /** Horas de bombeo/cabezal requeridas por semana vs disponibles */
  function capacidad(P, prog) {
    const pr = P.programa || {};
    const disp = (+pr.horasDia || 20) * 7 * (+pr.sectoresSimultaneos || 1);
    const n = prog.length ? prog[0].semanas.length : 0;
    return Array.from({ length: n }, (_, i) => { const req = sum(prog.map(s => s.semanas[i].horas)); return { req, disp, ok: req <= disp }; });
  }

  /* ---------------------------------------------------------------
     Clustering: k-means++ y coeficiente Silhouette
     --------------------------------------------------------------- */
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const d2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const t = a[i] - b[i]; s += t * t; } return s; };
  function kmeans(X, k, opts) {
    opts = opts || {}; const n = X.length, dim = X[0].length, R = rng(opts.seed || 42);
    let best = null;
    for (let rep = 0; rep < (opts.reps || 5); rep++) {
      const C = [X[Math.floor(R() * n)].slice()];
      while (C.length < k) { // k-means++
        const D = X.map(x => Math.min(...C.map(c => d2(x, c)))); const tot = sum(D);
        let r = R() * tot, i = 0; while (i < n - 1 && (r -= D[i]) > 0) i++;
        C.push(X[i].slice());
      }
      let lab = new Array(n).fill(0);
      for (let it = 0; it < 100; it++) {
        let ch = false;
        for (let i = 0; i < n; i++) { let bj = 0, bd = Infinity; for (let j = 0; j < k; j++) { const dd = d2(X[i], C[j]); if (dd < bd) { bd = dd; bj = j; } } if (lab[i] !== bj) { lab[i] = bj; ch = true; } }
        const S = Array.from({ length: k }, () => new Array(dim).fill(0)), cnt = new Array(k).fill(0);
        for (let i = 0; i < n; i++) { cnt[lab[i]]++; for (let t = 0; t < dim; t++) S[lab[i]][t] += X[i][t]; }
        for (let j = 0; j < k; j++) if (cnt[j]) for (let t = 0; t < dim; t++) C[j][t] = S[j][t] / cnt[j];
        if (!ch && it > 0) break;
      }
      const inertia = sum(X.map((x, i) => d2(x, C[lab[i]])));
      if (!best || inertia < best.inertia) best = { labels: lab, centers: C, inertia };
    }
    // ordenar clusters por el primer atributo (p.ej. NDVI ascendente → 1 = menor vigor)
    const ord = best.centers.map((c, j) => j).sort((a, b) => best.centers[a][0] - best.centers[b][0]);
    const remap = new Array(k); ord.forEach((j, r) => remap[j] = r);
    return { labels: best.labels.map(l => remap[l]), centers: ord.map(j => best.centers[j]), inertia: best.inertia };
  }
  function silhouette(X, labels, maxN) {
    let idx = X.map((_, i) => i);
    if (maxN && X.length > maxN) { const R = rng(7); idx = idx.map(i => [R(), i]).sort((a, b) => a[0] - b[0]).slice(0, maxN).map(p => p[1]); }
    const k = Math.max(...labels) + 1; if (k < 2) return 0;
    let tot = 0, c = 0;
    for (const i of idx) {
      const dsum = new Array(k).fill(0), cnt = new Array(k).fill(0);
      for (const j of idx) { if (i === j) continue; dsum[labels[j]] += Math.sqrt(d2(X[i], X[j])); cnt[labels[j]]++; }
      const li = labels[i]; if (!cnt[li]) continue;
      const a = dsum[li] / cnt[li]; let b = Infinity;
      for (let j = 0; j < k; j++) if (j !== li && cnt[j]) b = Math.min(b, dsum[j] / cnt[j]);
      tot += (b - a) / Math.max(a, b || 1e-12); c++;
    }
    return c ? tot / c : 0;
  }
  /** Estandariza columnas (z-score); pesos opcionales por columna */
  function estandarizar(X, pesos) {
    const dim = X[0].length, m = [], s = [];
    for (let t = 0; t < dim; t++) { const col = X.map(x => x[t]); m[t] = mean(col); s[t] = sd(col) || 1; }
    return X.map(x => x.map((v, t) => (v - m[t]) / s[t] * (pesos ? (pesos[t] ?? 1) : 1)));
  }
  /**
   * k-medias 1D ÓPTIMO exacto (Ckmeans.1d.dp, Wang & Song 2011) con programación dinámica y divide y vencerás (O(k·n·log n)).
   * x: valores ordenados de menor a mayor. Calcula de una vez todos los k = 1..kMax. Determinista.
   * Devuelve {n, sse:[k → SSE mínima], cortes(k) → índices de inicio de cada grupo (k valores, el primero es 0)}.
   */
  function ckmeans1d(x, kMax) {
    const n = x.length; kMax = Math.max(1, Math.min(kMax, n));
    const c0 = n ? x[Math.floor(n / 2)] : 0, S = new Float64Array(n + 1), Q = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { const v = x[i] - c0; S[i + 1] = S[i] + v; Q[i + 1] = Q[i] + v * v; }
    const cost = (j, i) => { const m = i - j, s = S[i] - S[j]; return Q[i] - Q[j] - s * s / m; }; // SSE de x[j..i-1]
    const D = [null], B = [null];
    let prev = new Float64Array(n + 1).fill(Infinity), cur;
    for (let i = 1; i <= n; i++) prev[i] = cost(0, i);
    D[1] = prev; B[1] = new Int32Array(n + 1);
    for (let m = 2; m <= kMax; m++) {
      cur = new Float64Array(n + 1).fill(Infinity); const bt = new Int32Array(n + 1), P = prev;
      const rec = (lo, hi, oLo, oHi) => {
        if (lo > hi) return; const mid = (lo + hi) >> 1; let best = Infinity, bj = oLo;
        for (let j = oLo; j <= Math.min(oHi, mid - 1); j++) { const v = P[j] + cost(j, mid); if (v < best - 1e-12) { best = v; bj = j; } }
        cur[mid] = best; bt[mid] = bj; rec(lo, mid - 1, oLo, bj); rec(mid + 1, hi, bj, oHi);
      };
      rec(m, n, m - 1, n - 1);
      D[m] = cur; B[m] = bt; prev = cur;
    }
    return {
      n, sse: D.map(r => r ? Math.max(0, r[n]) : null),
      cortes(k) { const ini = new Array(k); let i = n; for (let m = k; m >= 1; m--) { const j = m === 1 ? 0 : B[m][i]; ini[m - 1] = j; i = j; } return ini; }
    };
  }
  /**
   * Silueta EXACTA 1D (distancia absoluta) de todos los puntos, sin muestreo: por grupo se guardan los valores ordenados y sus sumas
   * prefijas, y para cada punto la suma de distancias a un grupo sale en O(1) con un puntero que avanza (O(n·k) tras ordenar).
   * Un grupo de un solo punto aporta 0. labels: 0..k-1 por valor. Devuelve la silueta media.
   */
  function silueta1D(vals, labels) {
    const n = vals.length; let k = 0; for (let i = 0; i < n; i++) if (labels[i] + 1 > k) k = labels[i] + 1;
    if (k < 2 || n < 2) return 0;
    const ord = Array.from({ length: n }, (_, i) => i).sort((a, b) => vals[a] - vals[b] || a - b);
    const arr = Array.from({ length: k }, () => []);
    ord.forEach(i => arr[labels[i]].push(vals[i]));
    const pre = arr.map(a => { const p = new Float64Array(a.length + 1); a.forEach((v, i) => p[i + 1] = p[i] + v); return p; }), ptr = new Int32Array(k);
    let tot = 0;
    for (const i of ord) {
      const x = vals[i], li = labels[i]; let a = 0, b = Infinity;
      for (let c = 0; c < k; c++) {
        const A = arr[c], m = A.length; if (!m) continue;
        while (ptr[c] < m && A[ptr[c]] <= x) ptr[c]++;
        const p = ptr[c], d = x * p - pre[c][p] + (pre[c][m] - pre[c][p]) - x * (m - p);
        if (c === li) a = m > 1 ? d / (m - 1) : NaN; else b = Math.min(b, d / m);
      }
      if (isNaN(a)) continue; // grupo de un punto: s = 0
      const mx = Math.max(a, b); tot += mx > 0 && isFinite(b) ? (b - a) / mx : 0;
    }
    return tot / n;
  }
  /** Suaviza valores por píxel con gauss normalizado (σ en píxeles) dentro de cada sector: x, y (m), g = sector de cada píxel. Devuelve un arreglo con el valor suavizado (el original si no hay dato suavizado) */
  function suavizarPix(x, y, g, vals, res, sigma) {
    const out = Array.from(vals); if (!(sigma > 0)) return out;
    const por = new Map(); for (let i = 0; i < vals.length; i++) { if (vals[i] == null || !isFinite(vals[i])) continue; if (!por.has(g[i])) por.set(g[i], []); por.get(g[i]).push(i); }
    por.forEach(idx => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      idx.forEach(i => { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]); });
      const w = Math.round((x1 - x0) / res) + 1, h = Math.round((y1 - y0) / res) + 1, gr = new Float32Array(w * h).fill(NaN);
      idx.forEach(i => gr[Math.round((y[i] - y0) / res) * w + Math.round((x[i] - x0) / res)] = vals[i]);
      const gs = gaussNorm(gr, w, h, sigma);
      idx.forEach(i => { const v = gs[Math.round((y[i] - y0) / res) * w + Math.round((x[i] - x0) / res)]; if (isFinite(v)) out[i] = v; });
    });
    return out;
  }
  /**
   * Selecciona k por silueta (k = 2..kMax, 8 por defecto) y agrupa. El número de grupos lo decide la silueta; opts.kFijo lo fuerza a mano (opcional).
   * 1D (un índice): k-medias óptimo exacto (ckmeans) y silueta exacta con todos los píxeles. Multivariable: k-means++ (10 reinicios) y silueta con muestra de 3000 (semilla fija).
   * Se descartan los k donde algún grupo tenga < minFrac (5 %) de los píxeles o < minHa (0,05 ha); si ninguno es válido k = 1 (homogéneo).
   * opts.valsOrig: valores originales (1D) con los que se informan medias, mín, máx y área (se agrupa sobre X, p. ej. valores suavizados).
   * Devuelve {k, kAuto, silAuto, silScores:[{k,s,ok}], labels, clusters:[{id,n,areaHa,media,min,max,sd,centro}], dominante, silueta, umbrales, homogeneo, manual}
   */
  function clusterAuto(X, opts) {
    opts = opts || {}; const n = X.length, pixelHa = opts.pixelHa ?? 0.01, dim = n ? X[0].length : 1, oneD = dim === 1 && !opts.estandarizar;
    const kMax = Math.max(1, Math.min(Math.max(opts.kMax || 8, opts.kFijo || 0), n - 1)), minFrac = opts.minFrac ?? 0.05, minHa = opts.minHa ?? 0.05;
    const raw = opts.valsOrig || X.map(x => x[0]);
    const uno = extra => Object.assign({ k: 1, kAuto: 1, silAuto: 0, silScores: [], labels: new Array(n).fill(0), clusters: [stats(0, raw, X, pixelHa)], dominante: 0, umbrales: [], homogeneo: true }, extra);
    if (n < 4 || (dim === 1 && sd(X.map(x => x[0])) < 1e-9)) return uno();
    const scores = [], etiq = {}; let umb1 = null;
    if (oneD) {
      const v = X.map(x => x[0]), ord = Array.from({ length: n }, (_, i) => i).sort((a, b) => v[a] - v[b] || a - b), xs = Float64Array.from(ord, i => v[i]);
      const ck = ckmeans1d(xs, kMax), distintos = new Set(v).size;
      for (let k = 2; k <= Math.min(kMax, distintos); k++) {
        const ini = ck.cortes(k), ls = new Int32Array(n); ini.forEach((j, c) => { const fin = c + 1 < k ? ini[c + 1] : n; for (let q = j; q < fin; q++) ls[q] = c; });
        const lab = new Array(n); ord.forEach((i, q) => lab[i] = ls[q]);
        const cnt = new Array(k).fill(0); lab.forEach(l => cnt[l]++);
        scores.push({ k, s: silueta1D(xs, ls), ok: cnt.every(c => c / n >= minFrac && c * pixelHa >= minHa) }); etiq[k] = lab;
      }
    } else {
      const Z = estandarizar(X, opts.pesos);
      for (let k = 2; k <= Math.min(kMax, n - 1); k++) {
        const km = kmeans(Z, k, { seed: 11 + k, reps: opts.reps || 10 }), cnt = new Array(k).fill(0); km.labels.forEach(l => cnt[l]++);
        if (cnt.some(c => c === 0)) continue;
        scores.push({ k, s: silhouette(Z, km.labels, opts.muestraSil || 3000), ok: cnt.every(c => c / n >= minFrac && c * pixelHa >= minHa) }); etiq[k] = km.labels;
      }
    }
    const okS = scores.filter(q => q.ok), auto = okS.reduce((b, q) => !b || q.s > b.s + 1e-12 ? q : b, null);
    const kAuto = auto ? auto.k : 1, silAuto = auto ? auto.s : 0;
    let k = kAuto, manual = false;
    if (opts.kFijo && opts.kFijo !== kAuto) { if (opts.kFijo === 1) { k = 1; manual = true; } else if (etiq[opts.kFijo]) { k = opts.kFijo; manual = true; } }
    if (k === 1) return uno({ kAuto, silAuto, silScores: scores, manual, homogeneo: !manual });
    // grupos ordenados de menor a mayor valor medio (grupo 1 = menor vigor), para comparar colores y números entre sectores
    const lab0 = etiq[k], medias = Array.from({ length: k }, (_, j) => { let s = 0, c = 0; for (let i = 0; i < n; i++) if (lab0[i] === j) { s += X[i][0]; c++; } return s / c; });
    const orden = medias.map((m, j) => j).sort((a, b) => medias[a] - medias[b]), nuevo = []; orden.forEach((j, r) => nuevo[j] = r);
    const labels = lab0.map(l => nuevo[l]), clusters = [];
    for (let j = 0; j < k; j++) { const ii = []; for (let i = 0; i < n; i++) if (labels[i] === j) ii.push(i); clusters.push(stats(j, ii.map(i => raw[i]), ii.map(i => X[i]), pixelHa)); }
    const dom = clusters.reduce((a, c) => c.n > clusters[a].n ? c.id : a, 0);
    return { k, kAuto, silAuto, silScores: scores, labels, clusters, dominante: dom, silueta: scores.find(q => q.k === k).s, umbrales: oneD ? umbralesMedias(orden.map(j => medias[j])) : [], homogeneo: false, manual };
  }
  function stats(id, vals, rows, pixelHa) {
    const dim = rows.length ? rows[0].length : 0;
    return { id, n: vals.length, areaHa: vals.length * pixelHa, media: mean(vals), min: Math.min(...vals), max: Math.max(...vals), sd: sd(vals), centro: Array.from({ length: dim }, (_, t) => mean(rows.map(r => r[t]))) };
  }

  /** IDW: valor interpolado en (x,y) desde puntos [{x,y,v}] */
  function idw(pts, x, y, pot, maxDist) {
    let sw = 0, sv = 0; pot = pot || 2;
    for (const p of pts) { const dd = Math.hypot(p.x - x, p.y - y); if (maxDist && dd > maxDist) continue; if (dd < 1e-6) return p.v; const w = 1 / Math.pow(dd, pot); sw += w; sv += w * p.v; }
    return sw ? sv / sw : NaN;
  }

  /**
   * Interpola puntos {x, y, v} (metros) a celdas [[x, y], …] por distancia inversa (IDW) usando un índice espacial.
   * Radio por defecto: 2,5 × espaciamiento medio de los puntos (entre 15 y 150 m). Celdas sin puntos en el radio → NaN.
   */
  function interpolarIDW(pts, celdas, op) {
    op = op || {}; const pot = op.pot || 2;
    const P = pts.filter(p => esNum(p.x) && esNum(p.y) && esNum(p.v)); if (!P.length) return celdas.map(() => NaN);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; P.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    const esp = Math.sqrt(Math.max((x1 - x0) * (y1 - y0), 1) / P.length);
    const rad = op.radio || Math.min(150, Math.max(15, 2.5 * esp)), r2 = rad * rad;
    const cub = new Map(), key = (i, j) => i * 100003 + j;
    P.forEach(p => { const k = key(Math.floor(p.x / rad), Math.floor(p.y / rad)); let b = cub.get(k); if (!b) cub.set(k, b = []); b.push(p); });
    return celdas.map(([x, y]) => {
      const ci = Math.floor(x / rad), cj = Math.floor(y / rad); let sw = 0, sv = 0;
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
        const b = cub.get(key(i, j)); if (!b) continue;
        for (const p of b) { const d2 = (p.x - x) ** 2 + (p.y - y) ** 2; if (d2 > r2) continue; if (d2 < 1e-6) return p.v; const w = 1 / Math.pow(d2, pot / 2); sw += w; sv += w * p.v; }
      }
      return sw ? sv / sw : NaN;
    });
  }

  /**
   * Zonas de manejo entre sectores: variedad (one-hot), suelo (CEM) y vigor (NDVI dominante).
   * Si no hay variedad o CEM, usa lo que haya.
   */
  function zonasSectores(sectores, opts) {
    opts = opts || {};
    const usables = sectores.filter(s => esNum(s.ndviDom) || esNum(s.cemMedia));
    if (usables.length < 3) return { ok: false, msg: 'Se necesitan al menos 3 sectores con NDVI o CEM.' };
    const usaNDVI = usables.every(s => esNum(s.ndviDom)), usaCEM = usables.every(s => esNum(s.cemMedia));
    const vars = [...new Set(usables.map(s => s.variedad).filter(Boolean))];
    const usaVar = opts.usarVariedad !== false && vars.length > 1 && usables.every(s => s.variedad);
    const X = usables.map(s => { const r = []; if (usaNDVI) r.push(s.ndviDom); if (usaCEM) r.push(s.cemMedia); return r; });
    if (!X[0].length) return { ok: false, msg: 'Faltan datos de NDVI y CEM.' };
    let Z = estandarizar(X);
    if (usaVar) Z = Z.map((z, i) => z.concat(vars.map(v => usables[i].variedad === v ? 1.5 : 0)));
    const kMax = Math.min(opts.kMax || 5, usables.length - 1);
    let best = null; const scores = [];
    for (let k = 2; k <= kMax; k++) { const km = kmeans(Z, k, { seed: 3 + k, reps: 10 }); const s = silhouette(Z, km.labels); scores.push({ k, s }); if (!best || s > best.s) best = { k, s, km }; }
    return { ok: true, k: best.k, silScores: scores, asignacion: usables.map((s, i) => ({ id: s.id, zona: best.km.labels[i] + 1 })), criterios: [usaVar ? 'variedad' : null, usaCEM ? 'suelo (CEM)' : null, usaNDVI ? 'vigor (NDVI)' : null].filter(Boolean) };
  }

  /* ---------------------------------------------------------------
     Sondas de capacitancia: consumo diario, líneas de gestión y FI
     --------------------------------------------------------------- */
  /**
   * lecturas: [{t (ms), mm}] (suma del perfil en mm). Devuelve días con consumo (ETc sonda), aportes y estadísticos.
   * Ec. 9–10: fuera de riegos/lluvia, ΔS = −ETc. Se excluye la fase de drenaje posterior a cada aporte.
   */
  function procesarSonda(lecturas, opts) {
    opts = opts || {};
    const umbralSubida = opts.umbralSubida ?? 0.5; // mm entre lecturas para considerar aporte
    const horasDrenaje = opts.horasDrenaje ?? 12;
    const L = lecturas.filter(r => esNum(r.t) && esNum(r.mm)).sort((a, b) => a.t - b.t);
    const dias = new Map();
    let ultimoAporte = -Infinity;
    const picos = [];
    for (let i = 1; i < L.length; i++) {
      const a = L[i - 1], b = L[i], dmm = b.mm - a.mm, f = iso(b.t);
      if (!dias.has(f)) dias.set(f, { fecha: f, consumo: 0, horasValidas: 0, aporte: 0, min: Infinity, max: -Infinity, vals: [] });
      const D = dias.get(f);
      D.min = Math.min(D.min, b.mm); D.max = Math.max(D.max, b.mm); D.vals.push(b.mm);
      const dh = (b.t - a.t) / 3600000; if (dh <= 0 || dh > 6) continue;
      if (dmm > umbralSubida) { D.aporte += dmm; ultimoAporte = b.t; picos.push(b.t); continue; }
      if ((b.t - ultimoAporte) / 3600000 < horasDrenaje) continue;
      if (dmm < 0) D.consumo += -dmm;
      D.horasValidas += dh;
    }
    const out = [...dias.values()].map(D => ({ fecha: D.fecha, consumo: D.horasValidas >= 18 ? D.consumo * 24 / D.horasValidas : NaN, aporte: D.aporte, min: D.min, max: D.max, media: mean(D.vals), horasValidas: D.horasValidas }));
    // líneas de gestión sugeridas
    const all = L.map(r => r.mm);
    const ccsVals = picos.map(t0 => { const r = L.find(x => x.t >= t0 + 24 * 3600000); return r ? r.mm : NaN; });
    const lineas = { nll: quantile(all, 0.97), ccs: esNum(mean(ccsVals)) ? quantile(ccsVals, 0.5) : quantile(all, 0.8), pr: quantile(all, 0.1) };
    return { dias: out, lineas, nLecturas: L.length, desde: L.length ? iso(L[0].t) : null, hasta: L.length ? iso(L[L.length - 1].t) : null };
  }
  /** Ec. 11 · FI = ETc sonda / ETo. Promedios mensuales usando solo días válidos. */
  function factorIrrigacion(diasSonda, climaPorFecha, opts) {
    opts = opts || {};
    const filas = diasSonda.map(d => { const c = climaPorFecha.get(d.fecha); const eto = c ? c.eto : NaN; const pp = c ? c.pp || 0 : 0; return { fecha: d.fecha, etc: d.consumo, eto, pp, fi: (esNum(d.consumo) && eto > 0.5 && pp < (opts.ppMax ?? 2) && d.aporte < 0.5) ? d.consumo / eto : NaN }; });
    const mensual = {};
    for (let m = 1; m <= 12; m++) { const v = filas.filter(f => month(f.fecha) === m && esNum(f.fi) && f.fi > 0.02 && f.fi < 2).map(f => f.fi); mensual[m] = v.length >= 3 ? +quantile(v, 0.5).toFixed(3) : null; }
    const semanal = new Map();
    filas.forEach(f => { if (!esNum(f.fi)) return; const k = f.fecha.slice(0, 4) + '-W' + String(Math.floor((doy(f.fecha) - 1) / 7) + 1).padStart(2, '0'); if (!semanal.has(k)) semanal.set(k, []); semanal.get(k).push(f.fi); });
    return { filas, mensual, semanal: [...semanal.entries()].map(([k, v]) => ({ semana: k, fi: mean(v) })) };
  }
  /** Frecuencia y tiempo desde líneas de gestión: días entre riegos = (CCS − PR)/ETc; tiempo = (NLL − PR)/pp */
  function frecuenciaSonda(lineas, etcDia, pp) {
    const lam = Math.max(0, lineas.nll - lineas.pr), util = Math.max(0, lineas.ccs - lineas.pr);
    return { lamina: lam, diasEntreRiegos: etcDia > 0 ? util / etcDia : null, horasRiego: pp > 0 ? lam / pp : null };
  }

  /* ---------------------------------------------------------------
     Comparación con riego histórico: déficit acumulado + t pareada
     --------------------------------------------------------------- */
  function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const v of c) s += v / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d; for (let m = 1; m <= 200; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-7) break; } return h; }
  function ibeta(x, a, b) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
  function tPareada(a, b) {
    const d = a.map((x, i) => x - b[i]).filter(esNum), n = d.length; if (n < 3) return null;
    const m = mean(d), s = sd(d); if (s === 0) return { t: Infinity, gl: n - 1, p: 0, mediaDif: m };
    const t = m / (s / Math.sqrt(n)), gl = n - 1;
    const p = ibeta(gl / (gl + t * t), gl / 2, 0.5);
    return { t, gl, p, mediaDif: m };
  }
  function compararHistorico(demRef, aplicadoHist, aplicadoProp) {
    let acH = 0, acP = 0;
    const filas = demRef.map((d, i) => { const dh = Math.max(0, d - (aplicadoHist[i] || 0)), dp = Math.max(0, d - (aplicadoProp[i] || 0)); acH += dh; acP += dp; return { demanda: d, hist: aplicadoHist[i] || 0, prop: aplicadoProp[i] || 0, defH: dh, defP: dp, acH, acP }; });
    const red = acH - acP;
    return { filas, deficitHist: acH, deficitProp: acP, reduccion: red, reduccionPct: acH > 0 ? red / acH * 100 : 0, ttest: tPareada(filas.map(f => f.defH), filas.map(f => f.defP)) };
  }

  /* ---------------------------------------------------------------
     Recomendaciones en lenguaje simple
     --------------------------------------------------------------- */
  function recomendaciones(P, R) {
    const out = [];
    const fmt = v => Math.round(v).toLocaleString('es-CL');
    const est = R.estrategias;
    const ok = k => est[k] && est[k].sim.cobertura >= 0.995;
    const actual = P.demanda.estrategia || 'completo';
    const nombre = { completo: 'riego completo (100% ETc)', rdc: 'riego deficitario controlado (RDC)', rds: 'riego deficitario sostenido (RDS)' };
    if (ok('completo')) out.push({ tipo: 'bien', titulo: 'El agua alcanza para regar al 100%', texto: `La oferta proyectada cubre la demanda completa de la temporada. Sobrarían cerca de ${fmt(est.completo.sim.sobrante)} m³ que puedes guardar en el tranque, ceder o arrendar.` });
    else if (ok('rdc')) out.push({ tipo: 'atencion', titulo: 'Conviene aplicar RDC', texto: `Con 100% ETc la cobertura sería ${(est.completo.sim.cobertura * 100).toFixed(0)}%. Con RDC según variedad (Malbec 70% y Pinot Noir 75% post-envero; Chardonnay 50% entre cuaja y envero) el agua alcanza y ahorras ${fmt(est.completo.sim.demanda - est.rdc.sim.demanda)} m³.` });
    else if (ok('rds')) out.push({ tipo: 'atencion', titulo: 'Solo alcanza con RDS', texto: `Ni el riego completo ni el RDC alcanzan. El RDS (70% pre-envero, 35% post-envero) sí cabe en la oferta. Revisa con calicata o cámara de presión que el estrés sea tolerable.` });
    else {
      const falta = est.rds ? est.rds.sim.deficit : R.sim.deficit;
      out.push({ tipo: 'alerta', titulo: 'Déficit incluso con RDS', texto: `Faltarían unos ${fmt(falta)} m³ aun aplicando RDS. El plan optimizado reparte el agua priorizando los sectores de prioridad alta.` });
      const p = P.oferta.pozo || {};
      if (p.ls > 0) { const h = falta / (p.ls * 3.6); out.push({ tipo: 'idea', titulo: 'Pozo profundo', texto: `Cubrir el déficit con el pozo requiere ~${fmt(h)} h extra de bombeo en la temporada${p.kwhM3 && p.costoKwh ? ` (≈ $${fmt(falta * p.kwhM3 * p.costoKwh)} en energía)` : ''}. Vigila que la extracción no supere la recarga del acuífero.` }); }
      const m3acc = P.oferta.modoCanal === 'm3' ? (+P.oferta.m3PorAccion || 0) * (P.oferta.efConduccion ?? 60) / 100 : (+P.oferta.lsPorAccion || 1) * 86.4 * diffDays(P.finca.inicio, P.finca.fin) * (P.oferta.efConduccion ?? 60) / 100 * 0.5;
      if (m3acc > 0) out.push({ tipo: 'idea', titulo: 'Arriendo de acciones', texto: `Equivale a arrendar unas ${Math.ceil(falta / m3acc)} acciones adicionales (con la eficiencia de conducción actual).` });
    }
    if (R.prog && R.prog.some(p => p.factor < 0.995)) {
      const sec = R.prog.map(p => ({ n: p.nombre, f: p.factor })).filter(x => x.f < 0.995).sort((a, b) => a.f - b.f).slice(0, 4);
      out.push({ tipo: 'info', titulo: 'Reparto propuesto', texto: 'Sectores con mayor recorte: ' + sec.map(x => `${x.n} (${(x.f * 100).toFixed(0)}% de su demanda)`).join(', ') + '. Cambia la prioridad de cada sector en "Sectores".' });
    }
    if ((P.oferta.efConduccion ?? 60) < 75) out.push({ tipo: 'idea', titulo: 'Pérdidas en conducción', texto: `Con ${P.oferta.efConduccion ?? 60}% de eficiencia se pierde ${100 - (P.oferta.efConduccion ?? 60)}% del agua antes de llegar. Revestir o entubar el canal puede llevarla cerca de 89% (Han et al., 2020).` });
    if (R.sim.evap > 0 && R.sim.canal > 0 && R.sim.evap / R.sim.canal > 0.08) out.push({ tipo: 'idea', titulo: 'Evaporación del tranque', texto: `El tranque evaporaría ~${fmt(R.sim.evap)} m³ (${(R.sim.evap / R.sim.canal * 100).toFixed(0)}% del agua de canal). Mallas de sombra o coberturas flotantes reducen esta pérdida.` });
    if ((P.demanda.cu ?? 0.9) < 0.8) out.push({ tipo: 'alerta', titulo: 'Uniformidad baja', texto: `Un CU de ${((P.demanda.cu) * 100).toFixed(0)}% obliga a regar más. Limpieza de goteros y revisión de presiones pueden subirlo a 85–90%.` });
    const sobre = (R.capacidad || []).filter(c => !c.ok).length;
    if (sobre) out.push({ tipo: 'alerta', titulo: 'Capacidad del cabezal', texto: `En ${sobre} semana(s) las horas de riego necesarias superan las disponibles. Aumenta sectores simultáneos u horas de operación, o adelanta riegos.` });
    if (est[actual] && actual !== 'completo') out.push({ tipo: 'info', titulo: 'Estrategia seleccionada', texto: `Estás usando ${nombre[actual] || actual}. Puedes cambiarla en "Demanda y Kc".` });
    return out;
  }

  /* ---------------------------------------------------------------
     Cálculo completo
     --------------------------------------------------------------- */
  function calcular(P) {
    const f = P.finca;
    const clima = serieTemporada(P.clima && P.clima.dias, f.inicio, f.fin, +f.lat || -30.71, +f.elev || 200, P.oferta && P.oferta.lluviasAtipicas, P.demanda && P.demanda.gdd);
    const of = oferta(P, clima);
    const estrategias = {};
    ['completo', 'rdc', 'rds'].forEach(e => { const d = demanda(P, clima, e); estrategias[e] = { dem: d, sim: simular(P, of, d.totalSem) }; });
    const actual = P.demanda.estrategia || 'completo';
    const dem = actual === 'personalizada' ? demanda(P, clima, 'personalizada') : estrategias[actual].dem;
    const sim = simular(P, of, dem.totalSem);
    const optim = optimizar(P, of, dem);
    const opt = P.programa && P.programa.aplicarOptimizacion !== false;
    const prog = programa(P, dem, opt ? optim.factores : null, opt ? optim.factoresSem : null);
    const cap = capacidad(P, prog);
    const R = { clima, of, estrategias, dem, sim, optim, prog, capacidad: cap, semanas: dem.semanas };
    R.recomendaciones = recomendaciones(P, R);
    return R;
  }


  /* ---------- Zonas continuas sobre la grilla de píxeles (estilo mapa de zonas de manejo) ---------- */
  const V4 = [[1, 0], [0, 1], [-1, 0], [0, -1]], V8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  /** Grilla de vecinos: pix = [[x, y, iSector]]; vecino(i, dx, dy) = índice del píxel contiguo del MISMO sector (o undefined) */
  function grillaVecinos(pix, res) {
    const ix = pix.map(p => Math.round(p[0] / res)), iy = pix.map(p => Math.round(p[1] / res)), g = new Map();
    pix.forEach((p, i) => g.set(p[2] + ':' + ix[i] + ':' + iy[i], i));
    return { vecino: (i, dx, dy) => g.get(pix[i][2] + ':' + (ix[i] + dx) + ':' + (iy[i] + dy)) };
  }
  /** Componentes conexas (4 vecinos) de píxeles con la misma etiqueta dentro de un sector: [{c, idx:[...]}] */
  function componentesZonas(lab, G) {
    const vis = new Uint8Array(lab.length), out = [];
    for (let i = 0; i < lab.length; i++) {
      if (vis[i] || lab[i] == null) continue;
      const idx = [i], c = lab[i]; vis[i] = 1;
      for (let q = 0; q < idx.length; q++) V4.forEach(([dx, dy]) => { const j = G.vecino(idx[q], dx, dy); if (j !== undefined && !vis[j] && lab[j] === c) { vis[j] = 1; idx.push(j); } });
      out.push({ c, idx });
    }
    return out;
  }
  /**
   * Suaviza las etiquetas de grupo para obtener zonas continuas: filtro de mayoría 3×3 (op.pasadas, 2 por defecto) y luego
   * absorbe las islas de menos de op.minPx píxeles (4 ≈ 0,04 ha a 10 m) en el grupo vecino mayoritario.
   * Solo mira vecinos del mismo sector. No modifica la entrada ni los valores: devuelve etiquetas nuevas (null se respeta).
   */
  function suavizarZonas(pix, labels, res, op) {
    op = op || {}; const pasadas = op.pasadas ?? 2, minPx = op.minPx ?? 4, G = grillaVecinos(pix, res);
    let lab = labels.slice();
    for (let t = 0; t < pasadas; t++) {
      const nuevo = lab.slice();
      for (let i = 0; i < lab.length; i++) {
        if (lab[i] == null) continue;
        const cnt = new Map([[lab[i], 1]]);
        V8.forEach(([dx, dy]) => { const j = G.vecino(i, dx, dy); if (j !== undefined && lab[j] != null) cnt.set(lab[j], (cnt.get(lab[j]) || 0) + 1); });
        let best = lab[i], bn = cnt.get(best); cnt.forEach((n, c) => { if (n > bn || (n === bn && best !== lab[i] && c < best)) { best = c; bn = n; } });
        nuevo[i] = best;
      }
      lab = nuevo;
    }
    for (let vuelta = 0; vuelta < 6; vuelta++) {
      let cambio = false;
      componentesZonas(lab, G).forEach(({ c, idx }) => {
        if (idx.length >= minPx) return;
        const cnt = new Map();
        idx.forEach(i => V4.forEach(([dx, dy]) => { const j = G.vecino(i, dx, dy); if (j !== undefined && lab[j] != null && lab[j] !== c) cnt.set(lab[j], (cnt.get(lab[j]) || 0) + 1); }));
        if (!cnt.size) return;
        let best = null; cnt.forEach((n, k) => { if (best === null || n > cnt.get(best) || (n === cnt.get(best) && k < best)) best = k; });
        idx.forEach(i => lab[i] = best); cambio = true;
      });
      if (!cambio) break;
    }
    return lab;
  }
  /**
   * Resumen de cada zona (grupo dentro de un sector) con las etiquetas dadas: n, área (ha), media, mín, máx y un punto interior
   * (el píxel más alejado del borde de la zona, en su pieza más grande) para poner la etiqueta. Devuelve un arreglo por sector.
   */
  function resumenZonas(pix, labels, vals, res) {
    const G = grillaVecinos(pix, res), ha = res * res / 10000, porSec = [], mapa = new Map();
    labels.forEach((c, i) => {
      if (c == null || vals[i] == null || !isFinite(vals[i])) return;
      const k = pix[i][2] + ':' + c; let z = mapa.get(k);
      if (!z) { z = { c, sector: pix[i][2], n: 0, suma: 0, min: Infinity, max: -Infinity }; mapa.set(k, z); (porSec[z.sector] = porSec[z.sector] || []).push(z); }
      z.n++; z.suma += vals[i]; z.min = Math.min(z.min, vals[i]); z.max = Math.max(z.max, vals[i]);
    });
    mapa.forEach(z => { z.media = z.suma / z.n; z.areaHa = z.n * ha; delete z.suma; });
    const grande = new Map();
    componentesZonas(labels, G).forEach(cp => { const k = pix[cp.idx[0]][2] + ':' + cp.c, g = grande.get(k); if (!g || cp.idx.length > g.length) grande.set(k, cp.idx); });
    grande.forEach((idx, k) => {
      const z = mapa.get(k); if (!z) return;
      const en = new Set(idx), dist = new Map(); let fr = [];
      idx.forEach(i => { if (V4.some(([dx, dy]) => !en.has(G.vecino(i, dx, dy)))) { dist.set(i, 0); fr.push(i); } });
      for (let d = 1; fr.length; d++) { const sig = []; fr.forEach(i => V4.forEach(([dx, dy]) => { const j = G.vecino(i, dx, dy); if (en.has(j) && !dist.has(j)) { dist.set(j, d); sig.push(j); } })); fr = sig; }
      const mx = idx.reduce((a, i) => a + pix[i][0], 0) / idx.length, my = idx.reduce((a, i) => a + pix[i][1], 0) / idx.length;
      let mejor = idx[0], bd = -1, bc = Infinity;
      idx.forEach(i => { const d = dist.get(i) || 0, c = (pix[i][0] - mx) ** 2 + (pix[i][1] - my) ** 2; if (d > bd || (d === bd && c < bc)) { mejor = i; bd = d; bc = c; } });
      z.x = pix[mejor][0]; z.y = pix[mejor][1];
    });
    porSec.forEach(a => a && a.sort((p, q) => p.c - q.c));
    return porSec;
  }
  /** Contornos entre zonas: segmentos [x1, y1, x2, y2] sobre los bordes de píxel donde cambia la etiqueta o termina el sector */
  function bordesZonas(pix, labels, res) {
    const G = grillaVecinos(pix, res), h = res / 2, seg = [];
    labels.forEach((c, i) => {
      if (c == null) return;
      const [x, y] = pix[i];
      [[1, 0, x + h, y - h, x + h, y + h, true], [0, 1, x - h, y + h, x + h, y + h, true], [-1, 0, x - h, y - h, x - h, y + h, false], [0, -1, x - h, y - h, x + h, y - h, false]].forEach(([dx, dy, a, b, c2, d, unico]) => {
        const j = G.vecino(i, dx, dy), lj = j === undefined ? undefined : labels[j];
        if (lj === undefined || lj === null || (lj !== c && unico)) seg.push([a, b, c2, d]);
      });
    });
    return seg;
  }

  /* ---------- Mapa de zonas suave (cadena tipo QGIS): gauss normalizado → bilineal → umbrales → mayoría + islas ---------- */
  /** Filtro gaussiano separable sobre una grilla w×h (índice j*w+i); NaN = sin dato. Convolución normalizada: promedia solo los vecinos con dato.
   *  Devuelve NaN donde el peso del núcleo con dato es < minPeso (así no se inventa valor lejos de los píxeles reales). sigma en píxeles. */
  function gaussNorm(g, w, h, sigma, minPeso) {
    const out = new Float32Array(w * h), mp = minPeso ?? 0.15;
    if (!(sigma > 0)) { out.set(g); return out; }
    const r = Math.max(1, Math.ceil(3 * sigma)), ker = new Float32Array(2 * r + 1); let ks = 0;
    for (let d = -r; d <= r; d++) { ker[d + r] = Math.exp(-d * d / (2 * sigma * sigma)); ks += ker[d + r]; }
    for (let d = 0; d < ker.length; d++) ker[d] /= ks;
    const a = new Float32Array(w * h), b = new Float32Array(w * h), a2 = new Float32Array(w * h), b2 = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) { const ok = g[i] != null && isFinite(g[i]); a[i] = ok ? g[i] : 0; b[i] = ok ? 1 : 0; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sv = 0, sw = 0; for (let d = -r; d <= r; d++) { const xx = x + d; if (xx < 0 || xx >= w) continue; const k = ker[d + r], q = y * w + xx; sv += k * a[q]; sw += k * b[q]; }
      a2[y * w + x] = sv; b2[y * w + x] = sw;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sv = 0, sw = 0; for (let d = -r; d <= r; d++) { const yy = y + d; if (yy < 0 || yy >= h) continue; const k = ker[d + r], q = yy * w + x; sv += k * a2[q]; sw += k * b2[q]; }
      out[y * w + x] = sw >= mp ? sv / sw : NaN;
    }
    return out;
  }
  /** Interpolación bilineal en (x, y) (en unidades de celda; el centro de la celda i,j está en x=i, y=j). Ignora vecinos NaN (renormaliza); NaN si no hay ninguno */
  function bilineal(g, w, h, x, y) {
    const i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0; let sv = 0, sw = 0;
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) {
      const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const v = g[j * w + i]; if (v == null || !isFinite(v)) continue;
      const k = (di ? fx : 1 - fx) * (dj ? fy : 1 - fy); sv += k * v; sw += k;
    }
    return sw > 1e-6 ? sv / sw : NaN;
  }
  /** Remuestrea la grilla w×h a otra W×H: cada celda (u, v) de salida toma la posición (aff[0]*u + aff[1]*v + aff[2], aff[3]*u + aff[4]*v + aff[5]) de la grilla de origen */
  function remuestrearBilineal(g, w, h, W, H, aff) {
    const out = new Float32Array(W * H);
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) out[v * W + u] = bilineal(g, w, h, aff[0] * u + aff[1] * v + aff[2], aff[3] * u + aff[4] * v + aff[5]);
    return out;
  }
  /** Umbrales de k-medias 1D = puntos medios entre medias consecutivas (medias ordenadas de menor a mayor) */
  function umbralesMedias(medias) { const u = []; for (let i = 1; i < medias.length; i++) u.push((medias[i - 1] + medias[i]) / 2); return u; }
  /** Clase 0..k-1 de cada valor según los umbrales (-1 si NaN) */
  function clasificarUmbrales(g, umbrales) {
    const out = new Int8Array(g.length);
    for (let i = 0; i < g.length; i++) { const v = g[i]; if (!isFinite(v)) { out[i] = -1; continue; } let c = 0; while (c < umbrales.length && v >= umbrales[c]) c++; out[i] = c; }
    return out;
  }
  /** Filtro de mayoría en ventana cuadrada de radio r (celdas) con suma separable por clase; -1 = fuera (no cambia). Empate: conserva la clase actual */
  function mayoriaGrilla(lab, w, h, k, r) {
    const n = w * h, cnt = new Float32Array(k * n), tmp = new Float32Array(n);
    for (let c = 0; c < k; c++) {
      const base = c * n;
      for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x < w; x++) { const xa = x + r, xr = x - r - 1; if (xa < w && lab[y * w + xa] === c) s++; if (xr >= 0 && lab[y * w + xr] === c) s--; if (x >= 0) tmp[y * w + x] = s; } }
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h; y++) { const ya = y + r, yr = y - r - 1; if (ya < h) s += tmp[ya * w + x]; if (yr >= 0) s -= tmp[yr * w + x]; if (y >= 0) cnt[base + y * w + x] = s; } }
    }
    const out = new Int8Array(lab);
    for (let i = 0; i < n; i++) { if (lab[i] < 0) continue; let best = lab[i], bn = cnt[lab[i] * n + i]; for (let c = 0; c < k; c++) { const q = cnt[c * n + i]; if (q > bn) { best = c; bn = q; } } out[i] = best; }
    return out;
  }
  /**
   * Equivalente a gdal_sieve: filtro de mayoría (radio radio celdas, pasadas veces) y luego las islas (componentes 4-conexos) de menos de
   * minCeldas celdas se funden con la clase vecina más frecuente. lab: Int8Array con -1 = fuera. No modifica la entrada.
   */
  function sieve(lab, w, h, op) {
    op = op || {}; const radio = op.radio ?? 1, pasadas = op.pasadas ?? 1, minC = op.minCeldas ?? 4, n = w * h;
    let k = 0; for (let i = 0; i < n; i++) if (lab[i] + 1 > k) k = lab[i] + 1;
    let L = new Int8Array(lab);
    if (k > 1 && radio > 0) for (let t = 0; t < pasadas; t++) L = mayoriaGrilla(L, w, h, k, radio);
    const comp = new Int32Array(n), cola = new Int32Array(n);
    for (let vuelta = 0; vuelta < 8; vuelta++) {
      comp.fill(-1); let cambio = false, nc = 0;
      for (let s = 0; s < n; s++) {
        if (L[s] < 0 || comp[s] >= 0) continue;
        let qi = 0, qf = 0; cola[qf++] = s; comp[s] = nc;
        while (qi < qf) {
          const i = cola[qi++], x = i % w, c = L[i];
          if (x > 0 && comp[i - 1] < 0 && L[i - 1] === c) { comp[i - 1] = nc; cola[qf++] = i - 1; }
          if (x < w - 1 && comp[i + 1] < 0 && L[i + 1] === c) { comp[i + 1] = nc; cola[qf++] = i + 1; }
          if (i >= w && comp[i - w] < 0 && L[i - w] === c) { comp[i - w] = nc; cola[qf++] = i - w; }
          if (i + w < n && comp[i + w] < 0 && L[i + w] === c) { comp[i + w] = nc; cola[qf++] = i + w; }
        }
        if (qf < minC) {
          const cn = new Map();
          for (let q = 0; q < qf; q++) { const i = cola[q], x = i % w; [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].forEach(j => { if (j >= 0 && j < n && L[j] >= 0 && L[j] !== L[s]) cn.set(L[j], (cn.get(L[j]) || 0) + 1); }); }
          if (cn.size) { let best = -1, bn = 0; cn.forEach((m, c) => { if (m > bn || (m === bn && c < best)) { best = c; bn = m; } }); for (let q = 0; q < qf; q++) L[cola[q]] = best; cambio = true; }
        }
        nc++;
      }
      if (!cambio) break;
    }
    return L;
  }
  /** Punto interior de una clase en una grilla de etiquetas: el más alejado del borde (distancia chamfer) dentro de su pieza 4-conexa más grande. Devuelve [i, j] o null */
  function puntoInteriorGrilla(lab, w, h, c) {
    const n = w * h, comp = new Int32Array(n).fill(-1), cola = new Int32Array(n); let mejor = null, mejorN = 0, nc = 0;
    for (let s = 0; s < n; s++) {
      if (lab[s] !== c || comp[s] >= 0) continue;
      let qi = 0, qf = 0; cola[qf++] = s; comp[s] = nc;
      while (qi < qf) { const i = cola[qi++], x = i % w; [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].forEach(j => { if (j >= 0 && j < n && comp[j] < 0 && lab[j] === c) { comp[j] = nc; cola[qf++] = j; } }); }
      if (qf > mejorN) { mejorN = qf; mejor = { id: nc, ini: s, n: qf }; }
      nc++;
    }
    if (!mejor) return null;
    const d = new Float32Array(n), BIG = 1e9, en = i => comp[i] === mejor.id;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = j * w + i; if (!en(q)) { d[q] = 0; continue; } d[q] = BIG; const a = i > 0 && en(q - 1) ? d[q - 1] : 0, b = j > 0 && en(q - w) ? d[q - w] : 0; d[q] = Math.min(a, b) + 1; if (i === 0 || j === 0) d[q] = 1; }
    let bd = -1, bi = 0, bj = 0;
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const q = j * w + i; if (!en(q)) continue; const a = i < w - 1 && en(q + 1) ? d[q + 1] + 1 : 1, b = j < h - 1 && en(q + w) ? d[q + w] + 1 : 1; d[q] = Math.min(d[q], a, b); if (d[q] > bd) { bd = d[q]; bi = i; bj = j; } }
    return [bi, bj];
  }

  const API = {
    iso, ms, addDays, diffDays, doy, month, daysInMonth, rangeDays, fmtCorta, MESES, parseFecha, num, clamp, sum, mean, sd, quantile, interp,
    Ra, etoPM, u2From, evapValiantzas, evapVolumen, completarDia, serieTemporada, pef,
    afBrote, iaf, kcIAF, kcNDVI, INDICES, INDICES_CLAVES, bandasIndices, calcIndices, statsIndice, interpolarIDW, etapa, ETAPAS, FENO, FENO_S, UMBRALES_GDD, GDD_METODOS, gddDia, fenologiaDia, kcTabulado, sueloSector, balanceSuelo, turnoMes, reglasDefecto, pctEstrategia, kcDia, ppSistema, semanas, demanda,
    ofertaCanalDia, ofertaPozoDia, oferta, ofertaResumen, simular, optimizar, programa, capacidad,
    kmeans, silhouette, ckmeans1d, silueta1D, suavizarPix, estandarizar, clusterAuto, idw, zonasSectores, suavizarZonas, resumenZonas, bordesZonas, gaussNorm, bilineal, remuestrearBilineal, umbralesMedias, clasificarUmbrales, sieve, puntoInteriorGrilla,
    procesarSonda, factorIrrigacion, frecuenciaSonda, tPareada, compararHistorico, recomendaciones, calcular
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Engine = API;
})(typeof window !== 'undefined' ? window : globalThis);
