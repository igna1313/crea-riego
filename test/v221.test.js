// v2.21: cálculo automático desde la temporada pasada, migración, compactación sin pérdida de lo necesario y objetivo 4 con NDVI. Uso: node test/v221.test.js
const assert = require('assert'), Au = require('../js/auto.js'), E = require('../js/engine.js'), S = require('../js/state.js'), H4 = require('../js/hist4.js');
const cerca = (a, b, t, m) => assert(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);

// --- Fecha por defecto: inicio de la temporada anterior
assert.strictEqual(Au.inicioTempAnterior('2026-12-11'), '2025-07-01');
assert.strictEqual(Au.inicioTempAnterior('2026-06-30'), '2024-07-01');
assert.strictEqual(Au.inicioTempAnterior('2026-07-01'), '2025-07-01');
assert.strictEqual(Au.config({}, '2026-12-11').desde, '2025-07-01');
assert.strictEqual(Au.config({ desde: '2026-09-01' }, '2026-12-11').desde, '2026-09-01', 'un «desde» manual se respeta');
assert.strictEqual(Au.config({ desde: '' }, '2026-12-11').desde, '2025-07-01');

// --- Migración: proyecto existente sin «desde» pasa al nuevo inicio; lo ya revisado no se repite; orden de la más reciente a la más antigua
const au = { activo: true, revisadas: { a: 'ok', b: 'nublada', c: 'error' }, info: { a: ['2026-11-01', 0], b: ['2026-10-20', 60], c: ['2026-10-10', 5] } };
assert.strictEqual(Au.config(au, '2026-12-11').desde, '2025-07-01');
const esc = ['2025-07-05', '2026-11-01', '2026-10-20', '2026-10-10', '2025-09-01', '2026-12-01'].map((f, i) => ({ id: ['x', 'a', 'b', 'c', 'y', 'z'][i], fecha: f }));
const pend = Au.pendientes(esc, au, 20).map(e => e.id);
assert.deepStrictEqual(pend, ['z', 'c', 'y', 'x'], 'no repite a (ok) ni b (nublada 60 % > 20 %); más recientes primero');

