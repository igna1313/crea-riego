// Pruebas v2.36: mosaico de escenas de la misma fecha (Sentinel-2 simulado, sin red), relleno con otra fecha, % de cobertura, celdas sin dato y KMZ de puntos de muestreo.
// Uso: node test/mosaico_v236.test.js
const assert = require('assert');
const lib = require('../scripts/precalcular_lib.js'), L = lib.cargar(), { Geo, Engine: E } = L, Au = require('../js/auto.js'), X = require('../js/exportar.js');

// ---- Escenas simuladas: imagen de 6 km × 6 km alrededor de un punto de Ovalle (UTM 19S). B04/B08 a 10 m, SCL a 20 m.
const pr = Geo.projector(32719), [CX, CY] = pr.fwd(-71.40, -30.70), OX = Math.floor(CX / 10) * 10 - 3000, OY = Math.floor(CY / 10) * 10 + 3000, N = 600;
const imagenes = {};   // href → { res, f(col,row) → valor }
const g = L.contexto; g.GeoTIFF = { fromUrl: async href => { const im = imagenes[href]; if (!im) throw new Error('sin imagen ' + href); return { getImage: async () => ({
  getOrigin: () => [OX, OY], getResolution: () => [im.res, -im.res], getWidth: () => N * 10 / im.res, getHeight: () => N * 10 / im.res,
  readRasters: async ({ window: [x0, y0, x1, y1] }) => { const o = new Uint16Array((x1 - x0) * (y1 - y0)); for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) o[(j - y0) * (x1 - x0) + (i - x0)] = im.f(i, j); return o; } }) }; } };
/** escena: valido(xm) → ¿hay dato en la columna xm (en metros desde el borde oeste)?; nube(xm, ym) → clase SCL de nube (9) en ese punto */
function escena(id, fecha, valido, nube, extra) {
  const pref = id + ':'; nube = nube || (() => false);
  imagenes[pref + 'B04'] = { res: 10, f: (i, j) => valido(i * 10, j * 10) ? 800 : 0 };
  imagenes[pref + 'B08'] = { res: 10, f: (i, j) => valido(i * 10, j * 10) ? 3200 : 0 };
  imagenes[pref + 'SCL'] = { res: 20, f: (i, j) => !valido(i * 20, j * 20) ? 0 : nube(i * 20, j * 20) ? 9 : 4 };
  return Object.assign({ id, fecha, nubes: 5, epsg: 32719, cubre: true, baseline: '05.00', offsetAplicado: true, proveedor: 'earth-search', tile: id.slice(0, 5), assets: { B04: { href: pref + 'B04' }, B08: { href: pref + 'B08' }, SCL: { href: pref + 'SCL' } } }, extra || {});
}
const cuadrado = (xm, ym, lado) => { const [lo0, la0] = pr.inv(OX + xm, OY - ym), [lo1, la1] = pr.inv(OX + xm + lado, OY - ym - lado); return { type: 'Polygon', coordinates: [[[lo0, la0], [lo1, la0], [lo1, la1], [lo0, la1], [lo0, la0]]] }; };
const SEC = [{ id: 's1', nombre: 'Sector 1', geom: cuadrado(2000, 2000, 1000) }];   // 1 km × 1 km = 10 000 píxeles
const OPC = { margenM: 0, dilatar: 0, interpolar: false };   // v2.36.1: sin interpolar, para medir solo el mosaico y el relleno

