/* Water Budget · Precálculo en la nube (C3): carga en Node EL MISMO código del navegador (js/engine.js, js/geo.js, js/auto.js, js/almacen.js)
 * para que los índices por sector se calculen con exactamente el mismo algoritmo (máscara SCL dilatada, margen interior, offset BOA).
 * Solo se simulan las bibliotecas externas (geotiff, proj4 desde /vendor) y un IO mínimo. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const raiz = path.join(__dirname, '..');
function cargar() {
  const g = {}; g.window = g; g.globalThis = g; g.self = g;
  Object.assign(g, { console, fetch: globalThis.fetch, setTimeout, clearTimeout, URL, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Uint8Array, Float32Array, Float64Array, Uint16Array, Int32Array, Uint8ClampedArray, Math, JSON, Date, Promise, Map, Set, Array, Object, String, Number, isFinite, parseFloat, parseInt, Buffer, btoa, atob });
  g.navigator = { onLine: true, userAgent: 'precalcular' };
  g.document = { createElement: () => ({ style: {}, appendChild() { } }), querySelector: () => null, body: { classList: { toggle() { } } } };
  g.IO = { CDN: {}, loadScript: async () => { } };
  const ctx = vm.createContext(g);
  const correr = f => vm.runInContext(fs.readFileSync(path.join(raiz, f), 'utf8'), ctx, { filename: f });
  if (typeof globalThis.Worker === 'undefined') globalThis.Worker = function () { throw new Error('sin workers'); };
  if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;
  g.GeoTIFF = require('../vendor/geotiff.js'); g.proj4 = require('../vendor/proj4.js'); // son UMD: en Node exportan igual que en el navegador
  correr('js/engine.js'); correr('js/almacen.js'); correr('js/cdse.js'); correr('js/geo.js');
  // js/auto.js depende de la interfaz (APP); solo se necesitan sus funciones puras, que exporta como módulo de Node
  const Auto = require('../js/auto.js'), S = require('../js/state.js');
  return { Geo: g.Geo, Engine: g.Engine, Almacen: g.Almacen, Auto, Estado: S, contexto: g };
}
/** Lo que el navegador calcula para una escena y una lista de sectores (misma llamada que js/auto.js › procesar). */
async function calcularEscena(L, P, esc, cfg, dil, margenM) {
  const { Geo, Auto, Engine } = L;
  const faltan = Auto.sectoresFaltantes(P, esc.fecha);
  if (!faltan.length) return { estado: 'ok', pct: null, res: null };
  if (esc.cubre === false) return { estado: 'fuera', pct: esc.nubes, res: null };
  let sids, pct;
  const nub = await Geo.nubesSectoresEscena(esc, faltan, dil);
  if (nub) { const ev = Auto.evaluarNubes(nub.porSector, cfg.umbral, Auto.MIN_PIX); pct = ev.pct; if (!ev.aceptada) return { estado: 'nublada', pct, res: null }; sids = new Set(ev.sids); }
  else { pct = esc.nubes; if (pct > cfg.umbral) return { estado: 'nublada', pct, res: null }; sids = new Set(faltan.map(s => s.id)); }
  const sel = faltan.filter(s => sids.has(s.id));
  const res = await Geo.indicesEscena(esc, sel, P.ndvi.indicesSel || Engine.INDICES_CLAVES, null, { margenM, dilatar: dil });
  const firmas = {}; sel.forEach(s => { firmas[s.id] = Auto.firmaGeom(s.geom); });
  return { estado: 'ok', pct, res, firmas };
}
/** Revisa una finca (objeto P ya leído): busca escenas nuevas y devuelve los resultados por escena listos para guardar.
 *  Misma lógica de selección que el navegador (Auto.config / pendientes). `omitir`: ids de escena que ya tienen resultado en la nube.
 *  Devuelve [{ id, fecha, estado, json }] (solo 'ok' y 'nublada'; 'fuera' y errores los resuelve el navegador). */
async function precalcularFinca(L, P, hoy, opts) {
  opts = opts || {}; const { Geo, Auto } = L;
  if (L.Engine && L.Engine.registrarIndicesUsuario) L.Engine.registrarIndicesUsuario(P.ndvi && P.ndvi.indicesUsuario);   // v2.46: índices propios de la finca
  const au = (P.ndvi && P.ndvi.auto) || {}; if (!au.precalcular || au.activo === false) return [];
  const secs = (P.sectores || []).filter(s => s.geom); if (!secs.length) return [];
  const cfg = Auto.config(au, hoy), n = P.ndvi || {};
  const margenM = Math.max(0, Math.min(50, +(n.margenM ?? 5))), dil = Math.max(0, Math.min(2, Math.round(+(n.dilatarNubes ?? 1))));
  const escenas = opts.escenas || await Geo.buscarEscenas(secs, cfg.desde, hoy, 100, n.proveedor || 'earth-search');
  const omitir = new Set(opts.omitir || []), out = [];
  const cola = Auto.pendientes(escenas, au, cfg.umbral).filter(e => !omitir.has(e.id) && !omitir.has(L.Almacen.idSeguro(e.id))).slice(0, opts.max || 6);
  for (const e of cola) {
    let r; try { r = await calcularEscena(L, P, e, cfg, dil, margenM); } catch (er) { console.warn('precalcular', e.id, er.message); continue; }
    if (r.estado !== 'ok' && r.estado !== 'nublada') continue;
    if (r.estado === 'ok' && !r.res) continue;
    out.push({ id: e.id, fecha: e.fecha, estado: r.estado, json: JSON.stringify({ k: e.id, v: { estado: r.estado, pct: r.pct, res: r.res, firmas: r.firmas, umbral: cfg.umbral, dil, mos: Auto.MOSAICO_V, fecha: e.fecha, calculado: new Date().toISOString() } }) });
  }
  return out;
}
module.exports = { cargar, calcularEscena, precalcularFinca };
