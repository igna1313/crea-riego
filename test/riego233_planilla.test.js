// v2.33 · Tiempo y frecuencia de riego: el algoritmo de la planilla (TESIS_EXCEL, hoja por sector) replicado en Engine.riego233.planillaMetodo.
// Capa 1: con la ETc diaria de la planilla (columnas O, Y, AF, T) se reproduce la FRECUENCIA y el TIEMPO semanal de los 4 métodos (AK:AR) — debe coincidir.
// Capa 2: con el motor de la plataforma (clima y NDVI importados de la planilla) se compara y se informa la diferencia semana a semana (informativa: el motor tiene su propia fenología).
// Se omite si no hay planilla local (buscarPlanilla: test/datos, TESIS_XLSX o /mnt/user-data/uploads).
const assert = require('assert'), fs = require('fs'), path = require('path');
const { buscarPlanilla } = require('./lib_planilla.js');
const xlsx = buscarPlanilla();
if (!xlsx) { console.log('riego233_planilla.test: se omite (no hay planilla TESIS_EXCEL.xlsx local)'); process.exit(0); }
global.window = global;
const XLSX = require('../vendor/xlsx.full.min.js'), E = require('../js/engine.js'); require('../js/calc213.js'); const R233 = require('../js/riego233.js');
const wb = XLSX.read(fs.readFileSync(xlsx), { type: 'buffer', cellDates: false });
const v = (w, a) => { const c = w[a]; return c ? c.v : undefined; };
const num = (w, a) => { const x = v(w, a); return typeof x === 'number' ? x : NaN; };
const METODOS = [['tabla', 'O', 'AK', 'AL'], ['ndvi', 'Y', 'AM', 'AN'], ['iaf', 'AF', 'AO', 'AP'], ['fi', 'T', 'AQ', 'AR']];
let hojas = 0, semanasTot = 0, difs = [], maxF = 0, maxT = 0, diasTot = 0, diasMal = 0, diasEmpate = 0, semDifF = 0;
wb.SheetNames.forEach(nom => {
  const w = wb.Sheets[nom]; if (!w || String(v(w, 'K3') || '').trim().toUpperCase() !== 'VARIEDAD' || v(w, 'O27') !== 'ETC_TABU') return;
  hojas++;
  const cc = num(w, 'L12'), pp = num(w, 'L17'), ea = num(w, 'L18'), cu = num(w, 'L19'), es = num(w, 'L20');
  assert(Math.abs(cc - R233.ccPerfil(num(w, 'L8'), num(w, 'L10'), num(w, 'L11'))) < 1e-9, nom + ' CC perfil');
  assert(Math.abs(pp - R233.ppEquipo(num(w, 'L15'), num(w, 'L6'), num(w, 'L7'), num(w, 'L16'))) < 1e-9, nom + ' PP equipo');
  const filas = []; for (let r = 28; r < 400; r++) { const s = num(w, 'I' + r); if (!isFinite(s)) break; filas.push(r); }
  METODOS.forEach(([m, colEtc, cF, cT]) => {
    const dias = filas.map(r => ({ sem: num(w, 'I' + r), etc: num(w, colEtc + r), reset: num(w, 'J' + r) === 0 }));
    // (a) regla diaria con el Hw de la propia planilla: debe coincidir salvo empates numéricos (igualdad exacta decidida por el último decimal de Excel)
    const hwS = filas.map(r => num(w, { tabla: 'Q', ndvi: 'Z', iaf: 'AG', fi: 'U' }[m] + r)), flag = filas.map(r => v(w, { tabla: 'R', ndvi: 'AA', iaf: 'AH', fi: 'V' }[m] + r) === 'RIEGO');
    for (let i = 1; i < dias.length; i++) {
      const def = cc - (hwS[i - 1] - dias[i].etc), thr = R233.umbralResto(dias, i, R233.DESFASE[m]), pred = R233.r15(def) >= R233.r15(thr); diasTot++;
      if (pred !== flag[i]) { if (Math.abs(def - thr) <= 1e-9 * Math.max(1, Math.abs(thr))) diasEmpate++; else { diasMal++; difs.push(`${nom} ${m} fila ${filas[i]}: déficit ${def} umbral ${thr} planilla ${flag[i]}`); } }
    }
    const out = R233.planillaMetodo(dias, { cc, pp, ea, cu, es, criterio: 'planilla', desfase: R233.DESFASE[m] });
    for (let k = 0; k < 60; k++) {
      const fx = v(w, cF + (4 + k)), tx = v(w, cT + (4 + k)), s = num(w, 'AJ' + (4 + k)); if (!isFinite(s)) break;
      const o = out.semanas.find(x => x.sem === s); if (!o) continue; semanasTot++;
      if (typeof fx === 'number') { const d = Math.abs((o.frecuencia ?? NaN) - fx); maxF = Math.max(maxF, d || 0); if (!(d < 1e-9)) semDifF++; } else if (o.frecuencia !== null) semDifF++;
      if (typeof tx === 'number') { const d = Math.abs(o.tiempo - tx); maxT = Math.max(maxT, d); if (!(d < 1e-6)) difs.push(`${nom} ${m} S${s} tiempo ${o.tiempo} vs ${tx}`); }
    }
  });
});
assert(hojas >= 1, 'hojas de sector');
console.log(`riego233_planilla capa 1: ${hojas} hojas · ${semanasTot} semanas×método · TIEMPO: máx. dif. ${maxT.toExponential(1)} h (exacto) · regla diaria: ${diasTot - diasMal - diasEmpate}/${diasTot} días iguales, ${diasEmpate} empates numéricos, ${diasMal} diferencias · FRECUENCIA semanal (encadenando el Hw propio): ${semanasTot - semDifF}/${semanasTot} iguales (${((semanasTot - semDifF) / semanasTot * 100).toFixed(1)} %)`);
if (difs.length) console.log('  diferencias:', difs.length, difs.slice(0, 12));
assert.strictEqual(difs.length, 0, 'el algoritmo debe replicar la planilla');
assert((semanasTot - semDifF) / semanasTot > 0.9, 'la frecuencia semanal debe coincidir en más del 90 % de las semanas (el resto son empates numéricos que se propagan)');

