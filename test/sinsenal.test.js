// v2.25 · F7 visita sin señal (puro): plan de mosaicos con tope de 30 MB, proveedor configurable, fusión de lo anotado sin conexión
const assert = require('assert'), SS = require('../js/sinsenal.js'), S = require('../js/state.js'), E = require('../js/engine.js'), Plan = require('../js/plan.js'), Geo = null;
// mosaicos: coordenadas conocidas (Greenwich z1 → x 1,y 1 al sur-este del origen)
assert.deepStrictEqual(SS.tileDe(0.0001, -0.0001, 1), { x: 1, y: 1 }); assert.deepStrictEqual(SS.tileDe(-179.9, 80, 2), { x: 0, y: 0 });
const caja = SS.ampliar([-71.3549, -30.7150, -71.3510, -30.7120], 60);
assert(caja[0] < -71.3549 && caja[3] > -30.7120, 'la caja se amplía');
const pl = SS.plan(caja); assert.strictEqual(pl.zmin, 15); assert.strictEqual(pl.zmax, 19); assert(pl.cabe && !pl.recortado); assert(pl.bytesEst < 30 * 1024 * 1024);
assert.strictEqual(pl.total, pl.niveles.reduce((a, n) => a + n.n, 0)); assert(pl.niveles.every((n, i) => n.z === 15 + i && n.n >= 1));
assert(pl.niveles[4].n >= pl.niveles[0].n, 'más zoom, más mosaicos');
// un sector enorme no pasa del tope: baja el zoom máximo
const grande = SS.plan(SS.ampliar([-71.36, -30.72, -71.34, -30.70], 200)); assert(grande.recortado && grande.zmax < 19 && grande.bytesEst <= 30 * 1024 * 1024, JSON.stringify(grande));
// el tope configurable nunca pasa de 30 MB
assert.strictEqual(SS.proveedor({ maxMB: 500 }).maxMB, 30); assert.strictEqual(SS.proveedor({ maxMB: 5 }).maxMB, 5);
// proveedor: valores de config.js; URL inválida (sin {z}/{x}/{y} o http) vuelve a Esri con atribución
const pv = SS.proveedor(null); assert(/arcgisonline/.test(pv.url) && /Esri/.test(pv.atribucion));
assert.strictEqual(SS.proveedor({ url: 'http://malo.com/{z}/{x}/{y}' }).url, SS.PROVEEDOR.url); assert.strictEqual(SS.proveedor({ url: 'https://x.com/sin-variables' }).url, SS.PROVEEDOR.url);
assert.strictEqual(SS.proveedor({ url: 'https://t.example/{z}/{x}/{y}.jpg', atribucion: '© X', zmax: 18 }).zmax, 18);
assert.strictEqual(SS.proveedor({ url: 'http://localhost:8771/t/{z}/{y}/{x}' }).url, 'http://localhost:8771/t/{z}/{y}/{x}');
// lista de mosaicos con sus URL (Esri usa z/y/x)
const lt = SS.listaTiles(caja, { zmin: 15, zmax: 16 }, pv.url); assert(lt.length > 0 && lt.every(t => t.url === `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${t.z}/${t.y}/${t.x}`));
// decisión al abrir una finca de la nube
assert.strictEqual(SS.decidirCarga(null, true, 5), 'nube'); assert.strictEqual(SS.decidirCarga({ rev: 5 }, false, 5), 'nube'); assert.strictEqual(SS.decidirCarga({ rev: 5 }, true, 5), 'local'); assert.strictEqual(SS.decidirCarga({ rev: 5 }, true, 6), 'fusionar');
// fusión: solo agrega los registros que faltan (y sus fotos)
const nube = { registros: [{ id: 'a' }, { id: 'b' }], fotos: {} }, local = { registros: [{ id: 'a' }, { id: 'c', tipo: 'lectura' }, { id: 'd' }], fotos: { c: 'data:image/jpeg;base64,AAAA', zz: 'x' } };
assert.strictEqual(SS.fusionarRegistros(nube, local), 2); assert.deepStrictEqual(nube.registros.map(r => r.id), ['a', 'b', 'c', 'd']); assert(nube.fotos.c && !nube.fotos.zz); assert.strictEqual(SS.fusionarRegistros(nube, local), 0, 'no duplica');
// ficha del sector
const P = S.demo(), R = E.calcular(S.paraMotor(P)), hoy = R.semanas[10].inicio, f = SS.ficha(P, R, P.sectores[0].id, hoy, Plan);
assert.strictEqual(f.nombre, P.sectores[0].nombre); assert(f.plan && f.plan.riegos >= 0 && f.semana.label === R.semanas[10].label); assert(Array.isArray(f.registros)); assert.strictEqual(SS.ficha(P, R, 'no', hoy, Plan), null);
console.log('sin señal ok · z15–19', pl.total, 'mosaicos ≈', (pl.bytesEst / 1048576).toFixed(1), 'MB');
