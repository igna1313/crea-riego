// v2.25: importar la planilla .xlsx produce el mismo proyecto que daba js/prototipo.js (ya retirado del repositorio por contener datos reales).
// Se omite si no hay planilla local. Con PROTOTIPO_JS=<ruta a un prototipo.js antiguo> y REF_JSON=<ruta a planilla_ref.json> compara valor por valor.
const assert = require('assert'), fs = require('fs');
const { buscarPlanilla } = require('./lib_planilla.js');
const xlsx = buscarPlanilla();
if (!xlsx) { console.log('planilla_xlsx.test: se omite (no hay planilla TESIS_EXCEL.xlsx local)'); process.exit(0); }
global.window = global;
const XLSX = require('../vendor/xlsx.full.min.js'), { convertir } = require('../js/planilla_xlsx.js'), S = require('../js/state.js');
const { PROTOTIPO, REF } = convertir(XLSX, fs.readFileSync(xlsx));
assert(PROTOTIPO.dias.length > 1000 && PROTOTIPO.sectores.length >= 5, 'clima y sectores');
assert(REF.tabulado.filas.length > 900 && REF.oferta_mes.length === 12 && REF.eo_diario.filas.length === PROTOTIPO.dias.length, 'referencia de Excel');
global.PROTOTIPO = PROTOTIPO; const P = S.prototipo();
assert(P.sectores.length === PROTOTIPO.sectores.length && P.clima.dias.length === PROTOTIPO.dias.length, 'proyecto');
P.sectores.forEach(s => assert(s.areaHa > 0 && P.ndvi.porSector[s.id].serie.length > 10, 'sector ' + s.nombre));
let n = 0;
function igual(a, b, p) {
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(b))) { n++; console.log('DIF', p, a, b); } return; }
  if (a === b) return;
  if (a && b && typeof a === 'object' && typeof b === 'object') { if (Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) { n++; console.log('LARGO', p); return; } new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => igual(a[k], b[k], p + '.' + k)); return; }
  n++; console.log('DIF', p, a, b);
}
if (process.env.PROTOTIPO_JS && fs.existsSync(process.env.PROTOTIPO_JS)) {
  const antes = global.PROTOTIPO; delete require.cache[require.resolve(process.env.PROTOTIPO_JS)]; require(process.env.PROTOTIPO_JS);
  igual(JSON.parse(JSON.stringify(PROTOTIPO)), JSON.parse(JSON.stringify(global.PROTOTIPO)), 'PROTOTIPO'); global.PROTOTIPO = antes;
}
if (process.env.REF_JSON && fs.existsSync(process.env.REF_JSON)) igual(JSON.parse(JSON.stringify(REF)), JSON.parse(fs.readFileSync(process.env.REF_JSON, 'utf8')), 'REF');
assert.strictEqual(n, 0, 'diferencias con la referencia anterior');
console.log('planilla_xlsx ok:', PROTOTIPO.sectores.length, 'sectores,', PROTOTIPO.dias.length, 'días');
