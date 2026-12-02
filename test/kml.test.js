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
  const cands = K.camposNumericos(pp.placemarks, false); assert.deepStrictEqual(cands.map(c => c.clave).sort(), ['CEa_30', 'CEa_90']);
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
  // --- v2.6: estructura de ArcGIS (tablas anidadas, Lower/Upper, carpetas, contornos, calicatas) con un KML sintético
  const tabla = campos => `<![CDATA[<html><body><table><tr><td>${campos[0][1]}</td></tr><tr><td><table>${campos.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></td></tr></table></body></html>]]>`;
  const cuad = (x, y, w, h) => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(c => c.join(',')).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
  const pmP = (nom, campos, geom, col) => `<Placemark><name>${nom}</name><description>${tabla(campos)}</description>${col ? `<Style><PolyStyle><color>${col}</color></PolyStyle></Style>` : ''}${geom}</Placemark>`;
  const dx = 0.0009, dy = 0.0009; // ≈ 90 m × 100 m
  const kmlA = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>T</name>
    <Folder><name>Calicatas</name>${[1, 2].map(i => `<Placemark><name>${i}</name><description>${tabla([['FID', i - 1], ['Calicatas', i], ['Este', '274689,1'], ['Norte', '6600441,2']])}</description><Point><coordinates>-71.35,-30.7${i},0</coordinates></Point></Placemark>`).join('')}</Folder>
    <Folder><name>Contorno_X</name>${pmP('1', [['FID', 0], ['Id', 1], ['Has', '0,9']], cuad(-71.35, -30.70, dx, dy))}${pmP('2', [['FID', 1], ['Id', 2], ['Has', '0,9']], cuad(-71.349, -30.70, dx, dy))}</Folder>
    <Folder><name>CEM 150</name><Folder><name>CEM150_S_Sector7_Dic</name>${pmP('10,5', [['FID', 0], ['Lower', '10,5'], ['Upper', '13,5'], ['Clases', 1], ['Perimeter', '300,2'], ['Area', '4000'], ['Hectares', '0,4']], cuad(-71.35, -30.70, dx / 2, dy))}${pmP('13,5', [['FID', 1], ['Lower', '13,5'], ['Upper', '20,5'], ['Clases', 2], ['Perimeter', '300,2'], ['Area', '4000'], ['Hectares', '0,4']], cuad(-71.35 + dx / 2, -30.70, dx / 2, dy))}</Folder></Folder>
    <Folder><name>CEM 75</name><Folder><name>CEM75_S_Sector7_Dic</name>${pmP('3', [['Lower', '3'], ['Upper', '5'], ['Clases', 1], ['Hectares', '0,9']], cuad(-71.35, -30.70, dx, dy))}</Folder></Folder></Document></kml>`;
  const ka = K.parseKML(kmlA), an = K.analizarEstructura(ka.placemarks);
  assert.deepStrictEqual(ka.placemarks[0].campos, { FID: '0', Calicatas: '1', Este: '274689,1', Norte: '6600441,2' }, 'tabla anidada de ArcGIS: claves limpias y coma decimal');
  assert.deepStrictEqual(ka.placemarks[0].carpeta, ['Calicatas']); assert.deepStrictEqual(ka.placemarks[5].carpeta, ['CEM 150', 'CEM150_S_Sector7_Dic']);
  assert.strictEqual(an.contornos.length, 2); assert.deepStrictEqual(an.contornos.map(c => c.nombre), ['Sector 1', 'Sector 2']); assert(Math.abs(an.contornos[0].haCalc - 0.9) < 0.1, 'ha calculada ' + an.contornos[0].haCalc); assert.strictEqual(an.contornos[0].haArchivo, 0.9);
  assert.deepStrictEqual(an.capas.map(c => [c.nombre, c.prof, c.subs.length, c.pms.length]), [['CEM 150', [0, 150], 1, 2], ['CEM 75', [0, 75], 1, 1]]);
  assert.strictEqual(an.capas[0].subs[0].sector, '7');
  assert.strictEqual(an.puntos.length, 1); assert.strictEqual(an.puntos[0].campoCEM, null, 'sin valor de CEM → referencia'); assert.strictEqual(an.puntos[0].campoNumeracion, 'Calicatas'); assert(an.rica);
  const cq = K.camposNumericos(an.capas[0].pms, true); assert.deepStrictEqual(cq.map(c => c.clave), [K.PSEUDO_R], 'Perimeter, Area, Hectares, FID no se ofrecen; Lower/Upper → punto medio'); assert.strictEqual(K.adivinarCampo(cq), K.PSEUDO_R);
  const cl = K.clasesDeCapa(an.capas[0]); assert.deepStrictEqual(cl.map(c => [c.clase, c.lower, c.upper, c.v]), [[1, 10.5, 13.5, 12], [2, 13.5, 20.5, 17]]);
  const gp = K.puntosDePoligonos(an.capas[0].pms, K.PSEUDO_R, { paso: 5 }); assert.deepStrictEqual([...new Set(gp.puntos.map(p => p.v))].sort((a, b) => a - b), [12, 17]);
  const cmp = K.compararAreas(an); assert.strictEqual(cmp.length, 2); assert.deepStrictEqual(cmp[0].filas[0].contornos, ['Sector 1'], 'se asocia por posición, no por el número de la subcarpeta (7)'); assert(Math.abs(cmp[0].filas[0].difPct) < 2, 'área de clases ≈ contorno');
  assert.strictEqual(K.camposNumericos(K.parseKML((await abrir('cem_puntos.kmz')).kml).placemarks, false).some(c => /^id$/i.test(c.clave)), false);
  // contorno → GeoJSON válido (exterior antihorario) y superposición
  const gj = K.aGeoJSON(an.contornos[0].poligonos); assert.strictEqual(gj.type, 'Polygon'); assert(K.fraccionDentro(an.contornos[0].poligonos, gj) > 0.9); assert(K.fraccionDentro(an.contornos[1].poligonos, gj) < 0.2);
  // el escaneo por columnas da la misma superficie que antes (cuadrado de 100 m con huecos)
  const c1 = [[-71.35, -30.7], [-71.35 + 100 / (111320 * Math.cos(30.7 * Math.PI / 180)), -30.7], [-71.35 + 100 / (111320 * Math.cos(30.7 * Math.PI / 180)), -30.7 + 100 / 110540], [-71.35, -30.7 + 100 / 110540], [-71.35, -30.7]];
  const cu = K.puntosEnAnillos([c1], 5, {}); assert(Math.abs(cu.length - 400) <= 40, 'cuadrado 100 m a 5 m ≈ 400 puntos: ' + cu.length);
  // --- Archivo real del usuario (privado: no está en el repositorio; la prueba se omite si no existe)
  const REAL = '/mnt/user-data/uploads/aec37919-CEM_Parcela35_Dic2018.kmz';
  if (fs.existsSync(REAL)) {
    const t0 = Date.now(), kr = await K.abrirKMZ(new Uint8Array(fs.readFileSync(REAL))), rr = K.parseKML(kr.kml), ar = K.analizarEstructura(rr.placemarks);
    assert.strictEqual(rr.placemarks.length, 145); assert.strictEqual(ar.contornos.length, 6); assert.deepStrictEqual(ar.capas.map(c => [c.nombre, c.prof, c.subs.length]), [['CEM 150', [0, 150], 5], ['CEM 75', [0, 75], 5]]);
    assert.deepStrictEqual(ar.contornos.map(c => c.haArchivo), [4.03, 10.85, 4.23, 3.09, 0.96, 3.93]); ar.contornos.forEach(c => assert(Math.abs(c.haCalc - c.haArchivo) / c.haArchivo < 0.01, 'ha ' + c.nombre));
    assert.strictEqual(ar.puntos.length, 1); assert.strictEqual(ar.puntos[0].pms.length, 19); assert.strictEqual(ar.puntos[0].campoCEM, null);
    ar.capas.forEach(L => assert.deepStrictEqual(K.camposNumericos(L.pms, true).map(c => c.clave), [K.PSEUDO_R]));
    const c2 = K.compararAreas(ar)[0].filas; assert.deepStrictEqual(c2.map(f => f.contornos.join('+')), ['Sector 1+Sector 6', 'Sector 2', 'Sector 5', 'Sector 4', 'Sector 3'], 'la numeración de subcarpetas no coincide con el Id de los contornos'); c2.forEach(f => assert(Math.abs(f.difPct) < 3));
    const g = K.puntosDePoligonos(ar.capas[0].pms, K.PSEUDO_R, { paso: 5, max: 30000 }); assert(g.puntos.length > 9000 && g.puntos.length < 12000, 'puntos ' + g.puntos.length);
    console.log('archivo real ok:', Date.now() - t0, 'ms (leer + analizar + puntos de 1 capa)');
  } else console.log('archivo real: omitido (no existe)');
  // XML mínimo con entidades y CDATA
  assert.strictEqual(K.xmlMini('<a x="1&amp;2"><b>&lt;t&gt;</b><c><![CDATA[<z>]]></c><d/></a>').c[1].t, '<z>');
  console.log('kml.test ok');
})().catch(e => { console.error(e); process.exit(1); });
