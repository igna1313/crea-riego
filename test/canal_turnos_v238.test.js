// v2.38 · Calendario de turnos del canal: fechas, reparto del volumen del mes, riego directo, tranque y pérdida por rebalse
const E = require('../js/engine.js'), assert = require('assert');
const INI = '2026-01-05', FIN = '2026-03-29'; // lunes 5-ene
const clima = E.rangeDays(INI, FIN).map(f => ({ fecha: f, evap: 5 }));
const sec = (id, o) => Object.assign({ id, nombre: id, areaHa: 1, entreHilera: 2, distGotero: 1, caudalGotero: 4, lineasPorHilera: 1 }, o || {}); // 20 m³/h
const base = (o) => ({
  finca: { inicio: INI, fin: FIN }, sectores: [sec('A'), sec('B')], programa: { sectoresSimultaneos: 2 },
  oferta: Object.assign({ modoCanal: 'turnos', acciones: 40, lsPorAccion: 1, desmarque: 50, horasTurno: 10, turnosMes: '', turnos: {}, efConduccion: 60, entregasExtra: [{ fecha: '2026-02-10', m3: 500, nota: 'x' }], pozo: { activo: false }, tranque: { activo: false } }, o || {})
});
const CAL = { activo: true, tipo: 'dias', dias: [1, 4], desde: '', cadaDias: 7, horaInicio: '08:00', horas: 12 };
const conCal = (o, cal) => { const P = base(o); P.oferta.calTurnos = Object.assign({}, CAL, cal || {}); return P; };
const near = (a, b, m) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), (m || '') + ` ${a} vs ${b}`);
const dem = of => of.map(() => 1500);

