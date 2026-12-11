// v2.17.1 · brotación: forzamiento GDD base 5 desde el 1-ago + salvaguarda de ventana regional. Datos reales de Ovalle [TLH] y El Palqui [INIA66] (data/clima).
// Uso: node test/feno_v217.test.js
const assert = require('assert'), fs = require('fs'), path = require('path');
const E = require('../js/engine.js'), S = require('../js/state.js');
const VARS = ['Chardonnay', 'Pinot Noir', 'Malbec', 'Merlot', 'Cabernet Sauvignon'];
// rangos regionales esperados (mes-día) de la brotación en el Limarí / Elqui
const RANGO = { 'Chardonnay': ['08-24', '09-05'], 'Pinot Noir': ['09-01', '09-15'], 'Malbec': ['09-08', '09-30'], 'Merlot': ['09-08', '09-30'], 'Cabernet Sauvignon': ['09-08', '09-30'] };
function feno(cod, y, mod) {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'clima', cod + '.json')));
  const P = S.demo(); P.finca.inicio = `${y}-08-01`; P.finca.fin = `${y + 1}-05-31`;
  P.clima.dias = d.dias.map(r => Object.fromEntries(d.columnas.map((c, i) => [c, r[i]])));
  const base = P.sectores[0]; P.sectores = VARS.map((v, i) => Object.assign(JSON.parse(JSON.stringify(base)), { id: 'v' + i, variedad: v }));
  if (mod) mod(P);
  return E.calcular(S.paraMotor(P)).feno;
}
const fila = (cod, F) => VARS.map(v => `${v} ${F[v].fecha.slice(5)}${F[v].limitada ? '*' : ''}`).join(' | ');
for (const [cod, nom] of [['TLH', 'Ovalle'], ['INIA66', 'El Palqui']]) {
  const F = feno(cod, 2026); console.log(nom, 2026, fila(cod, F));
  VARS.forEach(v => {
    assert.strictEqual(F[v].metodo, 'frio', `${nom} ${v}: método`); assert(!F[v].limitada, `${nom} ${v}: no debe necesitar la salvaguarda (${F[v].fecha})`);
    const mmdd = F[v].fecha.slice(5), [a, b] = RANGO[v]; assert(F[v].fecha.startsWith('2026-') && mmdd >= a && mmdd <= b, `${nom} ${v}: ${F[v].fecha} fuera de ${a}..${b}`);
  });
  // orden varietal: Chardonnay antes que Pinot Noir antes que Malbec/Merlot/Cabernet
  assert(F['Chardonnay'].fecha < F['Pinot Noir'].fecha && F['Pinot Noir'].fecha < F['Merlot'].fecha, nom + ' orden varietal');
}
// otras temporadas con datos de TLH: todas dentro de la ventana plausible 15-ago a 15-oct sin recurrir al límite
for (const y of [2023, 2024, 2025]) { const F = feno('TLH', y); console.log('Ovalle', y, fila('TLH', F)); VARS.forEach(v => { assert(!F[v].limitada && F[v].fecha >= `${y}-08-15` && F[v].fecha <= `${y}-10-15`, `${y} ${v} ${F[v].fecha}`); }); }
// el método anterior (v2.17.0) daba julio: la salvaguarda lo avisa y usa el límite, sin ocultar la fecha del modelo
{
  const F = feno('TLH', 2026, P => { P.demanda.frio.forzModelo = 'gdd10'; });
  console.log('método v2.17.0 + salvaguarda (Ovalle):', fila('TLH', F), '· Chardonnay modelo', F['Chardonnay'].fechaModelo);
  assert.strictEqual(F['Chardonnay'].fechaModelo, '2026-07-17'); assert.strictEqual(F['Chardonnay'].fecha, '2026-08-15'); assert(F['Chardonnay'].limitada && /AVISO.*2026-07-17.*ventana/.test(F['Chardonnay'].nota), F['Chardonnay'].nota);
  assert(!F['Merlot'].limitada && F['Merlot'].fecha === '2026-09-20');
}
// ventana configurable
{ const F = feno('TLH', 2026, P => { P.demanda.frio.ventana = { ini: '09-10', fin: '09-12' }; }); assert.strictEqual(F['Chardonnay'].fecha, '2026-09-10'); assert(F['Chardonnay'].limitada && F['Chardonnay'].fechaModelo < '2026-09-10'); assert.strictEqual(F['Cabernet Sauvignon'].fecha, '2026-09-12'); }
// la fecha observada manda y no se limita
{ const F = feno('TLH', 2026, P => { P.demanda.fenologia = P.demanda.fenologia || {}; P.demanda.fenologia['Chardonnay'] = Object.assign({}, P.demanda.fenologia._todas, { brotObs: '2026-07-20' }); }); assert.strictEqual(F['Chardonnay'].metodo, 'manual'); assert.strictEqual(F['Chardonnay'].fecha, '2026-07-20'); assert(!F['Chardonnay'].limitada); }
console.log('OK feno_v217');
