// Pruebas v2.36.1: máscara SCL a 10 m (sin 7 ni 2 por defecto, dilatación 0), test de reflectancia opcional, compuesto temporal (fecha más cercana ± N días) e interpolación de huecos chicos.
// Uso: node test/mascara_compuesto_v2361.test.js
const assert = require('assert');
const lib = require('../scripts/precalcular_lib.js'), L = lib.cargar(), { Geo, Engine: E } = L;

// ---- 1) Máscara SCL llevada a 10 m (vecino más cercano). Ventana SCL de 10×10 píxeles de 20 m, origen (1000, 5000) → 200 m × 200 m.
const sclDe = (clase, i0, j0, base) => { const w = 10, h = 10, data = new Uint8Array(w * h).fill(base == null ? 4 : base); data[j0 * w + i0] = clase; return { data, x0: 0, y0: 0, w, h, ox: 1000, oy: 5000, rx: 20, ry: -20 }; };
const centro10 = (i, j) => [1000 + i * 10 + 5, 5000 - j * 10 - 5];   // centro del píxel de 10 m (i, j)
const nMarcados = (scl, op) => { const c = Geo.claseSCL(scl, op); let n = 0; for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) if (c(...centro10(i, j)) === 1) n++; return n; };
assert.strictEqual(nMarcados(sclDe(8, 5, 5), 0), 4, 'sin dilatar: un píxel SCL de 20 m = 4 píxeles de 10 m (no 36 como con la dilatación de 20 m de la v2.36)');
assert.strictEqual(nMarcados(sclDe(8, 5, 5), 1), 16, 'dilatar 1 px de 10 m: 4×4 = 16');
assert.strictEqual(nMarcados(sclDe(8, 5, 5), 2), 36, 'dilatar 2 px de 10 m: 6×6');
// vecino más cercano: la esquina exacta del píxel SCL (5,5) → píxeles de 10 m (10..11, 10..11)
const c8 = Geo.claseSCL(sclDe(8, 5, 5), 0); assert.strictEqual(c8(...centro10(10, 10)), 1); assert.strictEqual(c8(...centro10(11, 11)), 1); assert.strictEqual(c8(...centro10(12, 10)), 0); assert.strictEqual(c8(...centro10(9, 10)), 0);
// clases descartadas por defecto: 0 (sin dato → 2), 1, 3, 8, 9, 10. NO: 7 ni 2 ni 11 ni 4,5,6
[1, 3, 8, 9, 10].forEach(k => assert.strictEqual(Geo.claseSCL(sclDe(k, 5, 5), 0)(...centro10(10, 10)), 1, 'SCL ' + k + ' se descarta'));
assert.strictEqual(Geo.claseSCL(sclDe(0, 5, 5), 0)(...centro10(10, 10)), 2, 'SCL 0 = sin dato');
[2, 4, 5, 6, 7, 11].forEach(k => assert.strictEqual(Geo.claseSCL(sclDe(k, 5, 5), 0)(...centro10(10, 10)), 0, 'SCL ' + k + ' NO se descarta por defecto'));
assert.strictEqual(Geo.claseSCL(sclDe(7, 5, 5), { sin7: true })(...centro10(10, 10)), 1, 'opción sin7'); assert.strictEqual(Geo.claseSCL(sclDe(2, 5, 5), { sin2: true })(...centro10(10, 10)), 1, 'opción sin2');
assert.strictEqual(Geo.claseSCL(sclDe(11, 5, 5), { nieve: true })(...centro10(10, 10)), 1, 'opción nieve'); assert.strictEqual(Geo.claseSCL(sclDe(8, 5, 5), 0)(0, 0), 2, 'fuera de la ventana = sin dato');
assert.strictEqual(Geo.mascaraNubes(sclDe(8, 5, 5), 0)(...centro10(10, 10)), true);
// ventana que no parte en el origen de la escena (x0, y0 > 0): el índice de 10 m debe descontar x0·2
{ const s = sclDe(9, 3, 4); s.x0 = 100; s.y0 = 200; s.ox = 1000 - 100 * 20; s.oy = 5000 + 200 * 20; const c = Geo.claseSCL(s, 0); assert.strictEqual(c(...centro10(6, 8)), 1); assert.strictEqual(c(...centro10(8, 8)), 0); }

