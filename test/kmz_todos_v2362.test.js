// Pruebas v2.36.2: puntos de muestreo de TODOS los sectores a la vez (N por sector) y un único KMZ con una carpeta por sector.
// Uso: node test/kmz_todos_v2362.test.js
const assert = require('assert'), M = require('../js/muestreo.js'), X = require('../js/exportar.js'), K = require('../js/kml.js');
const N = 4, nombres = ['Sector 1', 'Sector 2', 'Sector 5'];
function grilla(w, h, res) { const px = [], py = [], lab = [], vals = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { px.push(i * res); py.push(j * res); lab.push(i < w * 0.7 ? 0 : 1); vals.push(0.5 + (i < w * 0.7 ? 0 : 0.2) + 0.01 * ((i * 7 + j * 3) % 5)); } return { px, py, lab, vals, res }; }
(async () => {
  const sectores = nombres.map((nom, k) => {
    const G = grilla(40 + 5 * k, 40, 10), r = M.generarMayor(G, { n: N, sepM: 20, areaHa: { 0: 20, 1: 5 } });
    assert.strictEqual(r.puntos.length, N, nom + ': N puntos');
    const lon0 = -71.3 + 0.01 * k, lat0 = -30.7, pts = r.puntos.map(q => ({ n: q.n, zona: q.zona, lat: lat0 + q.y / 111320, lon: lon0 + q.x / 96000, valor: q.valor, zonaHa: q.areaHa }));
    const geom = { type: 'Polygon', coordinates: [[[lon0, lat0], [lon0 + 0.004, lat0], [lon0 + 0.004, lat0 + 0.004], [lon0, lat0 + 0.004], [lon0, lat0]]] };
    return { nombre: nom, geom, set: { etiqueta: 'NDVI · 2026-12-01', fecha: '2026-12-01', puntos: pts } };
  });
  const nums = X.numerosSector(nombres); assert.deepStrictEqual(nums, [1, 2, 5]);
  sectores.forEach((s, i) => { s.num = nums[i]; s.color = X.COLORES_SECTOR[i % X.COLORES_SECTOR.length]; });
  const kmz = X.kmzMuestreo(sectores, { nombre: 'Puntos de muestreo Finca', contorno: true });
  assert(kmz[0] === 0x50 && kmz[1] === 0x4b, 'ZIP');
  const ab = await K.abrirKMZ(kmz), kml = ab.kml;
  const carpetas = kml.split('<Folder>').slice(1); assert.strictEqual(carpetas.length, nombres.length, 'una carpeta por sector');
  carpetas.forEach((c, i) => { assert.strictEqual((c.match(/<Placemark><name>S\d+-P\d+/g) || []).length, N, 'N placemarks en ' + nombres[i]); assert(new RegExp(`S${nums[i]}-P1`).test(c)); assert(/<Polygon>/.test(c), 'contorno'); });
  assert(!/<Polygon>/.test(X.kmlMuestreo(sectores.map(s => Object.assign({}, s, { geom: null })), { contorno: false })), 'sin contorno');
  assert(/<Style id="sec3">/.test(kml));
  require('fs').writeFileSync('/tmp/m3_prueba_nodo.kmz', kmz);
  console.log('kmz todos v2.36.2 ok ·', nombres.length, 'carpetas ×', N, 'puntos');
})().catch(e => { console.error(e); process.exit(1); });
