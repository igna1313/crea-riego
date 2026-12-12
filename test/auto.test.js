// Pruebas de js/auto.js (v2.10): filtro por nubes, memoria de revisadas, no duplicar, cambio de geometría y tamaño del proyecto. Uso: node test/auto.test.js
const assert = require('assert'), Au = require('../js/auto.js'), E = require('../js/engine.js'), S = require('../js/state.js');

// --- Inicio de temporada y configuración
assert.strictEqual(Au.inicioTemporada('2026-12-07'), '2026-07-01');
assert.strictEqual(Au.inicioTemporada('2027-03-15'), '2026-07-01');
assert.strictEqual(Au.inicioTemporada('2026-07-01'), '2026-07-01');
assert.strictEqual(Au.inicioTemporada('2026-06-30'), '2025-07-01');
let c = Au.config({}, '2026-12-07'); assert.deepStrictEqual(c, { activo: true, desde: '2025-07-01', umbral: 20 }); // v2.21: desde la temporada pasada
c = Au.config({ activo: false, desde: '2026-09-01', umbral: 35 }, '2026-12-07'); assert.deepStrictEqual(c, { activo: false, desde: '2026-09-01', umbral: 35 });
assert.strictEqual(Au.config({ umbral: '' }).umbral, 20); assert.strictEqual(Au.config({ umbral: 500 }).umbral, 100); assert.strictEqual(Au.config({ umbral: 0 }).umbral, 0);

// --- Filtro por nubes (agrupado en los sectores) y mínimo de píxeles válidos
let ev = Au.evaluarNubes({ a: { total: 1000, nubes: 100 }, b: { total: 1000, nubes: 300 } }, 20);
assert.strictEqual(ev.pct, 20); assert(ev.aceptada, '20 % exacto entra (≤ 20)'); assert.deepStrictEqual(ev.sids, ['a', 'b']);
ev = Au.evaluarNubes({ a: { total: 1000, nubes: 100 }, b: { total: 1000, nubes: 301 } }, 20); assert(!ev.aceptada, '20,05 % no entra');
ev = Au.evaluarNubes({ a: { total: 5000, nubes: 0 }, b: { total: 100, nubes: 99 } }, 20); assert(ev.aceptada && ev.sids.join() === 'a', 'un sector con 1 píxel válido se excluye, la escena sigue');
ev = Au.evaluarNubes({ a: { total: 100, nubes: 98 } }, 100); assert(!ev.aceptada && ev.sids.length === 0, 'ningún sector con ≥ 3 píxeles válidos');
ev = Au.evaluarNubes({ a: { total: 100, nubes: 97 } }, 100); assert(ev.aceptada && ev.sids[0] === 'a', 'justo 3 píxeles válidos');
assert(!Au.evaluarNubes({}, 20).aceptada && !Au.evaluarNubes(null, 20).aceptada);

// --- Memoria de revisadas: no se repiten ok/nublada/fuera; sí error y nublada cuyo % ya cabe en un umbral mayor; orden: más reciente primero
const esc = [['e1', '2026-10-01'], ['e2', '2026-12-03'], ['e3', '2026-11-10'], ['e4', '2026-09-05'], ['e5', '2026-08-01'], ['e6', '2026-12-05']].map(([id, fecha]) => ({ id, fecha }));
const au = { revisadas: { e1: 'ok', e2: 'nublada', e3: 'error', e4: 'fuera' }, info: { e2: ['2026-12-03', 35] } };
assert.deepStrictEqual(Au.pendientes(esc, au, 20).map(e => e.id), ['e6', 'e3', 'e5'], 'nueva, error y sin revisar; la nublada de 35 % no entra con umbral 20');
assert.deepStrictEqual(Au.pendientes(esc, au, 40).map(e => e.id), ['e6', 'e2', 'e3', 'e5'], 'con umbral 40 se vuelve a mirar la de 35 %');
assert.deepStrictEqual(Au.pendientes(esc, { revisadas: { e1: 'ok', e2: 'ok', e3: 'ok', e4: 'ok', e5: 'ok', e6: 'ok' } }, 20), []);
assert.strictEqual(Au.pendientes(esc, {}, 20).length, 6); assert.strictEqual(Au.pendientes(esc, undefined, 20)[0].id, 'e6');

// --- Proyecto de prueba: no duplicar, geometría, tamaño
const P = S.demo();
P.ndvi.porSector = {}; P.ndvi.auto = {};
const sec = P.sectores; assert(sec.length === 12 && sec.every(s => s.geom));
const entrada = (f, k, fuente) => ({ fecha: f, k: 1, clusters: [], ndviDom: 0.5, fuente: fuente || 'Sentinel-2' });
assert.strictEqual(Au.sectoresFaltantes(P, '2026-12-03').length, 12);
P.ndvi.porSector[sec[0].id] = { serie: [entrada('2026-12-03')] };
const falt = Au.sectoresFaltantes(P, '2026-12-03'); assert.strictEqual(falt.length, 11); assert(!falt.some(s => s.id === sec[0].id), 'el sector con la fecha ya guardada no se vuelve a calcular');
sec.forEach(s => { P.ndvi.porSector[s.id] = { serie: [entrada('2026-12-03')] }; }); assert.strictEqual(Au.sectoresFaltantes(P, '2026-12-03').length, 0, 'escena ya en el proyecto: nada que calcular');
assert.strictEqual(Au.sectoresFaltantes(P, '2026-12-08').length, 12);
assert.strictEqual(Au.ultimaImagen(P), '2026-12-03');
P.ndvi.porSector[sec[1].id].serie.push(entrada('2026-12-20', 1, 'ejemplo')); assert.strictEqual(Au.ultimaImagen(P), '2026-12-03', 'solo cuenta Sentinel');

