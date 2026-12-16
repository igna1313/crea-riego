// v2.39 · Tiempo mínimo por riego (capa práctica), verificación del suelo y horario punta
global.window = global;
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js');
require('../js/riego233.js');
const Q = S.paraMotor(S.demo());
const clon = o => JSON.parse(JSON.stringify(o));

// 1) apagado (0): el plan es idéntico y no hay capa práctica
const Q0 = clon(Q); Q0.programa.tiempoMinRiego = 0;
const R0 = E.calcular(Q0);
assert(R0.prog.every(s => s.semanas.every(w => w.practico === null)), 'apagado → practico null');
const Qv = clon(Q); Qv.programa.tiempoMinRiego = '';
assert(E.calcular(Qv).prog.every(s => s.semanas.every(w => w.practico === null)), 'vacío → apagado');

// 2) encendido (1 h): mismas horas y agua; menos riegos; t' ≥ tMin; los campos de la tesis no cambian
const Q1 = clon(Q); Q1.programa.tiempoMinRiego = 1;
const R1 = E.calcular(Q1); let n = 0;
R1.prog.forEach((s, k) => s.semanas.forEach((w, i) => {
  const o = R0.prog[k].semanas[i];
  ['riegos', 'tRiego', 'horas', 'db', 'm3'].forEach(c => assert.strictEqual(w[c], o[c], c));
  assert.deepStrictEqual(w.frec.offsets, o.frec.offsets);
  if (!w.practico) { assert(w.riegos === 0 || w.tRiego >= 1 - 1e-9, 'sin práctico solo si ya es ≥ mínimo'); return; }
  n++; const p = w.practico;
  assert(Math.abs(p.horas - w.horas) < 1e-9 && Math.abs(p.riegos * p.tRiego - w.horas) < 1e-9, 'misma agua');
  assert(p.riegos >= 1 && p.riegos < w.riegos, 'menos riegos');
  assert(p.corto ? p.riegos === 1 && p.tRiego < 1 : p.tRiego >= 1 - 1e-9, 't′ ≥ mínimo');
  assert.strictEqual(p.frec.offsets.length, p.riegos);
  assert(p.frec.offsets.every(d => d >= 0 && d < 7 && w.frec.offsets.includes(d)), 'días tomados de los de la tesis');
}));
assert(n > 0, 'el ejemplo tiene semanas con riegos cortos');

// 3) unitario: H < tMin → un riego y corto = true; 4 × 0,22 h con mínimo 0,5 → 1 riego de 0,88 h
let p = E.practicoDe({ riegos: 4, tRiego: 0.2, frec: { dias: 7, offsets: [0, 2, 4, 6] } }, 1, 7);
assert.strictEqual(p.riegos, 1); assert(p.corto); assert(Math.abs(p.tRiego - 0.8) < 1e-9);
p = E.practicoDe({ riegos: 4, tRiego: 0.22, frec: { dias: 7, offsets: [0, 2, 4, 6] } }, 0.5, 7);
assert.strictEqual(p.riegos, 1); assert(!p.corto); assert(Math.abs(p.tRiego - 0.88) < 1e-9);
p = E.practicoDe({ riegos: 6, tRiego: 0.5, frec: { dias: 7, offsets: [0, 1, 2, 4, 5, 6] } }, 1, 7);
assert.strictEqual(p.riegos, 3); assert(Math.abs(p.tRiego - 1) < 1e-9); assert.strictEqual(p.frec.offsets.length, 3);
assert.strictEqual(E.practicoDe({ riegos: 2, tRiego: 1.5, frec: { dias: 7, offsets: [0, 3] } }, 1, 7), null);
assert.strictEqual(E.practicoDe({ riegos: 2, tRiego: 0.3, frec: { dias: 7, offsets: [0, 3] } }, 0, 7), null);

// 4) los turnos programan el plan práctico
{
  const i = R1.prog[0].semanas.findIndex(w => w.practico); assert(i >= 0);
  const w = R1.prog[0].semanas[i], res = E.turnos(Q1, R1.prog, i, { inicio: R1.semanas[i].inicio });
  const b = res.dias.flatMap(d => d.bloques).filter(x => x.sectorId === R1.prog[0].id);
  assert.strictEqual(b.length, w.practico.riegos, 'n.º de bloques = riegos prácticos');
  assert(b.every(x => Math.abs((x.fMin - x.iMin) - Math.round(w.practico.tRiego * 60)) <= 1));
}