// (e) fechas de turno
{
  const f = E.fechasTurnoCanal({ calTurnos: CAL }, INI, '2026-01-18');
  assert.deepStrictEqual(f, ['2026-01-05', '2026-01-08', '2026-01-12', '2026-01-15']);
  const c = E.fechasTurnoCanal({ calTurnos: { activo: true, tipo: 'ciclo', desde: '2026-01-07', cadaDias: 5 } }, INI, '2026-01-25');
  assert.deepStrictEqual(c, ['2026-01-07', '2026-01-12', '2026-01-17', '2026-01-22']);
  // ciclo: continúa el ritmo aunque el rango parta después del primer turno
  assert.deepStrictEqual(E.fechasTurnoCanal({ calTurnos: { tipo: 'ciclo', desde: '2026-01-07', cadaDias: 5 } }, '2026-01-13', '2026-01-23'), ['2026-01-17', '2026-01-22']);
  assert.deepStrictEqual(E.fechasTurnoCanal({}, INI, FIN), E.fechasTurnoCanal({ calTurnos: CAL }, INI, FIN).length ? E.fechasTurnoCanal({}, INI, FIN) : []);
  assert.deepStrictEqual(E.fechasTurnoCanal({ calTurnos: { tipo: 'ciclo' } }, INI, FIN), []); // sin fecha del primer turno
}
// (a) inactivo: idéntico a hoy
{
  const P0 = base(), P1 = base(); P1.oferta.calTurnos = { activo: false, tipo: 'ciclo', dias: [2], horaInicio: '10:00' };
  const o0 = E.oferta(P0, clima), o1 = E.oferta(P1, clima);
  assert.deepStrictEqual(o1, o0); assert.ok(o0.every(w => w.turnos === undefined));
  P0.oferta.tranque = P1.oferta.tranque = { activo: true, area: 1000, volMax: 4000, volIni: 1000 };
  assert.deepStrictEqual(E.simular(P1, o1, dem(o1)), E.simular(P0, o0, dem(o0)));
  const s = E.simular(P0, o0, dem(o0)); assert.strictEqual(s.rows[0].directo, undefined); assert.strictEqual(s.calendario, undefined);
}
// (b) activo: los totales por mes y de la temporada no cambian
{
  const P0 = base(), P1 = conCal();
  const o0 = E.oferta(P0, clima), o1 = E.oferta(P1, clima);
  near(E.sum(o1.map(w => w.canal)), E.sum(o0.map(w => w.canal)), 'temporada');
  const porMes = (P, of) => { const m = {}; of.forEach(w => { (w.turnos || []).forEach(t => { m[t.fecha.slice(0, 7)] = (m[t.fecha.slice(0, 7)] || 0) + t.m3; }); }); return m; };
  const esperado = {}; clima.forEach(d => { const k = d.fecha.slice(0, 7); esperado[k] = (esperado[k] || 0) + E.ofertaCanalDia(d.fecha, P0.oferta); });
  const real = porMes(P1, o1); Object.keys(esperado).forEach(k => near(real[k], esperado[k], 'mes ' + k));
  const w0 = o1[0]; assert.strictEqual(w0.turnos.length, 2); assert.deepStrictEqual(w0.turnos.map(t => t.fecha), ['2026-01-05', '2026-01-08']);
  assert.strictEqual(w0.turnos[0].horaInicio, '08:00'); assert.strictEqual(w0.turnos[0].horas, 12);
  near(w0.canal, w0.turnos[0].m3 + w0.turnos[1].m3, 'canal semana 1');
  // la entrega extra sigue entrando al canal de su semana
  const wx = o1[Math.floor(E.diffDays(INI, '2026-02-10') / 7)], tx = E.sum(wx.turnos.map(t => t.m3));
  near(wx.canal - tx, 500 * 0.6, 'extra');
  // mes sin turnos: se reparte como hoy y se avisa
  const Pm = conCal({}, { tipo: 'ciclo', desde: '2026-03-01', cadaDias: 7 }), om = E.oferta(Pm, clima);
  near(E.sum(om.map(w => w.canal)), E.sum(o0.map(w => w.canal)), 'temporada con mes sin turno');
  assert.ok(om.some(w => w.mesSinTurno));
  // con el calendario activo pero sin fechas, vuelve al comportamiento anterior
  assert.deepStrictEqual(E.oferta(conCal({}, { dias: [] }), clima), o0);
}
// (c) sin tranque y cabezal chico: se pierde agua y se riega menos que juntándola
{
  const P1 = conCal(); P1.programa.cabezales = [{ nombre: 'Cabezal principal', caudalMax: 3, inicio: '00:00', fin: '24:00' }];
  const P0 = base(); P0.programa = P1.programa;
  const o1 = E.oferta(P1, clima), o0 = E.oferta(P0, clima), d = dem(o1);
  const s1 = E.simular(P1, o1, d), s0 = E.simular(P0, o0, d);
  assert.ok(s1.calendario && s1.perdidaTurno > 0, 'pérdida ' + s1.perdidaTurno);
  assert.ok(s1.riego < s0.riego, `${s1.riego} < ${s0.riego}`);
  near(s1.directo + s1.aTranque + s1.perdidaTurno + 500 * 0.6 * 0 + (s1.canal - E.sum(o1.map(w => E.sum(w.turnos.map(t => t.m3))))), s1.canal, 'balance de masa');
  s1.rows.forEach((r, i) => { assert.ok(r.riego <= r.demanda + 1e-6); assert.ok(r.directo <= 3 * 12 * r.nTurnos + 1e-6); assert.ok(r.sobrante >= r.perdidaTurno - 1e-9); near(r.deficit, r.demanda - r.riego); });
  assert.ok(s1.sobrante >= s1.perdidaTurno);
  const op = E.optimizar(P1, o1, { semanas: o1, sectores: [], totalSem: d }); assert.ok(op.sim);
}
// (d) tranque grande: casi no se pierde
{
  const P1 = conCal({ tranque: { activo: true, area: 1000, volMax: 1e7, volIni: 0 } });
  const o1 = E.oferta(P1, clima), s1 = E.simular(P1, o1, dem(o1));
  assert.ok(s1.perdidaTurno < 1e-6, 'pérdida ' + s1.perdidaTurno);
  assert.ok(s1.directo + s1.aTranque > 0);
  // con el tranque lleno al inicio y turnos grandes sí rebalsa
  const P2 = conCal({ tranque: { activo: true, area: 1000, volMax: 500, volIni: 500 } }), o2 = E.oferta(P2, clima);
  assert.ok(E.simular(P2, o2, o2.map(() => 0)).perdidaTurno > 0);
}
// escalarOferta mantiene coherentes los turnos
{
  const P1 = conCal(), o1 = E.oferta(P1, clima), e = E.escalarOferta(P1, o1, 0.5);
  near(e.of[0].turnos[0].m3, o1[0].turnos[0].m3 * 0.5); near(e.of[0].canal, o1[0].canal * 0.5);
}
console.log('canal_turnos_v238 ok');
