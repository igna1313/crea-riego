// v2.46 · Índices propios: analizador de fórmulas seguro, registro en tiempo de ejecución y equivalencia con los incorporados
const assert = require('assert'); global.window = global; const E = require('../js/engine.js');
const near = (a, b, t = 1e-12) => assert.ok(Math.abs(a - b) < t, `${a} ≈ ${b}`);
const ev = (txt, b) => { const c = E.compilarFormula(txt); assert.ok(c.ok, txt + ' → ' + c.error); return c.f(b || { B02: 2, B03: 3, B04: 4, B08: 8 }); };
const bad = (txt, re) => { const c = E.compilarFormula(txt); assert.strictEqual(c.ok, false, txt); assert.ok(re.test(c.error), `${txt} → ${c.error}`); return c; };
// precedencia y asociatividad
near(ev('B02 + B03 * B04'), 14); near(ev('(B02 + B03) * B04'), 20); near(ev('B08 - B04 - B02'), 2); near(ev('B08 / B04 / B02'), 1);
near(ev('-B02^2'), -4); near(ev('B02^B03^B02'), Math.pow(2, Math.pow(3, 2))); near(ev('2^-B02 * B02'), 0.5); near(ev('--B02'), 2); near(ev('B02 - -B03'), 5);
// decimales con coma o punto, unicode, nombres de banda
near(ev('0,5 * B04'), 2); near(ev('0.5·B04'), 2); near(ev('B08 − B04'), 4); near(ev('B8 - B4'), 4); near(ev('b02 + b2'), 4);
assert.deepStrictEqual(E.compilarFormula('B8 + B4 + B8A + B12 + B2').bandas, ['B02', 'B04', 'B08', 'B8A', 'B12']);
// funciones
near(ev('sqrt(B08) * abs(-B02)'), Math.sqrt(8) * 2); near(ev('exp(B02 - B02) + log(B02 / B02)'), 1);
near(ev('min(B02; B03; B04)'), 2); near(ev('max(B02, B03, B04, B08)'), 8); near(ev('min(B02)'), 2); near(ev('max(0,5; B02)'), 2);
// valores no finitos → NaN
assert.ok(isNaN(ev('B02 / (B03 - B03)'))); assert.ok(isNaN(ev('log(B02 - B03)'))); assert.ok(isNaN(ev('sqrt(B02 - B03)'))); assert.ok(isNaN(ev('(B02 - B03) ^ 0,5'))); assert.ok(isNaN(ev('B02 / 0')));
// errores con posición
bad('B02 + #', /Carácter no permitido "#" en la posición 7/); bad('B02 $ B03', /posición 5/); bad('B13 + 1', /Banda desconocida B13/); bad('B01 + 1', /Banda desconocida B01/);
bad('(B02 + B03', /Falta cerrar un paréntesis/); bad('min(B02; B03', /Falta cerrar un paréntesis/); bad('B02 + B03)', /Sobra.*posición 10/); bad('B02 +', /termina antes de tiempo/); bad('B02 * * B03', /posición 7/);
bad('foo(B02)', /Función desconocida "foo"/); bad('banana + 1', /No entiendo "banana"/); bad('sqrt()', /necesita/); bad('sqrt(B02; B03)', /recibe 1 valor/); bad('2 + 3', /al menos una banda/); bad('', /Escribe una fórmula/); bad('   ', /Escribe una fórmula/);
bad('B02 + ' + 'B03 + '.repeat(60) + 'B04', /demasiado larga/); bad('('.repeat(100) + 'B02' + ')'.repeat(100), /demasiado anidada/);
// nada se evalúa como código
['process.exit()', 'constructor', 'B02; alert(1)', 'this', '__proto__', 'B02.toString()', 'a=1', '`x`', '[1]', 'B02 % B03'].forEach(t => assert.strictEqual(E.compilarFormula(t).ok, false, t));
assert.strictEqual(E.compilarFormula('B02 ** B03').ok, false);
const src = require('fs').readFileSync(require('path').join(__dirname, '../js/engine.js'), 'utf8'); assert.ok(!/\beval\s*\(|new\s+Function\s*\(/.test(src), 'engine.js no usa eval ni new Function');
// registro
const base = E.INDICES_CLAVES.slice(), copia = base.map(k => [k, E.INDICES[k]]);
let r = E.registrarIndicesUsuario([{ clave: 'u_nbr', nombre: 'NBR', titulo: 'Quema', formula: '(B08 − B12) / (B08 + B12)', rango: [-0.5, 0.8], rampa: 'vigor' }, { clave: 'u_otro', nombre: 'Mi índice', formula: 'B8A / B05 - 1' }]);
assert.deepStrictEqual(r.claves, ['u_nbr', 'u_otro']); assert.strictEqual(r.errores.length, 0);
assert.deepStrictEqual(E.INDICES_CLAVES, base.concat(['u_nbr', 'u_otro']));
assert.ok(E.INDICES.u_nbr.usuario && E.INDICES.u_nbr.uso === 'Índice propio'); assert.deepStrictEqual(E.INDICES.u_nbr.bandas, ['B08', 'B12']); assert.deepStrictEqual(E.INDICES.u_nbr.rango, [-0.5, 0.8]); assert.deepStrictEqual(E.INDICES.u_otro.rango, [-1, 1]);
assert.deepStrictEqual(E.bandasIndices(['u_nbr']).sort(), ['B04', 'B08', 'B12']);
const ref = E.INDICES_CLAVES; // misma referencia (los importadores la ven mutar)
E.registrarIndicesUsuario([{ clave: 'u_nbr', nombre: 'NBR2', formula: 'B08 - B12' }]); assert.strictEqual(ref, E.INDICES_CLAVES); assert.deepStrictEqual(E.INDICES_CLAVES, base.concat(['u_nbr'])); assert.strictEqual(E.INDICES.u_nbr.nombre, 'NBR2'); assert.strictEqual(E.INDICES.u_otro, undefined);
// rechazos: nombre repetido con incorporado, largo, repetido entre propios, fórmula mala, clave mala
r = E.registrarIndicesUsuario([{ clave: 'u_a', nombre: 'ndvi', formula: 'B08' }, { clave: 'u_b', nombre: 'Un nombre demasiado largo', formula: 'B08' }, { clave: 'u_c', nombre: 'X', formula: 'B08 +' }, { clave: 'u_d', nombre: 'Y', formula: 'B08' }, { clave: 'u_e', nombre: 'y', formula: 'B04' }, { clave: 'ndvi', nombre: 'Z', formula: 'B08' }, { clave: 'u_f', nombre: 'R', formula: 'B08', rango: [1, 0] }]);
assert.deepStrictEqual(r.claves, ['u_d']); assert.strictEqual(r.errores.length, 6); assert.deepStrictEqual(E.INDICES_CLAVES, base.concat(['u_d']));
// los incorporados no cambian
E.registrarIndicesUsuario([]); assert.deepStrictEqual(E.INDICES_CLAVES, base); copia.forEach(([k, d]) => assert.strictEqual(E.INDICES[k], d)); assert.strictEqual(Object.keys(E.INDICES).length, base.length);
assert.strictEqual(E.claveUsuario('NBR 2 (Ñandú)'), 'u_nbr_2_nandu');
// calcIndices: valor a mano y equivalencia exacta con NDVI / EVI / NDRE
E.registrarIndicesUsuario([{ clave: 'u_x', nombre: 'Mi NBR', formula: '(B08 − B12) / (B08 + B12)' }, { clave: 'u_ndvi', nombre: 'NDVI copia', formula: '(B08 − B04) / (B08 + B04)' }, { clave: 'u_evi', nombre: 'EVI copia', formula: '2,5 · (B08 − B04) / (B08 + 6·B04 − 7,5·B02 + 1)' }, { clave: 'u_ndre', nombre: 'NDRE copia', formula: '(B8A − B05) / (B8A + B05)' }]);
const b0 = { B02: 0.04, B04: 0.05, B05: 0.12, B08: 0.36, B8A: 0.38, B12: 0.12 };
let o = E.calcIndices(b0, ['u_x']); near(o.u_x, (0.36 - 0.12) / (0.36 + 0.12));
assert.ok(isNaN(E.calcIndices({ B08: 0.3, B04: 0.1 }, ['u_x']).u_x)); // falta B12 → sin dato
let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = 0; i < 2000; i++) {
  const b = { B02: rnd() * 0.3 + 0.001, B03: rnd() * 0.3 + 0.001, B04: rnd() * 0.4 + 0.001, B05: rnd() * 0.4 + 0.001, B08: rnd() * 0.6 + 0.001, B8A: rnd() * 0.6 + 0.001, B12: rnd() * 0.4 + 0.001 };
  const q = E.calcIndices(b, ['ndvi', 'u_ndvi', 'evi', 'u_evi', 'ndre', 'u_ndre']);
  assert.strictEqual(q.u_ndvi, q.ndvi, 'NDVI idéntico'); assert.strictEqual(q.u_ndre, q.ndre, 'NDRE idéntico');
  if (isFinite(q.evi)) near(q.evi, q.u_evi, 1e-12);
}
E.registrarIndicesUsuario([]);
console.log('indices_usuario_v246: ok');
