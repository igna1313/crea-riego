// v2.18.0 · brotación con compensación frío-calor. Uso: node test/feno_v218.test.js
const assert = require('assert'), fs = require('fs'), path = require('path');
const E = require('../js/engine.js'), S = require('../js/state.js');
const VARS = ['Chardonnay', 'Pinot Noir', 'Malbec', 'Merlot', 'Cabernet Sauvignon'];
function feno(cod, y, mod, esc) {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'clima', cod + '.json')));
  const P = S.demo(); P.finca.inicio = `${y}-08-01`; P.finca.fin = `${y + 1}-05-31`;
  P.clima.dias = d.dias.map(r => Object.fromEntries(d.columnas.map((c, i) => [c, r[i]])));
  if (esc != null) P.clima.dias.forEach(r => { if (r.hf7 != null) r.hf7 *= esc; });
  const base = P.sectores[0]; P.sectores = VARS.map((v, i) => Object.assign(JSON.parse(JSON.stringify(base)), { id: 'v' + i, variedad: v }));
  if (mod) mod(P);
  return E.calcular(S.paraMotor(P)).feno;
}
// curva: F*(0)=φ·a, F*(Creq)=1,05·a, monótona decreciente, nunca por debajo de a
assert(Math.abs(E.calorRequerido(420, 0, 300, 2) - 800) < 1e-9); assert(Math.abs(E.calorRequerido(420, 300, 300, 2) - 420) < 1e-9);
assert(E.calorRequerido(400, 100, 300, 2) > E.calorRequerido(400, 200, 300, 2) && E.calorRequerido(400, 900, 300, 2) >= 400 / 1.05 - 1e-9);
assert.strictEqual(E.calorRequerido(400, 0, 300, 1), 400); // φ = 1 = sin compensación
const tabla = [];
for (const [cod, nom] of [['TLH', 'Ovalle'], ['INIA66', 'El Palqui']]) {
  const A = feno(cod, 2026, P => { P.demanda.frio.forzModelo = 'gdd5'; P.demanda.frio.v = 218; }), D = feno(cod, 2026);
  VARS.forEach(v => { assert.strictEqual(D[v].forzModelo, 'comp'); assert.strictEqual(D[v].metodo, 'frio'); assert(!D[v].limitada, nom + v); const dd = (Date.parse(D[v].fecha) - Date.parse(A[v].fecha)) / 864e5; assert(D[v].disparejaProbable ? dd >= 0 : Math.abs(dd) <= 3, `${nom} ${v}: ${dd} días`); tabla.push(`${nom} | ${v} | ${A[v].fecha.slice(5)} | ${D[v].fecha.slice(5)} | ${D[v].frioPct} % ${D[v].disparejaProbable ? 'dispareja' : ''}`); });
}
console.log('Sitio | Variedad | antes (compuerta v2.17.1) | después (compensación) | frío / req\n' + tabla.join('\n'));
// poco frío → se atrasa; mucho frío → se adelanta (Cabernet, req 392 h); nunca bloquea
const base = feno('TLH', 2025), poco = feno('TLH', 2025, null, 0.3), mucho = feno('TLH', 2025, P => { P.demanda.frio.req.hf7['Cabernet Sauvignon'] = 900; }), muchoMas = feno('TLH', 2025, P => { P.demanda.frio.req.hf7['Cabernet Sauvignon'] = 200; });
console.log('Cabernet Ovalle 2025: normal', base['Cabernet Sauvignon'].fecha, '| 30 % del frío', poco['Cabernet Sauvignon'].fecha, '| req 900', mucho['Cabernet Sauvignon'].fecha, '| req 200', muchoMas['Cabernet Sauvignon'].fecha);
VARS.forEach(v => { assert(poco[v].fecha >= base[v].fecha, v); assert(poco[v].metodo === 'frio' && poco[v].fecha, 'nunca bloquea ' + v); });
assert(poco['Cabernet Sauvignon'].fecha > base['Cabernet Sauvignon'].fecha && poco['Cabernet Sauvignon'].disparejaProbable && poco['Cabernet Sauvignon'].frioPct < 100);
assert(/AVISO: brotación dispareja probable.*% del requerimiento/.test(poco['Cabernet Sauvignon'].nota));
assert(mucho['Cabernet Sauvignon'].fecha > base['Cabernet Sauvignon'].fecha && mucho['Cabernet Sauvignon'].disparejaProbable);
assert(muchoMas['Cabernet Sauvignon'].fecha <= base['Cabernet Sauvignon'].fecha && !muchoMas['Cabernet Sauvignon'].disparejaProbable);
assert(!base['Chardonnay'].disparejaProbable && base['Chardonnay'].frioPct >= 100);
// frío casi nulo: igual brota (con φ·a de calor) y avisa
{ const F = feno('TLH', 2025, null, 0); VARS.forEach(v => { assert(F[v].fecha && F[v].metodo === 'frio' && F[v].disparejaProbable && F[v].frioPct === 0, v); assert(F[v].fecha >= poco[v].fecha, v); }); }
// φ editable: φ = 1 anula la compensación
{ const m = P => { P.demanda.frio.compPhi = 1; }, F = feno('TLH', 2025, m, 0.3), G = feno('TLH', 2025, m); VARS.forEach(v => assert.strictEqual(F[v].fecha, G[v].fecha, v)); }
// fecha observada manda, ventana regional se conserva
{ const F = feno('TLH', 2025, P => { P.demanda.fenologia = P.demanda.fenologia || {}; P.demanda.fenologia['Merlot'] = Object.assign({}, P.demanda.fenologia._todas, { brotObs: '2025-07-20' }); }); assert.strictEqual(F['Merlot'].metodo, 'manual'); assert.strictEqual(F['Merlot'].fecha, '2025-07-20'); }
{ const F = feno('TLH', 2025, P => { P.demanda.frio.ventana = { ini: '09-10', fin: '09-12' }; }); assert(F['Chardonnay'].limitada && F['Chardonnay'].fecha === '2025-09-10'); }
// proyecto antiguo con 'gdd5' sin versión pasa a compensación; con v = 218 respeta 'gdd5'
assert.strictEqual(E.frioCfg({ frio: { forzModelo: 'gdd5' } }).forzModelo, 'comp'); assert.strictEqual(E.frioCfg({ frio: { forzModelo: 'gdd5', v: 218 } }).forzModelo, 'gdd5');
console.log('OK feno_v218');
