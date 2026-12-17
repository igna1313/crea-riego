/* Water Budget · v2.43 · Copernicus Data Space Ecosystem: pruebas con fetch simulado (sin red, sin credenciales reales).
 * Cubre: mapeo del catálogo STAC, verificación del product_uri, caché del token, forma de la solicitud Process (caja ajustada, CRS, ±30 min),
 * errores 401 / 429, división en trozos de 2500 px, lectura de punta a punta con indicesEscena y la cola de «Recalcular con Copernicus». */
const assert = require('assert');
const { cargar } = require('../scripts/precalcular_lib.js');
const Cdse = require('../js/cdse.js'), Auto = require('../js/auto.js');
const L = cargar(), Geo = L.Geo, g = L.contexto, CdseVm = g.Cdse;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m); n++; }; // JSON: los objetos del contexto vm tienen otro prototipo

/* ---------- Datos de prueba ---------- */
const PROD = 'S2B_MSIL2A_20261213T143649_N0513_R096_T19JBG_20261213T165556';
const itemCdse = (id, dt, nub, tile, extra) => ({ id, bbox: [-72.0576, -30.806, -70.968, -29.8], properties: Object.assign({ datetime: dt, 'eo:cloud_cover': nub, 'processing:version': '05.13', 'grid:code': 'MGRS-' + tile }, extra || {}),
  assets: { B04_10m: { 'proj:code': 'EPSG:32719' } }, links: [] });
const itemAws = (id, uri, dt, nub) => ({ id, bbox: [-72.0576, -30.806, -70.968, -29.8], properties: { datetime: dt, 'eo:cloud_cover': nub, 's2:product_uri': uri, 's2:processing_baseline': '05.13', 's2:mgrs_tile': '19JBG', 'proj:code': 'EPSG:32719', 'earthsearch:boa_offset_applied': true },
  assets: { red: { href: 'https://x/red.tif' }, nir: { href: 'https://x/nir.tif' }, scl: { href: 'https://x/scl.tif' } } });
const resp = (status, body, headers) => ({ ok: status >= 200 && status < 300, status, headers: { get: k => (headers || {})[k.toLowerCase()] ?? null }, json: async () => body, text: async () => typeof body === 'string' ? body : JSON.stringify(body), arrayBuffer: async () => body });
const poligono = { type: 'Polygon', coordinates: [[[-71.2365, -30.5865], [-71.2335, -30.5865], [-71.2335, -30.5835], [-71.2365, -30.5835], [-71.2365, -30.5865]]] };
const sectores = [{ id: 's1', nombre: 'S1', geom: poligono }];

/** TIFF mínimo de N bandas Float32 (entrelazadas, sin compresión, 1 franja): lo que devuelve la API Process */
function tiffFloat(w, h, bandas) {
  const N = bandas.length, tags = 10, ifd = 8, ext = ifd + 2 + tags * 12 + 4, bpsOff = ext, sfOff = ext + 2 * N, dataOff = sfOff + 2 * N + ((4 * N) % 4), buf = Buffer.alloc(dataOff + w * h * N * 4), dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  dv.setUint16(0, 0x4949, true); dv.setUint16(2, 42, true); dv.setUint32(4, ifd, true); dv.setUint16(ifd, tags, true);
  let p = ifd + 2; const tag = (id, tipo, cnt, val) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, tipo, true); dv.setUint32(p + 4, cnt, true); if (tipo === 3 && cnt === 1) dv.setUint16(p + 8, val, true); else dv.setUint32(p + 8, val, true); p += 12; };
  tag(256, 3, 1, w); tag(257, 3, 1, h); tag(258, 3, N, bpsOff); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(273, 4, 1, dataOff); tag(277, 3, 1, N); tag(278, 3, 1, h); tag(279, 4, 1, w * h * N * 4); tag(339, 3, N, sfOff);
  dv.setUint32(p, 0, true);
  for (let i = 0; i < N; i++) { dv.setUint16(bpsOff + 2 * i, 32, true); dv.setUint16(sfOff + 2 * i, 3, true); }
  if (N <= 2) for (let i = 0; i < N; i++) { dv.setUint16(ifd + 2 + 2 * 12 + 8 + 2 * i, 32, true); dv.setUint16(ifd + 2 + 9 * 12 + 8 + 2 * i, 3, true); }   // con 1 o 2 bandas los valores van dentro de la etiqueta (TIFF)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let b = 0; b < N; b++) dv.setFloat32(dataOff + ((j * w + i) * N + b) * 4, bandas[b](i, j), true);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
}