// ---- 2) Interpolación IDW (Engine.interpolarHuecos)
{ const val = []; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) if (!(i >= 4 && i <= 5 && j >= 4 && j <= 5)) val.push({ x: i * 10, y: j * 10, ind: { ndvi: 0.6, nir: 0.3 } });
  const hu = [{ x: 45, y: 45 }, { x: 40, y: 40 }]; const r = E.interpolarHuecos(val, hu, ['ndvi', 'nir'], { total: 100 });
  assert(Math.abs(r[0].ndvi - 0.6) < 1e-9 && Math.abs(r[0].nir - 0.3) < 1e-9, 'IDW de valores iguales = ese valor'); assert(r[1].ndvi > 0.59 && r[1].ndvi < 0.61);
  assert.deepStrictEqual(E.interpolarHuecos(val, hu, ['ndvi'], { total: 8 }), [null, null], 'hueco ≥ 20 % del sector: no se interpola');
  const g = [{ x: 0, y: 0, ind: { ndvi: 0.2 } }, { x: 20, y: 0, ind: { ndvi: 0.8 } }, { x: 0, y: 20, ind: { ndvi: 0.2 } }, { x: 20, y: 20, ind: { ndvi: 0.8 } }];
  const m = E.interpolarHuecos(g, [{ x: 10, y: 10 }], ['ndvi'], { total: 1000 })[0].ndvi; assert(Math.abs(m - 0.5) < 1e-9, 'punto medio = promedio'); assert.strictEqual(E.interpolarHuecos(g, [{ x: 0, y: 0 }], ['ndvi'], { total: 1000 })[0].ndvi, 0.2, 'sobre un píxel válido: su valor'); }

// ---- 3) Escenas simuladas (misma idea que mosaico_v236): 6 km × 6 km alrededor de Ovalle, B02/B04/B08 a 10 m y SCL a 20 m
const pr = Geo.projector(32719), [CX, CY] = pr.fwd(-71.40, -30.70), OX = Math.floor(CX / 10) * 10 - 3000, OY = Math.floor(CY / 10) * 10 + 3000, N = 600;
const imagenes = {}; const g = L.contexto;
g.GeoTIFF = { fromUrl: async href => { const im = imagenes[href]; if (!im) throw new Error('sin imagen ' + href); return { getImage: async () => ({ getOrigin: () => [OX, OY], getResolution: () => [im.res, -im.res], getWidth: () => N * 10 / im.res, getHeight: () => N * 10 / im.res,
  readRasters: async ({ window: [x0, y0, x1, y1] }) => { const o = new Uint16Array((x1 - x0) * (y1 - y0)); for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) o[(j - y0) * (x1 - x0) + (i - x0)] = im.f(i, j); return o; } }) }; } };
/** nubeSCL(xm, ym) → clase SCL (por defecto 4); brillo(xm, ym) → true = B02 y B04 muy altos (0,3) aunque la SCL diga vegetación */
function escena(id, fecha, nubeSCL, brillo, extra) {
  const pref = id + ':'; nubeSCL = nubeSCL || (() => 4); brillo = brillo || (() => false);
  imagenes[pref + 'B02'] = { res: 10, f: (i, j) => brillo(i * 10, j * 10) ? 3000 : 400 }; imagenes[pref + 'B04'] = { res: 10, f: (i, j) => brillo(i * 10, j * 10) ? 3000 : 800 }; imagenes[pref + 'B08'] = { res: 10, f: () => 3200 };
  imagenes[pref + 'SCL'] = { res: 20, f: (i, j) => nubeSCL(i * 20, j * 20) };
  return Object.assign({ id, fecha, nubes: 5, epsg: 32719, cubre: true, baseline: '05.00', offsetAplicado: true, proveedor: 'earth-search', tile: id.slice(0, 5), assets: { B02: { href: pref + 'B02' }, B04: { href: pref + 'B04' }, B08: { href: pref + 'B08' }, SCL: { href: pref + 'SCL' } } }, extra || {});
}
const cuadrado = (xm, ym, lado) => { const [lo0, la0] = pr.inv(OX + xm, OY - ym), [lo1, la1] = pr.inv(OX + xm + lado, OY - ym - lado); return { type: 'Polygon', coordinates: [[[lo0, la0], [lo1, la0], [lo1, la1], [lo0, la1], [lo0, la0]]] }; };
const SEC = [{ id: 's1', nombre: 'Sector 1', geom: cuadrado(2000, 2000, 1000) }];   // 10 000 píxeles
const enBloque = (x0, y0, lado) => (xm, ym) => xm >= x0 && xm < x0 + lado && ym >= y0 && ym < y0 + lado;
const conClase = (clase, f) => (xm, ym) => f(xm, ym) ? clase : 4;

