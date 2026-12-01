// Pruebas de js/kml.js (lector ZIP, parser KML, polígonos → puntos, imagen + leyenda, resumen, sectores por nombre). Uso: node test/kml.test.js
const assert = require('assert'), fs = require('fs'), path = require('path'), K = require('../js/kml.js'), G = require('./datos/generar_kmz.js');
(async () => {
  const dir = path.join(__dirname, 'datos'), { P, caja } = G.crear(dir);
  const abrir = async n => K.abrirKMZ(new Uint8Array(fs.readFileSync(path.join(dir, n))));
  // --- ZIP: deflate (8) y store (0)
  const ov = await abrir('cem_overlay.kmz'); assert(/GroundOverlay/.test(ov.kml)); assert(ov.imagenes['files/cem.png'] && ov.imagenes['files/cem.png'][1] === 80, 'PNG guardado (método 0) íntegro');
  const zz = await K.leerZip(new Uint8Array(G.zip([{ name: 'a/b.txt', data: Buffer.from('hola '.repeat(500)), metodo: 8 }, { name: 'c.bin', data: Buffer.from([1, 2, 3]), metodo: 0 }])));
  assert.strictEqual(zz.length, 2); assert.strictEqual(Buffer.from(zz[0].data).toString(), 'hola '.repeat(500)); assert.deepStrictEqual([...zz[1].data], [1, 2, 3]);
  await assert.rejects(() => K.leerZip(new Uint8Array([80, 75, 1, 2, 3])), /ZIP/);
  assert.strictEqual((await K.abrirKMZ(new TextEncoder().encode('<kml><Document/></kml>'))).kml.slice(0, 4), '<kml');
  assert(K.buscarImagen(ov.imagenes, './files/CEM.png'), 'ruta relativa sin mayúsculas');
  // --- Puntos con ExtendedData
  const pp = K.parseKML((await abrir('cem_puntos.kmz')).kml);
  assert.strictEqual(pp.placemarks.length, 340);
  const cands = K.camposNumericos(pp.placemarks, false); assert.deepStrictEqual(cands.map(c => c.clave).sort(), ['CEa_30', 'CEa_90', 'ID']);
  assert.strictEqual(K.adivinarCampo(cands), 'CEa_30'); assert.strictEqual(K.adivinarCampo([{ clave: 'ID' }, { clave: 'Z' }]), null);
  const pts = K.puntosDePuntos(pp.placemarks, 'CEa_30'); assert.strictEqual(pts.length, 340);
  const rs = K.resumenPuntos(pts, P.sectores); assert.strictEqual(rs.total, 340); assert.strictEqual(rs.fuera, 20 + rs.total - 20 - rs.dentro); assert(rs.fuera >= 20, 'fuera ' + rs.fuera); assert(rs.porSector.length >= 10);
  rs.porSector.forEach(s => assert(s.min <= s.max && s.n > 0));
  // Ningún punto en sectores (otra zona): resumen vacío
  assert.strictEqual(K.resumenPuntos(pts.map(p => ({ lat: p.lat + 5, lon: p.lon, v: p.v })), P.sectores).dentro, 0);
  // --- SchemaData/SimpleData, descripción HTML, coma decimal, estilos, MultiGeometry y namespaces
  const k2 = K.parseKML(`<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Style id="a"><PolyStyle><color>ff0000ff</color></PolyStyle></Style><StyleMap id="m"><Pair><key>normal</key><styleUrl>#a</styleUrl></Pair></StyleMap>
    <Folder><Folder><Placemark><name>x</name><styleUrl>#m</styleUrl><ExtendedData><SchemaData schemaUrl="#s"><SimpleData name="EC_dS">0,45</SimpleData><SimpleData name="n">7</SimpleData></SchemaData></ExtendedData><MultiGeometry><Point><coordinates>-71.3,-30.7,0</coordinates></Point><Polygon><outerBoundaryIs><LinearRing><coordinates>-71.3,-30.7 -71.29,-30.7 -71.29,-30.69 -71.3,-30.69 -71.3,-30.7</coordinates></LinearRing></outerBoundaryIs></Polygon></MultiGeometry></Placemark></Folder></Folder>
    <Placemark><name>Punto A</name><description><![CDATA[<table><tr><td>CEa</td><td>23,4 mS/m</td></tr><tr><td>Prof</td><td>75</td></tr></table>]]></description><Point><coordinates>-71.3,-30.7</coordinates></Point></Placemark></Document></kml>`);
  assert.strictEqual(k2.placemarks.length, 2); const a = k2.placemarks[0], b = k2.placemarks[1];
  assert.strictEqual(a.puntos.length, 1); assert.strictEqual(a.poligonos.length, 1); assert.strictEqual(a.color, '#ff0000'); assert.strictEqual(K.valorPm(a, 'EC_dS'), 0.45);
  assert.strictEqual(K.valorPm(b, 'CEa'), 23.4); assert.strictEqual(K.valorPm({ nombre: 'Zona 12-18', campos: {}, descripcion: '' }, K.PSEUDO_N, true), 15); assert.strictEqual(K.valorPm({ nombre: 'CEa 14,5', campos: {}, descripcion: '' }, K.PSEUDO_N, false), 14.5);
  assert.strictEqual(K.numEstricto('10 - 15', true), 12.5); assert(isNaN(K.numEstricto('Zona A', true))); assert.strictEqual(K.numEstricto('0,45 dS/m'), 0.45);
  // --- Polígonos: rango, coma decimal, hueco, grilla de 5 m
  const pg = K.parseKML((await abrir('cem_poligonos.kmz')).kml).placemarks; assert.strictEqual(pg.length, 3); assert.strictEqual(pg[1].poligonos[0].length, 2, 'hueco leído');
  const cp = K.camposNumericos(pg, true); assert.deepStrictEqual(cp.map(c => c.clave), [K.PSEUDO_N]);
  const g = K.puntosDePoligonos(pg, K.PSEUDO_N, { paso: 5 }); assert.strictEqual(g.poligonos, 3); assert.deepStrictEqual([...new Set(g.puntos.map(p => p.v))].sort((x, y) => x - y), [12.5, 21.5, 35]);
  const sinH = K.puntosDePoligonos([Object.assign({}, pg[1], { poligonos: [[pg[1].poligonos[0][0]]] })], K.PSEUDO_N, { paso: 5 });
  const m5 = (lat) => 110540 * 5; assert(sinH.puntos.length - g.puntos.filter(p => p.v === 21.5).length > 100, 'el hueco quita puntos: ' + sinH.puntos.length + ' vs ' + g.puntos.filter(p => p.v === 21.5).length);
  const hueco = pg[1].poligonos[0][1], hb = hueco.reduce((q, c) => [Math.min(q[0], c[0]), Math.min(q[1], c[1]), Math.max(q[0 + 2] ?? -1e9, c[0]), Math.max(q[3] ?? -1e9, c[1])], [1e9, 1e9, -1e9, -1e9]);
  assert(!g.puntos.some(p => p.v === 21.5 && p.lon > hb[0] + 1e-4 && p.lon < hb[2] - 1e-4 && p.lat > hb[1] + 1e-4 && p.lat < hb[3] - 1e-4), 'sin puntos dentro del hueco');
  const dd = g.puntos.filter(p => p.v === 12.5).map(p => p.lat).sort((x, y) => x - y); const difs = new Set(); for (let i = 1; i < dd.length; i++) { const d = dd[i] - dd[i - 1]; if (d > 1e-9) difs.add(Math.round(d * 110540)); } assert([...difs][0] === 5 || difs.has(5), 'paso de 5 m: ' + [...difs]);
  const rg = K.resumenPuntos(g.puntos, P.sectores); assert(rg.dentro > 5000 && rg.fuera > 0, `dentro ${rg.dentro} fuera ${rg.fuera}`);
  assert.strictEqual(K.puntosDePoligonos(pg, K.PSEUDO_N, { paso: 5, max: 3000 }).puntos.length <= 3000, true, 'tope de puntos agranda el paso');
  assert.strictEqual(K.puntosDePoligonos(pg, null, { filtro: () => false, valores: p => 1 }).lejos, 3);
  assert.strictEqual(K.clasesPorColor(pg).length, 3);
  // --- GroundOverlay + leyenda
  const o = K.parseKML(ov.kml).overlays; assert.strictEqual(o.length, 1); assert.deepStrictEqual(o[0].bounds, [caja[1], caja[0], caja[3], caja[2]]); assert.strictEqual(o[0].href, 'files/cem.png');
  const q = K.parseKML('<kml xmlns:gx="http://www.google.com/kml/ext/2.2"><GroundOverlay><Icon><href>a.png</href></Icon><gx:LatLonQuad><coordinates>-71.3,-30.7 -71.2,-30.7 -71.2,-30.6 -71.3,-30.6</coordinates></gx:LatLonQuad></GroundOverlay></kml>').overlays[0]; assert.deepStrictEqual(q.bounds, [-30.7, -71.3, -30.6, -71.2]); assert.strictEqual(q.quad.length, 4);
  const W = 120, H = 90, cols = [[220, 30, 30], [250, 220, 40], [40, 170, 60], [40, 90, 210]], data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...cols[Math.min(3, Math.floor(x / 30))], 255], (y * W + x) * 4);
  const dom = K.coloresDominantes({ w: W, h: H, data }, 8); assert.strictEqual(dom.length, 4);
  const leg = [{ hex: '#dc1e1e', v: 15 }, { hex: '#fadc28', v: 25 }, { hex: '#28aa3c', v: 35 }, { hex: '#285ad2', v: 45 }];
  const im = K.puntosDeImagen({ w: W, h: H, data }, o[0].bounds, leg, { paso: 5 }); const vs = [...new Set(im.puntos.map(p => p.v))].sort((a, b) => a - b); assert.deepStrictEqual(vs, [15, 25, 35, 45]);
  const w0 = im.puntos.filter(p => p.lon < caja[0] + (caja[2] - caja[0]) * 0.2); assert(w0.every(p => p.v === 15), 'borde oeste = rojo = 15');
  assert.strictEqual(K.puntosDeImagen({ w: W, h: H, data }, o[0].bounds, [{ hex: '#000000', v: 1 }], { paso: 5 }).puntos.length, 0, 'sin coincidencia de color');
  // --- Sectores por nombre
  assert.deepStrictEqual(['Sector 3', 'S3', ' sector-03 ', '3', 'SECTOR  3', 's 03'].map(K.claveSector), ['3', '3', '3', '3', '3', '3']);
  assert.strictEqual(K.claveSector('Cuartel Álto'), 'cuartelalto'); assert.strictEqual(K.claveSector('Pinot 2'), 'pinot2');
  const cs = K.coincidirSectores(['S1', '3', 'sector 12', 'Lote Z'], P.sectores); assert.deepStrictEqual(Object.keys(cs.mapa).sort(), ['3', 'S1', 'sector 12']); assert.deepStrictEqual(cs.sinCoincidencia, ['Lote Z']); assert.strictEqual(cs.mapa['3'], P.sectores[2].id);
  const rings = P.sectores[0].geom.coordinates; const psec = K.puntosEnAnillos(rings, 5); assert(Math.abs(psec.length * 25 / 10000 - P.sectores[0].areaHa) < 0.15, 'grilla 5 m ≈ superficie del sector: ' + psec.length);
  // XML mínimo con entidades y CDATA
  assert.strictEqual(K.xmlMini('<a x="1&amp;2"><b>&lt;t&gt;</b><c><![CDATA[<z>]]></c><d/></a>').c[1].t, '<z>');
  console.log('kml.test ok');
})().catch(e => { console.error(e); process.exit(1); });
