/* Water Budget · v2.48 · «Descargar cartografía»: mapas de CEM y de índices espectrales, a elección del usuario.
 * En «Mapa del campo» (pestañas Satélite e índices y Suelo · CEM y zonas) se eligen las capas (cada capa de CEM y cada índice de la fecha
 * elegida), el ámbito (todo el campo o un sector) y los formatos:
 *   · GeoTIFF (valores reales en float32, UTM de la finca, sin dato = −9999) para QGIS / ArcGIS;
 *   · KMZ para Google Earth (imagen coloreada en lat/lon, leyenda y bordes de los sectores);
 *   · PNG «lámina» lista para informes (título, leyenda, norte, escala y bordes de los sectores);
 *   · CSV con un punto por píxel (UTM, lat/lon, sector y valor).
 * Con más de un archivo se descarga un ZIP. Es SOLO LECTURA: no cambia ningún cálculo.
 * La parte numérica (raster, GeoTIFF, reproyección, KML, CSV) no usa el DOM y se prueba en Node (test/cartografia_v248.test.js). */
(function (root) {
  'use strict';
  const NODATA = -9999;

  /* ============ Parte numérica (sin DOM) ============ */
  /**
   * Raster norte-arriba a partir de píxeles de una capa: pix = [[x, y, iSector]] (centros, metros), vals alineados (null = sin dato).
   * sel = índices de sector a incluir (Set) o null (todos). Devuelve {w, h, x0 (borde oeste), y0 (borde norte), res, data: Float32Array (NaN = sin dato), n}.
   */
  function rasterDeCapa(pix, vals, res, sel) {
    const ii = []; for (let i = 0; i < pix.length; i++) { if (sel && !sel.has(pix[i][2])) continue; const v = vals[i]; if (v == null || !isFinite(v)) continue; ii.push(i); }
    if (!ii.length) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    ii.forEach(i => { const p = pix[i]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; });
    const w = Math.round((x1 - x0) / res) + 1, h = Math.round((y1 - y0) / res) + 1, data = new Float32Array(w * h).fill(NaN);
    ii.forEach(i => { const p = pix[i], c = Math.round((p[0] - x0) / res), r = Math.round((y1 - p[1]) / res); data[r * w + c] = vals[i]; });
    return { w, h, x0: x0 - res / 2, y0: y1 + res / 2, res, data, n: ii.length };
  }
  /** Percentiles p2–p98 (rango de la escala de color) de los valores válidos */
  function rangoRobusto(data) {
    const v = []; for (let i = 0; i < data.length; i++) if (isFinite(data[i])) v.push(data[i]); if (!v.length) return [0, 1];
    v.sort((a, b) => a - b); const q = p => v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
    let lo = q(0.02), hi = q(0.98); if (!(hi - lo > 1e-9)) { const m = (lo + hi) / 2, d = Math.max(Math.abs(m) * 0.01, 0.01); lo = m - d; hi = m + d; }
    return [lo, hi];
  }
  /**
   * GeoTIFF float32 de una banda (sin compresión, una franja), con georreferencia GeoTIFF:
   * r = {w, h, x0, y0, res, data}; o = {epsg (proyectado; 4326 = geográfico), descripcion}. NaN → −9999 (etiqueta GDAL_NODATA). Devuelve Uint8Array.
   */
  function geotiff(r, o) {
    o = o || {}; const epsg = +o.epsg || 4326, geo = epsg === 4326;
    const asc = s => { const b = []; for (const ch of String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[·•–—]/g, '-').replace(/²/g, '2')) { const c = ch.charCodeAt(0); b.push(c < 128 ? c : 63); } b.push(0); return b; };
    const desc = o.descripcion ? asc(o.descripcion) : null, nod = asc(String(NODATA));
    const gk = geo ? [[1024, 2], [1025, 1], [2048, 4326], [2054, 9102]] : [[1024, 1], [1025, 1], [3072, epsg], [3076, 9001]];
    const gkd = [1, 1, 0, gk.length]; gk.forEach(([k, v]) => gkd.push(k, 0, 1, v));
    // etiquetas: [tag, tipo (2 ASCII, 3 SHORT, 4 LONG, 12 DOUBLE), valores]
    const tags = [[256, 4, [r.w]], [257, 4, [r.h]], [258, 3, [32]], [259, 3, [1]], [262, 3, [1]]];
    if (desc) tags.push([270, 2, desc]);
    tags.push([273, 4, [0]], [277, 3, [1]], [278, 4, [r.h]], [279, 4, [r.w * r.h * 4]], [284, 3, [1]], [339, 3, [3]],
      [33550, 12, [r.res, r.res, 0]], [33922, 12, [0, 0, 0, r.x0, r.y0, 0]], [34735, 3, gkd], [42113, 2, nod]);
    const TAM = { 2: 1, 3: 2, 4: 4, 12: 8 }, ifdOff = 8, ifdLen = 2 + tags.length * 12 + 4;
    let off = ifdOff + ifdLen; const extra = [];
    tags.forEach(t => { const n = t[2].length * TAM[t[1]]; if (n > 4) { if (off % 2) off++; t.off = off; extra.push(t); off += n; } });
    if (off % 4) off += 4 - (off % 4);
    const imgOff = off, total = imgOff + r.w * r.h * 4, buf = new ArrayBuffer(total), dv = new DataView(buf);
    tags.find(t => t[0] === 273)[2] = [imgOff];
    dv.setUint8(0, 0x49); dv.setUint8(1, 0x49); dv.setUint16(2, 42, true); dv.setUint32(4, ifdOff, true);
    dv.setUint16(ifdOff, tags.length, true);
    const escribir = (pos, t) => { const tm = TAM[t[1]]; t[2].forEach((v, j) => { const p = pos + j * tm; if (t[1] === 2) dv.setUint8(p, v); else if (t[1] === 3) dv.setUint16(p, v, true); else if (t[1] === 4) dv.setUint32(p, v, true); else dv.setFloat64(p, v, true); }); };
    tags.forEach((t, i) => {
      const e = ifdOff + 2 + i * 12; dv.setUint16(e, t[0], true); dv.setUint16(e + 2, t[1], true); dv.setUint32(e + 4, t[2].length, true);
      if (t.off != null) dv.setUint32(e + 8, t.off, true); else escribir(e + 8, t);
    });
    dv.setUint32(ifdOff + 2 + tags.length * 12, 0, true);
    extra.forEach(t => escribir(t.off, t));
    for (let i = 0; i < r.w * r.h; i++) { const v = r.data[i]; dv.setFloat32(imgOff + i * 4, isFinite(v) ? v : NODATA, true); }
    return new Uint8Array(buf);
  }
  /**
   * Reproyecta el raster (UTM) a una grilla regular en lon/lat (para Google Earth). inv(x, y) → [lon, lat]; fwd(lon, lat) → [x, y].
   * factor = sub-píxeles por píxel de 10 m (bordes más finos); maxLado limita la imagen. Devuelve {w, h, data, bbox: [oeste, sur, este, norte]}.
   */
  function reproyectarLonLat(r, inv, fwd, op) {
    op = op || {}; const factor = op.factor || 3, maxLado = op.maxLado || 2048;
    let O = Infinity, S = Infinity, Es = -Infinity, N = -Infinity; const pasos = 12;
    for (let k = 0; k <= pasos; k++) {
      const fx = r.x0 + (r.w * r.res) * k / pasos, fy = r.y0 - (r.h * r.res) * k / pasos;
      [[fx, r.y0], [fx, r.y0 - r.h * r.res], [r.x0, fy], [r.x0 + r.w * r.res, fy]].forEach(([x, y]) => { const [lo, la] = inv(x, y); O = Math.min(O, lo); Es = Math.max(Es, lo); S = Math.min(S, la); N = Math.max(N, la); });
    }
    let W = Math.max(2, Math.round(r.w * factor)), H = Math.max(2, Math.round(r.h * factor)); const esc = Math.min(1, maxLado / Math.max(W, H)); W = Math.max(2, Math.round(W * esc)); H = Math.max(2, Math.round(H * esc));
    const data = new Float32Array(W * H).fill(NaN);
    for (let j = 0; j < H; j++) {
      const la = N - (j + 0.5) / H * (N - S);
      for (let i = 0; i < W; i++) {
        const lo = O + (i + 0.5) / W * (Es - O), [x, y] = fwd(lo, la), c = Math.floor((x - r.x0) / r.res), f = Math.floor((r.y0 - y) / r.res);
        if (c >= 0 && c < r.w && f >= 0 && f < r.h) data[j * W + i] = r.data[f * r.w + c];
      }
    }
    return { w: W, h: H, data, bbox: [O, S, Es, N] };
  }
  /** RGBA (Uint8ClampedArray) con la paleta: color(t ∈ [0,1]) → [r, g, b]; sin dato = transparente */
  function colorear(data, rango, color) {
    const out = new Uint8ClampedArray(data.length * 4), d = (rango[1] - rango[0]) || 1;
    for (let i = 0; i < data.length; i++) { const v = data[i]; if (!isFinite(v)) continue; const c = color(Math.max(0, Math.min(1, (v - rango[0]) / d))); out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255; }
    return out;
  }
  const xml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  /** KML con la imagen (GroundOverlay), la leyenda (ScreenOverlay) y los bordes de los sectores: o = {nombre, descripcion, bbox, imagen, leyenda, sectores: [{nombre, anillos: [[[lon, lat]]]}]} */
  function kml(o) {
    const [O, S, Es, N] = o.bbox, f7 = v => (+v).toFixed(7);
    const secs = (o.sectores || []).map(s => `<Placemark><name>${xml(s.nombre)}</name><styleUrl>#borde</styleUrl><MultiGeometry>${s.anillos.map(r => `<LineString><tessellate>1</tessellate><coordinates>${r.map(p => f7(p[0]) + ',' + f7(p[1]) + ',0').join(' ')}</coordinates></LineString>`).join('')}</MultiGeometry></Placemark>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(o.nombre)}</name>${o.descripcion ? `<description>${xml(o.descripcion)}</description>` : ''}` +
      `<Style id="borde"><LineStyle><color>ffffffff</color><width>2</width></LineStyle></Style>` +
      `<GroundOverlay><name>${xml(o.nombre)}</name><color>ffffffff</color><Icon><href>${xml(o.imagen)}</href></Icon><LatLonBox><north>${f7(N)}</north><south>${f7(S)}</south><east>${f7(Es)}</east><west>${f7(O)}</west></LatLonBox></GroundOverlay>` +
      (o.leyenda ? `<ScreenOverlay><name>Leyenda</name><Icon><href>${xml(o.leyenda)}</href></Icon><overlayXY x="0" y="0" xunits="fraction" yunits="fraction"/><screenXY x="0.02" y="0.06" xunits="fraction" yunits="fraction"/><size x="0" y="0" xunits="pixels" yunits="pixels"/></ScreenOverlay>` : '') +
      (secs ? `<Folder><name>Sectores</name>${secs}</Folder>` : '') + `</Document></kml>`;
  }
  /** Filas CSV (separador «;», decimal con punto): x, y (UTM), lon, lat, sector, valor; inv(x, y) → [lon, lat] */
  function filasCSV(pix, vals, sel, nombresSector, inv, nombreValor) {
    const rows = [['x_utm', 'y_utm', 'lon', 'lat', 'sector', nombreValor || 'valor']];
    for (let i = 0; i < pix.length; i++) {
      const p = pix[i], v = vals[i]; if (sel && !sel.has(p[2])) continue; if (v == null || !isFinite(v)) continue;
      const [lo, la] = inv(p[0], p[1]); rows.push([p[0].toFixed(1), p[1].toFixed(1), lo.toFixed(7), la.toFixed(7), nombresSector[p[2]] || '', +(+v).toFixed(4)]);
    }
    return rows.map(r => r.map(c => { const s = String(c); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\n');
  }
  /** Nombre de archivo seguro (letras, dígitos, guion y guion bajo) */
  const nombreArchivo = s => String(s || 'mapa').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'mapa';
  const API = { NODATA, rasterDeCapa, rangoRobusto, geotiff, reproyectarLonLat, colorear, kml, filasCSV, nombreArchivo };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.Cartografia = API;

  /* ============ Interfaz (navegador) ============ */
  const A = root.APP, E = root.Engine, Geo = root.Geo, IO = root.IO, X = root.Exportar, Ch = root.Charts;
  if (!A || !E || !Geo || !IO) return;
  const { $, $$, esc, n0 } = A;
  const T = () => (A.temp.carto = A.temp.carto || { formatos: { tif: true, png: true, kmz: false, csv: false }, ambito: 'campo', sel: {} });
  const hexA = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
  const rgbTxt = s => { const m = /(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s || ''); return m ? [+m[1], +m[2], +m[3]] : [128, 128, 128]; };
  /** Función de color de una rampa de la plataforma (vigor, agua, suelo, espectral, viridis, grises…) */
  const colorDe = rampa => t => (E.PALETAS && E.PALETAS[rampa]) ? E.colorPaleta(t, rampa) : rgbTxt(Ch && Ch.rampa ? Ch.rampa(t, rampa) : `rgb(${Math.round(255 * (1 - t))},${Math.round(200 * t)},60)`);
  const fechas = () => Object.keys((A.P.ndvi && A.P.ndvi.mapas) || {}).sort().reverse();
  const indicesDe = f => { const m = f && A.P.ndvi.mapas[f]; if (!m) return []; return ['ndvi'].concat(Object.keys(m.ind || {}).filter(k => k !== 'ndvi' && E.INDICES[k])); };
  const capasCEM = () => { const P = A.P, g = P.cem && P.cem.grilla; return ((P.cem && P.cem.capas) || []).filter(c => g && g.vals && g.vals[c.id]); };
  /** Descriptor uniforme {nombre, titulo, unidad, rampa, epsg, res, pix, vals, sids, fecha, tipo, clave} de una capa elegida ('i:<índice>' o 'c:<id CEM>') */
  function descriptor(clave, fecha) {
    if (clave.startsWith('i:')) {
      const k = clave.slice(2), cap = A.capaActual && A.capaActual({ fecha, indice: k }); if (!cap || cap.clave !== k) return null; const D = cap.D || E.INDICES[k] || {};
      return { tipo: 'indice', clave: k, nombre: D.nombre || k.toUpperCase(), titulo: D.titulo || '', unidad: '', rampa: D.rampa || 'vigor', epsg: cap.epsg, res: cap.res || 10, pix: cap.pix, vals: cap.vals, sids: cap.sids, fecha, bajo: D.bajo, alto: D.alto };
    }
    const id = clave.slice(2); if (!A.cemDescriptor) return null;
    const prev = A.temp.cemSel; A.temp.cemSel = id; let cap; try { cap = A.cemDescriptor({ escala: 'campo' }); } finally { A.temp.cemSel = prev; }
    if (!cap || cap.clave !== id) return null; const c = capasCEM().find(x => x.id === id) || {};
    return { tipo: 'cem', clave: id, nombre: c.nombre || 'CEM', titulo: 'Conductividad eléctrica aparente del suelo', unidad: c.unidad || (cap.D && cap.D.unidad) || '', rampa: cap.paleta || (A.paletaCEM ? A.paletaCEM() : 'espectral'), epsg: cap.epsg, res: cap.res || 10, pix: cap.pix, vals: cap.vals, sids: cap.sids, fecha: c.fecha || '', bajo: 'CEM baja', alto: 'CEM alta' };
  }

  function html() { return A.card('Descargar cartografía', '<div data-carto-root></div>', { id: 'card-cartografia' }); }
  function pintar(scope) {
    const box = $('[data-carto-root]', scope); if (!box) return;
    const t = T(), P = A.P, fs = fechas(); if (!t.fecha || !P.ndvi.mapas[t.fecha]) t.fecha = (A.ultimaFechaMapa && A.ultimaFechaMapa()) || fs[0] || '';
    const inds = indicesDe(t.fecha), cems = capasCEM(), secs = (P.sectores || []).filter(s => s.geom);
    if (!Object.keys(t.sel).length) { if (inds.length) t.sel['i:ndvi'] = true; if (cems.length) t.sel['c:' + cems[0].id] = true; }
    const chk = (clave, txt, sub) => `<label class="chk"><input type="checkbox" data-carto-capa="${esc(clave)}" ${t.sel[clave] ? 'checked' : ''}> ${esc(txt)}${sub ? ` <span class="muted">· ${esc(sub)}</span>` : ''}</label>`;
    const fmt = (k, txt, sub) => `<label class="chk"><input type="checkbox" data-carto-fmt="${k}" ${t.formatos[k] ? 'checked' : ''}> ${txt} <span class="muted">· ${sub}</span></label>`;
    box.innerHTML = `<p class="muted small">Elige qué cartografiar —capas de <b>CEM</b> e <b>índices espectrales</b>—, el ámbito y el formato. Cada mapa sale con sus valores reales y los bordes de los sectores; con más de un archivo se descarga un ZIP.</p>
      <div class="carto-grid">
        <div class="carto-grupo"><h4>Índices espectrales</h4>${fs.length ? `<label class="fld inline"><span>Imagen</span><select data-carto-fecha>${fs.map(f => `<option value="${esc(f)}" ${f === t.fecha ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>${inds.map(k => chk('i:' + k, (E.INDICES[k] || {}).nombre || k, (E.INDICES[k] || {}).titulo)).join('')}` : '<p class="muted">Todavía no hay imágenes Sentinel-2 calculadas. Calcula una en «Satélite e índices».</p>'}</div>
        <div class="carto-grupo"><h4>Suelo · CEM</h4>${cems.length ? cems.map(c => chk('c:' + c.id, c.nombre, c.unidad)).join('') : (P.cem && (P.cem.capas || []).length ? '<p class="muted">Abre «Suelo · CEM y zonas» para preparar la grilla de 10 m de tus capas de CEM; luego aparecerán aquí.</p>' : '<p class="muted">Todavía no hay capas de CEM. Impórtalas en «Suelo · CEM y zonas».</p>')}</div>
        <div class="carto-grupo"><h4>Ámbito y formato</h4>
          <label class="fld inline"><span>Ámbito</span><select data-carto-amb><option value="campo" ${t.ambito === 'campo' ? 'selected' : ''}>Todo el campo</option>${secs.map(s => `<option value="${esc(s.id)}" ${t.ambito === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
          ${fmt('tif', 'GeoTIFF', 'QGIS / ArcGIS, valores reales')}${fmt('png', 'PNG', 'lámina con leyenda')}${fmt('kmz', 'KMZ', 'Google Earth')}${fmt('csv', 'CSV', 'un punto por píxel')}
        </div>
      </div>
      <div class="row wrap carto-acc"><button class="btn primary" type="button" data-carto-ir>${A.ico('bajar')} Descargar cartografía</button><span class="muted small" data-carto-est role="status"></span></div>`;
    const fe = $('[data-carto-fecha]', box); if (fe) fe.onchange = () => { t.fecha = fe.value; Object.keys(t.sel).filter(k => k.startsWith('i:')).forEach(k => { if (!indicesDe(t.fecha).includes(k.slice(2))) delete t.sel[k]; }); pintar(scope); };
    $$('[data-carto-capa]', box).forEach(i => i.onchange = () => { t.sel[i.dataset.cartoCapa] = i.checked; if (!i.checked) delete t.sel[i.dataset.cartoCapa]; });
    $$('[data-carto-fmt]', box).forEach(i => i.onchange = () => { t.formatos[i.dataset.cartoFmt] = i.checked; });
    const am = $('[data-carto-amb]', box); if (am) am.onchange = () => { t.ambito = am.value; };
    const ir = $('[data-carto-ir]', box); if (ir) ir.onclick = async () => {
      const est = $('[data-carto-est]', box); ir.disabled = true; est.textContent = 'Preparando la cartografía…';
      try { const n = await descargar(); est.textContent = n ? `Listo: ${n} archivo${n > 1 ? 's' : ''}.` : ''; }
      catch (e) { console.error(e); est.textContent = ''; A.toast('No se pudo preparar la cartografía: ' + (e.message || e), 'error'); }
      finally { ir.disabled = false; }
    };
  }

  /* ---------- Generación de archivos ---------- */
  const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const aPNG = cv => new Promise((res, rej) => cv.toBlob(b => b ? b.arrayBuffer().then(x => res(new Uint8Array(x)), rej) : rej(new Error('No se pudo crear la imagen PNG')), 'image/png'));
  const fmtV = (v, d) => (+v).toLocaleString('es-CL', { maximumFractionDigits: d, minimumFractionDigits: d });
  const decimales = rg => { const d = Math.abs(rg[1] - rg[0]); return d < 0.5 ? 3 : d < 5 ? 2 : d < 50 ? 1 : 0; };
  /** Imagen de la leyenda (barra de color con 5 valores) */
  function leyenda(ds, rango, ancho) {
    ancho = ancho || 260; const h = 86, cv = lienzo(ancho, h), cx = cv.getContext('2d'), col = colorDe(ds.rampa), d = decimales(rango);
    cx.fillStyle = 'rgba(255,255,255,0.92)'; cx.fillRect(0, 0, ancho, h); cx.strokeStyle = '#999'; cx.strokeRect(0.5, 0.5, ancho - 1, h - 1);
    cx.fillStyle = '#222'; cx.font = 'bold 13px sans-serif'; cx.fillText(ds.nombre + (ds.unidad ? ` (${ds.unidad})` : ''), 10, 18);
    const x0 = 10, x1 = ancho - 10, y = 26, bh = 16;
    for (let x = x0; x <= x1; x++) { const c = col((x - x0) / (x1 - x0)); cx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; cx.fillRect(x, y, 1, bh); }
    cx.strokeStyle = '#666'; cx.strokeRect(x0 + 0.5, y + 0.5, x1 - x0, bh); cx.fillStyle = '#222'; cx.font = '11px sans-serif'; cx.textAlign = 'center';
    for (let k = 0; k <= 4; k++) { const xx = x0 + (x1 - x0) * k / 4; cx.fillRect(xx, y + bh, 1, 4); cx.fillText(fmtV(rango[0] + (rango[1] - rango[0]) * k / 4, d), Math.min(x1 - 14, Math.max(x0 + 14, xx)), y + bh + 16); }
    cx.textAlign = 'left'; cx.fillStyle = '#555'; cx.fillText(ds.bajo || 'bajo', x0, h - 8); cx.textAlign = 'right'; cx.fillText(ds.alto || 'alto', x1, h - 8);
    return cv;
  }
  /** Lámina PNG: mapa norte-arriba en UTM con bordes de sectores, título, leyenda, norte y escala */
  function lamina(ds, r, rango, secsUTM, titulo, subtitulo) {
    const lado = 1400, k = Math.max(1, Math.min(lado / r.w, lado / r.h)), mw = Math.round(r.w * k), mh = Math.round(r.h * k), m = 40, top = 92, pie = 130;
    const W = Math.max(mw + 2 * m, 760), H = top + mh + pie, cv = lienzo(W, H), cx = cv.getContext('2d'), ox = Math.round((W - mw) / 2), oy = top;
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
    cx.fillStyle = '#1f2421'; cx.font = 'bold 24px sans-serif'; cx.fillText(titulo, m, 42); cx.font = '15px sans-serif'; cx.fillStyle = '#4a514d'; cx.fillText(subtitulo, m, 68);
    const im = lienzo(r.w, r.h), ic = im.getContext('2d'), id = ic.createImageData(r.w, r.h); id.data.set(colorear(r.data, rango, colorDe(ds.rampa))); ic.putImageData(id, 0, 0);
    cx.fillStyle = '#f3f3f1'; cx.fillRect(ox, oy, mw, mh); cx.imageSmoothingEnabled = false; cx.drawImage(im, ox, oy, mw, mh);
    cx.strokeStyle = '#1f2421'; cx.lineWidth = 2; secsUTM.forEach(s => s.anillos.forEach(ring => { cx.beginPath(); ring.forEach(([x, y], j) => { const u = ox + (x - r.x0) / r.res * k, v = oy + (r.y0 - y) / r.res * k; if (j) cx.lineTo(u, v); else cx.moveTo(u, v); }); cx.closePath(); cx.stroke(); }));
    cx.strokeStyle = '#bbb'; cx.lineWidth = 1; cx.strokeRect(ox + 0.5, oy + 0.5, mw, mh);
    // norte
    const nx = W - m - 12, ny = 22; cx.fillStyle = '#1f2421'; cx.beginPath(); cx.moveTo(nx, ny); cx.lineTo(nx - 9, ny + 26); cx.lineTo(nx, ny + 20); cx.lineTo(nx + 9, ny + 26); cx.closePath(); cx.fill(); cx.font = 'bold 13px sans-serif'; cx.textAlign = 'center'; cx.fillText('N', nx, ny + 42); cx.textAlign = 'left';
    // escala
    const mPorPx = r.res / k, objetivo = mw * 0.25 * mPorPx, base = Math.pow(10, Math.floor(Math.log10(objetivo))), largo = [1, 2, 5, 10].map(q => q * base).filter(q => q <= objetivo).pop() || base, px = largo / mPorPx, sy = oy + mh + 30;
    cx.fillStyle = '#1f2421'; cx.fillRect(ox, sy, px, 6); cx.fillStyle = '#fff'; cx.fillRect(ox + px / 2, sy + 1, px / 2 - 1, 4); cx.fillStyle = '#1f2421'; cx.font = '12px sans-serif'; cx.fillText('0', ox - 3, sy + 22); cx.fillText(largo >= 1000 ? `${largo / 1000} km` : `${largo} m`, ox + px - 10, sy + 22);
    const lg = leyenda(ds, rango, 300); cx.drawImage(lg, ox + mw - 300, oy + mh + 14);
    cx.fillStyle = '#6a716d'; cx.font = '12px sans-serif'; cx.fillText(`Water Budget · EPSG:${ds.epsg} · píxel ${n0(r.res, 0)} m · ${ds.tipo === 'indice' ? 'Sentinel-2 L2A' : 'CEM interpolado (grilla de 10 m)'} · escala de color p2–p98`, ox, H - 18);
    return cv;
  }
  async function descargar() {
    const t = T(), P = A.P;
    if (A.asegurar) await A.asegurar(['mapas', 'cem']);
    const claves = Object.keys(t.sel).filter(k => t.sel[k]), fmts = Object.keys(t.formatos).filter(k => t.formatos[k]);
    if (!claves.length) { A.toast('Marca al menos una capa (índice o CEM).', 'error'); return 0; }
    if (!fmts.length) { A.toast('Marca al menos un formato.', 'error'); return 0; }
    await Geo.ensureProj4();
    const archivos = [], finca = (P.finca && P.finca.nombre) || 'finca';
    for (const clave of claves) {
      const ds = descriptor(clave, t.fecha); if (!ds) continue;
      const sec = t.ambito !== 'campo' ? P.sectores.find(s => s.id === t.ambito) : null, si = sec ? ds.sids.indexOf(sec.id) : -1;
      if (sec && si < 0) { A.toast(`${ds.nombre}: el sector ${sec.nombre} no tiene datos en esta capa.`, 'error'); continue; }
      const sel = sec ? new Set([si]) : null, r = rasterDeCapa(ds.pix, ds.vals, ds.res, sel); if (!r) { A.toast(`${ds.nombre}: sin datos para cartografiar.`, 'error'); continue; }
      const rango = rangoRobusto(r.data), pr = Geo.projector(ds.epsg), ambTxt = sec ? sec.nombre : 'campo';
      const base = nombreArchivo(`${finca}_${ds.nombre}_${ds.tipo === 'indice' ? ds.fecha : 'CEM'}_${ambTxt}`);
      const titulo = `${ds.nombre}${ds.titulo ? ' · ' + ds.titulo : ''}`, sub = `${finca} · ${sec ? sec.nombre : 'Todo el campo'}${ds.tipo === 'indice' ? ' · imagen del ' + ds.fecha : ''}${ds.unidad ? ' · ' + ds.unidad : ''}`;
      const secsLL = (sec ? [sec] : P.sectores.filter(s => s.geom)).map(s => ({ nombre: s.nombre, anillos: Geo.anillos(s.geom) }));
      if (t.formatos.tif) archivos.push({ name: base + '.tif', data: geotiff(r, { epsg: ds.epsg, descripcion: `${titulo} · ${sub}` }) });
      if (t.formatos.png) archivos.push({ name: base + '.png', data: await aPNG(lamina(ds, r, rango, secsLL.map(s => ({ nombre: s.nombre, anillos: s.anillos.map(ring => ring.map(([lo, la]) => pr.fwd(lo, la))) })), titulo, sub)) });
      if (t.formatos.kmz) {
        const ll = reproyectarLonLat(r, (x, y) => pr.inv(x, y), (lo, la) => pr.fwd(lo, la), { factor: Math.max(3, Math.min(20, Math.ceil(1200 / Math.max(r.w, r.h)))) }), cv = lienzo(ll.w, ll.h), c2 = cv.getContext('2d'), id = c2.createImageData(ll.w, ll.h);
        id.data.set(colorear(ll.data, rango, colorDe(ds.rampa))); c2.putImageData(id, 0, 0);
        const doc = kml({ nombre: titulo, descripcion: sub, bbox: ll.bbox, imagen: 'mapa.png', leyenda: 'leyenda.png', sectores: secsLL });
        const enc = new TextEncoder();
        archivos.push({ name: base + '.kmz', data: X.zip([{ name: 'doc.kml', data: enc.encode(doc) }, { name: 'mapa.png', data: await aPNG(cv) }, { name: 'leyenda.png', data: await aPNG(leyenda(ds, rango, 280)) }]) });
      }
      if (t.formatos.csv) archivos.push({ name: base + '.csv', data: new TextEncoder().encode('\uFEFF' + filasCSV(ds.pix, ds.vals, sel, ds.sids.map(id => (P.sectores.find(s => s.id === id) || {}).nombre || id), (x, y) => pr.inv(x, y), ds.nombre + (ds.unidad ? ` (${ds.unidad})` : ''))) });
    }
    if (!archivos.length) return 0;
    const MIME = { tif: 'image/tiff', png: 'image/png', kmz: 'application/vnd.google-earth.kmz', csv: 'text/csv;charset=utf-8' };
    if (archivos.length === 1) { const f = archivos[0]; IO.download(f.name, new Blob([f.data], { type: MIME[f.name.split('.').pop()] || 'application/octet-stream' })); }
    else IO.download(nombreArchivo(`Cartografia_${finca}_${new Date().toISOString().slice(0, 10)}`) + '.zip', new Blob([X.zip(archivos)], { type: 'application/zip' }));
    if (A.bitacora) A.bitacora('Mapa', `Descargó cartografía: ${claves.length} capa(s), ${fmts.join(', ').toUpperCase()}`);
    return archivos.length;
  }

  /* ---------- Enganche: «Satélite e índices» y «Suelo · CEM y zonas» (al final de la vista) ---------- */
  ['satelite', 'suelo'].forEach(v => {
    const V = A.vistas && A.vistas[v]; if (!V || V._carto248) return; V._carto248 = true;
    const r0 = V.render;
    V.render = function (el) {
      const r = r0.apply(this, arguments);
      try {
        const host = el || $('#view');
        const poner = () => { if (!host || host.querySelector('#card-cartografia') || A.vista !== v) return; host.insertAdjacentHTML('beforeend', html()); pintar(host); };
        if (r && typeof r.then === 'function') r.then(poner, () => { }); else poner();
      } catch (e) { console.error('cartografia v2.48', e); }
      return r;
    };
  });
  A.cartografia248 = { pintar, descargar, descriptor };
})(typeof window !== 'undefined' ? window : globalThis);
