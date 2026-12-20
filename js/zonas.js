/* =====================================================================
   Water Budget · v2.42 · Evaluación por zona de vigor
   Parte 1 (funciones puras, sin DOM; navegador y Node; se agregan al motor Engine):
     · IAF por planta y por zona desde largos de brote (Costanza → AF por brote; media planta × 2)
     · NDVI de una zona en la imagen despejada más cercana; zonas vigentes de un sector
     · Relación NDVI → IAF por mínimos cuadrados (IAF = a·NDVI + b) con R²
     · Agua por zona: cuánta agua necesita cada zona de vigor frente a la que recibe el sector (riega según la zona dominante)
   Parte 2 (solo navegador): tarjetas «Medición por zona de vigor» y «Relación NDVI–IAF» (Métodos y parámetros) y «Agua por zona de vigor» (Demanda).
   Todo es un AGREGADO: el Kc del sector sigue usando el NDVI de la zona dominante y el método de IAF existente no cambia.
   ===================================================================== */
(function (root) {
  'use strict';
  const nodo = typeof module !== 'undefined' && module.exports;
  const E = nodo ? require('./engine.js') : root.Engine;
  const Mu = nodo ? require('./muestreo.js') : root.Muestreo;
  const esNum = v => typeof v === 'number' && isFinite(v);
  const media = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
  const desvM = a => { if (a.length < 2) return a.length ? 0 : NaN; const m = media(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); };
  const marcoDe = s => (+s.entreHilera || 2.2) * (+s.sobreHilera || 0.8);
  const hoy = () => new Date().toISOString().slice(0, 10);
  const MIN_PLANTAS = 4;
  /** Número con coma decimal y punto de miles (para frases y avisos; no depende del ICU de Node) */
  function fmt(v, d) {
    if (!esNum(v)) return '–'; d = d || 0; const neg = v < 0, t = Math.abs(v).toFixed(d), [e, f] = t.split('.');
    return (neg && +t !== 0 ? '−' : '') + e.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (f ? ',' + f : '');
  }
  const signo = (v, d) => (v > 0 && +v.toFixed(d || 0) !== 0 ? '+' : '') + fmt(v, d);

  /* ---------- IAF por planta y por zona ---------- */
  /** Largos de brote (cm) escritos como texto: separados por espacios, punto y coma o saltos de línea. Decimal con coma (52,5) o punto (52.5).
   *  v2.42.1 · «52,5» es un largo con decimal (coma + 1 dígito); «45,52,61» o «45, 52, 61» se leen como lista. */
  function leerLargos(txt) {
    const out = [];
    String(txt == null ? '' : txt).split(/[\s;]+/).forEach(t => {
      t = t.replace(/^,+|,+$/g, ''); if (!t) return;
      if (/^\d+,\d$/.test(t)) out.push(parseFloat(t.replace(',', '.')));
      else t.split(',').forEach(u => out.push(parseFloat(u)));
    });
    return out.filter(v => esNum(v) && v > 0);
  }
  /**
   * IAF de una planta: AF planta (m²) = Σ AF del brote (Costanza, cm² → m²) × (2 si se midió media planta); IAF = AF planta / (entre hilera × sobre hilera).
   * pl = {mitad: bool, largos: [cm…]}; cfg = demanda (costanza).
   */
  function iafPlanta(pl, sector, cfg) {
    const largos = ((pl && pl.largos) || []).filter(v => esNum(+v) && +v > 0).map(Number), f = pl && pl.mitad ? 2 : 1, marco = marcoDe(sector || {});
    if (!largos.length) return { n: 0, brotes: 0, mitad: !!(pl && pl.mitad), lbp: NaN, af: NaN, iaf: NaN, marco };
    const af = largos.reduce((s, L) => s + E.afBrote(L, E.costanzaDe ? E.costanzaDe(cfg, sector && sector.variedad) : cfg && cfg.costanza), 0) / 10000 * f;
    return { n: largos.length, brotes: largos.length * f, mitad: f === 2, lbp: media(largos), af, iaf: af / marco, marco };
  }
  /** IAF de una zona: media y desviación estándar (n − 1) entre plantas; avisa si hay menos de 4 plantas con medición */
  function iafZona(med, sector, cfg) {
    const pls = ((med && med.plantas) || []).map(p => iafPlanta(p, sector, cfg)), ok = pls.filter(p => p.n > 0), v = ok.map(p => p.iaf);
    const todos = [].concat(...((med && med.plantas) || []).map(p => ((p && p.largos) || []).filter(x => esNum(+x) && +x > 0).map(Number)));
    const avisos = []; if (ok.length < MIN_PLANTAS) avisos.push('Mide al menos 4 plantas por zona' + (ok.length ? ` (hay ${ok.length})` : ''));
    return { plantas: pls, nPlantas: ok.length, iaf: v.length ? media(v) : NaN, sd: v.length ? desvM(v) : NaN, lbp: todos.length ? media(todos) : NaN, brotesPlanta: ok.length ? media(ok.map(p => p.brotes)) : NaN, afPlanta: ok.length ? media(ok.map(p => p.af)) : NaN, avisos, suficiente: ok.length >= MIN_PLANTAS };
  }
  /** Medición IAF del sector (formato de sector.iafMediciones) hecha con las plantas de una zona: todos los largos y los brotes por planta entera */
  function medicionIAFdeZona(med, sector, cfg) {
    const z = iafZona(med, sector, cfg); if (!z.nPlantas) return null;
    return { fecha: med.fecha, lbp: [].concat(...med.plantas.map(p => ((p && p.largos) || []).filter(x => esNum(+x) && +x > 0).map(Number))), brotes: +z.brotesPlanta.toFixed(1), nota: 'Zona ' + (med.zona + 1) + ' · ' + z.nPlantas + ' plantas (evaluación por zona)' };
  }

  /* ---------- Zonas del sector en las imágenes satelitales ---------- */
  const despejada = r => r && !r.nubosa && Array.isArray(r.clusters) && r.clusters.length && !(r.nubesPct > 40);
  /** NDVI medio de la zona `zonaId` en la imagen despejada más cercana a `fecha` (±dias, 15 por defecto). → {ndvi, fecha, dias} | null */
  function ndviZonaCercano(reg, zonaId, fecha, dias) {
    dias = dias == null ? 15 : dias; let mejor = null;
    ((reg && reg.serie) || []).forEach(r => {
      if (!despejada(r)) return; const c = r.clusters.find(q => q.id === zonaId); if (!c || !esNum(c.media)) return;
      const d = Math.abs(E.diffDays(r.fecha, fecha)); if (d <= dias && (!mejor || d < mejor.dias || (d === mejor.dias && r.fecha > mejor.fecha))) mejor = { ndvi: c.media, fecha: r.fecha, dias: d };
    });
    return mejor;
  }
  /** Zonas vigentes: de la última imagen despejada (o la más cercana a `cerca` si hay una a ±15 días). → {fecha, k, dominante, zonas:[{id, rank, nombre, areaHa, ndvi}]} | null */
  function zonasSector(reg, cerca) {
    const ser = ((reg && reg.serie) || []).filter(despejada).sort((a, b) => a.fecha.localeCompare(b.fecha)); if (!ser.length) return null;
    let r = ser[ser.length - 1];
    if (cerca) { const c = ser.map(x => ({ x, d: Math.abs(E.diffDays(x.fecha, cerca)) })).filter(q => q.d <= 15).sort((a, b) => a.d - b.d)[0]; if (c) r = c.x; }
    const cl = r.clusters, k = cl.length, orden = cl.slice().sort((a, b) => a.media - b.media || a.id - b.id);
    const dom = r.dominante != null && cl.some(c => c.id === r.dominante) ? r.dominante : cl.reduce((a, c) => c.n > a.n ? c : a, cl[0]).id;
    return { fecha: r.fecha, k, dominante: dom, zonas: cl.map(c => { const rank = orden.indexOf(c); return { id: c.id, rank, nombre: Mu.nombreZona(c.id, rank, k, c.media), areaHa: c.areaHa, ndvi: c.media }; }) };
  }
  /** Última medición de IAF de campo de una zona (con al menos 1 planta). → {iaf, sd, n, fecha, ndvi} | null */
  function iafMedidoZona(sector, zonaId, cfg) {
    const l = ((sector && sector.medZonas) || []).filter(m => m.zona === zonaId && /^\d{4}-\d{2}-\d{2}$/.test(m.fecha || '')).sort((a, b) => b.fecha.localeCompare(a.fecha));
    for (const m of l) { const z = iafZona(m, sector, cfg); if (z.nPlantas && esNum(z.iaf)) return { iaf: z.iaf, sd: z.sd, n: z.nPlantas, fecha: m.fecha, ndvi: m.ndvi }; }
    return null;
  }

  /* ---------- Relación NDVI → IAF ---------- */
  /** Mínimos cuadrados y = a·x + b. pares = [{x, y}]; null si hay menos de 3 pares o todos los x son iguales. R² = r² (0 si y es constante) */
  function regresion(pares) {
    const p = (pares || []).filter(q => esNum(q.x) && esNum(q.y)), n = p.length; if (n < 3) return null;
    const mx = media(p.map(q => q.x)), my = media(p.map(q => q.y)); let sxx = 0, sxy = 0, syy = 0;
    p.forEach(q => { sxx += (q.x - mx) * (q.x - mx); sxy += (q.x - mx) * (q.y - my); syy += (q.y - my) * (q.y - my); });
    if (sxx < 1e-12) return null;
    const a = sxy / sxx, b = my - a * mx; return { a, b, r2: syy > 1e-12 ? sxy * sxy / (sxx * syy) : 0, n };
  }
  /** Pares (NDVI de la zona, IAF medido en la zona) de todos los sectores de la finca; variedad = '' (todas) o el nombre de la variedad */
  function paresNDVIIAF(P, variedad) {
    const cfg = P.demanda || {}, out = [];
    (P.sectores || []).forEach(s => {
      if (variedad && s.variedad !== variedad) return;
      (s.medZonas || []).forEach(m => { const z = iafZona(m, s, cfg); if (z.nPlantas && esNum(z.iaf) && esNum(+m.ndvi) && m.ndvi !== '' && m.ndvi !== null) out.push({ x: +m.ndvi, y: z.iaf, sid: s.id, sector: s.nombre, variedad: s.variedad, zona: m.zona, fecha: m.fecha, n: z.nPlantas }); });
    });
    return out;
  }
  /** Ajuste global y por variedad → {a, b, r2, n, fecha, porVariedad:{variedad:{a,b,r2,n}}} | null (sin 3 pares) */
  function ajustarNDVIIAF(P) {
    const g = regresion(paresNDVIIAF(P, '')), porVariedad = {};
    [...new Set((P.sectores || []).map(s => s.variedad).filter(Boolean))].forEach(v => { const r = regresion(paresNDVIIAF(P, v)); if (r) porVariedad[v] = r; });
    return g ? Object.assign({}, g, { fecha: hoy(), porVariedad }) : (Object.keys(porVariedad).length ? { a: null, b: null, r2: null, n: 0, fecha: hoy(), porVariedad } : null);
  }
  /** Relación que usa un sector: la de su variedad si tiene ≥ 3 pares; si no la de toda la finca; si no, null. rel = P.demanda.ndviIaf (o recalculada) */
  function relacionPara(P, variedad, rel) {
    rel = rel !== undefined ? rel : ((P.demanda && P.demanda.ndviIaf) || ajustarNDVIIAF(P)); if (!rel) return null;
    const v = rel.porVariedad && rel.porVariedad[variedad]; if (v && esNum(v.a)) return Object.assign({ variedad }, v);
    return esNum(rel.a) ? { a: rel.a, b: rel.b, r2: rel.r2, n: rel.n, variedad: '' } : null;
  }
  const iafDeNDVI = (ndvi, rel) => rel && esNum(ndvi) && esNum(rel.a) ? Math.max(0, rel.a * ndvi + rel.b) : NaN;

  /* ---------- Agua por zona ---------- */
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const etqPeriodo = p => !p || p === 'temporada' ? 'en la temporada' : p === 'brotacion' ? 'desde la brotación' : /^\d{4}-\d{2}$/.test(p) ? `en ${MESES[+p.slice(5) - 1]} de ${p.slice(0, 4)}` : 'en el período';
  /** Índices de las semanas de un período: 'temporada' (todas), 'brotacion' (sin dormancia) o 'AAAA-MM' (semanas que tocan ese mes) */
  function semanasPeriodo(R, dem, periodo) {
    const ix = R.semanas.map((w, i) => i);
    if (!periodo || periodo === 'temporada') return ix;
    if (periodo === 'brotacion') return ix.filter(i => dem.semanas[i] && dem.semanas[i].etapaFeno !== 'Dormancia');
    if (/^\d{4}-\d{2}$/.test(periodo)) return ix.filter(i => R.semanas[i].inicio.slice(0, 7) <= periodo && R.semanas[i].fin.slice(0, 7) >= periodo);
    return ix;
  }
  /**
   * ¿Cuánta agua necesita cada zona de vigor y cuánta recibe? El sector se riega según su zona dominante (Kc ← NDVI de esa zona); las demás reciben lo mismo.
   * Necesita (mm netos) de la zona = Σ días de lo que falta de la ETc de la zona tras la lluvia efectiva: máx(0, ETc ajustada del sector × Kc_zona / Kc_dominante − Pef).
   *   (la ETc del sector es la que ya calcula la plataforma; Kc_zona / Kc_dominante la reparte entre zonas; para la zona dominante da exactamente lo que necesita el sector).
   * Recibe (mm netos) = lámina del plan que sigue el productor (opts.efectivoM3[k][i] = m³ brutos por semana, como A.efectivo; si no, el plan de la plataforma) × eficiencia total.
   * Kc de cada zona: Munitz (0,54·IAF + 0,16) si hay IAF medido o estimado desde el NDVI; si no, Al-Bakri (1,048·NDVI − 0,080).
   * opts: {periodo ('temporada'|'brotacion'|'AAAA-MM'), recibe ('plan'|'dominante'), efectivoM3, rel (NDVI→IAF; null = sin estimar), zonas (para pruebas), dominante}
   * → {sector, variedad, periodo, dominante, fechaZonas, recibeMm, zonas:[{id, nombre, rank, areaHa, ndvi, iaf, fuenteIaf, kc, factor, necesitaMm, recibeMm, difMm, difPct, m3}], frase}
   */
  function aguaPorZona(P, R, sid, opts) {
    opts = opts || {}; if (!R || !R.dem || !R.dem.sectores) return null;
    const k = R.dem.sectores.findIndex(s => s.id === sid); if (k < 0) return null;
    const sec = (P.sectores || []).find(s => s.id === sid) || {}, dem = R.dem.sectores[k], kp = R.prog ? R.prog.findIndex(s => s.id === sid) : -1, prog = kp >= 0 ? R.prog[kp] : null, cfg = P.demanda || {};
    const base = { sector: sec.nombre || dem.nombre, variedad: sec.variedad || dem.variedad, periodo: opts.periodo || 'temporada', zonas: [], dominante: null, fechaZonas: null, recibeMm: NaN, frase: '' };
    const Zs = opts.zonas ? { fecha: opts.fecha || null, dominante: opts.dominante, zonas: opts.zonas } : zonasSector(P.ndvi && P.ndvi.porSector && P.ndvi.porSector[sid]);
    if (!Zs || !Zs.zonas.length) return Object.assign(base, { motivo: 'El sector aún no tiene zonas de vigor: calcula el NDVI en Satélite.' });
    const kcMax = cfg.kcMax ?? 1.6, rel = opts.rel !== undefined ? opts.rel : relacionPara(P, sec.variedad);
    const dominante = Zs.dominante != null ? Zs.dominante : Zs.zonas.reduce((a, z) => (z.areaHa || 0) > (a.areaHa || 0) ? z : a, Zs.zonas[0]).id;
    const zonas = Zs.zonas.map(z => {
      const med = esNum(z.iaf) ? { iaf: z.iaf, n: z.n } : iafMedidoZona(sec, z.id, cfg); let iaf = null, fuente = '–';
      if (med) { iaf = med.iaf; fuente = 'medido'; } else { const e = iafDeNDVI(z.ndvi, rel); if (esNum(e)) { iaf = e; fuente = 'estimado desde el NDVI'; } }
      const kc = iaf != null ? E.kcIAF(iaf, cfg.munitz) : esNum(z.ndvi) ? E.kcNDVI(z.ndvi, cfg.ndviKc) : NaN;
      return Object.assign({}, z, { iaf, fuenteIaf: fuente, kc: esNum(kc) ? E.clamp(kc, 0, kcMax) : NaN });
    });
    const zd = zonas.find(z => z.id === dominante) || zonas[0], kcD = zd.kc;
    zonas.forEach(z => { z.factor = esNum(z.kc) && kcD > 0 ? z.kc / kcD : NaN; });
    // semanas y días del período
    const sel = semanasPeriodo(R, dem, opts.periodo), rangos = sel.map(i => [R.semanas[i].inicio, R.semanas[i].fin]), enPeriodo = f => rangos.some(r => f >= r[0] && f <= r[1]);
    const dias = (dem.dias && dem.dias.length ? dem.dias.filter(d => enPeriodo(d.fecha)).map(d => ({ etc: d.etcAj, pef: d.pef || 0, dorm: d.etapaFeno === 'Dormancia' }))
      : sel.map(i => { const w = dem.semanas[i]; return { etc: w.etcAj, pef: w.pef || 0, dorm: w.etapaFeno === 'Dormancia' }; }));
    const necesita = f => dias.reduce((s, d) => s + Math.max(0, d.etc * (d.dorm || !esNum(f) ? 1 : f) - d.pef), 0);
    const ef = dem.efTotal || 1, area = (prog && prog.area) || dem.area || 0, efM3 = opts.efectivoM3 && kp >= 0 ? opts.efectivoM3[kp] : null;
    const recibePlan = prog && area > 0 ? sel.reduce((s, i) => s + ((efM3 ? efM3[i] : prog.semanas[i].m3) || 0) / (area * 10) * ef, 0) : NaN;
    const needDom = necesita(1), recibe = opts.recibe === 'dominante' ? needDom : recibePlan;
    zonas.forEach(z => {
      z.necesitaMm = esNum(z.factor) ? necesita(z.factor) : NaN; z.recibeMm = recibe;
      z.difMm = esNum(z.necesitaMm) && esNum(recibe) ? recibe - z.necesitaMm : NaN;
      z.difPct = esNum(z.difMm) && z.necesitaMm > 0 ? z.difMm / z.necesitaMm * 100 : NaN;
      z.m3 = esNum(z.difMm) ? z.difMm * (z.areaHa || 0) * 10 : NaN;
    });
    const res = Object.assign(base, { dominante, fechaZonas: Zs.fecha, recibeMm: recibe, zonas, nSemanas: sel.length, relacion: rel });
    res.frase = fraseAguaPorZona(res); return res;
  }
  /** Frase lista para la defensa a partir del resultado de aguaPorZona */
  function fraseAguaPorZona(res) {
    const z = (res.zonas || []).filter(q => esNum(q.kc) && esNum(q.difMm)).sort((a, b) => a.kc - b.kc), n = z.length; if (n < 2) return '';
    const nombreSec = String(res.sector || 'el sector'), art = /^sector\b/i.test(nombreSec) ? 'el ' : '', per = etqPeriodo(res.periodo);
    const etq = i => n === 2 ? ['chico', 'grande'][i] : i === 0 ? 'chico' : i === n - 1 ? 'grande' : (n === 3 ? 'medio' : 'intermedio');
    const verbo = q => Math.abs(q.difMm) < 0.5 ? 'recibe lo que necesita' : `recibe ${fmt(Math.abs(q.difMm))} mm ${q.difMm > 0 ? 'más' : 'menos'} de lo que necesita`;
    const cola = q => Math.abs(q.difMm) < 0.5 || !esNum(q.difPct) ? '' : ` (${signo(q.difPct)} %)`;
    const partes = z.map((q, i) => i === 0
      ? `la zona de follaje ${etq(i)} (${q.nombre.split(' · ')[0]} · ${fmt(q.areaHa, 1)} ha) ${verbo(q)} ${per}${cola(q)}${Math.abs(q.difMm) < 0.5 ? '' : `, unos ${fmt(Math.abs(q.m3))} m³`}`
      : `la de follaje ${etq(i)}${n > 3 && i > 0 && i < n - 1 ? ' (' + q.nombre.split(' · ')[0] + ')' : ''} ${verbo(q)}${cola(q)}`);
    return `En ${art}${nombreSec}${res.variedad ? ' (' + res.variedad + ')' : ''}, ${partes.join('; ')}.`;
  }

  const API = { MIN_PLANTAS, leerLargos, iafPlanta, iafZona, medicionIAFdeZona, ndviZonaCercano, zonasSector, iafMedidoZona, regresion, paresNDVIIAF, ajustarNDVIIAF, relacionPara, iafDeNDVI, semanasPeriodo, aguaPorZona, fraseAguaPorZona, fmtZona: fmt };
  Object.assign(E, API);
  if (nodo) { module.exports = API; return; }

  /* =====================================================================
     Parte 2 · Interfaz (solo navegador)
     ===================================================================== */
  const A = root.APP, IO = root.IO;
  const { $, $$, esc, n0, ico, toast, card } = A;
  const T = () => A.temp;
  const sectores = () => A.P.sectores;
  const secSel = key => { const l = sectores(); const t = T(); if (!l.length) return null; if (!l.some(s => s.id === t[key])) t[key] = l[0].id; return l.find(s => s.id === t[key]); };
  const fd = f => f ? f.slice(8, 10) + '-' + f.slice(5, 7) + '-' + f.slice(0, 4) : '–';
  const regDe = s => A.P.ndvi && A.P.ndvi.porSector && A.P.ndvi.porSector[s.id];
  const reajustar = () => { const r = ajustarNDVIIAF(A.P); if (r) A.P.demanda.ndviIaf = r; else delete A.P.demanda.ndviIaf; };
  const guardar = () => { reajustar(); A.cambio(); };
  const selSec = (id, key, sel) => `<label class="fld inline"><span>Sector</span><select data-${id}-sec>${sectores().map(x => `<option value="${esc(x.id)}" ${x.id === sel.id ? 'selected' : ''}>${esc(x.nombre)} · ${esc(x.variedad || '')}</option>`).join('')}</select></label>`;

  /* ---------- Tarjeta «Medición por zona de vigor» ---------- */
  A.medZonasHtml = () => card('Medición por zona de vigor', `<div data-mz-root></div>`, { id: 'card-medzonas' });
  function pintarMedZonas(root0) {
    const box = $('[data-mz-root]', root0); if (!box) return;
    const s = secSel('mzSec'), cfg = A.P.demanda; if (!s) { box.innerHTML = '<p class="muted small">Agrega sectores para medir por zona.</p>'; return; }
    s.medZonas = Array.isArray(s.medZonas) ? s.medZonas : [];
    const marco = marcoDe(s), zs = zonasSector(regDe(s));
    const res = (mi) => { const m = s.medZonas[mi], z = iafZona(m, s, cfg); return `<b>${n0(z.nPlantas)}</b> planta(s) · IAF medio <b>${n0(z.iaf, 2)}</b> · DE ${n0(z.sd, 2)} · LBP medio ${n0(z.lbp, 1)} cm · ${n0(z.brotesPlanta, 1)} brotes por planta${z.avisos.length ? ` <span class="aviso sol small">${esc(z.avisos[0])}.</span>` : ''}`; };
    const resumen = () => !s.medZonas.length ? '' : `<h4>Resumen por zona</h4><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Fecha</th><th>Zona</th><th>Plantas</th><th>IAF medio</th><th>DE</th><th>LBP medio (cm)</th><th>Brotes/planta</th><th>NDVI</th></tr></thead><tbody>${s.medZonas.map(m => { const z = iafZona(m, s, cfg), q = ((zs && zs.zonas) || []).find(x => x.id === m.zona); return `<tr><td>${esc(fd(m.fecha))}</td><td>${esc(q ? q.nombre : 'Z' + (m.zona + 1))}</td><td>${z.nPlantas}${z.suficiente ? '' : ' <span class="chip sol sm">&lt; 4</span>'}</td><td><b>${n0(z.iaf, 2)}</b></td><td>${n0(z.sd, 2)}</td><td>${n0(z.lbp, 1)}</td><td>${n0(z.brotesPlanta, 1)}</td><td>${m.ndvi === '' || m.ndvi == null ? '–' : n0(+m.ndvi, 3)}</td></tr>`; }).join('')}</tbody></table></div>`;
    const bloque = (m, mi) => {
      const zz = zonasSector(regDe(s), m.fecha), zonas = (zz ? zz.zonas : []).slice(); if (!zonas.some(q => q.id === m.zona)) zonas.push({ id: m.zona, nombre: 'Z' + (m.zona + 1) + ' (de otra imagen)', areaHa: NaN, ndvi: NaN });
      const op = zonas.map(q => `<option value="${q.id}" ${q.id === m.zona ? 'selected' : ''}>${esc(q.nombre)}${esNum(q.areaHa) ? ` · ${n0(q.areaHa, 2)} ha` : ''}${esNum(q.ndvi) ? ` · NDVI ${n0(q.ndvi, 2)}` : ''}${zz && q.id === zz.dominante ? ' · dominante' : ''}</option>`).join('');
      const filas = m.plantas.map((p, pi) => `<tr><td>${pi + 1}</td><td><select data-mz-mitad="${mi}:${pi}"><option value="0" ${p.mitad ? '' : 'selected'}>Planta entera</option><option value="1" ${p.mitad ? 'selected' : ''}>Media planta (×2)</option></select></td><td><input type="text" inputmode="decimal" data-mz-largos="${mi}:${pi}" value="${esc((p.largos || []).join(' '))}" placeholder="Ej.: 62 70,5 58 66 71 (separa con espacios)" style="width:100%;min-width:14em" aria-label="Largos de brote de la planta ${pi + 1} (cm)"></td><td data-mz-c="${mi}:${pi}"></td><td><button class="icon-btn" type="button" data-mz-delp="${mi}:${pi}" title="Quitar planta" aria-label="Quitar planta ${pi + 1}">${ico('basura')}</button></td></tr>`).join('');
      return `<details class="sp-sec" open data-mz-bloque="${mi}"><summary><b>${esc(fd(m.fecha))}</b> · ${esc((zonas.find(q => q.id === m.zona) || {}).nombre || 'Z' + (m.zona + 1))}</summary>
        <div class="row wrap"><label class="fld inline"><span>Fecha</span><input type="date" data-mz-f="${mi}" value="${esc(m.fecha)}"></label><label class="fld inline"><span>Zona</span><select data-mz-z="${mi}">${op}</select></label><label class="fld inline"><span>NDVI de la zona${m.ndviFecha && !m.ndviManual ? ' (imagen del ' + esc(fd(m.ndviFecha)) + ')' : ''}</span><input type="number" step="0.001" min="0" max="1" data-mz-ndvi="${mi}" value="${esc(m.ndvi == null ? '' : m.ndvi)}" style="width:7em"></label><button class="btn sm ghost" type="button" data-mz-del="${mi}">${ico('basura')} Quitar esta medición</button></div>
        ${m.ndvi === '' || m.ndvi == null ? '<p class="muted small">Sin imagen despejada a ±15 días: escribe el NDVI de la zona a mano para usar esta medición en la relación NDVI–IAF.</p>' : ''}
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Planta</th><th>Medí</th><th>Largos de brote (cm)</th><th>Brotes · AF planta · IAF</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>
        <div class="row wrap"><button class="btn sm" type="button" data-mz-addp="${mi}">${ico('mas')} Agregar planta</button></div>
        <p class="small" data-mz-res="${mi}">${res(mi)}</p></details>`;
    };
    const dom = zs ? zs.dominante : null, hayDom = s.medZonas.some(m => m.zona === dom && iafZona(m, s, cfg).nPlantas);
    box.innerHTML = `<p class="muted small">Evaluación por zona de vigor: en cada zona segmentada del sector mide al menos <b>4–5 plantas</b> (en Satélite → Puntos de muestreo elige «Cada zona de vigor»). En cada planta anota el largo (cm) de <b>todos los brotes</b>, o de media planta y se multiplica por 2. Con la relación de Costanza (largo → área foliar por brote) se calcula el IAF de la planta: AF planta ÷ (${n0(s.entreHilera || 2.2, 2)} × ${n0(s.sobreHilera || 0.8, 2)} m = ${n0(marco, 2)} m²). Es un dato opcional: no cambia el Kc del sector.</p>
      <div class="row wrap">${selSec('mz', 'mzSec', s)}<button class="btn sm primary" type="button" data-mz-new>${ico('mas')} Nueva medición de zona</button><button class="btn sm" type="button" data-mz-usar ${hayDom ? '' : 'disabled'} title="Agrega al método de IAF del sector (Mediciones de brotes) la última medición de la zona dominante. Solo al presionar el botón.">Usar la zona dominante como medición IAF del sector</button></div>
      ${zs ? `<p class="small muted">Zonas del sector (imagen del ${esc(fd(zs.fecha))}): ${zs.zonas.slice().sort((a, b) => a.rank - b.rank).map(q => `${esc(q.nombre)} · ${n0(q.areaHa, 2)} ha · NDVI ${n0(q.ndvi, 2)}${q.id === zs.dominante ? ' (dominante: la que decide el riego)' : ''}`).join(' | ')}</p>` : '<p class="aviso sol small">Este sector aún no tiene zonas de vigor (falta el NDVI en Satélite). Puedes anotar las mediciones y escribir el NDVI a mano.</p>'}
      ${s.medZonas.length ? s.medZonas.map(bloque).join('') : '<p class="muted small">Aún no hay mediciones por zona en este sector. Pulsa «Nueva medición de zona».</p>'}
      <div data-mz-sum>${resumen()}</div>`;
    // cálculo por planta (en vivo)
    const celda = (mi, pi) => { const m = s.medZonas[mi], c = $(`[data-mz-c="${mi}:${pi}"]`, box); if (!m || !c) return; const r = iafPlanta(m.plantas[pi], s, cfg); c.innerHTML = r.n ? `${r.brotes} brotes · ${n0(r.af, 3)} m² · <b>IAF ${n0(r.iaf, 2)}</b>` : '<span class="muted">–</span>'; };
    const refrescar = mi => { const e = $(`[data-mz-res="${mi}"]`, box); if (e) e.innerHTML = res(mi); s.medZonas[mi].plantas.forEach((p, pi) => celda(mi, pi)); const q = $('[data-mz-sum]', box); if (q) q.innerHTML = resumen(); };
    s.medZonas.forEach((m, mi) => m.plantas.forEach((p, pi) => celda(mi, pi)));
    const volver = () => { guardar(); pintarMedZonas(root0); pintarNdviIaf(root0); };
    const ndviAuto = m => { if (m.ndviManual) return; const r = ndviZonaCercano(regDe(s), m.zona, m.fecha, 15); m.ndvi = r ? +r.ndvi.toFixed(4) : ''; m.ndviFecha = r ? r.fecha : ''; };
    const par = a => a.split(':').map(Number);
    const sel = $('[data-mz-sec]', box); if (sel) sel.onchange = () => { T().mzSec = sel.value; pintarMedZonas(root0); };
    const nuevo = $('[data-mz-new]', box); if (nuevo) nuevo.onclick = () => {
      const f = hoy(), z0 = zs ? zs.zonas.slice().sort((a, b) => a.rank - b.rank)[0].id : 0, m = { id: 'mz' + Date.now().toString(36), fecha: f, zona: z0, ndvi: '', plantas: [0, 1, 2, 3, 4].map(() => ({ mitad: false, largos: [] })) }; ndviAuto(m);
      s.medZonas.push(m); if (A.bitacora) A.bitacora('demanda', `Agregó una medición por zona de vigor en «${s.nombre}»`); volver();
    };
    $$('[data-mz-f]', box).forEach(i => i.onchange = () => { const m = s.medZonas[+i.dataset.mzF]; if (!i.value) return; m.fecha = i.value; ndviAuto(m); volver(); });
    $$('[data-mz-z]', box).forEach(i => i.onchange = () => { const m = s.medZonas[+i.dataset.mzZ]; m.zona = +i.value; m.ndviManual = false; ndviAuto(m); volver(); });
    $$('[data-mz-ndvi]', box).forEach(i => i.onchange = () => { const m = s.medZonas[+i.dataset.mzNdvi], v = parseFloat(String(i.value).replace(',', '.')); if (i.value === '') { m.ndviManual = false; ndviAuto(m); } else if (esNum(v) && v >= 0 && v <= 1) { m.ndvi = v; m.ndviManual = true; } else return toast('El NDVI va entre 0 y 1', 'error'); volver(); });
    $$('[data-mz-mitad]', box).forEach(i => i.onchange = () => { const [mi, pi] = par(i.dataset.mzMitad); s.medZonas[mi].plantas[pi].mitad = i.value === '1'; refrescar(mi); guardar(); pintarNdviIaf(root0); });
    $$('[data-mz-largos]', box).forEach(i => { i.oninput = () => { const [mi, pi] = par(i.dataset.mzLargos); s.medZonas[mi].plantas[pi].largos = leerLargos(i.value); refrescar(mi); }; i.onchange = () => { guardar(); pintarNdviIaf(root0); }; });
    $$('[data-mz-addp]', box).forEach(b => b.onclick = () => { s.medZonas[+b.dataset.mzAddp].plantas.push({ mitad: false, largos: [] }); guardar(); pintarMedZonas(root0); });
    $$('[data-mz-delp]', box).forEach(b => b.onclick = () => { const [mi, pi] = par(b.dataset.mzDelp); s.medZonas[mi].plantas.splice(pi, 1); volver(); });
    $$('[data-mz-del]', box).forEach(b => b.onclick = () => { const mi = +b.dataset.mzDel, m = s.medZonas[mi]; A.eliminar220({ texto: `¿Quitar la medición por zona del <b>${esc(fd(m.fecha))}</b> de ${esc(s.nombre)}?`, txt: 'Quitar', msg: 'Medición quitada', bit: `Quitó una medición por zona de vigor del ${m.fecha} en «${s.nombre}»`, zona: 'demanda', hacer: () => { s.medZonas.splice(mi, 1); reajustar(); }, render: () => { pintarMedZonas(root0); pintarNdviIaf(root0); } }); });
    const usar = $('[data-mz-usar]', box); if (usar) usar.onclick = () => {
      const m = s.medZonas.filter(q => q.zona === dom && iafZona(q, s, cfg).nPlantas).sort((a, b) => b.fecha.localeCompare(a.fecha))[0]; if (!m) return;
      const e = medicionIAFdeZona(m, s, cfg); s.iafMediciones = s.iafMediciones || []; s.iafMediciones.push(e);
      if (A.bitacora) A.bitacora('demanda', `Usó la medición de la zona dominante (${m.fecha}) como medición IAF de «${s.nombre}»`);
      A.cambio(); toast(`Medición IAF agregada a ${s.nombre} (${fd(e.fecha)}, ${e.lbp.length} brotes). Para que el Kc use el IAF, elige el método «IAF» en el sector.`);
    };
  }

  /* ---------- Tarjeta «Relación NDVI–IAF» ---------- */
  A.ndviIafHtml = () => card('Relación NDVI–IAF', `<div data-ni-root></div>`, { id: 'card-ndviiaf' });
  const COLVAR = ['#2F6FD0', '#D2343A', '#79B530', '#E5A100', '#7B2CBF', '#00A6A6'];
  function scatterSVG(pares, reg, vars) {
    const W = 560, H = 300, m = { l: 48, r: 14, t: 12, b: 40 }, xs = pares.map(p => p.x), ys = pares.map(p => p.y);
    const x0 = Math.floor((Math.min(...xs) - 0.03) * 20) / 20, x1 = Math.ceil((Math.max(...xs) + 0.03) * 20) / 20, y0 = 0, y1 = Math.max(1, Math.ceil(Math.max(...ys) * 2 + 0.2) / 2);
    const sx = v => m.l + (v - x0) / (x1 - x0 || 1) * (W - m.l - m.r), sy = v => H - m.b - (v - y0) / (y1 - y0 || 1) * (H - m.t - m.b);
    const tx = [], ty = []; for (let v = x0; v <= x1 + 1e-9; v += 0.05) tx.push(v); for (let v = y0; v <= y1 + 1e-9; v += y1 > 4 ? 1 : 0.5) ty.push(v);
    const lin = reg ? `<line x1="${sx(x0)}" y1="${sy(reg.a * x0 + reg.b)}" x2="${sx(x1)}" y2="${sy(reg.a * x1 + reg.b)}" stroke="#D2343A" stroke-width="2" stroke-dasharray="6 4"/>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Dispersión NDVI contra IAF" style="max-width:640px">${tx.map(v => `<line x1="${sx(v)}" y1="${m.t}" x2="${sx(v)}" y2="${H - m.b}" stroke="#e3e6e1" stroke-width="1"/><text x="${sx(v)}" y="${H - m.b + 14}" font-size="10" text-anchor="middle" fill="#5b655f">${v.toFixed(2).replace('.', ',')}</text>`).join('')}${ty.map(v => `<line x1="${m.l}" y1="${sy(v)}" x2="${W - m.r}" y2="${sy(v)}" stroke="#e3e6e1" stroke-width="1"/><text x="${m.l - 6}" y="${sy(v) + 3}" font-size="10" text-anchor="end" fill="#5b655f">${v.toFixed(1).replace('.', ',')}</text>`).join('')}
      <text x="${(W + m.l) / 2}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#2b332e">NDVI de la zona</text><text transform="translate(12 ${(H - m.b + m.t) / 2}) rotate(-90)" font-size="11" text-anchor="middle" fill="#2b332e">IAF medido</text>${lin}
      ${pares.map(p => `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="5.5" fill="${COLVAR[Math.max(0, vars.indexOf(p.variedad)) % COLVAR.length]}" stroke="#fff" stroke-width="1.5"><title>${esc(p.sector)} · Z${p.zona + 1} · NDVI ${p.x.toFixed(3)} · IAF ${p.y.toFixed(2)} (${p.n} plantas)</title></circle>`).join('')}</svg>`;
  }
  function pintarNdviIaf(root0) {
    const box = $('[data-ni-root]', root0); if (!box) return;
    const P = A.P, t = T(), vars = [...new Set(P.sectores.map(s => s.variedad).filter(Boolean))], vsel = t.niVar && vars.includes(t.niVar) ? t.niVar : '';
    const pares = paresNDVIIAF(P, vsel), reg = regresion(pares), rel = P.demanda.ndviIaf;
    const salida = !pares.length ? '<p class="muted small">Aún no hay mediciones por zona con NDVI. Mide plantas en cada zona (tarjeta de arriba) y aquí aparecerá la relación.</p>'
      : `${reg ? `<div class="formula-box"><b>Ecuación:</b> <code>IAF = ${fmt(reg.a, 2)} · NDVI ${reg.b < 0 ? '−' : '+'} ${fmt(Math.abs(reg.b), 2)}</code> · R² = <b>${fmt(reg.r2, 2)}</b> · n = <b>${reg.n}</b> zonas${reg.n < 6 ? ' <span class="muted">(pocos pares: úsala como referencia)</span>' : ''}</div>` : `<p class="aviso sol small">Hay ${pares.length} par(es); se necesitan al menos 3 mediciones de zona con NDVI distintos para ajustar la recta.</p>`}
        ${scatterSVG(pares, reg, vars)}${vars.length > 1 && !vsel ? `<p class="small">${vars.filter(v => pares.some(p => p.variedad === v)).map(v => `<i class="sw" style="background:${COLVAR[vars.indexOf(v) % COLVAR.length]}"></i>${esc(v)}`).join(' &nbsp; ')}</p>` : ''}
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Variedad</th><th>Zona</th><th>Fecha</th><th>Plantas</th><th>NDVI</th><th>IAF medido</th>${reg ? '<th>IAF según la recta</th>' : ''}</tr></thead><tbody>${pares.map(p => `<tr><td>${esc(p.sector)}</td><td>${esc(p.variedad || '')}</td><td>Z${p.zona + 1}</td><td>${esc(fd(p.fecha))}</td><td>${p.n}</td><td>${n0(p.x, 3)}</td><td>${n0(p.y, 2)}</td>${reg ? `<td>${n0(reg.a * p.x + reg.b, 2)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
    box.innerHTML = `<p class="muted small">Junta las mediciones de zona de toda la finca (NDVI de la zona en la imagen despejada más cercana, IAF de las plantas medidas) y ajusta una recta por mínimos cuadrados: así la imagen satelital se puede leer como IAF. Con 3 o más pares se guarda en el proyecto y se usa para estimar el IAF de las zonas sin medición en «Agua por zona de vigor». No cambia el Kc del sector.</p>
      <div class="row wrap"><label class="fld inline"><span>Variedad</span><select data-ni-var><option value="">Todas</option>${vars.map(v => `<option value="${esc(v)}" ${v === vsel ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>${rel && esNum(rel.a) ? `<span class="muted small">Guardada en el proyecto: IAF = ${fmt(rel.a, 2)}·NDVI ${rel.b < 0 ? '−' : '+'} ${fmt(Math.abs(rel.b), 2)} (R² ${fmt(rel.r2, 2)}, n = ${rel.n}) · ${esc(fd(rel.fecha))}</span>` : ''}${pares.length ? `<button class="btn sm" type="button" data-ni-xls>${ico('bajar')} Descargar Excel</button>` : ''}</div>${salida}`;
    const v = $('[data-ni-var]', box); if (v) v.onchange = () => { T().niVar = v.value; pintarNdviIaf(root0); };
    const x = $('[data-ni-xls]', box); if (x) x.onclick = () => IO.exportXLSX(`Relacion_NDVI_IAF${vsel ? '_' + vsel : ''}.xlsx`, { 'NDVI–IAF': [['Sector', 'Variedad', 'Zona', 'Fecha', 'Plantas', 'NDVI', 'IAF medido']].concat(pares.map(p => [p.sector, p.variedad, 'Z' + (p.zona + 1), p.fecha, p.n, +p.x.toFixed(4), +p.y.toFixed(3)])), 'Ajuste': [['a (pendiente)', 'b (intercepto)', 'R²', 'n'], reg ? [+reg.a.toFixed(4), +reg.b.toFixed(4), +reg.r2.toFixed(4), reg.n] : ['', '', '', pares.length]] });
  }

  /* ---------- Tarjeta «Agua por zona de vigor» (Demanda) ---------- */
  A.aguaZonaHtml = () => card('Agua por zona de vigor', `<div data-az-root></div>`, { id: 'card-aguazona' });
  function pintarAguaZona(root0) {
    const box = $('[data-az-root]', root0); if (!box) return;
    const P = A.P, R = A.R, t = T(); if (!R || !R.dem) { box.innerHTML = '<p class="muted small">Calculando…</p>'; return; }
    const s = secSel('azSec'); if (!s) { box.innerHTML = '<p class="muted small">Agrega sectores.</p>'; return; }
    const meses = [...new Set(R.semanas.map(w => w.inicio.slice(0, 7)).concat(R.semanas.map(w => w.fin.slice(0, 7))))].sort(), per = t.azPer || 'temporada', rec = t.azRec || 'plan';
    const r = aguaPorZona(P, R, s.id, { periodo: per, recibe: rec, efectivoM3: A.efectivo ? A.efectivo(R, P) : null });
    const encab = `<p class="muted small">El sector se riega con el Kc de su zona dominante (la de mayor superficie). Las otras zonas reciben la misma lámina aunque su follaje pida más o menos agua. Aquí se compara lo que necesita cada zona (ETc del sector × Kc de la zona ÷ Kc de la zona dominante, menos la lluvia efectiva) con lo que recibe. Kc de la zona: Munitz (0,54·IAF + 0,16) si hay IAF medido o estimado con la relación NDVI–IAF; si no, Al-Bakri (1,048·NDVI − 0,080).</p>
      <div class="row wrap">${selSec('az', 'azSec', s)}<label class="fld inline"><span>Período</span><select data-az-per><option value="temporada" ${per === 'temporada' ? 'selected' : ''}>Temporada</option><option value="brotacion" ${per === 'brotacion' ? 'selected' : ''}>Desde brotación</option>${meses.map(m => `<option value="${m}" ${per === m ? 'selected' : ''}>${esc(etqPeriodo(m).replace(/^en /, ''))}</option>`).join('')}</select></label><label class="fld inline"><span>Recibe</span><select data-az-rec><option value="plan" ${rec === 'plan' ? 'selected' : ''}>Lo que riega el plan del productor</option><option value="dominante" ${rec === 'dominante' ? 'selected' : ''}>Lo que necesita la zona dominante</option></select></label>${r && r.zonas.length ? `<button class="btn sm" type="button" data-az-xls>${ico('bajar')} Descargar Excel</button>` : ''}</div>`;
    if (!r || !r.zonas.length) { box.innerHTML = encab + `<p class="aviso sol small">${esc((r && r.motivo) || 'Sin datos para este sector.')}</p>`; enlazarAZ(box, root0, null); return; }
    const dz = r.zonas.find(z => z.id === r.dominante);
    let rd = null; if (rec === 'plan') { const q = aguaPorZona(P, R, s.id, { periodo: per, recibe: 'dominante' }); if (q && esNum(q.recibeMm) && q.recibeMm > 0 && esNum(r.recibeMm) && Math.abs(r.recibeMm / q.recibeMm - 1) > 0.05) rd = q; }
    const chip = z => !esNum(z.difMm) ? '–' : `<span class="chip ${Math.abs(z.difMm) < 0.5 ? 'verde' : z.difMm > 0 ? 'sol' : 'coral'} sm">${signo(z.difMm)} mm</span>`;
    box.innerHTML = encab + `<p class="small"><b>Este sector se riega según la zona ${esc(dz ? dz.nombre : '')}${dz ? ', la de mayor superficie' : ''}</b> (${esc(etqPeriodo(per).replace(/^en la /, 'la ').replace(/^en /, ''))}; imagen del ${esc(fd(r.fechaZonas))}). Recibe ${fmt(r.recibeMm)} mm netos.</p>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Zona</th><th>Superficie (ha)</th><th>NDVI</th><th>IAF</th><th>Kc</th><th>Necesita (mm)</th><th>Recibe (mm)</th><th>Diferencia (mm)</th><th>Diferencia (%)</th><th>m³ de más / de menos</th></tr></thead><tbody>${r.zonas.slice().sort((a, b) => a.rank - b.rank).map(z => `<tr><td>${esc(z.nombre)}${z.id === r.dominante ? ' <small class="muted">dom.</small>' : ''}</td><td>${n0(z.areaHa, 2)}</td><td>${n0(z.ndvi, 3)}</td><td>${z.iaf != null ? n0(z.iaf, 2) : '–'} <small class="muted">${z.iaf != null ? esc(z.fuenteIaf) : ''}</small></td><td>${n0(z.kc, 2)}</td><td>${n0(z.necesitaMm, 0)}</td><td>${n0(z.recibeMm, 0)}</td><td>${chip(z)}</td><td>${esNum(z.difPct) ? signo(z.difPct, 0) + ' %' : '–'}</td><td>${esNum(z.m3) ? signo(z.m3, 0) + ' m³' : '–'}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small"><span class="chip sol sm">+</span> la zona recibe más agua de la que necesita (amarillo) · <span class="chip coral sm">−</span> recibe menos (coral). m³ = diferencia en mm × superficie de la zona × 10. ${r.zonas.some(z => z.fuenteIaf === 'estimado desde el NDVI') ? 'IAF «estimado» = a·NDVI + b de la relación NDVI–IAF de la finca. ' : ''}${r.zonas.every(z => z.fuenteIaf === '–') ? 'Sin IAF medido ni relación NDVI–IAF: el Kc de cada zona sale del NDVI (Al-Bakri). ' : ''}</p>
      ${r.frase ? `<div class="aviso" data-az-frase><b>Frase para la defensa:</b> ${esc(r.frase)}</div>` : ''}${rd ? `<p class="aviso sol small" data-az-desv>El plan aplica <b>${fmt(r.recibeMm)} mm</b> netos, el ${fmt(r.recibeMm / rd.recibeMm * 100)} % de los ${fmt(rd.recibeMm)} mm que necesita la zona dominante: las diferencias de arriba incluyen ${r.recibeMm < rd.recibeMm ? 'el déficit' : 'el exceso'} del plan además del efecto del follaje. Solo por el follaje (si se regara lo que necesita la zona dominante): ${esc(rd.frase)}</p>` : ''}`;
    enlazarAZ(box, root0, r);
  }
  function enlazarAZ(box, root0, r) {
    const t = T(), rep = () => pintarAguaZona(root0);
    const a = $('[data-az-sec]', box); if (a) a.onchange = () => { t.azSec = a.value; rep(); };
    const b = $('[data-az-per]', box); if (b) b.onchange = () => { t.azPer = b.value; rep(); };
    const c = $('[data-az-rec]', box); if (c) c.onchange = () => { t.azRec = c.value; rep(); };
    const x = $('[data-az-xls]', box); if (x && r) x.onclick = () => {
      const r1 = v => esNum(v) ? Math.round(v * 100) / 100 : '';
      IO.exportXLSX(`Agua_por_zona_${String(r.sector).replace(/\W+/g, '_')}.xlsx`, { 'Agua por zona': [['Sector', 'Variedad', 'Período', 'Zona', 'Superficie (ha)', 'NDVI', 'IAF', 'Origen del IAF', 'Kc', 'Necesita (mm netos)', 'Recibe (mm netos)', 'Diferencia (mm)', 'Diferencia (%)', 'm³ de más (+) / de menos (−)']].concat(r.zonas.slice().sort((p, q) => p.rank - q.rank).map(z => [r.sector, r.variedad, etqPeriodo(r.periodo), z.nombre, r1(z.areaHa), r1(z.ndvi), r1(z.iaf), z.fuenteIaf, r1(z.kc), r1(z.necesitaMm), r1(z.recibeMm), r1(z.difMm), r1(z.difPct), r1(z.m3)])).concat([[], ['Frase', r.frase]]) });
    };
  }

  /* ---------- Enganche en Demanda / Métodos y parámetros (se agrega al final; no cambia lo existente) ---------- */
  const dm = A.vistas && A.vistas.demanda;
  if (dm) {
    const r0 = dm.render, s0 = dm.salidas;
    dm.render = function (el) {
      const r = r0.apply(this, arguments);
      try {
        if (!A.P.sectores.length || !el.querySelector('.card')) return r;
        if (A.vista === 'metodos') { const m = el.querySelector(':scope > #m213'); if (m && !el.querySelector('#card-medzonas')) { m.insertAdjacentHTML('afterend', A.medZonasHtml() + A.ndviIafHtml()); pintarMedZonas(el); pintarNdviIaf(el); } }
        else if (A.vista === 'demanda' && !el.querySelector('#card-aguazona')) { el.insertAdjacentHTML('beforeend', A.aguaZonaHtml()); pintarAguaZona(el); }
      } catch (e) { console.error('zonas v2.42', e); }
      return r;
    };
    dm.salidas = function (el) { const r = s0.apply(this, arguments); try { if (A.vista === 'demanda' && el && el.querySelector('#card-aguazona')) pintarAguaZona(el); } catch (e) { console.error('zonas v2.42', e); } return r; };
  }
  A.zonas242 = { pintarMedZonas, pintarNdviIaf, pintarAguaZona };
})(typeof window !== 'undefined' ? window : globalThis);
