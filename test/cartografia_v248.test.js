// v2.48 · Descargar cartografía: raster desde los píxeles de una capa, GeoTIFF float32 georreferenciado, reproyección a lat/lon, KML y CSV
const assert = require('assert');
global.Worker = global.Worker || class { };   // geotiff.js (solo para leer y verificar el archivo escrito) espera Worker
const C = require('../js/cartografia.js'), G = require('../vendor/geotiff.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= (t ?? 1e-9), `${m || ''} ${a} ≠ ${b}`);

// capa de prueba: 6 × 4 píxeles de 10 m (UTM 19 S), dos sectores, un hueco
const pix = [], vals = [];
for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { pix.push([280005 + i * 10, 6610005 + j * 10, i < 3 ? 0 : 1]); vals.push(i === 1 && j === 2 ? null : +(0.3 + i * 0.05 + j * 0.01).toFixed(3)); }

// 1) raster norte-arriba: fila 0 = y más alta, columna 0 = x más baja; bordes en las esquinas de los píxeles
const r = C.rasterDeCapa(pix, vals, 10, null);
assert.strictEqual(r.w, 6); assert.strictEqual(r.h, 4); assert.strictEqual(r.x0, 280000); assert.strictEqual(r.y0, 6610040); assert.strictEqual(r.n, 23);
near(r.data[0], 0.33, 1e-6, 'esquina NO'); near(r.data[3 * 6 + 5], 0.55, 1e-6, 'esquina SE'); assert.ok(isNaN(r.data[1 * 6 + 1]), 'hueco');
// solo un sector
const r1 = C.rasterDeCapa(pix, vals, 10, new Set([1])); assert.strictEqual(r1.w, 3); assert.strictEqual(r1.x0, 280030); assert.strictEqual(r1.n, 12);
assert.strictEqual(C.rasterDeCapa(pix, vals.map(() => null), 10, null), null);
const rg = C.rangoRobusto(r.data); assert.ok(rg[0] >= 0.3 && rg[1] <= 0.59 && rg[0] < rg[1]);

// 2) GeoTIFF: se lee de vuelta con geotiff.js con la misma georreferencia, EPSG y valores (sin dato = −9999)
(async () => {
  const u8 = C.geotiff(r, { epsg: 32719, descripcion: 'NDVI · Vigor general · Finca Ñandú' });
  assert.strictEqual(u8[0], 0x49); assert.strictEqual(u8[2], 42);
  const t = await G.fromArrayBuffer(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength)), im = await t.getImage();
  assert.strictEqual(im.getWidth(), 6); assert.strictEqual(im.getHeight(), 4);
  assert.deepStrictEqual(im.getOrigin().slice(0, 2), [280000, 6610040]); assert.deepStrictEqual(im.getResolution().slice(0, 2), [10, -10]);
  assert.strictEqual(im.getGDALNoData(), -9999); const gk = im.getGeoKeys(); assert.strictEqual(gk.ProjectedCSTypeGeoKey, 32719); assert.strictEqual(gk.GTModelTypeGeoKey, 1); assert.strictEqual(gk.GTRasterTypeGeoKey, 1);
  const ras = (await im.readRasters())[0]; for (let i = 0; i < ras.length; i++) { if (isNaN(r.data[i])) assert.strictEqual(ras[i], -9999); else near(ras[i], r.data[i], 1e-6); }
  assert.ok(/^NDVI - Vigor general - Finca Nandu$/.test(im.fileDirectory.ImageDescription.replace(/\0+$/, "")), 'descripción ASCII: ' + im.fileDirectory.ImageDescription);
  // geográfico (EPSG:4326)
  const ug = C.geotiff({ w: 2, h: 1, x0: -71.2, y0: -30.6, res: 0.0001, data: new Float32Array([1, 2]) }, { epsg: 4326 }), ig = await (await G.fromArrayBuffer(ug.buffer)).getImage();
  assert.strictEqual(ig.getGeoKeys().GeographicTypeGeoKey, 4326); assert.strictEqual(ig.getGeoKeys().GTModelTypeGeoKey, 2);

  // 3) reproyección a lat/lon con una proyección lineal de prueba: cada celda cae en su valor
  const inv = (x, y) => [-71 + (x - 280000) / 100000, -30.6 + (y - 6610000) / 110000], fwd = (lo, la) => [280000 + (lo + 71) * 100000, 6610000 + (la + 30.6) * 110000];
  const ll = C.reproyectarLonLat(r, inv, fwd, { factor: 2 });
  assert.strictEqual(ll.w, 12); assert.strictEqual(ll.h, 8); near(ll.bbox[0], -71, 1e-9); near(ll.bbox[3], inv(0, 6610040)[1], 1e-9);
  near(ll.data[0], r.data[0], 1e-6); near(ll.data[ll.w * ll.h - 1], r.data[r.w * r.h - 1], 1e-6); assert.ok(isNaN(ll.data[(1 * 2) * 12 + 1 * 2]), 'hueco reproyectado');
  // colores: sin dato transparente, extremos con la paleta
  const rgba = C.colorear(new Float32Array([0, 1, NaN]), [0, 1], t => [Math.round(255 * t), 0, 0]);
  assert.deepStrictEqual(Array.from(rgba), [0, 0, 0, 255, 255, 0, 0, 255, 0, 0, 0, 0]);

  // 4) KML: imagen, caja lat/lon, leyenda y bordes; texto escapado
  const k = C.kml({ nombre: 'CEM <prueba> & suelo', bbox: [-71.1, -30.7, -71, -30.6], imagen: 'mapa.png', leyenda: 'leyenda.png', sectores: [{ nombre: 'Sector 1', anillos: [[[-71.05, -30.65], [-71.04, -30.65], [-71.04, -30.64], [-71.05, -30.65]]] }] });
  assert.ok(k.startsWith('<?xml') && /<GroundOverlay>/.test(k) && /<north>-30.6000000<\/north>/.test(k) && /<west>-71.1000000<\/west>/.test(k));
  assert.ok(/<href>leyenda.png<\/href>/.test(k) && /<LineString>/.test(k) && /CEM &lt;prueba&gt; &amp; suelo/.test(k));

  // 5) CSV: un punto por píxel con dato, del sector pedido
  const csv = C.filasCSV(pix, vals, new Set([0]), ['Sector 1', 'Sector 2'], inv, 'NDVI').split('\n');
  assert.strictEqual(csv[0], 'x_utm;y_utm;lon;lat;sector;NDVI'); assert.strictEqual(csv.length, 1 + 11); assert.ok(csv.slice(1).every(l => l.split(';')[4] === 'Sector 1'));
  assert.strictEqual(C.nombreArchivo('Finca Ñandú · NDVI 2026-12-20 / campo'), 'Finca_Nandu_NDVI_2026-12-20_campo');
  console.log('cartografia_v248 OK · GeoTIFF', u8.length, 'bytes');
})().catch(e => { console.error(e); process.exit(1); });
