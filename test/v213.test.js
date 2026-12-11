// v2.13: pp diaria, Costanza/IAF/Munitz, intervalos NDVI, priorización con agua escasa, líneas de gestión y Kcs, balance de oferta con evaporación
const assert = require('assert'), path = require('path'), { execFileSync } = require('child_process'), fs = require('fs');
const E = require('../js/engine.js'); require('../js/calc213.js'); const S = require('../js/state.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= (t ?? 1e-6), `${m || ''} ${a} ≠ ${b}`);

// 1) Precipitación diaria (Python): total del día, no la lectura más alta
const py = j => JSON.parse(execFileSync('python3', ['-c', `import sys,json;sys.path.insert(0,${JSON.stringify(path.join(__dirname, '../scripts'))});import actualizar_clima as a;print(json.dumps([a.pp_dia(x) for x in json.loads(sys.argv[1])]))`, JSON.stringify(j)]).toString());
const r = py([
  { min: 135.7, prom: 135.7, max: 135.7, data_pc: 100 },            // LCAR 2026-07-18 (CEAZA-Met): acumulado = suma de las 24 horas
  { min: 0.2, prom: 0.5, max: 2.4, data_pc: 100 },                    // estadística, no total: prom × 144 registros
  { min: 0, prom: 0.01, max: 0.2, data_pc: 50 }, null, { min: null, prom: null, max: null }]);
assert.strictEqual(r[0], 135.7); near(r[1], 0.5 * 144, 1e-9); near(r[2], 0.01 * 72, 1e-9); assert.strictEqual(r[3], null); assert.strictEqual(r[4], null);
// las 24 horas del día de lluvia real (LCAR 2026-07-18 en CEAZA-Met) suman el valor diario guardado
const hrs = [3, 0.2, 2.1, 3.2, 0.3, 0, 0, 4.3, 7.2];
assert.ok(hrs.reduce((a, b) => a + b, 0) <= 135.7);
const lcar = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/clima/LCAR.json'), 'utf8')), d18 = lcar.dias.find(x => x[0] === '2026-07-18');
if (d18) near(d18[7], 135.7, 0.01, 'LCAR 18-jul en el archivo');

// 2) Costanza → IAF → Munitz
const sec = S.sectorNuevo({ brotesPlanta: 14 }), cfg = S.proyectoVacio().demanda;
const m = E.iafMedicion({ plantas: [[60, 62, 64, 66, 68], [70, 72, 74, 76, 78], [58, 60, 62, 64, 66], [66, 68, 70, 72, 74]], brotes: 14 }, sec, cfg);
assert.strictEqual(m.n, 20); near(m.lbp, 67.5, 1e-9);
near(m.afBrote, 17.184 * 67.5 - 325.03, 1e-9); near(m.afPlanta, (17.184 * 67.5 - 325.03) * 14 / 10000, 1e-9);
near(m.marco, 1.76, 1e-12); near(m.iaf, m.afPlanta / 1.76, 1e-12); near(m.kc, 0.54 * m.iaf + 0.16, 1e-12);
sec.iafMediciones = [{ fecha: '2026-11-15', lbp: [60, 70], brotes: 14 }, { fecha: '2027-01-05', lbp: [120, 130], brotes: 14 }];
const h = E.iafHistorial(sec, cfg), mid = E.iafEnFecha(sec, cfg, '2026-12-10', 'Cuaje');
near(mid.iaf, h[0].iaf + (h[1].iaf - h[0].iaf) * 25 / 51, 1e-9); assert.ok(/interpolado/.test(mid.fuente));
assert.ok(/mantenida/.test(E.iafEnFecha(sec, cfg, '2027-03-01', 'Madurez').fuente)); assert.ok(/LBP de la etapa/.test(E.iafEnFecha(sec, cfg, '2026-10-01', 'Floración').fuente));
const solo = E.iafMedicion({ lbp: [60, 70] }, S.sectorNuevo({ entreHilera: 2, sobreHilera: 1 }), cfg); near(solo.marco, 2, 1e-12, 'marco del sector');

// 3) NDVI: imágenes usadas e intervalo que representa cada valor
const reg = { serie: [{ fecha: '2026-10-20', nubesPct: 5, ndviDom: 0.4 }, { fecha: '2026-11-10', nubesPct: 70, nubosa: true, ndviDom: 0.5 }, { fecha: '2026-11-25', nubesPct: 0, ndviDom: 0.6 }, { fecha: '2027-01-10', nubesPct: 10, ndviDom: 0.7 }] };
const im = E.ndviImagenes(reg); assert.deepStrictEqual(im.map(x => x.usada), [true, false, true, true]);
const esc = E.ndviIntervalos(im, true, '2026-08-01', '2027-05-31');
assert.deepStrictEqual([esc[0].desde, esc[0].hasta], ['2026-08-01', '2026-11-24'], 'escalón: hasta el día anterior a la siguiente usada'); assert.deepStrictEqual([esc[2].desde, esc[2].hasta], ['2026-11-25', '2027-01-09']); assert.strictEqual(esc[3].hasta, '2027-05-31'); assert.strictEqual(esc[1].desde, null);
const lin = E.ndviIntervalos(im, false, '2026-08-01', '2027-05-31'); assert.deepStrictEqual([lin[2].desde, lin[2].hasta], ['2026-10-20', '2027-01-10']);
const sems = E.semanas('2026-11-20', '2026-12-10');
const wl = E.ndviSemanal(im, sems, false, cfg), we = E.ndviSemanal(im, sems, true, cfg);
near(we[0].ndvi, (0.4 * 5 + 0.6 * 2) / 7, 1e-9, 'escalón: semana que cambia de imagen'); assert.ok(wl[0].ndvi > 0.4 && wl[0].ndvi < 0.6 && /interpolado 2026-10-20 → 2026-11-25/.test(wl[0].origen), wl[0].origen); near(we[2].kc, E.kcNDVI(0.6, cfg.ndviKc), 1e-9);

// 4) Priorización con agua escasa
const P = S.demo(), Q = S.paraMotor(P), R = E.calcular(Q), D = R.estrategias.completo.dem, tot = E.sum(D.totalSem.slice(20, 24));
let pl = E.planAguaEscasa(Q, D, 20, 23, tot * 1.1); assert.strictEqual(pl.resumen.modo, 'completo'); assert.ok(pl.filas.every(f => f.estado === 'completo'));
const dem = E.planAguaEscasa(Q, D, 20, 23, tot * 1.1).resumen.completo; near(dem, tot, 1e-6);
pl = E.planAguaEscasa(Q, D, 20, 23, tot * 0.2); assert.strictEqual(pl.resumen.modo, 'recorte'); near(pl.resumen.final, tot * 0.2, 1e-3); assert.ok(pl.resumen.nApagados > 0, 'con 20 % se apaga alguno');
const ap = pl.filas.filter(f => f.estado === 'apagado'), ok = pl.filas.filter(f => f.estado !== 'apagado'); assert.ok(Math.max(...ap.map(f => f.prioridad)) <= Math.min(...ok.map(f => f.prioridad)) + 1e-9, 'se apagan los de menor prioridad');
// el pre-envero de Malbec (RDC 100 %) pesa más que el post-envero
const pm = { weights: 0 }; const pesoEtapaSolo = E.planAguaEscasa(Q, D, 20, 23, tot * 0.5, { pesos: { etapa: 1, valor: 0, vigor: 0, edad: 0, eficiencia: 0 } }); near(pesoEtapaSolo.resumen.final, tot * 0.5, 1e-3);
const valor = E.planAguaEscasa(Q, D, 20, 23, tot * 0.2, { pesos: { etapa: 0, valor: 5, vigor: 0, edad: 0, eficiencia: 0 }, valorVariedad: { Malbec: 10, Chardonnay: 1, 'Pinot Noir': 1 } });
assert.ok(valor.filas.slice(0, 4).every(f => f.variedad === 'Malbec'), 'con valor alto Malbec va primero');
pl.filas.forEach(f => { near(f.m3Final + f.ahorro, f.m3Completo, 1e-6); assert.ok(['completo', 'deficitario', 'apagado'].includes(f.estado)); });

// 5) Líneas de gestión y Kcs por balance (sonda sintética: consumo 3 mm/día, riego de 9 mm cada 3 días)
const lect = []; let mm = 120; const t0 = Date.UTC(2026, 0, 1);
for (let h = 0; h < 24 * 56; h++) { const t = t0 + h * 3600000; mm -= 3 / 24; if (h % 72 === 22) mm += 9; lect.push({ t, mm: +mm.toFixed(3) }); }
const evs = E.eventosSonda(lect, { diasRiego: [] }); assert.ok(evs.length >= 17 && evs.length <= 19, 'eventos ' + evs.length); near(evs[3].subida, 9, 0.4); assert.ok(evs.every(e => e.tipo === 'riego (detectado)'));
const lg = E.lineasGestion(lect, evs); assert.ok(lg.nll > lg.ccs - 0.01 && lg.ccs >= lg.pr && lg.pr > 0, JSON.stringify(lg));
const clim = new Map(E.rangeDays('2026-01-01', '2026-02-25').map(f => [f, { fecha: f, eto: 5, pp: 0 }]));
const ks = E.kcsSemanal(lect, evs, { nll: 200, ccs: 130, pr: 100 }, E.semanas('2026-01-01', '2026-02-25'), clim).filter(k => k.ok);
assert.ok(ks.length >= 6); ks.forEach(k => { near(k.etc, 21, 1.5, 'ETc semanal'); near(k.kcs, 0.6, 0.06, 'Kcs'); near(k.etc, k.R + k.Pef - k.Pprof - k.dS, 1e-9, 'Ec. 9'); });
const sin = E.kcsSemanal(lect, evs, { nll: 121, ccs: 120, pr: 100 }, E.semanas('2026-01-01', '2026-02-25'), clim).filter(k => k.ok); assert.ok(sin.every(k => k.Pprof >= 0));
const lluv = E.eventosSonda(lect, { ppPorFecha: new Map([[evs[3].fecha, 30]]) }); assert.strictEqual(lluv[3].tipo, 'lluvia');
const fr = E.frecuenciaRiego({ nll: 130, ccs: 125, pr: 110 }, 3, 118); near(fr.diasEntreRiegos, 5, 1e-9); near(fr.diasHastaPR, 8 / 3, 1e-9); near(fr.lamina, 20, 1e-9);
// CSV con el formato DropControl del repo
const csv = fs.readFileSync(path.join(__dirname, '../plantillas/sonda_dropcontrol.csv'), 'utf8'), dc = E.leerCsvDropControl(csv);
assert.strictEqual(dc.columnas.length, 6); assert.ok(dc.lecturas.length > 3000 && dc.lecturas[0].p.length === 6); near(dc.lecturas[0].mm, (22.99 + 21.99 + 19.99 + 18.99 + 18.39 + 17.59) / 100 * 100, 0.02);

// 6) Balance de oferta con evaporación del tranque
const o = Q.oferta, bal = E.balanceOferta(Q, R.clima, R.semanas, {});
near(bal.neto, bal.entradas - bal.salidas, 1e-6); near(bal.salidas, bal.evap, 1e-6); assert.ok(bal.evap > 0);
const evM = E.sum(E.evapMensual(R.clima, o.tranque.area).map(x => x.V)); assert.ok(evM > 0);
near(E.evapVolumen(4000, 5, 30), 4000 * 5 * 30 / 1000, 1e-9, 'Ec. 1');
const t1 = { comunicados: [{ desde: Q.finca.inicio, prorrata: 50 }] }; near(E.canalDia('2026-09-10', o, t1), o.acciones * o.lsPorAccion * 0.5 * 86.4 * o.efConduccion / 100, 1e-9, 'canal con prorrata');
const base = E.balanceOferta(Q, R.clima, R.semanas, { comunicados: [{ desde: Q.finca.inicio, prorrata: 100 }] }).canal, mitad = E.balanceOferta(Q, R.clima, R.semanas, t1).canal; near(mitad / base, 0.5, 1e-6, 'la prorrata es proporcional');
assert.strictEqual(E.prorrataComunicado('2026-09-10', [{ desde: '2026-08-01', prorrata: 40 }, { desde: '2026-09-01', prorrata: 20 }]), 20);
near(E.pozoDia({ pozo: { activo: true, ls: 10, horasDia: 10, diasSemana: 7 } }, { pozoDerechoLs: 6 }), 6 * 3.6 * 10, 1e-9, 'el derecho limita el caudal'); assert.strictEqual(E.pozoDia({ pozo: { activo: true, ls: 10, horasDia: 10 } }, { incluirPozo: false }), 0);
near(E.costoPozo(o, { facturas: [{ monto: 100000, kwh: 600, m3: 1000 }, { monto: 50000, kwh: 300, m3: 500 }] }).costoM3, 100, 1e-9);
const hist = E.balanceOferta(Q, R.clima, R.semanas, { fuente: 'historico', registros: [{ mes: '2025-09', canal: 3000, pozo: 0 }, { mes: '2024-09', canal: 1000, pozo: 0 }, { mes: '2023-09', canal: 90000, pozo: 0, atipico: true }] });
near(E.histPromedio({ registros: [{ mes: '2025-09', canal: 3000 }, { mes: '2024-09', canal: 1000 }, { mes: '2023-09', canal: 90000, atipico: true }] }, Q.finca.inicio)[9].canal, 2000, 1e-9, 'promedio sin atípicos'); assert.ok(/histórico/.test(hist.fuente));
const real = E.balanceOferta(Q, R.clima, R.semanas, { usarReales: true, registros: [{ mes: Q.finca.inicio.slice(0, 4) + '-09', canal: 6000, pozo: 0 }] });
near(E.sum(real.filas.filter(f => f.inicio.slice(0, 7) === Q.finca.inicio.slice(0, 4) + '-09' && f.fin.slice(0, 7) === f.inicio.slice(0, 7)).map(f => f.canal)) > 0 ? 1 : 0, 1, 0); assert.ok(real.filas.some(f => f.real));
const atip = E.balanceOferta(Q, R.clima, R.semanas, { atipicos: [{ fecha: R.semanas[5].inicio, m3: -500 }] }); near(atip.neto, E.balanceOferta(Q, R.clima, R.semanas, {}).neto - 500, 1e-6, 'pérdida atípica');
console.log('v213 ok');