/** Simula el almacenamiento local, el reloj, la espera y la red */
function entorno(handlers) {
  const store = {}, llamadas = [], esperas = []; let t = 1e12;
  const sim = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const f = async (url, o) => { llamadas.push({ url, o }); const h = handlers.find(q => url.startsWith(q.url)); if (!h) throw new Error('sin ruta ' + url); return h.f(url, o, llamadas.filter(c => c.url.startsWith(h.url)).length); };
  const cfg = { fetch: f, sleep: async ms => { esperas.push(ms); t += ms; }, now: () => t, almacen: () => sim };
  return { store, llamadas, esperas, cfg, avanza: ms => { t += ms; } };
}
const TOKEN = 'https://identity.dataspace.copernicus.eu/', PROC = 'https://sh.dataspace.copernicus.eu/', STAC = 'https://stac.dataspace.copernicus.eu/', AWS = 'https://earth-search.aws.element84.com/';
const tokenOk = { url: TOKEN, f: async () => resp(200, { access_token: 'TK' + Math.random(), expires_in: 600 }) };

(async () => {
  /* ---------- Teselas, EPSG y mapeo del catálogo ---------- */
  eq(Cdse.epsgDeTesela('19JBG'), 32719, 'tesela 19J → sur'); eq(Cdse.epsgDeTesela('19NBG'), 32619, 'banda N → norte'); eq(Cdse.epsgDeTesela('xx'), null);
  const it = Cdse.itemAEscena(itemCdse(PROD, '2026-12-13T14:36:49.024000Z', 36.02, '19JBG'), [-71.24, -30.59, -71.23, -30.58]);
  eq([it.id, it.fecha, it.epsg, it.baseline, it.tile, it.proveedor, it.cubre, it.nubes], [PROD, '2026-12-13', 32719, '05.13', '19JBG', 'cdse', true, 36.02]);
  eq(it.oficial, { producto: PROD, baseline: '05.13', verificado: true }); ok(it.assets.B04 && it.assets.SCL && it.assets.red === it.assets.B04, 'assets de bandas');
  const sinAsset = itemCdse(PROD, '2026-12-13T14:36:49Z', 1, '19JBG'); sinAsset.assets = {}; eq(Cdse.itemAEscena(sinAsset).epsg, 32719, 'EPSG derivado de la tesela');
  eq(Cdse.productoDeUri(PROD + '.SAFE'), PROD);

  /* ---------- Verificación contra el catálogo oficial ---------- */
  eq(Cdse.verificarCopia(PROD + '.SAFE', '05.13', new Set([PROD])), { producto: PROD, baseline: '05.13', verificado: true });
  eq(Cdse.verificarCopia('OTRO.SAFE', '05.13', new Set([PROD])).verificado, false); eq(Cdse.verificarCopia(PROD, '05.13', null).verificado, null, 'catálogo no responde = null');

  /* ---------- Buscar: AWS verificado / no verificado, y CDSE directo ---------- */
  { const e = entorno([{ url: STAC, f: async () => resp(200, { features: [itemCdse(PROD, '2026-12-13T14:36:49Z', 36, '19JBG')], links: [] }) },
      { url: AWS, f: async () => resp(200, { features: [itemAws('S2B_19JBG_20261213_0_L2A', PROD + '.SAFE', '2026-12-13T14:36:49Z', 30), itemAws('S2A_19JBG_20261210_0_L2A', 'S2A_MSIL2A_20261210T143741_N0513_R096_T19JBG_FALSO.SAFE', '2026-12-10T14:37:41Z', 5)], links: [] }) }]);
    g.fetch = e.cfg.fetch; CdseVm._test.set(e.cfg);
    const r = await Geo.buscarEscenas(sectores, '2026-12-01', '2026-12-17', 100, 'earth-search');
    eq(r.map(x => x.fecha), ['2026-12-13'], 'la copia no verificada se omite por defecto'); eq(r.omitidas, 1);
    eq(r[0].oficial, { producto: PROD, baseline: '05.13', verificado: true });
    const r2 = await Geo.buscarEscenas(sectores, '2026-12-01', '2026-12-17', 100, 'earth-search', { incluirNoVerificadas: true });
    eq(r2.map(x => x.oficial.verificado), [true, false], 'con la opción se incluyen (la más reciente primero)');
    const r3 = await Geo.buscarEscenas(sectores, '2026-12-01', '2026-12-17', 20, 'cdse');
    eq([r3.length, r3[0].id, r3[0].proveedor, r3[0].epsg], [1, PROD, 'cdse', 32719]);
    const cuerpo = JSON.parse(e.llamadas.filter(c => c.url.startsWith(STAC)).pop().o.body); eq([cuerpo.collections, cuerpo.query['eo:cloud_cover'].lt], [['sentinel-2-l2a'], 20], 'filtro de nubes en el catálogo oficial');
    const pr = Cdse.procedencia(r3[0]); eq(pr, { src: 'cdse', prod: PROD, bl: '05.13', ver: true });
    ok(/Copernicus Data Space Ecosystem · Producto ESA S2B_MSIL2A_20261213T143649_N0513.* · línea base 05.13/.test(Cdse.etiquetaFuente(pr)), 'etiqueta oficial');
    ok(/Copia en AWS del producto oficial Copernicus \(verificado: mismo producto ESA\)/.test(Cdse.etiquetaFuente(Cdse.procedencia(r[0]))), 'etiqueta AWS verificada');
    eq(Cdse.etiquetaFuente(null), 'fuente: copia AWS (anterior a v2.43)');
    // si el catálogo oficial no responde, no se descarta nada y queda «sin verificar»
    const e2 = entorno([{ url: STAC, f: async () => resp(500, 'error') }, { url: AWS, f: async () => resp(200, { features: [itemAws('S2B_19JBG_20261213_0_L2A', PROD + '.SAFE', '2026-12-13T14:36:49Z', 30)], links: [] }) }]); g.fetch = e2.cfg.fetch; CdseVm._test.set(e2.cfg);
    const r4 = await Geo.buscarEscenas(sectores, '2026-12-01', '2026-12-17', 100, 'earth-search'); eq([r4.length, r4[0].oficial.verificado], [1, null]);
  }

  /* ---------- Credenciales, token (caché) y proveedor por defecto ---------- */
  { const e = entorno([tokenOk]); Cdse._test.set(e.cfg);
    eq(Cdse.hayCredenciales(), false); eq(Cdse.proveedorEfectivo({ proveedor: 'earth-search' }), 'earth-search'); eq(Cdse.proveedorEfectivo({ proveedor: 'cdse' }), 'earth-search', 'cdse sin credenciales no se usa');
    assert.throws(() => Cdse.guardarCredenciales('', 'x')); n++;
    Cdse.guardarCredenciales(' sh-abc ', ' secreto '); eq(Cdse.credenciales(), { id: 'sh-abc', secret: 'secreto' }); eq(Cdse.proveedorEfectivo({ proveedor: 'earth-search' }), 'cdse', 'con credenciales, Copernicus por defecto');
    eq(Cdse.proveedorEfectivo({ proveedor: 'earth-search', provElegido: true }), 'earth-search', 'lo elegido a mano se respeta'); eq(Cdse.proveedorEfectivo({}, false), 'earth-search');
    const t1 = await Cdse.token(), t2 = await Cdse.token(); eq(t1, t2); eq(e.llamadas.length, 1, 'el token se pide una sola vez');
    const q = new URLSearchParams(e.llamadas[0].o.body); eq([q.get('grant_type'), q.get('client_id'), q.get('client_secret')], ['client_credentials', 'sh-abc', 'secreto']);
    eq(e.llamadas[0].o.headers['Content-Type'], 'application/x-www-form-urlencoded');
    e.avanza(500e3); await Cdse.token(); eq(e.llamadas.length, 1, 'aún vigente (vence 600 s − 60 s)'); e.avanza(41e3); await Cdse.token(); eq(e.llamadas.length, 2, 'se renueva 60 s antes de vencer');
    ok(!JSON.stringify(e.llamadas.map(c => c.url)).includes('secreto'), 'el secret no viaja en la URL');
    Cdse.olvidarCredenciales(); eq(Cdse.hayCredenciales(), false); await assert.rejects(Cdse.token(), e => e.codigo === 'credenciales'); n++;
    // el servidor de identidad rechaza al cliente
    const e3 = entorno([{ url: TOKEN, f: async () => resp(401, { error: 'invalid_client' }) }]); Cdse._test.set(e3.cfg); Cdse.guardarCredenciales('a', 'b');
    await assert.rejects(Cdse.token(), er => er.codigo === 'credenciales' && /credenciales/.test(er.message)); n++;
  }

  /* ---------- Forma de la solicitud Process ---------- */
  eq(Cdse.ajustarCaja([399963, 6590007, 400081, 6590123]), [399960, 6590000, 400100, 6590140], 'caja ajustada a la cuadrícula de 20 m');
  { const c = Cdse.cuerpoProcess({ bbox: [399960, 6590000, 400100, 6590140], epsg: 32719, datetime: '2026-12-13T14:36:49.024Z', bandas: ['B04', 'B08', 'SCL'] });
    eq(c.input.bounds, { bbox: [399960, 6590000, 400100, 6590140], properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/32719' } });
    eq(c.input.data[0].type, 'sentinel-2-l2a'); eq(c.input.data[0].dataFilter, { timeRange: { from: '2026-12-13T14:06:49Z', to: '2026-12-13T15:06:49Z' }, mosaickingOrder: 'mostRecent' }, 'ventana ±30 min');
    eq([c.output.resx, c.output.resy, c.output.responses[0].format.type], [10, 10, 'image/tiff']);
    ok(c.evalscript.startsWith('//VERSION=3') && c.evalscript.includes('"B04", "B08", "SCL", "dataMask"') && c.evalscript.includes('sampleType: "FLOAT32"') && c.evalscript.includes('bands: 4'), 'evalscript V3, FLOAT32, bandas + dataMask'); }

  /* ---------- Solicitudes: 429 con Retry-After, 401 con renovación, cuota agotada, errores del servidor ---------- */
  { const cuerpo = { x: 1 };
    let e = entorno([tokenOk, { url: PROC, f: async (u, o, k) => k === 1 ? resp(429, 'rate', { 'retry-after': '7' }) : k === 2 ? resp(503, 'x') : resp(200, new ArrayBuffer(8), { 'x-processingunits-spent': '0.31' }) }]); Cdse._test.set(e.cfg); Cdse.guardarCredenciales('a', 'b');
    let r = await Cdse.pedir(cuerpo); eq(r.pu, 0.31, 'unidades de proceso leídas del encabezado'); eq(e.esperas[0], 7000, 'respeta Retry-After'); ok(e.esperas[1] >= 1500, 'espera creciente tras un 5xx'); eq(Cdse.uso.pu, 0.31);
    ok(e.llamadas.find(c => c.url.startsWith(PROC)).o.headers.Authorization.startsWith('Bearer TK'), 'Bearer');
    e = entorno([tokenOk, { url: PROC, f: async () => resp(429, 'x') }]); Cdse._test.set(e.cfg); Cdse.guardarCredenciales('a', 'b');
    await assert.rejects(Cdse.pedir(cuerpo, 3), er => er.codigo === 'cuota' && /cuota|límite/.test(er.message)); n++; eq(e.llamadas.filter(c => c.url.startsWith(PROC)).length, 3, 'reintenta y se rinde');
    e = entorno([tokenOk, { url: PROC, f: async (u, o, k) => k === 1 ? resp(401, 'x') : resp(200, new ArrayBuffer(1)) }]); Cdse._test.set(e.cfg); Cdse.guardarCredenciales('a', 'b');
    await Cdse.pedir(cuerpo); eq(e.llamadas.filter(c => c.url.startsWith(TOKEN)).length, 2, 'un 401 renueva el token una vez');
    e = entorno([tokenOk, { url: PROC, f: async () => resp(401, 'x') }]); Cdse._test.set(e.cfg); Cdse.guardarCredenciales('a', 'b');
    await assert.rejects(Cdse.pedir(cuerpo), er => er.codigo === 'credenciales'); n++;
    e = entorno([tokenOk, { url: PROC, f: async () => resp(400, { error: { message: 'Invalid bbox' } }) }]); Cdse._test.set(e.cfg); Cdse.guardarCredenciales('a', 'b');
    await assert.rejects(Cdse.pedir(cuerpo), er => /400/.test(er.message)); n++; }

  /* ---------- Lectura: trozos de 2500 px y unión de bandas ---------- */
  { const e = entorno([tokenOk, { url: PROC, f: async (u, o) => { const b = JSON.parse(o.body), [x0, y0, x1, y1] = b.input.bounds.bbox, w = (x1 - x0) / 10, h = (y1 - y0) / 10;
      return resp(200, tiffFloat(w, h, [(i, j) => (x0 + i * 10) / 1e6, (i, j) => (y1 - j * 10) / 1e7, () => 4, () => 1])); } }]); Cdse._test.set(e.cfg); Cdse.guardarCredenciales('a', 'b'); g.GeoTIFF = require('../vendor/geotiff.js'); CdseVm._test.set(e.cfg); Cdse.guardarCredenciales('a', 'b');
    const gEsc = { epsg: 32719, datetime: '2026-12-13T14:36:49Z', fecha: '2026-12-13' };
    const v = await CdseVm.leerBandas(gEsc, [400003, 6590005, 400003 + 26000, 6590125], ['B04', 'B08', 'SCL']);
    eq([v.B04.w, v.B04.h, v.B04.ox, v.B04.oy, v.B04.rx, v.B04.ry], [2602, 14, 400000, 6590140, 10, -10], 'ventana de 2602 × 14 px alineada a 20 m');
    eq(e.llamadas.filter(c => c.url.startsWith(PROC)).length, 2, 'se divide en dos solicitudes (2500 + 102 px)');
    const px = (i, j) => [v.B04.data[j * v.B04.w + i], v.B08.data[j * v.B08.w + i]]; ok(Math.abs(px(2550, 3)[0] - (400000 + 25500) / 1e6) < 1e-6 && Math.abs(px(2550, 3)[1] - (6590140 - 30) / 1e7) < 1e-6, 'el segundo trozo queda en su lugar'); ok(Math.abs(px(10, 0)[0] - 400100 / 1e6) < 1e-6, 'primer trozo');
    eq(v.SCL.data[5], 4); }

  /* ---------- De punta a punta: indicesEscena con el lector de Copernicus ---------- */
  { const e = entorno([tokenOk, { url: PROC, f: async (u, o) => { const b = JSON.parse(o.body), [x0, y0, x1, y1] = b.input.bounds.bbox, w = (x1 - x0) / 10, h = (y1 - y0) / 10, bs = (b.evalscript.match(/bands: \[([^\]]*)\]/)[1].match(/"(\w+)"/g) || []).map(s => s.replace(/"/g, ''));
      const val = { B02: 0.05, B03: 0.08, B04: 0.06, B05: 0.12, B06: 0.3, B07: 0.34, B08: 0.4, B8A: 0.38, B11: 0.2, B12: 0.1, SCL: 4, dataMask: 1 };
      return resp(200, tiffFloat(w, h, bs.map(k => () => val[k])), { 'x-processingunits-spent': '0.02' }); } }]); g.fetch = e.cfg.fetch; CdseVm._test.set(e.cfg); CdseVm.guardarCredenciales('a', 'b');
    const esc = CdseVm.itemAEscena(itemCdse(PROD, '2026-12-13T14:36:49.024000Z', 10, '19JBG'), [-71.24, -30.59, -71.23, -30.58]);
    const r = await Geo.indicesEscena(esc, sectores, ['ndvi'], null, {});
    ok(r.pix.length > 50, 'hay píxeles'); ok(r.pix.every(p => Math.abs(p.v - (0.4 - 0.06) / (0.4 + 0.06)) < 1e-3), 'NDVI = (NIR − Rojo)/(NIR + Rojo) con la reflectancia entregada sin más escala ni desplazamiento');
    eq(r.proc, { src: 'cdse', prod: PROD, bl: '05.13', ver: true }, 'la fecha guarda producto y línea base'); eq(r.porSector.s1.nubes, 0);
    ok(e.llamadas.filter(c => c.url.startsWith(PROC)).length === 1, 'una sola solicitud con todas las bandas');
    const nub = await Geo.nubesSectoresEscena(esc, sectores, 0); ok(nub && nub.porSector.s1.total > 50 && nub.porSector.s1.nubes === 0, 'la revisión de nubes lee solo la SCL'); }

  /* ---------- «Recalcular con Copernicus»: solo fechas de otra fuente ---------- */
  { const P = { ndvi: { porSector: { a: { serie: [{ fecha: '2026-12-13', fuente: 'Sentinel-2' }, { fecha: '2026-12-08', fuente: 'Sentinel-2' }, { fecha: '2026-12-03', fuente: 'Sentinel-2' }, { fecha: '2026-06-01', fuente: 'Sentinel-2' }] } }, proc: { '2026-12-13': { src: 'cdse', prod: PROD, bl: '05.13' }, '2026-12-08': { src: 'aws', ver: true } } } };
    const esc = f => ({ id: 'x' + f, fecha: f, proveedor: 'cdse' }), lista = ['2026-12-13', '2026-12-08', '2026-12-03', '2026-06-01', '2026-12-16'].map(esc);
    eq(Auto.fechasParaCdse(P, lista, '2026-07-01').map(x => [x.fecha, x.forzar]), [['2026-12-08', true], ['2026-12-03', true]], 'ya-Copernicus, sin calcular y temporadas anteriores quedan fuera');
    eq(Auto.fechasParaCdse(P, lista.map(x => Object.assign({}, x, { proveedor: 'earth-search' })), '2026-07-01'), [], 'solo con escenas de Copernicus'); }

  console.log('cdse_v243: ' + n + ' comprobaciones ok');
})().catch(e => { console.error('tras ' + n + ' comprobaciones:', e); process.exit(1); });

// v2.43.1 · si las credenciales fallan, en esta sesión se vuelve a la copia AWS verificada (los índices no se detienen)
(async () => {
  const C = require('../js/cdse.js'); const mem = {};
  global.localStorage = global.localStorage || { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
  let t = 1e12; C._test.set({ now: () => t, fetch: async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}) }) });
  C.guardarCredenciales && C.guardarCredenciales('id-x', 'secreto-x');
  if (C.hayCredenciales()) {
    require('assert').strictEqual(C.proveedorEfectivo({ proveedor: 'cdse' }), 'cdse');
    await C.token(true).catch(() => {});
    require('assert').ok(C.fallaActual(), 'marca la falla');
    require('assert').strictEqual(C.proveedorEfectivo({ proveedor: 'cdse' }), 'earth-search', 'vuelve a la copia AWS verificada');
    t += 31 * 60000; require('assert').strictEqual(C.proveedorEfectivo({ proveedor: 'cdse' }), 'cdse', 'reintenta después de 30 min');
    console.log('ok · respaldo automático si Copernicus falla');
  } else console.log('(sin almacenamiento en node: se omite la prueba de respaldo)');
})().catch(e => { console.error(e); process.exit(1); });
