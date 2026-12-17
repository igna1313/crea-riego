/* Water Budget · Mapa (Leaflet + Geoman), Sentinel-2 (STAC + COG) y utilidades geoespaciales */
(function (root) {
  'use strict';
  const LIB = {
    leafletJS: 'vendor/leaflet/leaflet.js',
    leafletCSS: 'vendor/leaflet/leaflet.css',
    pmJS: 'vendor/geoman/leaflet-geoman.min.js',
    pmCSS: 'vendor/geoman/leaflet-geoman.css'
  };
  // Nombres de los archivos de cada banda en cada catálogo
  const BANDAS_ES = { B02: 'blue', B03: 'green', B04: 'red', B05: 'rededge1', B06: 'rededge2', B07: 'rededge3', B08: 'nir', B8A: 'nir08', B11: 'swir16', B12: 'swir22', SCL: 'scl' };
  const BANDAS_PC = { B02: 'B02', B03: 'B03', B04: 'B04', B05: 'B05', B06: 'B06', B07: 'B07', B08: 'B08', B8A: 'B8A', B11: 'B11', B12: 'B12', SCL: 'SCL' };
  const STAC = {
    'earth-search': { url: 'https://earth-search.aws.element84.com/v1/search', col: 'sentinel-2-l2a', bandas: BANDAS_ES, red: 'red', nir: 'nir', scl: 'scl', nombre: 'Element 84 Earth Search (AWS)' },
    'planetary': { url: 'https://planetarycomputer.microsoft.com/api/stac/v1/search', col: 'sentinel-2-l2a', bandas: BANDAS_PC, red: 'B04', nir: 'B08', scl: 'SCL', token: 'https://planetarycomputer.microsoft.com/api/sas/v1/token/sentinel-2-l2a', nombre: 'Microsoft Planetary Computer' },
    // v2.43: catálogo oficial de Copernicus (STAC público); los píxeles se leen con la API Process de Sentinel Hub (js/cdse.js)
    'cdse': { url: 'https://stac.dataspace.copernicus.eu/v1/search', col: 'sentinel-2-l2a', bandas: {}, red: 'B04', nir: 'B08', scl: 'SCL', nombre: 'Copernicus Data Space Ecosystem (oficial, directo)', cdse: true }
  };

  /* ---------- Geometría ---------- */
  const R_T = 6378137;
  /** Área geodésica de un polígono GeoJSON (ha) */
  function areaHa(geom) {
    if (!geom) return 0;
    const polys = geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates];
    let tot = 0;
    polys.forEach(p => p.forEach((ring, ri) => {
      let a = 0; const rad = Math.PI / 180;
      for (let i = 0; i < ring.length - 1; i++) { const [l1, f1] = ring[i], [l2, f2] = ring[i + 1]; a += (l2 - l1) * rad * (2 + Math.sin(f1 * rad) + Math.sin(f2 * rad)); }
      a = Math.abs(a * R_T * R_T / 2); tot += ri === 0 ? a : -a;
    }));
    return tot / 10000;
  }
  function anillos(geom) { if (!geom) return []; return geom.type === 'MultiPolygon' ? geom.coordinates.map(p => p[0]) : [geom.coordinates[0]]; }
  function dentro(x, y, ring) {
    let ins = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins; }
    return ins;
  }
  function dentroGeom(x, y, rings) { return rings.some(r => dentro(x, y, r)); }
  function bboxGeoms(geoms) { let a = [Infinity, Infinity, -Infinity, -Infinity]; geoms.forEach(g => anillos(g).forEach(r => r.forEach(([x, y]) => { a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; }))); return a; }
  function centroide(geom) { const r = anillos(geom)[0] || []; let x = 0, y = 0; r.forEach(p => { x += p[0]; y += p[1]; }); return r.length ? [x / r.length, y / r.length] : null; }

  /* ---------- Proyecciones ---------- */
  async function ensureProj4() { if (!root.proj4) await IO.loadScript(IO.CDN.proj4); }
  function defEPSG(code) {
    code = +code; const key = 'EPSG:' + code;
    if (root.proj4.defs(key)) return key;
    if (code >= 32601 && code <= 32660) root.proj4.defs(key, `+proj=utm +zone=${code - 32600} +datum=WGS84 +units=m +no_defs`);
    else if (code >= 32701 && code <= 32760) root.proj4.defs(key, `+proj=utm +zone=${code - 32700} +south +datum=WGS84 +units=m +no_defs`);
    else if (code >= 24877 && code <= 24879) root.proj4.defs(key, `+proj=utm +zone=${code - 24860} +south +ellps=intl +towgs84=-288,175,-376,0,0,0,0 +units=m +no_defs`); // PSAD56 (Chile)
    else if (code >= 5361 && code <= 5362) root.proj4.defs(key, `+proj=utm +zone=${code === 5361 ? 19 : 18} +south +ellps=GRS80 +units=m +no_defs`); // SIRGAS-Chile
    return key;
  }
  function epsgUTM(lon, lat) { const z = Math.floor((lon + 180) / 6) + 1; return (lat < 0 ? 32700 : 32600) + z; }
  function projector(epsg) {
    if (+epsg === 4326 || !epsg) return { fwd: (lon, lat) => [lon, lat], inv: (x, y) => [x, y], geografico: true };
    const k = defEPSG(epsg); const p = root.proj4('EPSG:4326', k);
    return { fwd: (lon, lat) => p.forward([lon, lat]), inv: (x, y) => p.inverse([x, y]) };
  }

  /* ---------- Mapa ---------- */
  let map = null, capas = {}, cb = {};
  async function ensureLeaflet() {
    IO.loadCSS(LIB.leafletCSS); IO.loadCSS(LIB.pmCSS);
    if (!root.L) await IO.loadScript(LIB.leafletJS);
    if (!root.L.PM) await IO.loadScript(LIB.pmJS);
  }
  async function initMap(div, centro, callbacks) {
    cb = callbacks || {};
    await ensureLeaflet();
    if (map) { div.appendChild(map.getContainer()); setTimeout(() => map.invalidateSize(), 50); return map; }
    const cont = document.createElement('div'); cont.className = 'map-inner'; div.appendChild(cont);
    map = L.map(cont, { zoomControl: true, preferCanvas: true }).setView([centro.lat, centro.lon], 15);
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics' });
    const etiquetas = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, opacity: 0.85 });
    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
    sat.addTo(map); etiquetas.addTo(map);
    map.createPane('etqPane').style.zIndex = 590; map.getPane('etqPane').style.pointerEvents = 'none'; // etiquetas de sector por debajo de los pines (markerPane = 600)
    const zc = () => cont.classList.toggle('zoom-bajo', map.getZoom() < ZOOM_NOMBRES); map.on('zoomend', zc); zc();
    let avisado = false;
    sat.on('tileerror', () => { if (avisado) return; avisado = true; const d = L.DomUtil.create('div', 'map-aviso', cont); d.textContent = 'No se pudieron cargar las imágenes satelitales (revisa tu conexión). Los polígonos y capas siguen funcionando.'; setTimeout(() => d.remove(), 9000); });
    capas.base = { 'Satélite': sat, 'Mapa calles': osm };
    capas.sectores = L.featureGroup().addTo(map);
    capas.ndvi = L.layerGroup(); capas.clusters = L.layerGroup(); capas.cem = L.layerGroup(); capas.zonas = L.layerGroup();
    capas.etiquetas = L.layerGroup(); capas.bordes = L.layerGroup(); capas.sindato = L.layerGroup();
    // Puntos de muestreo y de referencia (calicatas): capas que el usuario puede ocultar; el estado se recuerda mientras la app está abierta
    const tmp = (root.APP && root.APP.temp) || {}; capas.muestreo = L.layerGroup(); capas.refs = L.layerGroup();
    if (tmp.verPM !== false) capas.muestreo.addTo(map); if (tmp.verRef !== false) capas.refs.addTo(map);
    map.on('overlayadd overlayremove', e => { const T = (root.APP && root.APP.temp); if (!T) return; if (e.layer === capas.muestreo) T.verPM = e.type === 'overlayadd'; if (e.layer === capas.refs) T.verRef = e.type === 'overlayadd'; });
    capas.control = L.control.layers(capas.base, { 'Etiquetas': etiquetas, 'Sectores': capas.sectores, 'Índice (píxeles)': capas.ndvi, 'Clusters de vigor': capas.clusters, 'CEM suelo': capas.cem, 'Zonas de manejo': capas.zonas, 'Sin dato (rayado gris)': capas.sindato, 'Puntos de muestreo': capas.muestreo, 'Puntos de referencia (calicatas)': capas.refs }, { collapsed: true }).addTo(map);
    L.control.scale({ imperial: false }).addTo(map);
    try { map.pm.setLang('es'); } catch (e) { }
    map.pm.addControls({ position: 'topleft', drawMarker: false, drawCircleMarker: false, drawPolyline: false, drawCircle: false, drawText: false, drawRectangle: true, drawPolygon: true, editMode: true, dragMode: false, cutPolygon: false, removalMode: true, rotateMode: false });
    map.pm.setGlobalOptions({ snappable: true, snapDistance: 15, allowSelfIntersection: false, pathOptions: { color: '#FFD166', weight: 3 } });
    map.on('pm:create', e => { const gj = e.layer.toGeoJSON().geometry; map.removeLayer(e.layer); cb.onCreate && cb.onCreate(gj); });
    return map;
  }
  function colorVariedad(v) { const C = { 'Chardonnay': '#FFD166', 'Pinot Noir': '#C77DFF', 'Malbec': '#FF7B9C', 'Cabernet Sauvignon': '#FF9F1C', 'Syrah': '#E76F51', 'Carménère': '#F28482', 'Sauvignon Blanc': '#B5E48C', 'Merlot': '#9D4EDD' }; return C[v] || '#5EEAD4'; }
  /** true mientras se dibuja, edita o borra con Geoman (el clic en un polígono no abre el panel del sector) */
  function pmActivo() { const pm = map && map.pm; return !!(pm && ((pm.globalDrawModeEnabled && pm.globalDrawModeEnabled()) || (pm.globalEditModeEnabled && pm.globalEditModeEnabled()) || (pm.globalRemovalModeEnabled && pm.globalRemovalModeEnabled()))); }
  function dibujarSectores(sectores, opts) {
    if (!map) return; opts = opts || {};
    capas.sectores.clearLayers();
    sectores.forEach(s => {
      if (!s.geom) return;
      const lyr = L.geoJSON({ type: 'Feature', geometry: s.geom }, { style: { color: colorVariedad(s.variedad), weight: 2.5, fillOpacity: opts.relleno ?? 0.12 } });
      lyr.eachLayer(l => {
        l.bindTooltip(`<b>${esc(s.nombre)}</b><br>${esc(s.variedad || '')} · ${(+s.areaHa || 0).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha`, { sticky: true });
        l.on('pm:edit', () => { cb.onEdit && cb.onEdit(s.id, l.toGeoJSON().geometry); });
        l.on('pm:remove', () => { cb.onRemove && cb.onRemove(s.id); });
        l._sid = s.id; l.on('contextmenu', e => { if (pmActivo()) return; if (root.L && e) L.DomEvent.stop(e); cb.onMenu && cb.onMenu(s.id, e); });
        l.on('click', e => { if (!cb.onClick || pmActivo()) return; if (root.L && e) L.DomEvent.stopPropagation(e); cb.onClick(s.id, e); });
        capas.sectores.addLayer(l);
      });
    });
  }
  /** v2.20: activa la edición de vértices solo del sector indicado (devuelve cuántas capas se pusieron en edición) */
  function editarSector(id) { if (!map) return 0; let n = 0; capas.sectores.eachLayer(l => { if (l._sid === id && l.pm) { l.pm.enable({ allowSelfIntersection: false, snappable: true }); n++; } }); return n; }
  function terminarEdicion() { if (!map) return; capas.sectores.eachLayer(l => { if (l.pm && l.pm.enabled && l.pm.enabled()) l.pm.disable(); }); }
  function encuadrar(sectores) { if (!map) return; const g = capas.sectores; if (g.getLayers().length) map.fitBounds(g.getBounds().pad(0.15)); }
  function irA(lat, lon, z) { if (map) map.setView([lat, lon], z || 16); }
  function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  /** Capa de píxeles (NDVI o clusters). pix: [{x,y,v,c}] en CRS epsg, res en m */
  async function capaPixeles(nombre, pix, epsg, res, colorFn, mostrar) {
    if (!map) return; await ensureProj4();
    const pr = projector(epsg), h = res / 2, lyr = capas[nombre]; lyr.clearLayers();
    const rend = L.canvas({ padding: 0.2 });
    pix.forEach(p => {
      const c = [[p.x - h, p.y - h], [p.x + h, p.y - h], [p.x + h, p.y + h], [p.x - h, p.y + h]].map(([x, y]) => { const [lo, la] = pr.inv(x, y); return [la, lo]; });
      L.polygon(c, { renderer: rend, stroke: false, fillColor: colorFn(p), fillOpacity: 0.85, interactive: false }).addTo(lyr);
    });
    if (mostrar) { Object.keys(capas).forEach(k => { if (['ndvi', 'clusters', 'zonas'].includes(k) && k !== nombre) map.removeLayer(capas[k]); }); lyr.addTo(map); capas.sectores.bringToFront && capas.sectores.bringToFront(); }
  }
  /** Capa de imágenes ya dibujadas (zonas suaves): imgs = [{url, bounds:[[sur, oeste], [norte, este]]}]. excl: oculta las otras capas de ráster */
  function capaImagenes(nombre, imgs, mostrar, excl, z) {
    if (!map) return; const lyr = capas[nombre]; lyr.clearLayers();
    (imgs || []).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 1, interactive: false, className: 'img-zonas', zIndex: z ?? -2 }).addTo(lyr));
    if (mostrar) { if (excl) Object.keys(capas).forEach(k => { if (['ndvi', 'clusters', 'zonas'].includes(k) && k !== nombre) map.removeLayer(capas[k]); }); lyr.addTo(map); } else map.removeLayer(lyr);
  }
  /* ---------- Zonas sin dato (v2.36) ----------
   * Celdas de 10 m dentro del sector que el mapa guardado no tiene (nube, sombra, borde de escena o del barrido de la órbita). El margen interior (m.margen)
   * no cuenta como «sin dato»: esos píxeles se excluyeron a propósito. Función pura salvo por el proyector (necesita proj4). */
  function celdasSinDato(m, sectores) {
    const out = { porSector: {}, total: 0, sin: 0 }; if (!m || !m.pix || !m.pix.length) return out;
    const pr = projector(m.epsg), res = m.res || 10, h = res / 2, E = root.Engine, key = (x, y) => Math.round((x - h) / res) + '_' + Math.round((y - h) / res), con = {};
    m.pix.forEach(p => { const sid = m.sids[p[4]]; (con[sid] = con[sid] || new Set()).add(key(p[0], p[1])); });
    (sectores || []).forEach(sc => {
      const set = con[sc.id]; if (!set || !sc.geom) return;
      const rings = anillos(sc.geom).map(r => r.map(([lo, la]) => pr.fwd(lo, la))), bb = bbDeAnillos(rings), B = (m.margen && m.margen[sc.id]) || 0, celdas = []; let total = 0;
      for (let y = Math.floor(bb[1] / res) * res + h; y <= bb[3]; y += res) for (let x = Math.floor(bb[0] / res) * res + h; x <= bb[2]; x += res) {
        if (!dentroGeom(x, y, rings)) continue; if (B > 0 && E && E.distBorde(x, y, rings) < B) continue;
        total++; if (!set.has(key(x, y))) celdas.push([x, y]);
      }
      out.porSector[sc.id] = { celdas, total, sin: celdas.length }; out.total += total; out.sin += celdas.length;
    });
    return out;
  }
  let hatchListo = false;
  function ensureRayado() {
    if (hatchListo || typeof document === 'undefined' || document.getElementById('crea-defs')) { hatchListo = true; return; }
    const d = document.createElement('div'); d.innerHTML = '<svg id="crea-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="crea-rayado" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)"><rect width="7" height="7" fill="#e5e7eb" fill-opacity="0.55"/><line x1="0" y1="0" x2="0" y2="7" stroke="#6b7280" stroke-width="2.4"/></pattern></defs></svg>';
    document.body.appendChild(d.firstChild); hatchListo = true;
  }
  /** Dibuja en `grupo` (L.layerGroup) un polígono con rayado gris por sector sobre las celdas sin dato (celdas contiguas de una fila se unen). Devuelve {sin, total} */
  function dibujarSinDato(grupo, m, sectores) {
    grupo.clearLayers(); if (!root.L || !m) return { sin: 0, total: 0 };
    ensureRayado(); const r = celdasSinDato(m, sectores), pr = projector(m.epsg), res = m.res || 10, h = res / 2, rend = L.svg({ padding: 0.3 });
    Object.keys(r.porSector).forEach(sid => {
      const celdas = r.porSector[sid].celdas; if (!celdas.length) return;
      const filas = new Map(); celdas.forEach(([x, y]) => { const k = y; if (!filas.has(k)) filas.set(k, []); filas.get(k).push(x); });
      const anil = [];
      filas.forEach((xs, y) => { xs.sort((a, b) => a - b); let i = 0; while (i < xs.length) { let j = i; while (j + 1 < xs.length && Math.abs(xs[j + 1] - xs[j] - res) < 1e-6) j++; const a = xs[i] - h - 0.3, b = xs[j] + h + 0.3, e = h + 0.3; anil.push([[a, y - e], [b, y - e], [b, y + e], [a, y + e]].map(([X, Y]) => { const [lo, la] = pr.inv(X, Y); return [la, lo]; })); i = j + 1; } });
      L.polygon(anil, { renderer: rend, className: 'sin-dato', stroke: false, smoothFactor: 0, noClip: true, fillColor: '#9ca3af', fillOpacity: 0.7, fillRule: 'nonzero', interactive: false }).addTo(grupo);
    });
    return { sin: r.sin, total: r.total };
  }
  /** Capa «Sin dato» del mapa principal: m = mapa guardado de la fecha mostrada (o null para quitarla). Devuelve el número de celdas sin dato */
  function capaSinDato(m, sectores) {
    if (!map || !capas.sindato) return 0; const lyr = capas.sindato;
    if (!m) { lyr.clearLayers(); map.removeLayer(lyr); return 0; }
    let r; try { r = dibujarSinDato(lyr, m, sectores); } catch (e) { console.warn('sin dato', e); lyr.clearLayers(); return 0; }
    if (r.sin && map.hasLayer(capas.sectores)) lyr.addTo(map); if (capas.sectores.bringToFront) capas.sectores.bringToFront();
    if (!r.sin) map.removeLayer(lyr); return r.sin;
  }
  /** Líneas finas sobre bordes de píxel (contornos de zonas): segs = [[x1, y1, x2, y2]] en el CRS epsg */
  async function capaLineas(nombre, segs, epsg, mostrar) {
    if (!map) return; await ensureProj4();
    const pr = projector(epsg), lyr = capas[nombre]; lyr.clearLayers();
    const memo = new Map(), ll = (x, y) => { const k = x + ',' + y; let v = memo.get(k); if (!v) { const [lo, la] = pr.inv(x, y); v = [la, lo]; memo.set(k, v); } return v; };
    if (segs && segs.length) L.polyline(segs.map(q => [ll(q[0], q[1]), ll(q[2], q[3])]), { renderer: L.canvas({ padding: 0.2 }), color: '#12302A', weight: 1.1, opacity: 0.8, interactive: false, noClip: true }).addTo(lyr);
    if (mostrar) lyr.addTo(map); else map.removeLayer(lyr);
  }
  function capaPuntos(nombre, pts, colorFn, mostrar) {
    if (!map) return; const lyr = capas[nombre]; lyr.clearLayers();
    const rend = L.canvas();
    pts.forEach(p => L.circleMarker([p.lat, p.lon], { renderer: rend, radius: 5, weight: 1, color: '#fff', fillColor: colorFn(p), fillOpacity: 0.95 }).bindTooltip(String(p.v)).addTo(lyr));
    if (mostrar) lyr.addTo(map);
  }
  /** Etiquetas fijas en el centro de cada sector: items [{lat, lon, html}] (html ya escapado) */
  function etiquetasSectores(items, mostrar) {
    if (!map) return; const lyr = capas.etiquetas; lyr.clearLayers();
    (items || []).forEach(it => L.marker([it.lat, it.lon], { interactive: false, keyboard: false, pane: 'etqPane', icon: L.divIcon({ className: 'etq-sector' + (it.clase ? ' ' + it.clase : ''), html: '<div class="etq-in">' + it.html + '</div>', iconSize: [0, 0] }) }).addTo(lyr));
    if (mostrar && items && items.length) { lyr.addTo(map); ordenarEtiquetas(); } else map.removeLayer(lyr);
    if (!map._etqZoom) { map._etqZoom = true; map.on('zoomend moveend', ordenarEtiquetas); }
  }
  const ZOOM_NOMBRES = 17; // bajo este zoom solo se ve el pin de las calicatas, sin su nombre
  /** Oculta las etiquetas que se montan sobre otras (vuelven a aparecer al acercar el mapa) */
  function ordenarEtiquetas() {
    if (!map || !map.hasLayer(capas.etiquetas)) return;
    const vis = [], pines = [];
    [capas.muestreo, capas.refs].forEach(g => g && map.hasLayer(g) && g.eachLayer(mk => { const el = mk.getElement && mk.getElement(); if (el) pines.push(el.getBoundingClientRect()); }));
    const choca = (r, q) => r.left < q.right + 2 && r.right > q.left - 2 && r.top < q.bottom + 2 && r.bottom > q.top - 2;
    capas.etiquetas.eachLayer(mk => {
      const el = mk.getElement && mk.getElement(), inn = el && el.firstChild; if (!inn) return;
      inn.style.visibility = 'visible';
      const r = inn.getBoundingClientRect();
      // las etiquetas de zona (pequeñas) también ceden ante los pines; las de sector quedan debajo de ellos
      if (vis.some(q => choca(r, q)) || (el.classList.contains('etq-zona') && pines.some(q => choca(r, q)))) inn.style.visibility = 'hidden'; else vis.push(r);
    });
  }
  /** Relleno de los polígonos de sector (0 = solo borde, para ver la capa de abajo) */
  function rellenoSectores(op) { if (!map) return; capas.sectores.eachLayer(l => l.setStyle && l.setStyle({ fillOpacity: op })); }
  function mostrarCapa(nombre, on) { if (!map || !capas[nombre]) return; if (on) capas[nombre].addTo(map); else map.removeLayer(capas[nombre]); }

  /* ---------- Búsqueda de lugares ---------- */
  async function buscarLugar(q) {
    const m = q.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)$/);
    if (m) return [{ nombre: 'Coordenadas', lat: +m[1].replace(',', '.'), lon: +m[2].replace(',', '.') }];
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=es&q=' + encodeURIComponent(q));
    if (!r.ok) throw new Error('Búsqueda no disponible');
    return (await r.json()).map(x => ({ nombre: x.display_name, lat: +x.lat, lon: +x.lon }));
  }

  /* ---------- KML / GeoJSON ---------- */
  function leerPoligonos(texto, nombreArchivo) {
    const out = [];
    if (/\.kml$/i.test(nombreArchivo) || /<kml/i.test(texto)) {
      const doc = new DOMParser().parseFromString(texto, 'text/xml');
      [...doc.getElementsByTagName('Placemark')].forEach((pm, i) => {
        const nm = (pm.getElementsByTagName('name')[0] || {}).textContent || 'Sector ' + (i + 1);
        [...pm.getElementsByTagName('Polygon')].forEach(pg => {
          const ob = pg.getElementsByTagName('outerBoundaryIs')[0] || pg;
          const co = (ob.getElementsByTagName('coordinates')[0] || {}).textContent || '';
          const ring = co.trim().split(/\s+/).map(t => t.split(',').map(Number)).filter(p => p.length >= 2 && isFinite(p[0])).map(p => [p[0], p[1]]);
          if (ring.length >= 3) { if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]); out.push({ nombre: nm.trim(), geom: { type: 'Polygon', coordinates: [ring] } }); }
        });
      });
      return out;
    }
    const gj = JSON.parse(texto);
    const feats = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [{ geometry: gj, properties: {} }];
    feats.forEach((f, i) => {
      const g = f.geometry; if (!g) return; const pr = f.properties || {};
      const nm = pr.nombre || pr.name || pr.NOMBRE || pr.sector || pr.Sector || ('Sector ' + (i + 1));
      if (g.type === 'Polygon') out.push({ nombre: String(nm), geom: { type: 'Polygon', coordinates: [g.coordinates[0]] }, props: pr });
      if (g.type === 'MultiPolygon') g.coordinates.forEach((c, j) => out.push({ nombre: String(nm) + (g.coordinates.length > 1 ? '-' + (j + 1) : ''), geom: { type: 'Polygon', coordinates: [c[0]] }, props: pr }));
    });
    return out;
  }

  /* ---------- Sentinel-2 ---------- */
  function geomCampo(sectores) {
    const b = bboxGeoms(sectores.filter(s => s.geom).map(s => s.geom));
    return { type: 'Polygon', coordinates: [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]]] };
  }
  /** ¿La caja bb [x0,y0,x1,y1] (lon/lat) queda cubierta por la unión de las cajas? (5 puntos de muestra: esquinas y centro) */
  function cubreUnion(cajas, bb) {
    const pts = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[0], bb[3]], [bb[2], bb[3]], [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]];
    return pts.every(([x, y]) => cajas.some(c => c && c[0] <= x && c[1] <= y && c[2] >= x && c[3] >= y));
  }
  /** opts.incluirNoVerificadas: conserva las escenas de una copia (AWS / Planetary) cuyo producto no está en el catálogo oficial de Copernicus (por defecto se omiten) */
  async function buscarEscenas(sectores, desde, hasta, nubes, prov, opts) {
    opts = opts || {}; const S = STAC[prov] || STAC['earth-search']; prov = STAC[prov] ? prov : 'earth-search';
    if (S.cdse && !root.Cdse) throw new Error('Falta el módulo de Copernicus');
    const area = geomCampo(sectores);
    const body = { collections: [S.col], intersects: area, datetime: `${desde}T00:00:00Z/${hasta}T23:59:59Z`, limit: 200, query: { 'eo:cloud_cover': { lt: nubes } }, sortby: [{ field: 'properties.datetime', direction: 'desc' }] };
    let r = await fetch(S.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { delete body.sortby; r = await fetch(S.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    if (!r.ok) throw new Error('El catálogo Sentinel-2 respondió ' + r.status);
    const js = await r.json();
    // v2.21: un historial largo trae más de `limit` escenas: se siguen las páginas del catálogo (enlace «next»), hasta 15
    for (let pag = 0; pag < 15 && (js.features || []).length && js.features.length >= 200 * (pag + 1); pag++) {
      const nx = (js.links || []).find(l => l.rel === 'next'); if (!nx) break;
      try {
        const r2 = nx.method === 'POST' ? await fetch(nx.href || S.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nx.merge ? Object.assign({}, body, nx.body) : (nx.body || body)) }) : await fetch(nx.href);
        if (!r2.ok) break; const j2 = await r2.json(); js.features = js.features.concat(j2.features || []); js.links = j2.links; if (!(j2.features || []).length) break;
      } catch (e) { break; }
    }
    const bb = bboxGeoms([area]);
    const porFecha = new Map();
    // v2.43: cada escena de una copia (AWS / Planetary) se verifica contra el catálogo oficial de Copernicus (mismo producto ESA); null = el catálogo oficial no respondió
    let omitidas = 0;
    const idsOf = !S.cdse && root.Cdse ? await root.Cdse.idsOficiales(area, desde, hasta) : undefined;
    (js.features || []).forEach(f => {
      const p = f.properties, fecha = (p.datetime || '').slice(0, 10);
      if (S.cdse) { const it = root.Cdse.itemAEscena(f, bb); if (!it.epsg) return; if (!porFecha.has(fecha)) porFecha.set(fecha, []); porFecha.get(fecha).push(it); return; }
      const epsg = p['proj:epsg'] || (p['proj:code'] ? +String(p['proj:code']).split(':')[1] : null) || (f.assets[S.red] && (f.assets[S.red]['proj:epsg'] || (f.assets[S.red]['proj:code'] ? +String(f.assets[S.red]['proj:code']).split(':')[1] : null)));
      const cubre = f.bbox ? (f.bbox[0] <= bb[0] && f.bbox[1] <= bb[1] && f.bbox[2] >= bb[2] && f.bbox[3] >= bb[3]) : true;
      const it = { id: f.id, fecha, nubes: p['eo:cloud_cover'], epsg, cubre, baseline: p['s2:processing_baseline'], offsetAplicado: p['earthsearch:boa_offset_applied'] === true, tile: p['s2:mgrs_tile'] || p['mgrs:utm_zone'] + (p['mgrs:latitude_band'] || '') + (p['mgrs:grid_square'] || ''), proveedor: prov, assets: {} };
      Object.entries(S.bandas).forEach(([b, k]) => { if (f.assets[k]) it.assets[b] = { href: f.assets[k].href, 'raster:bands': f.assets[k]['raster:bands'] }; });
      it.assets.red = it.assets.B04; it.assets.nir = it.assets.B08; it.assets.scl = it.assets.SCL;
      it.bbox = f.bbox || null; it.sinDatoPct = p['s2:nodata_pixel_percentage'];
      if (idsOf !== undefined) { it.oficial = root.Cdse.verificarCopia(p['s2:product_uri'], p['s2:processing_baseline'], idsOf); if (it.oficial.verificado === false && !opts.incluirNoVerificadas) { omitidas++; return; } }
      if (!porFecha.has(fecha)) porFecha.set(fecha, []); porFecha.get(fecha).push(it);
    });
    // v2.36: todas las escenas de la misma fecha (tiles vecinos o solapados) se combinan: la principal es la que cubre todo el campo (o la de menos nubes) y el resto va en .mosaico
    const salida = [];
    porFecha.forEach(lista => {
      lista.sort((a, b) => (b.cubre ? 1 : 0) - (a.cubre ? 1 : 0) || (a.sinDatoPct || 0) - (b.sinDatoPct || 0) || a.nubes - b.nubes);
      const pri = lista[0], otras = lista.slice(1).filter(o => o.epsg && o.id !== pri.id && !(o.tile && o.tile === pri.tile));
      if (otras.length) {
        pri.mosaico = otras; pri.mosaico.forEach(o => { delete o.mosaico; });
        if (!pri.cubre) pri.cubre = cubreUnion(lista.map(o => o.bbox), bb);   // el campo puede quedar repartido entre varias escenas
      }
      salida.push(pri);
    });
    salida.sort((a, b) => b.fecha.localeCompare(a.fecha)); salida.omitidas = omitidas; salida.proveedor = prov;
    return salida;
  }
  let pcToken = null, pcTokenT = 0;
  async function firmar(href, prov) {
    if (prov !== 'planetary') return href;
    if (!pcToken || Date.now() - pcTokenT > 30 * 60000) { const r = await fetch(STAC.planetary.token); pcToken = (await r.json()).token; pcTokenT = Date.now(); }
    return href + (href.includes('?') ? '&' : '?') + pcToken;
  }
  /**
   * Reflectancia = DN · escala + desplazamiento.
   * Desde la línea base 04.00 (ene-2022) ESA suma 1000 a los DN (BOA_ADD_OFFSET = −1000 → −0,1).
   * Earth Search ya resta ese desplazamiento en sus COG (earthsearch:boa_offset_applied = true) aunque
   * sus metadatos sigan indicando offset −0,1; Planetary Computer entrega los DN originales.
   */
  function escalaBanda(asset, baseline, offsetAplicado) {
    const rb = asset && asset['raster:bands'] && asset['raster:bands'][0];
    const scale = (rb && rb.scale) || 0.0001;
    if (offsetAplicado) return { scale, offset: 0 };
    if (rb && rb.offset != null) return { scale, offset: rb.offset };
    return { scale, offset: parseFloat(baseline || '0') >= 4 ? -0.1 : 0 };
  }
  async function leerVentana(href, bbox) { // bbox en CRS de la imagen
    const tiff = await GeoTIFF.fromUrl(href, { allowFullFile: false });
    const img = await tiff.getImage();
    const [ox, oy] = img.getOrigin(), [rx, ry] = img.getResolution();
    const W = img.getWidth(), H = img.getHeight();
    const x0 = Math.max(0, Math.floor((bbox[0] - ox) / rx)), x1 = Math.min(W, Math.ceil((bbox[2] - ox) / rx));
    const y0 = Math.max(0, Math.floor((bbox[3] - oy) / ry)), y1 = Math.min(H, Math.ceil((bbox[1] - oy) / ry));
    if (x1 <= x0 || y1 <= y0) { const er = new Error('El campo queda fuera de la imagen'); er.fuera = true; throw er; }
    const data = await img.readRasters({ window: [x0, y0, x1, y1], samples: [0], interleave: true });
    return { data, x0, y0, w: x1 - x0, h: y1 - y0, ox, oy, rx, ry };
  }
  /** Valor de una banda (leída con leerVentana) en la coordenada x, y del CRS de la imagen */
  function muestra(v, x, y) {
    const i = Math.floor((x - v.ox) / v.rx) - v.x0, j = Math.floor((y - v.oy) / v.ry) - v.y0;
    return (i >= 0 && j >= 0 && i < v.w && j < v.h) ? v.data[j * v.w + i] : null;
  }
  /* ---------- Máscara de nubes (v2.36.1) ----------
   * Por defecto solo se descartan los píxeles que la capa SCL marca como: 0 sin dato, 1 saturado, 3 sombra de nube, 8 nube media, 9 nube alta y 10 cirros.
   * NO se descartan 7 (sin clasificar) ni 2 (área oscura) salvo opción (sin7 / sin2), ni 11 (nieve) salvo opción (nieve): en el Limarí son techos, paneles solares,
   * suelo claro y sombras de relieve mal clasificados, no nubes. La SCL (20 m) se lleva a 10 m por vecino más cercano (cada píxel de 10 m hereda la clase del
   * píxel de 20 m que lo contiene) y la dilatación opcional (0 por defecto, hasta 2) se cuenta en píxeles de 10 m, no de 20 m.
   * `op` puede ser un número (dilatación) o {dilatar, sin7, sin2, nieve, testRefl}. */
  const SCL_BASE = [0, 1, 3, 8, 9, 10], REFL_NUBE = 0.2;
  const opMascara = op => { const o = op && typeof op === 'object' ? op : { dilatar: op }; const d = SCL_BASE.slice(); if (o.sin7) d.push(7); if (o.sin2) d.push(2); if (o.nieve) d.push(11);
    return { dilatar: Math.max(0, Math.min(2, Math.round(+o.dilatar || 0))), descarte: d, testRefl: !!o.testRefl }; };
  /** Clase de cada punto según la SCL llevada a 10 m (vecino más cercano): función (x, y) → 0 válido, 1 nube/sombra (con la dilatación), 2 sin dato (fuera de la ventana o SCL 0) */
  function claseSCL(scl, op) {
    const o = opMascara(op), f = Math.max(1, Math.round(Math.abs(scl.rx) / RES)), W = scl.w * f, H = scl.h * f, rx = scl.rx / f, ry = scl.ry / f, m = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) { const fila = Math.floor(j / f) * scl.w; for (let i = 0; i < W; i++) m[j * W + i] = o.descarte.includes(scl.data[fila + Math.floor(i / f)]) ? 1 : 0; }
    const d = root.Engine.dilatarMascara(m, W, H, o.dilatar);
    return (x, y) => { const i = Math.floor((x - scl.ox) / rx) - scl.x0 * f, j = Math.floor((y - scl.oy) / ry) - scl.y0 * f; if (!(i >= 0 && j >= 0 && i < W && j < H)) return 2; const k = j * W + i; return scl.data[Math.floor(j / f) * scl.w + Math.floor(i / f)] === 0 ? 2 : d[k] === 1 ? 1 : 0; };
  }
  /** Función (x, y) → true si el punto cae en una clase SCL descartada (o fuera de la ventana). Misma máscara que claseSCL */
  function mascaraNubes(scl, op) { const c = claseSCL(scl, op); return (x, y) => c(x, y) !== 0; }

  /* ---------- Mosaico de escenas de la misma fecha (v2.36) ----------
   * Un sector puede quedar repartido entre tiles vecinos (19JBG / 19JCG / 19JBF…, y 18J al oeste de 72° O) o caer en el borde del barrido de la órbita
   * (píxeles sin dato). Antes solo se leía UNA escena por fecha, así que lo que ella no cubría salía vacío. Ahora cada píxel de 10 m se toma de la primera
   * escena de la fecha donde es válido (prefiere válido sobre nube y nube sobre sin dato). La rejilla es la de la escena principal. */
  const RES = 10;
  const rejillaDe = (secs, bb) => { // centros de píxel de 10 m dentro de los sectores (de norte a sur, de oeste a este)
    const pts = [], x0 = Math.floor(bb[0] / RES) * RES + RES / 2, y1 = Math.floor(bb[3] / RES) * RES + RES / 2;
    for (let y = y1; y <= y1 && y >= bb[1]; y -= RES) for (let x = x0; x <= bb[2]; x += RES) {
      for (let k = 0; k < secs.length; k++) { const q = secs[k]; if (x < q.bb[0] || x > q.bb[2] || y < q.bb[1] || y > q.bb[3]) continue; if (dentroGeom(x, y, q.rings)) { pts.push({ x, y, s: q }); break; } }
    }
    return pts;
  };
  const bbDeAnillos = rings => { let b = [Infinity, Infinity, -Infinity, -Infinity]; rings.forEach(r => r.forEach(([x, y]) => { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; })); return b; };
  /** Caja (x min, y min, x max, y max) en el CRS de la escena g de una lista de puntos [lon, lat], con margen m */
  function cajaEn(pg, llPts, m) { let b = [Infinity, Infinity, -Infinity, -Infinity]; llPts.forEach(([lo, la]) => { const [x, y] = pg.fwd(lo, la); b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; }); return [b[0] - m, b[1] - m, b[2] + m, b[3] + m]; }
  const puntosLL = secsLL => { const o = []; secsLL.forEach(s => s.ll.forEach(r => r.forEach(p => o.push(p)))); return o; };
  /** Abre las bandas de una escena para los puntos [lon,lat] dados. Devuelve null si la escena no llega a esa zona. Lanza si faltan B04/B08 por un error de red. */
  async function abrirEscena(g, llPts, bandas, dilatar, pr0, progreso, req) {
    req = req || ['B04', 'B08'];
    const pg = projector(g.epsg), bb = cajaEn(pg, llPts, 40), v = {}, hechas = { n: 0 };
    const lista = bandas.concat(g.assets.SCL ? ['SCL'] : []).filter(b => g.assets[b]);
    if (req.some(b => !g.assets[b])) throw new Error('La escena no trae las bandas roja e infrarroja');
    let fuera = false, errRed = null;
    if (g.proveedor === 'cdse') {
      // v2.43: una sola solicitud a la API Process con todas las bandas pedidas (reflectancia en 32 bits, ya armonizada por Copernicus; SCL como clase)
      try { Object.assign(v, await root.Cdse.leerBandas(g, bb, lista)); }
      catch (e) { if (e.fuera) fuera = true; else errRed = e; }
      lista.forEach(b => { if (!v[b]) v[b] = null; hechas.n++; progreso && progreso(lista.length); });
    } else await Promise.all(lista.map(async b => {
      try { v[b] = await leerVentana(await firmar(g.assets[b].href, g.proveedor), bb); }
      catch (e) { if (req.includes(b)) { if (e.fuera) fuera = true; else errRed = errRed || e; } v[b] = null; }
      hechas.n++; progreso && progreso(lista.length);
    }));
    if (errRed) throw errRed; if (fuera || req.some(b => !v[b])) return null;
    const esc = {}; bandas.forEach(b => { if (g.assets[b]) esc[b] = g.proveedor === 'cdse' ? { scale: 1, offset: 0 } : escalaBanda(g.assets[b], g.baseline, g.offsetAplicado); });
    return { g, v, esc, nombres: bandas.filter(b => g.assets[b]), mk: v.SCL ? claseSCL(v.SCL, dilatar) : null, testRefl: opMascara(dilatar).testRefl, conv: g.epsg === pr0.epsg ? null : (x, y) => { const [lo, la] = pr0.inv(x, y); return pg.fwd(lo, la); } };
  }
  /** Valor de un punto (x, y del CRS de la rejilla) en una escena abierta: número 1 = nube, 2 = sin dato, o el objeto de índices si es válido */
  function pixelEscena(sc, x, y, claves, E, refl) {
    let xs = x, ys = y; if (sc.conv) { const c = sc.conv(x, y); xs = c[0]; ys = c[1]; }
    if (sc.mk) { const k = sc.mk(xs, ys); if (k) return k; }
    for (const b of sc.nombres) {
      const w = sc.v[b]; if (!w) { refl[b] = NaN; continue; }
      const dn = muestra(w, xs, ys);
      if (!dn) { if (b === 'B04' || b === 'B08') return 2; refl[b] = NaN; continue; }
      refl[b] = dn * sc.esc[b].scale + sc.esc[b].offset;
    }
    // v2.36.1 (opcional): confirmación por reflectancia. Un píxel que la SCL deja pasar pero con B02 > 0,2 y B04 > 0,2 (muy brillante en azul y rojo) se trata como nube
    if (sc.testRefl && refl.B02 > REFL_NUBE && refl.B04 > REFL_NUBE) return 1;
    const ind = E.calcIndices(refl, claves); return isFinite(ind.ndvi) ? ind : 2;
  }
  /** Pone en cada escena abierta del grupo un nombre de proyección común: pr0.epsg */
  function proyectorBase(epsg) { const p = projector(epsg); return { fwd: p.fwd, inv: p.inv, epsg }; }
  /** Abre todas las escenas de un grupo (principal + mosaico). Las que no llegan a la zona se omiten; si todas fallan por red se lanza el primer error */
  async function abrirGrupo(esc, llPts, bandas, dilatar, pr0, progreso, req, soloConBanda) {
    const grupo = [esc].concat(esc.mosaico || []).filter(g => !soloConBanda || (g.assets && g.assets[soloConBanda])), ab = [], errs = []; let hechas = 0, total = 0;
    grupo.forEach(g => { total += bandas.filter(b => g.assets[b]).length + (g.assets.SCL ? 1 : 0); });
    const prog = progreso && (() => { hechas++; progreso(hechas, total); });
    await Promise.all(grupo.map(async g => { try { const a = await abrirEscena(g, llPts, bandas, dilatar, pr0, prog, req); if (a) ab.push(a); } catch (e) { errs.push(e); } }));
    ab.sort((a, b) => grupo.indexOf(a.g) - grupo.indexOf(b.g));
    if (!ab.length && errs.length && errs.some(e => !e.fuera)) throw errs.find(e => !e.fuera);
    return ab;
  }
  /** Escenas vecinas en el tiempo (≤ dias) para rellenar píxeles sin dato, de la más cercana a la más lejana (a igual distancia, la de menos nubes) */
  function vecinasRelleno(escenas, fecha, dias, max, maxNubes) {
    dias = dias == null ? 10 : dias; const t0 = Date.parse(fecha), mn = maxNubes == null ? 70 : maxNubes;
    return (escenas || []).filter(e => e.fecha !== fecha && Math.abs(Date.parse(e.fecha) - t0) / 864e5 <= dias && (e.nubes == null || e.nubes <= mn))
      .sort((a, b) => Math.abs(Date.parse(a.fecha) - t0) - Math.abs(Date.parse(b.fecha) - t0) || (a.nubes || 0) - (b.nubes || 0)).slice(0, max || 3);
  }
  /** % de nubes dentro del polígono de UN sector leyendo solo la banda SCL (20 m, ventana del sector). Devuelve {pct, total, nubes, sinDato} o null si la escena no trae SCL.
   *  pct = % no utilizable (nube o sin dato) tras combinar todas las escenas de la fecha */
  async function nubesSectorEscena(esc, sector, dilatar) {
    if (!sector.geom) return null;
    const r = await nubesSectoresEscena(esc, [sector], dilatar); if (!r) return null; const q = r.porSector[sector.id];
    return q && q.total ? { pct: (q.nubes + q.sinDato) / q.total * 100, total: q.total, nubes: q.nubes, sinDato: q.sinDato } : null;
  }
  /** % de nubes (SCL) de VARIOS sectores leyendo una sola ventana de la banda SCL por escena de la fecha. Un píxel solo cuenta como nube / sin dato si NINGUNA escena de la fecha lo ve válido.
   *  Devuelve {porSector:{sid:{total, nubes, sinDato}}} o null si la escena no trae SCL (v2.10, revisión automática) */
  async function nubesSectoresEscena(esc, sectores, dilatar) {
    const secs0 = sectores.filter(s => s.geom); if (!secs0.length || !(esc.assets && esc.assets.SCL) && !(esc.mosaico || []).some(g => g.assets && g.assets.SCL)) return null;
    if (!root.GeoTIFF) await IO.loadScript(IO.CDN.geotiff);
    await ensureProj4();
    const pr0 = proyectorBase(esc.epsg), secsLL = secs0.map(s => ({ id: s.id, ll: anillos(s.geom) }));
    const secs = secsLL.map(s => ({ id: s.id, rings: s.ll.map(r => r.map(([lo, la]) => pr0.fwd(lo, la))) })); secs.forEach(q => q.bb = bbDeAnillos(q.rings));
    const bb = [Math.min(...secs.map(q => q.bb[0])), Math.min(...secs.map(q => q.bb[1])), Math.max(...secs.map(q => q.bb[2])), Math.max(...secs.map(q => q.bb[3]))];
    const ab = await abrirGrupo(esc, puntosLL(secsLL), [], dilatar, pr0, null, ['SCL'], 'SCL'), porSector = {};
    secs.forEach(q => { porSector[q.id] = { total: 0, nubes: 0, sinDato: 0 }; });
    rejillaDe(secs, bb).forEach(p => {
      const ps = porSector[p.s.id]; ps.total++; let mejor = 2;
      for (const sc of ab) { const k = sc.mk(...(sc.conv ? sc.conv(p.x, p.y) : [p.x, p.y])); if (k < mejor) mejor = k; if (!mejor) break; }
      if (mejor === 1) ps.nubes++; else if (mejor === 2) ps.sinDato++;
    });
    return { porSector };
  }
  /**
   * Índices espectrales por píxel (10 m) para todos los sectores en una escena Sentinel-2 L2A (con el mosaico de las escenas de la misma fecha: esc.mosaico).
   * claves: índices a calcular (ver Engine.INDICES). Las bandas de 20 m se toman del píxel que contiene al de 10 m.
   * opts.rellenoEscenas: escenas (con su mosaico) de otras fechas ≤ N días para rellenar lo que sigue sin dato por nubes; cada píxel rellenado queda marcado con la fecha (p.f).
   * Devuelve {fecha, epsg, res, claves, pix:[{x,y,v (NDVI),sid,ind:{clave:valor},f?}], porSector:{sid:{vals,total,nubes,sinDato,rellenados,relleno:{fecha:n},ind:{clave:[valores]}}}}
   */
  async function indicesEscena(esc, sectores, claves, progreso, opts) {
    const E = root.Engine; opts = opts || {}; const margenM = Math.max(0, +opts.margenM || 0), dilatar = Math.max(0, Math.min(2, Math.round(+opts.dilatar || 0))), mop = { dilatar, sin7: !!opts.sin7, sin2: !!opts.sin2, nieve: !!opts.nieve, testRefl: !!opts.testRefl };
    claves = (claves && claves.length ? claves : ['ndvi']).filter(k => E.INDICES[k]);
    if (!claves.includes('ndvi')) claves.unshift('ndvi');
    if (!root.GeoTIFF) await IO.loadScript(IO.CDN.geotiff);
    await ensureProj4();
    const pr0 = proyectorBase(esc.epsg);
    const secsLL = sectores.filter(s => s.geom).map(s => ({ id: s.id, ll: anillos(s.geom) }));
    if (!secsLL.length) throw new Error('No hay sectores dibujados');
    const secs = secsLL.map(s => ({ id: s.id, rings: s.ll.map(r => r.map(([lo, la]) => pr0.fwd(lo, la))) })); secs.forEach(q => q.bb = bbDeAnillos(q.rings));
    const bb = [Math.min(...secs.map(q => q.bb[0])), Math.min(...secs.map(q => q.bb[1])), Math.max(...secs.map(q => q.bb[2])), Math.max(...secs.map(q => q.bb[3]))];
    const bandas = E.bandasIndices(claves); if (mop.testRefl && !bandas.includes('B02')) bandas.push('B02'); const faltan = bandas.filter(b => !esc.assets[b]);
    if (faltan.includes('B04') || faltan.includes('B08')) throw new Error('La escena no trae las bandas roja e infrarroja');
    progreso && progreso('Leyendo bandas…');
    const ab = await abrirGrupo(esc, puntosLL(secsLL), bandas, mop, pr0, (h, t) => progreso && progreso(`Bandas leídas: ${h} de ${t}`));
    if (!ab.length) throw new Error('El campo queda fuera de la imagen');
    const porSector = {}, cands = {}, refl = {}, pend = [], usos = {};
    secs.forEach(s => { porSector[s.id] = { vals: [], total: 0, nubes: 0, sinDato: 0, borde: 0, rellenados: 0, relleno: {}, ind: {} }; cands[s.id] = []; claves.forEach(k => porSector[s.id].ind[k] = []); });
    const evaluar = (lista, p) => { let nube = false; for (const sc of lista) { const r = pixelEscena(sc, p.x, p.y, claves, E, refl); if (typeof r === 'object') return { ind: r, sc }; if (r === 1) nube = true; } return { falla: nube ? 1 : 2 }; };
    rejillaDe(secs, bb).forEach(p => {
      const ps = porSector[p.s.id]; ps.total++;
      const r = evaluar(ab, p);
      if (r.falla) { if (r.falla === 1) ps.nubes++; else ps.sinDato++; pend.push({ p, k: r.falla }); return; }
      usos[r.sc.g.id] = (usos[r.sc.g.id] || 0) + 1;
      cands[p.s.id].push({ x: p.x, y: p.y, ind: r.ind, d: margenM > 0 ? E.distBorde(p.x, p.y, p.s.rings) : Infinity });
    });
    // COMPUESTO TEMPORAL (v2.36.1): cada píxel sin dato en la fecha principal toma la observación válida MÁS CERCANA en el tiempo (opts.rellenoEscenas, de la más cercana a la más lejana);
    // la fecha principal siempre tiene prioridad (ya se evaluó arriba) y cada píxel rellenado queda marcado con su fecha (p.f)
    let rellenadas = 0, falt = pend.slice();
    secs.forEach(s => { porSector[s.id].principal = porSector[s.id].total - pend.filter(q => q.p.s.id === s.id).length; });
    if (pend.length && opts.rellenoEscenas && opts.rellenoEscenas.length) {
      for (const eg of opts.rellenoEscenas) {
        if (!falt.length) break;
        let ab2; try { ab2 = await abrirGrupo(eg, falt.map(q => pr0.inv(q.p.x, q.p.y)), bandas, mop, pr0); } catch (e) { console.warn('relleno', eg.fecha, e.message); continue; }
        const sigue = [];
        falt.forEach(q => {
          const r = evaluar(ab2, q.p); if (r.falla) { sigue.push(q); return; }
          const ps = porSector[q.p.s.id]; if (q.k === 1) ps.nubes--; else ps.sinDato--; ps.rellenados++; ps.relleno[eg.fecha] = (ps.relleno[eg.fecha] || 0) + 1; rellenadas++;
          cands[q.p.s.id].push({ x: q.p.x, y: q.p.y, ind: r.ind, f: eg.fecha, d: margenM > 0 ? E.distBorde(q.p.x, q.p.y, q.p.s.rings) : Infinity });
        });
        falt = sigue;
      }
    }
    // HUECOS PEQUEÑOS (v2.36.1): lo que sigue sin dato se rellena por interpolación espacial (IDW de los 6 píxeles válidos más cercanos del MISMO sector) solo si el hueco es < 20 % del sector;
    // cada píxel interpolado queda marcado (c.i) y se cuenta aparte (interpolados). Si el sector no tiene observaciones válidas en la ventana temporal, queda sin dato (rayado).
    let interpolados = 0;
    if (opts.interpolar !== false && falt.length) secs.forEach(s => {
      const hs = falt.filter(q => q.p.s.id === s.id); if (!hs.length) return;
      const ps = porSector[s.id], vals = E.interpolarHuecos(cands[s.id], hs.map(q => q.p), claves, { total: ps.total, maxFrac: opts.maxHuecoFrac });
      hs.forEach((q, i) => {
        const v = vals[i]; if (!v || !isFinite(v.ndvi)) return;
        if (q.k === 1) ps.nubes--; else ps.sinDato--; ps.interpolados = (ps.interpolados || 0) + 1; interpolados++;
        cands[s.id].push({ x: q.p.x, y: q.p.y, ind: v, i: 1, d: margenM > 0 ? E.distBorde(q.p.x, q.p.y, q.p.s.rings) : Infinity });
      });
    });
    // margen interior: se excluyen los píxeles a menos de B m del borde del polígono (si quedarían < 10, se usa el sector completo y se avisa)
    const pix = [];
    secs.forEach(s => {
      const ps = porSector[s.id], f = E.filtrarMargen(cands[s.id], margenM, 10);
      ps.margen = { B: f.B, sinMargen: f.sinMargen, pedido: margenM }; ps.borde = f.excluidos;
      f.sel.forEach(c => {
        const p = { x: c.x, y: c.y, v: +c.ind.ndvi.toFixed(4), sid: s.id, ind: {} }; if (c.f) p.f = c.f; if (c.i) p.i = 1;
        claves.forEach(k => { const v = c.ind[k]; p.ind[k] = isFinite(v) ? +v.toFixed(4) : null; if (isFinite(v)) ps.ind[k].push(v); });
        pix.push(p); ps.vals.push(c.ind.ndvi);
      });
    });
    return { fecha: esc.fecha, epsg: esc.epsg, res: RES, proc: root.Cdse ? root.Cdse.procedencia(esc) : undefined, claves, faltan, pix, porSector, escenasUsadas: Object.keys(usos), opciones: { margenM, dilatar, sin7: mop.sin7, sin2: mop.sin2, testRefl: mop.testRefl, relleno: !!(opts.rellenoEscenas && opts.rellenoEscenas.length), interpolar: opts.interpolar !== false }, rellenadas, interpolados, compuestoDias: opts.compuestoDias };
  }
  /** Solo NDVI (compatibilidad) */
  function ndviEscena(esc, sectores, progreso) { return indicesEscena(esc, sectores, ['ndvi'], progreso); }

  /** Grilla regular (res m) con los centros de celda que caen dentro de cada sector, en el CRS métrico epsg */
  async function grillaSectores(sectores, epsg, res) {
    await ensureProj4(); res = res || 10;
    const pr = projector(epsg), con = sectores.filter(s => s.geom), sids = con.map(s => s.id), pix = [];
    con.forEach((s, si) => {
      const rings = anillos(s.geom).map(r => r.map(([lo, la]) => pr.fwd(lo, la)));
      let bb = [Infinity, Infinity, -Infinity, -Infinity];
      rings.forEach(r => r.forEach(([x, y]) => { bb = [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)]; }));
      for (let x = Math.floor(bb[0] / res) * res + res / 2; x <= bb[2]; x += res)
        for (let y = Math.floor(bb[1] / res) * res + res / 2; y <= bb[3]; y += res)
          if (dentroGeom(x, y, rings)) pix.push([x, y, si]);
    });
    return { epsg, res, sids, pix };
  }
  /**
   * Lee un GeoTIFF de una banda (mapa de CEM de un EM38, Veris, etc.) y devuelve puntos {lat, lon, v}
   * dentro del rectángulo de los sectores (+50 m), con a lo más ~maxPts puntos (se submuestrea si es muy fino).
   */
  async function puntosDesdeRaster(file, sectores, op) {
    op = op || {};
    if (!root.GeoTIFF) await IO.loadScript(IO.CDN.geotiff);
    await ensureProj4();
    const tiff = await GeoTIFF.fromBlob(file); const img = await tiff.getImage();
    const gk = img.getGeoKeys() || {};
    const epsg = +op.epsg || gk.ProjectedCSTypeGeoKey || gk.GeographicTypeGeoKey || 4326;
    if (epsg === 32767) throw new Error('El GeoTIFF usa una proyección personalizada: indica el código EPSG');
    const pr = projector(epsg);
    const bb0 = bboxGeoms(sectores.filter(s => s.geom).map(s => s.geom)); if (!isFinite(bb0[0])) throw new Error('Primero dibuja los sectores');
    const esq = [[bb0[0], bb0[1]], [bb0[2], bb0[1]], [bb0[2], bb0[3]], [bb0[0], bb0[3]]].map(([lo, la]) => pr.fwd(lo, la));
    const m = pr.geografico ? 0.0005 : 50;
    const bb = [Math.min(...esq.map(p => p[0])) - m, Math.min(...esq.map(p => p[1])) - m, Math.max(...esq.map(p => p[0])) + m, Math.max(...esq.map(p => p[1])) + m];
    const [ox, oy] = img.getOrigin(), [rx, ry] = img.getResolution(), W = img.getWidth(), H = img.getHeight();
    const x0 = Math.max(0, Math.floor((bb[0] - ox) / rx)), x1 = Math.min(W, Math.ceil((bb[2] - ox) / rx));
    const y0 = Math.max(0, Math.floor((bb[3] - oy) / ry)), y1 = Math.min(H, Math.ceil((bb[1] - oy) / ry));
    if (x1 <= x0 || y1 <= y0) throw new Error('El mapa no cubre los sectores dibujados (revisa la proyección)');
    const banda = Math.max(0, (+op.banda || 1) - 1);
    const ras = await img.readRasters({ window: [x0, y0, x1, y1], samples: [banda], interleave: true });
    const w = x1 - x0, h = y1 - y0, nodata = img.getGDALNoData(), maxPts = op.maxPts || 20000;
    const paso = Math.max(1, Math.ceil(Math.sqrt(w * h / maxPts)));
    const out = [];
    for (let j = 0; j < h; j += paso) for (let i = 0; i < w; i += paso) {
      const v = ras[j * w + i];
      if (!isFinite(v) || v === nodata || (nodata == null && (v <= -9999 || v >= 3.4e38))) continue;
      const x = ox + (x0 + i + 0.5) * rx, y = oy + (y0 + j + 0.5) * ry, [lo, la] = pr.inv(x, y);
      out.push({ lat: +la.toFixed(7), lon: +lo.toFixed(7), v: +(+v).toFixed(4) });
    }
    const resM = pr.geografico ? Math.abs(rx) * 111320 * paso : Math.abs(rx) * paso;
    return { puntos: out, epsg, resM };
  }

  /** NDVI desde un GeoTIFF subido (dron, Copernicus Browser, Auravant…) */
  async function ndviDesdeArchivo(file, sectores, op) {
    if (!root.GeoTIFF) await IO.loadScript(IO.CDN.geotiff);
    await ensureProj4();
    const tiff = await GeoTIFF.fromBlob(file); const img = await tiff.getImage();
    const gk = img.getGeoKeys() || {};
    const epsg = gk.ProjectedCSTypeGeoKey || gk.GeographicTypeGeoKey || 4326;
    const pr = projector(epsg);
    const [ox, oy] = img.getOrigin(), [rx, ry] = img.getResolution();
    const nb = img.getSamplesPerPixel();
    const bR = (op.red || 1) - 1, bN = (op.nir || 2) - 1;
    const esNDVI = nb === 1 || op.esNDVI;
    const secs = sectores.filter(s => s.geom).map(s => ({ id: s.id, rings: anillos(s.geom).map(r => r.map(([lo, la]) => pr.fwd(lo, la))) }));
    let bb = [Infinity, Infinity, -Infinity, -Infinity];
    secs.forEach(s => s.rings.forEach(r => r.forEach(([x, y]) => { bb = [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)]; })));
    const W = img.getWidth(), H = img.getHeight();
    const x0 = Math.max(0, Math.floor((bb[0] - ox) / rx)), x1 = Math.min(W, Math.ceil((bb[2] - ox) / rx));
    const y0 = Math.max(0, Math.floor((bb[3] - oy) / ry)), y1 = Math.min(H, Math.ceil((bb[1] - oy) / ry));
    if (x1 <= x0 || y1 <= y0) throw new Error('La imagen no cubre los sectores dibujados');
    // submuestreo para imágenes de dron muy finas: máx ~250 000 píxeles
    const paso = Math.max(1, Math.ceil(Math.sqrt((x1 - x0) * (y1 - y0) / 250000)));
    const ras = await img.readRasters({ window: [x0, y0, x1, y1], samples: esNDVI ? [0] : [bR, bN] });
    const w = x1 - x0, h = y1 - y0;
    const nodata = img.getGDALNoData();
    let vals0 = esNDVI ? ras[0] : null;
    let escala = v => v;
    if (esNDVI) { let mx = -Infinity; for (let i = 0; i < vals0.length; i += 97) if (isFinite(vals0[i]) && vals0[i] !== nodata) mx = Math.max(mx, vals0[i]); if (mx > 255) escala = v => v / 10000; else if (mx > 1.5) escala = v => (v - 127.5) / 127.5; }
    const pix = [], porSector = {}; secs.forEach(s => porSector[s.id] = { vals: [], total: 0, nubes: 0 });
    const resM = pr.geografico ? Math.abs(rx) * 111320 * Math.cos(((bb[1] + bb[3]) / 2) * Math.PI / 180) * paso : Math.abs(rx) * paso;
    for (let j = 0; j < h; j += paso) for (let i = 0; i < w; i += paso) {
      const x = ox + (x0 + i + 0.5) * rx, y = oy + (y0 + j + 0.5) * ry;
      const s = secs.find(q => dentroGeom(x, y, q.rings)); if (!s) continue;
      const k = j * w + i; let v;
      if (esNDVI) { const a = vals0[k]; if (a === nodata || !isFinite(a)) continue; v = escala(a); }
      else { const R = ras[0][k], N = ras[1][k]; if (!(R + N)) continue; v = (N - R) / (N + R); }
      if (!isFinite(v) || v < -1 || v > 1) continue;
      let px = x, py = y;
      if (pr.geografico) { const p2 = projector(epsgUTM(x, y)); [px, py] = p2.fwd(x, y); }
      pix.push({ x: px, y: py, v: +v.toFixed(4), sid: s.id }); porSector[s.id].vals.push(v); porSector[s.id].total++;
    }
    const epsgOut = pr.geografico ? epsgUTM((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2) : epsg;
    return { fecha: op.fecha, epsg: epsgOut, res: resM, pix, porSector };
  }

  root.Geo = { mascaraNubes, opMascara, ordenarEtiquetas, capa: n => capas[n], LIB, STAC, areaHa, anillos, dentro, dentroGeom, bboxGeoms, centroide, ensureProj4, projector, epsgUTM, ensureLeaflet, pmActivo, initMap, dibujarSectores, editarSector, terminarEdicion, encuadrar, irA, capaPixeles, capaImagenes, capaLineas, capaPuntos, mostrarCapa, etiquetasSectores, rellenoSectores, buscarLugar, leerPoligonos, buscarEscenas, celdasSinDato, dibujarSinDato, capaSinDato, cubreUnion, vecinasRelleno, claseSCL, rejillaDe, ndviEscena, indicesEscena, nubesSectorEscena, nubesSectoresEscena, ndviDesdeArchivo, grillaSectores, puntosDesdeRaster, colorVariedad, get map() { return map; } };
})(window);