// primera vez: guarda firmas sin tocar nada; sin cambios: nada; al mover un vértice: borra solo ese sector (Sentinel) y olvida lo revisado
P.ndvi.auto.revisadas = { e1: 'ok', e2: 'nublada' }; P.ndvi.auto.info = { e1: ['2026-12-03', 5] };
assert.deepStrictEqual(Au.aplicarGeometrias(P), []); assert.strictEqual(Object.keys(P.ndvi.auto.revisadas).length, 2);
assert.deepStrictEqual(Au.aplicarGeometrias(P), []);
const g = sec[2].geom.coordinates[0][1]; g[0] += 0.0001;
const cam = Au.aplicarGeometrias(P); assert.deepStrictEqual(cam, [sec[2].id]);
assert.strictEqual(P.ndvi.porSector[sec[2].id].serie.length, 0); assert.strictEqual(P.ndvi.porSector[sec[3].id].serie.length, 1, 'los demás sectores se conservan');
assert.deepStrictEqual(P.ndvi.auto.revisadas, {}); assert.deepStrictEqual(Au.sectoresFaltantes(P, '2026-12-03').map(s => s.id), [sec[2].id], 'solo se recalcula el sector cambiado');
assert.deepStrictEqual(Au.aplicarGeometrias(P), []);
assert(Au.firmaGeom(sec[0].geom) !== Au.firmaGeom(sec[1].geom) && Au.firmaGeom(sec[0].geom) === Au.firmaGeom(JSON.parse(JSON.stringify(sec[0].geom))));
// un sector nuevo (sin firma) se calcula sin borrar nada
const nuevo = S.sectorNuevo({ nombre: 'Nuevo', geom: { type: 'Polygon', coordinates: [[[-71.35, -30.71], [-71.349, -30.71], [-71.349, -30.711], [-71.35, -30.71]]] } }); P.sectores.push(nuevo);
assert.deepStrictEqual(Au.aplicarGeometrias(P), [nuevo.id]);

// --- Tamaño del proyecto: ~40 fechas × 12 sectores × 9 índices, con k-medias y silueta en cada índice (la misma forma que guarda registrarNDVI)
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const q = v => +v.toFixed(4);
function resumen(vals, kMax) {
  const cl = E.clusterAuto(vals.map(v => [v]), { kMax, pixelHa: 0.01 });
  return { k: cl.k, silueta: q(cl.silueta ?? 0), silScores: cl.silScores.map(o => ({ k: o.k, s: q(o.s), ok: o.ok })), kAuto: cl.kAuto, silAuto: q(cl.silAuto), umb: (cl.umbrales || []).map(q), sig: cl.sigma, dominante: cl.dominante, domMedia: q(cl.clusters[cl.dominante].media),
    clusters: cl.clusters.map(o => ({ id: o.id, n: o.n, areaHa: q(o.areaHa), media: q(o.media), min: q(o.min), max: q(o.max), sd: q(o.sd) })) };
}
const claves = E.INDICES_CLAVES; assert(claves.length >= 9, 'índices: ' + claves.length);
const Q = S.proyectoVacio('Tam'); Q.ndvi.porSector = {};
const pixeles = k => Array.from({ length: 220 }, () => 0.2 + 0.5 * rnd() + (rnd() < 0.4 ? 0.15 : 0));
for (let s = 0; s < 12; s++) {
  const serie = [];
  for (let f = 0; f < 40; f++) {
    const base = pixeles(), ind = {}, gr = {};
    claves.forEach(k => { const v = base.map(x => x * (k === 'ndvi' ? 1 : 0.8) + rnd() * 0.02); const st = E.statsIndice(v); const o = {}; Object.entries(st).forEach(([a, b]) => o[a] = typeof b === 'number' ? q(b) : b); ind[k] = o; if (k !== 'ndvi') gr[k] = resumen(v, 8); });
    const g1 = resumen(base, 8);
    serie.push(Object.assign({ ind, gr, fecha: `2026-${String(7 + Math.floor(f / 8)).padStart(2, '0')}-${String(1 + (f % 8) * 3).padStart(2, '0')}`, n: 220, nubesPct: q(rnd() * 20), nubosa: false, ndviMedio: q(E.mean(base)), fuente: 'Sentinel-2', ndviDom: g1.domMedia }, g1));
  }
  Q.ndvi.porSector['s' + s] = { serie };
}
const mb = Au.tamanoBytes(Q) / 1e6; console.log('Tamaño de 40 fechas × 12 sectores × ' + claves.length + ' índices:', mb.toFixed(2), 'MB (límite de la nube 8,4 MB, 12 partes de 0,7 MB)');
assert(mb < 6, 'las series completas deben caber holgadas en el límite de la nube (' + mb.toFixed(2) + ' MB)');
console.log('auto.test.js ok');
