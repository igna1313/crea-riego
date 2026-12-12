// v2.25 · F2 pronóstico en el programa: conversión, resumen, alertas de lluvia, ajuste de las 2 semanas, volver al plan original (puro, sin red)
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js'), PR = require('../js/pronostico.js'), Plan = require('../js/plan.js');
const P = S.demo(); let R = E.calcular(S.paraMotor(P));
const i0 = 12, hoy = R.semanas[i0].inicio, mas = k => E.addDays(hoy, k);
// respuesta tipo Open-Meteo: 8 días, lluvia fuerte el día 3
const js = { daily: { time: Array.from({ length: 8 }, (_, k) => mas(k)), temperature_2m_max: Array(8).fill(24), temperature_2m_min: Array(8).fill(10), temperature_2m_mean: Array(8).fill(17), relative_humidity_2m_mean: Array(8).fill(55), shortwave_radiation_sum: Array(8).fill(22), wind_speed_10m_mean: Array(8).fill(2), precipitation_sum: [0, 0, 0, 18, 2, 0, 0, 0], et0_fao_evapotranspiration: [3.5, 3.5, 3.5, 2, 3, 3.5, 3.5, 3.5] } };
assert(PR.url(-30.7, -71.3).includes('forecast_days=8') && /latitude=-30.7&longitude=-71.3/.test(PR.url(-30.7, -71.3)));
const pron = PR.crear(js, P.finca.lat, P.finca.lon, '2026-12-12T10:00:00Z');
assert.strictEqual(pron.dias.length, 8); assert(pron.dias.every(d => d.pron)); assert(/Open-Meteo/.test(pron.fuente));
assert.deepStrictEqual(PR.convertir({}), []);
// resumen: ventana de 7 días, lluvia efectiva con la regla del proyecto (P > 5 → 0,8 P)
const rs = PR.resumen(P, pron, hoy);
assert.strictEqual(rs.dias.length, 7); assert.strictEqual(rs.desde, hoy); assert(Math.abs(rs.pp - 20) < 1e-9); assert(Math.abs(rs.pef - 18 * 0.8) < 1e-9, 'solo el día de 18 mm es efectivo');
assert(Math.abs(rs.etoPron - 22.5) < 1e-9); assert(rs.etoProm > 0 && isFinite(rs.difEtoPct)); assert.strictEqual(rs.maxLluvia.mm, 18);
assert.strictEqual(PR.resumen(P, pron, '2100-01-01'), null);
// alertas: nombra el día y los sectores con riego esa semana
const al = PR.alertas(P, R, pron, hoy);
assert.strictEqual(al.length, 1); assert.strictEqual(al[0].fecha, mas(3)); assert(/Viene lluvia de 18 mm el /.test(al[0].texto)); assert(/considera postergar o reducir el riego/.test(al[0].texto));
const conRiego = R.prog.filter(s => Plan.valorPlan(P, R, s.id, i0).riegos > 0); assert(conRiego.length > 0); assert.strictEqual(al[0].sectores.length, conRiego.length); assert(al[0].texto.includes(conRiego[0].nombre));
// sin lluvia sobre el umbral no hay aviso
assert.strictEqual(PR.alertas(P, R, PR.crear({ daily: Object.assign({}, js.daily, { precipitation_sum: [0, 4, 0, 0, 0, 0, 0, 0] }) }, 0, 0), hoy).length, 0);
// ajuste: solo la semana en curso y la siguiente; lluvia fuerte → menos riego
const aj = PR.calcularAjuste(P, R, pron, hoy);
assert.deepStrictEqual(aj.semanas, [i0, i0 + 1]); assert(aj.cambios.length > 0, 'la lluvia y la ETo pronosticadas cambian el plan');
assert(aj.cambios.every(c => c.i === i0 || c.i === i0 + 1), 'no toca otras semanas');
assert(aj.cambios.some(c => c.despues.m3 < c.antes.m3 - 1e-6), 'con lluvia baja el volumen');
// el proyecto no cambia al calcular
assert(!P.programa.ajustes || !Object.keys(P.programa.ajustes).length);
const antes = {}; R.prog.forEach(s => s.semanas.forEach((x, i) => { antes[s.id + '|' + i] = x.m3; }));
const k = PR.aplicar(P, aj, pron, hoy); assert.strictEqual(k, aj.cambios.length);
assert.strictEqual(Object.keys(P.programa.ajustes).length, aj.cambios.length); assert(P.programa.pron && P.programa.pron.fecha === hoy && /Open-Meteo/.test(P.programa.pron.fuente));
// el programa ajustado lo ve Plan.valorPlan (lo que usan Inicio, Plan vs aplicado y Reportes)
const c0 = aj.cambios[0], v = Plan.valorPlan(P, R, c0.sid, c0.i); assert.strictEqual(v.riegos, c0.despues.riegos); assert(v.ajustado);
// R (plan original) no cambió
R.prog.forEach(s => s.semanas.forEach((x, i) => assert.strictEqual(x.m3, antes[s.id + '|' + i])));
// un ajuste propio del productor no se pisa
const Q = S.demo(), RQ = E.calcular(S.paraMotor(Q)); const sidP = RQ.prog[0].id; Q.programa.ajustes = { [sidP + '|' + i0]: { riegos: 5, tRiego: 1 } };
const ajQ = PR.calcularAjuste(Q, RQ, pron, hoy); assert(ajQ.propios.some(x => x.sid === sidP && x.i === i0)); assert(!ajQ.cambios.some(x => x.sid === sidP && x.i === i0));
PR.aplicar(Q, ajQ, pron, hoy); assert.deepStrictEqual(Q.programa.ajustes[sidP + '|' + i0], { riegos: 5, tRiego: 1 });
PR.restaurar(Q); assert.deepStrictEqual(Q.programa.ajustes[sidP + '|' + i0], { riegos: 5, tRiego: 1 }, 'volver no borra los ajustes del productor');
// volver al plan original
const q = PR.restaurar(P); assert.strictEqual(q, aj.cambios.length); assert.strictEqual(Object.keys(P.programa.ajustes).length, 0); assert(!P.programa.pron);
assert.strictEqual(PR.restaurar(P), 0);
// fuera de temporada no se ajusta nada
assert.deepStrictEqual(PR.calcularAjuste(P, R, pron, '2100-01-01').cambios, []);
console.log('pronóstico ok · cambios', aj.cambios.length, '· alertas', al.length);