(async () => {
  // 1) Una sola escena con la mitad oeste sin dato: queda ~50 % de cobertura (el defecto de v2.35)
  const A = escena('AAAAA_t1', '2026-10-24', xm => xm >= 2500);   // sin dato al oeste de x = 2500 m (borde del barrido)
  let r = await Geo.indicesEscena(A, SEC, ['ndvi'], null, OPC); let q = r.porSector.s1;
  assert(Math.abs(q.vals.length / q.total - 0.5) < 0.03, 'sola escena: ~50 % de cobertura ' + q.vals.length / q.total); assert(q.sinDato > 4500 && q.nubes === 0, 'lo que falta es sin dato, no nube: ' + q.sinDato + '/' + q.nubes);
  // 2) Mosaico con la escena vecina (otro tile, misma fecha) que sí tiene dato al oeste: cobertura completa
  const B = escena('BBBBB_t2', '2026-10-24', xm => xm < 2600);
  A.mosaico = [B]; r = await Geo.indicesEscena(A, SEC, ['ndvi'], null, OPC); q = r.porSector.s1;
  assert.strictEqual(q.vals.length, q.total, 'mosaico: 100 % de cobertura'); assert.strictEqual(q.sinDato, 0); assert.strictEqual(q.nubes, 0);
  assert.strictEqual(r.escenasUsadas.length, 2, 'se usaron las dos escenas'); assert(q.vals.every(v => Math.abs(v - 0.6) < 1e-6), 'NDVI = (3200-800)/(3200+800) = 0,6 sin cambiar el algoritmo');
  // 3) Preferir válido sobre nube: nube en la escena principal, despejado en la vecina
  const A2 = escena('AAAAA_t1', '2026-10-24', () => true, (xm, ym) => xm >= 2200 && xm < 2600 && ym >= 2200 && ym < 2600);
  r = await Geo.indicesEscena(A2, SEC, ['ndvi'], null, OPC); q = r.porSector.s1; assert(q.nubes > 1400, 'sin mosaico la nube tapa ' + q.nubes);
  A2.mosaico = [escena('BBBBB_t2', '2026-10-24', () => true)]; r = await Geo.indicesEscena(A2, SEC, ['ndvi'], null, OPC); q = r.porSector.s1; assert.strictEqual(q.nubes, 0, 'con mosaico la nube desaparece'); assert.strictEqual(q.vals.length, q.total);
  // 4) Nube real en todas las escenas: queda como nube; sin dato en todas: queda como sin dato; la nube manda sobre el sin dato
  const A3 = escena('AAAAA_t1', '2026-10-24', xm => xm >= 2300, (xm, ym) => xm >= 2300 && xm < 2500), B3 = escena('BBBBB_t2', '2026-10-24', xm => xm >= 2300 && xm < 2500, () => true); A3.mosaico = [B3];
  const nb = await Geo.nubesSectoresEscena(A3, SEC, 0), n3 = nb.porSector.s1; assert(n3.total > 9900 && n3.total <= 10100); assert(n3.sinDato > 2800 && n3.sinDato < 3100 && n3.nubes > 1900 && n3.nubes < 2100, `sin dato ${n3.sinDato} nube ${n3.nubes}`);
  const un = await Geo.nubesSectorEscena(A3, SEC[0], 0); assert(Math.abs(un.pct - (n3.nubes + n3.sinDato) / n3.total * 100) < 1e-9, 'nubesSectorEscena = nube + sin dato');
  // 5) Relleno con otra fecha (≤ 10 días): una nube que ninguna escena de la fecha despeja se rellena con la fecha cercana y queda marcada
  const hueco = (xm, ym) => xm >= 2400 && xm < 2700 && ym >= 2400 && ym < 2700;
  const D1 = escena('DDDDD_t1', '2026-10-24', () => true, hueco), D2 = escena('EEEEE_t1', '2026-10-29', () => true, hueco), D3 = escena('FFFFF_t1', '2026-10-27', () => true);
  r = await Geo.indicesEscena(D1, SEC, ['ndvi'], null, OPC); q = r.porSector.s1; assert(q.nubes > 800 && !q.rellenados);
  const vec = Geo.vecinasRelleno([D1, D2, D3], '2026-10-24', 10, 3); assert.deepStrictEqual(vec.map(e => e.fecha), ['2026-10-27', '2026-10-29'], 'vecinas por cercanía');
  r = await Geo.indicesEscena(D1, SEC, ['ndvi'], null, Object.assign({}, OPC, { rellenoEscenas: vec })); q = r.porSector.s1;
  assert.strictEqual(q.vals.length, q.total, 'relleno: cobertura completa'); assert(q.rellenados > 800 && q.relleno['2026-10-27'] === q.rellenados, 'todo desde la fecha más cercana: ' + JSON.stringify(q.relleno)); assert(r.pix.filter(p => p.f).length === q.rellenados);
  assert.strictEqual(Geo.vecinasRelleno([D2], '2026-10-10', 10, 3).length, 0, 'más de 10 días: no se usa');
  // 6) evaluarNubes: lo sin dato no cuenta como nube y un sector casi sin dato no se calcula
  let ev = Au.evaluarNubes({ a: { total: 1000, nubes: 100, sinDato: 400 } }, 20); assert(Math.abs(ev.pct - 100 / 600 * 100) < 1e-9 && ev.aceptada);
  ev = Au.evaluarNubes({ a: { total: 1000, nubes: 0, sinDato: 600 }, b: { total: 1000, nubes: 0, sinDato: 0 } }, 20); assert.deepStrictEqual(ev.sids, ['b'], 'sector con > 50 % sin dato se omite (saldría casi vacío)');
  assert(!Au.evaluarNubes({ a: { total: 1000, nubes: 0, sinDato: 1000 } }, 20).aceptada);
  assert.strictEqual(Au.evaluarNubes({ a: { total: 1000, nubes: 100 } }, 20).pct, 10, 'sin campo sinDato = comportamiento anterior');
  // 7) Cobertura de las escenas del catálogo: unión de cajas
  assert(Geo.cubreUnion([[-72, -31, -71, -30.5], [-71.1, -31, -70, -30.5]], [-71.5, -30.9, -70.5, -30.6]), 'dos tiles juntos cubren'); assert(!Geo.cubreUnion([[-72, -31, -71, -30.5]], [-71.5, -30.9, -70.5, -30.6]));
  // 8) Celdas sin dato del mapa guardado (lo que se raya en gris), sin contar el margen interior
  const m = { epsg: 32719, res: 10, sids: ['s1'], pix: r.pix.filter(p => p.x < OX + 2500).map(p => [p.x, p.y, p.v, 0, 0]), margen: { s1: 0 } };
  const ce = Geo.celdasSinDato(m, SEC); assert(Math.abs(ce.porSector.s1.sin / ce.porSector.s1.total - 0.5) < 0.03, 'la mitad este está sin dato: ' + ce.sin + '/' + ce.total);
  // 9) KMZ de puntos de muestreo: ZIP válido con doc.kml bien formado
  const sets = [0, 1, 2].map(i => ({ nombre: 'Sector ' + (i + 1), geom: SEC[0].geom, set: { etiqueta: 'NDVI · 2026-10-24', fecha: '2026-10-24', puntos: [1, 2, 3].map(n => ({ n, zona: n % 2, zonaHa: 1.234, lat: -30.7 - n * 1e-4, lon: -71.4 + n * 1e-4, valor: 0.5 + n / 100 })) } }));
  const kmz = X.kmzMuestreo(sets, { nombre: 'Prueba & "KMZ"' }), kml = X.kmlMuestreo(sets, { contorno: false });
  assert(kmz instanceof Uint8Array && kmz[0] === 0x50 && kmz[1] === 0x4b, 'firma ZIP'); assert(!/<Polygon>/.test(kml), 'sin contorno si se pide'); assert(/<Polygon>/.test(X.kmlMuestreo(sets)), 'contorno por defecto');
  assert(/S1-P1/.test(kml) && /S3-P3/.test(kml)); assert.deepStrictEqual(X.numerosSector(['Sector 1', 'Sector 2']), [1, 2]); assert.deepStrictEqual(X.numerosSector(['Lote A', 'Lote B']), [1, 2]); assert.deepStrictEqual(X.numerosSector(['1A', '1B']), [1, 2], 'si el número se repite, se usa el orden');
  const K = require('../js/kml.js'), ab = await K.abrirKMZ(kmz); assert(ab.kml && /<kml/.test(ab.kml), 'js/kml.js abre el KMZ');
  const pm = K.parseKML ? K.parseKML(ab.kml) : null; if (pm) { const s = JSON.stringify(pm); assert(/S2-P2/.test(s), 'el lector de KML del repositorio ve los puntos'); }
  console.log('mosaico v2.36 ok · cobertura sola escena', Math.round(100 * 0.5) + '% → mosaico 100% · relleno', q.rellenados, 'px · KMZ', kmz.length, 'bytes');
  require('fs').writeFileSync('/tmp/m1_prueba.kmz', kmz);
})().catch(e => { console.error(e); process.exit(1); });
