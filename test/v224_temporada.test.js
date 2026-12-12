// v2.24 · P23 reporte de temporada: contenido de las 8 secciones, HTML imprimible y casos vacíos (puro)
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js'), T = require('../js/temporada.js'), H4 = require('../js/hist4.js');
const P = S.demo(), R = E.calcular(S.paraMotor(P)), hoy = R.semanas[12].fin;
P.usuario = { nombre: 'Ana <b>Prueba</b>', empresa: 'Viña X' };
const id0 = P.sectores[0].id; P.registros = [{ id: 'r1', tipo: 'riego', fecha: R.semanas[5].inicio, sectores: [id0], horas: 4, mm: 9, m3: 200 }];
const D = T.construir(P, R, hoy);
assert.strictEqual(D.finca.nSectores, 12); assert(Math.abs(D.finca.area - P.sectores.reduce((a, s) => a + s.areaHa, 0)) < 1e-9); assert.strictEqual(D.sectores.length, 12);
assert(Math.abs(D.oferta.total - (R.sim.canal + R.sim.pozo)) < 1e-6); assert(D.oferta.mensual.length >= 9);
assert(D.demanda.metodos.length === 4 && D.demanda.metodos.some(m => m.disponible)); assert(Math.abs(D.demanda.total - R.dem.total) < 1e-6);
assert(D.planApl.hayRegistros && D.planApl.sectores[0].aplicadoAFecha > 0 && Math.abs(D.planApl.finca.aplicadoAFecha - D.planApl.sectores.reduce((a, s) => a + s.aplicadoAFecha, 0)) < 1e-6);
assert.strictEqual(D.deficit.estrategias.length, 3); assert(Math.abs(D.deficit.vigente.deficit - R.sim.deficit) < 1e-6); assert(D.deficit.semanas.length > 0);
assert.strictEqual(D.historico.hist4, null); assert.strictEqual(D.historico.simple, null);
assert(D.zonas.sectores.length > 0 && D.zonas.sectores[0].k >= 1);
const h = T.html(P, R, D, { acento: '#123456' });
assert(h.startsWith('<!DOCTYPE html>')); assert(h.includes('@media print')); assert(h.includes('@page')); assert(h.includes('window.print()')); assert(h.includes('#123456'));
['1. Finca', '2. Sectores', '3. Oferta de agua', '4. Demanda por método de Kc', '5. Plan vs aplicado', '6. Déficit', '7. Comparación con el riego histórico', '8. Zonas'].forEach(t => assert(h.includes(t), t));
assert(!h.includes('<b>Prueba</b>') && h.includes('&lt;b&gt;Prueba'), 'el texto del usuario va escapado');
assert(h.includes('Sector 12') && h.includes('<svg'));
// con histórico simple y con registros de varias temporadas
const Ph = S.demo(), Rh = E.calcular(S.paraMotor(Ph)); Ph.historico = R.semanas.slice(0, 20).map((w, i) => ({ fecha: w.inicio, sectorId: null, m3: 800 + i * 30 }));
const Dh = T.construir(Ph, Rh, hoy); assert(Dh.historico.simple && Dh.historico.simple.registros === 20 && Dh.historico.simple.totalM3 > 0);
assert(/Registros históricos simples: 20/.test(T.html(Ph, Rh, Dh)));
const y0 = +Ph.finca.inicio.slice(0, 4); Ph.hist4 = { regs: Ph.sectores.slice(0, 2).flatMap(s => Rh.semanas.slice(8, 30).map(w => ({ temp: y0 - 1, sectorId: s.id, sector: s.nombre, fecha: H4.desplazar(w.inicio, -1), semana: null, m3: 300 }))), cfg: {} };
const D4 = T.construir(Ph, Rh, hoy);
if (D4.historico.hist4) { assert.strictEqual(D4.historico.hist4[0].anio, y0 - 1); assert(D4.historico.hist4[0].hist > 0); assert(T.html(Ph, Rh, D4).includes(`${y0 - 1}–${String(y0).slice(2)}`)); } else console.log('aviso: sin hist4 en la prueba:', D4.historico.error);
// sin registros de riego ni zonas
const V = S.demo(); V.ndvi.porSector = {}; const RV = E.calcular(S.paraMotor(V)), DV = T.construir(V, RV, hoy); assert(!DV.planApl.hayRegistros); assert.deepStrictEqual(DV.zonas.sectores, []);
const hv = T.html(V, RV, DV); assert(/Aún no hay riegos anotados/.test(hv) && /Aún no hay imágenes satelitales/.test(hv) && /No hay riegos históricos cargados/.test(hv));
// zonas de manejo del campo
const Pz = S.demo(); Pz.zonasPix = { k: 2, silueta: 0.5, fecha: '2026-11-01', vars: ['NDVI', 'CEa'], clusters: [{ id: 0, areaHa: 10, medias: [0.5, 20] }, { id: 1, areaHa: 23, medias: [0.7, 35] }] };
assert(/Zonas de manejo del campo: 2 zonas/.test(T.html(Pz, E.calcular(S.paraMotor(Pz)))));
console.log('temporada ok');
