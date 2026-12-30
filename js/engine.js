/* =====================================================================
   Water Budget · Motor de cálculo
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
  /**
   * ETo horaria Penman-Monteith FAO-56 (ec. 53), mm por hora.
   * filas: [{fecha:'YYYY-MM-DDTHH:00' (inicio de la hora), ta (°C), hr (%), u2 (m/s a 2 m), rs (W/m²)}] en orden cronológico.
   * lzDeg: meridiano del huso horario en °W (UTC-4 → 60). Devuelve un arreglo con mm/h (null si faltan datos).
   * Con sol bajo la nubosidad (Rs/Rso) se toma de la última hora con sol alto (FAO-56 §Rnl nocturno).
   */
  function etoHoraria(filas, latDeg, lonDeg, elev, lzDeg) {
    const lz = esNum(lzDeg) ? lzDeg : 60, lm = Math.abs(lonDeg), phi = latDeg * Math.PI / 180;
    const P = 101.3 * Math.pow((293 - 0.0065 * (elev || 0)) / 293, 5.26), gam = 0.000665 * P;
    let ratio = 0.7;
    return (filas || []).map(f => {
      const T = f.ta, hr = f.hr, rsW = f.rs;
      if (!esNum(T) || !esNum(hr) || !esNum(rsW)) return null;
      const u2 = esNum(f.u2) ? f.u2 : 2;
      const j = doy(f.fecha.slice(0, 10)), hh = +f.fecha.slice(11, 13) + 0.5;
      const dr = 1 + 0.033 * Math.cos(2 * Math.PI * j / 365), dec = 0.409 * Math.sin(2 * Math.PI * j / 365 - 1.39);
      const b = 2 * Math.PI * (j - 81) / 364, sc = 0.1645 * Math.sin(2 * b) - 0.1255 * Math.cos(b) - 0.025 * Math.sin(b);
      const w = Math.PI / 12 * (hh + 0.06667 * (lz - lm) + sc - 12), w1 = w - Math.PI / 24, w2 = w + Math.PI / 24;
      const ws = Math.acos(clamp(-Math.tan(phi) * Math.tan(dec), -1, 1));
      const ra = Math.max(0, 12 * 60 / Math.PI * 0.0820 * dr * ((w2 - w1) * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * (Math.sin(w2) - Math.sin(w1))));
      const rs = rsW * 0.0036; // W/m² medio de la hora → MJ/m²/h
      const rso = (0.75 + 2e-5 * (elev || 0)) * ra;
      const dia = w > -ws && w < ws && ra > 0.05; // sol sobre el horizonte
      if (dia && Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(w) > 0.3 && rso > 0) ratio = clamp(rs / rso, 0.3, 1);
      const es = esat(T), ea = es * clamp(hr, 1, 100) / 100;
      const rns = 0.77 * rs, rnl = 2.043e-10 * Math.pow(T + 273.16, 4) * (0.34 - 0.14 * Math.sqrt(Math.max(ea, 0))) * (1.35 * ratio - 0.35);
      const rn = rns - rnl, g = rn > 0 ? 0.1 * rn : 0.5 * rn, delta = 4098 * es / Math.pow(T + 237.3, 2);
      const eto = (0.408 * delta * (rn - g) + gam * 37 / (T + 273) * u2 * (es - ea)) / (delta + gam * (1 + 0.34 * u2));
      return Math.max(0, eto);
    });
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
      const j = doy(f), c = clim[j];
      if (byDate.has(f) && esNum(byDate.get(f).eto)) { // día real con ETo pero sin temperaturas: el GDD no puede quedar en NaN (se perdería de la suma); usa el promedio histórico del día
        const r = byDate.get(f); return Object.assign({ origen: 'real' }, r, esNum(r.gdd) ? {} : { gdd: c.gdd.length ? mean(c.gdd) : NaN });
      }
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
  function afBrote(lbp, cfg) {
    const a = cfg?.a ?? 17.184, b = cfg?.b ?? -325.03, c2 = +(cfg?.c2) || 0;
    if (!c2) return Math.max(0, a * lbp + b);
    // v2.48 · ecuación polinómica de grado 2 por variedad: pasado el máximo de la parábola el área no baja (se mantiene la del vértice)
    const L = c2 < 0 ? Math.min(lbp, -a / (2 * c2)) : lbp;
    return Math.max(0, c2 * L * L + a * L + b);
  }
  /* v2.48 · Ecuaciones propias por variedad (Viñedos Emiliana Limarí, AFE 2026; datos de entrenamiento tentativos generados con las mediciones de terreno).
     brote: AF del brote (cm²) = c2·L² + a·L + b, con L = largo de brote (cm); planta: AF por planta (m²) = p2·NDVI² + p1·NDVI + p0.
     El área de cada hoja sale de la ecuación ancho × largo de laboratorio de la variedad. Se usan solo si dem.afVariedad.usar !== false (la app lo activa al abrir la finca). */
  const AF_VARIEDAD = {
    chardonnay: { nombre: 'Chardonnay', brote: { c2: -0.04443738606, a: 22.13028348, b: -107.8400845 }, L: [29.6, 213.3], planta: [-4.94047619, 7.580357143, -0.4305178571], ndvi: [0.46, 0.53] },
    malbec: { nombre: 'Malbec', brote: { c2: -0.04638090265, a: 26.36225653, b: -32.9761335 }, L: [22.7, 211.6], planta: [48.93557423, -45.01191877, 11.83254706], ndvi: [0.41, 0.56] },
    pinotnoir: { nombre: 'Pinot Noir', brote: { c2: -0.06190708398, a: 28.66095792, b: -196.5601114 }, L: [23.9, 194.7], planta: [36.6017316, -34.7191342, 10.40921818], ndvi: [0.48, 0.56] }
  };
  /** «Pinot noir», «PINOT», «Chardonnay » → clave de AF_VARIEDAD (o null) */
  function claveVariedad(v) {
    const t = String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
    if (!t) return null; if (AF_VARIEDAD[t]) return t; if (t.startsWith('pinot')) return 'pinotnoir'; if (t.startsWith('chardon')) return 'chardonnay'; if (t.startsWith('malbec')) return 'malbec';
    return null;
  }
  const afVariedadActiva = dem => !!(dem && dem.afVariedad && dem.afVariedad.usar !== false);
  /** Coeficientes de la ecuación propia de la variedad para afBrote ({a, b, c2, fuente, rango}) o null si la variedad no tiene ecuación */
  function afVariedadCoef(variedad) {
    const k = claveVariedad(variedad), q = k && AF_VARIEDAD[k]; if (!q) return null;
    return { a: q.brote.a, b: q.brote.b, c2: q.brote.c2, fuente: `ecuación propia ${q.nombre} (Viñedos Emiliana Limarí)`, propia: true, rango: q.L.slice() };
  }
  /** Área foliar por planta (m²) según el NDVI con la ecuación de la variedad; NaN si la variedad no tiene ecuación o el NDVI no es válido */
  function afPlantaNDVI(variedad, ndvi) {
    const k = claveVariedad(variedad), q = k && AF_VARIEDAD[k], x = +ndvi; if (!q || !isFinite(x) || ndvi === '' || ndvi == null) return NaN;
    const [p2, p1, p0] = q.planta; return Math.max(0, p2 * x * x + p1 * x + p0);
  }
  /**
   * Cadena completa con la ecuación de la variedad (sin mostrar fórmulas): largo de brote → AF brote → AF planta → IAF → Kc, y NDVI → AF planta → IAF → Kc.
   * o = {variedad, largo (cm), ndvi, brotes (por planta), entreHilera, sobreHilera (m)}; cfg = demanda (munitz, kcMax).
   */
  function calculoVariedad(o, cfg) {
    o = o || {}; cfg = cfg || {};
    const k = claveVariedad(o.variedad), q = k && AF_VARIEDAD[k], marco = (+o.entreHilera || 2.2) * (+o.sobreHilera || 0.8), brotes = +o.brotes || 14, kcMax = cfg.kcMax ?? 1.6;
    const kc = v => isFinite(v) ? Math.max(0, Math.min(kcMax, kcIAF(v, cfg.munitz))) : NaN;
    const out = { variedad: q ? q.nombre : null, ok: !!q, marco, brotes, rangoL: q ? q.L.slice() : null, rangoNDVI: q ? q.ndvi.slice() : null };
    const L = o.largo === '' || o.largo == null ? NaN : +o.largo;
    if (q && isFinite(L) && L >= 0) {
      const afb = afBrote(L, afVariedadCoef(o.variedad)), afp = afb * brotes / 10000, i = afp / marco;
      Object.assign(out, { largo: L, afBrote: afb, afPlanta: afp, iaf: i, kc: kc(i), fueraL: L < q.L[0] || L > q.L[1] });
    }
    const N = o.ndvi === '' || o.ndvi == null ? NaN : +o.ndvi;
    if (q && isFinite(N)) {
      const afp = afPlantaNDVI(o.variedad, N), i = afp / marco;
      Object.assign(out, { ndvi: N, afPlantaNDVI: afp, iafNDVI: i, kcNDVI: kc(i), fueraNDVI: N < q.ndvi[0] || N > q.ndvi[1] });
    }
    return out;
  }
  /* v2.45 · Regresión propia largo de brote → área foliar (CI-203). dem.regAF = {usar, sinPropia: 'costanza'|'todas', pares:[{variedad, largo, af}]}.
     Ajuste por mínimos cuadrados AF (cm²) = a · largo (cm) + b, igual forma que Costanza; se usa con al menos REGAF_MIN brotes de la variedad. */
  const REGAF_MIN = 5;
  function ajusteAF(pares) {
    const p = (pares || []).filter(q => esNum(+q.largo) && esNum(+q.af) && +q.largo > 0 && +q.af >= 0).map(q => ({ x: +q.largo, y: +q.af })), n = p.length; if (n < 3) return null;
    const mx = mean(p.map(q => q.x)), my = mean(p.map(q => q.y)); let sxx = 0, sxy = 0, syy = 0;
    p.forEach(q => { sxx += (q.x - mx) ** 2; sxy += (q.x - mx) * (q.y - my); syy += (q.y - my) ** 2; }); if (sxx < 1e-12) return null;
    const a = sxy / sxx, b = my - a * mx, sse = p.reduce((s, q) => s + (q.y - (a * q.x + b)) ** 2, 0);
    return { a, b, r2: syy > 1e-12 ? 1 - sse / syy : 0, n, rmse: Math.sqrt(sse / n), minL: Math.min(...p.map(q => q.x)), maxL: Math.max(...p.map(q => q.x)) };
  }
  function ajustesAF(dem) {
    const r = dem && dem.regAF; if (!r || !Array.isArray(r.pares) || !r.pares.length) return {};
    const out = {}, t = ajusteAF(r.pares); if (t) out[''] = t;
    [...new Set(r.pares.map(q => q.variedad).filter(Boolean))].forEach(v => { const a = ajusteAF(r.pares.filter(q => q.variedad === v)); if (a) out[v] = a; });
    return out;
  }
  /** Coeficientes {a, b, fuente} de la ecuación largo → área foliar para una variedad: la regresión propia si existe (≥ 5 brotes), si no Costanza */
  function costanzaDe(dem, variedad) {
    dem = dem || {}; const base = Object.assign({ a: 17.184, b: -325.03 }, dem.costanza || {}, { fuente: 'Costanza (2004)' }), r = dem.regAF;
    delete base.c2;
    // v2.48: prioridad = regresión propia de la variedad (CI-203) > ecuación propia por variedad (Chardonnay, Malbec, Pinot Noir) > regresión propia de todas > Costanza
    const vp = afVariedadActiva(dem) ? afVariedadCoef(variedad) : null;
    if (!r || r.usar === false) return vp || base;
    const aj = ajustesAF(dem), v = variedad && aj[variedad];
    if (v && v.n >= REGAF_MIN) return { a: v.a, b: v.b, fuente: `regresión propia ${variedad} (n = ${v.n}, R² = ${v.r2.toFixed(2)})` };
    if (vp) return vp;
    if (r.sinPropia === 'todas' && aj[''] && aj[''].n >= REGAF_MIN) return { a: aj[''].a, b: aj[''].b, fuente: `regresión propia, todas las variedades (n = ${aj[''].n})` };
    return base;
  }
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
  /* ---------- Índices propios (v2.46): fórmulas con bandas Sentinel-2, evaluadas sin eval ni new Function ---------- */
  const BANDAS_FORMULA = ['B02', 'B03', 'B04', 'B05', 'B06', 'B07', 'B08', 'B8A', 'B11', 'B12'];
  const FORMULA_MAX = 300;
  /** Reflectancias típicas para «Probar»: follaje de vid y suelo desnudo */
  const REFL_VID = { B02: 0.04, B03: 0.07, B04: 0.05, B05: 0.12, B06: 0.28, B07: 0.33, B08: 0.36, B8A: 0.38, B11: 0.22, B12: 0.12 };
  const REFL_SUELO = { B02: 0.10, B03: 0.13, B04: 0.16, B05: 0.19, B06: 0.21, B07: 0.22, B08: 0.23, B8A: 0.24, B11: 0.30, B12: 0.26 };
  const FUNC_FORMULA = { sqrt: { min: 1, max: 1, f: a => Math.sqrt(a[0]) }, abs: { min: 1, max: 1, f: a => Math.abs(a[0]) }, log: { min: 1, max: 1, f: a => a[0] > 0 ? Math.log(a[0]) : NaN }, exp: { min: 1, max: 1, f: a => Math.exp(a[0]) },
    min: { min: 1, max: 99, f: a => { let m = Infinity; for (const x of a) { if (!(x === x)) return NaN; if (x < m) m = x; } return m; } }, max: { min: 1, max: 99, f: a => { let m = -Infinity; for (const x of a) { if (!(x === x)) return NaN; if (x > m) m = x; } return m; } } };
  /** Banda escrita por la persona → nombre canónico (B2 → B02, b8a → B8A) o null si no existe */
  function bandaCanon(t) {
    const m = /^B(\d{1,2})(A?)$/i.exec(t); if (!m) return null;
    const c = m[2] ? 'B' + m[1] + 'A' : 'B' + (m[1].length === 1 ? '0' : '') + m[1];
    return BANDAS_FORMULA.includes(c.toUpperCase()) ? c.toUpperCase() : null;
  }
  /** Compila una fórmula de índice. Devuelve {ok, f(b), bandas, error}; nunca lanza ni evalúa código. */
  function compilarFormula(texto) {
    const err = msg => ({ ok: false, f: null, bandas: [], error: msg });
    if (typeof texto !== 'string' || !texto.trim()) return err('Escribe una fórmula.');
    if (texto.length > FORMULA_MAX) return err(`La fórmula es demasiado larga (máximo ${FORMULA_MAX} caracteres).`);
    // 1) Tokenizador
    const tk = []; let i = 0; const N = texto.length;
    const esDig = c => c >= '0' && c <= '9';
    while (i < N) {
      const c = texto[i], pos = i + 1;
      if (/\s/.test(c)) { i++; continue; }
      if (esDig(c) || ((c === '.' || c === ',') && esDig(texto[i + 1] || ''))) {
        let j = i, punto = false;
        while (j < N && (esDig(texto[j]) || ((texto[j] === '.' || texto[j] === ',') && !punto && esDig(texto[j + 1] || '')))) { if (texto[j] === '.' || texto[j] === ',') punto = true; j++; }
        tk.push({ t: 'num', v: parseFloat(texto.slice(i, j).replace(',', '.')), pos }); i = j; continue;
      }
      if (/[A-Za-z]/.test(c)) {
        let j = i; while (j < N && /[A-Za-z0-9_]/.test(texto[j])) j++;
        const w = texto.slice(i, j), lw = w.toLowerCase();
        let k = j; while (k < N && /\s/.test(texto[k])) k++;
        if (FUNC_FORMULA[lw] && texto[k] === '(') tk.push({ t: 'fn', v: lw, pos });
        else if (/^B\d/i.test(w)) { const b = bandaCanon(w); if (!b) return err(`Banda desconocida ${w.toUpperCase()}. Disponibles: ${BANDAS_FORMULA.join(', ')}.`); tk.push({ t: 'band', v: b, pos }); }
        else if (texto[k] === '(') return err(`Función desconocida "${w}" en la posición ${pos}. Disponibles: sqrt, abs, log, exp, min, max.`);
        else return err(`No entiendo "${w}" en la posición ${pos}. Usa bandas (B04, B08…), números y operaciones.`);
        i = j; continue;
      }
      const op = { '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', '·': '*', '×': '*', '/': '/', '÷': '/', '^': '^' }[c];
      if (op) { tk.push({ t: 'op', v: op, pos }); i++; continue; }
      if (c === '(') { tk.push({ t: '(', pos }); i++; continue; }
      if (c === ')') { tk.push({ t: ')', pos }); i++; continue; }
      if (c === ',' || c === ';') { tk.push({ t: ',', pos }); i++; continue; }
      return err(`Carácter no permitido "${c}" en la posición ${pos}`);
    }
    // 2) Parser descendente recursivo → closures
    let p = 0; const bandas = new Set(); let fallo = null, prof = 0;
    const fail = m => { if (!fallo) fallo = m; return null; };
    const ver = () => tk[p];
    const textoTk = t => t.t === 'num' ? String(t.v) : t.t === 'band' || t.t === 'fn' ? t.v : t.t === 'op' ? t.v : t.t;
    const esperado = () => { const t = ver(); return t ? `Se esperaba un número, una banda o un paréntesis en la posición ${t.pos}, pero hay "${textoTk(t)}".` : 'La fórmula termina antes de tiempo: falta un valor al final.'; };
    function expr() {
      let a = term(); if (!a) return null;
      while (ver() && ver().t === 'op' && (ver().v === '+' || ver().v === '-')) {
        const o = tk[p++].v, b = term(); if (!b) return null; const x = a;
        a = o === '+' ? bb => x(bb) + b(bb) : bb => x(bb) - b(bb);
      }
      return a;
    }
    function term() {
      let a = unary(); if (!a) return null;
      while (ver() && ver().t === 'op' && (ver().v === '*' || ver().v === '/')) {
        const o = tk[p++].v, b = unary(); if (!b) return null; const x = a;
        a = o === '*' ? bb => x(bb) * b(bb) : bb => { const d = b(bb); return Math.abs(d) < 1e-12 ? NaN : x(bb) / d; };
      }
      return a;
    }
    function unary() {
      const t = ver();
      if (t && t.t === 'op' && (t.v === '-' || t.v === '+')) { if (++prof > 60) return fail('La fórmula está demasiado anidada.'); p++; const a = unary(); prof--; if (!a) return null; return t.v === '-' ? bb => -a(bb) : a; }
      return potencia();
    }
    function potencia() {
      const a = atomo(); if (!a) return null;
      if (ver() && ver().t === 'op' && ver().v === '^') {
        p++; if (++prof > 60) return fail('La fórmula está demasiado anidada.'); const b = unary(); prof--; if (!b) return null;
        return bb => { const r = Math.pow(a(bb), b(bb)); return isFinite(r) ? r : NaN; };
      }
      return a;
    }
    function atomo() {
      const t = ver();
      if (!t) return fail(esperado());
      if (t.t === 'num') { p++; const v = t.v; return () => v; }
      if (t.t === 'band') { p++; bandas.add(t.v); const k = t.v; return bb => bb[k]; }
      if (t.t === '(') {
        if (++prof > 60) return fail('La fórmula está demasiado anidada.');
        p++; const a = expr(); prof--; if (!a) return null;
        if (!ver() || ver().t !== ')') return fail('Falta cerrar un paréntesis');
        p++; return a;
      }
      if (t.t === 'fn') {
        const d = FUNC_FORMULA[t.v]; p++; p++; // nombre y «(»
        const args = [];
        if (ver() && ver().t === ')') return fail(`La función ${t.v} necesita al menos un valor (posición ${t.pos}).`);
        if (++prof > 60) return fail('La fórmula está demasiado anidada.');
        for (;;) {
          const a = expr(); if (!a) return null; args.push(a);
          if (ver() && ver().t === ',') { p++; continue; }
          break;
        }
        prof--;
        if (!ver() || ver().t !== ')') return fail('Falta cerrar un paréntesis');
        p++;
        if (args.length < d.min || args.length > d.max) return fail(`La función ${t.v} recibe ${d.max === 1 ? '1 valor' : 'al menos 1 valor'} (posición ${t.pos}).`);
        return bb => d.f(args.map(g => g(bb)));
      }
      if (t.t === ')') return fail(`Sobra un paréntesis ")" en la posición ${t.pos}`);
      return fail(esperado());
    }
    const raiz = expr();
    if (fallo) return err(fallo);
    if (!raiz) return err('Fórmula no válida.');
    if (p < tk.length) { const t = tk[p]; return err(t.t === ')' ? `Sobra un paréntesis ")" en la posición ${t.pos}` : `No se esperaba "${textoTk(t)}" en la posición ${t.pos}.`); }
    if (!bandas.size) return err('La fórmula debe usar al menos una banda (B02, B04, B08…).');
    const lista = BANDAS_FORMULA.filter(x => bandas.has(x));
    return { ok: true, f: b => { const v = raiz(b); return typeof v === 'number' && isFinite(v) ? v : NaN; }, bandas: lista, error: null };
  }
  const NOMBRE_USU_MAX = 16;
  /** «NBR 2» → «u_nbr_2» */
  function claveUsuario(nombre) { return 'u_' + String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24); }
  /** Revisa un índice propio (nombre, fórmula, rango) frente a los índices incorporados y a `otros` (lista ya aceptada). Devuelve {ok, error, comp, rango} */
  function validarIndiceUsuario(d, otros) {
    const nombre = String((d && d.nombre) || '').trim();
    if (!nombre) return { ok: false, error: 'Escribe un nombre corto para el índice.' };
    if (nombre.length > NOMBRE_USU_MAX) return { ok: false, error: `El nombre admite hasta ${NOMBRE_USU_MAX} caracteres.` };
    if (!/^[\p{L}\p{N} _.()+-]+$/u.test(nombre)) return { ok: false, error: 'El nombre solo admite letras, números, espacios y . _ - ( ) +' };
    const nl = nombre.toLowerCase();
    if (Object.keys(INDICES).some(k => !INDICES[k].usuario && INDICES[k].nombre.toLowerCase() === nl)) return { ok: false, error: `«${nombre}» ya es un índice incorporado; elige otro nombre.` };
    if ((otros || []).some(o => o && o.clave !== d.clave && String(o.nombre || '').trim().toLowerCase() === nl)) return { ok: false, error: `Ya tienes un índice propio llamado «${nombre}».` };
    const comp = compilarFormula(d.formula); if (!comp.ok) return { ok: false, error: comp.error };
    let rango = [-1, 1]; const r = d.rango;
    if (Array.isArray(r) && r.length === 2 && isFinite(r[0]) && isFinite(r[1]) && r[0] !== null && r[1] !== null && r[0] !== '' && r[1] !== '') { if (+r[0] >= +r[1]) return { ok: false, error: 'En el rango esperado el mínimo debe ser menor que el máximo.' }; rango = [+r[0], +r[1]]; }
    return { ok: true, error: null, comp, rango, nombre };
  }
  /** Quita los índices propios registrados antes y registra la lista (P.ndvi.indicesUsuario). Muta INDICES e INDICES_CLAVES. Devuelve {claves, errores:[{clave, error}]} */
  function registrarIndicesUsuario(lista) {
    Object.keys(INDICES).forEach(k => { if (INDICES[k].usuario) delete INDICES[k]; });
    for (let i = INDICES_CLAVES.length - 1; i >= 0; i--) if (!INDICES[INDICES_CLAVES[i]]) INDICES_CLAVES.splice(i, 1);
    const claves = [], errores = [], ok = [];
    (Array.isArray(lista) ? lista : []).forEach(d => {
      if (!d || typeof d !== 'object') return;
      const clave = String(d.clave || '');
      if (!/^u_[a-z0-9_]{1,24}$/.test(clave) || INDICES[clave]) { errores.push({ clave, error: 'Clave no válida o repetida.' }); return; }
      const v = validarIndiceUsuario(d, ok); if (!v.ok) { errores.push({ clave, error: v.error }); return; }
      ok.push(d);
      INDICES[clave] = { usuario: true, bajo: d.bajo || 'valor más bajo', alto: d.alto || 'valor más alto', nombre: v.nombre, titulo: String(d.titulo || '').trim() || v.nombre, bandas: v.comp.bandas.slice(), formula: String(d.formula).trim(), rango: v.rango, rampa: d.rampa === 'agua' ? 'agua' : 'vigor', uso: 'Índice propio', f: v.comp.f };
      INDICES_CLAVES.push(clave); claves.push(clave);
    });
    registrarIndicesUsuario.ultimoError = Object.fromEntries(errores.map(e => [e.clave, e.error]));
    return { claves, errores };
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

  /* ---------------------------------------------------------------
     Frío invernal y brotación unificada (v2.16)
     Horas frío base 7 °C (Weinberger) y unidades Utah (Richardson et al., 1974) vienen de los sensores de CEAZA-Met
     (shf7, sufu) o se calculan de la serie horaria en scripts/actualizar_clima.py; llegan como hf7 y utah en cada día de clima.
     --------------------------------------------------------------- */
  /** Requerimientos de frío por variedad (horas frío ≤ 7,2 °C hasta superar la endodormancia, Anzanello et al., 2018: Chardonnay 136, Merlot 298, Cabernet Sauvignon 392).
   *  Para las demás variedades no hay un valor varietal publicado con consenso: se usa 225 h, el punto medio del rango de 50–400 h de Vitis vinifera (Dokoozlian, 1999). Todo es editable. */
  const FRIO_DEF = {
    usar: true, metodo: 'hf7', ini: '05-01', fin: '08-31', forzGDD: 80,
    req: { hf7: { 'Chardonnay': 136, 'Pinot Noir': 225, 'Malbec': 225, 'Merlot': 298, 'Cabernet Sauvignon': 392, '_otra': 225 }, utah: {} }, forz: {},
    /* v2.18.0 · compensación frío-calor: F*(C) = a + b·exp(−c·C/Creq), a = forzReq/1,05, b = (φ − 1)·a, c = ln(20·(φ − 1)): con C = Creq el calor requerido es el calibrado (forzReq) y sin frío φ·a (Cannell y Smith, 1983). 'comp' (por defecto) nunca bloquea; 'gdd5' es la compuerta de v2.17.1. compPhi = φ: veces que el calor requerido sin frío supera al saturado. */
    compPhi: 2, v: 218,
    /* v2.17.1 · forzamiento de brotación: suma térmica con base 5 °C desde el 1 de agosto (hemisferio sur) con el frío como compuerta (la brotación no ocurre antes de liberada la endodormancia).
       'gdd5' (por defecto) o 'gdd10' (método de v2.17.0: forzGDD GDD base 10 desde el día siguiente al frío cumplido, que adelantaba la brotación a julio). Los GDD de las fases siguientes no cambian. */
    forzModelo: 'comp', forzTb: 5, forzIni: '08-01',
    forzReq: { 'Chardonnay': 250, 'Pinot Noir': 320, 'Malbec': 400, 'Merlot': 400, 'Cabernet Sauvignon': 420, '_otra': 330 },
    ventana: { ini: '08-15', fin: '10-15' } // ventana plausible de brotación regional (Limarí / Elqui); fuera de ella se avisa y se usa el límite
  };
  const FRIO_FUENTES = [
    'Anzanello, R., Fialho, F. B. y Santos, H. P. (2018). Chilling requirements and dormancy evolution in grapevine buds. Ciência e Agrotecnologia 42(4): 364–371. Chardonnay 136, Merlot 298 y Cabernet Sauvignon 392 horas frío (≤ 7,2 °C) para superar la endodormancia (50 % de brotación).',
    'Dokoozlian, N. K. (1999). Chilling temperature and duration interact on the budbreak of «Perlette» grapevine cuttings. HortScience 34(6): 1054–1056. Vitis vinifera: entre 50 y 400 horas bajo 7 °C según genotipo y condiciones.',
    'Kovaleski, A. P., Reisch, B. I. y Londo, J. P. (2018). Deacclimation kinetics as a quantitative phenotype for delineating the dormancy transition and thermal efficiency for budbreak in Vitis species. AoB Plants 10: ply066. Plantea que el requerimiento de frío puede ser mucho más parecido entre genotipos de lo que se creía.',
    'Modelo de forzamiento de brotación (v2.17.1): suma térmica con temperatura base 5 °C desde una fecha de inicio propia del sitio y frío como compuerta. García de Cortázar-Atauri, I., Brisson, N. y Gaudillère, J. P. (2009). Performance of several models for predicting budburst date of grapevine (Vitis vinifera L.). Int. J. Biometeorol. 53: 317–326: la temperatura base es el principal determinante del desempeño y el GDD base 5 °C supera al base 10 °C. Nendel, C. (2010). Grapevine bud break prediction for cool winter climates. Int. J. Biometeorol. 54: 231–241: modelo de suma de calor con fecha de inicio óptima por sitio. Moncur, M. W., Rattigan, K., Mackenzie, D. H. y McIntyre, G. N. (1989). Base temperatures for budbreak and leaf appearance of grapevines. Am. J. Enol. Vitic. 40: 21–26. Caffarra, A. y Eccel, E. (2010). Increasing the robustness of phenological models for Vitis vinifera cv. Chardonnay. Int. J. Biometeorol. 54: 255–267.',
    'Compensación frío-calor (v2.18.0): el calor requerido para brotar disminuye de forma exponencial con el frío acumulado, F*(C) = a + b·exp(−c·C), y con poco frío la yema igual brota pero necesita más calor. Forma de Cannell, M. G. R. y Smith, R. I. (1983). Thermal time, chill days and prediction of budburst in Picea sitchensis. J. Appl. Ecol. 20: 951–963 (ajustada con a + b·e^(−c·x) por Hannerz et al., 2003; el requerimiento de frío se toma donde la curva se acerca a la asíntota, 1,05·a); Harrington, C. A., Gould, P. J. y St. Clair, J. B. (2010). Modeling the effects of winter environment on dormancy release and bud burst of Douglas-fir. For. Ecol. Manage. 259: 798–808 (línea de posibilidad) y Pope, K. S. et al. (2015), Front. Plant Sci. 6: 120 (forzamiento = a0 + exp(a1 + a2·frío)). En vid: Prats-Llinàs, M. T., DeJong, T. M. et al. (2018), Am. J. Enol. Vitic. (Chardonnay; calor = β1 + β2·e^(β3·frío) con frío en porciones Dinámicas y calor en GDH, parámetros no transferibles a horas frío y GDD); Chuine (2000) y Leolini et al. (2020), Appl. Sci. 10: 3800 (modelo UNIFIED para vid: forzamiento crítico = w·e^(−z·frío)); Kovaleski et al. (2018) recuerdan que el requerimiento de calor cae con el frío acumulado. Londo y Johnson (2014), Environ. Exp. Bot. 106: 138–147, establecen que el frío necesario varía entre genotipos de Vitis (no se pudo verificar que entreguen una ecuación calor–frío, por eso no se les atribuyen parámetros). No hay parámetros publicados para variedades chilenas ni en horas frío base 7 °C y GDD base 5 °C: la plataforma usa la forma publicada con F*(Creq) = calor calibrado regional (ajuste de escala), φ = F*(0)/asíntota = 2 (supuesto editable) y c = ln(20·(φ − 1)).',
    'Calibración regional (no es un ajuste publicado): las sumas térmicas por variedad (Chardonnay 250, Pinot Noir 320, Malbec y Merlot 400, Cabernet Sauvignon 420 GDD base 5 °C desde el 1 de agosto) se ajustaron a las fechas de brotación del Limarí/Elqui: ODEPA (2024), Primer Informe de Previsión de Vendimia 2025 (Limarí: Cabernet Sauvignon, Carmenère y Merlot brotaron entre el 2 y el 8 de septiembre; Elqui: brotes tempranos de Cabernet Sauvignon desde fines de agosto) y la ventana habitual de la zona (Chardonnay fines de agosto, Pinot Noir inicios–mediados de septiembre, Malbec/Merlot/Cabernet mediados–fines de septiembre). Reemplázalas con tus observaciones.',
    'Richardson, E. A., Seeley, S. D. y Walker, D. R. (1974). A model for estimating the completion of rest for «Redhaven» and «Elberta» peach trees. HortScience 9: 331–332 (modelo Utah). Weinberger, J. H. (1950). Chilling requirements of peach varieties. Proc. Am. Soc. Hortic. Sci. 56: 122–128 (horas bajo 7,2 °C).'
  ];
  const FRIO_NOTA = 'No hay consenso sobre el requerimiento de frío de las variedades de vid: depende del método (esquejes o yemas aisladas), del criterio (50 % de brotación), del modelo de frío (horas, Utah, porciones) y del sitio, y los valores publicados para una misma variedad varían mucho. Solo Chardonnay, Merlot y Cabernet Sauvignon tienen un valor varietal medido con horas ≤ 7,2 °C; para las demás se usa un valor genérico. No hay valores en unidades Utah con respaldo para vid: si prefieres Utah, ingresa tu propio valor. Tómalos como punto de partida y reemplázalos por observaciones propias (fecha de brotación observada).';
  const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
  const frioCfg = cfg => { const f0 = (cfg && cfg.frio) || {}, f = f0.v == null && f0.forzModelo === 'gdd5' ? Object.assign({}, f0, { forzModelo: 'comp' }) : f0; /* proyectos de v2.17.x con 'gdd5' pasan al modelo con compensación; el usuario puede volver a la compuerta */ return Object.assign({}, FRIO_DEF, f, { req: { hf7: Object.assign({}, FRIO_DEF.req.hf7, (f.req || {}).hf7), utah: Object.assign({}, (f.req || {}).utah) }, forz: Object.assign({}, f.forz), forzReq: Object.assign({}, FRIO_DEF.forzReq, f.forzReq), ventana: Object.assign({}, FRIO_DEF.ventana, f.ventana) }); };
  /** Suma térmica de forzamiento requerida (GDD base forzTb) de una variedad */
  const forzReqVar = (frio, v) => { const t = frio.forzReq || {}, x = +(t[v] > 0 ? t[v] : t._otra); return x > 0 ? x : 330; };
  /** Requerimiento (h o unidades Utah) de una variedad; null si no hay valor */
  /** Requerimiento de calor (GDD) con compensación frío-calor (v2.18): F*(C) = a + b·exp(−c·C/Creq) con a = Fcal/1,05, b = (φ−1)·a y c = ln(20(φ−1)): F*(Creq) = Fcal (el forzamiento calibrado regional, que se cumple con el frío completo), F*(0) = φ·a y la asíntota a queda 5 % bajo Fcal (Cannell y Smith, 1983: requerimiento de frío = 1,05·a). φ = 1 desactiva la compensación. */
  function calorRequerido(Fcal, C, creq, phi) { const p = phi > 1 ? phi : 1; if (p === 1) return Fcal; const a = Fcal / 1.05, c = Math.log(20 * (p - 1)); return a * (1 + (p - 1) * Math.exp(-c * Math.max(0, C) / creq)); }
  function frioReq(frio, variedad, criterio) { const t = (frio.req || {})[criterio] || {}, v = +(t[variedad] != null && t[variedad] !== '' ? t[variedad] : t._otra); return isFinite(v) && v > 0 ? v : null; }
  /** Año del período de frío de la temporada que parte en `inicio` (mayo–agosto del año en que comienza, o del anterior si parte antes de mayo) */
  const anioFrio = (inicio, frio) => +inicio.slice(0, 4) - (+inicio.slice(5, 7) < +frio.ini.slice(0, 2) ? 1 : 0);
  /**
   * Frío diario y acumulado en el período (ini–fin del año `anio`). dias = días de clima crudos {fecha, hf7, utah}.
   * Horas frío: suma de hf7. Utah: suma diaria con piso en 0 (la acumulación no baja de 0, como en la mayoría de las implementaciones).
   * Devuelve {filas: [{fecha, hf, utah, hfAc, utahAc, faltan}], ultimo (último día con dato), faltan, hf, utah}
   */
  function frioAcumulado(dias, anio, frio) {
    const M = new Map((dias || []).map(d => [d.fecha, d])), ini = `${anio}-${frio.ini}`, fin = `${anio}-${frio.fin}`, fechas = rangeDays(ini, fin);
    const H = fechas.map(f => { const d = M.get(f); return d && esNum(d.hf7) ? d.hf7 : null; }), U = fechas.map(f => { const d = M.get(f); return d && esNum(d.utah) ? d.utah : null; });
    // huecos interiores cortos (≤ 7 días seguidos con valor a ambos lados): se rellenan con el promedio de los días vecinos y se cuentan como estimados
    const rellenar = arr => {
      let est = 0;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] != null) continue; let j = i; while (j < arr.length && arr[j] == null) j++;
        const n = j - i, izq = i > 0 ? arr[i - 1] : null, der = j < arr.length ? arr[j] : null;
        if (izq != null && der != null && n <= 7) { for (let q = i; q < j; q++) arr[q] = (izq + der) / 2; est += n; }
        i = j;
      }
      return est;
    };
    const orig = fechas.map((f, i) => H[i] != null || U[i] != null), estH = rellenar(H), estU = rellenar(U);
    let hf = 0, ut = 0, falt = 0, ultimo = null;
    const filas = fechas.map((f, i) => {
      const okH = H[i] != null, okU = U[i] != null;
      if (okH) hf += H[i]; if (okU) ut = Math.max(0, ut + U[i]);
      if (!okH && !okU) falt++; else ultimo = f;
      return { fecha: f, hf: okH ? H[i] : null, utah: okU ? U[i] : null, hfAc: hf, utahAc: ut, faltan: falt, estimado: !orig[i] && (okH || okU) };
    });
    return { filas, ultimo, faltan: falt, estimados: Math.max(estH, estU), hf, utah: ut };
  }
  /** GDD de un día de clima crudo (o de la serie); null si no se puede calcular */
  function gddDeDia(d, gcfg) {
    if (!d) return null; if (esNum(d.gdd)) return d.gdd;
    const g = gddDia(d.tmax, d.tmin, gcfg); if (esNum(g)) return g;
    const tm = esNum(d.tmed) ? d.tmed : null; return tm != null ? Math.max(0, tm - ((gcfg && gcfg.tb) ?? 10)) : null;
  }
  /**
   * Fecha de brotación de una variedad, única para todas las vistas. Prioridad:
   *  1) 'manual': fecha observada (demanda.fenologia[variedad].brotObs), siempre manda.
   *  2) 'frio': se cumple el requerimiento de frío (horas frío o Utah) y desde el día siguiente se acumulan los GDD base 10 de forzamiento (80 por defecto) hasta brotación.
   *  3) 'gdd80': método anterior, GDD de brotación (80) acumulados desde el inicio de la temporada; se usa si no hay datos de frío suficientes (se explica en `nota`).
   * P = proyecto para el motor (P.clima.dias crudos, P.demanda, P.finca); clima = serie de la temporada (con proyección).
   * Devuelve {variedad, fecha, metodo, criterio, req, forz, frioCumplido, frioAcum, gddPrev (GDD desde la brotación hasta el día anterior al inicio), nota}.
   */
  function brotacionVariedad(P, clima, variedad) {
    const cfg = P.demanda || {}, fenAll = cfg.fenologia || {}, fen = fenAll[variedad] || fenAll._todas || {}, frio = frioCfg(cfg), U = Object.assign({}, UMBRALES_GDD, cfg.umbralesGDD || {}), gcfg = cfg.gdd;
    const inicio = P.finca.inicio, raw = (P.clima && P.clima.dias) || [], res = { variedad, fecha: null, metodo: 'gdd80', criterio: null, req: null, forz: null, frioCumplido: null, frioAcum: null, gddPrev: 0, nota: '' };
    const CM = new Map(clima.map(d => [d.fecha, d])), RM = new Map(raw.map(d => [d.fecha, d]));
    const fin = fen.brotObs && FECHA_RE.test(fen.brotObs) ? fen.brotObs : null;
    let decidido = false;
    if (fin) { Object.assign(res, { fecha: fin, metodo: 'manual', nota: 'Fecha de brotación observada, ingresada por el usuario (tiene prioridad sobre el cálculo).' }); decidido = true; }
    let motivo = '';
    if (!decidido && frio.usar !== false) {
      const anio = anioFrio(inicio, frio), ac = frioAcumulado(raw, anio, frio);
      let crit = frio.metodo === 'utah' ? 'utah' : 'hf7', req = frioReq(frio, variedad, crit);
      if (crit === 'utah' && !req) { crit = 'hf7'; req = frioReq(frio, variedad, 'hf7'); motivo = 'No hay un requerimiento en unidades Utah para esta variedad: se usan horas frío. '; }
      const k = crit === 'hf7' ? 'hfAc' : 'utahAc', uni = crit === 'hf7' ? 'h' : 'unidades Utah', i = req ? ac.filas.findIndex(x => x.fecha <= (ac.ultimo || '') && x[k] >= req) : -1, nF = ac.filas.length, ultF = ac.filas[nF - 1].fecha;
      res.criterio = crit; res.req = req; const m0 = motivo;
      let iUso = i, insuf = false; // iUso = índice del día en que se libera la dormancia; insuf = el frío del año no alcanzó
      if (!req) motivo += 'No hay requerimiento de frío para esta variedad. ';
      else if (!ac.ultimo) motivo += `No hay datos de ${crit === 'hf7' ? 'horas frío' : 'Utah'} entre el ${ac.filas[0].fecha} y el ${ultF} (la estación debe entregar hf7/utah; vuelve a descargar el clima). `;
      else if (i < 0 && ac.faltan > Math.max(3, 0.06 * nF) && ac.ultimo < ultF) motivo += `El período de frío aún no termina (datos hasta el ${ac.ultimo}; acumulado ${n1(ac.filas.filter(x => x.fecha <= ac.ultimo).pop()[k])} de ${req} ${uni}). `;
      else if (i < 0 && ac.faltan > Math.max(3, 0.06 * nF)) motivo += `Faltan ${ac.faltan} días de datos de frío en el período y el requerimiento no se alcanza con los que hay. `;
      else if (i >= 0 && ac.filas[i].faltan > Math.max(3, 0.06 * (i + 1))) motivo += `Faltan ${ac.filas[i].faltan} días de datos de frío antes de cumplir el requerimiento (máximo tolerado ${Math.max(3, Math.floor(0.06 * (i + 1)))}). `;
      else { if (i < 0) { iUso = nF - 1; insuf = true; } }
      if (iUso >= 0 && motivo === m0) {
        // el invierno completo no alcanzó el requerimiento: se asume liberada la dormancia el último día del período (la brotación se retrasa) y se avisa
        const modoF = frio.forzModelo === 'gdd10' ? 'gdd10' : frio.forzModelo === 'gdd5' ? 'gdd5' : 'comp', comp = modoF === 'comp', nuevo = modoF !== 'gdd10', fAcum = ac.filas[iUso][k], relF = ac.filas[iUso].fecha;
        const forz = nuevo ? forzReqVar(frio, variedad) : (+(frio.forz[variedad] > 0 ? frio.forz[variedad] : frio.forzGDD) || U['Brotación']);
        const tb = nuevo ? (esNum(+frio.forzTb) && frio.forzTb !== '' ? +frio.forzTb : 5) : ((gcfg && gcfg.tb) ?? 10), fMax = clima.length ? clima[clima.length - 1].fecha : inicio;
        // GDD de un día con la base del forzamiento (las series proyectadas solo traen Tmed)
        const gForz = d => { if (!d) return null; if (!nuevo) return gddDeDia(d, gcfg); const g = gddDia(d.tmax, d.tmin, Object.assign({}, gcfg, { tb })); if (esNum(g)) return g; const tm = esNum(d.tmed) ? d.tmed : null; return tm != null ? Math.max(0, tm - tb) : null; };
        const phi = +frio.compPhi >= 1 ? +frio.compPhi : 2, CMap = new Map(ac.filas.map(x => [x.fecha, x[k]])); let fEf = null;
        let a = 0, fecha = null, falt = 0, f = nuevo ? `${anio}-${frio.forzIni || '08-01'}` : addDays(relF, 1);
        for (; f <= fMax; f = addDays(f, 1)) {
          const g = gForz(f < inicio ? RM.get(f) : CM.get(f));
          if (g == null) { falt++; continue; }
          a += g;
          if (comp) { const Cf = f < (ac.filas[0].fecha) ? 0 : (CMap.get(f) ?? ac.filas[nF - 1][k]), Fx = calorRequerido(forz, Cf, req, phi); if (a >= Fx) { fecha = f; fEf = Fx; break; } } // compensación: nunca bloquea
          else if (a >= forz && f > relF) { fecha = f; break; } // compuerta (v2.17.1): la brotación no ocurre antes de liberada la dormancia
        }
        const desde = nuevo ? `acumulados desde el ${anio}-${frio.forzIni || '08-01'}` : 'de forzamiento';
        if (fecha && falt <= 5) Object.assign(res, { fecha, metodo: 'frio', forz, forzTb: tb, forzModelo: modoF, frioCumplido: insuf ? null : relF, frioInsuf: insuf, frioAcum: fAcum,
          nota: insuf ? `El frío del año (${n1(fAcum)} de ${req} ${uni}) no alcanza el requerimiento: se asume liberada la dormancia el ${relF} (último día del período, la brotación se retrasa) y la brotación llega al sumar ${forz} GDD base ${tb} °C ${desde}. ${m0}`.trim()
            : `Frío cumplido el ${relF} (${n1(fAcum)} ${uni} ≥ ${req}); la brotación llega al sumar ${forz} GDD base ${tb} °C ${desde}${nuevo ? ' (no antes del frío cumplido)' : ''}. ${m0}`.trim() });
        if (fecha && falt <= 5 && comp) {
          const Cfin = ac.filas[nF - 1][k], pct = Math.round(Cfin / req * 100), disp = Cfin < req;
          Object.assign(res, { forzEfectivo: fEf, forzBase: forz, compPhi: phi, frioFinal: Cfin, frioPct: pct, disparejaProbable: disp, frioCumplido: i >= 0 ? relF : null, frioInsuf: disp,
            nota: `Brotación con compensación frío-calor: a ${n1(Cfin)} ${uni} de frío acumulado (${pct} % del requerimiento de ${req}) se exigen ${n1(fEf)} GDD base ${tb} °C desde el ${anio}-${frio.forzIni || '08-01'} (con frío completo ${forz}; sin frío ${n1(forz * phi)}). ${disp ? `AVISO: brotación dispareja probable, el frío acumulado (${n1(Cfin)} ${uni}) es solo el ${pct} % del requerimiento de la variedad (${req} ${uni}): la fecha se atrasa. ` : ''}${m0}`.trim() });
        }
        else motivo += fecha ? `Faltan ${falt} días de temperatura en el forzamiento. ` : `Tras liberarse la dormancia (${relF}) no se completan los ${forz} GDD base ${tb} °C de forzamiento dentro de la temporada. `;
      }
    } else if (!decidido && frio.usar === false) motivo = 'El cálculo por frío está desactivado. ';
    if (res.metodo !== 'manual' && res.metodo !== 'frio') {
      let acc = 0; const d0 = clima.find(d => { acc += esNum(d.gdd) ? d.gdd : 0; return acc >= U['Brotación']; });
      Object.assign(res, { metodo: 'gdd80', fecha: d0 ? d0.fecha : null, nota: `${motivo}Se usa el método anterior: ${U['Brotación']} GDD acumulados desde el ${inicio}.`.trim() });
    }
    // salvaguarda regional: una fecha de modelo fuera de la ventana plausible no se oculta; se avisa y se usa el límite de la ventana (nunca para la fecha observada)
    const vt = frio.ventana || {};
    if (res.metodo !== 'manual' && res.fecha && /^\d\d-\d\d$/.test(vt.ini || '') && /^\d\d-\d\d$/.test(vt.fin || '')) {
      const ay = anioFrio(inicio, frio), lo = `${ay}-${vt.ini}`, hi = `${ay}-${vt.fin}`;
      if (res.fecha < lo || res.fecha > hi) {
        const lim = res.fecha < lo ? lo : hi;
        res.nota = `AVISO: el modelo da el ${res.fecha}, fuera de la ventana plausible de brotación de la región (${lo} a ${hi}); se usa el límite ${lim}. Revisa los datos o ingresa la fecha observada. ${res.nota}`.trim();
        Object.assign(res, { fechaModelo: res.fecha, fecha: lim, limitada: true });
      }
    }
    if (res.fecha && res.fecha < inicio) { let g = 0; for (let f = res.fecha; f < inicio; f = addDays(f, 1)) { const v = gddDeDia(RM.get(f), gcfg); if (v != null) g += v; } res.gddPrev = g; }
    return res;
  }
  const n1 = v => (Math.round(v * 10) / 10).toString();
  /** GDD acumulados desde la brotación, día a día de `clima` (con el método 'gdd80' equivale a GDD desde el inicio − umbral de brotación) */
  function gddDesdeBrotacion(clima, fv, U) {
    let acc = 0, accB = fv.gddPrev || 0;
    return clima.map(d => {
      const g = esNum(d.gdd) ? d.gdd : 0; acc += g;
      if (fv.metodo === 'gdd80') return Math.max(0, acc - U['Brotación']);
      if (!fv.fecha || d.fecha < fv.fecha) return 0;
      accB += g; return accB;
    });
  }
  /** Etapa del día por GDD desde la brotación (umbrales de la planilla: floración 350, cuaje 450, envero 850, madurez 1200 menos los 80 de brotación) */
  function etapaDesdeBrotacion(fecha, accB, fv, U) {
    if (!fv.fecha || fecha < fv.fecha) return 'Dormancia';
    let e = 'Brotación'; ['Floración', 'Cuaje', 'Envero', 'Madurez'].forEach(k => { if (accB >= U[k] - U['Brotación']) e = k; });
    return e;
  }
  /** Fechas estimadas de las fases de una variedad: {Brotación, Floración, Cuaje, Envero, Madurez} (null si no se alcanzan en la temporada) */
  function fasesVariedad(clima, fv, U) {
    const accB = gddDesdeBrotacion(clima, fv, U), out = { 'Brotación': fv.fecha }, gdd = { 'Brotación': 0 };
    ['Floración', 'Cuaje', 'Envero', 'Madurez'].forEach(k => { const req = U[k] - U['Brotación'], i = fv.fecha ? clima.findIndex((d, j) => d.fecha >= fv.fecha && accB[j] >= req) : -1; out[k] = i >= 0 ? clima[i].fecha : null; gdd[k] = req; });
    return { fechas: out, gddDesdeBrot: gdd };
  }
  const _fenoCache = new WeakMap();
  /** Brotación y fases de todas las variedades (las de los sectores y las de la tabla de fenología), calculadas una vez por serie de clima */
  function fenologiaPorVariedad(P, clima) {
    const cfg = P.demanda || {}, clave = JSON.stringify([cfg.frio, cfg.umbralesGDD, cfg.gdd, Object.entries(cfg.fenologia || {}).map(([v, f]) => [v, f && f.brotObs]), P.finca.inicio, P.sectores.map(s => s.variedad)]), hit = _fenoCache.get(clima);
    if (hit && hit.clave === clave && hit.n === ((P.clima && P.clima.dias) || []).length) return hit.r;
    const U = Object.assign({}, UMBRALES_GDD, cfg.umbralesGDD || {}), vars = [...new Set((P.sectores || []).map(s => s.variedad).filter(Boolean).concat(Object.keys(cfg.fenologia || {}).filter(v => v !== '_todas')))], r = {};
    vars.concat(['_todas']).forEach(v => { const fv = brotacionVariedad(P, clima, v), fa = fasesVariedad(clima, fv, U); r[v] = Object.assign(fv, { fases: fa.fechas, gddDesdeBrot: fa.gddDesdeBrot }); });
    _fenoCache.set(clima, { clave, n: ((P.clima && P.clima.dias) || []).length, r }); return r;
  }

  /** Reglas por defecto según el proyecto (Shellie 2019; Kar et al. 2025; Basile et al. 2012) */
  function reglasDefecto() {
    return {
      rdc: {
        'Malbec': { S1: 100, S2: 100, S3: 70, S4: 70 },
        'Pinot Noir': { S1: 100, S2: 100, S3: 75, S4: 75 },
        'Chardonnay': { S1: 100, S2: 50, S3: 100, S4: 100, enveroHasta: 60 }, // tesis (Basile et al., 2012): 50 % desde cuaje completo hasta el 60 % del envero; el resto 100 %
        '_otra': { S1: 100, S2: 100, S3: 75, S4: 75 }
      },
      rds: { '_todas': { S1: 70, S2: 70, S3: 35, S4: 35 } },
      completo: { '_todas': { S1: 100, S2: 100, S3: 100, S4: 100 } }
    };
  }
  function pctEstrategia(estrategia, variedad, et, reglas, progEnvero) {
    if (et === 'S0') et = 'S1';
    reglas = reglas || reglasDefecto();
    if (estrategia === 'rdc') {
      const r = reglas.rdc[variedad] || reglas.rdc['_otra'];
      // v2.22: la regla puede extender la etapa «cuaje → envero» (S2) hasta cierto % del envero (Chardonnay: 60 %). progEnvero = avance 0–1 dentro del envero.
      if (et === 'S3' && progEnvero != null && esNum(+r.enveroHasta) && r.enveroHasta !== '' && progEnvero * 100 < +r.enveroHasta) et = 'S2';
      return r[et] ?? 100;
    }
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
      const cz = costanzaDe(cfg, sector.variedad);   // v2.48: misma ecuación largo → área foliar que muestra el sector (propia de la variedad o Costanza)
      let ser = (sector.iafMediciones || []).filter(m => m.lbp && m.lbp.length).map(m => ({ fecha: m.fecha, v: iaf(mean(m.lbp), m.brotes || sector.brotesPlanta, sector.entreHilera, sector.sobreHilera, cz) }));
      let v = NaN;
      if (ser.some(s => s.fecha <= fecha)) v = valorEnFecha(ser, fecha);
      else if (sector.lbpEtapa && esNum(+sector.lbpEtapa[feno])) v = iaf(+sector.lbpEtapa[feno], sector.brotesPlanta, sector.entreHilera, sector.sobreHilera, cz);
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
    const sup = !(s && s.suelo && +s.suelo.cc > 0 && +s.suelo.da > 0 && +s.suelo.prof > 0);   // v2.35: sin datos propios de CC, densidad y raíz se usan los supuestos (28 %, 1,35, 400 mm)
    return { supuesto: sup, cc: +d.cc, pmp: +d.pmp, da: +d.da, prof: +d.prof, mad: +d.mad, ccPerfil: ccP, pmpPerfil: pmpP, umbral: (ccP - pmpP) * d.mad, nap: ccP - (ccP - pmpP) * d.mad };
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

  /** v2.11: método de Kc elegido por sector para el programa de riego ('auto' o vacío = el método del sector, como antes) */
  const KC_PROGRAMA = ['tabla', 'iaf', 'ndvi', 'fi'];
  /**
   * Demanda diaria y semanal de todos los sectores.
   * opts.metodoForzado: calcula todos los sectores con un método de Kc (para comparar métodos).
   */
  function demanda(P, clima, estrategia, opts) {
    opts = opts || {};
    const cfg = P.demanda, temp = P.finca;
    const sem = semanas(temp.inicio, temp.fin);
    const sectores = (P.sectores || []).map(s0 => {
      const s = opts.metodoForzado ? Object.assign({}, s0, { metodoKc: opts.metodoForzado }) : (KC_PROGRAMA.includes(s0.kcPrograma) ? Object.assign({}, s0, { metodoKc: s0.kcPrograma }) : s0);
      const efS = eficienciaSector(s, cfg), ea = efS.ea, cu = efS.cu, es = efS.es; // v2.18: demanda bruta = neta / (Ea·CU·Es); Ea y CU: sector > método de riego > general
      const efTotal = ea * cu * es;
      let fen = (cfg.fenologia || {})[s.variedad] || (cfg.fenologia || {})['_todas'] || {};
      if (fen.brotObs && FECHA_RE.test(fen.brotObs)) fen = Object.assign({}, fen, { brotacion: fen.brotObs }); // la fecha observada manda también en el modo por fechas
      const modoGdd = (cfg.fenoModo || 'gdd') === 'gdd';
      const U = Object.assign({}, UMBRALES_GDD, cfg.umbralesGDD || {});
      // v2.16: una sola fecha de brotación por variedad (observada > frío + forzamiento > 80 GDD desde el inicio); el resto de las etapas cuentan GDD desde ella
      const fv = modoGdd ? (opts.feno && opts.feno[s.variedad]) || (fenologiaPorVariedad(P, clima)[s.variedad] || fenologiaPorVariedad(P, clima)._todas) : null, accBr = fv ? gddDesdeBrotacion(clima, fv, U) : null;
      let acc = 0, accBrot = 0, brotado = false;
      const dias = clima.map((d, di) => {
        acc += esNum(d.gdd) ? d.gdd : 0;
        let feno = modoGdd ? etapaDesdeBrotacion(d.fecha, accBr[di], fv, U) : fenologiaDia(d.fecha, acc, fen, cfg);
        if (modoGdd && fen.cosecha && d.fecha >= fen.cosecha && cfg.usarCosecha) feno = 'Postcosecha';
        if (!brotado && feno !== 'Dormancia') brotado = true;
        if (brotado) accBrot += esNum(d.gdd) ? d.gdd : 0;
        const gddBrot = modoGdd ? accBr[di] : accBrot;
        const k = kcDia({ cfg, sector: s, fecha: d.fecha, feno, gddBrot });
        const et = FENO_S[feno];
        const pct = pctEstrategia(estrategia || cfg.estrategia || 'completo', s.variedad, et, cfg.reglas);
        const etc = d.eto * k.kc;
        const etcAj = etc * pct / 100;
        const pe = pef(d.pp, cfg.pef);
        const dn = Math.max(0, etcAj - pe);
        return { fecha: d.fecha, eto: d.eto, kc: k.kc, kcTab: k.kcTab, kcFuente: k.fuente, etc, pct, etcAj, pef: pe, dn, gdd: acc, gddBrot, etapaFeno: feno, etapa: et === 'S0' ? 'S1' : et };
      });
      // v2.22: avance dentro del envero (por GDD desde brotación, o por días en modo fechas) para reglas RDC tipo «hasta el 60 % del envero»
      { const est0 = estrategia || cfg.estrategia || 'completo', rg = (cfg.reglas && cfg.reglas.rdc && (cfg.reglas.rdc[s.variedad] || cfg.reglas.rdc['_otra'])) || null;
        if (est0 === 'rdc' && rg && esNum(+rg.enveroHasta) && rg.enveroHasta !== '') {
          const iEnv = dias.map((d, i) => d.etapaFeno === 'Envero' ? i : -1).filter(i => i >= 0);
          iEnv.forEach((i, j) => {
            const d = dias[i], g0 = U['Envero'] - U['Brotación'], g1 = U['Madurez'] - U['Brotación'];
            const prog = modoGdd && g1 > g0 ? Math.min(1, Math.max(0, (d.gddBrot - g0) / (g1 - g0))) : j / Math.max(1, iEnv.length);
            d.pct = pctEstrategia(est0, s.variedad, 'S3', cfg.reglas, prog); d.etcAj = d.etc * d.pct / 100; d.dn = Math.max(0, d.etcAj - d.pef);
          });
        } }
      const suelo = sueloSector(s, cfg);
      const bal = balanceSuelo(dias, suelo);
      bal.forEach((b, i) => { dias[i].hw = b.hw; dias[i].riego = b.riego; dias[i].laminaRiego = b.lamina; });
      const area = +s.areaHa || 0;
      // v2.35 · balance diario del criterio de la planilla («ETc máxima semanal», por defecto): ETc diaria de este método de Kc; semana = INT((día − 1)/7) + 1 desde el inicio de temporada
      const prg = P.programa || {}, ivl = intervalosDe(prg), ppS = ppSistema(s);
      const b233 = planillaMetodo(dias.map(d => ({ sem: Math.floor(diffDays(temp.inicio, d.fecha) / 7) + 1, etc: d.etcAj, reset: d.gdd === 0, fecha: d.fecha })),
        { cc: suelo.ccPerfil, pp: ppS, ea, cu, es, criterio: 'semanal', factor: factorDe(prg, s.id), intMin: ivl.min, intMax: ivl.max, ventana: 'semana' });
      const semS = sem.map((w, wi) => {
        const w233 = b233.semanas.find(x => x.sem === wi + 1) || null;
        const ds = dias.filter(d => d.fecha >= w.inicio && d.fecha <= w.fin);
        const dn = sum(ds.map(d => d.dn));
        const db = dn / efTotal;
        return {
          eto: sum(ds.map(d => d.eto)), etc: sum(ds.map(d => d.etc)), etcAj: sum(ds.map(d => d.etcAj)), pef: sum(ds.map(d => d.pef)),
          kc: mean(ds.map(d => d.kc)), kcFuente: ds.length ? ds[ds.length - 1].kcFuente : '', pct: mean(ds.map(d => d.pct)), etapa: ds.length ? ds[ds.length - 1].etapa : '',
          etapaFeno: ds.length ? ds[ds.length - 1].etapaFeno : '', gdd: ds.length ? ds[ds.length - 1].gdd : 0, dn, db, m3: db * area * 10,
          riegosSuelo: ds.filter(d => d.riego).length, etcMax: Math.max(0, ...ds.map(d => d.etcAj)),
          diasSem: ds.length, offsetsRiego: ds.filter(d => d.riego).map(d => diffDays(w.inicio, d.fecha)),   // v2.34.1: días enteros de riego de la semana (calendario diario)
          // v2.35: criterio de la planilla por semana (n.º de riegos, días de riego desde 0, tiempo por riego en h = ETc máx. / (PP·Ea·CU·Es), ETc máx. diaria)
          riegos233: w233 ? w233.riegos : 0, offsets233: w233 && w233.frec ? w233.frec.offsets.slice() : [], tiempo233: w233 ? w233.tiempo : 0, etcMax233: w233 ? w233.etcMax : 0, umbral233: w233 ? w233.umbral : 0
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
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, feno: fv, area, semanas: semS, dias, suelo, porEtapa, efTotal, pp, totalMm: sum(semS.map(w => w.db)), totalM3: sum(semS.map(w => w.m3)) };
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
    if (calActivo(P.oferta)) { const ct = ofertaConTurnos(P, clima); if (ct) return ct; }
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

  /* ---------------------------------------------------------------
     v2.38 · Calendario de turnos del canal (datos del productor; inactivo = todo igual que antes)
     --------------------------------------------------------------- */
  const CT_DEF = { activo: false, tipo: 'dias', dias: [1, 4], desde: '', cadaDias: 7, horaInicio: '08:00', horas: '' };
  const CT_ISO = /^\d{4}-\d{2}-\d{2}$/;
  /** Calendario de turnos con valores por defecto (undefined → inactivo) */
  function calTurnosCfg(o) {
    const c = (o && o.calTurnos) || {}, dias = Array.isArray(c.dias) ? [...new Set(c.dias.map(Number).filter(d => d >= 0 && d <= 6))].sort() : CT_DEF.dias.slice();
    return { activo: !!c.activo, tipo: c.tipo === 'ciclo' ? 'ciclo' : 'dias', dias, desde: CT_ISO.test(String(c.desde || '')) ? c.desde : '', cadaDias: Math.max(1, Math.round(+c.cadaDias) || CT_DEF.cadaDias), horaInicio: /^\d{1,2}:\d{2}$/.test(String(c.horaInicio || '')) ? String(c.horaInicio).padStart(5, '0') : CT_DEF.horaInicio, horas: c.horas == null ? '' : c.horas };
  }
  /** Duración de cada turno (h): la escrita en el calendario o, si está vacía, las horas de turno del canal o 24 */
  function calTurnosHoras(o) {
    const c = (o && o.calTurnos) || {}, v = x => x !== '' && x != null && +x > 0 ? Math.min(+x, 24) : null;
    return v(c.horas) ?? v(o && o.horasTurno) ?? 24;
  }
  /** Fechas (ISO) en que llega un turno del canal entre inicio y fin (inclusive) */
  function fechasTurnoCanal(o, inicio, fin) {
    const c = calTurnosCfg(o), out = [];
    if (!inicio || !fin || inicio > fin) return out;
    if (c.tipo === 'ciclo') {
      if (!c.desde) return out;
      const k0 = Math.max(0, Math.ceil(diffDays(c.desde, inicio) / c.cadaDias));
      for (let d = addDays(c.desde, k0 * c.cadaDias); d <= fin; d = addDays(d, c.cadaDias)) if (d >= inicio) out.push(d);
      return out;
    }
    if (!c.dias.length) return out;
    for (let d = inicio; d <= fin; d = addDays(d, 1)) if (c.dias.includes(new Date(ms(d)).getUTCDay())) out.push(d);
    return out;
  }
  const calActivo = o => !!(o && o.calTurnos && o.calTurnos.activo);
  /** Oferta semanal con calendario: el volumen del mes (suma diaria de siempre) se reparte en partes iguales entre los turnos del mes */
  function ofertaConTurnos(P, clima) {
    const o = P.oferta, sem = semanas(P.finca.inicio, P.finca.fin), c = calTurnosCfg(o), horas = calTurnosHoras(o);
    const fechas = clima.map(d => d.fecha), enClima = new Set(fechas);
    const set = new Set(fechasTurnoCanal(o, fechas[0], fechas[fechas.length - 1]).filter(f => enClima.has(f)));
    if (!set.size) return null;
    const vol = {}, nT = {};
    fechas.forEach(f => { const k = f.slice(0, 7); vol[k] = (vol[k] || 0) + ofertaCanalDia(f, o); if (set.has(f)) nT[k] = (nT[k] || 0) + 1; });
    const A = o.tranque && o.tranque.activo ? (+o.tranque.area || 0) : 0, extras = o.entregasExtra || [], ef = (o.efConduccion ?? 60) / 100;
    return sem.map(w => {
      const ds = clima.filter(d => d.fecha >= w.inicio && d.fecha <= w.fin);
      const turnos = ds.filter(d => set.has(d.fecha)).map(d => ({ fecha: d.fecha, horaInicio: c.horaInicio, horas, m3: vol[d.fecha.slice(0, 7)] / nT[d.fecha.slice(0, 7)] }));
      const sinTurno = ds.filter(d => !nT[d.fecha.slice(0, 7)]);
      const canal = sum(turnos.map(t => t.m3)) + sum(sinTurno.map(d => ofertaCanalDia(d.fecha, o))) + sum(extras.filter(e => e.fecha >= w.inicio && e.fecha <= w.fin).map(e => (+e.m3 || 0) * ef));
      const pozo = ds.length * ofertaPozoDia(o);
      const evapMm = sum(ds.map(d => d.evap));
      const evap = evapVolumen(A, evapMm / Math.max(ds.length, 1), ds.length);
      return { canal, pozo, evapMm, evap, turnos, mesSinTurno: sinTurno.length > 0 };
    });
  }
  /** Caudal que se puede aplicar directo (m³/h): por cabezal, su caudal máximo o la suma de sus sectores. Sin sectores → Infinity */
  function caudalDirectoCanal(P) {
    const secs = (P.sectores || []).filter(Boolean); if (!secs.length) return Infinity;
    const cabs = cabezalesCfg(P);
    const q = sum(cabs.map(cb => cb.caudalMax > 0 ? cb.caudalMax : sum(secs.filter(s => cabezalDe(s, cabs) === cb).map(caudalSector))));
    return q > 0 ? q : Infinity;
  }
  /** Balance semanal con calendario: cada turno se riega directo (límite de cabezales × horas y demanda), se guarda en el tranque (si cabe) o se pierde (rebalse) */
  function simularTurnos(P, of, dem) {
    const o = P.oferta, t = o.tranque || {};
    const conT = !!t.activo, vMax = conT ? (+t.volMax || 0) : 0;
    let S = conT ? Math.min(+t.volIni || 0, vMax) : 0;
    const p = o.pozo || {}, uso = p.activo ? (p.uso || 'necesidad') : 'no';
    let pozoRest = esNum(+p.maxTemporada) && +p.maxTemporada > 0 ? +p.maxTemporada : Infinity;
    const A = conT ? (+t.area || 0) : 0, qDir = caudalDirectoCanal(P);
    const rows = of.map((w, i) => {
      const d = dem[i] || 0, turnos = w.turnos || [];
      let dRem = d, directo = 0, aTranque = 0, perdidaTurno = 0, mTurnos = 0;
      turnos.slice().sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0).forEach(tu => {
        const m3 = +tu.m3 || 0, dir = Math.max(0, Math.min(m3, qDir * (+tu.horas || 24), dRem));
        dRem -= dir; directo += dir; mTurnos += m3;
        const aGuardar = m3 - dir, guardado = conT ? Math.max(0, Math.min(aGuardar, vMax - S)) : 0;
        S += guardado; aTranque += guardado; perdidaTurno += aGuardar - guardado;
      });
      const otros = Math.max(0, w.canal - mTurnos); // entregas extra y meses sin turno: se juntan como antes
      let pozo = 0;
      const evap = conT ? Math.min(w.evap * (vMax > 0 ? Math.min(1, (S + otros) / vMax) ** 0.5 : 0), S + otros) : 0;
      let avail = S + otros - evap;
      if (uso === 'siempre') { pozo = Math.min(w.pozo, pozoRest); }
      else if (uso === 'necesidad' && avail < dRem) { pozo = Math.min(w.pozo, dRem - avail, pozoRest); }
      pozoRest -= pozo; avail += pozo;
      const riegoT = Math.min(dRem, avail), rem = avail - riegoT;
      const spill = conT ? Math.max(0, rem - vMax) : rem;
      S = conT ? Math.min(vMax, rem) : 0;
      const riego = directo + riegoT;
      return { demanda: d, canal: w.canal, pozo, evap, riego, deficit: d - riego, almacen: S, sobrante: spill + perdidaTurno, directo, aTranque, perdidaTurno, nTurnos: turnos.length };
    });
    const tot = k => sum(rows.map(r => r[k]));
    return { rows, demanda: tot('demanda'), riego: tot('riego'), deficit: tot('deficit'), pozo: tot('pozo'), evap: tot('evap'), sobrante: tot('sobrante'), canal: tot('canal'), directo: tot('directo'), aTranque: tot('aTranque'), perdidaTurno: tot('perdidaTurno'), cobertura: tot('demanda') > 0 ? tot('riego') / tot('demanda') : 1, A, calendario: true };
  }

  /**
   * Simulación semanal del balance con tranque y pozo.
   * dem: array m3/semana objetivo. opts.usoPozo: 'no'|'siempre'|'necesidad'
   */
  function simular(P, of, dem) {
    if (calActivo(P.oferta) && of.some(w => w.turnos && w.turnos.length)) return simularTurnos(P, of, dem);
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
    // v2.38 · con calendario de turnos, parte de lo «sobrante» es agua perdida en el turno por falta de caudal de cabezal:
    // subir la demanda no la recupera. Si la subida deja déficit en esa semana, se devuelve (sin bajar del plan base).
    if (P.oferta && P.oferta.calTurnos && P.oferta.calTurnos.activo) {
      for (let pass = 0; pass < 6; pass++) {
        const sm = simular(P, of, plan); let ch = false;
        sm.rows.forEach((r, i) => { if (r.deficit > 0.5 && plan[i] > best.dem[i] + 0.5) { plan[i] = Math.max(best.dem[i], plan[i] - r.deficit); ch = true; } });
        if (!ch) break;
      }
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
     v2.11 · Demanda por método de Kc, oferta, aplicado real y estrategias
     (funciones puras: no modifican el proyecto ni lo que usa el Programa de riego)
     --------------------------------------------------------------- */
  const METODOS_KC = [
    { m: 'tabla', nombre: 'Tabulado', fuentes: ['tabla'], falta: 'curva de Kc vs grados-día (siempre disponible)' },
    { m: 'iaf', nombre: 'IAF', fuentes: ['IAF'], falta: 'mediciones de largo de brote (LBP) del sector o largo de brote por etapa' },
    { m: 'ndvi', nombre: 'NDVI', fuentes: ['NDVI'], falta: 'imágenes Sentinel-2 sin nubes (serie NDVI del sector)' },
    { m: 'fi', nombre: 'Factor de irrigación', fuentes: ['FI sonda', 'FI por etapa'], falta: 'sonda de suelo asignada o FI por etapa' }
  ];
  /** Origen de los datos de un método en un sector (texto corto) */
  function origenMetodo(m, s) {
    if (m === 'iaf') return (s.iafMediciones || []).some(x => x.lbp && x.lbp.length) ? 'Mediciones de brotes' : 'LBP por etapa (planilla)';
    if (m === 'ndvi') return (s.ndviSerie || []).length ? 'Serie NDVI Sentinel-2' : 'Sin serie NDVI';
    if (m === 'fi') return s.fiMensual && Object.values(s.fiMensual).some(v => +v > 0) ? 'Sonda de suelo' : 'FI por etapa (provisorio)';
    return 'Curva Kc vs GDD';
  }
  /** v2.18 · Método de riego del sector y eficiencia de aplicación (Ea) por defecto. Valores de referencia de sistemas bien diseñados y manejados:
   *  FAO (Brouwer et al., 1989, Irrigation Water Management: Irrigation Scheduling, Training Manual 4, Tabla 8): superficie 60 %, aspersión 75 %, goteo 90 %.
   *  Irmak et al. (2011), EC732 Univ. de Nebraska-Lincoln, Tabla 2 (Burt et al., 1997): goteo superficial 85–95 %, microaspersión 85–90 %, subterráneo > 95 %, aspersión 65–85 %, surco convencional 45–65 %.
   *  Todos son editables en Demanda y Kc (demanda.metodosEa / metodosCu) y por sector (campos Ea y CU). CU por defecto (supuesto editable; clases de la tesis: < 0,70 deficiente, 0,80–0,90 óptimo): goteo 0,90, microaspersión 0,85, aspersión 0,80, surco 0,70, subterráneo 0,90. */
  const METODOS_RIEGO = {
    goteo: { n: 'Goteo', ea: 0.90, cu: 0.9, fuente: 'FAO (Brouwer et al., 1989) 90 %; Irmak et al. (2011) 85–95 %' },
    microaspersion: { n: 'Microaspersión', ea: 0.85, cu: 0.85, fuente: 'Irmak et al. (2011), Tabla 2: 85–90 %' },
    aspersion: { n: 'Aspersión', ea: 0.75, cu: 0.8, fuente: 'FAO (Brouwer et al., 1989) 75 %; Irmak et al. (2011) 65–85 %' },
    surco: { n: 'Surco / tendido (superficie)', ea: 0.60, cu: 0.7, fuente: 'FAO (Brouwer et al., 1989) 60 %; Irmak et al. (2011) surco 45–65 %, tendido 60–75 %' },
    subterraneo: { n: 'Goteo subterráneo', ea: 0.95, cu: 0.9, fuente: 'Irmak et al. (2011), Tabla 2: > 95 % (potencial)' }
  };
  /** Valor del sector con su origen: 'sector' (valor propio) > 'metodo' (valor del método de riego, editable en cfg.metodosEa / cfg.metodosCu) > 'general' (demanda.ea / demanda.cu). El método solo fija valores por defecto: nunca reemplaza lo ingresado. */
  function valorSector(s, cfg, k) {
    cfg = cfg || {}; const tiene = x => esNum(+x) && +x > 0, m = METODOS_RIEGO[s.metodoRiego], tabla = cfg[k === 'ea' ? 'metodosEa' : 'metodosCu'] || {};
    if (tiene(s[k])) return { v: +s[k], origen: 'sector' };
    if (m) { const v = +tabla[s.metodoRiego]; return { v: v > 0 && v <= 1 ? v : m[k], origen: 'metodo', metodo: s.metodoRiego }; }
    return { v: cfg[k] ?? 0.9, origen: 'general' };
  }
  const eaSector = (s, cfg) => { const r = valorSector(s, cfg, 'ea'); return { ea: r.v, origen: r.origen, metodo: r.metodo }; };
  /** Aviso del CU (tesis): < 70 % deficiente, 70–80 % regular, 80–90 % óptimo, > 90 % excelente */
  function claseCU(cu) { return cu < 0.7 ? 'deficiente' : cu < 0.8 ? 'regular' : cu <= 0.9 ? 'óptimo' : 'excelente'; }
  /** Demanda bruta = demanda neta / (Ea · CU · Es). Ea y CU: sector > método de riego > general; Es: sector > general. */
  function eficienciaSector(s, cfg) {
    const tiene = k => esNum(+s[k]) && +s[k] > 0, e = valorSector(s, cfg, 'ea'), c = valorSector(s, cfg, 'cu'), es = tiene('es') ? +s.es : (cfg.es ?? 1);
    return { ea: e.v, cu: c.v, es, ef: e.v * c.v * es, propia: tiene('ea') || tiene('cu') || tiene('es'), origenEa: e.origen, origenCu: c.origen, metodoRiego: e.metodo || null, claseCu: claseCU(c.v) };
  }
  /**
   * Demanda de todos los sectores con cada método de Kc (Tabulado, IAF, NDVI, FI), al 100 % de la ETc.
   * P: proyecto listo para el motor (Estado.paraMotor). Cada sector indica si el método tiene datos propios
   * (fraccion = parte de los días activos cuyo Kc salió de ese método; si no, el motor usa el Kc tabulado).
   */
  function demandaMetodos(P, clima, estrategia) {
    const est = estrategia || 'completo';
    return METODOS_KC.map(M => {
      const D = demanda(P, clima, est, { metodoForzado: M.m });
      const sectores = {};
      D.sectores.forEach(s => {
        const sec = (P.sectores || []).find(x => x.id === s.id) || {};
        const act = s.dias.filter(d => d.kcFuente !== 'reposo');
        const con = act.filter(d => M.fuentes.includes(d.kcFuente)).length;
        const fraccion = M.m === 'tabla' ? 1 : (act.length ? con / act.length : 0);
        sectores[s.id] = { fraccion, ok: M.m === 'tabla' || fraccion >= 0.5, origen: origenMetodo(M.m, sec) };
      });
      return { m: M.m, nombre: M.nombre, falta: M.falta, D, sectores };
    });
  }
  /** Escala la oferta del predio a una fracción f de la superficie (reparto por superficie) */
  function escalarOferta(P, of, f) {
    if (!(f < 1 - 1e-9)) return { P, of };
    const o = P.oferta || {}, t = o.tranque || {}, p = o.pozo || {};
    const P2 = Object.assign({}, P, { oferta: Object.assign({}, o, {
      tranque: Object.assign({}, t, { volMax: (+t.volMax || 0) * f, volIni: (+t.volIni || 0) * f, area: (+t.area || 0) * f }),
      pozo: Object.assign({}, p, { maxTemporada: esNum(+p.maxTemporada) && +p.maxTemporada > 0 ? +p.maxTemporada * f : p.maxTemporada })
    }) });
    return { P: P2, of: of.map(w => Object.assign({}, w, { canal: w.canal * f, pozo: w.pozo * f, evap: w.evap * f }, w.turnos ? { turnos: w.turnos.map(t => Object.assign({}, t, { m3: t.m3 * f })) } : {})) };
  }
  /** Oferta semanal bruta disponible para el riego: canal (llega al predio) + pozo potencial (con su tope de temporada) y volumen inicial del tranque */
  function ofertaDisponible(P, of) {
    const o = P.oferta || {}, p = o.pozo || {}, t = o.tranque || {};
    const usaPozo = !!p.activo && (p.uso || 'necesidad') !== 'no';
    let resto = esNum(+p.maxTemporada) && +p.maxTemporada > 0 ? +p.maxTemporada : Infinity;
    const pozo = of.map(w => { if (!usaPozo) return 0; const v = Math.min(w.pozo, resto); resto -= v; return v; });
    const volIni = t.activo ? Math.min(+t.volIni || 0, +t.volMax || 0) : 0;
    const canal = of.map(w => w.canal);
    return { canal, pozo, semanal: canal.map((c, i) => c + pozo[i]), volIni, total: volIni + sum(canal) + sum(pozo) };
  }
  /** Riego realmente aplicado según el cuaderno de campo (registros tipo riego) en los sectores indicados, por semana */
  function aplicadoRiego(P, ids, sem) {
    const set = new Set(ids), secs = P.sectores || [], m3 = sem.map(() => 0);
    let n = 0, ultima = '';
    if (!sem.length) return { n, m3, total: 0, ultima, ultimaSem: -1 };
    (P.registros || []).forEach(r => {
      if (!r || r.tipo !== 'riego' || !Array.isArray(r.sectores) || r.fecha < sem[0].inicio || r.fecha > sem[sem.length - 1].fin) return;
      const ss = r.sectores.map(id => secs.find(s => s.id === id)).filter(Boolean);
      const areaReg = sum(ss.map(s => +s.areaHa || 0));
      const i = sem.findIndex(w => r.fecha >= w.inicio && r.fecha <= w.fin); if (i < 0) return;
      let usado = false;
      ss.forEach(s => {
        if (!set.has(s.id)) return;
        const area = +s.areaHa || 0; let v = NaN;
        if (esNum(+r.mm) && r.mm !== '' && r.mm !== null) v = +r.mm * area * 10;
        else if (esNum(+r.horas) && r.horas !== '' && r.horas !== null) v = +r.horas * ppSistema(s) * area * 10;
        else if (esNum(+r.m3) && r.m3 !== '' && r.m3 !== null && areaReg > 0) v = +r.m3 * area / areaReg;
        if (esNum(v) && v >= 0) { m3[i] += v; usado = true; }
      });
      if (usado) { n++; if (r.fecha > ultima) ultima = r.fecha; }
    });
    const ultimaSem = ultima ? sem.findIndex(w => ultima >= w.inicio && ultima <= w.fin) : -1;
    return { n, m3, total: sum(m3), ultima, ultimaSem };
  }
  /** Clasificación según cobertura de la demanda bruta por la oferta: ≥100 % completo, 70–100 % déficit controlado, <70 % severo */
  function clasificarEstrategia(cob) {
    if (cob == null || !isFinite(cob)) return null;
    if (cob >= 1 - 1e-6) return { clase: 'completo', etiqueta: 'Riego completo', nivel: 0 };
    if (cob >= 0.7) return { clase: 'controlado', etiqueta: 'Déficit controlado', nivel: 1 };
    return { clase: 'severo', etiqueta: 'Déficit severo: priorizar', nivel: 2 };
  }
  /** Máximo recorte de la demanda por etapa (fracción) antes de pasar a un recorte general: se recorta primero lo menos crítico */
  const RECORTE_MAX = { S4: 0.6, S3: 0.35, S2: 0.3, S1: 0.2 };
  const ORDEN_RECORTE = ['S4', 'S3', 'S2', 'S1'];
  /**
   * Resumen por método para un sector o para toda la finca.
   * an: demandaMetodos(...) (con P listo para el motor); of: E.oferta(P, clima); sel: id de sector o 'todos'.
   */
  function seleccionDemanda(P, of, an, sel, opts) {
    opts = opts || {};
    const secsAll = P.sectores || [];
    const ids = sel && sel !== 'todos' && secsAll.some(s => s.id === sel) ? [sel] : secsAll.map(s => s.id);
    const areaTot = sum(secsAll.map(s => +s.areaHa || 0)), areaSel = sum(secsAll.filter(s => ids.includes(s.id)).map(s => +s.areaHa || 0));
    const sem = an.length ? an[0].D.semanas : semanas(P.finca.inicio, P.finca.fin), n = sem.length;
    const fracSel = areaTot > 0 ? areaSel / areaTot : 1;
    const e0 = escalarOferta(P, of, fracSel), od = ofertaDisponible(e0.P, e0.of);
    const apl = aplicadoRiego(P, ids, sem);
    const metodos = an.map(M => {
      const ok = ids.filter(id => M.sectores[id] && M.sectores[id].ok), ss = M.D.sectores.filter(s => ok.includes(s.id));
      const res = { m: M.m, nombre: M.nombre, falta: M.falta, nSec: ok.length, nTot: ids.length, disponible: ok.length > 0, origen: ids.map(id => (M.sectores[id] || {}).origen).filter((x, i, a) => x && a.indexOf(x) === i).join(' · '), sinDatos: ids.filter(id => !ok.includes(id)).map(id => (secsAll.find(s => s.id === id) || {}).nombre) };
      if (!ok.length) return res;
      const w = ss.map(s => s.area > 0 ? s.area : 0); let W = sum(w), ww = w; if (W <= 0) { ww = ss.map(() => 1); W = ss.length; }
      const pond = f => sem.map((_, i) => sum(ss.map((s, k) => f(s.semanas[i], s) * ww[k])) / W);
      const areaM = sum(ss.map(s => s.area));
      const serie = { kc: pond(x => x.kc), eto: pond(x => x.eto), etc: pond(x => x.etc), pe: pond(x => x.pef), neta: pond(x => x.dn), bruta: pond(x => x.db), m3: sem.map((_, i) => sum(ss.map(s => s.semanas[i].m3))),
        horas: pond((x, s) => x.db / (s.pp || 1)), etapa: ss[0].semanas.map(x => x.etapa), etapaFeno: ss[0].semanas.map(x => x.etapaFeno), gdd: ss[0].semanas.map(x => x.gdd) };
      serie.activa = sem.map((_, i) => ss.some(s => s.semanas[i].kcFuente !== 'reposo'));
      serie.m3Acum = []; serie.mmAcum = []; let a = 0; serie.m3.forEach(v => { a += v; serie.m3Acum.push(a); serie.mmAcum.push(areaM > 0 ? a / (areaM * 10) : NaN); });
      const act = serie.kc.filter((_, i) => serie.activa[i]), kcs = act.length ? act : serie.kc;
      const netaM3 = sum(ss.map(s => sum(s.semanas.map(x => x.dn)) * s.area * 10));
      // cobertura con la oferta del predio repartida por superficie (con tranque, pozo y evaporación como en Agua disponible)
      const e = escalarOferta(P, of, areaTot > 0 ? areaM / areaTot : 1);
      const sim = simular(e.P, e.of, serie.m3);
      const brutaM3 = sum(serie.m3), cob = sim.cobertura;
      const hasta = apl.ultimaSem >= 0 ? apl.ultimaSem : -1;
      const demHasta = hasta >= 0 ? sum(serie.m3.slice(0, hasta + 1)) : 0, aplM3 = apl.n ? apl.total : null;
      Object.assign(res, { serie, area: areaM, kcMedio: mean(kcs), kcMax: Math.max(...serie.kc), etcMm: sum(serie.etc), peMm: sum(serie.pe), netaMm: sum(serie.neta), netaM3, brutaMm: sum(serie.bruta), brutaM3,
        eficiencia: sum(ss.map((s, k) => s.efTotal * ww[k])) / W, cobertura: cob, deficit: sim.deficit, sobrante: sim.sobrante, evapTranque: sim.evap, sim, estado: clasificarEstrategia(cob),
        aplicadoM3: aplM3, aplicadoMm: aplM3 != null && areaM > 0 ? aplM3 / (areaM * 10) : null, demandaHastaUltimoRiego: demHasta, difAplicado: aplM3 != null ? aplM3 - demHasta : null, difAplicadoPct: aplM3 != null && demHasta > 0 ? (aplM3 - demHasta) / demHasta * 100 : null,
        pp: sum(ss.map((s, k) => s.pp * ww[k])) / W, parcial: ok.length < ids.length });
      return res;
    });
    const mmSel = v => areaSel > 0 ? v / (areaSel * 10) : NaN;
    const acum = (arr, ini) => { let a = ini || 0; return arr.map(v => (a += v)); };
    const ofertaAcum = acum(od.semanal, od.volIni);
    return { ids, areaSel, areaTot, semanas: sem, metodos, apl,
      oferta: { semanal: od.semanal, canal: od.canal, pozo: od.pozo, volIni: od.volIni, total: od.total, acum: ofertaAcum, semanalMm: od.semanal.map(mmSel), acumMm: ofertaAcum.map(mmSel) },
      aplicado: { n: apl.n, semanal: apl.m3, acum: acum(apl.m3), acumMm: acum(apl.m3).map(mmSel), ultimaSem: apl.ultimaSem, ultima: apl.ultima, total: apl.total },
      n };
  }
  /**
   * Recomendación de riego para un método: reparte el recorte necesario (déficit) entre etapas, empezando por la postcosecha.
   * Devuelve % de la demanda a regar por etapa, lámina semanal y horas con el sistema de riego (precipitación del sistema).
   */
  function recomendarEstrategia(M, opts) {
    opts = opts || {};
    if (!M || !M.disponible || !M.serie) return null;
    const est = M.estado || clasificarEstrategia(M.cobertura), S = M.serie, area10 = M.area * 10;
    const etapas = ['S1', 'S2', 'S3', 'S4'].map(k => {
      const idx = S.etapa.map((e, i) => (e === 'S0' ? 'S1' : e) === k ? i : -1).filter(i => i >= 0 && S.activa[i]);
      return { e: k, nombre: ETAPAS[k], semanas: idx.length, idx, demandaMm: sum(idx.map(i => S.bruta[i])) };
    });
    const totalMm = sum(etapas.map(x => x.demandaMm));
    let faltaMm = area10 > 0 ? Math.max(0, M.deficit) / area10 : 0; const faltaIni = faltaMm;
    const recorte = {}; etapas.forEach(x => recorte[x.e] = 0);
    if (est && est.clase !== 'completo') {
      ORDEN_RECORTE.forEach(k => { const x = etapas.find(q => q.e === k); const cap = x.demandaMm * RECORTE_MAX[k]; const c = Math.min(cap, faltaMm); recorte[k] = c; faltaMm -= c; });
      if (faltaMm > 1e-9 && totalMm > 0) { // recorte adicional proporcional en todas las etapas (no alcanza con recortar solo lo no crítico)
        const rest = etapas.reduce((a, x) => a + (x.demandaMm - recorte[x.e]), 0);
        if (rest > 0) etapas.forEach(x => { recorte[x.e] += faltaMm * (x.demandaMm - recorte[x.e]) / rest; }); faltaMm = 0;
      }
    }
    const lamMax = opts.lamMax || 8;
    etapas.forEach(x => {
      x.pct = x.demandaMm > 0 ? Math.round((1 - recorte[x.e] / x.demandaMm) * 1000) / 10 : 100;
      x.reduccionPct = Math.round((100 - x.pct) * 10) / 10;
      x.laminaSemMm = x.semanas ? x.demandaMm / x.semanas * x.pct / 100 : 0;
      x.horasSem = M.pp > 0 ? x.laminaSemMm / M.pp : NaN;
      x.riegosSem = x.laminaSemMm > 0 ? clamp(Math.ceil(x.laminaSemMm / lamMax), 1, 7) : 0;
      x.horasRiego = x.riegosSem ? x.horasSem / x.riegosSem : NaN;
    });
    // semana de mayor demanda con la lámina recomendada de su etapa
    let iMax = -1; S.bruta.forEach((v, i) => { if (S.activa[i] && (iMax < 0 || v > S.bruta[iMax])) iMax = i; });
    const et = iMax >= 0 ? etapas.find(x => x.e === (S.etapa[iMax] === 'S0' ? 'S1' : S.etapa[iMax])) : null;
    const laminaPunta = iMax >= 0 && et ? S.bruta[iMax] * et.pct / 100 : NaN;
    const recTotalMm = sum(etapas.map(x => x.demandaMm * x.pct / 100));
    return { clase: est ? est.clase : null, etiqueta: est ? est.etiqueta : '', cobertura: M.cobertura, etapas, reduccionTotalPct: totalMm > 0 ? (1 - recTotalMm / totalMm) * 100 : 0, laminaPuntaMm: laminaPunta, horasPunta: M.pp > 0 ? laminaPunta / M.pp : NaN, semanaPunta: iMax, demandaMm: totalMm, recomendadoMm: recTotalMm, recorteGeneral: faltaIni > 0 && ORDEN_RECORTE.every(k => recorte[k] >= etapas.find(q => q.e === k).demandaMm * RECORTE_MAX[k] - 1e-9) };
  }
  /**
   * Método de Kc que se recomienda como referencia: NDVI si todos los sectores tienen >= nFechas imágenes en los últimos `ventana` días;
   * IAF si todos tienen mediciones de brotes; FI si todos tienen sonda con FI; si no, el tabulado (respaldo).
   */
  function metodoReferencia(P, ids, hoy, opts) {
    opts = opts || {}; const N = opts.nFechas ?? 3, vent = opts.ventana ?? 60;
    const secs = (P.sectores || []).filter(s => !ids || ids.includes(s.id)), nT = secs.length;
    const fin = P.finca && P.finca.fin, ini = P.finca && P.finca.inicio; let h = hoy || iso(Date.now()); if (fin && h > fin) h = fin; if (ini && h < ini) h = ini;
    const fechas = secs.map(s => (s.ndviSerie || []).filter(p => esNum(p.ndvi) && p.fecha <= h && diffDays(p.fecha, h) <= vent).length);
    const okN = fechas.filter(n => n >= N).length;
    if (nT && okN === nT) return { m: 'ndvi', nombre: 'NDVI', motivo: `hay ${Math.min(...fechas)} o más imágenes Sentinel-2 sin nubes en los últimos ${vent} días en ${nT === 1 ? 'el sector' : 'todos los sectores'}: es el método que mejor sigue el vigor real del viñedo.` };
    const okI = secs.filter(s => (s.iafMediciones || []).some(x => x.lbp && x.lbp.length)).length;
    const parteN = nT && okN ? ` (NDVI solo cumple en ${okN} de ${nT} sectores: faltan imágenes recientes)` : (nT ? ` (sin al menos ${N} imágenes Sentinel-2 recientes)` : '');
    if (nT && okI === nT) return { m: 'iaf', nombre: 'IAF', motivo: 'hay mediciones de largo de brote en todos los sectores y no hay suficientes imágenes Sentinel-2 recientes' + parteN + '.' };
    const okF = secs.filter(s => s.fiMensual && Object.values(s.fiMensual).some(v => +v > 0)).length;
    if (nT && okF === nT) return { m: 'fi', nombre: 'Factor de irrigación', motivo: 'hay sonda de suelo con factor de irrigación en todos los sectores' + parteN + '.' };
    return { m: 'tabla', nombre: 'Tabulado', motivo: 'es el método de respaldo, siempre disponible' + parteN + '; mide más para usar NDVI, IAF o FI.' };
  }
  /** Filas para exportar a Excel (números sin formato) */
  function filasExportDemanda(sel, selNombre) {
    const M = sel.metodos, n = v => v == null || !isFinite(v) ? '' : +(+v).toFixed(3);
    const resumen = [['Sector / finca', 'Método de Kc', 'Datos disponibles', 'Kc medio', 'Kc máx.', 'ETc (mm)', 'Lluvia efectiva (mm)', 'Demanda neta (mm)', 'Demanda neta (m³)', 'Demanda bruta (mm)', 'Demanda bruta (m³)', 'Eficiencia Ea·CU·Es', 'Cubierto por la oferta (%)', 'Déficit (m³)', 'Clasificación', 'Aplicado real (m³)', 'Demanda a la fecha del último riego (m³)', 'Aplicado − demanda (m³)']];
    M.forEach(x => resumen.push(x.disponible ? [selNombre, x.nombre, x.origen, n(x.kcMedio), n(x.kcMax), n(x.etcMm), n(x.peMm), n(x.netaMm), n(x.netaM3), n(x.brutaMm), n(x.brutaM3), n(x.eficiencia), n(x.cobertura * 100), n(x.deficit), x.estado ? x.estado.etiqueta : '', n(x.aplicadoM3), x.aplicadoM3 != null ? n(x.demandaHastaUltimoRiego) : '', n(x.difAplicado)] : [selNombre, x.nombre, 'sin datos: falta ' + x.falta, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']));
    const ok = M.filter(x => x.disponible);
    const cab = ['Semana', 'Inicio', 'Fin', 'Etapa', 'GDD acumulados', 'ETo (mm)'];
    ok.forEach(x => cab.push(`Kc ${x.nombre}`, `ETc ${x.nombre} (mm)`, `Demanda neta ${x.nombre} (mm)`, `Demanda bruta ${x.nombre} (mm)`, `Demanda bruta ${x.nombre} (m³)`, `Horas de riego ${x.nombre}`, `Demanda bruta acum. ${x.nombre} (m³)`));
    cab.push('Oferta semanal (m³)', 'Oferta acumulada (m³)', 'Aplicado real (m³)', 'Aplicado acumulado (m³)');
    const serie = [cab];
    sel.semanas.forEach((w, i) => { const f = ok.length ? ok[0].serie : null; const r = [w.label, w.inicio, w.fin, f ? f.etapaFeno[i] : '', f ? n(f.gdd[i]) : '', f ? n(f.eto[i]) : '']; ok.forEach(x => r.push(n(x.serie.kc[i]), n(x.serie.etc[i]), n(x.serie.neta[i]), n(x.serie.bruta[i]), n(x.serie.m3[i]), n(x.serie.horas[i]), n(x.serie.m3Acum[i]))); r.push(n(sel.oferta.semanal[i]), n(sel.oferta.acum[i]), sel.aplicado.n ? n(sel.aplicado.semanal[i]) : '', sel.aplicado.n ? n(sel.aplicado.acum[i]) : ''); serie.push(r); });
    return { 'Resumen por método': resumen, 'Serie semanal': serie };
  }

  /* ---------------------------------------------------------------
     v2.35 · Balance diario de la planilla (criterio del usuario) — vive aquí para que lo usen E.programa y el módulo de riego (riego233.js)
     SEMANA = INT((n.º de día de la temporada − 1)/7) + 1, contando desde el inicio de temporada configurado (semana 1 = días 1–7, semana 2 = días 8–14…)
     --------------------------------------------------------------- */
  const r15 = x => +x.toPrecision(15);
  /** Umbral de la planilla en el día i: máx. ETc de los días de la misma semana desde k días antes */
  function umbralResto(dias, i, k) { let m = -Infinity; for (let j = Math.max(0, i - k); j < dias.length; j++) { if (dias[j].sem === dias[i].sem && dias[j].etc > m) m = dias[j].etc; } return m; }
  const EPS_EMPATE = 1e-9;
  const CRITERIOS = { semanal: 'Planilla · semana completa (dinámico)', planilla: 'Planilla exacta (ventana del Excel, para validar)', mad: 'Agotamiento permitido (MAD)' };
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
      const offs = idx.map((g, j) => out[g].riego ? j : -1).filter(j => j >= 0), fe = frecuenciaEntera({ riegos: nR, dias: idx.length, offsets: offs, inicio: dias[idx[0]].fecha });
      return { sem: s, dias: idx.length, riegos: nR, frec: fe, frecuencia: nR ? idx.length / nR : null, etcMax, etcSem: etcSem[s], umbral: crit === 'semanal' ? f * etcMax : crit === 'planilla' ? etcMax : o.umbral ?? null, tiempo };
    });
    return { dias: out, semanas: sems, intervalos: gaps };
  }
  /* ---------------------------------------------------------------
     Programa de riego: tiempos y frecuencias por sector y semana
     --------------------------------------------------------------- */
  /** v2.35 · Criterios para fijar la frecuencia de riego del Programa. 'etcmax' (por defecto) = criterio de la planilla del usuario */
  const MODOS_FRECUENCIA = { etcmax: 'ETc máxima semanal (planilla, dinámico)', suelo: 'Balance de suelo con agotamiento permitido (MAD)', lamina: 'Lámina máxima por riego' };
  const MODO_FREC_DEF = 'etcmax';
  /** v2.39 · Tiempo mínimo por riego (h): sin valor = 1 h; 0 o vacío = apagado */
  function tiempoMinRiego(pr) { const v = pr ? pr.tiempoMinRiego : undefined; if (v == null) return 1; const x = +v; return x > 0 && isFinite(x) ? x : 0; }
  /** Elige n días de entre los de la tesis (o los reparte si faltan) lo más parejos posible dentro de la semana */
  function elegirDias(offs, n, dias) {
    const o = (offs || []).slice().sort((a, b) => a - b);
    if (o.length < n) return repartirRiegos(n, dias);
    if (o.length === n) return o;
    let mejor = null, mejorC = Infinity;
    const rec = (i, sel) => {
      if (sel.length === n) { const c = intervalosEnteros(sel, dias).reduce((s, g) => s + (g - dias / n) ** 2, 0); if (c < mejorC - 1e-9) { mejorC = c; mejor = sel.slice(); } return; }
      if (o.length - i < n - sel.length) return;
      sel.push(o[i]); rec(i + 1, sel); sel.pop(); rec(i + 1, sel);
    };
    rec(0, []); return mejor || repartirRiegos(n, dias);
  }
  /** Plan práctico de una semana: mismas horas de agua, menos riegos y más largos si el riego de la tesis es más corto que tMin. null si no hace falta */
  function practicoDe(x, tMin, diasSem) {
    if (!(tMin > 0) || !x || !(x.riegos > 0) || !(x.tRiego > 0) || x.tRiego >= tMin - 1e-9) return null;
    const dias = Math.max(1, Math.round(diasSem || (x.frec && x.frec.dias) || 7)), H = x.riegos * x.tRiego;
    const n = Math.max(1, Math.floor(H / tMin + 1e-9)), offsets = elegirDias(x.frec && x.frec.offsets, n, dias);
    return { riegos: n, tRiego: H / n, horas: H, frec: frecuenciaEntera({ riegos: n, dias, offsets }), corto: H < tMin - 1e-9, tMin };
  }
  /**
   * v2.39 · Verificación del suelo con el agua aplicada (solo lectura; no cambia el plan).
   * Por sector y día: Hw = mín(CC, Hw − ETc + agua aplicada), con CC = CC/100·Da·prof (igual que el balance de la planilla), ETc = la diaria del balance (etcAj)
   * y agua aplicada = tiempo · PP · Ea · CU · Es en los días de riego del plan que seguirá el productor (ajuste de la semana > práctico > tesis).
   * Umbral de estrés: el agotamiento permitido (MAD) si el sector o la finca lo definen (CC − (CC − PMP)·MAD); si no, 50 % de CC.
   */
  function verificarSuelo(P, R) {
    if (!R || !R.dem || !R.prog) return { sectores: [] };
    const aj = (P && P.programa && P.programa.ajustes) || {}, cfg = (P && P.demanda) || {};
    const sectores = R.dem.sectores.map((d, k) => {
      const ps = R.prog[k], su = d.suelo, sec = ((P && P.sectores) || []).find(x => x.id === d.id) || {}, cc = su.ccPerfil;
      const madDef = posNum(sec.suelo && sec.suelo.mad) || posNum(cfg.sueloDef && cfg.sueloDef.mad);
      const umbral = madDef ? su.nap : 0.5 * cc, fuente = madDef ? 'agotamiento permitido (MAD ' + String(Math.round(su.mad * 100) / 100).replace('.', ',') + ')' : '50 % de la capacidad de campo';
      const ef = d.efTotal || 1, pp = d.pp || 0, ini = R.semanas[0].inicio;
      // v2.40 · misma regla del criterio de la tesis: cada riego deja el suelo en capacidad de campo. Si el plan aplica menos agua que el criterio
      // completo (recorte por falta de agua o ajuste del productor), ese riego repone solo esa fracción de lo que falta para llegar a CC.
      const riegoDia = {}; // día → fracción de reposición (0–1)
      R.semanas.forEach((w, i) => {
        const x = ps.semanas[i], a = aj[d.id + '|' + i]; if (!x) return;
        let offs, hAplic;
        if (a && isFinite(+a.riegos) && isFinite(+a.tRiego)) { offs = frecuenciaPlan(x, w.inicio, a).offsets; hAplic = +a.riegos * +a.tRiego; }
        else if (x.practico) { offs = x.practico.frec.offsets; hAplic = x.horas; }
        else { offs = x.frec ? x.frec.offsets : []; hAplic = x.horas; }
        const hComp = x.tCompleto > 0 && x.riegos > 0 ? x.riegos * x.tCompleto : (x.recorte > 0 ? x.horas / x.recorte : x.horas);
        const fr = hComp > 0 ? Math.max(0, Math.min(1, hAplic / hComp)) : (hAplic > 0 ? 1 : 0);
        (offs || []).forEach(o => { riegoDia[addDays(w.inicio, o)] = fr; });
      });
      let hw = cc, min = Infinity, fMin = null, bajo = 0, n = 0; const semanal = [];
      const piso = posNum(su.pmpPerfil) ? Math.min(+su.pmpPerfil, cc) : 0; let enPmp = 0, noCub = 0;
      d.dias.forEach((dia, j) => {
        if (j === 0 || dia.gdd === 0 || dia.etapaFeno === 'Dormancia') hw = cc;
        else {
          // v2.39 · el suelo no baja del punto de marchitez del perfil: lo que falta se cuenta como «ETc no cubierta»
          const h0 = hw - dia.etcAj, fr = riegoDia[dia.fecha], h = fr != null ? h0 + fr * Math.max(0, cc - h0) : h0;
          if (h < piso) { noCub += piso - h; enPmp++; hw = piso; } else hw = h;
          n++; if (hw < min) { min = hw; fMin = dia.fecha; } if (hw < umbral - 1e-9) bajo++;
        }
        const wi = Math.floor(diffDays(ini, dia.fecha) / 7), w = R.semanas[wi];
        if (w && dia.fecha === w.fin) semanal.push({ i: wi, fecha: dia.fecha, hw });
      });
      if (!isFinite(min)) min = cc;
      return { id: d.id, nombre: d.nombre, cc, umbral, umbralFuente: fuente, usaMad: !!madDef, hwMin: min, hwMinPct: cc > 0 ? min / cc * 100 : 0, fechaMin: fMin, diasBajo: bajo, dias: n, semanal, pmp: piso, diasPmp: enPmp, etcNoCubierta: noCub };
    });
    return { sectores };
  }
  function programa(P, demRes, factores, factoresSem) {
    const pr = P.programa || {};
    return demRes.sectores.map((s, k) => {
      const sec = (P.sectores || []).find(x => x.id === s.id) || {};
      const pp = ppSistema(sec);
      // lámina por riego: sonda (NLL − PR) > suelo (umbral de la planilla) > valor general
      const modo = MODOS_FRECUENCIA[pr.modoFrecuencia] ? pr.modoFrecuencia : MODO_FREC_DEF;
      const lamMax = +sec.lamMaxRiego || (modo === 'suelo' && s.suelo ? s.suelo.umbral / (s.efTotal || 1) : 0) || +pr.lamMaxRiego || 8;
      const maxR = +pr.maxRiegosSemana || 7, minR = +pr.minRiegosSemana || 1;
      const sem = s.semanas.map((w, i) => {
        const f = factoresSem ? factoresSem[k][i] : (factores ? factores[k] : 1);
        const db = w.db * f;
        if (db < 0.05) return { db: 0, m3: 0, horas: 0, riegos: 0, tRiego: 0, intervalo: null, frec: frecuenciaEntera({ riegos: 0, dias: w.diasSem || 7 }) };
        if (modo === 'etcmax') {
          // v2.35 · «ETc máxima semanal» (planilla): n.º de riegos, días de riego y tiempo por riego salen del balance diario de la semana
          // (déficit acumulado ≥ f · ETc máx. de los 7 días). Horas = n · tiempo; lámina = n · tiempo · PP. Si el plan optimizado recorta el agua (f < 1),
          // se recorta el TIEMPO de cada riego y se mantienen los días de riego. Riegos mín./máx. por semana: si se corrige n, los días se reparten enteros.
          const n0 = w.riegos233 || 0, n = clamp(n0, minR, maxR), t0 = w.tiempo233 > 0 ? w.tiempo233 : (n ? (w.etcMax233 || 0) / (pp * (s.efTotal || 1)) : 0), fr = Math.min(1, Math.max(0, f)), tRiego = t0 * fr, horas = n * tRiego;
          const lamina = horas * pp, frec = frecuenciaEntera({ riegos: n, dias: w.diasSem || 7, offsets: n === n0 ? w.offsets233 : null });
          return { db: lamina, m3: lamina * s.area * 10, horas, riegos: n, tRiego, intervalo: n ? 7 / n : null, frec, dbDemanda: w.db, m3Demanda: w.db * s.area * 10, tCompleto: t0, etcMaxDia: w.etcMax233 || 0, recorte: fr < 1 - 1e-9 ? fr : 1 };
        }
        let n = (modo === 'suelo' && !+sec.lamMaxRiego && w.riegosSuelo > 0) ? w.riegosSuelo : Math.ceil(db / lamMax);
        n = clamp(n, minR, maxR);
        const horas = db / pp;
        // v2.34.1: si el plan usa los riegos del balance diario, se usan sus días reales; si no (lámina máxima, recorte), se reparten en días enteros
        const frec = frecuenciaEntera({ riegos: n, dias: w.diasSem || 7, offsets: n === w.riegosSuelo ? w.offsetsRiego : null });
        return { db, m3: db * s.area * 10, horas, riegos: n, tRiego: horas / n, intervalo: 7 / n, frec };
      });
      // v2.39 · capa práctica opcional (no cambia el plan de la tesis): riegos muy cortos se juntan en menos riegos más largos con la misma agua
      const tMin = tiempoMinRiego(pr);
      sem.forEach((x, i) => { x.practico = practicoDe(x, tMin, s.semanas[i] && s.semanas[i].diasSem); });
      const totalM3 = sum(sem.map(w => w.m3));
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, area: s.area, pp, lamMax, semanas: sem, totalHoras: sum(sem.map(w => w.horas)), totalM3, factor: s.totalM3 > 0 ? totalM3 / s.totalM3 : 1 };
    });
  }
  /* ---------------------------------------------------------------
     v2.34.1 · Frecuencia de riego en DÍAS ENTEROS
     La planilla da la frecuencia como promedio (días de la semana ÷ riegos, p. ej. 1,8). En el campo se riega en días enteros:
     n.º de riegos (entero) + intervalos enteros entre riegos. Los intervalos son circulares: el último llega al primer riego de la
     semana siguiente, así que SUMAN los días de la semana (7). Principal = intervalo más frecuente (si empatan, el mayor).
     --------------------------------------------------------------- */
  const DIAS_SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const NUM_PAL = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete'];
  const diaSemana = isoStr => DIAS_SEM[new Date(ms(isoStr)).getUTCDay()];
  /** Intervalos enteros (días) entre riegos consecutivos de una semana, cerrando el ciclo: su suma = días de la semana */
  function intervalosEnteros(offsets, dias) {
    dias = dias || 7; const o = (offsets || []).slice().sort((a, b) => a - b); if (!o.length) return [];
    if (o.length === 1) return [dias];
    const g = []; for (let i = 0; i < o.length - 1; i++) g.push(o[i + 1] - o[i]); g.push(dias - (o[o.length - 1] - o[0])); return g;
  }
  /** Reparte n riegos en días enteros de la semana (0 = primer día): día i = ⌊i·días/n⌋. Se usa cuando no hay calendario diario (lámina máxima, ajuste manual) */
  function repartirRiegos(n, dias) {
    dias = dias || 7; n = Math.min(Math.max(0, Math.round(+n || 0)), dias); const o = []; for (let i = 0; i < n; i++) o.push(Math.floor(i * dias / n)); return o;
  }
  const fnum1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
  /** o: { riegos, dias (7), offsets (días 0..6 con riego, si hay calendario), inicio (fecha ISO del primer día) } */
  function frecuenciaEntera(o) {
    o = o || {}; const dias = Math.max(1, Math.round(o.dias || 7));
    const offsets = Array.isArray(o.offsets) && o.offsets.length ? o.offsets.slice().sort((a, b) => a - b) : repartirRiegos(o.riegos, dias);
    const n = offsets.length, intervalos = intervalosEnteros(offsets, dias), cnt = {}; intervalos.forEach(g => { cnt[g] = (cnt[g] || 0) + 1; });
    const ks = Object.keys(cnt).map(Number).sort((a, b) => cnt[b] - cnt[a] || b - a), principal = n ? ks[0] : null;
    const excepciones = ks.slice(1).map(d => ({ d, c: cnt[d] })).sort((a, b) => a.d - b.d);
    const dd = d => d + (d === 1 ? ' día' : ' días'), pal = c => c === 1 ? 'uno' : (NUM_PAL[c] || String(c));
    const exTxt = excepciones.map(x => `${pal(x.c)} cada ${dd(x.d)}`).join('; ');
    const cada = n ? 'cada ' + dd(principal) + (exTxt ? ' (' + exTxt + ')' : '') : 'sin riego';
    const fechas = o.inicio ? offsets.map(k => addDays(o.inicio, k)) : [], diasTxt = o.inicio ? fechas.map(diaSemana).join(', ') : '';
    const diasFechas = fechas.map(f => diaSemana(f) + ' ' + fmtCorta(f)).join(', ');
    return { riegos: n, dias, offsets, intervalos, principal, excepciones, exTxt, promedio: n ? dias / n : null, cada, texto: n ? `${n} riego${n === 1 ? '' : 's'} · ${cada}` : 'sin riego', diasTxt, diasFechas, fechas };
  }
  /** Frecuencia entera de una semana del plan (x = semana de programa()), con fechas; si el productor ajustó los riegos (aj.riegos distinto del plan) se reparten en días enteros */
  function frecuenciaPlan(x, inicio, aj) {
    const f = x && x.frec, dias = f ? f.dias : 7, n = aj && isFinite(+aj.riegos) ? Math.round(+aj.riegos) : (x ? x.riegos : 0);
    return frecuenciaEntera({ riegos: n, dias, offsets: f && n === f.riegos ? f.offsets : null, inicio });
  }
  /** Frecuencia por etapa (días/riegos): el promedio se redondea al entero más cercano (mínimo 1) para mostrarlo */
  const frecuenciaEtapaEntera = prom => prom ? Math.max(1, Math.round(prom)) : null;
  const NOTA_FRECUENCIA = 'La planilla calcula la frecuencia como promedio (días de la semana ÷ riegos), por eso puede dar 1,8 días. En el campo se riega en días enteros: se muestran los riegos de la semana, el intervalo entero entre ellos y los días en que se riega.';
  /** HTML de la frecuencia entera para tablas y tarjetas. opt.sinN: sin «N riegos ·» (cuando el N.º ya tiene su columna); opt.sinProm: sin el promedio */
  function frecuenciaHtml(f, opt) {
    opt = opt || {}; if (!f || !f.riegos) return '<span class="muted">Sin riego</span>';
    return `<span class="frec-box"><span class="frec-ent">${opt.sinN ? '' : `<b>${f.riegos} riego${f.riegos === 1 ? '' : 's'}</b> · `}${opt.sinN ? 'Cada' : 'cada'} <b>${f.principal} ${f.principal === 1 ? 'día' : 'días'}</b>${f.exTxt ? ` <small class="frec-exc">(${f.exTxt})</small>` : ''}</span>` +
      (f.diasTxt ? `<small class="frec-dias">${f.diasTxt.charAt(0).toUpperCase() + f.diasTxt.slice(1)}</small>` : '') + (opt.sinProm ? '' : `<small class="frec-prom" title="Promedio de la planilla: días de la semana ÷ riegos">Promedio ${fnum1(f.promedio)} d</small>`) + '</span>';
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
  /**
   * Silueta (distancia euclídea) de un agrupamiento multivariable. Exacta si n ≤ maxN; si no, muestra ESTRATIFICADA por grupo (proporcional,
   * al menos 2 puntos por grupo, semilla fija) de maxN puntos. Grupo de un solo punto → s = 0 (Rousseeuw).
   */
  function silhouette(X, labels, maxN) {
    let idx = X.map((_, i) => i);
    const k = Math.max(...labels) + 1; if (!(k >= 2)) return 0;
    if (maxN && X.length > maxN) {
      const R = rng(7), por = Array.from({ length: k }, () => []); idx.forEach(i => por[labels[i]].push(i));
      idx = []; por.forEach(g => { if (!g.length) return; const q = Math.min(g.length, Math.max(2, Math.round(maxN * g.length / X.length))); g.map(i => [R(), i]).sort((a, b) => a[0] - b[0]).slice(0, q).forEach(p => idx.push(p[1])); });
    }
    let tot = 0, c = 0;
    for (const i of idx) {
      const dsum = new Array(k).fill(0), cnt = new Array(k).fill(0);
      for (const j of idx) { if (i === j) continue; dsum[labels[j]] += Math.sqrt(d2(X[i], X[j])); cnt[labels[j]]++; }
      const li = labels[i]; c++; if (!cnt[li]) continue; // grupo de un punto: s = 0
      const a = dsum[li] / cnt[li]; let b = Infinity;
      for (let j = 0; j < k; j++) if (j !== li && cnt[j]) b = Math.min(b, dsum[j] / cnt[j]);
      const mx = Math.max(a, b); if (mx > 1e-15 && isFinite(b)) tot += (b - a) / mx;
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
    const nTot = x.length;
    // valores distintos con su multiplicidad: los empates NUNCA se separan en grupos distintos (y el DP es más rápido)
    const u = [], w = [], ini0 = [];
    for (let i = 0; i < nTot; i++) { if (i && x[i] === x[i - 1]) w[w.length - 1]++; else { u.push(x[i]); w.push(1); ini0.push(i); } }
    const n = u.length; kMax = Math.max(1, Math.min(kMax, n));
    const c0 = n ? u[n >> 1] : 0, Wp = new Float64Array(n + 1), S = new Float64Array(n + 1), Q = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { const v = u[i] - c0; Wp[i + 1] = Wp[i] + w[i]; S[i + 1] = S[i] + w[i] * v; Q[i + 1] = Q[i] + w[i] * v * v; }
    const cost = (j, i) => { const m = Wp[i] - Wp[j], s = S[i] - S[j]; return Q[i] - Q[j] - s * s / m; }; // SSE de u[j..i-1] con pesos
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
      n: nTot, distintos: n, sse: D.map(r => r ? Math.max(0, r[n]) : null),
      cortes(k) { const ini = new Array(k); let i = n; for (let m = k; m >= 1; m--) { const j = m === 1 ? 0 : B[m][i]; ini[m - 1] = ini0[j]; i = j; } return ini; }
    };
  }
  /**
   * Silueta EXACTA 1D (distancia absoluta) de todos los puntos, sin muestreo: por grupo se guardan los valores ordenados y sus sumas
   * prefijas, y para cada punto la suma de distancias a un grupo sale en O(1) con un puntero que avanza (O(n·k) tras ordenar).
   * Rousseeuw (1987): un grupo de un solo punto aporta s = 0 (y cuenta en el promedio); si a = b = 0 (valores idénticos) s = 0;
   * los puntos con valor no finito o etiqueta inválida se ignoran. labels: 0..k-1 por valor. Devuelve la silueta media (0 si hay < 2 grupos).
   */
  function silueta1D(vals, labels) {
    const idx = []; for (let i = 0; i < vals.length; i++) if (isFinite(vals[i]) && labels[i] >= 0 && isFinite(labels[i])) idx.push(i);
    const n = idx.length; let k = 0; for (const i of idx) if (labels[i] + 1 > k) k = labels[i] + 1;
    if (k < 2 || n < 2) return 0;
    let mu = 0; for (const i of idx) mu += vals[i]; mu /= n; // centrado: evita cancelación numérica en las sumas prefijas
    const ord = idx.sort((a, b) => vals[a] - vals[b] || a - b);
    const arr = Array.from({ length: k }, () => []);
    ord.forEach(i => arr[labels[i]].push(vals[i] - mu));
    const pre = arr.map(a => { const p = new Float64Array(a.length + 1); a.forEach((v, i) => p[i + 1] = p[i] + v); return p; }), ptr = new Int32Array(k);
    let tot = 0;
    for (const i of ord) {
      const x = vals[i] - mu, li = labels[i]; let a = 0, b = Infinity;
      for (let c = 0; c < k; c++) {
        const A = arr[c], m = A.length; if (!m) continue;
        while (ptr[c] < m && A[ptr[c]] <= x) ptr[c]++;
        const p = ptr[c], d = x * p - pre[c][p] + (pre[c][m] - pre[c][p]) - x * (m - p);
        if (c === li) a = m > 1 ? d / (m - 1) : NaN; else b = Math.min(b, d / m);
      }
      if (isNaN(a)) continue; // grupo de un punto: s = 0
      const mx = Math.max(a, b); tot += mx > 1e-15 && isFinite(b) ? (b - a) / mx : 0;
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
    opts = opts || {};
    if (X.some(r => r.some(v => !isFinite(v)))) { // filas con NaN/∞: se agrupa el resto y esas filas quedan con etiqueta -1
      const bien = []; X.forEach((r, i) => { if (r.every(v => isFinite(v))) bien.push(i); });
      const sub = clusterAuto(bien.map(i => X[i]), Object.assign({}, opts, { valsOrig: opts.valsOrig && bien.map(i => opts.valsOrig[i]), ordenVals: opts.ordenVals && bien.map(i => opts.ordenVals[i]) }));
      const labels = new Array(X.length).fill(-1); bien.forEach((i, j) => labels[i] = sub.labels[j]); return Object.assign(sub, { labels });
    }
    const n = X.length, pixelHa = opts.pixelHa ?? 0.01, dim = n ? X[0].length : 1, oneD = dim === 1 && !opts.estandarizar;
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
    const ord0 = opts.ordenVals || X.map(x => x[0]), lab0 = etiq[k], medias = Array.from({ length: k }, (_, j) => { let s = 0, c = 0; for (let i = 0; i < n; i++) if (lab0[i] === j) { s += ord0[i]; c++; } return s / c; });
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
     Paletas de color (CEM) y utilidades para mapas "por clases"
     --------------------------------------------------------------- */
  const hexA = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
  const PALETAS = {
    espectral: { nombre: 'Espectral (azul→rojo)', stops: ['#2b83ba', '#74add1', '#abdda4', '#ffffbf', '#fdae61', '#d7191c'] },
    viridis: { nombre: 'Viridis', stops: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'] },
    suelo: { nombre: 'Suelo (amarillo→café)', stops: ['#ffe28c', '#f5a046', '#c85a28', '#692616'] },
    grises: { nombre: 'Grises', stops: ['#f2f2f2', '#9a9a9a', '#1a1a1a'] }
  };
  /** Color [r,g,b] de la paleta (nombre) para t en [0,1], interpolación continua entre las paradas equidistantes */
  function colorPaleta(t, nombre) {
    const P = PALETAS[nombre] || PALETAS.espectral, st = P.stops, n = st.length - 1;
    t = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
    const x = t * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, a = P.rgb ? P.rgb[i] : hexA(st[i]), b = P.rgb ? P.rgb[i + 1] : hexA(st[i + 1]);
    return a.map((v, q) => Math.round(v + (b[q] - v) * f));
  }
  /** Cantidad de clases (valores de la leyenda) realmente presentes en un sector: valores de la capa que coinciden con alguno de los valores de clase y cubren al menos minFrac de las celdas */
  function clasesPresentes(vals, clases, minFrac) {
    const v = vals.filter(x => x != null && isFinite(x)); if (!v.length) return 0;
    const cl = [...new Set(clases.filter(x => x != null && isFinite(x)).map(x => +(+x).toFixed(3)))], cnt = new Map(cl.map(c => [c, 0]));
    v.forEach(x => { const r = +(+x).toFixed(3); if (cnt.has(r)) cnt.set(r, cnt.get(r) + 1); });
    return cl.filter(c => cnt.get(c) / v.length >= (minFrac ?? 0.01)).length;
  }
  /** k máximo de un sector de una capa "por clases": mín(kMax, clases presentes − 1), al menos 1 (1 = sector de una sola zona) */
  const kMaxClases = (nClases, kMax) => Math.max(1, Math.min(kMax || 8, nClases - 1));

  /**
   * Agrupa sectores de riego por variedad, vigor, suelo (CEM) y heterogeneidad interna.
   * sectores: [{id, nombre, variedad, ha, vigor, suelo, cv, kc}] (valores numéricos o null).
   * o.vars: subconjunto de ['vigor','suelo','cv'] · o.variedad: 'no' | 'peso' (one-hot × o.peso) | 'dentro' (nunca mezcla variedades) · o.kMax (8) · o.kFijo (manual, opcional).
   * Variables numéricas estandarizadas (z). k-means++ (10 reinicios, semilla fija) y k = 2..min(kMax, n−1) elegido por silueta exacta;
   * con una sola variable numérica y sin variedad, k-medias 1D óptimo (Ckmeans) con silueta exacta.
   */
  function agruparSectores(secs, o) {
    o = o || {};
    const vars = (o.vars || []).filter(v => ['vigor', 'suelo', 'cv'].includes(v)), mv = o.variedad || 'no', peso = o.peso ?? 1;
    const excl = [], v = [];
    if (!vars.length && mv === 'no') return { ok: false, msg: 'Elige al menos una variable (variedad, vigor, suelo o heterogeneidad).', excluidos: [] };
    secs.forEach(s => {
      const falta = vars.filter(q => !esNum(s[q])), sinVar = false; // sin variedad = una categoría más
      if (falta.length || sinVar) excl.push({ id: s.id, nombre: s.nombre, motivo: 'sin ' + (falta.map(q => ({ vigor: 'vigor', suelo: 'CEM', cv: 'CV' }[q])).concat(sinVar ? ['variedad'] : [])).join(' ni ') }); else v.push(s);
    });
    const n = v.length;
    if (n < 3) return { ok: false, msg: `Se necesitan al menos 3 sectores con datos de todas las variables elegidas (hay ${n}).`, excluidos: excl };
    const kMax = Math.max(2, Math.min(o.kMax || 8, n - 1)), cats = [...new Set(v.map(s => s.variedad || ''))].sort();
    const col = q => v.map(s => +s[q]), Zn = vars.map(q => { const c = col(q), m = mean(c), d = sd(c); return c.map(x => d > 1e-12 ? (x - m) / d : 0); });
    const filaNum = i => Zn.map(c => c[i]);
    const cats1h = mv === 'peso' && cats.length > 1 ? cats : [];
    const Z = v.map((s, i) => filaNum(i).concat(cats1h.map(c => (s.variedad || '') === c ? peso : 0)));
    const dist = (a, b) => Math.sqrt(a.reduce((t, x, q) => t + (x - b[q]) ** 2, 0));
    let labels = new Array(n).fill(0), silScores = [], k = 1, kAuto = 1, metodo = '', silueta = null, porVariedad = null;
    const todosIguales = Z.every(r => dist(r, Z[0]) < 1e-9);
    const elegir = (X, kmx, kFijo, uno) => { // devuelve {labels, k, kAuto, scores, sil}
      const nn = X.length; kmx = Math.min(kmx, nn - 1);
      if (nn < 3 || kmx < 2 || X.every(r => dist(r, X[0]) < 1e-9)) return { labels: new Array(nn).fill(0), k: 1, kAuto: 1, scores: [], sil: null };
      const sc = [], et = {};
      if (uno) {
        const c = clusterAuto(X.map(r => [r[0]]), { kMax: kmx, minFrac: 0, minHa: 0, pixelHa: 1 });
        c.silScores.forEach(q => { sc.push({ k: q.k, s: q.s }); });
        // etiquetas por k: se recalculan con ckmeans para poder fijar k a mano
        const xs = X.map((r, i) => [r[0], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), ck = ckmeans1d(Float64Array.from(xs, q => q[0]), kmx);
        sc.forEach(q => { const ini = ck.cortes(q.k), lab = new Array(nn); ini.forEach((j, c2) => { const fin = c2 + 1 < q.k ? ini[c2 + 1] : nn; for (let t = j; t < fin; t++) lab[xs[t][1]] = c2; }); et[q.k] = lab; });
      } else {
        for (let kk = 2; kk <= kmx; kk++) {
          const km = kmeans(X, kk, { seed: 11 + kk, reps: 10 }), cnt = new Array(kk).fill(0); km.labels.forEach(l => cnt[l]++);
          if (cnt.some(c => c === 0)) continue; sc.push({ k: kk, s: silhouette(X, km.labels) }); et[kk] = km.labels;
        }
      }
      if (!sc.length) return { labels: new Array(nn).fill(0), k: 1, kAuto: 1, scores: [], sil: null };
      const best = sc.reduce((b, q) => !b || q.s > b.s + 1e-12 ? q : b, null), kA = best.k, kk = kFijo && et[kFijo] ? kFijo : kA;
      return { labels: et[kk], k: kk, kAuto: kA, scores: sc, sil: sc.find(q => q.k === kk).s };
    };
    if (todosIguales) { metodo = 'sin diferencias'; }
    else if (mv === 'dentro') {
      metodo = 'k-means dentro de cada variedad'; let nx = 0; porVariedad = []; labels = new Array(n).fill(0);
      cats.forEach(c => {
        const idx = v.map((s, i) => i).filter(i => (v[i].variedad || '') === c), X = idx.map(i => filaNum(i));
        const r = vars.length ? elegir(X, Math.min(kMax, idx.length - 1), null, vars.length === 1) : { labels: idx.map(() => 0), k: 1, scores: [], sil: null };
        if (r.sil != null && r.sil < 0.25) { r.labels = idx.map(() => 0); r.k = 1; r.sinEstructura = true; } // silueta < 0,25: sin estructura clara dentro de la variedad, un solo grupo
        idx.forEach((i, j) => labels[i] = nx + r.labels[j]); porVariedad.push({ variedad: c || '(sin variedad)', n: idx.length, k: r.k, silueta: r.sil, silScores: r.scores, sinEstructura: !!r.sinEstructura }); nx += r.k;
      });
      k = nx; kAuto = nx;
      silueta = null; // la silueta se informa por variedad
    } else {
      const uno = vars.length === 1 && !cats1h.length; metodo = uno ? 'Ckmeans 1D (óptimo exacto)' : 'k-means++ (10 reinicios)';
      const r = elegir(Z, kMax, o.kFijo, uno); labels = r.labels; k = r.k; kAuto = r.kAuto; silScores = r.scores; silueta = r.sil;
    }
    // grupos ordenados por el primer criterio numérico (o por variedad si solo hay variedad); G1 = el menor
    const ids = [...new Set(labels)], clave = g => { const ii = v.map((s, i) => i).filter(i => labels[i] === g); return vars.length ? mean(ii.map(i => +v[i][vars[0]])) : (ii.length ? cats.indexOf(v[ii[0]].variedad || '') + ii[0] * 1e-6 : 0); };
    const orden = ids.sort((a, b) => clave(a) - clave(b) || a - b), nuevo = new Map(orden.map((g, i) => [g, i + 1]));
    const pm = (ii, q) => { const w = ii.filter(i => esNum(v[i][q])); const ha = w.map(i => +v[i].ha || 1); return w.length ? sum(w.map((i, j) => +v[i][q] * ha[j])) / sum(ha) : null; };
    const grupos = orden.map(g => {
      const ii = v.map((s, i) => i).filter(i => labels[i] === g), vh = new Map(); ii.forEach(i => vh.set(v[i].variedad || '(sin variedad)', (vh.get(v[i].variedad || '(sin variedad)') || 0) + (+v[i].ha || 0)));
      return { id: nuevo.get(g), etiqueta: 'G' + nuevo.get(g), sectores: ii.map(i => v[i].id), nombres: ii.map(i => v[i].nombre), ha: +sum(ii.map(i => +v[i].ha || 0)).toFixed(2), variedades: [...vh.keys()], vigor: pm(ii, 'vigor'), suelo: pm(ii, 'suelo'), cv: pm(ii, 'cv'), kc: pm(ii, 'kc') };
    });
    return { ok: true, k: grupos.length, kAuto, silueta, silScores, grupos, asignacion: v.map((s, i) => ({ id: s.id, grupo: nuevo.get(labels[i]) })), excluidos: excl, vars, variedad: mv, metodo, homogeneo: grupos.length === 1, porVariedad, n, manual: !!(o.kFijo && o.kFijo === k && k !== kAuto) };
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
    const m = mean(d), s = sd(d); if (s === 0) return { t: Infinity, gl: n - 1, p: 0, mediaDif: m, sdDif: 0, n, d: m === 0 ? 0 : Math.sign(m) * Infinity };
    const t = m / (s / Math.sqrt(n)), gl = n - 1;
    const p = ibeta(gl / (gl + t * t), gl / 2, 0.5);
    return { t, gl, p, mediaDif: m, sdDif: s, n, d: m / s }; // d = d de Cohen para muestras pareadas (dz = media de las diferencias / DE de las diferencias)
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
    // v2.22: finca nueva sin oferta ingresada → solo se pide ingresarla (las recomendaciones de riego no se tocan)
    if (R.sim && !(R.sim.canal > 0) && !(R.sim.pozo > 0) && !((P.oferta.tranque || {}).activo && +P.oferta.tranque.volIni > 0)) return [{ tipo: 'info', titulo: 'Falta ingresar tu agua disponible', texto: 'Indica tus acciones de agua, desmarque, pozo y tranque en «Agua disponible». Hasta entonces no se calcula si el agua alcanza.' }];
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
    if (calActivo(P.oferta) && R.sim.calendario && R.sim.canal > 0 && R.sim.perdidaTurno > 0.05 * R.sim.canal) out.push({ tipo: 'idea', titulo: 'Agua de canal que se pierde en los turnos', texto: `Con el calendario de turnos, ~${(R.sim.perdidaTurno / R.sim.canal * 100).toFixed(0)}% del agua de canal (${fmt(R.sim.perdidaTurno)} m³) llega cuando no se puede regar ni guardar y se pierde por rebalse. Conviene más capacidad de tranque, más caudal de cabezal o regar directo durante todo el turno.` });
    if ((P.demanda.cu ?? 0.9) < 0.8) out.push({ tipo: 'alerta', titulo: 'Uniformidad baja', texto: `Un CU de ${((P.demanda.cu) * 100).toFixed(0)}% obliga a regar más. Limpieza de goteros y revisión de presiones pueden subirlo a 85–90%.` });
    const sobre = (R.capacidad || []).filter(c => !c.ok).length;
    if (sobre) out.push({ tipo: 'alerta', titulo: 'Capacidad del cabezal', texto: `En ${sobre} semana(s) las horas de riego necesarias superan las disponibles. Aumenta sectores simultáneos u horas de operación, o adelanta riegos.` });
    try {
      if (turnosActivo(P) && R.prog && R.prog.length && R.semanas) {
        let nSem = 0, nConf = 0; R.semanas.forEach((w, i) => { const t = turnos(P, R.prog, i, { inicio: w.inicio }); if (t.conflictos.length) { nSem++; nConf += t.conflictos.length; } });
        if (nSem) out.push({ tipo: 'alerta', titulo: 'Turnos de riego', texto: `En ${nSem} semana(s) hay ${nConf} riego(s) que no caben en el horario de las llaves manuales o en el caudal del cabezal. Revisa «Turnos de riego» en el Programa.` });
      }
    } catch (e) { /* los turnos nunca deben impedir calcular las recomendaciones */ }
    if (est[actual] && actual !== 'completo') out.push({ tipo: 'info', titulo: 'Estrategia seleccionada', texto: `Estás usando ${nombre[actual] || actual}. Puedes cambiarla en "Demanda".` });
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
    const R = { clima, of, estrategias, dem, sim, optim, prog, capacidad: cap, semanas: dem.semanas, feno: fenologiaPorVariedad(P, clima) };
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

  /* ---------- v2.4: margen interior, máscara de nubes, temporada, diferencia, muestreo, vectorización, lámina por zona ---------- */
  /** Distancia (m) de un punto al segmento a–b */
  function distSegmento(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  /** Distancia mínima de un punto al borde de un polígono (anillos [[x, y], …] en un CRS métrico) */
  function distBorde(x, y, rings) {
    let d = Infinity;
    for (const r of rings) for (let i = 0; i + 1 < r.length; i++) { const q = distSegmento(x, y, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]); if (q < d) d = q; }
    return d;
  }
  /** Margen interior: de los candidatos {d: distancia al borde, …} deja los que están a ≥ B m del borde. Si quedan < minPix, se usan todos y se avisa (sinMargen) */
  function filtrarMargen(cands, B, minPix) {
    minPix = minPix ?? 10; if (!(B > 0)) return { sel: cands, B: 0, sinMargen: false, excluidos: 0 };
    const sel = cands.filter(c => c.d >= B);
    if (sel.length < minPix) return { sel: cands, B: 0, sinMargen: true, excluidos: 0, Bpedido: B };
    return { sel, B, sinMargen: false, excluidos: cands.length - sel.length };
  }
  /** Dilatación cuadrada (Chebyshev) de una máscara 0/1 de w×h en r celdas */
  function dilatarMascara(mask, w, h, r) {
    r = Math.max(0, Math.min(2, Math.round(r || 0))); if (!r) return Uint8Array.from(mask);
    const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let v = 0; for (let d = -r; d <= r && !v; d++) { const q = i + d; if (q >= 0 && q < w && mask[j * w + q]) v = 1; } tmp[j * w + i] = v; }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let v = 0; for (let d = -r; d <= r && !v; d++) { const q = j + d; if (q >= 0 && q < h && tmp[q * w + i]) v = 1; } out[j * w + i] = v; }
    return out;
  }
  /**
   * v2.36.1 · Rellena huecos pequeños de UN sector con ponderación por inverso de la distancia (IDW, potencia 2) de los k píxeles válidos más cercanos del mismo sector.
   * validos: [{x, y, ind:{clave:valor}}]; huecos: [{x, y}]; claves: índices a interpolar. Devuelve, por hueco, {clave: valor} (null si no hay valor finito) o null si no hay píxeles válidos.
   * Solo se interpola si el hueco es menor que maxFrac (por defecto 0,20) del total del sector (total); si no, devuelve null para todos (el sector queda rayado «sin dato»).
   */
  function interpolarHuecos(validos, huecos, claves, op) {
    op = op || {}; const k = op.k || 6, maxFrac = op.maxFrac == null ? 0.2 : op.maxFrac, total = op.total || (validos.length + huecos.length);
    if (!huecos.length || !validos.length || validos.length < 3 || huecos.length / total >= maxFrac) return huecos.map(() => null);
    return huecos.map(h => {
      const cerca = []; // los k más cercanos (inserción en una lista corta ordenada)
      for (const v of validos) { const d2 = (v.x - h.x) ** 2 + (v.y - h.y) ** 2; if (cerca.length < k || d2 < cerca[cerca.length - 1].d2) { let i = cerca.length; while (i > 0 && cerca[i - 1].d2 > d2) i--; cerca.splice(i, 0, { d2, v }); if (cerca.length > k) cerca.pop(); } }
      const out = {};
      claves.forEach(c => {
        let sw = 0, sv = 0, ex = null;
        for (const q of cerca) { const val = q.v.ind[c]; if (!(val != null && isFinite(val))) continue; if (q.d2 < 1e-6) { ex = val; break; } const w = 1 / q.d2; sw += w; sv += w * val; }
        out[c] = ex != null ? ex : sw > 0 ? sv / sw : null;
      });
      return out;
    });
  }
  /** Porcentaje de nubes (clases SCL descartadas, ya dilatadas) entre los puntos de un sector: clases = valores SCL de cada punto (null = fuera de la imagen → cuenta como descartado) */
  function pctNubes(clases, descarte) { if (!clases.length) return null; let c = 0; clases.forEach(v => { if (v == null || descarte.includes(v)) c++; }); return c / clases.length * 100; }

  /**
   * Apila el índice de varias fechas en una matriz píxel × fecha. capas: [{fecha, x:[], y:[], v:[]}] (m). Alinea por celda de la grilla (floor(x/res), floor(y/res)),
   * se queda solo con los píxeles presentes y finitos en TODAS las fechas y estandariza (z-score) cada fecha con esos píxeles.
   * Devuelve {fechas, n, x, y, X (n×m de z-scores), V (n×m valores originales), prom (media del índice por píxel), zprom (media de z), stats:[{fecha, media, sd}]}
   */
  function apilarTemporada(capas, res) {
    const m = capas.length, mapas = capas.map(c => { const mp = new Map(); for (let i = 0; i < c.v.length; i++) if (c.v[i] != null && isFinite(c.v[i])) mp.set(Math.floor(c.x[i] / res + 1e-9) + ':' + Math.floor(c.y[i] / res + 1e-9), i); return mp; });
    const out = { fechas: capas.map(c => c.fecha), n: 0, x: [], y: [], X: [], V: [], prom: [], zprom: [], stats: [] };
    if (m < 1) return out;
    for (const [k, i0] of mapas[0]) {
      const ii = [i0]; let ok = true; for (let t = 1; t < m; t++) { const q = mapas[t].get(k); if (q == null) { ok = false; break; } ii.push(q); }
      if (!ok) continue; out.x.push(capas[0].x[i0]); out.y.push(capas[0].y[i0]); out.V.push(ii.map((q, t) => capas[t].v[q]));
    }
    out.n = out.V.length;
    const mu = [], sg = [];
    for (let t = 0; t < m; t++) { const col = out.V.map(r => r[t]), a = mean(col), d = sd(col); mu.push(a); sg.push(d > 1e-12 ? d : 1); out.stats.push({ fecha: out.fechas[t], media: a, sd: d }); }
    out.X = out.V.map(r => r.map((v, t) => (v - mu[t]) / sg[t]));
    out.prom = out.V.map(r => mean(r)); out.zprom = out.X.map(r => mean(r));
    return out;
  }
  /** Zonas estables de temporada: k-means multivariable (k-means++, 10 reinicios, semilla fija) + silueta (exacta si n ≤ 3000; si no, muestra estratificada de 3000) con la regla de superficie mínima */
  function zonasTemporada(ap, opts) {
    opts = opts || {};
    return clusterAuto(ap.X, { kMax: opts.kMax || 8, minFrac: opts.minFrac, minHa: opts.minHa, pixelHa: opts.pixelHa, estandarizar: true, muestraSil: 3000, reps: 10, valsOrig: ap.prom, ordenVals: ap.zprom, kFijo: opts.kFijo });
  }

  /** Rampa divergente rojo–blanco–verde: t en [-1, 1] → [r, g, b] */
  function rampaDivergente(t) {
    t = Math.max(-1, Math.min(1, t)); const R = [215, 38, 43], B = [255, 255, 255], G = [27, 138, 75], a = t < 0 ? R : G, q = Math.abs(t);
    return B.map((b, i) => Math.round(b + (a[i] - b) * q));
  }
  /** Diferencia B − A entre dos superficies finas (mismo tamaño). Resumen: % de la superficie que bajó (< −umbral), subió (> +umbral) o quedó igual */
  function diferenciaCampos(fa, fb, umbral) {
    umbral = umbral ?? 0.05; const n = Math.min(fa.length, fb.length), d = new Float32Array(n).fill(NaN); let c = 0, baja = 0, sube = 0, sum_ = 0;
    for (let i = 0; i < n; i++) { const a = fa[i], b = fb[i]; if (!isFinite(a) || !isFinite(b)) continue; const q = b - a; d[i] = q; c++; sum_ += q; if (q < -umbral) baja++; else if (q > umbral) sube++; }
    return { diff: d, n: c, media: c ? sum_ / c : NaN, pctBaja: c ? baja / c * 100 : 0, pctSube: c ? sube / c * 100 : 0, pctIgual: c ? (c - baja - sube) / c * 100 : 0 };
  }

  /**
   * Puntos de muestreo por zona: píxeles (originales) cuyo valor es el más cercano a la media de su zona y que están a ≥ 1 píxel del borde de la zona
   * (sus 8 vecinos existen y son de la misma zona). Elegidos con separación mínima de 2 píxeles. Si una zona no tiene píxeles interiores, se usa
   * el punto más interior de la grilla (puntoInteriorGrilla) o el píxel más cercano a la media.
   * px, py: coordenadas (m) de cada píxel; lab: zona de cada píxel (null/−1 = fuera); vals: valor. opts.n: puntos por zona (1–3) o función (zona, n píxeles) → n.
   * Devuelve [{zona, x, y, valor, media, i, interior}] ordenados por zona.
   */
  function puntosMuestreo(px, py, lab, vals, res, opts) {
    opts = opts || {}; const N = lab.length, cel = new Map(), zonas = new Map();
    for (let i = 0; i < N; i++) { if (lab[i] == null || lab[i] < 0 || vals[i] == null || !isFinite(vals[i])) continue; cel.set(Math.floor(px[i] / res + 1e-9) + ':' + Math.floor(py[i] / res + 1e-9), i); if (!zonas.has(lab[i])) zonas.set(lab[i], []); zonas.get(lab[i]).push(i); }
    const celda = i => [Math.floor(px[i] / res + 1e-9), Math.floor(py[i] / res + 1e-9)];
    const interior = i => { const [a, b] = celda(i); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const q = cel.get((a + di) + ':' + (b + dj)); if (q == null || lab[q] !== lab[i]) return false; } return true; };
    const out = [];
    [...zonas.keys()].sort((a, b) => a - b).forEach(z => {
      const ii = zonas.get(z), media = mean(ii.map(i => vals[i])), nq = Math.max(1, Math.min(3, typeof opts.n === 'function' ? opts.n(z, ii.length) : (opts.n || 1)));
      let cand = ii.filter(interior), esInt = true; if (!cand.length) { cand = ii; esInt = false; }
      cand = cand.slice().sort((a, b) => Math.abs(vals[a] - media) - Math.abs(vals[b] - media) || a - b);
      const el = [];
      for (const i of cand) { if (el.length >= nq) break; if (el.every(j => Math.hypot(px[i] - px[j], py[i] - py[j]) >= 2 * res - 1e-6)) el.push(i); }
      if (!el.length) el.push(cand[0]);
      if (!esInt) { // sin interior: el punto más alejado del borde de la zona en la grilla
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; ii.forEach(i => { const [a, b] = celda(i); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); });
        const w = x1 - x0 + 1, h = y1 - y0 + 1, g = new Int8Array(w * h).fill(-1); ii.forEach(i => { const [a, b] = celda(i); g[(b - y0) * w + a - x0] = 1; });
        const pt = puntoInteriorGrilla(g, w, h, 1); if (pt) { const q = cel.get((pt[0] + x0) + ':' + (pt[1] + y0)); if (q != null) { el.length = 0; el.push(q); } }
      }
      el.forEach(i => out.push({ zona: z, x: px[i], y: py[i], valor: vals[i], media, i, interior: esInt }));
    });
    return out;
  }

  /**
   * Etiquetas continuas a partir de etiquetas por píxel (zonas que no se separan por umbrales, p. ej. de temporada): para cada clase se alisa su
   * indicador (gauss normalizado, σ en píxeles), se pasa a la grilla fina (bilineal con aff) y gana la clase de mayor valor en cada celda de la máscara.
   * lab: Int de w×h (−1 = sin dato). Devuelve Int16Array W×H (−1 fuera de la máscara o sin dato).
   */
  function etiquetasSuaves(lab, w, h, k, sigma, W, H, aff, mask) {
    const mejor = new Float32Array(W * H).fill(-Infinity), L = new Int16Array(W * H).fill(-1);
    for (let c = 0; c < k; c++) {
      const ind = new Float32Array(w * h).fill(NaN); for (let i = 0; i < ind.length; i++) if (lab[i] >= 0) ind[i] = lab[i] === c ? 1 : 0;
      const f = remuestrearBilineal(gaussNorm(ind, w, h, sigma), w, h, W, H, aff);
      for (let q = 0; q < f.length; q++) { if (mask && !mask[q]) continue; const v = f[q]; if (isFinite(v) && v > mejor[q] + 1e-9) { mejor[q] = v; L[q] = c; } }
    }
    return L;
  }
  /** Clave de la celda de grilla (res m) que contiene el punto x, y */
  const claveCelda = (x, y, res) => Math.floor(x / res + 1e-9) + ':' + Math.floor(y / res + 1e-9);
  /** Media del índice por zona en una fecha: zonaDe = Map clave de celda → zona (la de la fecha de referencia); x, y, v = píxeles de esa fecha. Devuelve {zona: {media, n}} */
  function mediasPorZona(zonaDe, res, x, y, v) {
    const acc = {};
    for (let i = 0; i < v.length; i++) { if (v[i] == null || !isFinite(v[i])) continue; const z = zonaDe.get(claveCelda(x[i], y[i], res)); if (z == null) continue; const a = acc[z] || (acc[z] = { s: 0, n: 0 }); a.s += v[i]; a.n++; }
    const out = {}; Object.keys(acc).forEach(z => out[z] = { media: acc[z].s / acc[z].n, n: acc[z].n }); return out;
  }
  /** Área con signo (shoelace) de un anillo [[x, y], …] */
  function areaAnillo(r) { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
  /** Douglas–Peucker de un anillo cerrado (sin repetir el primer punto al final): conserva los dos puntos más alejados entre sí y simplifica las dos cadenas */
  function simplificarDP(r, tol) {
    const n = r.length; if (n <= 4 || !(tol > 0)) return r.slice();
    let b = 0, bd = -1; for (let i = 1; i < n; i++) { const d = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2; if (d > bd) { bd = d; b = i; } }
    const cadena = (i0, i1) => { // índices conservados entre i0 e i1 (inclusive), cadena abierta que puede dar la vuelta
      const pts = []; for (let i = i0; ; i = (i + 1) % n) { pts.push(r[i]); if (i === i1) break; }
      const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const pila = [[0, pts.length - 1]];
      while (pila.length) { const [s0, e0] = pila.pop(); let md = -1, mi = -1; for (let i = s0 + 1; i < e0; i++) { const d = distSegmento(pts[i][0], pts[i][1], pts[s0][0], pts[s0][1], pts[e0][0], pts[e0][1]); if (d > md) { md = d; mi = i; } } if (md > tol && mi > 0) { keep[mi] = 1; pila.push([s0, mi], [mi, e0]); } }
      return pts.filter((_, i) => keep[i]);
    };
    const c1 = cadena(0, b), c2 = cadena(b, 0); return c1.concat(c2.slice(1, -1));
  }
  /**
   * Vectoriza una grilla de etiquetas (W×H, −1 = fuera) en polígonos por zona con marching squares sobre la máscara binaria de cada zona.
   * Los nodos son los centros de celda y los vértices los puntos medios entre nodos de distinta clase, así el contorno coincide con el borde de las celdas (zonas vecinas comparten vértices).
   * Devuelve {zona: [{ext: [[u, v], …], holes: [[[u, v], …], …]}]} en coordenadas de grilla (celda (i, j) ocupa [i, i+1]×[j, j+1]); anillos abiertos (sin repetir el primer punto).
   * opts.tol: tolerancia de Douglas–Peucker en celdas.
   */
  function vectorizarZonas(L, W, H, opts) {
    opts = opts || {}; const clases = new Set(); for (let i = 0; i < L.length; i++) if (L[i] >= 0) clases.add(L[i]);
    const Lx = L; // los nodos son centros de celda: el contorno cae justo en el borde de las celdas (también contra el exterior del sector)
    const res = {};
    [...clases].sort((a, b) => a - b).forEach(c => {
      const f = (i, j) => i >= 0 && j >= 0 && i < W && j < H && Lx[j * W + i] === c ? 1 : 0, sig = new Map(), segs = [];
      const key = (x, y) => x * 100003 + y; // coordenadas dobladas (enteros) → clave
      const add = (x0, y0, x1, y1) => { sig.set(key(x0, y0), [x1, y1]); segs.push([x0, y0]); };
      for (let j = -1; j < H; j++) for (let i = -1; i < W; i++) {
        const code = f(i, j) * 8 + f(i + 1, j) * 4 + f(i + 1, j + 1) * 2 + f(i, j + 1); if (code === 0 || code === 15) continue;
        const T = [2 * i + 2, 2 * j + 1], R = [2 * i + 3, 2 * j + 2], B = [2 * i + 2, 2 * j + 3], Lm = [2 * i + 1, 2 * j + 2];
        const seg = (p, q) => add(p[0], p[1], q[0], q[1]);
        switch (code) {
          case 8: seg(T, Lm); break; case 4: seg(R, T); break; case 2: seg(B, R); break; case 1: seg(Lm, B); break;
          case 7: seg(Lm, T); break; case 11: seg(T, R); break; case 13: seg(R, B); break; case 14: seg(B, Lm); break;
          case 12: seg(R, Lm); break; case 3: seg(Lm, R); break; case 9: seg(T, B); break; case 6: seg(B, T); break;
          case 10: seg(T, Lm); seg(B, R); break; case 5: seg(R, T); seg(Lm, B); break;
        }
      }
      const usado = new Set(), anillos = [];
      segs.forEach(([x0, y0]) => {
        const k0 = key(x0, y0); if (usado.has(k0)) return; const r = []; let x = x0, y = y0;
        for (let g = 0; g < 4 * (W + 2) * (H + 2) + 10; g++) { const k = key(x, y); if (usado.has(k)) break; usado.add(k); r.push([x / 2, y / 2]); const nx = sig.get(k); if (!nx) break; x = nx[0]; y = nx[1]; if (x === x0 && y === y0) break; }
        if (r.length >= 3) anillos.push(r);
      });
      const items = anillos.map(r => ({ r, a: areaAnillo(r) })).filter(q => Math.abs(q.a) > 1e-9);
      if (!items.length) return;
      const signo = Math.sign(items.reduce((m, q) => Math.abs(q.a) > Math.abs(m.a) ? q : m, items[0]).a), ext = items.filter(q => Math.sign(q.a) === signo), hu = items.filter(q => Math.sign(q.a) !== signo);
      const dentro = (pt, r) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) ins = !ins; } return ins; };
      const polis = ext.sort((a, b) => Math.abs(a.a) - Math.abs(b.a)).map(q => ({ ext: q.r, a: Math.abs(q.a), holes: [] }));
      hu.forEach(h => { const p = polis.find(q => dentro(h.r[0], q.ext)); if (p) p.holes.push(h.r); });
      res[c] = polis.reverse().map(p => ({ ext: opts.tol ? simplificarDP(p.ext, opts.tol) : p.ext, holes: p.holes.map(h => opts.tol ? simplificarDP(h, opts.tol) : h).filter(h => h.length >= 3) })).filter(p => p.ext.length >= 3);
    });
    return res;
  }

  /**
   * Lámina y tiempo de riego de una zona. p: {eto (mm/d), kc, pct (% de la estrategia), pefSem (mm/sem), ef (eficiencia 0–1), pp (mm/h), lamMax (mm por riego), minR, maxR}.
   * ETc = ETo·Kc; necesidad neta semanal = máx(0, 7·ETc·pct/100 − Pef); bruta = neta / ef. Devuelve {etc, netaSem, brutaSem, horasSem, riegos, tRiego} (null si falta algún dato).
   */
  function laminaZona(p) {
    const ok = v => v != null && isFinite(v);
    if (!ok(p.eto) || !ok(p.kc)) return { etc: null, netaSem: null, brutaSem: null, horasSem: null, riegos: null, tRiego: null };
    const etc = p.eto * p.kc; if (!(p.ef > 0) || !(p.pp > 0)) return { etc, netaSem: null, brutaSem: null, horasSem: null, riegos: null, tRiego: null };
    const neta = Math.max(0, 7 * etc * (ok(p.pct) ? p.pct : 100) / 100 - (ok(p.pefSem) ? p.pefSem : 0)), bruta = neta / p.ef, horas = bruta / p.pp;
    const lam = p.lamMax > 0 ? p.lamMax : 8; let n = bruta < 0.05 ? 0 : Math.max(p.minR || 1, Math.min(p.maxR || 7, Math.ceil(bruta / lam)));
    return { etc, netaSem: neta, brutaSem: bruta, horasSem: horas, riegos: n, tRiego: n ? horas / n : 0 };
  }

  /* ---------------------------------------------------------------
     v2.37 · Turnos de riego: quién riega junto y a qué hora.
     Ordena, dentro de cada día de la semana del plan, los riegos que el plan ya fijó (frecuencia y duración NO cambian) para que:
       · la suma de caudales de los sectores abiertos a la vez no supere el caudal del cabezal (o, sin caudal, el N.º de sectores simultáneos);
       · los sectores con llave manual se rieguen completos dentro de su horario y en los días en que hay alguien en terreno.
     Algoritmo: listas de trabajos en casillas de 15 min, primero los manuales y luego por duración decreciente; cada riego (un solo bloque continuo) va a la primera hora factible.
     --------------------------------------------------------------- */
  const T_PASO = 15, T_NS = 96, DIAS_NOMBRE = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const T_CAB_DEF = 'Cabezal principal', T_VENT_DEF = { inicio: '08:00', fin: '18:00', dias: [1, 2, 3, 4, 5, 6] };
  const hhmmMin = (s, def) => { const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(s == null ? '' : s)); if (!m) return def; const v = +m[1] * 60 + +m[2]; return (+m[2] > 59 || v > 1440) ? def : v; };
  const minHHMM = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  /** Caudal automático del sector (m³/h): emisores por ha (10 000 / (entre hilera · distancia de goteros)) × líneas × caudal del gotero × área */
  function caudalSectorAuto(sec) {
    sec = sec || {}; const entre = +sec.entreHilera || 2.2, dist = +sec.distGotero || 0.8, q = +sec.caudalGotero || 4, lin = +sec.lineasPorHilera || 1;
    return (+sec.areaHa || 0) * 10000 / (entre * dist) * lin * q / 1000;
  }
  /** Caudal del sector (m³/h): el que escribe el productor (caudalSector) o, si está vacío, el automático */
  function caudalSector(sec) { const v = +(sec && sec.caudalSector); return v > 0 ? v : caudalSectorAuto(sec); }
  /** Horario de la llave manual con valores por defecto (08:00–18:00, lunes a sábado) */
  function ventanaManual(sec) {
    const w = (sec && sec.ventanaManual) || {}, i = hhmmMin(w.inicio, null), f = hhmmMin(w.fin, null);
    const ok = i != null && f != null && f > i, dias = Array.isArray(w.dias) ? [...new Set(w.dias.map(Number).filter(d => d >= 0 && d <= 6))] : T_VENT_DEF.dias.slice();
    return { inicio: ok ? minHHMM(i) : T_VENT_DEF.inicio, fin: ok ? minHHMM(f) : T_VENT_DEF.fin, dias };
  }
  /** v2.39 · Horario punta eléctrico de un cabezal (opcional): { activo, desde, hasta (minutos), meses (1–12) }; valores por defecto 18:00–23:00 de abril a septiembre */
  const PUNTA_MESES_DEF = [4, 5, 6, 7, 8, 9];
  function puntaCfg(p) {
    p = p && typeof p === 'object' ? p : {};
    const d = hhmmMin(p.desde, 1080), h = hhmmMin(p.hasta, 1380), meses = Array.isArray(p.meses) ? [...new Set(p.meses.map(Number).filter(m => m >= 1 && m <= 12))].sort((a, b) => a - b) : PUNTA_MESES_DEF.slice();
    return { activo: !!p.activo && d !== h, desde: d, hasta: h, meses };
  }
  /** ¿El tramo [a, b) (minutos) de la fecha cae dentro del horario punta del cabezal? (soporta horarios que cruzan la medianoche) */
  function enPunta(punta, fecha, a, b) {
    if (!punta || !punta.activo || !punta.meses.includes(month(fecha))) return false;
    const { desde, hasta } = punta;
    return desde < hasta ? a < hasta && b > desde : (a < hasta || b > desde);
  }
  /** Cabezales configurados (si no hay ninguno: «Cabezal principal» sin límite de caudal y todo el día) */
  function cabezalesCfg(P) {
    const pr = (P && P.programa) || {}, L = Array.isArray(pr.cabezales) ? pr.cabezales : [];
    const out = L.filter(c => c && typeof c === 'object').map(c => {
      const i = hhmmMin(c.inicio, 0), f = hhmmMin(c.fin, 1440), v = +c.caudalMax;
      return { nombre: String(c.nombre || '').trim() || T_CAB_DEF, caudalMax: v > 0 ? v : 0, ini: f > i ? i : 0, fin: f > i ? f : 1440, punta: puntaCfg(c.punta) };
    });
    return out.length ? out : [{ nombre: T_CAB_DEF, caudalMax: 0, ini: 0, fin: 1440 }];
  }
  const cabezalDe = (sec, lista) => { const n = String((sec && sec.cabezal) || T_CAB_DEF).trim().toLowerCase(); return lista.find(c => c.nombre.toLowerCase() === n) || lista[0]; };
  /** ¿Hay datos de turnos cargados? (llaves manuales, caudal de cabezal o caudal de sector) — solo entonces se avisa en las recomendaciones */
  function turnosActivo(P) {
    return (P.sectores || []).some(s => s && (s.tipoLlave === 'manual' || +s.caudalSector > 0)) || cabezalesCfg(P).some(c => c.caudalMax > 0);
  }
  const listaY = a => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1];
  /** Intervalos máximos con el mismo conjunto de bloques abiertos (para las instrucciones «abrir / cerrar») */
  function barrido(bloques) {
    const ts = [...new Set(bloques.flatMap(b => [b.iMin, b.fMin]))].sort((a, b) => a - b), out = [];
    for (let k = 0; k + 1 < ts.length; k++) {
      const a = ts[k], b = ts[k + 1], act = bloques.filter(x => x.iMin <= a && x.fMin >= b);
      if (!act.length) continue;
      const clave = act.map(x => x.sectorId).sort().join('|'), ult = out[out.length - 1];
      if (ult && ult.fMin === a && ult.clave === clave) ult.fMin = b; else out.push({ iMin: a, fMin: b, clave, bloques: act });
    }
    return out;
  }
  const TXT_SUG = { manual: 'Amplía el horario de la llave manual', dividir: 'Divide el riego en dos turnos', caudal: 'Aumenta el caudal del cabezal o riega este sector en otro día', punta: 'Acorta el riego, divídelo en dos turnos fuera de punta o desactiva el horario punta de este cabezal' };
  /**
   * Turnos de una semana del plan. P = proyecto (sectores, programa.cabezales/cambioMin/ajustes), prog = salida de programa(), semIdx = índice de semana.
   * opts.inicio: fecha ISO del primer día de la semana (si no, inicio de temporada + 7·semIdx).
   */
  function turnos(P, prog, semIdx, opts) {
    opts = opts || {}; P = P || {};
    const pr = P.programa || {}, aj = pr.ajustes || {}, secs = P.sectores || [], cabs = cabezalesCfg(P);
    const inicio = opts.inicio || addDays((P.finca || {}).inicio, 7 * semIdx);
    const maxN = Math.max(1, Math.round(+pr.sectoresSimultaneos || 1)), camb = Math.max(0, Math.ceil((+pr.cambioMin || 0) / T_PASO));
    let nd = 0; const jobs = [];
    (prog || []).forEach((ps, k) => {
      const x = ps.semanas && ps.semanas[semIdx]; if (!x) return;
      // v2.39: si el plan tiene capa práctica (tiempo mínimo por riego) y el productor no ajustó la semana, se programan los riegos prácticos
      const a = aj[ps.id + '|' + semIdx], pra = !a && x.practico ? x.practico : null;
      const f = pra ? frecuenciaEntera({ riegos: pra.riegos, dias: pra.frec.dias, offsets: pra.frec.offsets, inicio }) : frecuenciaPlan(x, inicio, a); nd = Math.max(nd, f.dias || 7);
      const t = a && isFinite(+a.tRiego) ? +a.tRiego : pra ? pra.tRiego : x.tRiego, dur = Math.round((+t || 0) * 60); if (!(dur > 0)) return;
      const sec = secs.find(s => s.id === ps.id) || {}, manual = sec.tipoLlave === 'manual', cab = cabezalDe(sec, cabs), vm = ventanaManual(sec);
      f.offsets.forEach(d => jobs.push({ k, sectorId: ps.id, nombre: ps.nombre || sec.nombre || ps.id, d, dur, manual, cab, caudal: caudalSector(sec), vm }));
    });
    if (!nd) nd = 7;
    const fechas = Array.from({ length: nd }, (_, d) => addDays(inicio, d)), wd = fechas.map(f => new Date(ms(f)).getUTCDay());
    const diasSec = {}; jobs.forEach(j => { (diasSec[j.sectorId] = diasSec[j.sectorId] || new Set()).add(j.d); });
    const occ = {}, ocup = (cab, d) => { const key = cab.nombre + '|' + d; return occ[key] || (occ[key] = { q: new Float64Array(T_NS), n: new Int16Array(T_NS) }); };
    const cabQ = cab => cab.caudalMax > 0 ? cab.caudalMax : 0;
    // ventana permitida de un job en un día: null si el día no está habilitado
    const ventana = (j, d) => {
      let lo = j.cab.ini, hi = j.cab.fin;
      if (j.manual) { if (!j.vm.dias.includes(wd[d])) return null; lo = Math.max(lo, hhmmMin(j.vm.inicio, 0)); hi = Math.min(hi, hhmmMin(j.vm.fin, 1440)); }
      return [lo, hi];
    };
    const cabe = (j, d, s0) => {
      const o = ocup(j.cab, d), n = Math.ceil(j.dur / T_PASO), a = Math.floor(s0 / T_PASO), b = Math.min(T_NS, a + n + camb), lim = cabQ(j.cab);
      for (let i = a; i < b; i++) { if (o.n[i] === 0) continue; if (lim ? o.q[i] + j.caudal > lim + 1e-9 : o.n[i] + 1 > maxN) return false; }
      return true;
    };
    const poner = (j, d, s0) => { const o = ocup(j.cab, d), n = Math.ceil(j.dur / T_PASO), a = Math.floor(s0 / T_PASO), b = Math.min(T_NS, a + n + camb); for (let i = a; i < b; i++) { o.n[i]++; o.q[i] += j.caudal; } };
    /** devuelve { s } si cabe, o { r: 'dia' | 'largo' | 'caudal' } */
    const intentar = (j, d) => {
      const w = ventana(j, d); if (!w) return { r: 'dia' };
      if (j.dur > w[1] - w[0]) return { r: 'largo' };
      let hitPunta = false, hitCaudal = false;
      for (let s = Math.ceil(w[0] / T_PASO) * T_PASO; s + j.dur <= w[1]; s += T_PASO) {
        if (enPunta(j.cab.punta, fechas[d], s, s + j.dur)) { hitPunta = true; continue; }   // v2.39: horario punta eléctrico = tiempo bloqueado
        if (cabe(j, d, s)) return { s };
        hitCaudal = true;
      }
      return { r: hitPunta && !hitCaudal ? 'punta' : 'caudal' };
    };
    const orden = jobs.slice().sort((a, b) => (b.manual - a.manual) || (b.dur - a.dur) || (a.k - b.k) || (a.d - b.d));
    const bloques = [], conflictos = [], advertencias = [];
    orden.forEach(j => {
      let d = j.d, res = intentar(j, d), movido = null, causa = res.r;
      if (!res.s && j.manual && causa !== 'largo') {
        const cand = []; for (let q = 1; q < nd; q++) { cand.push(j.d - q, j.d + q); }
        for (const c of cand) {
          if (c < 0 || c >= nd || diasSec[j.sectorId].has(c)) continue;
          const r = intentar(j, c);
          if (r.s != null) { res = r; d = c; movido = { de: fechas[j.d], a: fechas[c], deNombre: DIAS_NOMBRE[wd[j.d]], aNombre: DIAS_NOMBRE[wd[c]] }; diasSec[j.sectorId].add(c); break; }
          if (r.r === 'caudal') causa = 'caudal'; else if (r.r === 'punta' && causa !== 'caudal') causa = 'punta';
        }
      }
      if (res.s == null) {
        const largo = causa === 'largo', dia = causa === 'dia';
        conflictos.push({ sector: j.nombre, sectorId: j.sectorId, dia: fechas[j.d], diaNombre: DIAS_NOMBRE[wd[j.d]], manual: j.manual,
          motivo: largo ? 'El riego dura más que el horario disponible' : causa === 'punta' ? 'No cabe fuera del horario punta' : dia ? 'La llave manual no tiene un día habilitado cerca de este riego' : 'No hay caudal disponible en el cabezal dentro del horario permitido',
          sugerencia: largo ? (j.manual ? TXT_SUG.manual : TXT_SUG.dividir) : causa === 'punta' ? TXT_SUG.punta : dia ? TXT_SUG.manual : TXT_SUG.caudal });
        return;
      }
      poner(j, d, res.s);
      if (cabQ(j.cab) && j.caudal > cabQ(j.cab) && !advertencias.some(x => x.sectorId === j.sectorId)) advertencias.push({ sectorId: j.sectorId, sector: j.nombre, texto: `${j.nombre} (${String(Math.round(j.caudal * 10) / 10).replace('.', ',')} m³/h; máximo de ${j.cab.nombre}: ${String(Math.round(cabQ(j.cab) * 10) / 10).replace('.', ',')} m³/h). El caudal del sector supera el del cabezal: regará con menos presión de la diseñada. Considera dividirlo en subsectores o revisar el caudal máximo.` });
      bloques.push({ sectorId: j.sectorId, nombre: j.nombre, cabezal: j.cab.nombre, iMin: res.s, fMin: res.s + j.dur, inicio: minHHMM(res.s), fin: minHHMM(res.s + j.dur), manual: j.manual, caudal: Math.round(j.caudal * 100) / 100, movido, dia: d, fecha: fechas[d], ventana: j.manual ? j.vm : null });
    });
    let maxSim = 0, picoTotal = 0; const pico = {}; cabs.forEach(c => { pico[c.nombre] = 0; });
    const dias = fechas.map((fecha, d) => {
      const bl = bloques.filter(b => b.dia === d).sort((a, b) => a.iMin - b.iMin || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
      const tn = barrido(bl).map(t => ({ inicio: minHHMM(t.iMin), fin: minHHMM(t.fMin), iMin: t.iMin, fMin: t.fMin, sectores: t.bloques.map(b => b.nombre), sectorIds: t.bloques.map(b => b.sectorId), caudal: Math.round(t.bloques.reduce((s, b) => s + b.caudal, 0) * 100) / 100 }));
      tn.forEach(t => { maxSim = Math.max(maxSim, t.sectores.length); picoTotal = Math.max(picoTotal, t.caudal); });
      cabs.forEach(c => barrido(bl.filter(b => b.cabezal === c.nombre)).forEach(t => { pico[c.nombre] = Math.max(pico[c.nombre], Math.round(t.bloques.reduce((s, b) => s + b.caudal, 0) * 100) / 100); }));
      return { dia: d, fecha, nombreDia: DIAS_NOMBRE[wd[d]], bloques: bl, turnos: tn };
    });
    // cuántos sectores pueden regar juntos por cabezal (se juntan primero los de menor caudal)
    const gruposPosibles = {};
    cabs.forEach(c => {
      const asig = secs.filter(s => cabezalDe(s, cabs) === c).map(s => ({ nombre: s.nombre, q: caudalSector(s) })).sort((a, b) => a.q - b.q), sel = []; let tot = 0;
      for (const s of asig) { if (c.caudalMax > 0 ? tot + s.q > c.caudalMax + 1e-9 : sel.length >= maxN) break; sel.push(s.nombre); tot += s.q; }
      gruposPosibles[c.nombre] = { n: sel.length, sectores: sel, caudal: Math.round(tot * 100) / 100, de: asig.length, caudalMax: c.caudalMax || null, sectoresMax: c.caudalMax > 0 ? null : maxN };
    });
    const manualesSem = new Set(bloques.filter(b => b.manual).map(b => b.sectorId)); conflictos.filter(c => c.manual).forEach(c => manualesSem.add(c.sectorId));
    return { semana: semIdx, inicio, dias, conflictos, advertencias, maxSimultaneos: maxSim, picoTotal, picoCaudal: pico, gruposPosibles, llavesManuales: manualesSem.size,
      cabezales: cabs.map(c => ({ nombre: c.nombre, caudalMax: c.caudalMax || null, sectoresMax: c.caudalMax > 0 ? null : maxN, pico: pico[c.nombre], inicio: minHHMM(c.ini), fin: minHHMM(c.fin) })) };
  }
  /** Instrucciones para el operador de un día: [{ hora, accion: 'abrir'|'cerrar', sectores:[nombres], manual }] (a la misma hora se cierra antes de abrir) */
  function instruccionesDia(dia) {
    const ev = {}; (dia.bloques || []).forEach(b => { [['abrir', b.iMin], ['cerrar', b.fMin]].forEach(([a, t]) => { const k = a + t; (ev[k] = ev[k] || { hora: minHHMM(t), t, accion: a, sectores: [], manual: false }); ev[k].sectores.push(b.nombre + (b.manual ? ' (llave manual)' : '')); ev[k].manual = ev[k].manual || b.manual; }); });
    return Object.values(ev).sort((a, b) => a.t - b.t || (a.accion === 'cerrar' ? -1 : 1) - (b.accion === 'cerrar' ? -1 : 1)).map(e => ({ hora: e.hora, accion: e.accion, sectores: e.sectores, manual: e.manual, texto: `${e.hora} ${e.accion} ${listaY(e.sectores)}` }));
  }
  const fechaLarga = (d) => `${d.nombreDia.charAt(0).toUpperCase() + d.nombreDia.slice(1)} ${fmtCorta(d.fecha)}`;
  /** Texto plano de la semana (para WhatsApp) */
  function textoTurnos(res, titulo) {
    const L = [titulo || `Turnos de riego · semana ${res.semana + 1}`, ''];
    res.dias.forEach(d => { if (!d.bloques.length) return; L.push(fechaLarga(d)); instruccionesDia(d).forEach(i => L.push('  ' + i.texto)); L.push(''); });
    if (L.length === 2) L.push('Sin riegos esta semana.');
    if (res.conflictos.length) { L.push('Pendiente (no cabe en el horario o el caudal):'); res.conflictos.forEach(c => L.push(`  ${c.sector} · ${c.diaNombre} ${fmtCorta(c.dia)}: ${c.motivo}. ${c.sugerencia}`)); }
    return L.join('\n').trim();
  }
  /** CSV de la semana: dia, fecha, sector, cabezal, llave, inicio, fin, caudal (separado por comas, decimales con punto) */
  function csvTurnos(res) {
    const q = v => { v = String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const rows = [['dia', 'fecha', 'sector', 'cabezal', 'llave', 'inicio', 'fin', 'caudal_m3h']];
    res.dias.forEach(d => d.bloques.forEach(b => rows.push([d.nombreDia, d.fecha, b.nombre, b.cabezal, b.manual ? 'manual' : 'automática', b.inicio, b.fin, b.caudal])));
    return rows.map(r => r.map(q).join(',')).join('\n');
  }

  const API = {
    iso, ms, addDays, diffDays, doy, month, daysInMonth, rangeDays, fmtCorta, MESES, parseFecha, num, clamp, sum, mean, sd, quantile, interp,
    Ra, etoPM, etoHoraria, u2From, evapValiantzas, evapVolumen, completarDia, serieTemporada, pef,
    afBrote, ajusteAF, ajustesAF, costanzaDe, REGAF_MIN, AF_VARIEDAD, claveVariedad, afVariedadActiva, afVariedadCoef, afPlantaNDVI, calculoVariedad, iaf, kcIAF, kcNDVI, INDICES, INDICES_CLAVES, bandasIndices, calcIndices, compilarFormula, registrarIndicesUsuario, validarIndiceUsuario, claveUsuario, BANDAS_FORMULA, REFL_VID, REFL_SUELO, statsIndice, interpolarIDW, etapa, ETAPAS, FENO, FENO_S, UMBRALES_GDD, GDD_METODOS, gddDia, fenologiaDia, FRIO_DEF, calorRequerido, FRIO_FUENTES, FRIO_NOTA, frioCfg, frioReq, frioAcumulado, anioFrio, brotacionVariedad, forzReqVar, gddDesdeBrotacion, etapaDesdeBrotacion, fasesVariedad, fenologiaPorVariedad, kcTabulado, valorEnFecha, sueloSector, balanceSuelo, turnoMes, reglasDefecto, pctEstrategia, kcDia, ppSistema, semanas, demanda,
    ofertaCanalDia, ofertaPozoDia, oferta, ofertaResumen, simular, fechasTurnoCanal, calTurnosCfg, calTurnosHoras, caudalDirectoCanal, optimizar, programa, tiempoMinRiego, practicoDe, verificarSuelo, puntaCfg, PUNTA_MESES_DEF, capacidad, DIAS_SEM, diaSemana, intervalosEnteros, repartirRiegos, frecuenciaEntera, frecuenciaPlan, MODOS_FRECUENCIA, MODO_FREC_DEF, r15, umbralResto, EPS_EMPATE, CRITERIOS, posNum, factorDe, intervalosDe, planillaMetodo, frecuenciaEtapaEntera, frecuenciaHtml, NOTA_FRECUENCIA,
    turnos, caudalSector, caudalSectorAuto, ventanaManual, cabezalesCfg, turnosActivo, instruccionesDia, textoTurnos, csvTurnos, DIAS_NOMBRE,
    kmeans, silhouette, ckmeans1d, silueta1D, suavizarPix, estandarizar, clusterAuto, idw, zonasSectores, agruparSectores, PALETAS, colorPaleta, clasesPresentes, kMaxClases, suavizarZonas, resumenZonas, bordesZonas, gaussNorm, bilineal, remuestrearBilineal, umbralesMedias, clasificarUmbrales, sieve, puntoInteriorGrilla,
    claveCelda, mediasPorZona, etiquetasSuaves, distSegmento, distBorde, filtrarMargen, dilatarMascara, interpolarHuecos, pctNubes, apilarTemporada, zonasTemporada, rampaDivergente, diferenciaCampos, puntosMuestreo, areaAnillo, simplificarDP, vectorizarZonas, laminaZona,
    procesarSonda, factorIrrigacion, frecuenciaSonda, tPareada, compararHistorico, recomendaciones, calcular,
    METODOS_RIEGO, eaSector, claseCU, METODOS_KC, KC_PROGRAMA, demandaMetodos, seleccionDemanda, ofertaDisponible, aplicadoRiego, clasificarEstrategia, recomendarEstrategia, metodoReferencia, eficienciaSector, filasExportDemanda, escalarOferta
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Engine = API;
})(typeof window !== 'undefined' ? window : globalThis);
