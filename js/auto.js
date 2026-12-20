/* Water Budget · Actualización automática de índices Sentinel-2 (v2.10)
 * Al abrir la finca (y cada 6 h, y tras dibujar o modificar un sector) busca las escenas de la temporada que aún no se han revisado,
 * lee el % de nubes DENTRO de los sectores con la banda SCL, calcula solo las despejadas y guarda la serie por fecha (media, dominante, k, silueta,
 * medias por zona, todos los índices). Los mapas por píxel siguen limitados a los 4 más recientes (ver registrarNDVI).
 * Memoria en P.ndvi.auto = {activo, desde, umbral, revisadas:{idEscena:'ok'|'nublada'|'error'|'fuera'}, info:{idEscena:[fecha, %nubes]}, firmas:{sid:firma}, ultimaRevision}.
 * Las funciones puras (sin DOM) se exportan para las pruebas de Node. */
(function (root) {
  'use strict';
  const UMBRAL_DEF = 20, MIN_PIX = 3, MAX_SIN_DATO = 0.5, RELLENO_DIAS = 10, MOSAICO_V = 1, CADA_MS = 6 * 3600 * 1000, INICIO_MMDD = '07-01';
  const iso = d => (d || new Date()).toISOString().slice(0, 10);

  /* ---------- Funciones puras ---------- */
  /** Inicio del año agrícola (1 de julio por defecto) que contiene a la fecha `hoy` */
  function inicioTemporada(hoy, mmdd) {
    mmdd = mmdd || INICIO_MMDD; const y = +hoy.slice(0, 4), m = +hoy.slice(5, 7), mi = +mmdd.slice(0, 2);
    return `${m >= mi ? y : y - 1}-${mmdd}`;
  }
  /** Inicio de la temporada anterior a la que contiene `hoy` (v2.21: el cálculo automático cubre por defecto desde ahí) */
  function inicioTempAnterior(hoy, mmdd) { const i = inicioTemporada(hoy, mmdd); return `${+i.slice(0, 4) - 1}${i.slice(4)}`; }
  /** Configuración efectiva (con valores por defecto) a partir de P.ndvi.auto. Sin «desde» manual: inicio de la temporada anterior */
  function config(au, hoy) {
    au = au || {}; const u = au.umbral === '' || au.umbral == null ? NaN : +au.umbral;
    return { activo: au.activo !== false, desde: /^\d{4}-\d\d-\d\d$/.test(au.desde || '') ? au.desde : inicioTempAnterior(hoy || iso()), umbral: isFinite(u) ? Math.max(0, Math.min(100, u)) : UMBRAL_DEF };
  }
  /** Decide si una escena sirve: % de nubes agrupado de los sectores ≤ umbral, y solo cuentan los sectores con ≥ minPix píxeles válidos.
   *  porSector: {sid:{total, nubes}} (píxeles de 10 m dentro del sector y cuántos son nube/sombra según SCL) */
  function evaluarNubes(porSector, umbral, minPix) {
    minPix = minPix == null ? MIN_PIX : minPix; let total = 0, nubes = 0; const sids = [];
    // v2.36: los píxeles SIN DATO (borde de escena / del barrido de la órbita) no son nubes: no entran al % de nubes, y un sector con más de la mitad sin dato en todas las escenas de la fecha no se calcula (saldría casi vacío)
    Object.keys(porSector || {}).forEach(id => { const q = porSector[id]; if (!q || !(q.total > 0)) return; const sd = q.sinDato || 0; if (sd / q.total > MAX_SIN_DATO) return; total += q.total - sd; nubes += q.nubes; if (q.total - sd - q.nubes >= minPix) sids.push(id); });
    const pct = total ? nubes / total * 100 : 100;
    return { pct, sids, aceptada: total > 0 && pct <= umbral && sids.length > 0 };
  }
  /** v2.36: fechas de los mapas guardados (Sentinel-2 con escena conocida) que se calcularon con una sola escena, sin registro de cobertura (m.cob): se recalculan una vez con el mosaico */
  function mapasSinMosaico(P) {
    const mp = (P.ndvi && P.ndvi.mapas) || {}; return Object.keys(mp).filter(f => { const m = mp[f]; return m && (!m.cob || m.comp == null) && m.escena && m.escena.id && /^Sentinel/.test(m.fuente || ''); }).sort().reverse();
  }
  /** Escenas que hay que mirar, de la más reciente a la más antigua: sin revisar, con error (se reintenta) o «nublada» con un % menor al umbral actual (se subió el umbral) */
  function pendientes(escenas, au, umbral) {
    const rev = (au && au.revisadas) || {}, info = (au && au.info) || {};
    return (escenas || []).filter(e => {
      const st = rev[e.id]; if (!st || st === 'error') return true;
      if (st === 'nublada') { const p = info[e.id] && info[e.id][1]; return p != null && p <= umbral; }
      return false;
    }).sort((a, b) => b.fecha.localeCompare(a.fecha));
  }
  /** Firma corta de una geometría (cambia si se modifica algún vértice a más de ~0,1 m) */
  function firmaGeom(g) {
    if (!g) return ''; const s = JSON.stringify(g.coordinates, (k, v) => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v); let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + '.' + s.length;
  }
  const tieneFecha = (P, sid, f) => { const r = (P.ndvi.porSector || {})[sid]; return !!(r && (r.serie || []).some(x => x.fecha === f)); };
  /** Sectores dibujados que aún no tienen entrada en la serie para la fecha (si ya está, otra persona o una corrida anterior la calculó: no se duplica) */
  function sectoresFaltantes(P, fecha) { return (P.sectores || []).filter(s => s.geom && !tieneFecha(P, s.id, fecha)); }
  /** Compara las firmas guardadas con las geometrías actuales. Si algún sector cambió: borra de la serie sus fechas de Sentinel y olvida lo revisado
   *  (las escenas se vuelven a mirar, pero solo se calculan los sectores sin dato). Devuelve los ids cambiados (sin firma previa = sector nuevo) */
  function aplicarGeometrias(P) {
    const au = P.ndvi.auto = P.ndvi.auto || {}, act = {}; (P.sectores || []).forEach(s => { if (s.geom) act[s.id] = firmaGeom(s.geom); });
    const prev = au.firmas, cambiados = prev ? Object.keys(act).filter(id => prev[id] !== act[id]) : [];
    cambiados.forEach(id => { const r = (P.ndvi.porSector || {})[id]; if (r && r.serie) r.serie = r.serie.filter(x => !/^Sentinel/.test(x.fuente || '')); });
    if (cambiados.length) { au.revisadas = {}; au.info = {}; }
    au.firmas = act; return cambiados;
  }
  /** Última fecha con imagen Sentinel en la serie de algún sector */
  function ultimaImagen(P) {
    let u = null; Object.values((P.ndvi && P.ndvi.porSector) || {}).forEach(r => (r.serie || []).forEach(x => { if (/^Sentinel/.test(x.fuente || '') && (!u || x.fecha > u)) u = x.fecha; })); return u;
  }
  /** v2.43: fechas con alguna entrada Sentinel en la serie (de `desde` en adelante) y la procedencia guardada de cada una ({} = calculada antes de v2.43, copia AWS) */
  function fechasCalculadas(P, desde) {
    const s = new Set(); Object.values((P.ndvi && P.ndvi.porSector) || {}).forEach(r => (r.serie || []).forEach(x => { if (/^Sentinel/.test(x.fuente || '') && x.fecha >= (desde || '')) s.add(x.fecha); })); return [...s].sort();
  }
  const procFecha = (P, f) => (P.ndvi && P.ndvi.proc && P.ndvi.proc[f]) || {};
  /** Escenas de Copernicus (forzar = true) de las fechas calculadas desde `desde` cuya fuente no es Copernicus: lo que «Recalcular con Copernicus» pone en la cola */
  function fechasParaCdse(P, escenas, desde) {
    const hechas = new Set(fechasCalculadas(P, desde));
    return (escenas || []).filter(e => e.proveedor === 'cdse' && hechas.has(e.fecha) && procFecha(P, e.fecha).src !== 'cdse').map(e => Object.assign({}, e, { forzar: true }));
  }
  // v2.26: lo pesado (mapas, fotos, CEM, lecturas) vive en documentos aparte (las series sí cuentan: la compactación actúa sobre ellas); el límite de la nube aplica al documento principal
  const tamanoBytes = P => { const Al = (typeof Almacen !== 'undefined' && Almacen) || (typeof require === 'function' ? (() => { try { return require('./almacen.js'); } catch (e) { return null; } })() : null); return JSON.stringify(Al ? Al.extraer(P, new Set(['mapas', 'sondas', 'fotos', 'cem'])).principal : P).length; };

  /* ---------- Espacio: temporadas, tamaño y compactación (v2.21) ---------- */
  const LIM_COMPACTAR = 6e6, LIM_NUBE = 8.4e6, LIM_LLENO = 7.9e6; // CHUNK 700 kB × MAX_PARTES 12 (auth.js) = 8,4 MB
  const r3 = v => typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : v;
  const etiquetaTemporada = ini => `${ini.slice(0, 4)}–${String(+ini.slice(0, 4) + 1).slice(2)}`;
  /** Entrada de serie compacta: NDVI completo (media, dominante, k, silueta, medias por zona) y de los demás índices solo media y dominante, a 3 decimales.
   *  Marca c:1. Es idempotente y no toca lo que usan gráficos, Kc←NDVI, evolución, objetivo 4 ni comparar con histórico. */
  function compactarEntrada(x) {
    if (!x || x.c) return x;
    const o = { fecha: x.fecha, fuente: x.fuente, n: x.n, nubesPct: x.nubesPct != null ? Math.round(x.nubesPct * 10) / 10 : undefined, nubosa: x.nubosa, ndviMedio: r3(x.ndviMedio), ndviDom: r3(x.ndviDom),
      k: x.k, silueta: r3(x.silueta), kAuto: x.kAuto, homogeneo: x.homogeneo, manual: x.manual, dominante: x.dominante, silScores: [],
      clusters: (x.clusters || []).map(c => ({ id: c.id, n: c.n, areaHa: r3(c.areaHa), media: r3(c.media), min: r3(c.min), max: r3(c.max), sd: r3(c.sd) })), c: 1 };
    if (x.ind) { o.ind = {}; Object.keys(x.ind).forEach(k => { const m = x.ind[k] && x.ind[k].media; if (m != null) o.ind[k] = { media: r3(m) }; }); }
    if (x.gr) { o.gr = {}; Object.keys(x.gr).forEach(k => { const g = x.gr[k]; if (g && g.domMedia != null) o.gr[k] = { domMedia: r3(g.domMedia), dominante: g.dominante, k: g.k }; }); }
    Object.keys(o).forEach(k => { if (o[k] === undefined) delete o[k]; });
    return o;
  }
  /** Compacta las series de las temporadas anteriores a la que contiene `hoy`. Devuelve cuántas entradas compactó */
  function compactarAnteriores(P, hoy) {
    const ini = inicioTemporada(hoy || iso()); let n = 0;
    Object.values((P.ndvi && P.ndvi.porSector) || {}).forEach(r => { if (!r.serie) return; r.serie = r.serie.map(x => { if (x.c || x.fecha >= ini) return x; n++; return compactarEntrada(x); }); });
    return n;
  }
  /** Si el proyecto pasa de ~6 MB, compacta las temporadas anteriores. Devuelve {antes, despues, compactadas} */
  function compactarSiHaceFalta(P, hoy, limite) {
    const antes = tamanoBytes(P); if (antes <= (limite || LIM_COMPACTAR)) return { antes, despues: antes, compactadas: 0 };
    const compactadas = compactarAnteriores(P, hoy); return { antes, despues: compactadas ? tamanoBytes(P) : antes, compactadas };
  }
  /** Fechas y bytes de la serie por temporada agrícola (más reciente primero) */
  function resumenTemporadas(P, hoy) {
    const act = inicioTemporada(hoy || iso()), mp = new Map();
    Object.values((P.ndvi && P.ndvi.porSector) || {}).forEach(r => (r.serie || []).forEach(x => {
      const ini = inicioTemporada(x.fecha), q = mp.get(ini) || { ini, fechas: new Set(), bytes: 0, compactas: 0 }; q.fechas.add(x.fecha); q.bytes += JSON.stringify(x).length + 1; if (x.c) q.compactas++; mp.set(ini, q);
    }));
    return [...mp.values()].sort((a, b) => b.ini.localeCompare(a.ini)).map(q => ({ ini: q.ini, etiqueta: etiquetaTemporada(q.ini), actual: q.ini === act, fechas: q.fechas.size, bytes: q.bytes, compactas: q.compactas }));
  }
  /** Estimación para «Calcular historial completo»: fechas con imagen despejada, minutos y MB. kb = bytes compactos por fecha; seg = segundos por escena */
  function estimarHistorial(desde, hoy, o) {
    o = o || {}; const dias = Math.max(0, (Date.parse(hoy) - Date.parse(desde)) / 864e5), escenas = Math.round(dias / 5 * 0.9), fechas = Math.round(escenas * (o.fracOk == null ? 0.45 : o.fracOk));
    return { escenas, fechas, minutos: Math.round(escenas * (o.seg || 8) / 60), mb: +(fechas * (o.bytesFecha || 6000) / 1e6).toFixed(1) };
  }
  const conteo = au => { const c = { ok: 0, nublada: 0, error: 0, fuera: 0 }; Object.values((au && au.revisadas) || {}).forEach(v => { if (c[v] != null) c[v]++; }); return c; };

  const API = { fechasCalculadas, procFecha, fechasParaCdse, inicioTemporada, inicioTempAnterior, compactarEntrada, compactarAnteriores, compactarSiHaceFalta, resumenTemporadas, estimarHistorial, etiquetaTemporada, LIM_COMPACTAR, LIM_NUBE, LIM_LLENO, config, evaluarNubes, MAX_SIN_DATO, RELLENO_DIAS, MOSAICO_V, mapasSinMosaico, pendientes, firmaGeom, sectoresFaltantes, aplicarGeometrias, ultimaImagen, tamanoBytes, conteo, UMBRAL_DEF, MIN_PIX };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.Auto = API;

  /* ---------- Orquestador (navegador) ---------- */
  const A = root.APP, E = root.Engine, Geo = root.Geo;
  const { $, $$, esc, n0, toast, ico } = A;
  const T = A.temp.auto = { corriendo: false, hechas: 0, total: 0, rerun: false, error: null, reint: 0, lleno: false, t0: 0, revisadas: 0 };
  const pausa = ms => new Promise(r => setTimeout(r, ms));
  let precal = {}, consumidas = [], todasEsc = [];   // resultados del precálculo en la nube leídos en esta pasada / ya incorporados (se borran de la nube al guardar)
  let tPasada = null, tGeom = null, tReint = null, cadena = Promise.resolve(), intervalo = null;
  /** v2.22: en una finca nueva (sin imágenes ni escenas revisadas) la primera búsqueda se confirma con el usuario */
  const esNueva = (P, au) => au.confirmado === undefined && !Object.keys(au.revisadas || {}).length && !Object.values(P.ndvi.porSector || {}).some(r => (r.serie || []).length);
  const confirmarBusqueda = () => { const au = memoria(A.P); if (au.confirmado !== true) { au.confirmado = true; A.cambio(); } };
  const memoria = P => { const au = P.ndvi.auto = P.ndvi.auto || {}; au.revisadas = au.revisadas || {}; au.info = au.info || {}; return au; };
  const puedeCalcular = () => !!(A.P && A.puedeEditar && A.puedeEditar());
  const exclusivo = f => (cadena = cadena.then(f, f));

  function marcar(P, esc_, estado, pct) {
    const au = memoria(P); au.revisadas[esc_.id] = estado; au.info[esc_.id] = [esc_.fecha, pct == null || !isFinite(pct) ? null : Math.round(pct)];
  }

  /** Revisa una escena: lee las nubes de los sectores sin dato, calcula si está despejada y guarda la serie */
  async function procesar(P, esc_, cfg, dil, todas, forzar) {
    const faltan = forzar ? (P.sectores || []).filter(s => s.geom) : sectoresFaltantes(P, esc_.fecha);
    if (!faltan.length) { marcar(P, esc_, 'ok', null); return 'ok'; }
    if (esc_.cubre === false && !forzar) { marcar(P, esc_, 'fuera', esc_.nubes); return 'fuera'; }
    let sids, pct, res;
    const opc = A.opcionesCalc(); if (opc.relleno && opc.compuestoDias > 0 && todas) opc.rellenoEscenas = Geo.vecinasRelleno(todas, esc_.fecha, opc.compuestoDias, 10, 85);   // v2.36.1: compuesto temporal (±15 días por defecto, hasta ±30)
    const pc = !forzar && !opc.relleno && precal[esc_.id] && precal[esc_.id].mos === MOSAICO_V ? precal[esc_.id] : null;   // v2.32 (C3): ya calculada por GitHub Actions con el mismo algoritmo (v2.36: solo si usó el mosaico de la fecha y sin relleno)
    if (pc && pc.umbral === cfg.umbral && pc.estado === 'nublada') { marcar(P, esc_, 'nublada', pc.pct); consumidas.push(pc); return 'nublada'; }
    if (pc && pc.estado === 'ok' && pc.res && pc.res.porSector && pc.firmas && (pc.dil == null || pc.dil === dil)) {
      const ok = faltan.filter(s => pc.res.porSector[s.id] && pc.firmas[s.id] === firmaGeom(s.geom)).map(s => s.id);   // solo sectores cuya geometría no cambió
      if (ok.length) { const k = new Set(ok); res = pc.res; Object.keys(res.porSector).forEach(id => { if (!k.has(id)) delete res.porSector[id]; }); res.pix = (res.pix || []).filter(p => k.has(p.sid)); pct = pc.pct; consumidas.push(pc); }
    }
    if (!res) try {
      const nub = await Geo.nubesSectoresEscena(esc_, faltan, opc);
      if (nub) { const ev = evaluarNubes(nub.porSector, cfg.umbral, MIN_PIX); pct = ev.pct; if (!ev.aceptada) { marcar(P, esc_, 'nublada', pct); return 'nublada'; } sids = new Set(ev.sids); }
      else { pct = esc_.nubes; if (pct > cfg.umbral) { marcar(P, esc_, 'nublada', pct); return 'nublada'; } sids = new Set(faltan.map(s => s.id)); }
    } catch (e) { console.warn('auto SCL', esc_.fecha, e.message); return 'error'; }
    if (!res) try { res = await Geo.indicesEscena(esc_, faltan.filter(s => sids.has(s.id)), P.ndvi.indicesSel || E.INDICES_CLAVES, null, opc); }
    catch (e) { console.warn('auto índices', esc_.fecha, e.message); return 'error'; }
    return exclusivo(async () => {
      if (A.P !== P) return 'abortada';
      const quedan = forzar ? new Set(faltan.map(s => s.id)) : new Set(sectoresFaltantes(P, esc_.fecha).map(s => s.id)); // si mientras tanto otra pasada o persona lo guardó, no se duplica
      Object.keys(res.porSector).forEach(id => { if (!quedan.has(id)) delete res.porSector[id]; });
      res.pix = res.pix.filter(p => quedan.has(p.sid));
      if (Object.keys(res.porSector).length) {
        A.registrarNDVI(res, 'Sentinel-2', { auto: true });
        const mp = P.ndvi.mapas[res.fecha]; if (mp) mp.escena = Object.assign({ id: esc_.id, tile: esc_.tile, nubes: esc_.nubes }, res.proc ? { fuente: res.proc.src, producto: res.proc.prod, baseline: res.proc.bl, verificado: res.proc.ver } : {});
        if (forzar) marcar(P, esc_, 'ok', pct);
      }
      marcar(P, esc_, 'ok', pct); await pausa(20); return 'ok';
    });
  }

  /** v2.21: vigila el espacio. Pasados ~6 MB compacta las temporadas anteriores; si aun así se acerca al límite de la nube (8,4 MB) detiene el cálculo y avisa */
  function espacio(P) {
    const r = compactarSiHaceFalta(P, iso()); if (r.compactadas) { A.guardarLuego(); console.info('auto: compactadas', r.compactadas, 'entradas', (r.antes / 1e6).toFixed(2), '→', (r.despues / 1e6).toFixed(2), 'MB'); }
    if (r.despues > LIM_LLENO && !T.lleno) { T.lleno = true; T.error = 'espacio'; toast('El proyecto está cerca del límite de la nube: se detuvo el cálculo de fechas antiguas.', 'error'); }
    return r;
  }
  /** Una pasada completa: buscar escenas desde el inicio de temporada y revisar las pendientes (2 a la vez) */
  async function pasada() {
    const P = A.P; if (!P) return;
    if (T.corriendo) { T.rerun = true; return; }
    if (!puedeCalcular()) return ui();
    const au = memoria(P), cfg = config(au, iso()), secs = (P.sectores || []).filter(s => s.geom);
    if (!cfg.activo || !secs.length || !Geo || navigator.onLine === false) return ui();
    if (au.confirmado === 'despues') return ui();
    if (esNueva(P, au)) {
      if (T.preguntando) return; if (document.querySelector('.modal-bg')) return programar(2500); // no se pregunta encima de otro diálogo (p. ej. la importación de un KMZ)
      T.preguntando = true;
      const v = await A.modal({ titulo: 'Imágenes satelitales', html: '<p><b>¿Buscar imágenes Sentinel-2 de tus sectores ahora?</b></p><p class="muted small">Se descargan las escenas de la temporada pasada y la actual, se miden las nubes dentro de tus sectores y se calculan los índices (NDVI, etc.) de las despejadas. Usa datos de internet y tarda unos minutos; puedes seguir trabajando. Si eliges «Más tarde», lo haces cuando quieras desde Satélite e índices.</p>', botones: [{ txt: 'Más tarde', v: 'null', cls: 'ghost' }, { txt: 'Sí, buscar ahora', v: 'ok', cls: 'primary' }], fijo: true });
      T.preguntando = false; if (A.P !== P) return;
      au.confirmado = v === 'ok' ? true : 'despues'; A.cambio();
      if (v !== 'ok') { toast('Cuando quieras: Satélite e índices → «Revisar ahora».'); return ui(); }
    }
    T.corriendo = true; T.error = null; T.lleno = false; T.hechas = 0; T.total = 0; T.revisadas = 0; T.t0 = Date.now(); ui();
    let hayError = false;
    try {
      if (aplicarGeometrias(P).length) A.guardarLuego();
      const escenas = await Geo.buscarEscenas(secs, cfg.desde, iso(), 100, root.Cdse.proveedorEfectivo(P.ndvi), { incluirNoVerificadas: P.ndvi.incluirNoVerificadas === true });
      if (A.P !== P) return;
      const dil = A.opcionesCalc().dilatar;
      todasEsc = escenas;
      let cola = pendientes(escenas, au, cfg.umbral); T.total = cola.length; ui();
      precal = {}; consumidas = [];
      if (cola.length && au.precalcular && window.Auth && Auth.leerPrecalculo) precal = await Auth.leerPrecalculo(P.id);   // silencioso: sin reglas nuevas o sin datos devuelve {}
      if (cola.length) { await A.asegurar(['mapas', 'series']); if (A.P !== P) return; } // el cálculo necesita los mapas y series guardados; si no hay nada nuevo, no se cargan
      // v2.44 · una sola vez por finca: las fechas ya calculadas se vuelven a agrupar con k-medias + silueta sobre el NDVI original de cada píxel
      // (antes, por defecto, sobre valores suavizados). Usa los píxeles guardados: no descarga nada; respeta el k manual de cada sector.
      if (P.ndvi && P.ndvi.agrV !== 244 && A.reagrupar && Object.keys(P.ndvi.mapas || {}).length) {
        try { await A.asegurar(['mapas', 'series']); if (A.P !== P) return; const n = A.reagrupar(); P.ndvi.agrV = 244; if (n) { A.cambio(); toast(`Zonas recalculadas con k-medias y silueta sobre el NDVI original (${n} sector-fecha).`); } else A.guardarLuego(); }
        catch (e) { console.warn('reagrupar v2.44', e); }
      } else if (P.ndvi && P.ndvi.agrV !== 244) P.ndvi.agrV = 244;
      const correr = async lista => {
        const q = lista.slice(), errores = [];
        const obrero = async () => {
          while (q.length && A.P === P && au.activo !== false) {
            const e = q.shift(); let r;
            try { r = await procesar(P, e, cfg, dil, todasEsc, e.forzar === true); } catch (er) { console.warn('auto', er); r = 'error'; }
            if (r === 'abortada' || A.P !== P) return;
            if (r === 'error') { errores.push(e); marcar(P, e, 'error', null); }
            if (e.forzar && r !== 'ok' && r !== 'error') { const mm = P.ndvi.mapas && P.ndvi.mapas[e.fecha]; if (mm && !mm.cob) mm.cob = {}; if (mm && mm.comp == null) mm.comp = 0; }   // no se vuelve a intentar en cada pasada
            T.hechas++; ui();
            if (r === 'ok') { A.cambio(); } else A.guardarLuego();
            if (++T.revisadas % 6 === 0 || r === 'ok' && !q.length) { espacio(P); if (T.lleno) { q.length = 0; return; } }
            await pausa(40);
          }
        };
        await Promise.all([obrero(), obrero()]);
        return errores;
      };
      espacio(P); if (T.lleno) cola = [];
      let errores = await correr(cola);
      // v2.36: los mapas guardados sin registro de cobertura se recalculan UNA vez con el mosaico de la fecha (solo los 4 mapas que se conservan)
      if (!T.lleno && A.P === P) { const rehacer = mapasSinMosaico(P).map(f => escenas.find(x => x.fecha === f)).filter(Boolean).map(e => Object.assign({}, e, { forzar: true })); if (rehacer.length) { T.total += rehacer.length; ui(); errores = errores.concat(await correr(rehacer)); } }
      // v2.43: «Recalcular con Copernicus»: las fechas de la temporada calculadas con otra fuente se rehacen (forzar) con la escena oficial de la misma fecha
      if (au.recalcCdse && !T.lleno && A.P === P && Cdse.proveedorEfectivo(P.ndvi) === 'cdse') {
        const rec = fechasParaCdse(P, escenas, au.recalcCdse.desde); if (rec.length) { T.total += rec.length; ui(); errores = errores.concat(await correr(rec)); }
        if (!errores.length && A.P === P) { delete au.recalcCdse; A.cambio(); }
      }
      // v2.46: «Calcular este índice en las fechas ya calculadas»: se rehacen (forzar) las fechas del historial para que los píxeles incluyan el índice propio nuevo
      if (au.recalcIdx && au.recalcIdx.fechas && au.recalcIdx.fechas.length && !T.lleno && A.P === P) {
        const set = new Set(au.recalcIdx.fechas), f0 = au.recalcIdx.fechas.slice().sort()[0], pv = root.Cdse.proveedorEfectivo(P.ndvi);
        let esc2 = escenas.filter(e => set.has(e.fecha));
        if (f0 < cfg.desde) { try { const mas = await Geo.buscarEscenas(secs, f0, cfg.desde, 100, pv, { incluirNoVerificadas: P.ndvi.incluirNoVerificadas === true }); esc2 = esc2.concat(mas.filter(e => set.has(e.fecha) && !esc2.some(x => x.id === e.id))); } catch (er) { console.warn('auto recalcIdx', er.message); errores.push({ id: 'busqueda' }); } }
        const vistas = new Set(), rec = esc2.filter(e => !vistas.has(e.fecha) && vistas.add(e.fecha)).map(e => Object.assign({}, e, { forzar: true }));
        if (rec.length) { T.total += rec.length; ui(); errores = errores.concat(await correr(rec)); }
        if (!errores.length && A.P === P) { delete au.recalcIdx; A.cambio(); }
      }
      if (errores.length && A.P === P) { await pausa(15000); T.total += errores.length; errores = await correr(errores); } // un segundo intento tras una espera
      hayError = errores.length > 0;
      if (A.P === P) { espacio(P); au.ultimaRevision = new Date().toISOString(); A.guardarLuego(); }
      if (consumidas.length && window.Auth && Auth.borrarPrecalculo) { const l = consumidas; consumidas = []; setTimeout(() => l.forEach(e => Auth.borrarPrecalculo(P.id, e)), 20000); }   // tras el guardado automático; si falla se limpia en la siguiente corrida
    } catch (e) {
      console.warn('auto', e); T.error = e.message; hayError = true;
    } finally {
      T.corriendo = false; ui();
    }
    clearTimeout(tReint);
    if (hayError && T.reint < 3) { T.reint++; tReint = setTimeout(() => pasada(), 10 * 60000); } else if (!hayError) T.reint = 0;
    if (T.rerun) { T.rerun = false; programar(1500); }
  }
  function programar(ms) { clearTimeout(tPasada); tPasada = setTimeout(() => pasada(), ms == null ? 4000 : ms); }
  /** Se llama al abrir una finca */
  A.autoIniciar = function () {
    if (!A.P) return; T.reint = 0; T.rerun = T.corriendo; ui();
    if (!intervalo) intervalo = setInterval(() => { if (A.P) pasada(); }, CADA_MS);
    if (!T.corriendo) programar(3000 + Math.random() * 4000); // pequeña espera aleatoria: si dos editores abren a la vez, uno suele guardar antes
  };
  /** Se llama tras cualquier cambio del proyecto: si cambió la geometría de algún sector (o hay uno nuevo), lanza una pasada */
  A.autoRevisarGeom = function () {
    clearTimeout(tGeom); tGeom = setTimeout(() => {
      const P = A.P; if (!P || !P.ndvi || !P.ndvi.auto || !P.ndvi.auto.firmas || !puedeCalcular()) return;
      const f = P.ndvi.auto.firmas; if (P.sectores.some(s => s.geom && f[s.id] !== firmaGeom(s.geom))) { if (T.corriendo) T.rerun = true; else programar(1500); }
    }, 5000);
  };
  window.addEventListener('online', () => { if (A.P) programar(2000); });

  /* ---------- Indicador de la barra superior y lista de fechas ---------- */
  function textoEstado() {
    const P = A.P; if (!P) return { t: '', cls: '' }; const au = P.ndvi.auto || {}, cfg = config(au, iso()), ult = ultimaImagen(P);
    if (T.corriendo) return { t: T.total ? `Satélite: actualizando ${Math.min(T.hechas + 1, T.total)} de ${T.total} fechas…` : 'Satélite: buscando imágenes nuevas…', cls: 'agua' };
    if (!puedeCalcular()) return { t: ult ? `Satélite · última imagen ${ult}` : '', cls: '' };
    if (!cfg.activo) return { t: ult ? `Satélite (manual) · última imagen ${ult}` : '', cls: '' };
    if (T.lleno) return { t: 'Satélite: proyecto casi lleno, cálculo detenido', cls: 'coral' };
    if (T.error || conteo(au).error) return { t: 'Satélite: sin conexión con el catálogo, se reintentará', cls: 'sol' };
    if (!au.ultimaRevision) return { t: '', cls: '' };
    return ult ? { t: `Satélite al día · última imagen ${ult}`, cls: 'verde' } : { t: 'Sin imágenes nuevas despejadas', cls: 'sol' };
  }
  function ui() {
    const b = $('#hdr-sat'), r = textoEstado();
    if (b) { b.style.display = r.t ? '' : 'none'; b.textContent = r.t; b.className = 'chip sm sat-chip ' + r.cls; b.title = 'Actualización automática de Sentinel-2: toca para ver las fechas revisadas'; }
    const c = $('#auto-estado'); if (c) c.textContent = r.t || 'Aún no se ha revisado el catálogo.';
    const tt = $('#auto-temps'); if (tt) tt.innerHTML = tablaTemporadas();
  }
  A.autoUI = ui;
  /** Activa la actualización automática y revisa el catálogo ahora (botón «Calcular / usar el automático» de Vigor + CEM) */
  A.autoAhora = function () { const au = memoria(A.P); au.activo = true; au.confirmado = true; A.cambio(); clearTimeout(tReint); T.reint = 0; pasada(); };
  const ETIQ = { ok: ['Calculada', 'verde'], nublada: ['Nublada', 'sol'], error: ['Error de red (se reintenta)', 'coral'], fuera: ['No cubre el campo', ''] };
  async function listaFechas() {
    const P = A.P; if (!P) return; const au = memoria(P);
    const filas = Object.keys(au.info).map(id => ({ id, f: au.info[id][0], p: au.info[id][1], st: au.revisadas[id] })).filter(x => x.st).sort((a, b) => b.f.localeCompare(a.f)), c = conteo(au), cfg = config(au, iso());
    const html = `<p class="muted small">Desde ${esc(cfg.desde)} · se calculan las imágenes con ${n0(cfg.umbral, 0)} % de nubes o menos dentro de los sectores. ${c.ok} calculadas, ${c.nublada} nubladas${c.error ? `, ${c.error} con error` : ''}.${au.ultimaRevision ? ' Última revisión: ' + esc(new Date(au.ultimaRevision).toLocaleString('es-CL')) + '.' : ''}</p>`
      + (filas.length ? `<div class="tabla-wrap alto"><table class="tbl compacta" id="auto-lista"><thead><tr><th>Fecha</th><th>Nubes en sectores</th><th>Estado</th></tr></thead><tbody>${filas.map(x => { const e = ETIQ[x.st] || [x.st, '']; return `<tr><td>${esc(x.f)}</td><td>${x.p != null ? n0(x.p, 0) + ' %' : '–'}</td><td><span class="chip sm ${e[1]}">${e[0]}</span></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">Aún no hay fechas revisadas.</p>');
    const v = await A.modal({ titulo: 'Satélite · fechas revisadas', html, ancho: true, botones: [{ txt: 'Cerrar', v: 'null', cls: 'ghost' }].concat(puedeCalcular() ? [{ txt: 'Revisar ahora', v: 'ahora', cls: 'primary' }] : []) });
    if (v === 'ahora') { confirmarBusqueda(); clearTimeout(tReint); T.reint = 0; pasada(); }
  }
  A.autoLista = listaFechas;
  document.addEventListener('click', e => { if (e.target.closest('#hdr-sat')) listaFechas(); });

  /* ---------- Tarjeta en la vista Satélite ---------- */
  /** Fechas por temporada y tamaño aproximado del proyecto (se recalcula como mucho cada 3 s mientras corre el cálculo) */
  let cacheT = { t: 0, html: '' };
  function tablaTemporadas(forzar) {
    const P = A.P; if (!P) return ''; if (!forzar && Date.now() - cacheT.t < 3000 && cacheT.html) return cacheT.html;
    const rs = resumenTemporadas(P, iso()), tam = tamanoBytes(P), pct = Math.min(100, tam / LIM_NUBE * 100);
    cacheT = { t: Date.now(), html: `<div class="tabla-wrap"><table class="tbl compacta" id="auto-temps-t"><thead><tr><th>Temporada</th><th>Fechas calculadas</th><th>Tamaño aprox.</th></tr></thead><tbody>${rs.length ? rs.map(q => `<tr><td>${q.etiqueta}${q.actual ? ' (actual)' : ''}</td><td>${q.fechas}</td><td>${n0(q.bytes / 1e3, 0)} kB${q.compactas ? ' · compacta' : ''}</td></tr>`).join('') : '<tr><td colspan="3" class="muted">Aún sin fechas.</td></tr>'}</tbody></table></div>
      <p class="muted small" id="auto-tam">Tamaño aproximado del proyecto: <b>${n0(tam / 1e6, 2)} MB</b> de ${n0(LIM_NUBE / 1e6, 1)} MB posibles en la nube (${n0(pct, 0)} %). Pasados 6 MB, las temporadas anteriores se guardan compactas (NDVI completo; los demás índices, media y dominante).</p>` };
    return cacheT.html;
  }
  A.autoTemporadas = tablaTemporadas;
  /** Botón manual: calcular hacia atrás hasta una fecha elegida, con aviso de tiempo y espacio */
  async function historial() {
    const P = A.P; if (!P || !puedeCalcular()) return; const au = memoria(P), hoy = iso(), cfg = config(au, hoy);
    const rs = resumenTemporadas(P, hoy), nF = rs.reduce((a, q) => a + q.fechas, 0), bF = nF ? rs.reduce((a, q) => a + q.bytes, 0) / nF : 0;
    const seg = T.revisadas > 3 && T.t0 ? Math.max(2, (Date.now() - T.t0) / 1000 / T.revisadas) : 8;
    let dSel = '2018-07-01'; const calc = d => estimarHistorial(d, hoy, { seg, bytesFecha: Math.min(bF || 6000, 6000) * 0.75 });
    const d0 = '2018-07-01', e0 = calc(d0);
    const v = await A.modal({ titulo: 'Calcular historial completo', ancho: true, html: `<p>Calcula las imágenes Sentinel-2 hacia atrás desde la fecha que elijas (Earth Search tiene Sentinel-2 L2A desde 2017 aprox.). No es automático: solo corre cuando lo pides.</p>
      <label class="fld"><span>Desde</span><div class="inp"><input type="date" id="hist-desde" min="2017-01-01" max="${esc(hoy)}" value="${d0}"></div></label>
      <p class="aviso sol small" id="hist-aviso"></p>
      <p class="muted small">Se calcula de la fecha más reciente hacia atrás y sin repetir lo ya revisado. Mantén la pestaña abierta. Las temporadas anteriores a la pasada se guardan compactas y, si el proyecto se acerca al límite de la nube (${n0(LIM_NUBE / 1e6, 1)} MB), el cálculo se detiene solo.</p>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Calcular historial', v: 'ok', cls: 'primary' }] , onOpen: () => {
        const i = $('#hist-desde'), av = $('#hist-aviso'), f = () => { dSel = i.value || d0; const e = calc(dSel); av.innerHTML = `Aprox. <b>${n0(e.escenas)}</b> escenas a revisar (≈ ${n0(e.fechas)} fechas despejadas): <b>${e.minutos < 90 ? '~' + n0(e.minutos) + ' min' : '~' + n0(e.minutos / 60, 1) + ' h'}</b> de cálculo y <b>+${n0(e.mb, 1)} MB</b> en el proyecto (ya compactado).`; };
        i.oninput = i.onchange = f; f();
      } });
    if (v !== 'ok') return; const d = dSel;
    au.desde = /^\d{4}-\d\d-\d\d$/.test(d) && d >= '2017-01-01' && d <= hoy ? d : d0; au.activo = true; au.confirmado = true; A.cambio(); clearTimeout(tReint); T.reint = 0; toast('Calculando el historial desde ' + au.desde); pasada();
  }
  /** v2.43: re-pone en la cola las fechas calculadas de esta temporada con otra fuente, usando Copernicus directo (mismo mecanismo «forzar» que el mosaico) */
  async function recalcularCopernicus() {
    const P = A.P; if (!P || !puedeCalcular()) return;
    if (!root.Cdse.hayCredenciales()) { toast('Primero conecta tu cuenta gratuita de Copernicus en Mi cuenta → Imágenes Copernicus.', 'error'); return; }
    const au = memoria(P), desde = inicioTemporada(iso()), n = fechasCalculadas(P, desde).filter(f => procFecha(P, f).src !== 'cdse').length;
    if (!n) { toast('Todas las fechas de esta temporada ya vienen de Copernicus.'); return; }
    const v = await A.modal({ titulo: 'Recalcular con Copernicus', html: `<p>Se volverán a calcular <b>${n}</b> fecha(s) de la temporada actual (desde ${esc(desde)}) leyendo los píxeles directamente desde Copernicus. Usa tu cuota gratuita (cada fecha son 1 o 2 solicitudes). Los valores anteriores se reemplazan solo si la nueva imagen sale despejada.</p>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Recalcular', v: 'ok', cls: 'primary' }] });
    if (v !== 'ok') return;
    P.ndvi.proveedor = 'cdse'; P.ndvi.provElegido = true; au.recalcCdse = { desde }; au.activo = true; au.confirmado = true; A.cambio(); clearTimeout(tReint); T.reint = 0; toast('Recalculando con Copernicus…'); pasada();
  }
  /** v2.46: re-pone en la cola las fechas ya calculadas (todo el historial) para que incluyan un índice propio; mismo mecanismo «forzar» que «Recalcular con Copernicus» */
  function estimarRecalculo(n, seg) { const s = seg || 8; return { fechas: n, minutos: Math.max(1, Math.round(n * s / 2 / 60)) }; }
  async function recalcularIndice(clave) {
    const P = A.P; if (!P || !puedeCalcular()) return;
    const D = E.INDICES[clave]; if (!D) return;
    const fechas = fechasCalculadas(P, '0000-00-00'); if (!fechas.length) { toast('Aún no hay fechas calculadas: el índice se calculará solo en las próximas imágenes.'); return; }
    const au = memoria(P), seg = T.revisadas > 3 && T.t0 ? Math.max(2, (Date.now() - T.t0) / 1000 / T.revisadas) : 8, e = estimarRecalculo(fechas.length, seg);
    const v = await A.modal({ titulo: 'Calcular «' + esc(D.nombre) + '» en las fechas ya calculadas', html: `<p>Se volverán a descargar las bandas de <b>${n0(e.fechas)}</b> fecha(s) (${esc(fechas[0])} a ${esc(fechas[fechas.length - 1])}) y se recalcularán todos los índices marcados, incluido «${esc(D.nombre)}». Tiempo aproximado: <b>${e.minutos < 90 ? '~' + n0(e.minutos) + ' min' : '~' + n0(e.minutos / 60, 1) + ' h'}</b>. Mantén la pestaña abierta.</p><p class="muted small">Las fechas pasadas guardan solo los índices calculados, no las bandas: por eso hay que descargarlas de nuevo. Las fechas que hoy salgan nubladas conservan sus valores anteriores (sin el índice nuevo). Si el proyecto se acerca al límite de la nube, el cálculo se detiene.</p>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Calcular', v: 'ok', cls: 'primary' }] });
    if (v !== 'ok') return;
    au.recalcIdx = { fechas, clave }; au.activo = true; au.confirmado = true; A.cambio(); clearTimeout(tReint); T.reint = 0; toast('Recalculando ' + fechas.length + ' fecha(s) con «' + D.nombre + '»…'); pasada();
  }
  A.autoRecalcIndice = recalcularIndice; A.autoEstimarRecalculo = estimarRecalculo;
  function fuenteResumen(P) {
    const fs = fechasCalculadas(P, '0000-00-00'), c = { cdse: 0, otra: 0 }; fs.forEach(f => { procFecha(P, f).src === 'cdse' ? c.cdse++ : c.otra++; });
    return fs.length ? `Fuente de las fechas calculadas: ${c.cdse} de Copernicus directo, ${c.otra} de copia AWS (las anteriores a v2.43 figuran como «copia AWS»).` : '';
  }
  A.autoCard = function () {
    const P = A.P, au = memoria(P), cfg = config(au, iso()), ed = puedeCalcular(), dis = ed ? '' : 'disabled';
    return `<section class="card" id="auto-card"><div class="card-h"><h3>Actualización automática</h3></div>
      <label class="chk"><input type="checkbox" data-auto="activo" ${cfg.activo ? 'checked' : ''} ${dis}><span>Actualizar automáticamente</span></label>
      <label class="chk"><input type="checkbox" data-auto="precalcular" ${au.precalcular ? 'checked' : ''} ${dis}><span>Calcular en la nube (precalcular)</span></label>
      <p class="muted small">Opcional: un proceso diario del servidor (GitHub Actions) calcula las imágenes nuevas con el mismo algoritmo y las deja listas; al abrir la finca se incorporan sin esperar. Requiere que quien administra la plataforma haya configurado el proceso; si no, la app calcula en tu equipo como siempre.</p>
      <p class="muted small">Al abrir la finca (y cada 6 horas, y tras dibujar o modificar un sector) se buscan las imágenes Sentinel-2 de la temporada que faltan, se leen las nubes dentro de los sectores y se calculan solo las despejadas, con los índices marcados abajo. Alimenta los gráficos y el Kc←NDVI sin apretar «Calcular». ${ed ? '' : 'En una finca compartida solo calculan el dueño y los editores.'}</p>
      <div class="fgrid"><label class="fld"><span>Desde (inicio de temporada)</span><div class="inp"><input type="date" data-auto="desde" value="${esc(au.desde || '')}" placeholder="${esc(cfg.desde)}" ${dis}></div><small>Vacío = inicio de la temporada pasada, 1 de julio (${esc(cfg.desde)}): se calculan la temporada pasada y la actual</small></label>
        <label class="fld"><span>Nubes máximas en los sectores</span><div class="inp"><input type="number" min="0" max="100" step="5" data-auto="umbral" value="${cfg.umbral}" ${dis}><em>%</em></div></label></div>
      <p class="small"><b id="auto-estado"></b></p>
      <div id="auto-temps">${tablaTemporadas()}</div>
      <div class="row wrap"><button class="btn sm" data-auto="ahora" ${dis}>Revisar ahora</button><button class="btn sm" data-auto="lista">Ver fechas revisadas</button><button class="btn sm" data-auto="historial" ${dis} title="Manual: calcula hacia atrás hasta la fecha que elijas">Calcular historial completo…</button><button class="btn sm" data-auto="recalcular" ${dis} title="Vuelve a calcular con productos leídos directamente de Copernicus las fechas de esta temporada calculadas con otra fuente">Recalcular con Copernicus</button></div>
      <p class="muted small" id="auto-fuente">${esc(fuenteResumen(P))}</p></section>`;
  };
  A.autoEnlazar = function (el) {
    ui();
    $$('[data-auto]', el).forEach(i => {
      const k = i.dataset.auto;
      if (k === 'historial') i.onclick = historial;
      else if (k === 'recalcular') i.onclick = recalcularCopernicus;
      else if (k === 'ahora') i.onclick = () => { confirmarBusqueda(); clearTimeout(tReint); T.reint = 0; pasada(); };
      else if (k === 'lista') i.onclick = listaFechas;
      else i.onchange = () => {
        const au = memoria(A.P);
        if (k === 'precalcular') { au.precalcular = i.checked; A.cambio(); }
        else if (k === 'activo') { au.activo = i.checked; if (i.checked) au.confirmado = true; A.cambio(); if (i.checked) programar(500); }
        else if (k === 'desde') { au.desde = i.value || ''; A.cambio(); programar(800); }
        else if (k === 'umbral') { au.umbral = Math.max(0, Math.min(100, +i.value || 0)); A.cambio(); programar(800); }
        ui();
      };
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