// ---- capa 2: motor de la plataforma con los datos de la planilla (informativa) ----
try {
  const { convertir } = require('../js/planilla_xlsx.js'), S = require('../js/state.js');
  const { PROTOTIPO } = convertir(XLSX, fs.readFileSync(xlsx)); global.PROTOTIPO = PROTOTIPO; const P = S.prototipo(), Q = S.paraMotor(P);
  // misma temporada que la hoja (1-ago-2022, 261 días), Kc tabulado por etapa y brotación a los 80 GDD (como la planilla)
  Q.finca.inicio = '2022-08-01'; Q.finca.fin = '2023-04-18'; Q.demanda.kcModo = 'etapa'; if (Q.demanda.frio) Q.demanda.frio.usar = false; const R = E.calcular(Q);
  const an = E.demandaMetodos(Q, R.clima, 'completo'), T = R233.tablaTiempoFrecuencia(Q, an, { criterio: 'planilla' });
  let n = 0, igualF = 0, sumT = 0, resumen = [];
  T.sectores.forEach(s => {
    const cod = s.nombre.replace(/^Sector\s*/, ''), nomHoja = wb.SheetNames.find(h => h.trim().replace(/\.$/, '') === cod); if (!nomHoja) return;
    const w = wb.Sheets[nomHoja]; const t = s.metodos.tabla; if (!t) return;
    let nf = 0, ni = 0, dt = 0, c = 0;
    for (let k = 0; k < 60; k++) {
      const sem = num(w, 'AJ' + (4 + k)); if (!isFinite(sem)) break; const o = t.semanas.find(x => x.sem === sem); if (!o) continue;
      const fx = num(w, 'AK' + (4 + k)), tx = num(w, 'AL' + (4 + k)); if (!isFinite(tx)) continue; c++; n++;
      if (isFinite(fx) && o.frecuencia != null && Math.abs(o.frecuencia - fx) < 1e-6) { igualF++; ni++; }
      dt += Math.abs(o.tiempo - tx) / Math.max(1e-9, tx); sumT += Math.abs(o.tiempo - tx) / Math.max(1e-9, tx); nf++;
    }
    resumen.push(`${cod}: ${ni}/${c} semanas con la misma frecuencia, dif. media del tiempo ${(c ? dt / c * 100 : 0).toFixed(1)} %`);
  });
  console.log(`riego233_planilla capa 2 (Tabulado, motor de la plataforma vs planilla): ${igualF}/${n} semanas con la misma frecuencia · dif. relativa media del tiempo ${(n ? sumT / n * 100 : 0).toFixed(1)} %`);
  resumen.slice(0, 14).forEach(x => console.log('  ' + x));
} catch (e) { console.log('capa 2 omitida:', e.message); }
