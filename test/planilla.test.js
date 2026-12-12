// P25 (v2.22): validación del motor contra la planilla TESIS_EXCEL, semana a semana (3 temporadas).
// v2.25: los datos reales del predio ya no están en el repositorio. Este test usa la planilla .xlsx local (variable PLANILLA_XLSX,
// test/datos/local/TESIS_EXCEL.xlsx o /mnt/user-data/uploads/*TESIS_EXCEL*.xlsx) y se omite si no existe.
const assert = require('assert'), fs = require('fs'), path = require('path');
const { buscarPlanilla } = require('./lib_planilla.js');
const xlsx = buscarPlanilla();
if (!xlsx) { console.log('planilla.test: se omite (no hay planilla TESIS_EXCEL.xlsx local)'); process.exit(0); }
global.window = global;
const XLSX = require('../vendor/xlsx.full.min.js'), { convertir } = require('../js/planilla_xlsx.js');
const conv = convertir(XLSX, fs.readFileSync(xlsx)); global.PROTOTIPO = conv.PROTOTIPO;
const V = require('../js/validar.js');
const ref = conv.REF;
const out = V.validar(ref), f = (v, k) => (+v).toFixed(k == null ? 3 : k);
console.log('Planilla: GDD_DIARIO distinto del cálculo correcto en', out.planilla.gddDiasDistintos, 'de', out.planilla.dias, 'días; negativos:', out.planilla.gddNegativos, '; máx. diferencia diaria', f(out.planilla.gddMaxDifDia, 1), '°C·d');
out.temporadas.forEach((t, i) => {
  const r = t.resumen, o = out.ofertas[i].resumen;
  console.log(`\nTemporada ${t.anio}-${t.anio + 1}: ${r.semanas} semanas, ${r.dias} días`);
  console.log('  ETo semanal           motor-planilla  máx', f(r.eto.max), 'mm');
  console.log('  GDD acumulado         motor-planilla  máx', f(r.accVsPlanilla.max, 1), '°C·d (media', f(r.accVsPlanilla.media, 1) + ')   motor-control máx', f(r.accVsControl.max, 6));
  console.log('  Kc medio semanal      motor-planilla  máx', f(r.kcVsPlanilla.max), '   motor-control máx', f(r.kcVsControl.max, 6));
  console.log('  ETc semanal           motor-planilla  máx', f(r.etcVsPlanilla.max), 'mm (media', f(r.etcVsPlanilla.media) + ')   motor-control máx', f(r.etcVsControl.max, 6), 'mm');
  console.log('  ETc temporada: motor', f(r.etcTotalM, 1), ' planilla', f(r.etcTotalP, 1), ' control', f(r.etcTotalC, 1), 'mm');
  console.log('  días con etapa distinta: vs planilla', r.diasFenoDistintoPlanilla, ' vs control', r.diasFenoDistintoControl);
  console.log('  Canal semanal motor-planilla máx', f(o.canal.max, 9), 'm³ · canal temporada', f(o.canalMotor, 0), 'vs', f(o.canalPlanilla, 0), '· evaporación', f(o.evapMotor, 0), 'vs', f(o.evapPlanilla, 0), 'm³');
  // el motor reproduce la regla de la planilla con GDD correcto
  assert(r.eto.max < 1e-9, 'ETo');
  assert(r.accVsControl.max < 1e-6 && r.kcVsControl.max < 1e-9 && r.etcVsControl.max < 1e-9, 'el motor debe coincidir con el control');
  assert(r.diasFenoDistintoControl === 0, 'etapas vs control');
  assert(r.difEntreSectoresKc < 1e-12, 'todos los sectores usan el mismo Kc por etapa');
  assert(o.canal.max < 1e-6, 'oferta de canal');
  // toda diferencia con la planilla se explica por su GDD: si la etapa difiere, el GDD acumulado de la planilla no es el correcto
  t.dias.filter(d => d.fenoM !== d.fenoP).forEach(d => assert(Math.abs(d.accP - d.accC) > 1e-6, 'diferencia de etapa sin explicación el ' + d.fecha));
  t.semanas.filter(w => Math.abs(w.etcM - w.etcP) > 1e-6).forEach(w => assert(Math.abs(w.accP - w.accC) > 1e-6 || t.dias.some(d => d.fecha >= w.inicio && d.fecha <= E_addDays(w.inicio, 6) && Math.abs(d.accP - d.accC) > 1e-6), 'ETc distinta sin explicación en ' + w.semana));
});
function E_addDays(f, n) { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
console.log('\nEo (Valiantzas) motor vs planilla, mismos datos: media', f(out.clima.eoValiantzas.media, 2), 'máx', f(out.clima.eoValiantzas.max, 2), 'mm/d · Ra: media', f(out.clima.ra.media, 2), 'máx', f(out.clima.ra.max, 2), 'MJ/m²d (n=' + out.clima.nEo + ')');
assert(out.planilla.gddDiasDistintos > 0 && out.planilla.gddNegativos > 0);
console.log('planilla.test OK');