// 5) verificación del suelo: Hw ≤ CC, serie semanal, umbral y días bajo el umbral
{
  const V = E.verificarSuelo(Q1, R1); assert.strictEqual(V.sectores.length, R1.prog.length);
  V.sectores.forEach(s => {
    assert(s.hwMin <= s.cc + 1e-9 && isFinite(s.hwMin) && s.hwMinPct <= 100 + 1e-9);
    assert(s.umbral > 0 && s.diasBajo >= 0 && s.diasBajo <= s.dias && s.semanal.length > 0 && s.semanal.every(x => x.hw <= s.cc + 1e-9));
  });
  // sin ninguna agua aplicada el suelo se seca más que con el plan
  const Qn = clon(Q1); Qn.programa.ajustes = {}; R1.semanas.forEach((_, i) => R1.prog.forEach(s => { Qn.programa.ajustes[s.id + '|' + i] = { riegos: 0, tRiego: 0 }; }));
  const Vn = E.verificarSuelo(Qn, R1); assert(Vn.sectores.every((s, k) => s.hwMin <= V.sectores[k].hwMin + 1e-9));
  // el suelo no baja del punto de marchitez; sin riego queda más ETc sin cubrir
  V.sectores.concat(Vn.sectores).forEach(s => assert(s.hwMin >= s.pmp - 1e-9 && s.etcNoCubierta >= 0));
  assert(Vn.sectores.some((s, k) => s.etcNoCubierta > V.sectores[k].etcNoCubierta + 1 || s.hwMin < V.sectores[k].hwMin - 1), 'sin riego se seca más');
}

// 6) horario punta: bloquea el horario en los meses elegidos; si no cabe, conflicto
{
  const sec = id => ({ id, nombre: id, areaHa: 1, entreHilera: 2, distGotero: 1, caudalGotero: 4, lineasPorHilera: 1 });
  const prog = t => [{ id: 'A', nombre: 'A', semanas: [{ riegos: 1, tRiego: t, horas: t, frec: { dias: 7, offsets: [0], riegos: 1 } }] }];
  const P = punta => ({ finca: { inicio: '2026-06-01' }, sectores: [sec('A')], programa: { sectoresSimultaneos: 3, cabezales: [{ nombre: 'Cabezal principal', caudalMax: '', inicio: '17:00', fin: '24:00', punta }] } });
  const pu = { activo: true, desde: '18:00', hasta: '23:00', meses: [6] };
  let r = E.turnos(P(pu), prog(1), 0); const b = r.dias[0].bloques[0];
  assert(b.fMin <= 18 * 60 || b.iMin >= 23 * 60, 'fuera de punta'); assert.strictEqual(r.conflictos.length, 0);
  r = E.turnos(P(pu), prog(3), 0); assert.strictEqual(r.conflictos.length, 1); assert.strictEqual(r.conflictos[0].motivo, 'No cabe fuera del horario punta'); assert(r.conflictos[0].sugerencia);
  r = E.turnos(P({ activo: true, desde: '18:00', hasta: '23:00', meses: [7] }), prog(3), 0); assert.strictEqual(r.conflictos.length, 0, 'otro mes: sin bloqueo');
  r = E.turnos(P(Object.assign({}, pu, { activo: false })), prog(3), 0); assert.strictEqual(r.conflictos.length, 0, 'apagado: sin bloqueo');
  r = E.turnos(P(undefined), prog(3), 0); assert.strictEqual(r.conflictos.length, 0);
}

// 7) sector con más caudal que el cabezal: sigue regando solo y avisa (advertencia, no conflicto)
{
  const p = { finca: { inicio: '2026-01-05' }, sectores: [{ id: 'A', nombre: 'A', areaHa: 1, entreHilera: 2, distGotero: 1, caudalGotero: 4, lineasPorHilera: 1 }], programa: { cabezales: [{ nombre: 'Cabezal principal', caudalMax: 10 }] } };
  const r = E.turnos(p, [{ id: 'A', nombre: 'A', semanas: [{ riegos: 1, tRiego: 2, horas: 2, frec: { dias: 7, offsets: [0], riegos: 1 } }] }], 0);
  assert.strictEqual(r.conflictos.length, 0); assert.strictEqual(r.dias[0].bloques.length, 1);
  assert(/El caudal del sector supera el del cabezal: regará con menos presión de la diseñada\. Considera dividirlo en subsectores o revisar el caudal máximo\./.test(r.advertencias[0].texto));
}
console.log('practico_v239 OK');
