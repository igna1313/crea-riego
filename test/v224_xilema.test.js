// v2.24 · P22 potencial hídrico xilemático: unidades, bandas por estrategia y etapa, semáforo y avisos (puro)
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js'), X = require('../js/xilema.js');
// unidades y signo
assert.strictEqual(X.aMPa(-1.1, 'MPa'), -1.1); assert.strictEqual(X.aMPa('1,1', ''), -1.1); assert.strictEqual(X.aMPa('−1,2', 'MPa'), -1.2); assert.strictEqual(X.aMPa(11, 'bar'), -1.1); assert.strictEqual(X.aMPa(1100, 'kPa'), -1.1);
assert(isNaN(X.aMPa('abc', 'MPa'))); assert(isNaN(X.aMPa(50, 'MPa')));
const P = S.demo(); P.demanda.estrategia = 'rdc'; const R = E.calcular(S.paraMotor(P));
// bandas de partida según la estrategia vigente: 100 % ETc → riego completo; reducido → déficit controlado
const mal = P.sectores.find(s => s.variedad === 'Malbec'); assert.strictEqual(X.pctRegla(P, 'Malbec', 'S1'), 100); assert.strictEqual(X.pctRegla(P, 'Malbec', 'S3'), 70);
let b = X.banda(P, 'Malbec', 'S1'); assert.deepStrictEqual([b.min, b.max, b.origen], [-0.8, -0.4, 'literatura']);
b = X.banda(P, 'Malbec', 'S3'); assert.deepStrictEqual([b.min, b.max], [-1.2, -0.8]);
P.demanda.estrategia = 'completo'; assert.deepStrictEqual([X.banda(P, 'Malbec', 'S3').min, X.banda(P, 'Malbec', 'S3').max], [-0.8, -0.4], 'con riego completo la banda es la de riego pleno'); P.demanda.estrategia = 'rdc';
// editada por el usuario gana sobre la de partida
P.xilema = { umbrales: { Malbec: { S3: { min: -1.4, max: -1.0 } } } }; b = X.banda(P, 'Malbec', 'S3'); assert.deepStrictEqual([b.min, b.max, b.origen], [-1.4, -1.0, 'editada']);
P.xilema = { umbrales: { Malbec: { S3: { min: -1.0, max: -1.4 } } } }; b = X.banda(P, 'Malbec', 'S3'); assert.deepStrictEqual([b.min, b.max], [-1.4, -1.0], 'min y máx se ordenan solos'); delete P.xilema;
// semáforo y dirección
const bd = { min: -1.2, max: -0.8 };
assert.deepStrictEqual([X.evaluar(-1.0, bd).donde, X.evaluar(-1.0, bd).nivel], ['dentro', 'ok']);
assert.deepStrictEqual([X.evaluar(-1.25, bd).donde, X.evaluar(-1.25, bd).nivel], ['fuerte', 'cerca']);
assert.deepStrictEqual([X.evaluar(-1.6, bd).donde, X.evaluar(-1.6, bd).nivel], ['fuerte', 'fuera']);
assert.deepStrictEqual([X.evaluar(-0.75, bd).donde, X.evaluar(-0.75, bd).nivel], ['debil', 'cerca']);
assert.deepStrictEqual([X.evaluar(-0.5, bd).donde, X.evaluar(-0.5, bd).nivel], ['debil', 'fuera']);
assert.strictEqual(X.evaluar(NaN, bd), null);
// mediciones del cuaderno → análisis por sector con la etapa de esa fecha
const y0 = +P.finca.inicio.slice(0, 4), fS3 = `${y0}-12-20`, fS1 = `${y0}-09-20`;
const sMal = P.sectores.findIndex(s => s.variedad === 'Malbec'), id = P.sectores[sMal].id, id2 = P.sectores.find(s => s.variedad === 'Chardonnay').id;
P.registros = [
  { id: 'a', tipo: 'lectura', fecha: fS1, sectores: [id], variable: X.VARIABLE, valor: -0.6, unidad: 'MPa' },
  { id: 'b', tipo: 'lectura', fecha: fS3, sectores: [id], variable: X.VARIABLE, valor: 14.5, unidad: 'bar' },
  { id: 'c', tipo: 'lectura', fecha: fS3, sectores: [id2], variable: 'Humedad de suelo', valor: 20, unidad: '%' },
  { id: 'd', tipo: 'riego', fecha: fS3, sectores: [id], horas: 2 }
];
assert.strictEqual(X.lecturas(P).length, 2, 'solo las de xilema');
const an = X.analizar(P, R), sm = an.sectores[sMal];
assert.strictEqual(sm.lecturas.length, 2); assert.strictEqual(sm.lecturas[0].etapa, 'S1'); assert.strictEqual(sm.lecturas[0].eval.donde, 'dentro');
assert.strictEqual(sm.ultima.fecha, fS3); assert.strictEqual(sm.ultima.psi, -1.45); assert.strictEqual(sm.estado.donde, 'fuerte'); assert.strictEqual(sm.estado.nivel, 'fuera');
assert.strictEqual(an.avisos.length, 1); assert.strictEqual(an.avisos[0].sector, P.sectores[sMal].nombre); assert(/más fuerte/.test(an.avisos[0].texto)); assert.strictEqual(an.estrategia, 'rdc');
// sector sin mediciones: sin estado ni aviso
assert.strictEqual(an.sectores.find(s => s.id === id2).estado, null);
// medición fuera de temporada: se guarda pero sin banda (no se inventa una etapa)
P.registros.push({ id: 'e', tipo: 'lectura', fecha: '2020-01-01', sectores: [id2], variable: X.VARIABLE, valor: -1, unidad: 'MPa' });
const a2 = X.analizar(P, R).sectores.find(s => s.id === id2); assert.strictEqual(a2.lecturas[0].banda, null); assert.strictEqual(a2.estado, null);
// no cambia ningún cálculo: el motor da lo mismo con y sin mediciones
const R0 = E.calcular(S.paraMotor(Object.assign(S.demo(), { demanda: Object.assign(S.demo().demanda, { estrategia: 'rdc' }) })));
assert.strictEqual(Math.round(R.dem.total), Math.round(R0.dem.total)); assert.strictEqual(R.optim.sim.riego, R0.optim.sim.riego);
// fuentes y nota documentadas
assert(X.FUENTES.length >= 3 && X.FUENTES.every(f => f.txt.length > 60)); assert(/no son del proyecto|NO son/.test(X.NOTA));
// finca sin sectores
const V = S.proyectoVacio('x'); assert.deepStrictEqual(X.analizar(V, E.calcular(S.paraMotor(V))).sectores, []);
console.log('xilema ok');
