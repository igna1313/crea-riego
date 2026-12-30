// v2.48 · Área foliar, IAF y Kc por variedad (Chardonnay, Malbec, Pinot Noir): largo de brote → AF → IAF → Kc y NDVI → AF → IAF → Kc
const assert = require('assert');
global.window = global; const E = require('../js/engine.js'), S = require('../js/state.js'); require('../js/calc213.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= (t ?? 1e-9), `${m || ''} ${a} ≠ ${b}`);
const dem = { afVariedad: { usar: true }, munitz: { a: 0.54, b: 0.16 }, kcMax: 1.6, costanza: { a: 17.184, b: -325.03 } };

// 1) nombres de variedad tolerantes
assert.strictEqual(E.claveVariedad('Pinot Noir'), 'pinotnoir'); assert.strictEqual(E.claveVariedad('pinot'), 'pinotnoir'); assert.strictEqual(E.claveVariedad(' CHARDONNAY'), 'chardonnay');
assert.strictEqual(E.claveVariedad('Malbec'), 'malbec'); assert.strictEqual(E.claveVariedad('Syrah'), null); assert.strictEqual(E.claveVariedad(''), null);

// 2) ecuaciones de la hoja de cálculo (sección 6), valores a mano
const af = (v, L) => E.afBrote(L, E.afVariedadCoef(v));
near(af('Chardonnay', 100), -0.04443738606 * 1e4 + 22.13028348 * 100 - 107.8400845, 1e-6);
near(af('Malbec', 150), -0.04638090265 * 22500 + 26.36225653 * 150 - 32.9761335, 1e-6);
near(af('Pinot Noir', 60), -0.06190708398 * 3600 + 28.66095792 * 60 - 196.5601114, 1e-6);
assert.strictEqual(af('Pinot Noir', 0), 0, 'nunca negativo');
// pasado el vértice no baja
const vert = -22.13028348 / (2 * -0.04443738606); near(af('Chardonnay', vert + 80), af('Chardonnay', vert), 1e-6);
for (const v of ['Chardonnay', 'Malbec', 'Pinot Noir']) { let p = -1; for (let L = 0; L <= 260; L += 5) { const a = af(v, L); assert.ok(a >= p - 1e-9, `${v} crece con L (${L})`); p = a; } }
near(E.afPlantaNDVI('Malbec', 0.5), 48.93557423 * 0.25 - 45.01191877 * 0.5 + 11.83254706, 1e-9);
near(E.afPlantaNDVI('Chardonnay', 0.5), -4.94047619 * 0.25 + 7.580357143 * 0.5 - 0.4305178571, 1e-9);
assert.ok(isNaN(E.afPlantaNDVI('Syrah', 0.5)) && isNaN(E.afPlantaNDVI('Malbec', '')));

// 3) cadena completa: IAF = AF planta / marco; Kc = 0,54·IAF + 0,16 (acotado a kcMax)
const r = E.calculoVariedad({ variedad: 'Chardonnay', largo: 120, ndvi: 0.5, brotes: 14, entreHilera: 2.5, sobreHilera: 1 }, dem);
near(r.marco, 2.5); near(r.afBrote, af('Chardonnay', 120)); near(r.afPlanta, r.afBrote * 14 / 10000); near(r.iaf, r.afPlanta / 2.5); near(r.kc, 0.54 * r.iaf + 0.16);
near(r.afPlantaNDVI, E.afPlantaNDVI('Chardonnay', 0.5)); near(r.iafNDVI, r.afPlantaNDVI / 2.5); near(r.kcNDVI, 0.54 * r.iafNDVI + 0.16);
assert.strictEqual(r.fueraL, false); assert.strictEqual(r.fueraNDVI, false);
const big = E.calculoVariedad({ variedad: 'Malbec', largo: 400, brotes: 60, entreHilera: 1, sobreHilera: 0.5 }, dem); assert.strictEqual(big.kc, 1.6, 'Kc acotado'); assert.strictEqual(big.fueraL, true);
assert.strictEqual(E.calculoVariedad({ variedad: 'Syrah', largo: 100 }, dem).ok, false);

// 4) prioridad: regresión propia de la variedad > ecuación por variedad > regresión de todas > Costanza; sin la marca, todo como antes
assert.strictEqual(E.costanzaDe({ costanza: dem.costanza }, 'Malbec').fuente, 'Costanza (2004)', 'sin afVariedad: Costanza');
assert.ok(/ecuación propia Malbec/.test(E.costanzaDe(dem, 'Malbec').fuente));
assert.strictEqual(E.costanzaDe(dem, 'Syrah').fuente, 'Costanza (2004)');
assert.strictEqual(E.costanzaDe({ afVariedad: { usar: false } }, 'Malbec').fuente, 'Costanza (2004)');
const pares = Array.from({ length: 6 }, (_, i) => ({ variedad: 'Malbec', largo: 40 + i * 20, af: 15 * (40 + i * 20) - 100 }));
const dem2 = Object.assign({}, dem, { regAF: { usar: true, sinPropia: 'todas', pares } });
assert.ok(/regresión propia Malbec/.test(E.costanzaDe(dem2, 'Malbec').fuente), 'regresión propia manda');
assert.ok(/ecuación propia Chardonnay/.test(E.costanzaDe(dem2, 'Chardonnay').fuente), 'ecuación por variedad antes que «todas»');
assert.ok(/todas las variedades/.test(E.costanzaDe(dem2, 'Syrah').fuente));

// 5) el motor usa la ecuación por variedad en el método IAF (antes usaba siempre Costanza)
const P = S.demo(); P.demanda.afVariedad = { usar: true }; const Q = S.paraMotor(P), R = E.calcular(Q);
const P0 = S.demo(), R0 = E.calcular(S.paraMotor(P0));
const idx = Q.sectores.findIndex(s => s.metodoKc === 'iaf' && s.variedad === 'Malbec'); assert.ok(idx >= 0);
const s = Q.sectores[idx], d = R.dem.sectores[idx], d0 = R0.dem.sectores[idx]; assert.strictEqual(d.nombre, d0.nombre);
const dia = d.dias.find(x => x.kcFuente === 'IAF'); assert.ok(dia, 'hay días con Kc por IAF');
const m = s.iafMediciones.filter(x => x.lbp && x.lbp.length && x.fecha <= dia.fecha).pop();
if (m && m.fecha === dia.fecha) near(dia.kc, Math.min(1.6, E.kcIAF(E.iaf(E.mean(m.lbp), m.brotes || s.brotesPlanta, s.entreHilera, s.sobreHilera, E.afVariedadCoef('Malbec')), Q.demanda.munitz)), 1e-6);
assert.notStrictEqual(d.totalM3.toFixed(3), d0.totalM3.toFixed(3), 'la demanda del sector IAF cambia con la ecuación propia');
// el sector y la tabla del sector muestran lo mismo que usa el motor
const med = E.iafMedicion(s.iafMediciones[0], s, Q.demanda);
near(med.afBrote, E.afBrote(E.mean(s.iafMediciones[0].lbp), E.afVariedadCoef('Malbec')), 1e-9);
// sectores con Tabulado / NDVI no cambian
Q.sectores.forEach((x, i) => { if (x.metodoKc === 'tabla' || x.metodoKc === 'ndvi') assert.strictEqual(R.dem.sectores[i].totalM3, R0.dem.sectores[i].totalM3, 'sin cambio en ' + x.nombre); });
console.log('afvariedad_v248 OK · Malbec IAF', d0.totalM3.toFixed(0), '→', d.totalM3.toFixed(0), 'm³');
