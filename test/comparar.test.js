// v2.25 · F5 comparar fincas o temporadas: cifras, diferencias en % y frase de lectura (puro)
const assert = require('assert'), S = require('../js/state.js'), CMP = require('../js/comparar.js');
const P = S.demo(), y0 = +P.finca.inicio.slice(0, 4);
// temporadas con datos: la actual y las anteriores con clima
const ts = CMP.temporadas(P); assert(ts.length >= 2, 'hay temporadas anteriores con clima'); assert.strictEqual(ts[0].anio, y0); assert(ts[0].actual); assert(/^\d{4}–\d{2}$/.test(ts[0].etiqueta));
// cifras de la temporada actual
const a = CMP.metricas(P); assert.strictEqual(a.anio, y0); assert(a.oferta > 0 && a.demanda > 0); assert(a.metodos.length >= 3 && a.metodos.some(m => m.disponible && m.m3 > 0));
assert(a.deficit >= 0); assert.strictEqual(a.aplicado, null, 'sin riegos anotados no hay agua aplicada'); assert.strictEqual(a.deficitAplicado, null);
assert(a.ndvi == null || (a.ndvi > 0 && a.ndvi < 1)); assert(a.ndvi > 0, 'el ejemplo trae NDVI en la temporada'); assert(a.area > 30);
// con riegos y cosecha anotados
P.registros.push({ id: 'r1', tipo: 'riego', fecha: P.finca.inicio.slice(0, 4) + '-11-10', sectores: [P.sectores[0].id], horas: 10, nota: '' });
P.registros.push({ id: 'r2', tipo: 'cosecha', fecha: (y0 + 1) + '-03-01', sectores: [P.sectores[0].id], kg: 250000, nota: '' });
const a2 = CMP.metricas(P); assert(a2.aplicado > 0 && a2.deficitAplicado > 0); assert.strictEqual(a2.rendimiento, 250000); assert.strictEqual(a2.rendFuente, 'cosecha anotada');
assert(Math.abs(a2.prodAgua - 250000 / a2.aplicado) < 1e-9 && a2.aguaFuente === 'agua aplicada'); assert(Math.abs(a2.rendKgHa - 250000 / a2.area) < 1e-9);
// otra temporada de la misma finca: su propia ventana de fechas, sin los registros de la actual
const prev = CMP.metricas(P, y0 - 1); assert.strictEqual(prev.anio, y0 - 1); assert.strictEqual(prev.inicio, (y0 - 1) + P.finca.inicio.slice(4)); assert.strictEqual(prev.aplicado, null); assert.notStrictEqual(prev.rendFuente, 'cosecha anotada');
assert(Math.abs(prev.demanda - a2.demanda) > 1, 'otra temporada, otro clima, otra demanda');
// otra finca: menos agua
const Q = S.demo(); Q.finca.nombre = 'Finca seca'; Q.oferta.acciones = 15; const b = CMP.metricas(Q);
assert(b.oferta < a2.oferta);
// comparación: diferencias y %
const r = CMP.comparar(a2, b), g = k => r.filas.find(f => f.k === k);
assert(Math.abs(g('oferta').dif - (b.oferta - a2.oferta)) < 1e-9); assert(Math.abs(g('oferta').pct - (b.oferta - a2.oferta) / a2.oferta * 100) < 1e-9); assert(g('oferta').pct < 0);
assert.strictEqual(g('aplicado').pct, null, 'si falta un dato no hay diferencia'); assert(r.filas.some(f => /^metodo_/.test(f.k)));
['oferta', 'demanda', 'aplicado', 'deficit', 'ndvi', 'rendimiento', 'prodAgua'].forEach(k => assert(g(k), k));
assert(/Finca seca/.test(r.lectura) && /oferta de agua menor/.test(r.lectura) && /frente a/.test(r.lectura), r.lectura);
// misma comparación consigo misma: diferencias nulas y lectura "casi igual"
const rr = CMP.comparar(a2, a2); assert(rr.filas.filter(f => f.dif != null).every(f => f.dif === 0)); assert(/casi igual/.test(rr.lectura));
// finca vacía (sin sectores) no rompe
const V = S.proyectoVacio('Vacía'); const v = CMP.metricas(V); assert.strictEqual(v.demanda, 0); assert.doesNotThrow(() => CMP.comparar(a2, v));
console.log('comparar ok ·', r.lectura);
