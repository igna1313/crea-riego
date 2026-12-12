// S5 (v2.28): cifrado AES-256-GCM del respaldo semanal (ida y vuelta, clave incorrecta, archivo alterado).
const assert = require('assert'), { cifrar, descifrar, armar } = require('../scripts/respaldo_lib.js');
const R = armar({ usuarios: [{ uid: 'a', nombre: 'Ana', creado: { toDate: () => new Date('2026-01-02T03:04:05Z') } }], plataforma: { config: { admins: ['a@x.cl'] } }, fincas: [{ id: 'f1', general: { nombre: 'Viña ñandú' }, proyecto: '{"finca":{"nombre":"Viña ñandú"}}', bitacora: [] }], fecha: '2026-12-12T00:00:00Z' });
assert.deepStrictEqual(R.usuarios[0].creado, { __ts: '2026-01-02T03:04:05.000Z' });
const enc = cifrar(R, 'una-clave-larga-de-prueba');
assert(!enc.includes('Viña') && !enc.toString('latin1').includes('nandu'), 'el contenido no se ve');
assert.deepStrictEqual(descifrar(enc, 'una-clave-larga-de-prueba'), R);
assert.throws(() => descifrar(enc, 'otra-clave-larga-distinta'), /clave incorrecta/);
const mal = Buffer.from(enc); mal[mal.length - 3] ^= 1; assert.throws(() => descifrar(mal, 'una-clave-larga-de-prueba'), /clave incorrecta|dañado/);
assert.throws(() => cifrar(R, 'corta'), /al menos 12/); assert.throws(() => descifrar(Buffer.from('hola'), 'x'), /no es un respaldo/);
console.log('respaldo ok');
