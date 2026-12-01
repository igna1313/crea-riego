/* CREA RIEGO · Suelo: mapas de CEM (conductividad eléctrica aparente), grilla de 10 m, grupos por silueta y zonas de manejo */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, C = root.Charts, Geo = root.Geo, IO = root.IO;
  const { $, $$, esc, n0, ico, toast, card, cab, pedirArchivo, COL } = A;
  const RES = 10;

  /* ---------- Datos ---------- */
  /** Pasa el formato antiguo (P.cem.puntos) a capas */
  function migrar(P) {
    P.cem = P.cem || {};
    if (!Array.isArray(P.cem.capas)) {
      P.cem.capas = (P.cem.puntos && P.cem.puntos.length) ? [{ id: 'cem1', nombre: P.cem.campo || 'CEa', unidad: P.cem.unidad || 'mS/m', origen: 'puntos', fecha: '', puntos: P.cem.puntos }] : [];
    }
    P.cem.porSector = P.cem.porSector || {}; P.cem.campoGr = P.cem.campoGr || {};
  }
  A.migrarCEM = migrar;
  const capas = () => (A.P.cem && A.P.cem.capas) || [];
  function defCapa(c, vals) {
    const vs = (vals || []).filter(v => v != null && isFinite(v));
    return { nombre: c.nombre, titulo: 'Conductividad eléctrica aparente del suelo', unidad: c.unidad || '', rampa: 'suelo', bajo: 'CEM baja', alto: 'CEM alta', rango: vs.length ? [E.quantile(vs, 0.02), E.quantile(vs, 0.98)] : [0, 1] };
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
    for (const c of cs) {
      const pts = (c.puntos || []).map(p => { const [x, y] = pr.fwd(p.lon, p.lat); return { x, y, v: p.v }; });
      const vals = E.interpolarIDW(pts, celdas, c.origen === 'raster' ? { radio: Math.max(RES * 1.5, (c.resM || RES) * 1.5) } : {}).map(v => isFinite(v) ? +v.toFixed(3) : null);
      g.vals[c.id] = vals; g.gr[c.id] = vals.map(() => null);
      g.sids.forEach((sid, si) => {
        const pos = []; g.pix.forEach((p, i) => { if (p[2] === si && vals[i] != null) pos.push(i); });
        const ps = P.cem.porSector[sid] = P.cem.porSector[sid] || {};
        if (!pos.length) return;
        const st = E.statsIndice(pos.map(i => vals[i]));
        let grupos = null;
        if (pos.length >= 4) { const cl = E.clusterAuto(pos.map(i => [vals[i]]), Object.assign(A.cfgAgrupar(), { pixelHa })); pos.forEach((i, j) => g.gr[c.id][i] = cl.labels[j]); grupos = resumen(cl); }
        ps[c.id] = { stats: redondear(st), grupos, n: pos.length, cobertura: +(pos.length / g.pix.filter(p => p[2] === si).length * 100).toFixed(1) };
      });
      const todos = []; vals.forEach((v, i) => { if (v != null) todos.push(i); });
      if (todos.length >= 4) { const cl = E.clusterAuto(todos.map(i => [vals[i]]), Object.assign(A.cfgAgrupar(), { pixelHa })); const lab = vals.map(() => null); todos.forEach((i, j) => lab[i] = cl.labels[j]); P.cem.campoGr[c.id] = Object.assign(resumen(cl), { labels: lab }); }
    }
    P.cem.grilla = g;
    const c0 = cs[0];
    P.sectores.forEach(s => { const x = P.cem.porSector[s.id] && P.cem.porSector[s.id][c0.id]; s.cemMedia = x ? +x.stats.media.toFixed(2) : null; });
    P.cem.puntos = c0.puntos || []; P.cem.campo = c0.nombre; P.cem.unidad = c0.unidad;
    A.temp.firmaZonas = null; if (A.autoZonas) A.autoZonas();
  }
  A.construirCEM = construir;
  function resumen(c) {
    return { k: c.k, silueta: c.silueta != null ? +c.silueta.toFixed(4) : null, silScores: (c.silScores || []).map(q => ({ k: q.k, s: +q.s.toFixed(4), ok: q.ok })), dominante: c.dominante, domMedia: +c.clusters[c.dominante].media.toFixed(3),
      clusters: c.clusters.map(q => ({ id: q.id, n: q.n, areaHa: +q.areaHa.toFixed(3), media: +q.media.toFixed(3), min: +q.min.toFixed(3), max: +q.max.toFixed(3), sd: +q.sd.toFixed(3) })) };
  }
  function redondear(st) { const o = {}; Object.entries(st).forEach(([k, v]) => o[k] = typeof v === 'number' && isFinite(v) ? +v.toFixed(3) : v); return o; }

  /** Descriptor para el mapa (misma forma que los índices satelitales) */
  A.cemDescriptor = function () {
    const P = A.P, g = P.cem && P.cem.grilla; if (!g) return null;
    const cs = capas().filter(c => g.vals[c.id]); if (!cs.length) return null;
    const c = cs.find(x => x.id === A.temp.cemSel) || cs[0];
    const todas = cs.map(t => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, vals: g.vals[t.id], labels: g.gr[t.id], grupos: sid => sid && P.cem.porSector[sid] && P.cem.porSector[sid][t.id] && P.cem.porSector[sid][t.id].grupos }));
    const cg = P.cem.campoGr[c.id];
    return {
      tipo: 'cem', clave: c.id, D: defCapa(c, g.vals[c.id]), epsg: g.epsg, res: g.res, sids: g.sids, pix: g.pix, vals: g.vals[c.id], labels: g.gr[c.id],
      labelsCampo: cg ? cg.labels : null, resumenCampo: cg, todas,
      sector: sid => { const x = P.cem.porSector[sid] && P.cem.porSector[sid][c.id]; return x ? { media: x.stats.media, grupos: x.grupos } : null; }
    };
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
      await Geo.ensureProj4();
      const mismo = +m.epsg === +base.epsg, pr = mismo ? null : [Geo.projector(base.epsg), Geo.projector(m.epsg)];
      const key = (x, y) => Math.round(x / m.res) * 1e7 + Math.round(y / m.res), idx = new Map(); m.pix.forEach((p, i) => idx.set(key(p[0], p[1]), i));
      const buscar = (x, y) => { if (pr) { const [lo, la] = pr[0].inv(x, y); [x, y] = pr[1].fwd(lo, la); } let best = -1, bd = Infinity; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const i = idx.get(key(x + dx * m.res, y + dy * m.res)); if (i == null) continue; const d = (m.pix[i][0] - x) ** 2 + (m.pix[i][1] - y) ** 2; if (d < bd) { bd = d; best = i; } } return bd <= (m.res * 1.2) ** 2 ? best : -1; };
      const mapa = base.pix.map(p => buscar(p[0], p[1]));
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
  async function importarPuntos() {
    const f = await pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
    const t = await IO.readTable(f);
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
  async function agregarCapa(c) {
    const P = A.P; migrar(P);
    let id = 'cem' + (P.cem.capas.length + 1); while (P.cem.capas.some(x => x.id === id)) id += 'b';
    P.cem.capas.push(Object.assign({ id, importado: new Date().toISOString() }, c));
    await construir();
    A.temp.fuenteMapa = 'cem'; A.temp.cemSel = id; A.temp.verCapa = 'valores';
    if (A.bitacora) A.bitacora('suelo', `Importó capa de CEM «${c.nombre}» (${c.puntos.length} puntos, ${c.origen})`);
    A.cambio(); A.vistas.suelo.render($('#view')); toast(`Capa «${c.nombre}» importada: ${c.puntos.length} puntos`);
  }

  /* ---------- Vista ---------- */
  A.vistas.suelo = {
    render(el) {
      const P = A.P; migrar(P);
      if (capas().length && !P.cem.grilla && P.sectores.some(s => s.geom)) { construir().then(() => this.render(el)); el.innerHTML = '<div class="map-load">Calculando grilla de suelo…</div>'; return; }
      el.innerHTML = cab('Suelo · CEM y zonas de manejo', 'La conductividad eléctrica aparente (CEM/CEa) muestra la variabilidad del suelo: textura, humedad y sales. Cada capa se lleva a una grilla de 10 m, se agrupa con k-medias eligiendo k por coeficiente silueta (en cada sector y en todo el campo) y se combina con los índices satelitales para definir zonas de manejo.',
        `<button class="btn primary" id="b-cem">${ico('subir')} CEM puntos (CSV / Excel)</button><button class="btn" id="b-cemr">${ico('subir')} Mapa CEM (GeoTIFF)</button>`) +
        `<div data-out="capas"></div>
        <div class="grid2">${card('Mapa de suelo', `<div id="panel-capas"></div><div id="map-holder" class="map-holder"></div><p class="muted small">Toca un punto para ver el valor de cada capa, su grupo en el sector y su segmento del campo.</p>`, { cls: 'span2' })}</div>
        <div data-out="sectores"></div><div data-out="zonas"></div>`;
      $('#b-cem').onclick = () => importarPuntos();
      $('#b-cemr').onclick = () => importarRaster();
      if (A.temp.verCapa === 'ninguna') A.temp.verCapa = 'valores';
      A.montarMapa($('#map-holder')).then(ok => { if (ok) A.panelCapas($('#panel-capas'), { extras: ['zonas'], soloCEM: !!capas().length && A.temp.fuenteMapa !== 'indice', onCambio: () => this.salidasSector() }); });
      this.salidas();
    },
    salidas() {
      const P = A.P, o = $('[data-out="capas"]'); if (!o) return;
      const cs = capas();
      if (!cs.length) o.innerHTML = card('', `<div class="vacio">${ico('suelo', 'xl')}<h3>Sin datos de CEM</h3><p>Importa puntos (CSV o Excel con coordenadas lat/lon o UTM y el valor) o un mapa GeoTIFF ya interpolado. Puedes cargar varias capas, por ejemplo CEa superficial (0–75 cm) y profunda (0–150 cm). Si no tienes CEM, las zonas se forman con los índices satelitales y la variedad.</p></div>`);
      else {
        const g = P.cem.grilla;
        o.innerHTML = card('Capas de suelo', `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Capa</th><th>Origen</th><th>Fecha</th><th>Puntos</th><th>Mín · media · máx</th><th>Segmentos del campo (k · silueta)</th><th></th></tr></thead><tbody>${cs.map(c => { const vs = g && g.vals[c.id] ? g.vals[c.id].filter(v => v != null) : []; const cg = P.cem.campoGr[c.id]; return `<tr><td><b>${esc(c.nombre)}</b> <small class="muted">${esc(c.unidad || '')}</small></td><td>${c.origen === 'raster' ? 'GeoTIFF' + (c.resM ? ` (${n0(c.resM, 1)} m)` : '') : 'puntos'}</td><td>${esc(c.fecha || '–')}</td><td>${n0(c.puntos.length)}</td><td>${vs.length ? `${n0(Math.min(...vs), 1)} · ${n0(E.mean(vs), 1)} · ${n0(Math.max(...vs), 1)}` : '<span class="muted">sin valores en los sectores</span>'}</td><td>${cg ? `k=${cg.k} · S ${n0(cg.silueta, 2)}` : '–'}</td><td><button class="icon-btn" data-cdel="${esc(c.id)}" title="Eliminar capa">${ico('basura')}</button></td></tr>`; }).join('')}</tbody></table></div>
          <div class="row wrap mt"><button class="btn sm" id="b-cem-rec">Recalcular (si cambiaste sectores)</button><button class="btn sm" id="b-cem-xls">${ico('bajar')} Descargar Excel</button><button class="btn sm" id="b-cem-csv">${ico('bajar')} Grilla 10 m (CSV)</button></div>`);
        $$('[data-cdel]', o).forEach(b => b.onclick = async () => { const c = cs.find(x => x.id === b.dataset.cdel); if (!await A.confirmar(`¿Eliminar la capa <b>${esc(c.nombre)}</b>?`, 'Eliminar')) return; P.cem.capas = P.cem.capas.filter(x => x !== c); await construir(); if (A.bitacora) A.bitacora('suelo', `Eliminó capa de CEM «${c.nombre}»`); A.cambio(); this.render($('#view')); });
        $('#b-cem-rec').onclick = async () => { await construir(); A.cambio(); this.render($('#view')); toast('Grilla y grupos recalculados'); };
        $('#b-cem-xls').onclick = () => exportarExcel();
        $('#b-cem-csv').onclick = () => exportarCSV();
      }
      this.salidasSector(); this.salidasZonas();
    },
    salidasSector() {
      const P = A.P, o = $('[data-out="sectores"]'); if (!o) return;
      const cs = capas().filter(c => P.cem.grilla && P.cem.grilla.vals[c.id]); if (!cs.length) { o.innerHTML = ''; return; }
      const c = cs.find(x => x.id === A.temp.cemSel) || cs[0], filas = P.sectores.map(s => ({ s, x: P.cem.porSector[s.id] && P.cem.porSector[s.id][c.id] }));
      const sSel = A.temp.secCem && P.sectores.find(s => s.id === A.temp.secCem) ? A.temp.secCem : (filas.find(f => f.x) || {}).s && filas.find(f => f.x).s.id;
      o.innerHTML = card(`Grupos por silueta en cada sector · ${esc(c.nombre)}`, `<p class="muted small">Dentro de cada sector los píxeles de CEM se agrupan con k-medias probando de 2 a 5 grupos; se elige el k de mayor coeficiente silueta. Grupo 1 = CEM más baja. Elige la capa en los botones del mapa.</p>
        <div class="tabla-wrap"><table class="tbl compacta clickable"><thead><tr><th>Sector</th><th>Píxeles</th><th>Cobertura</th><th>Media</th><th>p10 – p90</th><th>CV</th><th>k</th><th>Silueta</th><th>Grupos (media · superficie)</th></tr></thead><tbody>${filas.map(({ s, x }) => x ? `<tr data-scem="${esc(s.id)}" class="${s.id === sSel ? 'sel' : ''}"><td>${esc(s.nombre)}</td><td>${x.n}</td><td>${n0(x.cobertura, 0)}%</td><td><b>${n0(x.stats.media, 1)}</b></td><td>${n0(x.stats.p10, 1)} – ${n0(x.stats.p90, 1)}</td><td>${n0(x.stats.cv, 0)}%</td><td>${x.grupos ? x.grupos.k : '–'}</td><td>${x.grupos && x.grupos.silueta != null ? n0(x.grupos.silueta, 2) : '–'}</td><td><div class="chips">${x.grupos ? x.grupos.clusters.map((q, j) => `<span class="cl ${j === x.grupos.dominante ? 'dom' : ''}" style="--c:${A.colorCluster(j, x.grupos.k, 'suelo')}">${n0(q.media, 1)} · ${n0(q.areaHa, 2)} ha</span>`).join('') : ''}</div></td></tr>` : `<tr><td>${esc(s.nombre)}</td><td colspan="8" class="muted">${s.geom ? 'La capa no cubre este sector' : 'Sector sin polígono'}</td></tr>`).join('')}</tbody></table></div>
        <div class="grid2 mt"><div><h4>Silueta por número de grupos · <span>${esc((P.sectores.find(s => s.id === sSel) || {}).nombre || '')}</span></h4><div id="ch-csil"></div></div><div><h4>Distribución de ${esc(c.nombre)} en el sector</h4><div id="ch-chist"></div></div></div>`);
      $$('[data-scem]', o).forEach(tr => tr.onclick = () => { A.temp.secCem = tr.dataset.scem; this.salidasSector(); });
      const x = sSel && P.cem.porSector[sSel] && P.cem.porSector[sSel][c.id];
      if (x && x.grupos && x.grupos.silScores.length) C.chart($('#ch-csil'), { x: x.grupos.silScores.map(q => 'k=' + q.k), height: 200, legend: false, series: [{ name: 'Silueta', type: 'bar', color: COL.agua, values: x.grupos.silScores.map(q => q.s) }], fmtDec: 3 });
      else $('#ch-csil').innerHTML = '<p class="muted">Sin datos de silueta.</p>';
      const g = P.cem.grilla, si = g.sids.indexOf(sSel);
      const px = []; g.pix.forEach((p, i) => { if (p[2] === si && g.vals[c.id][i] != null && g.gr[c.id][i] != null) px.push([g.vals[c.id][i], g.gr[c.id][i]]); });
      if (x && x.grupos && px.length) {
        let lo = Math.min(...px.map(q => q[0])), hi = Math.max(...px.map(q => q[0])); if (hi - lo < 1e-6) { lo -= 0.5; hi += 0.5; }
        const nb = 30, w = (hi - lo) / nb, bins = Array.from({ length: nb }, (_, b) => lo + b * w);
        C.chart($('#ch-chist'), { x: bins.map(b => n0(b + w / 2, 1)), height: 200, stacked: true, yLabel: 'píxeles', series: Array.from({ length: x.grupos.k }, (_, k) => ({ name: 'Grupo ' + (k + 1) + (k === x.grupos.dominante ? ' (dominante)' : ''), type: 'bar', color: A.colorCluster(k, x.grupos.k, 'suelo'), values: bins.map((b, bi) => px.filter(q => q[1] === k && q[0] >= b && (q[0] < b + w || (bi === nb - 1 && q[0] <= hi))).length) })) });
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
      if (zp && zp.silScores && zp.silScores.length && $('#ch-zsil')) C.chart($('#ch-zsil'), { x: zp.silScores.map(q => 'k=' + q.k), height: 200, legend: false, series: [{ name: 'Silueta', type: 'bar', color: COL.riego, values: zp.silScores.map(q => q.s) }], fmtDec: 3 });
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
