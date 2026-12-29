// v2.47 · Calendario de riego: mismo plan que el Programa y los turnos (ajuste > práctico > tesis), grilla mensual, .ics
const assert = require('assert');
global.window = global; const E = require('../js/engine.js'), S = require('../js/state.js'); require('../js/riego233.js');
const C = require('../js/calendario.js');
const P = S.demo(), Q = S.paraMotor(P), R = E.calcular(Q);
// 1) cada riego del plan aparece una vez, en su semana, con la duración del plan
let D = C.diasRiego(Q, R), n = 0, esperado = 0;
R.prog.forEach(ps => ps.semanas.forEach((x, i) => { const b = x.practico || x; if (b.tRiego > 0) esperado += b.riegos; }));
Object.entries(D).forEach(([f, L]) => L.forEach(r => {
  n++; const w = R.semanas[r.semana]; assert(f >= w.inicio && f <= w.fin, 'fecha dentro de su semana ' + f);
  const x = R.prog.find(s => s.id === r.sectorId).semanas[r.semana], b = x.practico || x;
  assert(Math.abs(r.t - b.tRiego) < 1e-9, 'duración del plan'); assert.strictEqual(r.fuente, x.practico ? 'practico' : 'tesis');
  const ps = R.prog.find(s => s.id === r.sectorId); assert(Math.abs(r.mm - r.t * ps.pp) < 1e-9 && Math.abs(r.m3 - r.mm * ps.area * 10) < 1e-6);
}));
assert.strictEqual(n, esperado, `riegos en el calendario ${n} = riegos del plan ${esperado}`);
// sin repetidos (un sector, un riego por día)
Object.values(D).forEach(L => assert.strictEqual(new Set(L.map(r => r.sectorId)).size, L.length));
// 2) mismos días que los turnos de la semana
const i0 = R.semanas.findIndex(w => w.inicio >= '2026-12-01'), T = E.turnos(Q, R.prog, i0, { inicio: R.semanas[i0].inicio });
const dT = new Set(T.dias.flatMap(d => d.bloques.map(b => d.fecha + '|' + b.sectorId)));
const dC = new Set(Object.entries(D).flatMap(([f, L]) => L.filter(r => r.semana === i0).map(r => f + '|' + r.sectorId)));
T.conflictos.forEach(c => dT.add(c.dia + '|' + c.sectorId));
assert.deepStrictEqual([...dC].sort(), [...dT].sort(), 'calendario = turnos');
// 3) el ajuste del productor manda
const s0 = R.prog[0], Q2 = JSON.parse(JSON.stringify(Q)); Q2.programa.ajustes = { [s0.id + '|' + i0]: { riegos: 2, tRiego: 3.5 } };
D = C.diasRiego(Q2, R); const L0 = Object.values(D).flat().filter(r => r.sectorId === s0.id && r.semana === i0);
assert.strictEqual(L0.length, 2); assert(L0.every(r => r.t === 3.5 && r.fuente === 'ajuste'));
// 4) grilla y meses
assert.deepStrictEqual(C.mesesTemporada(R).slice(0, 2), ['2026-08', '2026-09']); assert.strictEqual(C.mesesTemporada(R).slice(-1)[0], R.semanas[R.semanas.length - 1].fin.slice(0, 7));
let g = C.grillaMes('2027-02'); assert.strictEqual(g[0], '2027-02-01'); assert.strictEqual(g.length % 7, 0); assert.strictEqual(g.filter(Boolean).length, 28);
g = C.grillaMes('2026-08'); assert.strictEqual(g.indexOf('2026-08-01'), 5, '1-ago-2026 es sábado'); assert.strictEqual(g.length, 42);
// 5) .ics: un evento por riego, CRLF, líneas plegadas ≤ 75
const F = C.filasPlanas(C.diasRiego(Q, R), {}, '2026-12-01', '2026-12-31');
assert(F.length > 0 && F.every(r => r.fecha.startsWith('2026-12')));
const txt = C.ics(F.concat([{ fecha: '2026-12-02', sectorId: 'x', nombre: 'Cuartel, norte; sur', variedad: 'Malbec', t: 1.25, mm: 2.8, m3: 90, fuente: 'tesis', inicio: '07:00', fin: '08:15' }]), 'Riego prueba');
assert.strictEqual((txt.match(/BEGIN:VEVENT/g) || []).length, F.length + 1); assert(/\r\n/.test(txt) && !/[^\r]\n/.test(txt));
assert(txt.split('\r\n').every(l => l.length <= 75)); assert(/DTSTART:20261202T070000/.test(txt) && /DTSTART;VALUE=DATE:/.test(txt) && /Cuartel\\, norte\\; sur/.test(txt));
assert.strictEqual(C.durTxt(1.25), '1 h 15 min'); assert.strictEqual(C.durTxt(0.5), '30 min'); assert.strictEqual(C.durTxt(2), '2 h');
console.log('calendario_v247 OK ·', n, 'riegos en el calendario');
