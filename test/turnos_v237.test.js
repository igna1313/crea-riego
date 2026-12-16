// v2.37 · Turnos de riego: caudal del cabezal, horario de llaves manuales, día movido, conflictos y entradas vacías
const E = require('../js/engine.js'), assert = require('assert');
// semana que parte en lunes 2026-01-05 (lun=1 ... dom=0 el día 6)
const INI = '2026-01-05';
const sec = (id, o) => Object.assign({ id, nombre: id, areaHa: 1, entreHilera: 2, distGotero: 1, caudalGotero: 4, lineasPorHilera: 1 }, o || {});   // auto: 5000 emisores × 4 L/h = 20 m³/h
const prog = (items, dias) => items.map(([id, offsets, t]) => ({ id, nombre: id, semanas: [{ riegos: offsets.length, tRiego: t, horas: t * offsets.length, frec: { dias: dias || 7, offsets, riegos: offsets.length } }] }));
const P = (sectores, programa) => ({ finca: { inicio: INI }, sectores, programa: Object.assign({ sectoresSimultaneos: 3 }, programa || {}) });
const solap = (a, b) => a.iMin < b.fMin && b.iMin < a.fMin;

// caudal automático: 1 ha, 2 × 1 m, 4 L/h → 5000 × 4 / 1000 = 20 m³/h; el valor escrito manda
assert.strictEqual(E.caudalSector(sec('a')), 20);
assert.strictEqual(E.caudalSector(sec('a', { caudalSector: 33 })), 33);

// (a) límite de caudal: 3 sectores de 20 m³/h con cabezal de 45 → nunca más de 2 a la vez
{
  const p = P([sec('A'), sec('B'), sec('C')], { cabezales: [{ nombre: 'Cabezal principal', caudalMax: 45, inicio: '00:00', fin: '24:00' }] });
  const r = E.turnos(p, prog([['A', [0], 4], ['B', [0], 4], ['C', [0], 4]]), 0);
  assert.strictEqual(r.conflictos.length, 0); assert.strictEqual(r.maxSimultaneos, 2); assert.ok(r.picoCaudal['Cabezal principal'] <= 45);
  const b = r.dias[0].bloques; assert.strictEqual(b.length, 3);
  b.forEach(x => b.forEach(y => { if (x !== y && solap(x, y)) assert.ok(x.caudal + y.caudal <= 45); }));
  assert.ok(r.dias[0].turnos.every(t => t.caudal <= 45)); assert.strictEqual(r.gruposPosibles['Cabezal principal'].n, 2);
}
// sin caudal del cabezal: manda el N.º de sectores simultáneos
{
  const r = E.turnos(P([sec('A'), sec('B'), sec('C')], { sectoresSimultaneos: 1 }), prog([['A', [0], 3], ['B', [0], 3], ['C', [0], 3]]), 0);
  assert.strictEqual(r.maxSimultaneos, 1); assert.strictEqual(r.conflictos.length, 0);
}
// (b) llave manual: el bloque completo cae dentro de su horario
{
  const p = P([sec('A', { tipoLlave: 'manual', ventanaManual: { inicio: '09:00', fin: '13:00', dias: [1, 2, 3, 4, 5] } }), sec('B', { tipoLlave: 'manual', ventanaManual: { inicio: '09:00', fin: '13:00', dias: [1, 2, 3, 4, 5] } })], { sectoresSimultaneos: 1 });
  const r = E.turnos(p, prog([['A', [0], 2], ['B', [0], 2]]), 0);
  assert.strictEqual(r.conflictos.length, 0);
  r.dias[0].bloques.forEach(b => { assert.ok(b.iMin >= 540 && b.fMin <= 780, b.inicio + '-' + b.fin); assert.ok(b.manual); });
  assert.strictEqual(r.llavesManuales, 2);
}
// (c) manual en domingo (offset 6 = 2026-01-11) → se mueve al sábado
{
  const p = P([sec('A', { tipoLlave: 'manual' })]);
  const r = E.turnos(p, prog([['A', [6], 2]]), 0);
  assert.strictEqual(r.conflictos.length, 0); const b = r.dias.flatMap(d => d.bloques)[0];
  assert.strictEqual(b.fecha, '2026-01-10'); assert.deepStrictEqual([b.movido.de, b.movido.a], ['2026-01-11', '2026-01-10']);
  assert.ok(b.iMin >= 480 && b.fMin <= 1080);
}
// (d) riego más largo que el horario → conflicto (y sugerencia)
{
  const p = P([sec('A', { tipoLlave: 'manual', ventanaManual: { inicio: '08:00', fin: '12:00', dias: [1, 2, 3, 4, 5, 6] } })]);
  const r = E.turnos(p, prog([['A', [1], 6]]), 0);
  assert.strictEqual(r.conflictos.length, 1); assert.match(r.conflictos[0].motivo, /dura más que el horario/); assert.match(r.conflictos[0].sugerencia, /Amplía el horario/);
  assert.strictEqual(r.dias.flatMap(d => d.bloques).length, 0);
}
// sin día habilitado → conflicto
{
  const r = E.turnos(P([sec('A', { tipoLlave: 'manual', ventanaManual: { inicio: '08:00', fin: '18:00', dias: [] } })]), prog([['A', [1], 2]]), 0);
  assert.strictEqual(r.conflictos.length, 1);
}
// (e) campos nuevos vacíos: no falla y riega como un sector automático con 3 a la vez
{
  const p = { finca: { inicio: INI }, sectores: [{ id: 'A', nombre: 'A' }, { id: 'B', nombre: 'B' }], programa: {} };
  const r = E.turnos(p, prog([['A', [0, 3], 2], ['B', [0], 2]]), 0, { inicio: INI });
  assert.strictEqual(r.conflictos.length, 0); assert.strictEqual(r.dias.flatMap(d => d.bloques).length, 3);
  assert.strictEqual(r.dias[0].bloques[0].inicio, '00:00'); assert.strictEqual(r.dias[0].bloques[0].manual, false);
  assert.doesNotThrow(() => E.turnos({ sectores: [] , finca: { inicio: INI } }, [], 0)); assert.doesNotThrow(() => E.turnos(P([]), [], 0));
  assert.strictEqual(E.turnosActivo(p), false);
}
// ajustes del productor (riegos y duración) y turnos/instrucciones
{
  const p = P([sec('A'), sec('B')], { ajustes: { 'A|0': { riegos: 2, tRiego: 1 } }, sectoresSimultaneos: 1 });
  const r = E.turnos(p, prog([['A', [0], 5], ['B', [0], 2]]), 0);
  assert.strictEqual(r.dias.flatMap(d => d.bloques).filter(b => b.sectorId === 'A').length, 2);
  const ins = E.instruccionesDia(r.dias[0]); assert.ok(ins.some(i => i.accion === 'abrir')); assert.match(E.textoTurnos(r), /abrir/); assert.match(E.csvTurnos(r), /^dia,fecha,sector,cabezal,llave,inicio,fin,caudal_m3h/);
}
console.log('turnos v2.37 ok');
