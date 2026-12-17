/* Water Budget · Copernicus Data Space Ecosystem (CDSE, la distribución oficial de la UE/ESA) (v2.43)
 * - Catálogo STAC público (sin cuenta) para buscar productos Sentinel-2 L2A: el id de cada ítem es el nombre oficial del producto ESA.
 * - Lectura directa de píxeles con la API Process de Sentinel Hub (requiere una cuenta gratuita y un cliente OAuth propio del usuario).
 * - Verificación de las copias de AWS / Planetary Computer: su `s2:product_uri` debe existir en el catálogo oficial.
 * Las credenciales viven SOLO en el navegador del usuario (localStorage) y solo se envían al servidor de identidad de Copernicus.
 * Las funciones puras se exportan para las pruebas de Node. */
(function (root) {
  'use strict';
  const URLS = {
    stac: 'https://stac.dataspace.copernicus.eu/v1/search',
    token: 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token',
    process: 'https://sh.dataspace.copernicus.eu/api/v1/process'
  };
  const COL = 'sentinel-2-l2a', K_CRED = 'crea_cdse_cred', MAX_PX = 2500, RES = 10, SNAP = 20, VENTANA_MIN = 30;
  const BANDAS = ['B02', 'B03', 'B04', 'B05', 'B06', 'B07', 'B08', 'B8A', 'B11', 'B12', 'SCL'];
  const CRS = epsg => 'http://www.opengis.net/def/crs/EPSG/0/' + epsg;

  /* Dependencias sustituibles (pruebas) */
  const ctx = { fetch: (...a) => root.fetch(...a), sleep: ms => new Promise(r => setTimeout(r, ms)), now: () => Date.now(), almacen: () => { try { return root.localStorage; } catch (e) { return null; } } };
  const uso = { solicitudes: 0, pu: 0, ultimaPU: null };
  let tokenCache = null;

  /* ---------- Credenciales (solo en este dispositivo) ---------- */
  function credenciales() {
    try { const ls = ctx.almacen(); const j = ls && JSON.parse(ls.getItem(K_CRED) || 'null'); return j && j.id && j.secret ? { id: String(j.id), secret: String(j.secret) } : null; } catch (e) { return null; }
  }
  const hayCredenciales = () => !!credenciales();
  function guardarCredenciales(id, secret) {
    id = String(id || '').trim(); secret = String(secret || '').trim();
    if (!id || !secret) throw new Error('Escribe el Client ID y el Client secret.');
    const ls = ctx.almacen(); if (!ls) throw new Error('Este navegador no permite guardar datos en el dispositivo.');
    ls.setItem(K_CRED, JSON.stringify({ id, secret, guardado: new Date(ctx.now()).toISOString() })); tokenCache = null;
  }
  function olvidarCredenciales() { try { const ls = ctx.almacen(); if (ls) ls.removeItem(K_CRED); } catch (e) { } tokenCache = null; }

  /* ---------- Errores en español ---------- */
  function errCred() { const e = new Error('Copernicus rechazó las credenciales (Client ID o secret incorrectos, o el cliente fue eliminado). Revísalas en Mi cuenta → Imágenes Copernicus.'); e.codigo = 'credenciales'; return e; }
  function errCuota() { const e = new Error('Copernicus no atiende más solicitudes por ahora: se alcanzó el límite por minuto o la cuota mensual gratuita (10 000 solicitudes y 10 000 unidades de proceso). Espera unos minutos o usa la copia AWS verificada.'); e.codigo = 'cuota'; return e; }

  /* ---------- Token OAuth (client_credentials), en memoria hasta 60 s antes de vencer ---------- */
  async function token(forzar) {
    if (!forzar && tokenCache && ctx.now() < tokenCache.vence - 60000) return tokenCache.valor;
    const c = credenciales(); if (!c) { const e = new Error('Faltan las credenciales de Copernicus. Ingrésalas en Mi cuenta → Imágenes Copernicus.'); e.codigo = 'credenciales'; throw e; }
    const body = [['grant_type', 'client_credentials'], ['client_id', c.id], ['client_secret', c.secret]].map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    let r; try { r = await ctx.fetch(URLS.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }); }
    catch (e) { marcarFalla('red'); throw new Error('No se pudo contactar al servidor de identidad de Copernicus. Revisa tu conexión y que tu cliente OAuth tenga marcada la opción SPA con este sitio como dominio permitido.'); }
    if (r.status === 400 || r.status === 401 || r.status === 403) { marcarFalla('credenciales'); throw errCred(); }
    if (r.status === 429) throw errCuota();
    if (!r.ok) throw new Error('El servidor de identidad de Copernicus respondió ' + r.status + '.');
    const j = await r.json(); if (!j.access_token) throw errCred();
    tokenCache = { valor: j.access_token, vence: ctx.now() + (+j.expires_in || 600) * 1000 }; falla = null;
    return tokenCache.valor;
  }
  /* v2.43.1 · Si las credenciales de este equipo fallan (rechazadas o sin conexión al servidor de identidad), en esta sesión se vuelve a la copia
     AWS verificada contra el catálogo oficial, para que los índices no se detengan. Se avisa al usuario; «Probar conexión» lo reintenta. */
  let falla = null;
  function marcarFalla(motivo) { const yaHabia = !!fallaActual(); falla = { motivo, desde: ctx.now() }; if (yaHabia) return; try { if (root.APP && root.APP.toast) root.APP.toast('Copernicus directo no respondió (' + (motivo === 'credenciales' ? 'credenciales rechazadas' : 'sin conexión') + '): por ahora se usa la copia AWS verificada del mismo producto ESA. Revisa Mi cuenta → Imágenes Copernicus.', 'error'); } catch (e) { /* sin UI */ } }
  const fallaActual = () => falla && ctx.now() - falla.desde < 30 * 60000 ? falla : null;

  /* ---------- Catálogo STAC ---------- */
  /** Zona UTM y hemisferio desde el código de tesela MGRS (p. ej. 19JBG → zona 19, banda J = sur) */
  function epsgDeTesela(tile) {
    const m = /^(\d{1,2})([C-X])[A-Z]{2}$/.exec(String(tile || '').toUpperCase()); if (!m) return null;
    return (m[2] < 'N' ? 32700 : 32600) + +m[1];
  }
  const teselaDe = p => String(p['grid:code'] || p['s2:mgrs_tile'] || '').replace(/^MGRS-/, '') || null;
  function epsgItem(f) {
    const p = f.properties || {};
    const cod = x => x && (x['proj:epsg'] || (x['proj:code'] ? +String(x['proj:code']).split(':')[1] : null));
    let e = cod(p); if (e) return +e;
    for (const k of Object.keys(f.assets || {})) { e = cod(f.assets[k]); if (e) return +e; }
    return epsgDeTesela(teselaDe(p));
  }
  /** Ítem STAC de CDSE → escena con la misma forma que usa el resto de la aplicación */
  function itemAEscena(f, bb) {
    const p = f.properties || {}, fecha = (p.datetime || '').slice(0, 10), tile = teselaDe(p), baseline = p['processing:version'] || p['s2:processing_baseline'] || null;
    const cubre = f.bbox && bb ? (f.bbox[0] <= bb[0] && f.bbox[1] <= bb[1] && f.bbox[2] >= bb[2] && f.bbox[3] >= bb[3]) : true;
    const it = { id: f.id, fecha, datetime: p.datetime, nubes: p['eo:cloud_cover'], epsg: epsgItem(f), cubre, baseline, offsetAplicado: true, tile, proveedor: 'cdse', assets: {}, bbox: f.bbox || null,
      oficial: { producto: f.id, baseline, verificado: true }, datatake: p['eopf:datatake_id'] || null };
    BANDAS.forEach(b => { it.assets[b] = { cdse: true }; });
    it.assets.red = it.assets.B04; it.assets.nir = it.assets.B08; it.assets.scl = it.assets.SCL;
    return it;
  }
  /** Nombre oficial del producto a partir de s2:product_uri (sin .SAFE) */
  const productoDeUri = uri => String(uri || '').replace(/\.SAFE$/i, '').trim() || null;
  const cuerpoBusqueda = (area, desde, hasta, nubes) => {
    const b = { collections: [COL], intersects: area, datetime: `${desde}T00:00:00Z/${hasta}T23:59:59Z`, limit: 200 };
    if (nubes != null) b.query = { 'eo:cloud_cover': { lt: nubes } };
    return b;
  };
  /** Ids oficiales (nombres de producto) del catálogo CDSE en la zona y el período. Devuelve Set, o null si el catálogo no responde */
  async function idsOficiales(area, desde, hasta) {
    const ids = new Set();
    try {
      let r = await ctx.fetch(URLS.stac, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpoBusqueda(area, desde, hasta)) });
      for (let pag = 0; pag < 15; pag++) {
        if (!r.ok) return pag ? ids : null;
        const j = await r.json(); (j.features || []).forEach(f => ids.add(f.id));
        const nx = (j.links || []).find(l => l.rel === 'next'); if (!nx || !(j.features || []).length) break;
        r = nx.method === 'POST' ? await ctx.fetch(nx.href || URLS.stac, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nx.merge ? Object.assign({}, cuerpoBusqueda(area, desde, hasta), nx.body) : (nx.body || cuerpoBusqueda(area, desde, hasta))) }) : await ctx.fetch(nx.href);
      }
      return ids;
    } catch (e) { return null; }
  }
  /** Verifica una copia (AWS / Planetary Computer): {producto, baseline, verificado: true|false|null (null = el catálogo oficial no respondió)} */
  function verificarCopia(uri, baseline, idsOf) {
    const producto = productoDeUri(uri);
    return { producto, baseline: baseline || null, verificado: !idsOf ? null : !!(producto && idsOf.has(producto)) };
  }

  /* ---------- API Process (Sentinel Hub) ---------- */
  /** Caja alineada a la cuadrícula de 20 m (múltiplo de 10 m, y de la rejilla de la SCL), en el CRS métrico de la escena */
  const ajustarCaja = b => [Math.floor(b[0] / SNAP) * SNAP, Math.floor(b[1] / SNAP) * SNAP, Math.ceil(b[2] / SNAP) * SNAP, Math.ceil(b[3] / SNAP) * SNAP];
  function evalscript(bandas) {
    const sal = bandas.map(b => `m ? s.${b} : 0`).concat(['s.dataMask']).join(', ');
    return `//VERSION=3\nfunction setup() { return { input: [{ bands: [${bandas.concat(['dataMask']).map(b => JSON.stringify(b)).join(', ')}] }], output: { bands: ${bandas.length + 1}, sampleType: "FLOAT32" } }; }\nfunction evaluatePixel(s) { const m = s.dataMask === 1; return [${sal}]; }`;
  }
  const isoMin = (dt, min) => new Date(Date.parse(dt) + min * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  /** Cuerpo de la solicitud: caja ya ajustada, CRS, ventana ±30 min de la hora de adquisición (fija el producto exacto), bandas pedidas */
  function cuerpoProcess(o) {
    const salida = o.width ? { width: o.width, height: o.height } : { resx: RES, resy: RES };
    salida.responses = [{ identifier: 'default', format: { type: 'image/tiff' } }];
    return {
      input: {
        bounds: { bbox: o.bbox, properties: { crs: CRS(o.epsg) } },
        data: [{ type: COL, dataFilter: { timeRange: { from: isoMin(o.datetime, -VENTANA_MIN), to: isoMin(o.datetime, VENTANA_MIN) }, mosaickingOrder: 'mostRecent' }, processing: { upsampling: 'NEAREST', downsampling: 'NEAREST' } }]
      },
      output: salida,
      evalscript: evalscript(o.bandas)
    };
  }
  /** POST a la API Process con reintentos (429 y 5xx, con Retry-After) y un nuevo token si vence (401 una vez). Devuelve {buf, pu} */
  async function pedir(cuerpo, intentos) {
    intentos = intentos || 5; let refrescado = false, ult = null;
    for (let i = 0; i < intentos; i++) {
      const tk = await token();
      let r; try { r = await ctx.fetch(URLS.process, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk, Accept: 'image/tiff' }, body: JSON.stringify(cuerpo) }); }
      catch (e) { ult = new Error('No se pudo contactar a Copernicus (Sentinel Hub). Revisa tu conexión.'); await ctx.sleep(1000 * (i + 1)); continue; }
      uso.solicitudes++;
      if (r.ok) { const pu = r.headers && r.headers.get && +r.headers.get('x-processingunits-spent'); if (pu >= 0 && isFinite(pu)) { uso.pu += pu; uso.ultimaPU = pu; } return { buf: await r.arrayBuffer(), pu: isFinite(pu) ? pu : null }; }
      if (r.status === 401) { if (!refrescado) { refrescado = true; tokenCache = null; continue; } throw errCred(); }
      if (r.status === 403) throw errCred();
      if (r.status === 429 || r.status >= 500) {
        ult = r.status === 429 ? errCuota() : new Error('Copernicus respondió ' + r.status + '.');
        const ra = r.headers && r.headers.get && +r.headers.get('retry-after'), espera = isFinite(ra) && ra > 0 ? Math.min(ra, 90) * 1000 : Math.min(30000, 1500 * Math.pow(2, i));
        if (i < intentos - 1) await ctx.sleep(espera); continue;
      }
      let det = ''; try { det = (await r.text()).slice(0, 200); } catch (e) { }
      throw new Error('Copernicus (Sentinel Hub) rechazó la solicitud (' + r.status + ')' + (det ? ': ' + det : '') + '.');
    }
    throw ult || new Error('Copernicus no respondió.');
  }
  /** Parte [x0..x1) en trozos de a lo más MAX_PX píxeles */
  const trozos = (a, b, res) => { const out = []; for (let x = a; x < b; x += MAX_PX * res) out.push([x, Math.min(b, x + MAX_PX * res)]); return out; };
  /**
   * Lee las bandas de una escena CDSE para una caja (en el CRS de la escena, metros). Devuelve {banda: {data, x0, y0, w, h, ox, oy, rx, ry}} con reflectancia (0–1) en 32 bits
   * y la SCL como clase. Lanza un error con .fuera = true si la escena no cubre la caja.
   */
  async function leerBandas(g, caja, bandas) {
    if (!root.GeoTIFF) throw new Error('Falta la biblioteca GeoTIFF');
    const lista = bandas.filter(b => BANDAS.includes(b)), bb = ajustarCaja(caja);
    const W = Math.round((bb[2] - bb[0]) / RES), H = Math.round((bb[3] - bb[1]) / RES), n = lista.length;
    const out = {}; lista.forEach(b => { out[b] = new Float32Array(W * H); });
    let hayDato = false;
    const xs = trozos(bb[0], bb[2], RES), ys = trozos(bb[1], bb[3], RES);
    for (const [xa, xb] of xs) for (const [ya, yb] of ys) {
      const w = Math.round((xb - xa) / RES), h = Math.round((yb - ya) / RES);
      const { buf } = await pedir(cuerpoProcess({ bbox: [xa, ya, xb, yb], epsg: g.epsg, datetime: g.datetime || (g.fecha + 'T12:00:00Z'), bandas: lista }));
      const img = await (await root.GeoTIFF.fromArrayBuffer(buf)).getImage();
      if (img.getWidth() !== w || img.getHeight() !== h || img.getSamplesPerPixel() < n + 1) throw new Error('Copernicus devolvió una imagen de otro tamaño que el pedido.');
      const ras = await img.readRasters(), mk = ras[n], c0 = Math.round((xa - bb[0]) / RES), f0 = Math.round((bb[3] - yb) / RES);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const k = j * w + i; if (mk[k] > 0) hayDato = true;
        const d = (f0 + j) * W + c0 + i; for (let q = 0; q < n; q++) out[lista[q]][d] = ras[q][k];
      }
    }
    if (!hayDato) { const e = new Error('La escena no cubre esa zona'); e.fuera = true; throw e; }
    const v = {}; lista.forEach(b => { v[b] = { data: out[b], x0: 0, y0: 0, w: W, h: H, ox: bb[0], oy: bb[3], rx: RES, ry: -RES }; });
    return v;
  }
  /** «Probar conexión»: token + una solicitud mínima (10 × 10 píxeles). Devuelve {ok, pu, mensaje} o lanza con un mensaje en español */
  async function probarConexion() {
    await token(true);
    const { buf, pu } = await pedir(cuerpoProcess({ bbox: [-71.2352, -30.5852, -71.2348, -30.5848], epsg: 4326, width: 10, height: 10, datetime: new Date(ctx.now() - 5 * 864e5).toISOString(), bandas: ['B04'] }), 2);
    return { ok: true, pu, bytes: buf.byteLength };
  }

  /* ---------- Procedencia (qué se muestra y se guarda por fecha) ---------- */
  /** Procedencia compacta de una escena: {src: 'cdse'|'aws'|'pc', prod, bl, ver: true|false|null} */
  function procedencia(esc) {
    if (!esc) return null; const o = esc.oficial || {};
    const src = esc.proveedor === 'cdse' ? 'cdse' : esc.proveedor === 'planetary' ? 'pc' : 'aws';
    return { src, prod: o.producto || (src === 'cdse' ? esc.id : null), bl: o.baseline || esc.baseline || null, ver: src === 'cdse' ? true : (o.verificado == null ? null : !!o.verificado) };
  }
  /** Texto de la fuente de una fecha. proc ausente = calculada antes de v2.43 */
  function etiquetaFuente(proc) {
    if (!proc || !proc.src) return 'fuente: copia AWS (anterior a v2.43)';
    const pr = proc.prod ? ` · Producto ESA ${proc.prod}` : '', bl = proc.bl ? ` · línea base ${proc.bl}` : '';
    if (proc.src === 'cdse') return `Fuente: Copernicus Data Space Ecosystem${pr}${bl}`;
    const base = proc.src === 'pc' ? 'Copia en Microsoft Planetary Computer del producto oficial Copernicus' : 'Copia en AWS del producto oficial Copernicus';
    return `${base} (${proc.ver === true ? 'verificado: mismo producto ESA' : proc.ver === false ? 'NO verificado contra el catálogo oficial' : 'no se pudo verificar ahora contra el catálogo oficial'})${pr}${bl}`;
  }
  function etiquetaCorta(proc) {
    if (!proc || !proc.src) return 'Copia AWS (anterior a v2.43)';
    if (proc.src === 'cdse') return 'Copernicus (oficial)';
    return (proc.src === 'pc' ? 'Copia Planetary' : 'Copia AWS') + (proc.ver === true ? ' · verificada' : proc.ver === false ? ' · no verificada' : ' · sin verificar');
  }
  /** Proveedor que se usa: con credenciales guardadas, Copernicus por defecto (salvo que la persona haya elegido otro); sin credenciales nunca 'cdse' */
  function proveedorEfectivo(N, hayCred) {
    N = N || {}; const p = N.proveedor || 'earth-search';
    if (hayCred === undefined) hayCred = hayCredenciales() && !fallaActual();
    if (p === 'cdse') return hayCred ? 'cdse' : 'earth-search';
    if (N.provElegido) return p;
    return hayCred ? 'cdse' : p;
  }

  const API = { URLS, COL, BANDAS, MAX_PX, VENTANA_MIN, credenciales, hayCredenciales, guardarCredenciales, olvidarCredenciales, token, epsgDeTesela, epsgItem, itemAEscena, productoDeUri, cuerpoBusqueda, idsOficiales, verificarCopia,
    ajustarCaja, evalscript, cuerpoProcess, pedir, leerBandas, probarConexion, procedencia, etiquetaFuente, etiquetaCorta, proveedorEfectivo, uso, fallaActual,
    _test: { set(o) { Object.assign(ctx, o); tokenCache = null; falla = null; uso.solicitudes = 0; uso.pu = 0; }, tokenCache: () => tokenCache } };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.Cdse = API;
})(typeof window !== 'undefined' ? window : globalThis);
