/* CREA RIEGO · Panel del sector v2.4: zonas estables de temporada, Kc y lámina por zona, evolución por zona, mapa de diferencia,
 * puntos de muestreo y exportación (GeoJSON, KML, Shapefile .zip, PNG). Usa el estado del panel de js/sector.js (A.spS()). */
(function (root) {
  const A = root.APP, E = root.Engine, Geo = root.Geo, C = root.Charts, X = root.Exportar, IO = root.IO;
  const { $, $$, esc, n0, toast } = A;
  const S = () => A.spS();
  const sp2 = A.sp2 = {};
  const pausa = ms => new Promise(r => setTimeout(r, ms));
  const slug = t => String(t || 'sector').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'sector';
  const fnum = (v, d) => v == null || !isFinite(v) ? '' : String(+(+v).toFixed(d)).replace('.', ',');

  /* ---------- Zonas estables de temporada ---------- */
  A.temp.zt = A.temp.zt || {};
  /** Fechas calculadas del sector (con mapa guardado) que se proponen para la temporada: dentro de [inicio, fin] de la finca y con < 10 % de nubes en el sector */
  function fechasPorDefecto(sid) {
    const f = A.P.finca || {}, ini = f.inicio || '0000-00-00', fin = f.fin || '9999-99-99';
    return A.spFechasCalc().filter(d => { const e = A.entradaSerie(sid, d); return d >= ini && d <= fin && e && !(e.nubesPct >= 10); }).sort();
  }
  const seleccion = sid => { const st = S(), v = st.tsel ? [...st.tsel] : fechasPorDefecto(sid); return v.filter(f => A.P.ndvi.mapas[f]).sort(); }; // mientras el usuario no marque a mano, la selección sigue a las fechas calculadas despejadas
  /**
   * Apila el índice (z-score por fecha) de las fechas dadas para los píxeles del sector presentes en todas, agrupa con k-means multivariable
   * (k-means++, 10 reinicios, semilla fija) y elige k por silueta (exacta si n ≤ 3000, si no muestra estratificada de 3000) con la superficie mínima.
   * Devuelve {cap, g, ap, cl, fechas} con un descriptor de capa equivalente a A.capaActual para dibujar con zonasSuaves.
   */
  async function construir(sid, indice, fechas) {
    const s = A.P.sectores.find(x => x.id === sid); if (!s) return { error: 'Sector no encontrado' };
    if (fechas.length < 2) return { error: 'Marca al menos 2 fechas calculadas.' };
    const caps = fechas.map(f => A.capaActual({ fecha: f, indice }));
    if (caps.some(c => !c || c.clave !== indice)) return { error: 'Alguna de las fechas no tiene el índice elegido o su mapa ya no está guardado.' };
    if (new Set(caps.map(c => c.res)).size > 1) return { error: 'Las fechas tienen distinta resolución.' };
    const res = caps[0].res, capas = caps.map(cap => { const si = cap.sids.indexOf(sid), x = [], y = [], v = []; cap.pix.forEach((p, i) => { if (p[2] === si && cap.vals[i] != null && isFinite(cap.vals[i])) { x.push(p[0]); y.push(p[1]); v.push(cap.vals[i]); } }); return { fecha: cap.fecha, x, y, v }; });
    await pausa(15);
    const ap = E.apilarTemporada(capas, res);
    if (ap.n < 30) return { error: `Solo ${ap.n} píxeles están presentes en todas las fechas (mínimo 30): marca fechas más despejadas.` };
    const cfg = A.cfgAgrupar(), pixelHa = res * res / 10000, t0 = performance.now();
    const cl = E.zonasTemporada(ap, { kMax: cfg.kMax, minFrac: cfg.minFrac, minHa: cfg.minHa, pixelHa, kFijo: s.kManual || undefined });
    const base = caps[caps.length - 1], si = base.sids.indexOf(sid), kmap = new Map();
    base.pix.forEach((p, i) => { if (p[2] === si) kmap.set(E.claveCelda(p[0], p[1], res), i); });
    const labels = new Array(base.pix.length).fill(null), vals = new Array(base.pix.length).fill(null);
    ap.x.forEach((x, j) => { const i = kmap.get(E.claveCelda(x, ap.y[j], res)); if (i != null) { labels[i] = cl.labels[j]; vals[i] = ap.prom[j]; } });
    const dom = cl.clusters[cl.dominante], g = { k: cl.k, silueta: cl.silueta, silScores: cl.silScores, kAuto: cl.kAuto, silAuto: cl.silAuto, homogeneo: cl.homogeneo, manual: cl.manual, dominante: cl.dominante, domMedia: dom.media, clusters: cl.clusters };
    const cap = Object.assign({}, base, { clave: `${indice}:T:${fechas.join('+')}`, vals, labels, labelsCampo: null, resumenCampo: null, suaveEtiquetas: true, k: cl.k, kcEtiqueta: false, temporada: true, fechasTemp: fechas,
      sector: id => id === sid ? { media: E.mean(vals.filter(v => v != null)), grupos: g, nubosa: false } : null });
    return { cap, g, ap, cl, fechas, ms: performance.now() - t0 };
  }
  /** Zonas de temporada guardadas del sector (se recalculan, de forma determinista, desde los mapas guardados si no están en memoria) */
  async function capTemporada(sid, indice) {
    const zt = (A.P.ndvi.zonasTemporada || {})[sid]; if (!zt) return null;
    if (zt.indice !== indice) return { error: `Las zonas de temporada de este sector se calcularon con ${(E.INDICES[zt.indice] || {}).nombre || zt.indice}; elige ese índice o vuelve a calcularlas.` };
    const key = sid + '|' + zt.indice + '|' + zt.fechas.join(',') + '|' + (zt.kManual || 0) + '|' + JSON.stringify(A.cfgAgrupar()), hit = A.temp.zt[sid];
    if (hit && hit.key === key) return hit.r;
    if (zt.fechas.some(f => !A.P.ndvi.mapas[f])) return { error: 'Alguna de las fechas usadas ya no tiene mapa guardado (solo se conservan los 4 mapas más recientes). Vuelve a calcular las zonas de temporada.' };
    const r = await construir(sid, indice, zt.fechas); if (!r.error) A.temp.zt[sid] = { key, r }; return r;
  }
  async function calcularTemporada() {
    const st = S(), s = A.spSector(), fechas = seleccion(s.id); if (!st || !s) return;
    const b = $('#sp-ztb'); if (b) { b.disabled = true; b.textContent = 'Calculando…'; }
    const r = await construir(s.id, st.indice, fechas); if (!S()) return;
    if (r.error) { toast(r.error, 'error'); render(); return; }
    A.P.ndvi.zonasTemporada = A.P.ndvi.zonasTemporada || {};
    const q = x => +(+x).toFixed(4), cl = r.cl;
    A.P.ndvi.zonasTemporada[s.id] = { indice: st.indice, fechas, k: cl.k, kAuto: cl.kAuto, kManual: s.kManual || undefined, silueta: q(cl.silueta ?? 0), silAuto: q(cl.silAuto), silScores: cl.silScores.map(o => ({ k: o.k, s: q(o.s), ok: o.ok })), homogeneo: cl.homogeneo || undefined, manual: cl.manual || undefined, n: r.ap.n, dominante: cl.dominante,
      clusters: cl.clusters.map(c => ({ id: c.id, n: c.n, areaHa: q(c.areaHa), media: q(c.media), min: q(c.min), max: q(c.max) })), creado: new Date().toISOString().slice(0, 10) };
    const key = s.id + '|' + st.indice + '|' + fechas.join(',') + '|' + (s.kManual || 0) + '|' + JSON.stringify(A.cfgAgrupar()); A.temp.zt[s.id] = { key, r };
    A.cambio(); st.cambio = true; st.zmodo = 'temporada'; st.modo = 'zonas';
    toast(`Zonas de temporada: k=${cl.k}, silueta ${n0(cl.silueta, 2)} (${fechas.length} fechas, ${r.ap.n} píxeles, ${(r.ms / 1000).toFixed(1)} s)`);
    A.spPintar();
  }

  /** Zonas que se muestran / exportan ahora: de la fecha elegida o de temporada. {cap, zs, g, si, tipo, fechas} | {error} | null */
  sp2.zonasActuales = async function () {
    const st = S(), s = A.spSector(); if (!st || !s) return null;
    if (st.zmodo === 'temporada') {
      const t = await capTemporada(s.id, st.indice); if (!t) return null; if (t.error) return { error: t.error };
      const zs = A.zonasSuaves(t.cap, 'grupos'); return zs ? { cap: t.cap, zs, g: t.g, si: t.cap.sids.indexOf(s.id), tipo: 'temporada', fechas: t.fechas } : null;
    }
    const m = A.P.ndvi.mapas[st.fecha]; if (!m) return null;
    const cap = A.capaActual({ fecha: st.fecha, indice: st.indice }), x = cap.sector(s.id), zs = A.zonasSuaves(cap, 'grupos');
    return zs ? { cap, zs, g: x && x.grupos, si: cap.sids.indexOf(s.id), tipo: 'fecha', fechas: [st.fecha] } : null;
  };

  /* ---------- Kc y lámina por zona ---------- */
  /** Datos del motor de riego para la semana en curso del sector (A.R): ETo diaria, estrategia, lluvia efectiva, eficiencia, tasa del emisor y límites de riego. {falta: motivo} si no se pueden obtener */
  function ctxRiego(s) {
    const R = A.R, P = A.P; if (!R || !R.dem) return { falta: 'el programa de riego aún no está calculado (completa finca, clima y sectores)' };
    const k = R.dem.sectores.findIndex(x => x.id === s.id); if (k < 0) return { falta: 'el sector no está en el programa de riego' };
    const i = A.semanaHoy(), sd = R.dem.sectores[k], sem = sd.semanas[i], w = R.dem.semanas[i], pr = R.prog && R.prog[k];
    if (!sem || !w || !(sem.eto > 0)) return { falta: 'no hay ETo para la semana (faltan datos de clima en el período)' };
    const dias = Math.max(1, E.diffDays(w.inicio, w.fin) + 1), pg = P.programa || {}, q = s.caudalGotero, def = !(+q > 0) || !(+s.distGotero > 0) || !(+s.entreHilera > 0);
    return { etoD: sem.eto / dias, pct: sem.pct, pefSem: sem.pef * 7 / dias, ef: sd.efTotal, pp: sd.pp, lamMax: pr ? pr.lamMax : +pg.lamMaxRiego || 8, minR: +pg.minRiegosSemana || 1, maxR: +pg.maxRiegosSemana || 7, semana: w, kcSector: sem.kc,
      emisor: `${n0(+q || 4, 1)} L/h cada ${n0(+s.distGotero || 0.8, 2)} m, hileras a ${n0(+s.entreHilera || 2.2, 2)} m ⇒ ${n0(sd.pp, 2)} mm/h${def ? ' (valores por defecto: completa el emisor del sector)' : ''}` };
  }
  sp2.ctxRiego = ctxRiego;
  /** Tabla de zonas del panel: índice medio, rango, ha, % y, con NDVI, Kc←NDVI, ETc diaria, lámina semanal y tiempo de riego por zona */
  sp2.tablaZonas = function ({ s, zz, tot, k, g, D }) {
    const st = S(), esN = st.indice === 'ndvi', ctx = esN ? ctxRiego(s) : null, motivo = !esN ? 'Kc←NDVI, ETc y lámina por zona se calculan solo con el NDVI (elige NDVI arriba)' : ctx.falta ? 'Sin lámina ni tiempo de riego: ' + ctx.falta : '';
    const fila = z => {
      const kc = esN ? A.kcDeNDVI(z.media) : null, r = esN && !ctx.falta ? E.laminaZona({ eto: ctx.etoD, kc, pct: ctx.pct, pefSem: ctx.pefSem, ef: ctx.ef, pp: ctx.pp, lamMax: ctx.lamMax, minR: ctx.minR, maxR: ctx.maxR }) : null;
      z.kc = kc; z.riego = r;
      const c = v => v == null ? '<span class="muted" title="' + esc(motivo) + '">–</span>' : v;
      return `<tr><td><i class="sw" style="background:${A.colorCluster(z.c, k)}"></i>Z${z.c + 1}${g && z.c === g.dominante ? ' <small class="muted">dom.</small>' : ''}</td><td><b>${n0(z.media, 3)}</b></td><td class="muted">${n0(z.min, 2)} – ${n0(z.max, 2)}</td><td>${n0(z.areaHa, 2)}</td><td>${n0(z.areaHa / tot * 100, 0)} %</td><td>${c(kc != null ? n0(kc, 2) : null)}</td><td>${c(r && r.etc != null ? n0(r.etc, 2) : null)}</td><td>${c(r && r.brutaSem != null ? n0(r.brutaSem, 1) : null)}</td><td>${c(r && r.horasSem != null ? (r.riegos ? `${n0(r.horasSem, 1)} h · ${r.riegos}×${n0(r.tRiego * 60, 0)} min` : '0 h') : null)}</td></tr>`;
    };
    const nota = !esN || ctx.falta ? `<p class="muted small">${esc(motivo)}.</p>` : `<p class="muted small">Semana ${ctx.semana.inicio} a ${ctx.semana.fin}: ETo ${n0(ctx.etoD, 2)} mm/d · estrategia ${n0(ctx.pct, 0)} % · eficiencia ${n0(ctx.ef, 2)} · emisor ${esc(ctx.emisor)}. ETc = ETo × Kc de la zona; lámina bruta = (7·ETc·% − lluvia efectiva) / eficiencia; sin el ajuste por oferta de agua del programa.</p>`;
    return `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Zona</th><th>${esc(D.nombre)} medio</th><th>Rango</th><th>ha</th><th>%</th><th>Kc←NDVI</th><th>ETc mm/d</th><th>Lámina sem. mm</th><th>Riego sem.</th></tr></thead><tbody>${zz.map(fila).join('')}</tbody></table></div>${nota}`;
  };

  /* ---------- Diferencia entre dos fechas ---------- */
  sp2.controlDif = function (s, fechas) {
    const st = S(), asc = fechas.slice().sort(); if (!st.difA || !asc.includes(st.difA)) st.difA = asc[0]; if (!st.difB || !asc.includes(st.difB)) st.difB = asc[asc.length - 1];
    const sel = (id, v) => `<label class="fld inline"><span>${id === 'A' ? 'Fecha A (antes)' : 'Fecha B (después)'}</span><select data-dif="${id}">${asc.map(f => `<option value="${f}" ${f === v ? 'selected' : ''}>${f}</option>`).join('')}</select></label>`;
    return `<div class="row wrap pc-fila">${sel('A', st.difA)}${sel('B', st.difB)}<span class="muted small">Mapa de B − A</span></div>`;
  };
  sp2.enlazarDif = function (box) { $$('[data-dif]', box).forEach(el => el.onchange = () => { const st = S(); st['dif' + el.dataset.dif] = el.value; A.spPintar(); }); };
  sp2.pintarDif = async function (s) {
    const st = S(), capA = A.capaActual({ fecha: st.difA, indice: st.indice }), capB = A.capaActual({ fecha: st.difB, indice: st.indice });
    if (!capA || !capB || capA.clave !== st.indice || capB.clave !== st.indice) return { ley: '<span class="aviso sol small">El índice elegido no existe en alguna de las dos fechas.</span>', resumen: '' };
    if (st.difA === st.difB) return { ley: '<span class="aviso sol small">Elige dos fechas distintas.</span>', resumen: '' };
    const a = A.superficiesDe(capA)[capA.sids.indexOf(s.id)], b = A.superficiesDe(capB)[capB.sids.indexOf(s.id)];
    if (!a || !b || a.W !== b.W || a.H !== b.H) return { ley: '<span class="aviso sol small">No hay píxeles suficientes del sector en una de las fechas.</span>', resumen: '' };
    const d = E.diferenciaCampos(a.field, b.field, 0.05), ab = Array.from(d.diff).filter(v => isFinite(v)).map(Math.abs);
    const lim = Math.max(0.1, Math.ceil(E.quantile(ab, 0.98) / 0.05) * 0.05), rgba = new Uint8ClampedArray(a.W * a.H * 4);
    for (let i = 0; i < d.diff.length; i++) { const v = d.diff[i]; if (!isFinite(v)) continue; const c = E.rampaDivergente(v / lim); rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = 255; }
    L.imageOverlay(A.recortarAUrl(a, rgba), a.bounds, { opacity: 0.9, interactive: false }).addTo(st.lyr);
    const nom = capA.D.nombre, grad = [-1, -0.5, 0, 0.5, 1].map(t => { const c = E.rampaDivergente(t); return `rgb(${c.join(',')})`; });
    st.leyenda = { titulo: `${nom}: ${st.difB} − ${st.difA}`, grad, lo: -lim, hi: lim, etLo: '−' + n0(lim, 2), etHi: '+' + n0(lim, 2) };
    const ley = `<b>${esc(nom)}: ${st.difB} − ${st.difA}</b><span>−${n0(lim, 2)}</span><i style="background:linear-gradient(90deg,${grad.join(',')})"></i><span>+${n0(lim, 2)}</span>`;
    const resumen = `<div class="sp-kc"><b>${n0(d.pctBaja, 0)} %</b> de la superficie bajó más de 0,05 · <b>${n0(d.pctSube, 0)} %</b> subió más de 0,05 · ${n0(d.pctIgual, 0)} % sin cambio relevante <span class="muted small">(cambio medio ${d.media >= 0 ? '+' : '−'}${n0(Math.abs(d.media), 3)}; rojo = bajó, verde = subió; superficie suavizada)</span></div>`;
    return { ley, resumen };
  };

  /* ---------- Evolución por zona ---------- */
  function evolucion(zc) {
    const st = S(), s = A.spSector(), box = $('#sp-evo'); if (!box || !zc || !zc.zs) return;
    const fechas = A.spFechasCalc().slice().sort(), cap = zc.cap, zonaDe = new Map();
    cap.pix.forEach((p, i) => { if (p[2] === zc.si && zc.zs.lab[i] != null) zonaDe.set(E.claveCelda(p[0], p[1], cap.res), zc.zs.lab[i]); });
    const zonas = (zc.zs.zonas[zc.si] || []).map(z => z.c), filas = [];
    fechas.forEach(f => {
      const c = A.capaActual({ fecha: f, indice: st.indice }); if (!c || c.clave !== st.indice || c.res !== cap.res) return;
      const si = c.sids.indexOf(s.id), x = [], y = [], v = []; c.pix.forEach((p, i) => { if (p[2] === si) { x.push(p[0]); y.push(p[1]); v.push(c.vals[i]); } });
      filas.push({ fecha: f, m: E.mediasPorZona(zonaDe, cap.res, x, y, v) });
    });
    if (filas.length < 2) { box.innerHTML = '<p class="muted small">Calcula al menos 2 fechas para ver la evolución por zona.</p>'; return; }
    const k = zc.g ? zc.g.k : zonas.length;
    C.chart(box, { x: filas.map(r => r.fecha.slice(5)), height: 210, yLabel: cap.D.nombre, noZero: true, series: zonas.map(c => ({ name: `Z${c + 1}`, type: 'line', dots: true, color: A.colorCluster(c, k), values: filas.map(r => r.m[c] ? r.m[c].media : NaN) })) });
    box.insertAdjacentHTML('afterend', `<p class="muted small" id="sp-evo-n">Media del ${esc(cap.D.nombre)} de cada zona (${zc.tipo === 'temporada' ? 'de temporada' : 'de ' + st.fecha}) aplicada a cada fecha calculada (${filas.length}); en cada fecha solo cuentan los píxeles sin nubes.</p>`);
  }

  /* ---------- Puntos de muestreo ---------- */
  function calcularPuntos(zc) {
    const st = S(), s = A.spSector(), cap = zc.cap, px = [], py = [], lab = [], vals = [];
    cap.pix.forEach((p, i) => { if (p[2] === zc.si && zc.zs.lab[i] != null && cap.vals[i] != null && isFinite(cap.vals[i])) { px.push(p[0]); py.push(p[1]); lab.push(zc.zs.lab[i]); vals.push(cap.vals[i]); } });
    const pts = E.puntosMuestreo(px, py, lab, vals, cap.res, { n: st.nPts || 2 }), pr = Geo.projector(cap.epsg);
    return pts.map((q, i) => { const [lon, lat] = pr.inv(q.x, q.y); return { n: i + 1, zona: q.zona, lat, lon, valor: q.valor, media: q.media, interior: q.interior, nombre: `${s.nombre} P${i + 1}` }; });
  }
  function dibujarPuntos(pts) {
    const st = S(); if (!st || !st.lyrP) return; st.lyrP.clearLayers();
    pts.forEach(p => L.marker([p.lat, p.lon], { interactive: false, icon: L.divIcon({ className: 'pm-pt', html: `<span>${p.n}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(st.lyrP));
  }
  const filasPuntos = (pts, zc, s) => [['N°', 'Sector', 'Zona', 'Latitud', 'Longitud', `${zc.cap.D.nombre} del píxel`, 'Media de la zona', 'Fecha / temporada', 'Interior de la zona']].concat(pts.map(p => [p.n, s.nombre, 'Z' + (p.zona + 1), +p.lat.toFixed(7), +p.lon.toFixed(7), +p.valor.toFixed(4), +p.media.toFixed(4), zc.tipo === 'temporada' ? zc.fechas.join(' ') : zc.fechas[0], p.interior ? 'sí' : 'no (zona pequeña)']));

  /* ---------- Exportar zonas ---------- */
  /** Vectoriza las zonas de la grilla fina del sector: marching squares → Douglas–Peucker (~1 m) → lon/lat. items = [{polis:[{ext, holes}], props}] */
  function itemsExport(zc) {
    const s = A.spSector(), fino = zc.zs.fino && zc.zs.fino[zc.si]; if (!fino) return null;
    const { L: Lz, sf } = fino, pr = Geo.projector(zc.cap.epsg), vec = E.vectorizarZonas(Lz, sf.W, sf.H, { tol: 1 / sf.f });
    const ll = ([u, v]) => { const [x, y] = sf.uvXY(u, v), [lo, la] = pr.inv(x, y); return [lo, la]; };
    const k = zc.g ? zc.g.k : 1, fecha = zc.tipo === 'temporada' ? zc.fechas.join(' ') : zc.fechas[0], esN = S().indice === 'ndvi', zonas = zc.zs.zonas[zc.si] || [];
    return Object.keys(vec).map(Number).sort((a, b) => a - b).map(c => {
      const polis = vec[c].map(p => ({ ext: p.ext.map(ll), holes: p.holes.map(h => h.map(ll)) })), z = zonas.find(q => q.c === c) || {};
      const ha = polis.reduce((a, p) => a + Geo.areaHa({ type: 'Polygon', coordinates: [X.anillo(p.ext, true)].concat(p.holes.map(h => X.anillo(h, false))) }), 0);
      return { polis, props: { sector: s.nombre, zona: c + 1, indice: zc.cap.D.nombre, media: z.media != null ? +z.media.toFixed(4) : null, min: z.min != null ? +z.min.toFixed(4) : null, max: z.max != null ? +z.max.toFixed(4) : null, ha: +ha.toFixed(3), kc: esN && z.media != null ? +A.kcDeNDVI(z.media).toFixed(3) : null, fecha, k, silueta: zc.g && zc.g.silueta != null ? +(+zc.g.silueta).toFixed(3) : null, color: A.colorCluster(c, k) } };
    });
  }
  const CAMPOS = [{ nombre: 'SECTOR', tipo: 'C', largo: 40 }, { nombre: 'ZONA', tipo: 'N', largo: 3 }, { nombre: 'INDICE', tipo: 'C', largo: 16 }, { nombre: 'MEDIA', tipo: 'N', largo: 10, dec: 4 }, { nombre: 'MIN', tipo: 'N', largo: 10, dec: 4 }, { nombre: 'MAX', tipo: 'N', largo: 10, dec: 4 }, { nombre: 'HA', tipo: 'N', largo: 10, dec: 3 }, { nombre: 'KC', tipo: 'N', largo: 8, dec: 3 }, { nombre: 'FECHA', tipo: 'C', largo: 60 }, { nombre: 'K', tipo: 'N', largo: 3 }, { nombre: 'SILUETA', tipo: 'N', largo: 8, dec: 3 }];
  async function exportar(tipo) {
    const st = S(), s = A.spSector(); if (!st || !s) return;
    const zc = await sp2.zonasActuales(); if (!zc || !zc.zs) { toast('No hay zonas para exportar en esta vista.', 'error'); return; }
    const base = `zonas_${slug(s.nombre)}_${zc.tipo === 'temporada' ? 'temporada' : zc.fechas[0]}`;
    if (tipo === 'png') return exportarPNG(base, zc);
    const items = itemsExport(zc); if (!items || !items.length) { toast('No se pudieron vectorizar las zonas.', 'error'); return; }
    if (tipo === 'geojson') { const gj = X.geojson(items), v = X.validarGeoJSON(gj); if (!v.ok) { console.error(v.errores); toast('El GeoJSON generado tiene problemas: ' + v.errores[0], 'error'); } IO.download(base + '.geojson', JSON.stringify(gj), 'application/geo+json'); toast(`GeoJSON con ${gj.features.length} zonas descargado`); }
    else if (tipo === 'kml') { IO.download(base + '.kml', X.kml(items, `${s.nombre} · zonas`), 'application/vnd.google-earth.kml+xml'); toast('KML descargado'); }
    else if (tipo === 'shp') { const r = X.shapefile(items.map(it => ({ polis: it.polis, props: Object.assign({}, it.props, { SECTOR: it.props.sector, ZONA: it.props.zona, INDICE: it.props.indice, MEDIA: it.props.media, MIN: it.props.min, MAX: it.props.max, HA: it.props.ha, KC: it.props.kc, FECHA: it.props.fecha, K: it.props.k, SILUETA: it.props.silueta }) })), CAMPOS, base); IO.download(base + '_shp.zip', new Blob([r.zip], { type: 'application/zip' })); toast('Shapefile (.zip con .shp, .shx, .dbf, .prj) descargado'); }
  }
  function cargarImg(url, cors) { return new Promise(res => { const im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); setTimeout(() => res(null), 9000); im.src = url; }); }
  /** PNG del mapa del panel: teselas satelitales (si el servidor permite leerlas), zonas, contorno, etiquetas, puntos y leyenda */
  async function exportarPNG(base, zc) {
    const st = S(), s = A.spSector(), map = st.mapa; if (!map) return;
    const sz = map.getSize(), sc = 2, W = sz.x * sc, leyN = st.leyenda && st.leyenda.items ? st.leyenda.items.length : 2, H = sz.y * sc, hL = (36 + leyN * 15 + 18) * sc;
    const dibujar = async conTeselas => {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H + hL; const g = cv.getContext('2d'); g.fillStyle = '#DCE9E3'; g.fillRect(0, 0, cv.width, cv.height);
      let okT = 0;
      if (conTeselas) {
        const z = map.getZoom(), zt = Math.min(z, 19), pb = map.getPixelBounds(), f = Math.pow(2, z - zt), tam = 256 * f, tx0 = Math.floor(pb.min.x / tam), tx1 = Math.floor(pb.max.x / tam), ty0 = Math.floor(pb.min.y / tam), ty1 = Math.floor(pb.max.y / tam), jobs = [];
        for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) { const n = Math.pow(2, zt); if (ty < 0 || ty >= n) continue; const txm = ((tx % n) + n) % n; jobs.push(cargarImg(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zt}/${ty}/${txm}`, true).then(im => ({ im, x: tx * tam - pb.min.x, y: ty * tam - pb.min.y }))); }
        (await Promise.all(jobs)).forEach(t => { if (t.im) { g.drawImage(t.im, t.x * sc, t.y * sc, tam * sc, tam * sc); okT++; } });
      }
      const P = ll => { const p = map.latLngToContainerPoint(ll); return [p.x * sc, p.y * sc]; };
      for (const lyr of [st.lyr, st.lyrP]) {
        const capas = []; lyr.eachLayer(l => capas.push(l));
        for (const l of capas) {
          if (l instanceof L.ImageOverlay) { const b = l.getBounds(), a = P(b.getNorthWest()), c = P(b.getSouthEast()), im = await cargarImg(l._url, false); if (im) { g.globalAlpha = l.options.opacity ?? 1; g.drawImage(im, a[0], a[1], c[0] - a[0], c[1] - a[1]); g.globalAlpha = 1; } }
        }
      }
      g.strokeStyle = '#FFD166'; g.lineWidth = 3 * sc / 2; g.beginPath(); Geo.anillos(s.geom).forEach(r => { r.forEach(([lo, la], i) => { const p = P([la, lo]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); }); g.stroke();
      g.font = `bold ${11 * sc}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      st.lyr.eachLayer(l => { if (l instanceof L.Marker) { const html = l.options.icon.options.html || '', t = html.replace(/<[^>]+>/g, ''); if (!t) return; const p = P(l.getLatLng()), w = g.measureText(t).width + 10 * sc; g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(p[0] - w / 2, p[1] - 8 * sc, w, 16 * sc); g.fillStyle = '#1D3B33'; g.fillText(t, p[0], p[1]); } });
      st.lyrP.eachLayer(l => { if (l instanceof L.Marker) { const p = P(l.getLatLng()); g.fillStyle = '#1D3B33'; g.beginPath(); g.arc(p[0], p[1], 11 * sc, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 * sc; g.stroke(); g.fillStyle = '#fff'; g.fillText(l.options.icon.options.html.replace(/<[^>]+>/g, ''), p[0], p[1]); } });
      // leyenda
      let y = H + 8 * sc; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.fillRect(0, H, cv.width, cv.height - H); g.fillStyle = '#1D3B33'; g.font = `bold ${13 * sc}px sans-serif`; g.fillText(`${s.nombre} · ${(st.leyenda && st.leyenda.titulo) || ''}`, 10 * sc, y + 10 * sc); y += 20 * sc;
      g.font = `${11 * sc}px sans-serif`; const ley = st.leyenda;
      if (ley && ley.items) ley.items.forEach(it => { g.fillStyle = it.color; g.fillRect(10 * sc, y - 9 * sc, 14 * sc, 12 * sc); g.fillStyle = '#1D3B33'; g.fillText(it.texto, 30 * sc, y + sc); y += 15 * sc; });
      else if (ley && ley.grad) { const gr = g.createLinearGradient(10 * sc, 0, 210 * sc, 0); ley.grad.forEach((c, i) => gr.addColorStop(i / (ley.grad.length - 1), c)); g.fillStyle = gr; g.fillRect(10 * sc, y - 9 * sc, 200 * sc, 12 * sc); g.fillStyle = '#1D3B33'; g.fillText(ley.etLo || n0(ley.lo, 2), 10 * sc, y + 14 * sc); g.textAlign = 'right'; g.fillText(ley.etHi || n0(ley.hi, 2), 210 * sc, y + 14 * sc); g.textAlign = 'left'; y += 18 * sc; }
      g.fillStyle = '#6B8479'; g.font = `${9 * sc}px sans-serif`; g.fillText(`CREA RIEGO · Sentinel-2 © ESA/Copernicus${okT ? ' · Imágenes © Esri' : ''}`, 10 * sc, cv.height - 6 * sc);
      return { cv, okT };
    };
    toast('Preparando PNG…'); let r = await dibujar(true), blob = await new Promise(res => { try { r.cv.toBlob(b => res(b), 'image/png'); } catch (e) { res(null); } });
    if (!blob) { r = await dibujar(false); blob = await new Promise(res => r.cv.toBlob(b => res(b), 'image/png')); toast('El servidor de imágenes no permitió copiar el fondo satelital: el PNG lleva solo las zonas.'); }
    IO.download(base + '.png', blob); toast('PNG descargado');
  }
  sp2.exportarItems = itemsExport;

  /* ---------- Bloques de la sección inferior del panel ---------- */
  async function render(zc) {
    const st = S(), s = A.spSector(), box = $('#sp-extra'); if (!st || !s || !box) return;
    if (zc === undefined || zc === null) zc = await sp2.zonasActuales();
    if (!S()) return;
    const cal = A.spFechasCalc().slice().sort(), sel = new Set(seleccion(s.id)), zt = (A.P.ndvi.zonasTemporada || {})[s.id];
    const filasT = cal.map(f => { const e = A.entradaSerie(s.id, f), p = e && e.nubesPct, fin = A.P.finca || {}, fuera = (fin.inicio && f < fin.inicio) || (fin.fin && f > fin.fin); return `<label class="chk sm"><input type="checkbox" data-zt="${f}" ${sel.has(f) ? 'checked' : ''}><span>${f}${p != null ? ` · ${n0(p, 0)} % nubes` : ''}${fuera ? ' · fuera de la temporada' : ''}</span></label>`; }).join('');
    const resT = zt ? `<p class="small"><b>Guardadas:</b> k=${zt.k} (silueta ${n0(zt.silueta, 2)}${zt.manual ? ', k manual' : ', automático'}) · ${zt.n} píxeles comunes · ${zt.fechas.length} fechas (${zt.fechas.join(', ')}) · ${(E.INDICES[zt.indice] || {}).nombre || zt.indice} · ${zt.creado}</p>${zt.k > 1 || zt.silScores.length ? `<div class="sil-wrap">${A.silSvg({ k: zt.k, silScores: zt.silScores })}</div>` : ''}` : '';
    const pts = st.puntosOn && zc && zc.zs ? calcularPuntos(zc) : null; if (pts) { st.pts = pts; dibujarPuntos(pts); } else if (st.lyrP) st.lyrP.clearLayers();
    const hayZ = zc && zc.zs;
    const abiertos = $$('details.sp-sec', box).map(d => d.open);
    box.innerHTML = `<details class="sp-sec" ${zt || st.zmodo === 'temporada' ? 'open' : ''}><summary>Zonas estables de temporada</summary>
        <p class="muted small">Apila el índice (estandarizado por fecha) de las fechas marcadas, solo con los píxeles presentes en todas, y agrupa con k-medias multivariable; k lo decide la silueta. Se conservan los 4 mapas más recientes: si necesitas más fechas, calcúlalas de nuevo.</p>
        ${cal.length ? `<div class="sp-chk">${filasT}</div>` : '<p class="muted small">Calcula al menos 2 fechas despejadas (lista de abajo).</p>'}
        <div class="row wrap"><button class="btn sm primary" id="sp-ztb" ${sel.size >= 2 ? '' : 'disabled'}>Calcular zonas de temporada (${sel.size} fecha${sel.size === 1 ? '' : 's'})</button>${sel.size < 2 ? '<span class="muted small">Marca al menos 2 fechas.</span>' : ''}</div>${resT}</details>
      <details class="sp-sec" open><summary>Evolución por zona</summary>${hayZ ? '<div id="sp-evo" class="sp-evo"></div>' : '<p class="muted small">Necesita zonas en pantalla.</p>'}</details>
      <details class="sp-sec" ${pts ? 'open' : ''}><summary>Puntos de muestreo</summary>
        <div class="row wrap"><label class="fld inline"><span>Puntos por zona</span><select data-pm-n>${[1, 2, 3].map(n => `<option value="${n}" ${(st.nPts || 2) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button class="btn sm ${pts ? 'on' : ''}" id="sp-pm" ${hayZ ? '' : 'disabled'}>${pts ? 'Recalcular' : 'Puntos de muestreo'}</button>${pts ? '<button class="btn sm" id="sp-pm-x">Ocultar</button>' : ''}</div>
        ${pts ? `<p class="muted small">En cada zona: píxeles con valor más cercano a la media de la zona y a ≥ 1 píxel del borde de la zona, separados al menos 20 m.</p><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>N°</th><th>Zona</th><th>Latitud</th><th>Longitud</th><th>${esc(zc.cap.D.nombre)}</th></tr></thead><tbody>${pts.map(p => `<tr><td><b>${p.n}</b></td><td>Z${p.zona + 1}</td><td>${p.lat.toFixed(6).replace('.', ',')}</td><td>${p.lon.toFixed(6).replace('.', ',')}</td><td>${n0(p.valor, 3)}${p.interior ? '' : ' <small class="muted" title="Zona pequeña: sin píxeles a 1 píxel del borde">*</small>'}</td></tr>`).join('')}</tbody></table></div>
        <div class="row wrap"><button class="btn sm" data-pm-x="csv">CSV</button><button class="btn sm" data-pm-x="xlsx">Excel</button><button class="btn sm" data-pm-x="gpx">GPX</button></div>` : ''}</details>
      <details class="sp-sec"><summary>Exportar zonas</summary>
        <p class="muted small">Vectoriza las zonas de la grilla fina (marching squares, simplificación de ~1 m, recorte a la grilla del polígono). Atributos: sector, zona, media, mín., máx., ha, Kc, fecha, k y silueta.</p>
        <div class="row wrap"><button class="btn sm" data-ex="geojson" ${hayZ ? '' : 'disabled'}>GeoJSON</button><button class="btn sm" data-ex="kml" ${hayZ ? '' : 'disabled'}>KML</button><button class="btn sm" data-ex="shp" ${hayZ ? '' : 'disabled'}>Shapefile (.zip)</button><button class="btn sm" data-ex="png" ${hayZ || st.leyenda ? '' : 'disabled'}>PNG del mapa</button></div></details>`;
    if (abiertos.length) $$('details.sp-sec', box).forEach((d, i) => { if (abiertos[i] != null) d.open = abiertos[i]; });
    $$('[data-zt]', box).forEach(c => c.onchange = () => { st.tsel = new Set($$('[data-zt]', box).filter(x => x.checked).map(x => x.dataset.zt)); render(zc); });
    const bz = $('#sp-ztb', box); if (bz) bz.onclick = calcularTemporada;
    const nsel = $('[data-pm-n]', box); if (nsel) nsel.onchange = () => { st.nPts = +nsel.value; if (st.puntosOn) render(zc); };
    const bp = $('#sp-pm', box); if (bp) bp.onclick = () => { st.puntosOn = true; render(zc); };
    const bx = $('#sp-pm-x', box); if (bx) bx.onclick = () => { st.puntosOn = false; st.pts = null; render(zc); };
    $$('[data-pm-x]', box).forEach(b => b.onclick = async () => {
      const q = st.pts; if (!q) return; const filas = filasPuntos(q, zc, s), nom = `puntos_muestreo_${slug(s.nombre)}`;
      if (b.dataset.pmX === 'csv') IO.download(nom + '.csv', '﻿' + filas.map(r => r.map(c => { const t = typeof c === 'number' ? String(c).replace('.', ',') : String(c ?? ''); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
      else if (b.dataset.pmX === 'xlsx') await IO.exportXLSX(nom + '.xlsx', { 'Puntos de muestreo': filas });
      else IO.download(nom + '.gpx', X.gpx(q.map(p => ({ lat: p.lat, lon: p.lon, nombre: p.nombre, desc: `Zona Z${p.zona + 1} · ${zc.cap.D.nombre} ${p.valor.toFixed(3)} (media de la zona ${p.media.toFixed(3)})` })), `Puntos de muestreo ${s.nombre}`), 'application/gpx+xml');
    });
    $$('[data-ex]', box).forEach(b => b.onclick = () => exportar(b.dataset.ex));
    if (hayZ) evolucion(zc);
  }
  sp2.render = render;
})(window);
