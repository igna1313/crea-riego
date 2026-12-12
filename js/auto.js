/* CREA RIEGO · Actualización automática de índices Sentinel-2 (v2.10)
 * Al abrir la finca (y cada 6 h, y tras dibujar o modificar un sector) busca las escenas de la temporada que aún no se han revisado,
 * lee el % de nubes DENTRO de los sectores con la banda SCL, calcula solo las despejadas y guarda la serie por fecha (media, dominante, k, silueta,
 * medias por zona, todos los índices). Los mapas por píxel siguen limitados a los 4 más recientes (ver registrarNDVI).
 * Memoria en P.ndvi.auto = {activo, desde, umbral, revisadas:{idEscena:'ok'|'nublada'|'error'|'fuera'}, info:{idEscena:[fecha, %nubes]}, firmas:{sid:firma}, ultimaRevision}.
 * Las funciones puras (sin DOM) se exportan para las pruebas de Node. */
(function (root) {
  'use strict';
  const UMBRAL_DEF = 20, MIN_PIX = 3, CADA_MS = 6 * 3600 * 1000, INICIO_MMDD = '07-01';
  const iso = d => (d || new Date()).toISOString().slice(0, 10);

  /* ---------- Funciones puras ---------- */
  /** Inicio del año agrícola (1 de julio por defecto) que contiene a la fecha `hoy` */
  function inicioTemporada(hoy, mmdd) {
    mmdd = mmdd || INICIO_MMDD; const y = +hoy.slice(0, 4), m = +hoy.slice(5, 7), mi = +mmdd.slice(0, 2);
    return `${m >= mi ? y : y - 1}-${mmdd}`;
  }
  /** Configuración efectiva (con valores por defecto) a partir de P.ndvi.auto */
  function config(au, hoy) {
    au = au || {}; const u = au.umbral === '' || au.umbral == null ? NaN : +au.umbral;
    return { activo: au.activo !== false, desde: /^\d{4}-\d\d-\d\d$/.test(au.desde || '') ? au.desde : inicioTemporada(hoy || iso()), umbral: isFinite(u) ? Math.max(0, Math.min(100, u)) : UMBRAL_DEF };
  }
  /** Decide si una escena sirve: % de nubes agrupado de los sectores ≤ umbral, y solo cuentan los sectores con ≥ minPix píxeles válidos.
   *  porSector: {sid:{total, nubes}} (píxeles de 10 m dentro del sector y cuántos son nube/sombra según SCL) */
  function evaluarNubes(porSector, umbral, minPix) {
    minPix = minPix == null ? MIN_PIX : minPix; let total = 0, nubes = 0; const sids = [];
    Object.keys(porSector || {}).forEach(id => { const q = porSector[id]; if (!q || !(q.total > 0)) return; total += q.total; nubes += q.nubes; if (q.total - q.nubes >= minPix) sids.push(id); });
    const pct = total ? nubes / total * 100 : 100;
    return { pct, sids, aceptada: total > 0 && pct <= umbral && sids.length > 0 };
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
  const tamanoBytes = P => JSON.stringify(P).length;
  const conteo = au => { const c = { ok: 0, nublada: 0, error: 0, fuera: 0 }; Object.values((au && au.revisadas) || {}).forEach(v => { if (c[v] != null) c[v]++; }); return c; };

  const API = { inicioTemporada, config, evaluarNubes, pendientes, firmaGeom, sectoresFaltantes, aplicarGeometrias, ultimaImagen, tamanoBytes, conteo, UMBRAL_DEF, MIN_PIX };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.Auto = API;

  /* ---------- Orquestador (navegador) ---------- */
  const A = root.APP, E = root.Engine, Geo = root.Geo;
  const { $, $$, esc, n0, toast, ico } = A;
  const T = A.temp.auto = { corriendo: false, hechas: 0, total: 0, rerun: false, error: null, reint: 0 };
  const pausa = ms => new Promise(r => setTimeout(r, ms));
  let tPasada = null, tGeom = null, tReint = null, cadena = Promise.resolve(), intervalo = null;
  const memoria = P => { const au = P.ndvi.auto = P.ndvi.auto || {}; au.revisadas = au.revisadas || {}; au.info = au.info || {}; return au; };
  const puedeCalcular = () => !!(A.P && A.puedeEditar && A.puedeEditar());
  const exclusivo = f => (cadena = cadena.then(f, f));

  function marcar(P, esc_, estado, pct) {
    const au = memoria(P); au.revisadas[esc_.id] = estado; au.info[esc_.id] = [esc_.fecha, pct == null || !isFinite(pct) ? null : Math.round(pct)];
  }

  /** Revisa una escena: lee las nubes de los sectores sin dato, calcula si está despejada y guarda la serie */
  async function procesar(P, esc_, cfg, dil) {
    const faltan = sectoresFaltantes(P, esc_.fecha);
    if (!faltan.length) { marcar(P, esc_, 'ok', null); return 'ok'; }
    if (esc_.cubre === false) { marcar(P, esc_, 'fuera', esc_.nubes); return 'fuera'; }
    let sids, pct;
    try {
      const nub = await Geo.nubesSectoresEscena(esc_, faltan, dil);
      if (nub) { const ev = evaluarNubes(nub.porSector, cfg.umbral, MIN_PIX); pct = ev.pct; if (!ev.aceptada) { marcar(P, esc_, 'nublada', pct); return 'nublada'; } sids = new Set(ev.sids); }
      else { pct = esc_.nubes; if (pct > cfg.umbral) { marcar(P, esc_, 'nublada', pct); return 'nublada'; } sids = new Set(faltan.map(s => s.id)); }
    } catch (e) { console.warn('auto SCL', esc_.fecha, e.message); return 'error'; }
    let res;
    try { res = await Geo.indicesEscena(esc_, faltan.filter(s => sids.has(s.id)), P.ndvi.indicesSel || E.INDICES_CLAVES, null, A.opcionesCalc()); }
    catch (e) { console.warn('auto índices', esc_.fecha, e.message); return 'error'; }
    return exclusivo(async () => {
      if (A.P !== P) return 'abortada';
      const quedan = new Set(sectoresFaltantes(P, esc_.fecha).map(s => s.id)); // si mientras tanto otra pasada o persona lo guardó, no se duplica
      Object.keys(res.porSector).forEach(id => { if (!quedan.has(id)) delete res.porSector[id]; });
      res.pix = res.pix.filter(p => quedan.has(p.sid));
      if (Object.keys(res.porSector).length) {
        A.registrarNDVI(res, 'Sentinel-2', { auto: true });
        const mp = P.ndvi.mapas[res.fecha]; if (mp) mp.escena = { id: esc_.id, tile: esc_.tile, nubes: esc_.nubes };
      }
      marcar(P, esc_, 'ok', pct); await pausa(20); return 'ok';
    });
  }

  /** Una pasada completa: buscar escenas desde el inicio de temporada y revisar las pendientes (2 a la vez) */
  async function pasada() {
    const P = A.P; if (!P) return;
    if (T.corriendo) { T.rerun = true; return; }
    if (!puedeCalcular()) return ui();
    const au = memoria(P), cfg = config(au, iso()), secs = (P.sectores || []).filter(s => s.geom);
    if (!cfg.activo || !secs.length || !Geo || navigator.onLine === false) return ui();
    T.corriendo = true; T.error = null; T.hechas = 0; T.total = 0; ui();
    let hayError = false;
    try {
      if (aplicarGeometrias(P).length) A.guardarLuego();
      const escenas = await Geo.buscarEscenas(secs, cfg.desde, iso(), 100, P.ndvi.proveedor || 'earth-search');
      if (A.P !== P) return;
      const dil = A.opcionesCalc().dilatar;
      let cola = pendientes(escenas, au, cfg.umbral); T.total = cola.length; ui();
      const correr = async lista => {
        const q = lista.slice(), errores = [];
        const obrero = async () => {
          while (q.length && A.P === P && au.activo !== false) {
            const e = q.shift(); let r;
            try { r = await procesar(P, e, cfg, dil); } catch (er) { console.warn('auto', er); r = 'error'; }
            if (r === 'abortada' || A.P !== P) return;
            if (r === 'error') { errores.push(e); marcar(P, e, 'error', null); }
            T.hechas++; ui();
            if (r === 'ok') { A.cambio(); } else A.guardarLuego();
            await pausa(40);
          }
        };
        await Promise.all([obrero(), obrero()]);
        return errores;
      };
      let errores = await correr(cola);
      if (errores.length && A.P === P) { await pausa(15000); T.total += errores.length; errores = await correr(errores); } // un segundo intento tras una espera
      hayError = errores.length > 0;
      if (A.P === P) { au.ultimaRevision = new Date().toISOString(); A.guardarLuego(); }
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
    if (T.error || conteo(au).error) return { t: 'Satélite: sin conexión con el catálogo, se reintentará', cls: 'sol' };
    if (!au.ultimaRevision) return { t: '', cls: '' };
    return ult ? { t: `Satélite al día · última imagen ${ult}`, cls: 'verde' } : { t: 'Sin imágenes nuevas despejadas', cls: 'sol' };
  }
  function ui() {
    const b = $('#hdr-sat'), r = textoEstado();
    if (b) { b.style.display = r.t ? '' : 'none'; b.textContent = r.t; b.className = 'chip sm sat-chip ' + r.cls; b.title = 'Actualización automática de Sentinel-2: toca para ver las fechas revisadas'; }
    const c = $('#auto-estado'); if (c) c.textContent = r.t || 'Aún no se ha revisado el catálogo.';
  }
  A.autoUI = ui;
  /** Activa la actualización automática y revisa el catálogo ahora (botón «Calcular / usar el automático» de Vigor + CEM) */
  A.autoAhora = function () { const au = memoria(A.P); au.activo = true; A.cambio(); clearTimeout(tReint); T.reint = 0; pasada(); };
  const ETIQ = { ok: ['Calculada', 'verde'], nublada: ['Nublada', 'sol'], error: ['Error de red (se reintenta)', 'coral'], fuera: ['No cubre el campo', ''] };
  async function listaFechas() {
    const P = A.P; if (!P) return; const au = memoria(P);
    const filas = Object.keys(au.info).map(id => ({ id, f: au.info[id][0], p: au.info[id][1], st: au.revisadas[id] })).filter(x => x.st).sort((a, b) => b.f.localeCompare(a.f)), c = conteo(au), cfg = config(au, iso());
    const html = `<p class="muted small">Desde ${esc(cfg.desde)} · se calculan las imágenes con ${n0(cfg.umbral, 0)} % de nubes o menos dentro de los sectores. ${c.ok} calculadas, ${c.nublada} nubladas${c.error ? `, ${c.error} con error` : ''}.${au.ultimaRevision ? ' Última revisión: ' + esc(new Date(au.ultimaRevision).toLocaleString('es-CL')) + '.' : ''}</p>`
      + (filas.length ? `<div class="tabla-wrap alto"><table class="tbl compacta" id="auto-lista"><thead><tr><th>Fecha</th><th>Nubes en sectores</th><th>Estado</th></tr></thead><tbody>${filas.map(x => { const e = ETIQ[x.st] || [x.st, '']; return `<tr><td>${esc(x.f)}</td><td>${x.p != null ? n0(x.p, 0) + ' %' : '–'}</td><td><span class="chip sm ${e[1]}">${e[0]}</span></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">Aún no hay fechas revisadas.</p>');
    const v = await A.modal({ titulo: 'Satélite · fechas revisadas', html, ancho: true, botones: [{ txt: 'Cerrar', v: 'null', cls: 'ghost' }].concat(puedeCalcular() ? [{ txt: 'Revisar ahora', v: 'ahora', cls: 'primary' }] : []) });
    if (v === 'ahora') { clearTimeout(tReint); T.reint = 0; pasada(); }
  }
  A.autoLista = listaFechas;
  document.addEventListener('click', e => { if (e.target.closest('#hdr-sat')) listaFechas(); });

  /* ---------- Tarjeta en la vista Satélite ---------- */
  A.autoCard = function () {
    const P = A.P, au = memoria(P), cfg = config(au, iso()), ed = puedeCalcular(), dis = ed ? '' : 'disabled';
    return `<section class="card" id="auto-card"><div class="card-h"><h3>Actualización automática</h3></div>
      <label class="chk"><input type="checkbox" data-auto="activo" ${cfg.activo ? 'checked' : ''} ${dis}><span>Actualizar automáticamente</span></label>
      <p class="muted small">Al abrir la finca (y cada 6 horas, y tras dibujar o modificar un sector) se buscan las imágenes Sentinel-2 de la temporada que faltan, se leen las nubes dentro de los sectores y se calculan solo las despejadas, con los índices marcados abajo. Alimenta los gráficos y el Kc←NDVI sin apretar «Calcular». ${ed ? '' : 'En una finca compartida solo calculan el dueño y los editores.'}</p>
      <div class="fgrid"><label class="fld"><span>Desde (inicio de temporada)</span><div class="inp"><input type="date" data-auto="desde" value="${esc(au.desde || '')}" placeholder="${esc(cfg.desde)}" ${dis}></div><small>Vacío = 1 de julio del año agrícola (${esc(cfg.desde)})</small></label>
        <label class="fld"><span>Nubes máximas en los sectores</span><div class="inp"><input type="number" min="0" max="100" step="5" data-auto="umbral" value="${cfg.umbral}" ${dis}><em>%</em></div></label></div>
      <p class="small"><b id="auto-estado"></b></p>
      <div class="row wrap"><button class="btn sm" data-auto="ahora" ${dis}>Revisar ahora</button><button class="btn sm" data-auto="lista">Ver fechas revisadas</button></div></section>`;
  };
  A.autoEnlazar = function (el) {
    ui();
    $$('[data-auto]', el).forEach(i => {
      const k = i.dataset.auto;
      if (k === 'ahora') i.onclick = () => { clearTimeout(tReint); T.reint = 0; pasada(); };
      else if (k === 'lista') i.onclick = listaFechas;
      else i.onchange = () => {
        const au = memoria(A.P);
        if (k === 'activo') { au.activo = i.checked; A.cambio(); if (i.checked) programar(500); }
        else if (k === 'desde') { au.desde = i.value || ''; A.cambio(); programar(800); }
        else if (k === 'umbral') { au.umbral = Math.max(0, Math.min(100, +i.value || 0)); A.cambio(); programar(800); }
        ui();
      };
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
