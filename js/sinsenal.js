/* Water Budget · v2.25 · F7 · Visita a terreno sin señal.
 * «Descargar el sector para usar sin internet» (en Visita a terreno): guarda en el Cache Storage del navegador los mosaicos del mapa base del sector (zooms 15 a 19,
 * menos de 30 MB), y un paquete con la ficha, el polígono y los puntos de muestreo. El service worker (sw.js) sirve esos mosaicos aunque no haya internet; el GPS del
 * celular no necesita internet. Lo que se anota sin señal queda en este equipo y se sube al volver la conexión (js/auth.js: marca «pendiente» y no pisa lo anotado).
 *
 * Proveedor de mosaicos: por defecto Esri World Imagery (el mismo mapa base de la app), con su atribución. ATENCIÓN: los términos de Esri solo permiten sacar mosaicos
 * para uso sin conexión en volúmenes pequeños y por el propio usuario; por eso la descarga es por sector, la pide el usuario, tiene tope de 30 MB y no se puede usar para
 * «cosechar» mapas. Si necesitas otro proveedor (o Esri te pide otra condición) cámbialo en config.js → mosaicosOffline (ver README «Visita a terreno sin señal»).
 * Lo de abajo hasta `API` es puro (se prueba en Node). */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const CACHE = 'mosaicos-crea'; // sin el prefijo «crea-riego-»: el service worker borra las cachés viejas de ese prefijo al actualizar
  const MAX_BYTES = 30 * 1024 * 1024, BYTES_TILE = 28 * 1024; // tope por sector y tamaño medio estimado de un mosaico JPEG de 256 px
  const PROVEEDOR = { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', atribucion: 'Imágenes © Esri, Maxar, Earthstar Geographics', zmin: 15, zmax: 19, maxMB: 30 };
  const num = v => typeof v === 'number' && isFinite(v);

  /** Proveedor efectivo: lo de config.js (mosaicosOffline) sobre el valor por defecto; el tope nunca pasa de 30 MB */
  function proveedor(cfg) {
    const c = (cfg && typeof cfg === 'object') ? cfg : {};
    const p = Object.assign({}, PROVEEDOR, ['url', 'atribucion', 'zmin', 'zmax', 'maxMB'].reduce((o, k) => { if (c[k] != null && c[k] !== '') o[k] = c[k]; return o; }, {}));
    const okUrl = u => typeof u === 'string' && /\{z\}/.test(u) && /\{x\}/.test(u) && /\{y\}/.test(u) && (/^https:\/\//.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u));
    if (!okUrl(p.url)) p.url = PROVEEDOR.url;
    p.zmin = Math.max(1, Math.min(22, Math.round(+p.zmin) || 15)); p.zmax = Math.max(p.zmin, Math.min(22, Math.round(+p.zmax) || 19));
    p.maxMB = Math.max(1, Math.min(30, +p.maxMB || 30));
    return p;
  }
  const urlTile = (tpl, z, x, y) => tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{s}', 'a');
  function tileDe(lon, lat, z) {
    const n = Math.pow(2, z), la = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
    return { x: Math.min(n - 1, Math.max(0, Math.floor((lon + 180) / 360 * n))), y: Math.min(n - 1, Math.max(0, Math.floor((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n))) };
  }
  /** Caja [minLon, minLat, maxLon, maxLat] ampliada `m` metros por cada lado */
  function ampliar(caja, m) {
    const lat0 = (caja[1] + caja[3]) / 2, dLat = m / 111320, dLon = m / (111320 * Math.max(0.2, Math.cos(lat0 * Math.PI / 180)));
    return [caja[0] - dLon, caja[1] - dLat, caja[2] + dLon, caja[3] + dLat];
  }
  /** Mosaicos de una caja en un nivel de zoom */
  function tilesDeCaja(caja, z) {
    const a = tileDe(caja[0], caja[3], z), b = tileDe(caja[2], caja[1], z), out = [];
    for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) out.push({ z, x, y });
    return out;
  }
  /** Plan de descarga: niveles zmin..zmax; si no cabe en el tope, baja el zoom máximo (se pierde detalle, nunca se pasa del tope) */
  function plan(caja, o) {
    const p = proveedor(o), tope = Math.min(MAX_BYTES, p.maxMB * 1024 * 1024);
    for (let zmax = p.zmax; zmax >= p.zmin; zmax--) {
      const niveles = []; let total = 0;
      for (let z = p.zmin; z <= zmax; z++) { const t = tilesDeCaja(caja, z); niveles.push({ z, n: t.length }); total += t.length; }
      if (total * BYTES_TILE <= tope * 0.9 || zmax === p.zmin) return { zmin: p.zmin, zmax, niveles, total, bytesEst: total * BYTES_TILE, tope, recortado: zmax < p.zmax, cabe: total * BYTES_TILE <= tope };
    }
  }
  function listaTiles(caja, pl, tpl) { const out = []; for (let z = pl.zmin; z <= pl.zmax; z++) tilesDeCaja(caja, z).forEach(t => out.push(Object.assign(t, { url: urlTile(tpl, t.z, t.x, t.y) }))); return out; }

  /* ---- no perder lo anotado sin conexión (js/auth.js lo usa al abrir una finca de la nube) ---- */
  /** ¿Con cuál versión se abre la finca? pend = marca «pendiente» ({rev}) del equipo; hayLocal = existe copia local; revNube = versión actual en la nube */
  function decidirCarga(pend, hayLocal, revNube) {
    if (!pend || !hayLocal) return 'nube';
    return pend.rev === revNube ? 'local' : 'fusionar';
  }
  /** Agrega a la versión de la nube los registros del cuaderno que solo existen en la copia local (y sus fotos). Devuelve cuántos agregó. */
  function fusionarRegistros(nube, local) {
    if (!nube || !local) return 0;
    const ids = new Set((nube.registros || []).map(r => r && r.id)); let n = 0;
    nube.registros = nube.registros || [];
    (local.registros || []).forEach(r => { if (r && r.id && !ids.has(r.id)) { nube.registros.push(r); ids.add(r.id); n++; if (local.fotos && local.fotos[r.id]) { nube.fotos = nube.fotos || {}; nube.fotos[r.id] = local.fotos[r.id]; } } });
    return n;
  }

  /** Ficha del sector para llevar al terreno: datos del sector, plan de la semana y últimos registros (puro) */
  function ficha(P, R, sid, hoy, Plan) {
    const s = (P.sectores || []).find(x => x.id === sid); if (!s) return null;
    hoy = hoy || new Date().toISOString().slice(0, 10);
    const o = { id: s.id, nombre: s.nombre, variedad: s.variedad, areaHa: +s.areaHa || 0, metodoKc: s.metodoKc, metodoRiego: s.metodoRiego || '', finca: (P.finca && P.finca.nombre) || '', semana: null, plan: null, registros: [] };
    try {
      if (R && R.semanas && Plan) { const i = Plan.semHoy(R, hoy); if (i >= 0) { const v = Plan.valorPlan(P, R, sid, i), w = R.semanas[i]; o.semana = { label: w.label, inicio: w.inicio, fin: w.fin }; if (v) o.plan = { riegos: v.riegos, tRiego: v.tRiego, horas: v.horas, m3: v.m3, ajustado: v.ajustado }; } }
    } catch (e) { /* sin plan */ }
    o.registros = (P.registros || []).filter(r => r && (r.sectores || []).includes(sid)).slice(-6).reverse().map(r => ({ fecha: r.fecha, tipo: r.tipo, texto: String(r.nota || r.variable || '').slice(0, 120), valor: r.valor, unidad: r.unidad }));
    return o;
  }
  const API = { CACHE, MAX_BYTES, BYTES_TILE, PROVEEDOR, proveedor, urlTile, tileDe, ampliar, tilesDeCaja, plan, listaTiles, decidirCarga, fusionarRegistros, ficha };
  if (isNode) { module.exports = API; return; }
  root.SinSenal = API;

  /* ======================= Interfaz (solo navegador) ======================= */
  const cfgProv = () => proveedor(root.CREA_CONFIG && root.CREA_CONFIG.mosaicosOffline);
  API.proveedorActual = cfgProv;
  const LS = 'crea_sinsenal_v1';
  const leer = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
  const poner = o => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) { /* sin almacenamiento */ } };
  const clave = (fid, sid) => fid + '|' + sid;
  const urlPaquete = (fid, sid) => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}offline-sector/${encodeURIComponent(fid)}/${encodeURIComponent(sid)}.json`;
  const hayCache = () => typeof caches !== 'undefined';
  /** Descarga del sector. cb({hechos, total, bytes}); ctl.cancelado = true la detiene. Devuelve el resumen guardado. */
  async function descargar(A, sid, cb, ctl) {
    if (!hayCache()) throw new Error('Este navegador no permite guardar mapas para usar sin conexión.');
    if (navigator.onLine === false) throw new Error('Necesitas conexión a internet para descargar el sector.');
    const P = A.P, s = P.sectores.find(x => x.id === sid); if (!s || !s.geom) throw new Error('El sector no tiene polígono dibujado.');
    const g = root.Geo.bboxGeoms([s.geom]); let caja = ampliar([g[0], g[1], g[2], g[3]], 60);
    const sets = A.muestreoSets ? A.muestreoSets(sid) : [];
    sets.forEach(set => (set.puntos || []).forEach(p => { if (num(p.lon) && num(p.lat)) caja = [Math.min(caja[0], p.lon), Math.min(caja[1], p.lat), Math.max(caja[2], p.lon), Math.max(caja[3], p.lat)]; }));
    const pv = cfgProv(), pl = plan(caja, pv), tiles = listaTiles(caja, pl, pv.url), c = await caches.open(CACHE), tope = pl.tope;
    let hechos = 0, bytes = 0, falló = 0, i = 0, parar = false;
    const unoALuno = async () => {
      while (!parar && !(ctl && ctl.cancelado)) {
        const t = tiles[i++]; if (!t) return;
        try {
          const r = await fetch(t.url, { mode: 'cors', credentials: 'omit', cache: 'reload' });
          if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) { falló++; continue; }
          const b = await r.clone().blob();
          if (bytes + b.size > tope) { parar = true; return; }
          await c.put(t.url, r); bytes += b.size; hechos++;
        } catch (e) { falló++; }
        if (cb) cb({ hechos, total: tiles.length, bytes });
      }
    };
    await Promise.all([unoALuno(), unoALuno(), unoALuno(), unoALuno()]);
    if (ctl && ctl.cancelado) { await quitarTiles(tiles); throw new Error('Descarga cancelada.'); }
    if (!hechos) throw new Error('No se pudo descargar ningún mosaico del mapa (revisa la conexión).');
    // paquete: ficha + polígono + puntos de muestreo (también en el Cache Storage)
    const fid = P.id, paquete = { v: 1, fecha: new Date().toISOString(), fid, sid, atribucion: pv.atribucion, ficha: ficha(P, A.R, sid, null, root.Plan), geom: s.geom, puntos: sets.map(x => ({ id: x.id, etiqueta: x.etiqueta, k: x.k, colores: x.colores, puntos: x.puntos })), tiles: { zmin: pl.zmin, zmax: pl.zmax, n: hechos } };
    await c.put(urlPaquete(fid, sid), new Response(JSON.stringify(paquete), { headers: { 'content-type': 'application/json' } }));
    const res = { fecha: paquete.fecha, tiles: hechos, bytes, zmin: pl.zmin, zmax: pl.zmax, recortado: pl.recortado || parar, falló, caja, nombre: s.nombre, fincaNombre: P.finca.nombre };
    const L = leer(); L[clave(fid, sid)] = res; poner(L);
    return res;
  }
  async function quitarTiles(tiles) { if (!hayCache()) return; const c = await caches.open(CACHE); await Promise.all(tiles.map(t => c.delete(t.url))); }
  async function quitar(A, sid) {
    const fid = A.P.id, L = leer(), r = L[clave(fid, sid)]; if (!r) return;
    if (hayCache()) { const c = await caches.open(CACHE), pv = cfgProv(); await quitarTiles(listaTiles(r.caja, { zmin: r.zmin, zmax: r.zmax }, pv.url)); await c.delete(urlPaquete(fid, sid)); }
    delete L[clave(fid, sid)]; poner(L);
  }
  const estado = (A, sid) => leer()[clave(A.P.id, sid)] || null;
  /** ¿La app abre sin conexión? (index.html y el código ya están en la caché del service worker) */
  async function appLista() { if (!hayCache()) return false; try { return !!(await caches.match('index.html', { ignoreSearch: true })); } catch (e) { return false; } }
  Object.assign(API, { descargar, quitar, estado, appLista, urlPaquete });
})(typeof window !== 'undefined' ? window : globalThis);
