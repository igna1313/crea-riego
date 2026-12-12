// v2.24 · P24 visita a terreno: registros del formulario, límite de fotos de 500 KB y respaldo seguro (puro)
const assert = require('assert'), S = require('../js/state.js'), V = require('../js/visita.js');
const P = S.demo(), id = P.sectores[0].id;
const set = { id: 's1', etiqueta: 'NDVI 2026-11-20', modo: 'mayor', puntos: [{ n: 1, zona: 0, lat: -30.7, lon: -71.3 }, { n: 2, zona: 0, lat: -30.71, lon: -71.31 }] };
assert.strictEqual(V.notaPunto(set, set.puntos[1]), 'Punto 2 (zona Z1) · NDVI 2026-11-20'); assert.strictEqual(V.notaPunto(null, null), 'Sin punto de muestreo');
// formulario → registros
let l = V.registrosDe({ sectorId: id, fecha: '2026-12-01', brote: '62,5', xilema: '1,1', obs: ' hojas con clorosis ', conFoto: false }, set, set.puntos[0]);
assert.deepStrictEqual(l.map(x => x.rol), ['brote', 'xilema', 'obs']);
assert.strictEqual(l[0].registro.valor, 62.5); assert.strictEqual(l[0].registro.unidad, 'cm'); assert.strictEqual(l[0].registro.variable, 'Largo de brote');
assert.strictEqual(l[1].registro.valor, -1.1); assert.strictEqual(l[1].registro.unidad, 'MPa'); assert.strictEqual(l[1].registro.variable, 'Potencial hídrico xilemático');
assert.strictEqual(l[2].registro.tipo, 'observacion'); assert(/Punto 1/.test(l[2].registro.nota) && /clorosis/.test(l[2].registro.nota));
// cada registro lo acepta el cuaderno (misma validación que A.agregarRegistro) — el xilema y el brote son del tipo «lectura»
// validación independiente: replica de las reglas de registro.js para lectura y observación
l.forEach(x => { const r = x.registro; assert(/^\d{4}-\d{2}-\d{2}$/.test(r.fecha) && r.sectores.length === 1); if (r.tipo === 'lectura') assert(r.variable && isFinite(r.valor)); else assert(r.nota); });
// solo foto: genera la observación; vacío: nada
assert.deepStrictEqual(V.registrosDe({ sectorId: id, fecha: '2026-12-01', conFoto: true }, set, null).map(x => x.rol), ['obs']); assert(/Foto del punto/.test(V.registrosDe({ sectorId: id, fecha: '2026-12-01', conFoto: true }, set, null)[0].registro.nota));
assert.strictEqual(V.registrosDe({ sectorId: id, fecha: '2026-12-01', brote: '', xilema: 'abc', obs: '  ' }, set, null).length, 0);
// foto: menos de 500 KB y cupo total
assert(V.puedeGuardarFoto({}, 100 * 1024).ok); assert(!V.puedeGuardarFoto({}, 500 * 1024).ok); assert(/500 KB/.test(V.puedeGuardarFoto({}, 600 * 1024).motivo)); assert(!V.puedeGuardarFoto({}, 0).ok);
const llenas = {}; for (let i = 0; i < V.MAX_FOTOS; i++) llenas['r' + i] = 'x'.repeat(10); assert(!V.puedeGuardarFoto(llenas, 1000).ok);
const gordas = { a: 'x'.repeat(21e6), b: 'x'.repeat(20.9e6) }; assert(V.MAX_FOTOS === 100); assert(!V.puedeGuardarFoto(gordas, 400 * 1024).ok);
assert(V.esDataJpeg('data:image/jpeg;base64,/9j/4AAQ')); assert(!V.esDataJpeg('data:text/html;base64,PHNjcmlwdD4=')); assert(!V.esDataJpeg('data:image/jpeg;base64,<script>'));
// conjunto de puntos a mostrar
assert.strictEqual(V.conjuntoPara([], () => false), null); const a = { id: 'a', modo: 'zonas', puntos: [{ n: 1 }] }, b = { id: 'b', modo: 'mayor', puntos: [{ n: 1 }] };
assert.strictEqual(V.conjuntoPara([a, b], () => false).id, 'b'); assert.strictEqual(V.conjuntoPara([a, b], s => s.id === 'a').id, 'a'); assert.strictEqual(V.conjuntoPara([a], () => false).id, 'a');
// respaldo: validarProyecto solo deja fotos JPEG seguras
const N = JSON.parse(JSON.stringify(S.demo())); N.fotos = { ok1: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==', mala: 'data:text/html;base64,PHNjcmlwdD4=', 'id malo<': 'data:image/jpeg;base64,AAAA', enorme: 'data:image/jpeg;base64,' + 'A'.repeat(700000), nada: 5 };
const Nv = S.validarProyecto(N); assert.deepStrictEqual(Object.keys(Nv.fotos), ['ok1']);
console.log('visita ok');