// --- Compactación
const clave = ['ndvi', 'ndre', 'ndmi', 'evi', 'savi', 'gndvi', 'msavi', 'osavi', 'ci'];
function entrada(f, v) {
  const ind = {}, gr = {}; clave.slice(1).forEach((k, i) => { ind[k] = { media: v * 0.8 + i * 0.01 + 0.00049, mediana: v, p10: v - 0.1, p90: v + 0.1, sd: 0.05, cv: 8.3, n: 250 }; gr[k] = { k: 2, silueta: 0.81234, silScores: [{ k: 2, s: 0.8123, ok: true }, { k: 3, s: 0.7, ok: true }], kAuto: 2, silAuto: 0.8, umb: [0.4], sig: 1, dominante: 1, domMedia: v + 0.0004321, clusters: [{ id: 0, n: 100, areaHa: 0.31234, media: v - 0.1, min: 0.1, max: 0.4, sd: 0.04 }, { id: 1, n: 150, areaHa: 0.5, media: v + 0.0004321, min: 0.4, max: 0.9, sd: 0.05 }] }; });
  return { ind, gr, fecha: f, n: 250, nubesPct: 3.4567, nubosa: false, ndviMedio: v - 0.01234, fuente: 'Sentinel-2', k: 2, silueta: 0.8391561, silScores: [{ k: 2, s: 0.839156, ok: true }, { k: 3, s: 0.71, ok: true }], kAuto: 2, silAuto: 0.84, umb: [0.4], sig: 1,
    clusters: [{ id: 0, n: 100, areaHa: 0.31234, media: v - 0.1234, min: 0.1, max: 0.4, sd: 0.04 }, { id: 1, n: 150, areaHa: 0.5123, media: v + 0.00043, min: 0.4, max: 0.9, sd: 0.05 }], dominante: 1, ndviDom: v + 0.00043 };
}
const P = S.demo(); const sec = P.sectores.slice(0, 3);
P.ndvi.porSector = {}; sec.forEach(s => { P.ndvi.porSector[s.id] = { serie: [] }; for (let i = 0; i < 80; i++) { const f = E.addDays('2025-07-05', i * 5 + 3 * (i % 2)); P.ndvi.porSector[s.id].serie.push(entrada(f, 0.3 + 0.3 * Math.sin(i / 12) ** 2)); } });
const hoy = '2026-12-11', antes = Au.tamanoBytes(P);
const q = JSON.parse(JSON.stringify(P)), serieAntes = JSON.parse(JSON.stringify(P.ndvi.porSector));
assert.deepStrictEqual(Au.compactarSiHaceFalta(q, hoy, 1e9), { antes: Au.tamanoBytes(q), despues: Au.tamanoBytes(q), compactadas: 0 }, 'bajo el límite no se toca nada');
const r = Au.compactarSiHaceFalta(q, hoy, 1000);
assert(r.compactadas > 0 && r.despues < r.antes * 0.55, `compacta: ${r.antes} → ${r.despues}`);
const rep2 = Au.compactarAnteriores(q, hoy); assert.strictEqual(rep2, 0, 'idempotente');
sec.forEach(s => q.ndvi.porSector[s.id].serie.forEach((x, i) => {
  const o = serieAntes[s.id].serie[i];
  if (x.fecha >= '2026-07-01') { assert(!x.c); assert.deepStrictEqual(x, o, 'la temporada actual no cambia'); return; }
  assert.strictEqual(x.c, 1);
  ['k', 'dominante', 'n', 'fecha', 'nubosa', 'fuente'].forEach(c => assert.strictEqual(x[c], o[c], c));
  cerca(x.ndviDom, o.ndviDom, 5e-4, 'ndviDom'); cerca(x.ndviMedio, o.ndviMedio, 5e-4, 'ndviMedio'); cerca(x.silueta, o.silueta, 5e-4, 'silueta');
  o.clusters.forEach((c, j) => { cerca(x.clusters[j].media, c.media, 5e-4, 'media zona'); assert.strictEqual(x.clusters[j].n, c.n); cerca(x.clusters[j].areaHa, c.areaHa, 5e-4, 'área'); });
  clave.slice(1).forEach(k => { cerca(x.ind[k].media, o.ind[k].media, 5e-4, 'ind ' + k); cerca(x.gr[k].domMedia, o.gr[k].domMedia, 5e-4, 'dom ' + k); assert.strictEqual(x.ind[k].p10, undefined); assert.strictEqual(x.gr[k].clusters, undefined); });
}));
// Kc←NDVI y NDVI de entrada al motor sin cambios apreciables
const Qa = S.paraMotor(P), Qb = S.paraMotor(q);
sec.forEach(s => { const a = Qa.sectores.find(z => z.id === s.id).ndviSerie, b = Qb.sectores.find(z => z.id === s.id).ndviSerie; assert.strictEqual(a.length, b.length); a.forEach((p, i) => { assert.strictEqual(p.fecha, b[i].fecha); cerca(E.kcNDVI(p.ndvi, P.demanda.ndviKc), E.kcNDVI(b[i].ndvi, P.demanda.ndviKc), 2e-3, 'Kc'); }); });
// Temporadas
const rt = Au.resumenTemporadas(q, hoy); assert.deepStrictEqual(rt.map(z => z.etiqueta), ['2026–27', '2025–26']); assert(rt[0].actual && !rt[1].actual);
assert.strictEqual(rt.reduce((a, z) => a + z.fechas, 0), 80); assert(rt[1].compactas > 0 && rt[0].compactas === 0);
// Estimación del historial completo
const est = Au.estimarHistorial('2018-07-01', hoy, { seg: 8 }); assert(est.escenas > 400 && est.fechas < est.escenas && est.minutos > 20 && est.mb > 0);
console.log(`compactación: ${(r.antes / 1e6).toFixed(2)} → ${(r.despues / 1e6).toFixed(2)} MB (80 fechas × 3 sectores × 9 índices)`);

// --- Objetivo 4: método «auto» usa NDVI donde hay serie en la temporada y tabulado donde no
const D = S.demo(); const y0 = +D.finca.inicio.slice(0, 4);
const t1 = H4.correrTemporada(D, y0, { metodo: 'auto' }), t0 = H4.correrTemporada(D, y0 - 1, { metodo: 'auto' });
assert.strictEqual(t1.metodoPedido, 'auto'); assert.strictEqual(t1.metodo, 'ndvi', 'la temporada con NDVI usa NDVI'); assert.strictEqual(t0.metodo, 'tabla', 'la que no tiene NDVI usa tabulado');
// serie de la temporada pasada (Sentinel) → ahora la anterior también usa NDVI
D.ndvi.porSector = q.ndvi.porSector; D.sectores.forEach((s, i) => { if (!D.ndvi.porSector[s.id] && sec[0]) D.ndvi.porSector[s.id] = JSON.parse(JSON.stringify(D.ndvi.porSector[sec[0].id])); });
const f0 = H4.fechasTemporada(D.finca, y0 - 1); console.log('temporada pasada', f0.inicio, f0.fin, 'metodo auto →', H4.correrTemporada(D, y0 - 1, { metodo: 'auto' }).metodo);
console.log('v221.test.js ok');
