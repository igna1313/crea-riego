// v2.24 · P20 aviso semanal: resumen por sector, alerta del tranque y notificación una vez por semana (puro)
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js'), AV = require('../js/aviso.js');
const P = S.demo(), R = E.calcular(S.paraMotor(P));
const hoy = R.semanas[10].inicio;
const r = AV.resumen(P, R, hoy);
assert.strictEqual(r.i, 10); assert.strictEqual(r.clave, R.semanas[10].inicio); assert.strictEqual(r.sectores.length, P.sectores.length);
assert(Math.abs(r.totalM3 - R.prog.reduce((a, s) => a + s.semanas[10].m3, 0)) < 1e-6, 'sin ajustes: el total es el del programa');
// con un ajuste del productor el resumen usa lo ajustado
const s0 = R.prog[0]; P.programa.ajustes = { [s0.id + '|10']: { riegos: 3, tRiego: 2 } };
const r2 = AV.resumen(P, R, hoy); const x0 = r2.sectores[0];
assert.strictEqual(x0.riegos, 3); assert.strictEqual(x0.tRiego, 2); assert(x0.ajustado); assert(Math.abs(x0.m3 - 6 * s0.pp * s0.area * 10) < 1e-6);
delete P.programa.ajustes;
// semana fuera de temporada: antes → primera, después → última
assert.strictEqual(AV.resumen(P, R, '2000-01-01').i, 0); assert.strictEqual(AV.resumen(P, R, '2100-01-01').i, R.semanas.length - 1); assert(AV.resumen(P, R, '2100-01-01').fueraTemporada);
// tranque: sin alerta con nivel alto y umbral bajo; con umbral alto, alerta
P.aviso = { tranqueMinPct: 0 }; let t = AV.resumen(P, R, hoy).tranque; assert(t.activo); assert.strictEqual(t.alerta, null);
const kb = R.optim.sim.rows.findIndex((x, k) => k > 0 && R.optim.sim.rows[k - 1].almacen < P.oferta.tranque.volMax - 1); assert(kb > 0, 'el tranque baja de lleno en algún momento');
P.aviso = { tranqueMinPct: 100 }; t = AV.resumen(P, R, R.semanas[kb].inicio).tranque; assert(t.alerta && t.alerta.tipo === 'bajo'); assert(/tranque está en/.test(t.alerta.texto));
// proyectado: umbral justo sobre el mínimo futuro pero bajo el nivel actual
const rows = R.optim.sim.rows, vmax = P.oferta.tranque.volMax, ini = rows[9].almacen / vmax * 100, mnF = Math.min(...rows.slice(10).map(x => x.almacen)) / vmax * 100;
if (mnF < ini - 1) { P.aviso = { tranqueMinPct: Math.min(100, (mnF + ini) / 2) }; t = AV.resumen(P, R, hoy).tranque; assert.strictEqual(t.alerta.tipo, 'proyectado'); }
// sin tranque no hay alerta ni error
const Q = S.demo(); Q.oferta.tranque.activo = false; assert.strictEqual(AV.resumen(Q, E.calcular(S.paraMotor(Q)), hoy).tranque.activo, false);
// umbral inválido → valor por defecto
assert.strictEqual(AV.minPct({ aviso: { tranqueMinPct: 'x' } }), AV.MIN_DEF); assert.strictEqual(AV.minPct({}), 25); assert.strictEqual(AV.minPct({ aviso: { tranqueMinPct: 40 } }), 40);
// texto para compartir
P.aviso = { tranqueMinPct: 100 }; const tx = AV.texto(P, AV.resumen(P, R, R.semanas[kb].inicio)); const hoyTx = R.semanas[kb];
assert(tx.startsWith('Water Budget · ' + P.finca.nombre)); assert(tx.includes('Semana ' + hoyTx.label)); assert(/Total: /.test(tx)); assert(/ALERTA/.test(tx)); assert(tx.split('\n').length >= P.sectores.length + 3);
// notificación: una sola vez por semana
assert(AV.debeNotificar(null, '2026-10-10')); assert(AV.debeNotificar('2026-10-03', '2026-10-10')); assert(!AV.debeNotificar('2026-10-10', '2026-10-10')); assert(!AV.debeNotificar(null, ''));
// finca sin sectores
assert.strictEqual(AV.resumen(S.proyectoVacio('x'), E.calcular(S.paraMotor(S.proyectoVacio('x'))), hoy), null);
console.log('aviso ok');
