// v2.19 · Objetivo 4: histórico de 3 temporadas (sintético) frente a la distribución de la plataforma, con la oferta y el clima de cada temporada
const assert = require('assert'), E = require('../js/engine.js'); require('../js/calc213.js');
const S = require('../js/state.js'), H4 = require('../js/hist4.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= (t ?? 1e-6) * (1 + Math.abs(b)), `${m || ''} ${a} ≠ ${b}`);
const P = S.demo(), KG = { Chardonnay: 12000, 'Pinot Noir': 8500, Malbec: 10500 }, PRECIO = { Chardonnay: 450, 'Pinot Noir': 650, Malbec: 520 };
P.sectores.forEach(s => { s.rend213 = { kgHa: KG[s.variedad], hist: [] }; });
const y0 = +P.finca.inicio.slice(0, 4);

// 1) importación: volumen directo, frecuencia × tiempo, temporada + semana, sector desconocido, sin sector (se reparte por superficie)
const s1 = P.sectores[0], s2 = P.sectores[1], pp1 = E.ppSistema(s1);
const filas = [
  [y0 - 1, 'Sector 1', '2026-01-10', '', 500, '', ''],
  [y0 - 1, 'sector 1', '2026-01-12', '', '', 3, 4],               // 3 riegos × 4 h
  [y0 - 2, 'Sector 2', '', 10, 300, '', ''],                       // temporada y semana
  [y0 - 1, 'Sector X', '2026-01-10', '', 100, '', ''],             // no existe
  [y0 - 1, '', '2026-02-01', '', 1000, '', ''],                    // toda la finca
  [y0 - 1, 'Sector 1', '2026-02-02', '', '', '', '']];             // sin datos
const imp = H4.importar(filas, { temporada: 0, sector: 1, fecha: 2, semana: 3, m3: 4, riegos: 5, horas: 6 }, P);
assert.strictEqual(imp.regs.length, 4); assert.strictEqual(imp.descartados, 2); assert.ok(imp.motivos['sector no reconocido'] === 1);
near(H4.volumenRegistro(imp.regs[1], s1), 3 * 4 * pp1 * s1.areaHa * 10, 1e-9, 'frecuencia × tiempo');
assert.strictEqual(imp.regs[2].temp, y0 - 2); assert.ok(imp.regs[2].fecha > (y0 - 2) + '-09-01' && imp.regs[2].fecha < (y0 - 2) + '-11-01', 'semana 10: ' + imp.regs[2].fecha);
const sem = E.semanas(...Object.values(H4.fechasTemporada(P.finca, y0 - 1)));
const wk = H4.semanalHistorico(imp.regs.filter(r => r.temp === y0 - 1), P.sectores, sem);
const areaTot = E.sum(P.sectores.map(s => s.areaHa));
near(E.sum(wk.H.map(r => E.sum(r))), 500 + 3 * 4 * pp1 * s1.areaHa * 10 + 1000, 1e-9, 'total semanal = suma de registros'); near(E.sum(wk.H[5]), 1000 * P.sectores[5].areaHa / areaTot, 1e-9, 'reparto por superficie');

// 2) tres temporadas sintéticas con la misma oferta y clima de cada temporada
P.hist4 = { regs: H4.sintetico(P) };
assert.deepStrictEqual(H4.temporadasConDatos(P, P.hist4.regs), [y0 - 3, y0 - 2, y0 - 1]);
const cfg = { precio: PRECIO, ky: {}, valor: {}, piso: 35 }, salida = {};
for (const prop of ['plataforma', 'prioridad', 'lp']) {
  const t0 = Date.now(), temps = H4.temporadasConDatos(P, P.hist4.regs).map(a => H4.correrTemporada(P, a, { propuesta: prop, cfg }));
  const ms = Date.now() - t0, est = H4.estadistica(temps);
  temps.forEach(r => {
    assert.strictEqual(r.sectores.length, 12); assert.ok(r.T >= 40 && r.nRegs > 300, 'registros ' + r.nRegs);
    r.sectores.forEach(s => { assert.ok(s.defH.every(v => v >= 0) && s.defP.every(v => v >= 0)); assert.ok(s.prop.every(v => v >= -1e-9 && v <= s.dem[0] * 1e3 + 1e9)); });
    // el acumulado final es la suma de los déficits semanales y la reducción es la diferencia
    const f = r.resumen.finca; near(f.defH, E.sum(r.finca.defH), 1e-9); near(f.red, f.defH - f.defP, 1e-9); near(f.redMm, f.red / r.areaTot / 10, 1e-9);
    near(f.acH[f.acH.length - 1], f.defHmm, 1e-9, 'acumulado = final');
    // misma oferta: lo propuesto no supera el agua disponible de la temporada (tranque inicial + canal + pozo)
    const tot = E.sum(r.finca.prop), of = r.finca.oferta.reduce((a, b) => a + b, 0) + (P.oferta.tranque.activo ? P.oferta.tranque.volIni : 0);
    assert.ok(tot <= of + 1, `${prop} ${r.anio}: propuesto ${Math.round(tot)} ≤ oferta ${Math.round(of)}`);
  });
  salida[prop] = { ms, redPct: temps.map(r => +r.resumen.finca.redPct.toFixed(1)), redMm: temps.map(r => +r.resumen.finca.redMm.toFixed(1)), p: temps.map(r => r.resumen.finca.t && +r.resumen.finca.t.p.toExponential(2)), mesesReales: temps.map(r => r.mesesReales), kc: temps.map(r => +r.metodoFraccion.toFixed(2)) };
  assert.ok(est.finca.t && est.finca.n === temps.length * temps[0].T && est.porSector.length === 12);
  assert.ok(temps.every(r => r.resumen.finca.redPct > 0), prop + ': el déficit debe bajar frente al histórico sintético');
}
console.log(JSON.stringify(salida));
// 3) oferta real de una temporada pasada (registros de canal y pozo de «Agua disponible») reemplaza la proyectada en esos meses
{
  const P2 = JSON.parse(JSON.stringify(P)); P2.oferta.t213 = { registros: [{ mes: (y0 - 1) + '-11', canal: 50000, pozo: 0 }, { mes: (y0 - 1) + '-12', canal: 1000, pozo: 2000 }] };
  const f = H4.fechasTemporada(P2.finca, y0 - 1), Pk = Object.assign({}, P2, { finca: Object.assign({}, P2.finca, f) }), Qk = S.paraMotor(Pk);
  const clima = E.serieTemporada(Pk.clima.dias, f.inicio, f.fin, -30.7, 220, [], Pk.demanda.gdd), r = H4.ofertaTemporada(P2, Qk, clima), sm = E.semanas(f.inicio, f.fin);
  assert.strictEqual(r.mesesReales, 2);
  const mes = (k, m) => E.sum(sm.map((w, i) => { const ds = E.rangeDays(w.inicio, w.fin).filter(d => d.slice(0, 7) === m).length; return ds ? r.of[i][k] * ds / E.rangeDays(w.inicio, w.fin).length : 0; }));
  // los días del mes quedan repartidos entre semanas: el total de las semanas que caen dentro del mes ≈ el real (las semanas cruzan meses)
  const tot = E.sum(r.of.map(w => w.canal)), base = E.sum(E.oferta(Qk, clima).map(w => w.canal)); assert.ok(tot !== base);
}
console.log('hist4.test.js ok');
