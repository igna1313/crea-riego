/* Water Budget · Suelo: mapas de CEM (conductividad eléctrica aparente), grilla de 10 m, grupos por silueta y zonas de manejo */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, C = root.Charts, Geo = root.Geo, IO = root.IO, K = root.KML, S = root.Estado;
  const { $, $$, esc, n0, ico, toast, card, cab, pedirArchivo, COL } = A;
  const RES = 10, SIGMA_CEM = 1.2; // σ = 12 m sobre la grilla de 10 m
  /** Tras importar (desde Suelo o desde Vigor + CEM) se vuelve a dibujar la vista en que se está */
  const redibujar = () => { const v = A.vista === 'vigorcem' ? A.vistas.vigorcem : A.vistas.suelo; v.render($('#view')); };
  const esPorClases = c => c.origen === 'clases' || !!c.porClases;

  /* ---------- Datos ---------- */
  /** Pasa el formato antiguo (P.cem.puntos) a capas */
  function migrar(P) {
    P.cem = P.cem || {};
    if (!Array.isArray(P.cem.capas) || (!P.cem.capas.length && P.cem.puntos && P.cem.puntos.length)) { // también el ejemplo, que trae puntos sueltos y capas vacías por la fusión con el proyecto base
      P.cem.capas = (P.cem.puntos && P.cem.puntos.length) ? [{ id: 'cem1', nombre: P.cem.campo || 'CEa', unidad: P.cem.unidad || 'mS/m', origen: 'puntos', fecha: '', puntos: P.cem.puntos }] : [];
    }
    P.cem.porSector = P.cem.porSector || {}; P.cem.campoGr = P.cem.campoGr || {}; P.cem.refs = Array.isArray(P.cem.refs) ? P.cem.refs : [];
  }
  A.migrarCEM = migrar;
  const capas = () => (A.P.cem && A.P.cem.capas) || [];
  /** Paleta elegida para los mapas de CEM (P.cem.paleta): espectral | viridis | suelo | grises */
  A.paletaCEM = () => { const p = A.P && A.P.cem && A.P.cem.paleta; return p && E.PALETAS[p] ? p : 'espectral'; };
  /** Escala de color de los mapas de CEM (P.cem.escala): sector (por defecto, p2–p98 de cada sector) | campo (p2–p98 de todo el campo) | cuantiles (ecualización por histograma del campo) */
  A.escalaCEM = () => { const e = A.P && A.P.cem && A.P.cem.escala; return e === 'campo' || e === 'cuantiles' ? e : 'sector'; };
  function defCapa(c, vals) {
    const vs = (vals || []).filter(v => v != null && isFinite(v));
    return { nombre: c.nombre, titulo: 'Conductividad eléctrica aparente del suelo', unidad: c.unidad || '', rampa: A.paletaCEM(), bajo: 'CEM baja', alto: 'CEM alta', rango: vs.length ? [E.quantile(vs, 0.02), E.quantile(vs, 0.98)] : [0, 1] };
  }
  function epsgTrabajo() {
    const P = A.P, ms = Object.values(P.ndvi.mapas || {});
    if (ms.length && ms[0].epsg) return ms[0].epsg;
    const con = P.sectores.filter(s => s.geom); const c = con.length ? Geo.centroide(con[0].geom) : [+P.finca.lon, +P.finca.lat];
    return Geo.epsgUTM(c[0], c[1]);
  }
  /**
   * Recalcula todo el CEM: grilla de 10 m en los sectores, interpolación de cada capa, estadística y
   * k-medias + silueta por sector y para todo el campo. s.cemMedia = media de la primera capa (para zonas por sector).
   */
  async function construir() {
    const P = A.P; migrar(P);
    const cs = capas();
    if (!cs.length || !P.sectores.some(s => s.geom)) { P.cem.grilla = null; P.cem.porSector = {}; P.cem.campoGr = {}; P.sectores.forEach(s => s.cemMedia = null); P.cem.puntos = []; return; }
    const epsg = epsgTrabajo(), g = await Geo.grillaSectores(P.sectores, epsg, RES), pr = Geo.projector(epsg);
    g.vals = {}; g.gr = {};
    const celdas = g.pix.map(p => [p[0], p[1]]), pixelHa = RES * RES / 10000;
    P.cem.porSector = {}; P.cem.campoGr = {};
    const px0 = Math.min(...g.pix.map(p => p[0])), py0 = Math.min(...g.pix.map(p => p[1])), cel = new Map(), kc = (i, j) => i * 100003 + j;
    g.pix.forEach((p, i) => cel.set(kc(Math.round((p[0] - px0) / RES), Math.round((p[1] - py0) / RES)), i));
    const celdaDe = (x, y) => { const j = cel.get(kc(Math.round((x - px0) / RES), Math.round((y - py0) / RES))); return j == null ? -1 : j; };
    const cfg = A.cfgAgrupar(), sigma = cfg.suave ? SIGMA_CEM : 0, xs = g.pix.map(p => p[0]), ys = g.pix.map(p => p[1]), gs = g.pix.map(p => p[2]);
    P.cem.sigma = sigma; P.cem.algo = 2;
    for (const c of cs) {
      const pts = (c.puntos || []).map(p => { const [x, y] = pr.fwd(p.lon, p.lat); return { x, y, v: p.v }; });
      const vals = E.interpolarIDW(pts, celdas, ['raster', 'clases', 'sector', 'imagen'].includes(c.origen) ? { radio: Math.max(RES * 1.5, (c.resM || RES) * 1.5) } : {}).map(v => isFinite(v) ? +v.toFixed(3) : null);
      g.vals[c.id] = vals; g.gr[c.id] = vals.map(() => null);
      // se agrupa sobre la superficie suavizada (gauss normalizado por sector); medias, mínimos y máximos salen de los valores de la capa
      const sm = sigma > 0 ? E.suavizarPix(xs, ys, gs, vals, RES, sigma) : vals;
      // capas por clases: valor de clase de cada punto (5 m) dentro de cada sector (se cuenta con los puntos del archivo y no con la grilla, que mezcla clases vecinas al interpolar)
      const clasesSec = esPorClases(c) ? g.sids.map(() => []) : null, clasesTodo = [];
      if (clasesSec) pts.forEach(q => { const j = celdaDe(q.x, q.y); if (j >= 0) { clasesSec[g.pix[j][2]].push(q.v); clasesTodo.push(q.v); } });
      const nClases = (pos, si) => clasesSec ? E.clasesPresentes(si == null ? clasesTodo : clasesSec[si], si == null ? clasesTodo : clasesSec[si], 0.01) : null;
      const agrupar = (pos, si) => { const nc = nClases(pos, si), kMax = nc == null ? cfg.kMax : E.kMaxClases(nc, cfg.kMax), cl = E.clusterAuto(pos.map(i => [sm[i]]), Object.assign({}, cfg, { kMax, pixelHa, valsOrig: pos.map(i => vals[i]) })); cl.sigma = sigma; cl.kMaxUsado = kMax; if (nc != null) cl.nClases = nc; return cl; };
      g.sids.forEach((sid, si) => {
        const pos = []; g.pix.forEach((p, i) => { if (p[2] === si && vals[i] != null) pos.push(i); });
        const ps = P.cem.porSector[sid] = P.cem.porSector[sid] || {};
        if (!pos.length) return;
        const st = E.statsIndice(pos.map(i => vals[i]));
        let grupos = null;
        if (pos.length >= 4) { const cl = agrupar(pos, si); pos.forEach((i, j) => g.gr[c.id][i] = cl.labels[j]); grupos = resumen(cl); }
        ps[c.id] = { stats: redondear(st), grupos, n: pos.length, cobertura: +(pos.length / g.pix.filter(p => p[2] === si).length * 100).toFixed(1) };
      });
      const todos = []; vals.forEach((v, i) => { if (v != null) todos.push(i); });
      if (todos.length >= 4) { const cl = agrupar(todos, null); const lab = vals.map(() => null); todos.forEach((i, j) => lab[i] = cl.labels[j]); P.cem.campoGr[c.id] = Object.assign(resumen(cl), { labels: lab }); }
    }
    P.cem.grilla = g;
    const c0 = cs[0];
    P.sectores.forEach(s => { const x = P.cem.porSector[s.id] && P.cem.porSector[s.id][c0.id]; s.cemMedia = x ? +x.stats.media.toFixed(2) : null; });
    P.cem.puntos = c0.puntos || []; P.cem.campo = c0.nombre; P.cem.unidad = c0.unidad;
    A.temp.firmaZonas = null; if (A.autoZonas) A.autoZonas();
  }
  A.construirCEM = construir;
  function resumen(c) {
    return { k: c.k, silueta: c.silueta != null ? +c.silueta.toFixed(4) : null, silScores: (c.silScores || []).map(q => ({ k: q.k, s: +q.s.toFixed(4), ok: q.ok })), kAuto: c.kAuto, silAuto: c.silAuto != null ? +c.silAuto.toFixed(4) : null, umb: (c.umbrales || []).map(u => +u.toFixed(5)), sig: c.sigma, kMaxUsado: c.kMaxUsado, nClases: c.nClases, homogeneo: c.homogeneo || undefined, dominante: c.dominante, domMedia: +c.clusters[c.dominante].media.toFixed(3),
      clusters: c.clusters.map(q => ({ id: q.id, n: q.n, areaHa: +q.areaHa.toFixed(3), media: +q.media.toFixed(3), min: +q.min.toFixed(3), max: +q.max.toFixed(3), sd: +q.sd.toFixed(3) })) };
  }
  function redondear(st) { const o = {}; Object.entries(st).forEach(([k, v]) => o[k] = typeof v === 'number' && isFinite(v) ? +v.toFixed(3) : v); return o; }

  /** Descriptor para el mapa (misma forma que los índices satelitales) */
  A.cemDescriptor = function (opt) {
    const P = A.P, g = P.cem && P.cem.grilla; if (!g) return null;
    const cs = capas().filter(c => g.vals[c.id]); if (!cs.length) return null;
    const c = cs.find(x => x.id === A.temp.cemSel) || cs[0];
    const todas = cs.map(t => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, vals: g.vals[t.id], labels: g.gr[t.id], grupos: sid => sid && P.cem.porSector[sid] && P.cem.porSector[sid][t.id] && P.cem.porSector[sid][t.id].grupos }));
    const cg = P.cem.campoGr[c.id];
    const D = defCapa(c, g.vals[c.id]), rgbHex = q => '#' + q.map(v => v.toString(16).padStart(2, '0')).join(''), pal = D.rampa;
    const escala = opt && opt.escala ? opt.escala : A.escalaCEM(), vals = g.vals[c.id];
    // rango p2–p98 de cada sector (si el sector tiene muy pocos píxeles, el del campo)
    const rs = g.sids.map((_, si) => { const vs = []; for (let i = 0; i < g.pix.length; i++) if (g.pix[i][2] === si && vals[i] != null && isFinite(vals[i])) vs.push(vals[i]); if (vs.length < 10) return D.rango.slice(); let lo = E.quantile(vs, 0.02), hi = E.quantile(vs, 0.98); if (!(hi - lo > 1e-6)) { const m = (hi + lo) / 2, d = Math.max(Math.abs(m) * 0.01, 0.01); lo = m - d; hi = m + d; } return [lo, hi]; });
    let ord = null; if (escala === 'cuantiles') ord = Float64Array.from(vals.filter(v => v != null && isFinite(v))).sort();
    /** Valor → posición 0..1 en la paleta, según la escala elegida (si = índice de sector) */
    const norm = (v, si) => {
      if (escala === 'sector' && si != null && rs[si]) return (v - rs[si][0]) / ((rs[si][1] - rs[si][0]) || 1);
      if (escala === 'cuantiles' && ord.length) { let a = 0, b = ord.length; while (a < b) { const m = (a + b) >> 1; if (ord[m] < v) a = m + 1; else b = m; } return a / ord.length; }
      return (v - D.rango[0]) / ((D.rango[1] - D.rango[0]) || 1);
    };
    return {
      tipo: 'cem', clave: c.id, D, paleta: pal, sigma: P.cem.sigma > 0 ? P.cem.sigma : undefined, escala, rangosSector: rs, norm,
      /** Color de una zona según su media (paleta de la capa; si = sector, para la escala por sector) */
      colorMedia: (m, si) => rgbHex(E.colorPaleta(Math.max(0, Math.min(1, norm(m, si))), pal)),
      mediaZona: (ver, si, z) => { if (ver === 'campo') { const q = cg && cg.clusters[z]; return q ? q.media : null; } const x = P.cem.porSector[g.sids[si]] && P.cem.porSector[g.sids[si]][c.id], q = x && x.grupos && x.grupos.clusters[z]; return q ? q.media : null; }, epsg: g.epsg, res: g.res, sids: g.sids, pix: g.pix, vals: g.vals[c.id], labels: g.gr[c.id],
      labelsCampo: cg ? cg.labels : null, resumenCampo: cg, todas,
      sector: sid => { const x = P.cem.porSector[sid] && P.cem.porSector[sid][c.id]; return x ? { media: x.stats.media, grupos: x.grupos } : null; }
    };
  };

  /** Para cada píxel de la grilla base ({epsg, pix}) devuelve el índice del píxel más cercano (≤ 1,2 píxeles) del mapa satelital m, o -1 */
  A.indicePixeles = async function (base, m) {
    await Geo.ensureProj4();
    const mismo = +m.epsg === +base.epsg, pr = mismo ? null : [Geo.projector(base.epsg), Geo.projector(m.epsg)];
    const key = (x, y) => Math.round(x / m.res) * 1e7 + Math.round(y / m.res), idx = new Map(); m.pix.forEach((p, i) => idx.set(key(p[0], p[1]), i));
    const buscar = (x, y) => { if (pr) { const [lo, la] = pr[0].inv(x, y); [x, y] = pr[1].fwd(lo, la); } let best = -1, bd = Infinity; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const i = idx.get(key(x + dx * m.res, y + dy * m.res)); if (i == null) continue; const d = (m.pix[i][0] - x) ** 2 + (m.pix[i][1] - y) ** 2; if (d < bd) { bd = d; best = i; } } return bd <= (m.res * 1.2) ** 2 ? best : -1; };
    return base.pix.map(p => buscar(p[0], p[1]));
  };
  /* ---------- Zonas de manejo por píxel (CEM + índices), k por silueta ---------- */
  async function zonasManejo(vars) {
    const P = A.P, g = P.cem.grilla, f = A.ultimaFechaMapa(), m = f && P.ndvi.mapas[f];
    let base, X = [], nombres = [];
    if (g) base = { epsg: g.epsg, res: g.res, sids: g.sids, pix: g.pix };
    else if (m) base = { epsg: m.epsg, res: m.res, sids: m.sids, pix: m.pix.map(p => [p[0], p[1], p[4]]) };
    else throw new Error('Necesitas CEM o una imagen satelital');
    const cols = [];
    vars.filter(v => v.startsWith('c:')).forEach(v => { const id = v.slice(2), c = capas().find(x => x.id === id); if (g && g.vals[id]) { cols.push(g.vals[id]); nombres.push('CEM ' + c.nombre); } });
    const ivs = vars.filter(v => v.startsWith('i:')).map(v => v.slice(2));
    if (ivs.length && m) {
      const mapa = await A.indicePixeles(base, m);
      ivs.forEach(k => { const arr = k === 'ndvi' ? m.pix.map(p => p[2]) : m.ind && m.ind[k]; if (!arr) return; cols.push(mapa.map(i => i >= 0 ? arr[i] : null)); nombres.push(E.INDICES[k].nombre + ' ' + f); });
    }
    if (!cols.length) throw new Error('Elige al menos una variable');
    X = base.pix.map((_, i) => cols.map(c => c[i]));
    const ok = X.map(x => x.every(v => v != null && isFinite(v))), Xv = X.filter((_, i) => ok[i]);
    if (Xv.length < 10) throw new Error('Muy pocos píxeles con todas las variables');
    const cl = E.clusterAuto(Xv, { kMax: A.cfgAgrupar().kMax, pixelHa: base.res * base.res / 10000, estandarizar: true, muestraSil: 3000 });
    let j = 0; const labels = ok.map(o => o ? cl.labels[j++] : null);
    const clusters = cl.clusters.map((c, i) => { const idx2 = []; labels.forEach((l, q) => { if (l === i) idx2.push(q); }); return { id: i, n: idx2.length, areaHa: +(idx2.length * base.res * base.res / 10000).toFixed(2), medias: cols.map(col => +E.mean(idx2.map(q => col[q])).toFixed(3)) }; });
    P.zonasPix = Object.assign({}, base, { labels, X: X.map(x => x.map(v => v == null ? null : +(+v).toFixed(3))), k: cl.k, silueta: cl.silueta != null ? +cl.silueta.toFixed(3) : null, silScores: cl.silScores, clusters, vars: nombres, sel: vars, fecha: ivs.length ? f : null, creado: new Date().toISOString() });
    return P.zonasPix;
  }
  A.zonasManejo = zonasManejo;

  /* ---------- Importación ---------- */
  A.cemImportar = { puntos: () => importarPuntos(), kmz: () => importarKMZ(), raster: () => importarRaster() }; // se reutilizan en la pestaña «Vigor + CEM»
  async function importarPuntos() {
    const f = await pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
    const t = await IO.readTable(f);
    if (IO.guess(t.headers, [/^lat/, /latitud/, /^y$/, /norte|northing/]) < 0 || IO.guess(t.headers, [/^lon/, /longitud/, /^lng/, /^x$/, /este|easting/]) < 0) return importarPorSector(t, f);
    const m = await A.mapearColumnas(t, [
      { k: 'lat', label: 'Latitud o Norte (Y)', req: true, regs: [/^lat/, /latitud/, /^y$/, /norte|northing/] },
      { k: 'lon', label: 'Longitud o Este (X)', req: true, regs: [/^lon/, /longitud/, /^lng/, /^x$/, /este|easting/] },
      { k: 'v', label: 'Valor CEM / CEa', req: true, regs: [/cea|eca|cem|^ec|conduct|ms\/m|ce_|^ce/] }
    ], 'Importar CEM (puntos)', `<div class="fgrid"><label class="fld"><span>Si las coordenadas son UTM, EPSG</span><input data-x="epsg" value="32719"><small>32719 = WGS84 UTM 19S (zona central-norte). 32718 = 18S.</small></label><label class="fld"><span>Nombre de la capa</span><input data-x="campo" maxlength="40" value="${esc(t.headers[IO.guess(t.headers, [/cea|eca|cem|^ec|conduct/])] || 'CEa')}"></label><label class="fld"><span>Unidad</span><input data-x="unidad" maxlength="12" value="mS/m"></label><label class="fld"><span>Fecha de la medición</span><input type="date" data-x="fecha"></label></div>`);
    if (!m) return;
    let pts = t.rows.map(r => ({ a: E.num(r[m.lat]), b: E.num(r[m.lon]), v: E.num(r[m.v]) })).filter(p => isFinite(p.a) && isFinite(p.b) && isFinite(p.v));
    if (!pts.length) return toast('No se encontraron filas con coordenadas y valor numérico', 'error');
    if (Math.abs(pts[0].a) > 90) { await Geo.ensureProj4(); const pr = Geo.projector(+m.extra.epsg || 32719); pts = pts.map(p => { const [lo, la] = pr.inv(p.b, p.a); return { lat: +la.toFixed(7), lon: +lo.toFixed(7), v: p.v }; }); }
    else pts = pts.map(p => ({ lat: p.a, lon: p.b, v: p.v }));
    const malos = pts.filter(p => Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180).length; if (malos) return toast(`${malos} puntos con coordenadas inválidas: revisa columnas y EPSG`, 'error');
    if (pts.length > 60000) { const paso = Math.ceil(pts.length / 60000); pts = pts.filter((_, i) => i % paso === 0); }
    await agregarCapa({ nombre: (m.extra.campo || 'CEa').slice(0, 40), unidad: (m.extra.unidad || '').slice(0, 12), origen: 'puntos', fecha: m.extra.fecha || '', puntos: pts, archivo: f.name });
  }
  async function importarRaster() {
    if (!A.P.sectores.some(s => s.geom)) return toast('Primero dibuja los sectores en el mapa', 'error');
    const f = await pedirArchivo('.tif,.tiff'); if (!f) return;
    A.temp.rcem = { nombre: f.name.replace(/\.[^.]+$/, '').slice(0, 40), unidad: 'mS/m', banda: 1, epsg: '', fecha: '' };
    const v = await A.modal({ titulo: 'Importar mapa de CEM (GeoTIFF)', html: `<p class="muted">${esc(f.name)} · mapa de una banda (EM38, Veris, DUALEM u otro, ya interpolado).</p><div class="fgrid">${A.fld('Nombre de la capa', 'nombre', { obj: A.temp.rcem, type: 'text' })}${A.fld('Unidad', 'unidad', { obj: A.temp.rcem, type: 'text' })}${A.fld('Banda', 'banda', { obj: A.temp.rcem, step: 1, min: 1 })}${A.fld('EPSG (solo si el archivo no lo trae)', 'epsg', { obj: A.temp.rcem, type: 'text' })}${A.fld('Fecha de la medición', 'fecha', { obj: A.temp.rcem, type: 'date' })}</div>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Importar', v: 'ok', cls: 'primary' }], onOpen: w => A.enlazar(w, A.temp.rcem, () => { }) });
    if (v !== 'ok') return;
    try {
      toast('Leyendo el mapa…');
      const r = await Geo.puntosDesdeRaster(f, A.P.sectores, { banda: A.temp.rcem.banda, epsg: A.temp.rcem.epsg });
      if (!r.puntos.length) return toast('El mapa no tiene valores dentro de los sectores', 'error');
      await agregarCapa({ nombre: String(A.temp.rcem.nombre || 'CEM').slice(0, 40), unidad: String(A.temp.rcem.unidad || '').slice(0, 12), origen: 'raster', fecha: A.temp.rcem.fecha || '', puntos: r.puntos, resM: +r.resM.toFixed(2), epsgOrigen: r.epsg, archivo: f.name });
    } catch (e) { console.error(e); toast('No se pudo leer el GeoTIFF: ' + e.message, 'error'); }
  }

  /* ---------- Resumen de importación (todas las vías) ---------- */
  const rangoTxt = (a, b) => a === b ? n0(a, 1) : `${n0(a, 1)}–${n0(b, 1)}`;
  /** Muestra cuántos puntos caen en cada sector; si ninguno cae, avisa y no deja crear la capa. Devuelve true si se acepta. */
  async function confirmarResumen(c) {
    const r = K.resumenPuntos(c.puntos, A.P.sectores), u = c.unidad ? ' ' + esc(c.unidad) : '';
    c.resumen = { total: r.total, dentro: r.dentro, fuera: r.fuera };
    if (!r.dentro) {
      await A.modal({ titulo: 'Ningún punto cae en un sector', html: `<p class="aviso sol">Los ${n0(r.total)} puntos de «${esc(c.nombre)}» quedan fuera de todos los sectores. No se creó la capa.</p><p>Posibles causas: las coordenadas están en otra zona UTM (por ejemplo 19S en vez de 18S), las columnas de latitud y longitud están invertidas, o el archivo es de otro predio. Revisa también que los sectores estén dibujados en el mapa.</p>`, botones: [{ txt: 'Entendido', v: 'null', cls: 'primary' }] });
      return false;
    }
    const nota = c.valorUnico ? 'Valor único por sector: cada sector se llena con el valor del archivo.' : c.porClases ? 'Mapa por clases o zonas: los puntos son una grilla dentro de los polígonos; el valor es el de cada zona.' : '';
    const v = await A.modal({
      titulo: 'Resumen de la importación', ancho: true,
      html: `<p><b>${esc(c.nombre)}</b>${c.unidad ? ' (' + esc(c.unidad) + ')' : ''} · ${n0(r.total)} puntos leídos · <b>${n0(r.dentro)}</b> dentro de sectores${r.fuera ? ` · <span class="sol">${n0(r.fuera)} fuera de los sectores</span>` : ''}</p>
        <ul class="lista-res">${r.porSector.map(s => { const sc = A.P.sectores.find(x => x.id === s.id), cub = c.porClases && c.resM && sc && +sc.areaHa > 0 ? s.n * c.resM * c.resM / 10000 : null; return `<li><b>${esc(s.nombre)}</b>: ${n0(s.n)} puntos · ${esc(c.nombre)} ${rangoTxt(s.min, s.max)}${u}${cub != null ? ` · clases cubren ${n0(cub, 2)} ha de ${n0(+sc.areaHa, 2)} ha del polígono (${n0(cub / sc.areaHa * 100, 0)} %)` : ''}</li>`; }).join('')}</ul>
        ${r.porSector.length < A.P.sectores.filter(s => s.geom).length ? `<p class="muted small">${A.P.sectores.filter(s => s.geom).length - r.porSector.length} sector(es) quedan sin datos en esta capa.</p>` : ''}
        ${c.avisos ? c.avisos.map(a => `<p class="aviso sol small">${esc(a)}</p>`).join('') : ''}${nota ? `<p class="muted small">${esc(nota)}</p>` : ''}`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Importar capa', v: 'ok', cls: 'primary' }]
    });
    return v === 'ok';
  }
  /** Caja (lon/lat) de los sectores más un margen en grados, para no generar puntos lejos del predio */
  function cajaSectores(mg) {
    let b = [Infinity, Infinity, -Infinity, -Infinity]; A.P.sectores.forEach(s => { if (!s.geom) return; Geo.anillos(s.geom).forEach(r => r.forEach(([x, y]) => { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; })); });
    mg = mg == null ? 0.003 : mg; return [b[0] - mg, b[1] - mg, b[2] + mg, b[3] + mg];
  }
  const filtroCaja = b => (lo, la) => lo >= b[0] && lo <= b[2] && la >= b[1] && la <= b[3];

  /* ---------- Archivos sin coordenadas: sector + valor ---------- */
  async function importarPorSector(t, f) {
    const sectores = A.P.sectores.filter(s => s.geom);
    if (!sectores.length) return toast('Primero dibuja los sectores en el mapa', 'error');
    const m = await A.mapearColumnas(t, [
      { k: 'sec', label: 'Sector (nombre o número)', req: true, regs: [/sector|bloque|cuartel|potrero|lote|^s$/, /nombre|name|^id/] },
      { k: 'v', label: 'Valor CEM / CEa', req: true, regs: [/cea|eca|cem|^ec|conduct|ms\/m|ce_|^ce/] }
    ], 'Importar CEM por sector (el archivo no trae coordenadas)', `<p class="aviso sol small">No se encontraron columnas de latitud y longitud. Cada sector se llenará con su valor (si hay varias filas por sector, se promedian).</p><div class="fgrid"><label class="fld"><span>Nombre de la capa</span><input data-x="campo" maxlength="40" value="${esc(t.headers[IO.guess(t.headers, [/cea|eca|cem|^ec|conduct/])] || 'CEa')}"></label><label class="fld"><span>Unidad</span><input data-x="unidad" maxlength="12" value="mS/m"></label><label class="fld"><span>Fecha de la medición</span><input type="date" data-x="fecha"></label></div>`);
    if (!m) return;
    const grupos = new Map();
    t.rows.forEach(r => { const et = String(r[m.sec] ?? '').trim(), v = E.num(r[m.v]); if (!et || !isFinite(v)) return; if (!grupos.has(et)) grupos.set(et, []); grupos.get(et).push(v); });
    if (!grupos.size) return toast('No se encontraron filas con sector y valor numérico', 'error');
    const { mapa, sinCoincidencia } = K.coincidirSectores([...grupos.keys()], sectores);
    const avisos = [];
    if (sinCoincidencia.length) {
      const sel = {};
      const v = await A.modal({
        titulo: 'Asignar sectores', ancho: true,
        html: `<p class="muted">Estos nombres del archivo no coinciden con ningún sector. Elige a qué sector corresponde cada uno (o «No usar»).</p><div class="fgrid">${sinCoincidencia.map((e, i) => `<label class="fld"><span>«${esc(e)}» · ${n0(E.mean(grupos.get(e)), 1)}</span><select data-as="${i}"><option value="">— No usar —</option>${sectores.filter(s => !Object.values(mapa).includes(s.id)).map(s => `<option value="${esc(s.id)}">${esc(s.nombre)}</option>`).join('')}</select></label>`).join('')}</div>`,
        botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Continuar', v: 'ok', cls: 'primary' }],
        validar: (val, w) => { w.querySelectorAll('[data-as]').forEach(x => { if (x.value) sel[sinCoincidencia[+x.dataset.as]] = x.value; }); const ids = Object.values(sel); if (new Set(ids).size !== ids.length) { toast('Dos nombres apuntan al mismo sector', 'error'); return false; } }
      });
      if (v !== 'ok') return;
      Object.assign(mapa, sel);
      const sin = sinCoincidencia.filter(e => !sel[e]); if (sin.length) avisos.push('Sin usar por no coincidir con un sector: ' + sin.join(', '));
    }
    const asignados = Object.entries(mapa); if (!asignados.length) return toast('Ningún nombre del archivo coincide con un sector', 'error');
    const paso = RES / 2, orig = Geo.anillos(sectores[0].geom)[0][0], pts = [];
    const porId = new Map(); asignados.forEach(([et, id]) => { if (!porId.has(id)) porId.set(id, []); porId.get(id).push(...grupos.get(et)); });
    [...porId.entries()].forEach(([id, vs]) => { const s = sectores.find(x => x.id === id), v = +E.mean(vs).toFixed(3); Geo.anillos(s.geom).forEach((r, i) => { const rs = s.geom.type === 'MultiPolygon' ? s.geom.coordinates[i] : s.geom.coordinates; K.puntosEnAnillos(rs, paso, { orig }).forEach(q => { q.v = v; pts.push(q); }); }); });
    if (!pts.length) return toast('Los sectores son demasiado pequeños para generar puntos', 'error');
    const rep = [...porId.values()].filter(x => x.length > 1).length; if (rep) avisos.push(`${rep} sector(es) tenían varias filas: se usó el promedio.`);
    await agregarCapa({ nombre: (m.extra.campo || 'CEa').slice(0, 40), unidad: (m.extra.unidad || '').slice(0, 12), origen: 'sector', valorUnico: true, resM: paso, fecha: m.extra.fecha || '', puntos: pts, archivo: f.name, avisos });
  }

  /* ---------- KMZ / KML ---------- */
  const nomCampo = k => k === K.PSEUDO_N || k === K.PSEUDO_D || k === K.PSEUDO_R ? 'CEa' : k;
  async function dialogoCampo(titulo, intro, cands, defNombre, defUnidad) {
    const adiv = K.adivinarCampo(cands) || cands[0].clave, o = { nombre: nomCampo(adiv).slice(0, 40) || defNombre, unidad: defUnidad, fecha: '' };
    let sel = adiv;
    const v = await A.modal({
      titulo, ancho: true,
      html: `<p class="muted">${intro}</p><label class="fld"><span>Campo con el valor de CEM</span><select data-k="campo">${cands.map(c => `<option value="${esc(c.clave)}" ${c.clave === adiv ? 'selected' : ''}>${esc(c.clave)} · ${n0(c.n)} valores · ${n0(c.min, 1)} a ${n0(c.max, 1)} · ej. ${n0(c.ejemplo, 2)}</option>`).join('')}</select>${cands.length > 1 ? '<small>Hay varios campos numéricos: elige el que corresponde a la conductividad eléctrica aparente.</small>' : ''}</label>
        <div class="fgrid"><label class="fld"><span>Nombre de la capa</span><input data-x="nombre" maxlength="40" value="${esc(o.nombre)}"></label><label class="fld"><span>Unidad</span><input data-x="unidad" maxlength="12" value="${esc(o.unidad)}"></label><label class="fld"><span>Fecha de la medición</span><input type="date" data-x="fecha"></label></div>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Continuar', v: 'ok', cls: 'primary' }],
      onOpen: w => { const se = w.querySelector('[data-k="campo"]'), ni = w.querySelector('[data-x="nombre"]'); se.onchange = () => { ni.value = nomCampo(se.value).slice(0, 40); }; },
      validar: (val, w) => { sel = w.querySelector('[data-k="campo"]').value; o.nombre = w.querySelector('[data-x="nombre"]').value.trim().slice(0, 40) || defNombre; o.unidad = w.querySelector('[data-x="unidad"]').value.trim().slice(0, 12); o.fecha = w.querySelector('[data-x="fecha"]').value; }
    });
    return v === 'ok' ? Object.assign(o, { clave: sel }) : null;
  }
  async function importarKMZ() {
    const f = await pedirArchivo('.kmz,.kml'); if (!f) return;
    try {
      toast('Leyendo el archivo…');
      const T = { t0: performance.now() }; A.temp.kmzTiempos = T;
      const k = await K.abrirKMZ(new Uint8Array(await f.arrayBuffer())); T.zip = performance.now() - T.t0;
      const r = K.parseKML(k.kml); T.parse = performance.now() - T.t0 - T.zip;
      const an = K.analizarEstructura(r.placemarks); T.analisis = performance.now() - T.t0 - T.zip - T.parse;
      if (an.rica) return await asistenteKMZ(f, an, r, T);
      if (!A.P.sectores.some(s => s.geom)) return toast('Primero dibuja los sectores en el mapa', 'error');
      const pts = r.placemarks.filter(p => p.puntos.length), pols = r.placemarks.filter(p => p.poligonos.length);
      const opc = []; if (pts.length) opc.push(['puntos', `Puntos medidos (${n0(pts.length)})`]); if (pols.length) opc.push(['poligonos', `Polígonos de clases o zonas (${n0(pols.length)})`]); if (r.overlays.length) opc.push(['imagen', `Imágenes georreferenciadas (${r.overlays.length})`]);
      if (!opc.length) return toast('El archivo no tiene puntos, polígonos ni imágenes con coordenadas', 'error');
      let que = opc[0][0];
      if (opc.length > 1) { que = await A.modal({ titulo: 'El archivo trae varios tipos de datos', html: `<p class="muted">${esc(f.name)}. ¿Qué quieres importar?</p>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }].concat(opc.map(([v, t]) => ({ txt: t, v, cls: 'primary' }))) }); if (!que) return; }
      if (que === 'puntos') await kmzPuntos(f, pts);
      else if (que === 'poligonos') await kmzPoligonos(f, pols);
      else await kmzImagen(f, k, r.overlays);
    } catch (e) { console.error(e); toast('No se pudo leer el archivo: ' + e.message, 'error'); }
  }
  async function kmzPuntos(f, pms) {
    const cands = K.camposNumericos(pms, false);
    if (!cands.length) return toast('Los puntos no traen un valor numérico (ni en los datos extendidos, ni en el nombre o la descripción)', 'error');
    const o = await dialogoCampo('Importar CEM desde KMZ (puntos)', `${esc(f.name)} · ${n0(pms.length)} puntos.`, cands, 'CEa', 'mS/m'); if (!o) return;
    let puntos = K.puntosDePuntos(pms, o.clave); if (!puntos.length) return toast('No hay valores numéricos en ese campo', 'error');
    const avisos = []; if (puntos.length < pms.length) avisos.push(`${pms.length - puntos.length} puntos sin valor numérico se omitieron.`);
    if (puntos.length > 60000) { const paso = Math.ceil(puntos.length / 60000); puntos = puntos.filter((_, i) => i % paso === 0); avisos.push('Se submuestreó a 60.000 puntos.'); }
    await agregarCapa({ nombre: o.nombre, unidad: o.unidad, origen: 'puntos', fecha: o.fecha, puntos, archivo: f.name, avisos });
  }
  async function kmzPoligonos(f, pms) {
    const cands = K.camposNumericos(pms, true), filtro = filtroCaja(cajaSectores(0.004));
    let o, valores = null, avisos = [], clases = false;
    if (cands.length) o = await dialogoCampo('Importar CEM desde KMZ (polígonos por clases)', `${esc(f.name)} · ${n0(pms.length)} polígonos. Cada polígono se llena con puntos cada 5 m con su valor (un rango como «10-15», o Lower y Upper, usa el punto medio).`, cands, 'CEa', 'mS/m');
    else {
      const cl = K.clasesPorColor(pms);
      if (cl.length < 2) return toast('Los polígonos no traen un valor numérico (nombre, datos extendidos o descripción) ni colores distintos', 'error');
      const v = await A.modal({ titulo: 'Polígonos sin valor numérico', html: `<p>Los ${n0(pms.length)} polígonos no traen valor, pero tienen ${cl.length} colores distintos: <span class="chips">${cl.map(c => `<span class="cl" style="--c:${c.color}">${c.n}</span>`).join('')}</span></p><p class="aviso sol small">Puedes usar el orden de las clases (1 a ${cl.length}, según el orden del archivo). Ojo: <b>no es CEM en mS/m</b>, es una clase relativa; sirve para zonificar, no para comparar con otras mediciones.</p>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Usar orden de clases', v: 'ok', cls: 'primary' }] });
      if (v !== 'ok') return;
      clases = true; const orden = cl.map(c => c.color); valores = p => orden.indexOf(p.color) + 1 || NaN;
      o = { nombre: 'Clase de CEM (relativa)', unidad: 'clase', fecha: '', clave: null };
      avisos.push('Valores = número de clase (1 a ' + cl.length + '), no mS/m.');
    }
    if (!o) return;
    toast('Generando puntos dentro de los polígonos…');
    const g = K.puntosDePoligonos(pms, o.clave, { paso: 5, filtro, valores });
    if (g.sinValor) avisos.push(`${g.sinValor} polígonos sin valor se omitieron.`);
    if (g.lejos) avisos.push(`${g.lejos} polígonos quedan lejos de los sectores y se omitieron.`);
    if (g.paso > 5) avisos.push(`Se usó una grilla de ${n0(g.paso, 1)} m para no pasar de 60.000 puntos.`);
    if (!g.puntos.length) { await A.modal({ titulo: 'Ningún punto cae en un sector', html: `<p class="aviso sol">Los polígonos de «${esc(f.name)}» no generaron puntos cerca de los sectores (${g.lejos} quedan lejos). Puede ser otro predio o un archivo con coordenadas desplazadas.</p>`, botones: [{ txt: 'Entendido', v: 'null', cls: 'primary' }] }); return; }
    await agregarCapa({ nombre: o.nombre, unidad: o.unidad, origen: 'clases', porClases: true, claseRelativa: clases, resM: g.paso, fecha: o.fecha, puntos: g.puntos, archivo: f.name, avisos });
  }
  const aB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function decodificarImagen(bytes, mime) {
    const bmp = await createImageBitmap(new Blob([bytes], { type: mime })), esc2 = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * esc2)); cv.height = Math.max(1, Math.round(bmp.height * esc2));
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
    return { w: cv.width, h: cv.height, data: cx.getImageData(0, 0, cv.width, cv.height).data };
  }
  async function kmzImagen(f, k, ovs) {
    let ov = ovs[0];
    if (ovs.length > 1) { let ix = 0; const v = await A.modal({ titulo: 'Elige la imagen', html: `<label class="fld"><span>Imagen</span><select data-k="ov">${ovs.map((o, i) => `<option value="${i}">${esc(o.nombre)}</option>`).join('')}</select></label>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Continuar', v: 'ok', cls: 'primary' }], validar: (x, w) => { ix = +w.querySelector('[data-k="ov"]').value; } }); if (v !== 'ok') return; ov = ovs[ix]; }
    const im = K.buscarImagen(k.imagenes, ov.href), mime = im && K.mimeImg(im.ruta);
    if (!im || !mime) return toast(im ? 'Formato de imagen no soportado (usa PNG o JPG)' : `La imagen «${ov.href}» no está dentro del archivo (puede ser un enlace de internet). Exporta el KMZ con la imagen incluida.`, 'error');
    const b = ov.bounds, rot = ov.rotacion || ov.quad;
    const v = await A.modal({
      titulo: 'Imagen georreferenciada', ancho: true,
      html: `<p><b>${esc(ov.nombre)}</b> · ${(im.data.length / 1024).toFixed(0)} KB. Es una imagen: <b>no trae valores de CEM</b>, solo colores.</p>
        <p>Puedes mostrarla en el mapa como <b>imagen de referencia</b>, o convertirla en puntos si me das la leyenda (color → valor). Para formar zonas con silueta se necesitan valores numéricos.</p>${rot ? '<p class="muted small">La imagen está rotada o es un cuadrilátero: se ubica por su rectángulo envolvente.</p>' : ''}
        <label class="fld"><span>Nombre</span><input data-x="nombre" maxlength="40" value="${esc((ov.nombre || 'Mapa CEM').slice(0, 40))}"></label>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Solo imagen de referencia', v: 'ref' }, { txt: 'Convertir con leyenda', v: 'leg', cls: 'primary' }],
      validar: (x, w) => { A.temp.nomImg = w.querySelector('[data-x="nombre"]').value.trim().slice(0, 40) || 'Mapa CEM'; }
    });
    if (v === 'ref') return guardarReferencia(A.temp.nomImg, im, mime, b, f.name);
    if (v !== 'leg') return;
    const img = await decodificarImagen(im.data, mime), dom = K.coloresDominantes(img, 8);
    const leg = []; let oc = { nombre: A.temp.nomImg, unidad: 'mS/m', ref: true };
    const fila = (hex, val) => `<tr><td><input type="color" value="${hex}" data-lc></td><td><input type="number" step="any" data-lv value="${val ?? ''}" placeholder="Valor"></td><td><button type="button" class="icon-btn" data-ld>${ico('x')}</button></td></tr>`;
    const w2 = await A.modal({
      titulo: 'Leyenda de la imagen', ancho: true,
      html: `<p class="muted">Indica el valor de cada color del mapa (mira la leyenda del software que lo generó). Se detectaron los colores más frecuentes; deja en blanco los que no sean datos (fondo, bordes). Cada píxel toma el valor del color más cercano.</p>
        <table class="tbl compacta"><thead><tr><th>Color</th><th>Valor</th><th></th></tr></thead><tbody id="leg-b">${dom.map(c => fila(c.hex, '')).join('')}</tbody></table><button type="button" class="btn sm" id="leg-add">Agregar color</button>
        <div class="fgrid mt"><label class="fld"><span>Nombre de la capa</span><input data-x="nombre" maxlength="40" value="${esc(A.temp.nomImg)}"></label><label class="fld"><span>Unidad</span><input data-x="unidad" maxlength="12" value="mS/m"></label></div>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Convertir en puntos', v: 'ok', cls: 'primary' }],
      onOpen: w => { const tb = w.querySelector('#leg-b'); w.addEventListener('click', e => { const d = e.target.closest('[data-ld]'); if (d) d.closest('tr').remove(); }); w.querySelector('#leg-add').onclick = () => tb.insertAdjacentHTML('beforeend', fila('#888888', '')); },
      validar: (x, w) => { leg.length = 0; w.querySelectorAll('#leg-b tr').forEach(tr => { const val = E.num(tr.querySelector('[data-lv]').value); if (isFinite(val) && tr.querySelector('[data-lv]').value !== '') leg.push({ hex: tr.querySelector('[data-lc]').value, v: val }); }); if (leg.length < 1) { toast('Escribe el valor de al menos un color', 'error'); return false; } oc.nombre = w.querySelector('[data-x="nombre"]').value.trim().slice(0, 40) || 'CEM'; oc.unidad = w.querySelector('[data-x="unidad"]').value.trim().slice(0, 12); }
    });
    if (w2 !== 'ok') return;
    toast('Convirtiendo la imagen en puntos…');
    const g = K.puntosDeImagen(img, b, leg, { paso: 5, tol: 60, filtro: filtroCaja(cajaSectores(0.004)) });
    if (!g.puntos.length) return toast('Ningún píxel de la zona de los sectores coincide con los colores de la leyenda', 'error');
    await agregarCapa({ nombre: oc.nombre, unidad: oc.unidad, origen: 'imagen', porClases: true, resM: g.paso, fecha: '', puntos: g.puntos, archivo: f.name, avisos: [`Valores tomados de los colores de la imagen según tu leyenda (${leg.length} colores); ${n0(g.descartados)} píxeles no coincidieron y se omitieron.`] });
    guardarReferencia(oc.nombre, im, mime, b, f.name, true);
  }
  function guardarReferencia(nombre, im, mime, b, archivo, silencio) {
    const P = A.P; migrar(P);
    let id = 'ref' + (P.cem.refs.length + 1); while (P.cem.refs.some(x => x.id === id)) id += 'b';
    const url = `data:${mime};base64,${aB64(im.data)}`, guardada = im.data.length < 2 * 1024 * 1024;
    const ref = { id, nombre, bounds: b.map(x => +x.toFixed(7)), op: 0.7, ver: true, archivo, guardada };
    if (guardada) ref.url = url; else { A.temp.refUrl = A.temp.refUrl || {}; A.temp.refUrl[id] = url; }
    P.cem.refs.push(ref);
    if (A.bitacora) A.bitacora('suelo', `Agregó imagen de referencia «${nombre}»`);
    A.cambio(); redibujar();
    if (!silencio) toast(guardada ? `Imagen «${nombre}» agregada al mapa` : `Imagen «${nombre}» agregada solo para esta sesión (pesa más de 2 MB y no se guarda en el proyecto)`, guardada ? '' : 'error');
  }
  let lyRefs = null;
  function pintarRefs() {
    const map = Geo.map, L = root.L; if (!map || !L) return;
    if (lyRefs) { try { map.removeLayer(lyRefs); } catch (e) { /* mapa anterior */ } lyRefs = null; }
    if (!map.getPane('refsCEM')) { const pn = map.createPane('refsCEM'); pn.style.zIndex = 350; pn.style.pointerEvents = 'none'; }
    lyRefs = L.layerGroup();
    ((A.P.cem && A.P.cem.refs) || []).forEach(r => { if (!r.ver) return; const url = r.url || (A.temp.refUrl || {})[r.id]; if (url && r.bounds && r.bounds.length === 4) L.imageOverlay(url, [[r.bounds[0], r.bounds[1]], [r.bounds[2], r.bounds[3]]], { opacity: r.op, interactive: false, pane: 'refsCEM' }).addTo(lyRefs); });
    lyRefs.addTo(map);
  }
  const origenTxt = c => ({ raster: 'GeoTIFF' + (c.resM ? ` (${n0(c.resM, 1)} m)` : ''), clases: 'KMZ por clases', sector: 'valor único por sector', imagen: 'imagen + leyenda' }[c.origen] || (/\.km[lz]$/i.test(c.archivo || '') ? 'KMZ puntos' : 'puntos'));
  async function agregarCapa(c, op) {
    const P = A.P; migrar(P); op = op || {};
    if (!op.sinResumen && !await confirmarResumen(c)) return false;
    { const base = c.nombre; let k = 2; while (P.cem.capas.some(x => x.nombre === c.nombre)) c.nombre = (base.slice(0, 34) + ' (' + k++ + ')'); }
    let id = 'cem' + (P.cem.capas.length + 1); while (P.cem.capas.some(x => x.id === id)) id += 'b';
    P.cem.capas.push(Object.assign({ id, importado: new Date().toISOString() }, c));
    if (op.sinConstruir) { A.temp.cemSel = A.temp.cemSel || id; if (A.bitacora) A.bitacora('suelo', `Importó capa de CEM «${c.nombre}» (${c.puntos.length} puntos, ${c.origen})`); return id; }
    await construir();
    A.temp.fuenteMapa = 'cem'; A.temp.cemSel = id; A.temp.verCapa = 'valores';
    if (A.bitacora) A.bitacora('suelo', `Importó capa de CEM «${c.nombre}» (${c.puntos.length} puntos, ${c.origen})`);
    A.cambio(); redibujar();
    const r = c.resumen || {}; toast(`Capa «${c.nombre}» importada: ${n0(r.dentro != null ? r.dentro : c.puntos.length)} puntos en sectores${r.fuera ? ` (${n0(r.fuera)} fuera)` : ''}`);
    return true;
  }

  /* ---------- Asistente para archivos de ArcGIS / QGIS con carpetas ---------- */
  const haTxt = v => v == null ? '–' : n0(v, 2) + ' ha';
  async function asistenteKMZ(f, an, r, T) {
    const P = A.P, exist = P.sectores.filter(s => s.geom);
    an.contornos.forEach(c => {
      c.geom = K.aGeoJSON(c.poligonos);
      const sol = exist.map(s => ({ s, fr: K.fraccionDentro(c.poligonos, s.geom) })).filter(x => x.fr > 0.05).sort((a, b) => b.fr - a.fr)[0];
      c.solape = sol || null; c.accion = sol ? (sol.fr >= 0.5 ? 'actualizar' : 'crear') : 'crear';
    });
    const cmp = K.compararAreas(an), refs = an.puntos.filter(g => !g.campoCEM), cemPts = an.puntos.filter(g => g.campoCEM);
    const sec = an.contornos.length ? `<h4>Sectores desde los contornos</h4>
      <label class="chk"><input type="checkbox" data-w="sec" checked><span>Crear o actualizar sectores desde «${esc(an.contornos[0].carpeta)}» (${an.contornos.length} contornos)</span></label>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Superficie calculada</th><th>Has del archivo</th><th>Diferencia</th><th>Acción</th></tr></thead><tbody>${an.contornos.map((c, i) => `<tr><td><b>${esc(c.nombre)}</b></td><td>${haTxt(c.haCalc)}</td><td>${haTxt(c.haArchivo)}</td><td>${c.haArchivo ? n0((c.haCalc - c.haArchivo) / c.haArchivo * 100, 1) + ' %' : '–'}</td><td><select data-acc="${i}"><option value="crear" ${c.accion === 'crear' ? 'selected' : ''}>Crear sector nuevo</option>${c.solape ? `<option value="actualizar" ${c.accion === 'actualizar' ? 'selected' : ''}>Actualizar «${esc(c.solape.s.nombre)}» (se superpone ${n0(c.solape.fr * 100, 0)} %)</option>` : ''}<option value="ignorar">Ignorar</option></select></td></tr>`).join('')}</tbody></table></div>
      ${exist.length ? `<p class="muted small">Ya hay ${exist.length} sector(es) en el proyecto. Si actualizas uno, se reemplaza su polígono (se conservan nombre, variedad y datos); conviene recalcular después los mapas satelitales de ese sector.</p>` : ''}` : '';
    const capasH = an.capas.length ? `<h4>Capas de CEM</h4><p class="muted small">La unidad, la fecha de la medición y el equipo se piden en el resumen final.</p>
      ${an.capas.map((L, i) => `<label class="chk"><input type="checkbox" data-wc="${i}" checked><span><b>${esc(L.nombre)}</b> · ${L.prof ? `profundidad ${L.prof[0]}–${L.prof[1]} cm · ` : ''}${L.subs.length} subcarpeta(s) · ${n0(L.pms.length)} clases (${n0(L.nPol)} polígonos) · rango de clases ${n0(L.rango[0], 1)} a ${n0(L.rango[1], 1)}</span></label>`).join('')}
      <p class="muted small">Cada carpeta de primer nivel es una capa distinta; sus subcarpetas se unen y cada polígono toma el punto medio entre Lower y Upper (se guardan también la clase y el rango).</p>
      <details class="sp-sec"><summary>Superficie de las clases frente al polígono de cada sector</summary><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Capa</th><th>Subcarpeta</th><th>Contorno(s) que ocupa</th><th>Superficie de las clases</th><th>«Hectares» del archivo</th><th>Superficie de los contornos</th><th>Dif.</th></tr></thead><tbody>${cmp.flatMap(c => c.filas.map(x => `<tr><td>${esc(c.capa)}</td><td>${esc(x.subcarpeta)}</td><td>${esc(x.contornos.join(' + ') || '–')}</td><td>${haTxt(x.haClases)}</td><td>${haTxt(x.haArchivo)}</td><td>${haTxt(x.haContorno)}</td><td>${x.difPct == null ? '–' : n0(x.difPct, 1) + ' %'}</td></tr>`)).join('')}</tbody></table></div><p class="aviso sol small">Ojo: el número de la subcarpeta («Sector3») no es el mismo que el Id del contorno; los datos se asignan a cada sector por su posición, no por el nombre.</p></details>` : '';
    const refH = refs.length ? `<h4>Puntos de referencia</h4>${refs.map((g, i) => `<label class="chk"><input type="checkbox" data-wr="${i}" checked><span><b>${esc(g.nombre)}</b> · ${g.pms.length} puntos sin valor de CEM${g.campoNumeracion ? ` · numeración: «${esc(g.campoNumeracion)}»` : ''}. Se guardan como puntos de referencia (calicatas), no como CEM.</span></label>`).join('')}` : '';
    const cemP = cemPts.length ? `<p class="aviso sol small">También trae ${cemPts.map(g => `${g.pms.length} puntos con valor de CEM («${esc(g.nombre)}»)`).join(', ')}: impórtalos aparte con este mismo botón (el archivo solo con esos puntos).</p>` : '';
    const v = await A.modal({
      titulo: 'Contenido del archivo', ancho: true, html: `<p class="muted">${esc(f.name)} · ${n0(r.placemarks.length)} elementos · leído en ${n0((T.zip + T.parse + T.analisis) / 1000, 1)} s. Elige qué importar.</p>${sec}${capasH}${refH}${cemP}`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Importar lo marcado', v: 'ok', cls: 'primary' }],
      validar: (x, w) => {
        const q = a => w.querySelector(a);
        T.cfg = { sec: !!(q('[data-w="sec"]') && q('[data-w="sec"]').checked), acc: an.contornos.map((c, i) => (q(`[data-acc="${i}"]`) || {}).value || 'ignorar'), capas: an.capas.map((L, i) => !!(q(`[data-wc="${i}"]`) && q(`[data-wc="${i}"]`).checked)), refs: refs.map((g, i) => !!(q(`[data-wr="${i}"]`) && q(`[data-wr="${i}"]`).checked)), unidad: (q('[data-w="unidad"]') || { value: 'mS/m' }).value.trim().slice(0, 12), fecha: (q('[data-w="fecha"]') || { value: '' }).value };
        const haySec = exist.length || (T.cfg.sec && T.cfg.acc.some(a => a !== 'ignorar'));
        if (!T.cfg.sec && !T.cfg.capas.some(Boolean) && !T.cfg.refs.some(Boolean)) { toast('Marca al menos una opción', 'error'); return false; }
        if (T.cfg.capas.some(Boolean) && !haySec) { toast('Para importar capas de CEM se necesitan sectores: marca «Crear sectores» o dibújalos antes', 'error'); return false; }
      }
    });
    if (v !== 'ok') return;
    const cfg = T.cfg; let nuevos = [], act = []; const prev = [], finca0 = { lon: P.finca.lon, lat: P.finca.lat };
    // 1) sectores
    if (cfg.sec) {
      const sinSectores = !exist.length;
      an.contornos.forEach((c, i) => {
        if (cfg.acc[i] === 'ignorar') return;
        if (cfg.acc[i] === 'actualizar' && c.solape) { const s = c.solape.s; prev.push({ s, geom: s.geom, areaHa: s.areaHa }); s.geom = c.geom; if (!s.areaManual) s.areaHa = +c.haCalc.toFixed(3); act.push(s); }
        else { const s = S.sectorNuevo({ nombre: c.nombre, geom: c.geom, areaHa: +c.haCalc.toFixed(3), notas: `Contorno del archivo ${f.name}` + (c.haArchivo ? ` (Has ${n0(c.haArchivo, 2)})` : '') }); P.sectores.push(s); nuevos.push(s); }
      });
      if (nuevos.length || act.length) {
        if (A.sueloObsoleto) A.sueloObsoleto(); if (A.bitacora) A.bitacora('sectores', `Importó contornos de «${f.name}»: ${nuevos.length} sectores nuevos${act.length ? `, ${act.length} actualizados` : ''}`);
        if (sinSectores && nuevos.length) { const cc = Geo.centroide(nuevos[0].geom); if (cc && (Math.abs(cc[0] - +P.finca.lon) > 0.05 || Math.abs(cc[1] - +P.finca.lat) > 0.05)) { P.finca.lon = +cc[0].toFixed(5); P.finca.lat = +cc[1].toFixed(5); } }
        Geo.dibujarSectores(P.sectores); Geo.encuadrar(); A.cambio();
      }
    }
    // 2) capas: se generan los puntos de todas y se confirma TODO en un solo resumen (con nombres de sectores, fecha y equipo)
    T.capasHechas = []; const pend = [];
    for (let i = 0; i < an.capas.length; i++) {
      if (!cfg.capas[i]) continue; const L = an.capas[i], t1 = performance.now();
      toast(`Generando puntos de «${L.nombre}»…`); await new Promise(rs => setTimeout(rs, 20));
      const g = K.puntosDePoligonos(L.pms, K.PSEUDO_R, { paso: 5, max: 30000, filtro: filtroCaja(cajaSectores(0.004)) });
      T.puntos = (T.puntos || 0) + performance.now() - t1;
      const avisos = []; if (g.sinValor) avisos.push(`${g.sinValor} polígonos sin Lower/Upper se omitieron.`); if (g.paso > 5) avisos.push(`Se usó una grilla de ${n0(g.paso, 1)} m para no pasar de 30.000 puntos.`);
      if (!g.puntos.length) { toast(`«${L.nombre}» no generó puntos dentro de los sectores`, 'error'); continue; }
      const cObj = { nombre: L.nombre.slice(0, 40), unidad: 'mS/m', origen: 'clases', porClases: true, rangoClases: true, resM: g.paso, fecha: '', puntos: g.puntos, archivo: f.name, avisos, profundidad: L.prof ? `${L.prof[0]}–${L.prof[1]} cm` : '', prof: L.prof || undefined, clases: K.clasesDeCapa(L) };
      const rs = K.resumenPuntos(cObj.puntos, P.sectores); cObj.resumen = { total: rs.total, dentro: rs.dentro, fuera: rs.fuera };
      if (!rs.dentro) { toast(`«${L.nombre}»: ningún punto cae en un sector (coordenadas de otra zona o de otro predio)`, 'error'); continue; }
      pend.push({ cObj, rs });
    }
    const deshacer = () => { nuevos.forEach(s => { const i = P.sectores.indexOf(s); if (i >= 0) P.sectores.splice(i, 1); }); prev.forEach(q => { q.s.geom = q.geom; q.s.areaHa = q.areaHa; }); P.finca.lon = finca0.lon; P.finca.lat = finca0.lat; if (A.sueloObsoleto) A.sueloObsoleto(); Geo.dibujarSectores(P.sectores); A.cambio(); };
    if (nuevos.length || act.length || pend.length) {
      const equipos = ['', 'EM38', 'EM38-MK2', 'DUALEM', 'Veris 3100', 'Otro equipo'];
      const secH = nuevos.length || act.length ? `<h4>Sectores (puedes cambiarles el nombre)</h4><div class="fgrid">${nuevos.concat(act).map(s => `<label class="fld"><span>${nuevos.includes(s) ? 'Nuevo' : 'Actualizado'} · ${n0(+s.areaHa, 2)} ha</span><input data-rn="${s.id}" maxlength="60" value="${esc(s.nombre)}"></label>`).join('')}</div>` : '';
      const capH = pend.length ? `<h4>Capas de CEM</h4>${pend.map(({ cObj: c, rs: r }) => `<p><b>${esc(c.nombre)}</b> · ${n0(r.total)} puntos leídos · <b>${n0(r.dentro)}</b> dentro de sectores${r.fuera ? ` · <span class="sol">${n0(r.fuera)} fuera de los sectores</span>` : ''}</p>
          <ul class="lista-res">${r.porSector.map(q => `<li><b>${esc(q.nombre)}</b>: ${n0(q.n)} puntos · ${esc(c.nombre)} ${rangoTxt(q.min, q.max)}</li>`).join('')}</ul>${c.avisos.map(a => `<p class="aviso sol small">${esc(a)}</p>`).join('')}`).join('')}
        <div class="fgrid"><label class="fld"><span>Unidad</span><input data-r="unidad" maxlength="12" value="mS/m"></label><label class="fld"><span>Fecha de la medición</span><input type="date" data-r="fecha"></label><label class="fld"><span>Equipo de medición</span><select data-r="equipo">${equipos.map(e => `<option value="${esc(e)}">${e || 'Sin indicar'}</option>`).join('')}</select></label></div>
        <p class="muted small">La fecha sirve para comparar campañas de medición; el equipo (EM38, DUALEM…) queda anotado en la capa.</p>` : '';
      const refN = refs.filter((g, i) => cfg.refs[i]).reduce((n, g) => n + g.pms.length, 0);
      const R2 = {};
      const v2 = await A.modal({ titulo: 'Resumen de la importación', ancho: true, fijo: true, validar: (x, w) => { const q = a => w.querySelector(a); R2.ren = [...w.querySelectorAll('[data-rn]')].map(i => [i.dataset.rn, i.value.trim().slice(0, 60)]); R2.unidad = (q('[data-r="unidad"]') || { value: 'mS/m' }).value.trim().slice(0, 12) || 'mS/m'; R2.fecha = (q('[data-r="fecha"]') || { value: '' }).value; R2.equipo = (q('[data-r="equipo"]') || { value: '' }).value; }, html: `<p class="muted">${esc(f.name)}: ${nuevos.length ? nuevos.length + ' sectores nuevos' : ''}${act.length ? (nuevos.length ? ', ' : '') + act.length + ' actualizados' : ''}${pend.length ? ' · ' + pend.length + ' capa(s) de CEM' : ''}${refN ? ' · ' + refN + ' puntos de referencia' : ''}. Revisa y confirma una sola vez.</p>${secH}${capH}`,
        botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Importar todo', v: 'ok', cls: 'primary' }] });
      if (v2 !== 'ok') { deshacer(); toast('Importación cancelada'); return; }
      (R2.ren || []).forEach(([id, nom]) => { const sc = P.sectores.find(q => q.id === id); if (sc && nom) sc.nombre = nom; });
      if (R2.ren && R2.ren.length) Geo.dibujarSectores(P.sectores);
      for (const { cObj } of pend) {
        cObj.unidad = R2.unidad; cObj.fecha = R2.fecha; if (R2.equipo) cObj.equipo = R2.equipo;
        const id = await agregarCapa(cObj, { sinConstruir: true, sinResumen: true }); if (id) T.capasHechas.push(id);
      }
    }
    if (T.capasHechas.length) {
      const t2 = performance.now(); toast('Calculando la grilla de suelo y los grupos por silueta…'); await new Promise(rs => setTimeout(rs, 20));
      await construir(); T.construir = performance.now() - t2; A.temp.fuenteMapa = 'cem'; A.temp.cemSel = T.capasHechas[0]; A.temp.verCapa = 'valores';
    }
    // 3) puntos de referencia
    refs.forEach((g, i) => { if (!cfg.refs[i]) return; const n = A.puntosRefAgregar ? A.puntosRefAgregar(g.nombre, g.pms.map(p => ({ nombre: p.nombre, lon: p.puntos[0][0], lat: p.puntos[0][1], props: p.campos })), g.campoNumeracion) : 0; T.refs = (T.refs || 0) + n; });
    T.total = performance.now() - T.t0;
    A.cambio(); redibujar(); if (A.zoomASectores) A.zoomASectores();
    toast(`Importado: ${nuevos.length ? nuevos.length + ' sectores nuevos' : ''}${act.length ? ', ' + act.length + ' actualizados' : ''}${T.capasHechas.length ? ' · ' + T.capasHechas.length + ' capas de CEM' : ''}${T.refs ? ' · ' + T.refs + ' puntos de referencia' : ''}`);
  }
  const claveSectorTxt = t => K.claveSector(t);

  /* ---------- Vista ---------- */
  A.vistas.suelo = {
    render(el) {
      const P = A.P; migrar(P);
      if (capas().length && (!P.cem.grilla || P.cem.algo !== 2) && P.sectores.some(s => s.geom)) { construir().then(() => { A.cambio(); this.render(el); }); el.innerHTML = '<div class="map-load">Calculando grilla de suelo…</div>'; return; }
      el.innerHTML = cab('Suelo · CEM y zonas de manejo', 'La conductividad eléctrica aparente (CEM/CEa) muestra la variabilidad del suelo: textura, humedad y sales. Cada capa se lleva a una grilla de 10 m, se agrupa con k-medias eligiendo k por coeficiente silueta (en cada sector y en todo el campo) y se combina con los índices satelitales para definir zonas de manejo.',
        `<button class="btn primary" id="b-cem">${ico('subir')} CEM puntos (CSV / Excel)</button><button class="btn" id="b-cemk">${ico('subir')} Mapa KMZ / KML</button><button class="btn" id="b-cemr">${ico('subir')} Mapa CEM (GeoTIFF)</button>`) +
        `<div data-out="capas"></div><div data-out="refs"></div>
        <div class="grid2">${card('Mapa de suelo', `<div id="panel-capas"></div><div id="map-holder" class="map-holder"></div><p class="muted small">Toca un punto para ver el valor de cada capa, su grupo en el sector y su segmento del campo.</p>`, { cls: 'span2' })}</div>
        <div data-out="sectores"></div><div data-out="muestreo"></div><div data-out="puntosref"></div><div data-out="zonas"></div>`;
      $('#b-cem').onclick = () => importarPuntos();
      $('#b-cemk').onclick = () => importarKMZ();
      $('#b-cemr').onclick = () => importarRaster();
      if (A.temp.verCapa === 'ninguna') A.temp.verCapa = 'valores';
      A.montarMapa($('#map-holder')).then(ok => { if (ok) pintarRefs(); if (ok) A.panelCapas($('#panel-capas'), { extras: ['zonas'], soloCEM: !!capas().length && A.temp.fuenteMapa !== 'indice', onCambio: () => { this.salidasSector(); this.salidasMuestreo(); } }); });
      this.salidas();
    },
    salidas() {
      const P = A.P, o = $('[data-out="capas"]'); if (!o) return;
      const cs = capas();
      if (!cs.length) o.innerHTML = card('', `<div class="vacio">${ico('suelo', 'xl')}<h3>Sin datos de CEM</h3><p>Importa puntos (CSV o Excel con coordenadas lat/lon o UTM y el valor, o con sector y valor), un mapa KMZ/KML (puntos, polígonos por clases o imagen) o un GeoTIFF ya interpolado. Puedes cargar varias capas, por ejemplo CEa superficial (0–75 cm) y profunda (0–150 cm). Si no tienes CEM, las zonas se forman con los índices satelitales y la variedad.</p></div>`);
      else {
        const g = P.cem.grilla;
        o.innerHTML = card('Capas de suelo', `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Capa</th><th>Origen</th><th>Fecha</th><th>Puntos</th><th>Mín · media · máx</th><th>Segmentos del campo (k · silueta)</th><th></th></tr></thead><tbody>${cs.map(c => { const vs = g && g.vals[c.id] ? g.vals[c.id].filter(v => v != null) : []; const cg = P.cem.campoGr[c.id]; return `<tr><td><b>${esc(c.nombre)}</b> <small class="muted">${esc(c.unidad || '')}</small></td><td>${esc(origenTxt(c))}${c.claseRelativa ? ' <span class="chip sm">Clase relativa</span>' : c.porClases ? ' <span class="chip sm">Por clases</span>' : ''}${c.valorUnico ? ' <span class="chip sm">Valor único</span>' : ''}</td><td>${esc(c.fecha || '–')}</td><td>${n0(c.puntos.length)}</td><td>${vs.length ? `${n0(Math.min(...vs), 1)} · ${n0(E.mean(vs), 1)} · ${n0(Math.max(...vs), 1)}` : '<span class="muted">Sin valores en los sectores</span>'}</td><td>${cg ? `k=${cg.k} · S ${n0(cg.silueta, 2)}` : '–'}</td><td><span class="ed-acc"><button class="icon-btn" data-cedit="${esc(c.id)}" title="Editar capa (nombre, unidad, fecha)" aria-label="Editar capa ${esc(c.nombre)}">${ico('editar')}</button><button class="icon-btn" data-cdel="${esc(c.id)}" title="Eliminar capa" aria-label="Eliminar capa ${esc(c.nombre)}">${ico('basura')}</button></span></td></tr>`; }).join('')}</tbody></table></div>
          <div class="row wrap mt"><button class="btn sm" id="b-cem-rec">Recalcular (si cambiaste sectores)</button><button class="btn sm" id="b-cem-xls">${ico('bajar')} Descargar Excel</button><button class="btn sm" id="b-cem-csv">${ico('bajar')} Grilla 10 m (CSV)</button></div>`);
        $$('[data-cedit]', o).forEach(b => b.onclick = async () => { const c = cs.find(x => x.id === b.dataset.cedit); if (!c) return; const r = await A.pedirCampos(`Editar capa de CEM · ${c.nombre}`, [{ k: 'nombre', label: 'Nombre de la capa', val: c.nombre, max: 40 }, { k: 'unidad', label: 'Unidad', val: c.unidad || '', max: 12 }, { k: 'fecha', label: 'Fecha de la medición', type: 'date', val: c.fecha || '' }, { k: 'profundidad', label: 'Profundidad (texto)', val: c.profundidad || '', max: 20 }]); if (!r) return; const nom = String(r.nombre || '').trim().slice(0, 40); if (!nom) return toast('La capa necesita un nombre', 'error'); if (P.cem.capas.some(x => x !== c && x.nombre === nom)) return toast('Ya hay otra capa con ese nombre', 'error'); const antes = c.nombre; Object.assign(c, { nombre: nom, unidad: String(r.unidad || '').slice(0, 12), fecha: r.fecha || '', profundidad: String(r.profundidad || '').slice(0, 20) }); if (!c.profundidad) delete c.profundidad; if (P.cem.capas[0] === c) { P.cem.campo = c.nombre; P.cem.unidad = c.unidad; } A.temp.vc = null; if (A.bitacora) A.bitacora('suelo', `Editó la capa de CEM «${antes}»${antes !== nom ? ` (ahora «${nom}»)` : ''}`); A.cambio(); this.render($('#view')); toast('Capa actualizada'); });
        $$('[data-cdel]', o).forEach(b => b.onclick = async () => { const c = cs.find(x => x.id === b.dataset.cdel); if (!c) return; await A.eliminar220({ texto: `¿Eliminar la capa de CEM <b>${esc(c.nombre)}</b>?<br><small>Se recalculan la grilla, los grupos por silueta y las zonas de manejo; también se quitan las zonas por píxel y los puntos de muestreo hechos con esta capa. Podrás deshacerlo unos segundos.</small>`, msg: `Capa «${c.nombre}» eliminada`, bit: `Eliminó capa de CEM «${c.nombre}»`, zona: 'suelo', hacer: async () => { P.cem.capas = P.cem.capas.filter(x => x !== c); if (!P.cem.capas.length) { P.cem.puntos = []; P.cem.grilla = null; } if (A.temp.cemSel === c.id) A.temp.cemSel = null; A.limpiarDerivadosCapa(c); await construir(); }, render: () => this.render($('#view')) }); });
        $('#b-cem-rec').onclick = async () => { await construir(); A.cambio(); this.render($('#view')); toast('Grilla y grupos recalculados'); };
        $('#b-cem-xls').onclick = () => exportarExcel();
        $('#b-cem-csv').onclick = () => exportarCSV();
      }
      this.salidasRefs();
      this.salidasSector(); this.salidasMuestreo(); if (A.puntosRefUI) A.puntosRefUI($('[data-out="puntosref"]')); this.salidasZonas();
    },
    /** Puntos de muestreo sobre las zonas de CEM (silueta) de la capa elegida, por sector */
    salidasMuestreo() {
      const P = A.P, o = $('[data-out="muestreo"]'); if (!o) return;
      const cs = capas().filter(c => P.cem.grilla && P.cem.grilla.vals[c.id]); if (!cs.length || !A.muestreoUI) { o.innerHTML = ''; return; }
      const c = cs.find(x => x.id === A.temp.cemSel) || cs[0], con = P.sectores.filter(s => P.cem.porSector[s.id] && P.cem.porSector[s.id][c.id] && P.cem.porSector[s.id][c.id].grupos);
      if (!con.length) { o.innerHTML = ''; return; }
      if (!root.proj4) { o.innerHTML = ''; Geo.ensureProj4().then(() => this.salidasMuestreo()).catch(() => { }); return; } // las zonas suaves necesitan proj4
      const sSel = con.find(s => s.id === A.temp.secPm) || con.find(s => s.id === A.temp.secCem) || con[0]; A.temp.secPm = sSel.id;
      o.innerHTML = card(`Puntos de muestreo en las zonas de CEM · ${esc(c.nombre)}`, `<div class="row wrap"><label class="fld inline"><span>Sector</span><select data-pms>${con.map(s => `<option value="${esc(s.id)}" ${s.id === sSel.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label></div><div id="pm-cem"></div>`);
      $('[data-pms]', o).onchange = e => { A.temp.secPm = e.target.value; this.salidasMuestreo(); };
      const prev = A.temp.cemSel; A.temp.cemSel = c.id; const cap = A.cemDescriptor(); A.temp.cemSel = prev;
      const zs = cap && A.zonasSuaves(cap, 'grupos'), si = cap ? cap.sids.indexOf(sSel.id) : -1, ok = zs && si >= 0 && zs.zonas[si];
      const ctx = ok ? { sid: sSel.id, nombre: sSel.nombre, cap, zs, si, tipo: 'cem', etiqueta: `Suelo · ${/cem/i.test(c.nombre) ? c.nombre : 'CEM ' + c.nombre}${c.profundidad ? ' (' + c.profundidad + ')' : ''}`, fecha: c.fecha || String(c.importado || new Date().toISOString()).slice(0, 10), onPintar: () => A.pintarPuntosMapa() } : null;
      A.muestreoUI($('#pm-cem', o), ctx, sSel);
    },
    salidasRefs() {
      const P = A.P, o = $('[data-out="refs"]'); if (!o) return;
      const rs = P.cem.refs || []; if (!rs.length) { o.innerHTML = ''; return; }
      o.innerHTML = card('Imágenes de referencia en el mapa', `<p class="muted small">Imágenes de mapas de CEM (KMZ) mostradas bajo los sectores. No tienen valores: para formar zonas importa puntos o usa una leyenda.</p><div class="tabla-wrap"><table class="tbl compacta"><tbody>${rs.map(r => `<tr><td><label class="chk"><input type="checkbox" data-rver="${esc(r.id)}" ${r.ver ? 'checked' : ''}><span>${esc(r.nombre)}</span></label>${r.guardada ? '' : ' <small class="muted">solo esta sesión (> 2 MB)</small>'}</td><td>Opacidad <input type="range" min="0.1" max="1" step="0.05" value="${r.op}" data-rop="${esc(r.id)}"></td><td><span class="ed-acc"><button class="icon-btn" data-redit="${esc(r.id)}" title="Editar nombre de la imagen" aria-label="Editar imagen ${esc(r.nombre)}">${ico('editar')}</button><button class="icon-btn" data-rdel="${esc(r.id)}" title="Quitar imagen" aria-label="Quitar imagen ${esc(r.nombre)}">${ico('basura')}</button></span></td></tr>`).join('')}</tbody></table></div>`);
      $$('[data-rver]', o).forEach(i => i.onchange = () => { rs.find(r => r.id === i.dataset.rver).ver = i.checked; pintarRefs(); A.cambio(); });
      $$('[data-rop]', o).forEach(i => i.oninput = () => { rs.find(r => r.id === i.dataset.rop).op = +i.value; pintarRefs(); });
      $$('[data-rop]', o).forEach(i => i.onchange = () => A.cambio());
      $$('[data-redit]', o).forEach(b => b.onclick = async () => { const r = rs.find(x => x.id === b.dataset.redit); if (!r) return; const q = await A.pedirCampos('Editar imagen de referencia', [{ k: 'nombre', label: 'Nombre', val: r.nombre, max: 60 }]); if (!q || !String(q.nombre).trim()) return; r.nombre = String(q.nombre).trim().slice(0, 60); A.cambio(); this.salidasRefs(); toast('Imagen actualizada'); });
      $$('[data-rdel]', o).forEach(b => b.onclick = () => { const r = rs.find(x => x.id === b.dataset.rdel); if (!r) return; A.eliminar220({ texto: `¿Quitar la imagen de referencia <b>${esc(r.nombre)}</b> del mapa?`, txt: 'Quitar', msg: `Imagen «${r.nombre}» quitada`, bit: `Quitó la imagen de referencia «${r.nombre}»`, zona: 'suelo', hacer: () => { P.cem.refs = rs.filter(x => x !== r); }, render: () => { pintarRefs(); this.salidasRefs(); } }); });
    },
    salidasSector() {
      const P = A.P, o = $('[data-out="sectores"]'); if (!o) return;
      const cs = capas().filter(c => P.cem.grilla && P.cem.grilla.vals[c.id]); if (!cs.length) { o.innerHTML = ''; return; }
      const c = cs.find(x => x.id === A.temp.cemSel) || cs[0], filas = P.sectores.map(s => ({ s, x: P.cem.porSector[s.id] && P.cem.porSector[s.id][c.id] }));
      const capDesc = (() => { const prev = A.temp.cemSel; A.temp.cemSel = c.id; const d = A.cemDescriptor(); A.temp.cemSel = prev; return d; })();
      const sSel = A.temp.secCem && P.sectores.find(s => s.id === A.temp.secCem) ? A.temp.secCem : (filas.find(f => f.x) || {}).s && filas.find(f => f.x).s.id;
      o.innerHTML = card(`Grupos por silueta en cada sector · ${esc(c.nombre)}`, `<p class="muted small">Dentro de cada sector los píxeles de CEM se agrupan con k-medias sobre la superficie suavizada (σ 12 m), probando de 2 a 8 grupos (en capas por clases, como máximo las clases presentes − 1); se elige el k de mayor coeficiente silueta. Las medias son las de la capa. Grupo 1 = CEM más baja; cada grupo se pinta con la paleta según su media. Elige la capa en los botones del mapa.</p>
        <div class="tabla-wrap"><table class="tbl compacta clickable"><thead><tr><th>Sector</th><th>Píxeles</th><th>Cobertura</th><th>Media</th><th>p10 – p90</th><th>CV</th><th>k</th><th>Silueta</th><th>Grupos (media · superficie)</th></tr></thead><tbody>${filas.map(({ s, x }) => x ? `<tr data-scem="${esc(s.id)}" class="${s.id === sSel ? 'sel' : ''}"><td>${esc(s.nombre)}</td><td>${x.n}</td><td>${n0(x.cobertura, 0)}%</td><td><b>${n0(x.stats.media, 1)}</b></td><td>${n0(x.stats.p10, 1)} – ${n0(x.stats.p90, 1)}</td><td>${n0(x.stats.cv, 0)}%</td><td>${x.grupos ? x.grupos.k : '–'}</td><td>${x.grupos && x.grupos.silueta != null ? n0(x.grupos.silueta, 2) : '–'}</td><td><div class="chips">${x.grupos ? x.grupos.clusters.map((q, j) => `<span class="cl ${j === x.grupos.dominante ? 'dom' : ''}" style="--c:${capDesc.colorMedia(q.media)}">${n0(q.media, 1)} · ${n0(q.areaHa, 2)} ha</span>`).join('') : ''}</div></td></tr>` : `<tr><td>${esc(s.nombre)}</td><td colspan="8" class="muted">${s.geom ? 'La capa no cubre este sector' : 'Sector sin polígono'}</td></tr>`).join('')}</tbody></table></div>
        <div class="grid2 mt"><div><h4>Silueta por número de grupos · <span>${esc((P.sectores.find(s => s.id === sSel) || {}).nombre || '')}</span></h4><div id="ch-csil"></div></div><div><h4>Distribución de ${esc(c.nombre)} en el sector</h4><div id="ch-chist"></div></div></div>`);
      $$('[data-scem]', o).forEach(tr => tr.onclick = () => { A.temp.secCem = tr.dataset.scem; this.salidasSector(); });
      const x = sSel && P.cem.porSector[sSel] && P.cem.porSector[sSel][c.id];
      if (x && x.grupos && x.grupos.silScores.length) C.chart($('#ch-csil'), { x: x.grupos.silScores.map(q => 'k=' + q.k), height: 200, legend: false, series: [{ name: 'Silueta', type: 'bar', color: COL.agua, values: x.grupos.silScores.map(q => q.s) }], fmtDec: 3, silInfo: { k: x.grupos.k, s: x.grupos.silueta } });
      else $('#ch-csil').innerHTML = '<p class="muted">Sin datos de silueta.</p>';
      const g = P.cem.grilla, si = g.sids.indexOf(sSel);
      const px = []; g.pix.forEach((p, i) => { if (p[2] === si && g.vals[c.id][i] != null && g.gr[c.id][i] != null) px.push([g.vals[c.id][i], g.gr[c.id][i]]); });
      if (x && x.grupos && px.length) {
        let lo = Math.min(...px.map(q => q[0])), hi = Math.max(...px.map(q => q[0])); if (hi - lo < 1e-6) { lo -= 0.5; hi += 0.5; }
        const nb = 30, w = (hi - lo) / nb, bins = Array.from({ length: nb }, (_, b) => lo + b * w);
        C.chart($('#ch-chist'), { x: bins.map(b => n0(b + w / 2, 1)), height: 200, stacked: true, yLabel: 'píxeles', series: Array.from({ length: x.grupos.k }, (_, k) => ({ name: 'Grupo ' + (k + 1) + (k === x.grupos.dominante ? ' (dominante)' : ''), type: 'bar', color: x.grupos.clusters[k] ? capDesc.colorMedia(x.grupos.clusters[k].media) : A.colorCluster(k, x.grupos.k), values: bins.map((b, bi) => px.filter(q => q[1] === k && q[0] >= b && (q[0] < b + w || (bi === nb - 1 && q[0] <= hi))).length) })) });
      } else $('#ch-chist').innerHTML = '<p class="muted">Sin píxeles.</p>';
    },
    salidasZonas() {
      const P = A.P, o = $('[data-out="zonas"]'); if (!o) return;
      const f = A.ultimaFechaMapa(), m = f && P.ndvi.mapas[f];
      const cs = capas().filter(c => P.cem.grilla && P.cem.grilla.vals[c.id]);
      const idx = m ? ['ndvi'].concat(E.INDICES_CLAVES.filter(k => k !== 'ndvi' && m.ind && m.ind[k])) : [];
      const sel = new Set((P.zonasPix && P.zonasPix.sel) || cs.map(c => 'c:' + c.id).concat(idx.length ? ['i:ndvi'] : []));
      const zp = P.zonasPix, zr = P.zonas;
      o.innerHTML = card('Zonas de manejo por píxel (suelo × vigor)', `<p class="muted small">Combina las variables que elijas (estandarizadas) y las agrupa con k-medias en todo el campo; el número de zonas (2 a 6) se elige por coeficiente silueta. Sirve para definir zonas de riego, ubicar sondas en sitios representativos y planificar muestreos.</p>
        ${cs.length || idx.length ? `<div class="chips">${cs.map(c => `<label class="chip-chk"><input type="checkbox" data-zv="c:${c.id}" ${sel.has('c:' + c.id) ? 'checked' : ''}><span>CEM ${esc(c.nombre)}</span></label>`).join('')}${idx.map(k => `<label class="chip-chk"><input type="checkbox" data-zv="i:${k}" ${sel.has('i:' + k) ? 'checked' : ''}><span>${E.INDICES[k].nombre}${k === 'ndvi' ? '' : ''}</span></label>`).join('')}</div>${idx.length ? `<p class="muted small">Índices de la imagen ${f}.</p>` : ''}<button class="btn primary mt" id="b-zpix">Calcular zonas de manejo</button>` : '<p class="aviso sol small">Importa CEM o calcula índices satelitales para poder formar zonas.</p>'}
        ${zp && zp.labels ? `<div class="grid2 mt"><div><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Zona</th><th>Superficie</th>${zp.vars.map(v => `<th>${esc(v)}</th>`).join('')}</tr></thead><tbody>${zp.clusters.map((c, i) => `<tr><td><span class="cl dom" style="--c:${C.CLUSTER_COLORS[(i + 2) % 7]}">Z${i + 1}</span></td><td>${n0(c.areaHa, 2)} ha</td>${c.medias.map(v => `<td>${n0(v, 2)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">k = ${zp.k} zonas · silueta ${n0(zp.silueta, 2)} · ${esc(zp.vars.join(' + '))}. En el mapa: botón «Zonas de manejo».</p></div><div><h4>Silueta por número de zonas</h4><div id="ch-zsil"></div></div></div>` : ''}
        ${zr && zr.ok ? `<h4 class="mt">Zonas por sector (variedad, CEM medio y NDVI)</h4><div class="chips">${Array.from({ length: zr.k }, (_, i) => `<span class="cl dom" style="--c:${C.CLUSTER_COLORS[(i + 2) % 7]}">Zona ${i + 1}: ${zr.asignacion.filter(a => a.zona === i + 1).map(a => esc((P.sectores.find(s => s.id === a.id) || {}).nombre || '')).join(', ')}</span>`).join('')}</div><p class="muted small">Criterios: ${esc(zr.criterios.join(', '))} · k = ${zr.k} por silueta. Se recalculan solas.</p>` : ''}`);
      const b = $('#b-zpix'); if (b) b.onclick = async () => {
        const vars = $$('[data-zv]').filter(x => x.checked).map(x => x.dataset.zv); if (!vars.length) return toast('Elige al menos una variable', 'error');
        b.disabled = true; b.textContent = 'Calculando…'; await new Promise(r => setTimeout(r, 20));
        try { const z = await zonasManejo(vars); if (A.bitacora) A.bitacora('suelo', `Calculó zonas de manejo: k=${z.k}, silueta ${n0(z.silueta, 2)} (${z.vars.join(' + ')})`); A.cambio(); A.temp.verCapa = 'zonas'; this.render($('#view')); toast(`${z.k} zonas de manejo (silueta ${n0(z.silueta, 2)})`); }
        catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Calcular zonas de manejo'; }
      };
      if (zp && zp.silScores && zp.silScores.length && $('#ch-zsil')) C.chart($('#ch-zsil'), { x: zp.silScores.map(q => 'k=' + q.k), height: 200, legend: false, series: [{ name: 'Silueta', type: 'bar', color: COL.riego, values: zp.silScores.map(q => q.s) }], fmtDec: 3, silInfo: { k: zp.k, s: zp.silueta } });
    }
  };

  /* ---------- Exportar ---------- */
  async function exportarExcel() {
    const P = A.P, cs = capas();
    const sec = [['Capa', 'Unidad', 'Sector', 'Píxeles', 'Cobertura %', 'Media', 'Mediana', 'p10', 'p90', 'Desv. estándar', 'CV %', 'k (silueta)', 'Silueta', 'Grupo', 'Media del grupo', 'Superficie (ha)', 'Dominante']];
    cs.forEach(c => P.sectores.forEach(s => { const x = P.cem.porSector[s.id] && P.cem.porSector[s.id][c.id]; if (!x) return; const base = [c.nombre, c.unidad, s.nombre, x.n, x.cobertura, x.stats.media, x.stats.mediana, x.stats.p10, x.stats.p90, x.stats.sd, x.stats.cv]; if (!x.grupos) sec.push(base.concat(['', '', '', '', '', ''])); else x.grupos.clusters.forEach((q, j) => sec.push(base.concat([x.grupos.k, x.grupos.silueta, j + 1, q.media, q.areaHa, j === x.grupos.dominante ? 'sí' : '']))); }));
    const campo = [['Capa', 'k (silueta)', 'Silueta', 'Segmento', 'Media', 'Mínimo', 'Máximo', 'Superficie (ha)']];
    cs.forEach(c => { const g = P.cem.campoGr[c.id]; if (g) g.clusters.forEach((q, j) => campo.push([c.nombre, g.k, g.silueta, j + 1, q.media, q.min, q.max, q.areaHa])); });
    const hojas = { 'CEM por sector': sec, 'Segmentos del campo': campo };
    const zp = P.zonasPix; if (zp && zp.labels) hojas['Zonas de manejo'] = [['Zona', 'Superficie (ha)'].concat(zp.vars)].concat(zp.clusters.map((c, i) => ['Z' + (i + 1), c.areaHa].concat(c.medias)));
    hojas['Capas'] = [['Capa', 'Unidad', 'Origen', 'Fecha', 'Puntos', 'Archivo', 'Importado']].concat(cs.map(c => [c.nombre, c.unidad, c.origen, c.fecha, c.puntos.length, c.archivo || '', c.importado || '']));
    await IO.exportXLSX('suelo_cem.xlsx', hojas);
  }
  async function exportarCSV() {
    const P = A.P, g = P.cem.grilla; if (!g) return;
    await Geo.ensureProj4(); const pr = Geo.projector(g.epsg), cs = capas().filter(c => g.vals[c.id]), zp = P.zonasPix && P.zonasPix.labels && +P.zonasPix.epsg === +g.epsg && P.zonasPix.pix.length === g.pix.length ? P.zonasPix : null;
    const filas = [['sector', 'x_utm', 'y_utm', 'epsg', 'lat', 'lon'].concat(cs.flatMap(c => [c.nombre, c.nombre + '_grupo_sector', c.nombre + '_segmento_campo'])).concat(zp ? ['zona_manejo'] : [])];
    g.pix.forEach((p, i) => { const [lo, la] = pr.inv(p[0], p[1]); const s = P.sectores.find(x => x.id === g.sids[p[2]]); filas.push([s ? s.nombre : '', p[0], p[1], g.epsg, la.toFixed(7), lo.toFixed(7)].concat(cs.flatMap(c => { const lc = P.cem.campoGr[c.id]; return [g.vals[c.id][i] ?? '', g.gr[c.id][i] != null ? g.gr[c.id][i] + 1 : '', lc && lc.labels[i] != null ? lc.labels[i] + 1 : '']; })).concat(zp ? [zp.labels[i] != null ? 'Z' + (zp.labels[i] + 1) : ''] : [])); });
    IO.download('grilla_suelo_10m.csv', '﻿' + IO.toCSV(filas), 'text/csv;charset=utf-8');
  }
})(window);