(async () => {
  const B = { margenM: 0, dilatar: 0, interpolar: false };
  // a) clases 7 y 2 en bloques de 200 m: no se excluyen por defecto (v2.36 las dejaba fuera dilatadas)
  let r = await Geo.indicesEscena(escena('AAAAA_t1', '2026-12-13', (x, y) => enBloque(2300, 2300, 200)(x, y) ? 7 : enBloque(2600, 2600, 200)(x, y) ? 2 : 4), SEC, ['ndvi'], null, B);
  assert.strictEqual(r.porSector.s1.vals.length, r.porSector.s1.total, 'SCL 7 y 2 no generan huecos por defecto');
  r = await Geo.indicesEscena(escena('AAAAA_t1', '2026-12-13', (x, y) => enBloque(2300, 2300, 200)(x, y) ? 7 : enBloque(2600, 2600, 200)(x, y) ? 2 : 4), SEC, ['ndvi'], null, Object.assign({ sin7: true, sin2: true }, B));
  assert(Math.abs(r.porSector.s1.nubes - 800) <= 90, 'con sin7 + sin2 se excluyen los dos bloques (≈ 800 px): ' + r.porSector.s1.nubes);
  // b) nube media (8) de 200 m: sin dilatar = 400 px; dilatar 1 px de 10 m = 440 px aprox. (la v2.36 sacaba ≈ 1 000 por dilatar 20 m)
  const nb = d => Geo.indicesEscena(escena('AAAAA_t1', '2026-12-13', conClase(8, enBloque(2300, 2300, 200))), SEC, ['ndvi'], null, Object.assign({}, B, { dilatar: d })).then(x => x.porSector.s1.nubes);
  const n0 = await nb(0), n1 = await nb(1); assert(Math.abs(n0 - 400) <= 50, 'nube real de 200 m × 200 m = ≈ 400 px: ' + n0); assert(n1 > n0 && n1 < 560, 'dilatar 1 px de 10 m: ' + n1);
  // c) test de reflectancia (B02 > 0,2 y B04 > 0,2): bloque brillante que la SCL no marca
  const eB = () => escena('AAAAA_t1', '2026-12-13', null, enBloque(2300, 2300, 300));
  r = await Geo.indicesEscena(eB(), SEC, ['ndvi'], null, B); assert.strictEqual(r.porSector.s1.nubes, 0, 'sin el test, la SCL manda');
  r = await Geo.indicesEscena(eB(), SEC, ['ndvi'], null, Object.assign({ testRefl: true }, B)); assert(Math.abs(r.porSector.s1.nubes - 900) <= 70, 'con el test, el bloque brillante es nube: ' + r.porSector.s1.nubes);
  // d) COMPUESTO TEMPORAL: la principal tiene una nube de 300 m × 300 m (900 px); 3 días después y 8 días antes hay otras fechas despejadas; la más cercana (+3) rellena
  const nube = conClase(9, enBloque(2300, 2300, 300));
  const P = escena('PPPPP_t1', '2026-12-13', nube), V3 = escena('QQQQQ_t1', '2026-12-16', null), V8 = escena('RRRRR_t1', '2026-12-05', null), V40 = escena('SSSSS_t1', '2026-11-03', null);
  const vec = Geo.vecinasRelleno([P, V3, V8, V40], '2026-12-13', 15, 10); assert.deepStrictEqual(vec.map(e => e.fecha), ['2026-12-16', '2026-12-05'], '±15 días, de la más cercana a la más lejana');
  assert.deepStrictEqual(Geo.vecinasRelleno([P, V3, V8, V40], '2026-12-13', 30, 10).map(e => e.fecha), ['2026-12-16', '2026-12-05', '2026-11-03'].filter(f => Math.abs(Date.parse(f) - Date.parse('2026-12-13')) / 864e5 <= 30), '±30 días no incluye 40');
  r = await Geo.indicesEscena(P, SEC, ['ndvi'], null, Object.assign({}, B, { rellenoEscenas: vec })); let q = r.porSector.s1;
  assert.strictEqual(q.vals.length, q.total, 'compuesto: cobertura completa'); assert(q.rellenados > 800 && q.relleno['2026-12-16'] === q.rellenados && !q.relleno['2026-12-05'], 'toda la nube sale de la fecha más cercana: ' + JSON.stringify(q.relleno));
  assert.strictEqual(q.principal, q.total - q.rellenados, 'principal = lo que tenía dato en la fecha elegida'); assert.strictEqual(r.pix.filter(p => p.f === '2026-12-16').length, q.rellenados, 'cada píxel lleva su fecha'); assert.strictEqual(r.pix.filter(p => !p.f).length, q.principal, 'prioridad a la misma fecha');
  // la fecha más cercana también está nublada en parte del bloque: lo que ella no cubre lo da la siguiente
  const V3n = escena('QQQQQ_t1', '2026-12-16', conClase(8, enBloque(2300, 2300, 150))); r = await Geo.indicesEscena(P, SEC, ['ndvi'], null, Object.assign({}, B, { rellenoEscenas: Geo.vecinasRelleno([P, V3n, V8], '2026-12-13', 15, 10) })); q = r.porSector.s1;
  assert.strictEqual(q.vals.length, q.total); assert(q.relleno['2026-12-16'] > 500 && q.relleno['2026-12-05'] > 200, 'dos fechas: ' + JSON.stringify(q.relleno));
  // e) INTERPOLACIÓN: nube de 150 m × 150 m (≈ 225 px = 2,3 %) sin ninguna otra fecha → se interpola y queda marcada; una nube de 600 m × 600 m (36 %) no
  const chica = escena('PPPPP_t1', '2026-12-13', conClase(9, enBloque(2300, 2300, 150)));
  r = await Geo.indicesEscena(chica, SEC, ['ndvi'], null, { margenM: 0, dilatar: 0 }); q = r.porSector.s1;
  assert.strictEqual(q.vals.length, q.total, 'hueco chico: sector completo'); assert(q.interpolados > 180 && q.interpolados < 260, 'interpolados ' + q.interpolados); assert.strictEqual(q.nubes, 0); assert.strictEqual(r.pix.filter(p => p.i).length, q.interpolados);
  assert(r.pix.filter(p => p.i).every(p => Math.abs(p.v - 0.6) < 1e-6), 'valores interpolados = vecinos (NDVI 0,6)');
  const grande = escena('PPPPP_t1', '2026-12-13', conClase(9, enBloque(2200, 2200, 600)));
  r = await Geo.indicesEscena(grande, SEC, ['ndvi'], null, { margenM: 0, dilatar: 0 }); q = r.porSector.s1; assert(!q.interpolados && q.nubes > 3400 && q.vals.length < q.total * 0.7, 'hueco ≥ 20 %: no se interpola, queda rayado');
  // f) sector entero sin observaciones válidas en la ventana: sin dato (rayado)
  r = await Geo.indicesEscena(escena('PPPPP_t1', '2026-12-13', conClase(9, () => true)), SEC, ['ndvi'], null, { margenM: 0, dilatar: 0, rellenoEscenas: [escena('TTTTT_t1', '2026-12-10', conClase(8, () => true))] }); q = r.porSector.s1;
  assert.strictEqual(q.vals.length, 0, 'sin ninguna observación válida: nada que mostrar'); assert(!q.interpolados);
  // g) el algoritmo de índices no cambia: NDVI = (3200 − 800) / (3200 + 800)
  r = await Geo.indicesEscena(escena('PPPPP_t1', '2026-12-13'), SEC, ['ndvi'], null, B); assert(r.pix.every(p => Math.abs(p.v - 0.6) < 1e-6));
  console.log('v2.36.1 ok · máscara 10 m (dilatación 0) · SCL 7/2 no excluidas · test de reflectancia · compuesto ±N días con fecha por píxel · interpolación < 20 %');
})().catch(e => { console.error(e); process.exit(1); });
