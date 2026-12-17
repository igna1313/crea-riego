// Pruebas v2.42: evaluación por zona de vigor (IAF por planta y zona, NDVI → IAF, agua por zona, muestreo en cada zona, KMZ por zona)
// Uso: node test/zonas_v242.test.js
const assert = require('assert'), E = require('../js/engine.js'), Z = require('../js/zonas.js'), M = require('../js/muestreo.js'), X = require('../js/exportar.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= (t ?? 1e-9), `${m || ''} ${a} ≠ ${b}`);
const cfg = { costanza: { a: 17.184, b: -325.03 }, munitz: { a: 0.54, b: 0.16 }, ndviKc: { a: 1.048, b: -0.08 }, kcMax: 1.6 };
const sec = { id: 's1', nombre: 'Sector 3', variedad: 'Chardonnay', entreHilera: 2.2, sobreHilera: 0.8 }; // marco 1,76 m²

// 1) IAF por planta: Σ AF del brote (cm² → m²) ÷ marco; media planta ×2
{
  const L = [100, 120], af = (E.afBrote(100, cfg.costanza) + E.afBrote(120, cfg.costanza)) / 10000;
  const e = Z.iafPlanta({ mitad: false, largos: L }, sec, cfg), m = Z.iafPlanta({ mitad: true, largos: L }, sec, cfg);
  near(e.af, af); near(e.iaf, af / 1.76); assert.strictEqual(e.brotes, 2);
  near(m.af, 2 * af); near(m.iaf, 2 * af / 1.76); assert.strictEqual(m.brotes, 4, 'media planta: brotes ×2');
  assert.ok(isNaN(Z.iafPlanta({ mitad: false, largos: [] }, sec, cfg).iaf));
  assert.deepStrictEqual(Z.leerLargos('62, 70  58;66\n71 abc 0 -3'), [62, 70, 58, 66, 71]);
}
// 2) IAF de zona: media, DE (n − 1), n y aviso con menos de 4 plantas
{
  const pl = [[100, 110], [90, 95, 105], [120], [80, 85]].map(l => ({ mitad: false, largos: l }));
  const z4 = Z.iafZona({ plantas: pl }, sec, cfg), v = pl.map(p => Z.iafPlanta(p, sec, cfg).iaf), mu = v.reduce((a, b) => a + b) / 4;
  assert.strictEqual(z4.nPlantas, 4); near(z4.iaf, mu); near(z4.sd, Math.sqrt(v.reduce((s, x) => s + (x - mu) ** 2, 0) / 3)); assert.strictEqual(z4.avisos.length, 0); assert.ok(z4.suficiente);
  near(z4.lbp, (100 + 110 + 90 + 95 + 105 + 120 + 80 + 85) / 8); near(z4.brotesPlanta, (2 + 3 + 1 + 2) / 4);
  const z3 = Z.iafZona({ plantas: pl.slice(0, 3).concat([{ mitad: true, largos: [] }]) }, sec, cfg);
  assert.strictEqual(z3.nPlantas, 3); assert.ok(z3.avisos[0].startsWith('Mide al menos 4 plantas por zona')); assert.ok(!z3.suficiente);
  const me = Z.medicionIAFdeZona({ fecha: '2026-12-10', zona: 1, plantas: [{ mitad: true, largos: [100, 100] }, { mitad: false, largos: [100] }] }, sec, cfg);
  assert.strictEqual(me.lbp.length, 3); near(me.brotes, 2.5); assert.strictEqual(me.fecha, '2026-12-10');
}
// 3) Regresión exacta
{
  const r = Z.regresion([0.4, 0.5, 0.6, 0.7].map((x, i) => ({ x, y: [1, 1.4, 1.9, 2.2][i] })));
  near(r.a, 4.1, 1e-9); near(r.b, -0.63, 1e-9); near(r.r2, 0.205 * 0.205 / (0.05 * 0.8475), 1e-12); assert.strictEqual(r.n, 4);
  const e = Z.regresion([0.3, 0.5, 0.8].map(x => ({ x, y: 8 * x - 2.5 }))); near(e.a, 8, 1e-9); near(e.b, -2.5, 1e-9); near(e.r2, 1, 1e-12);
  assert.strictEqual(Z.regresion([{ x: 1, y: 1 }, { x: 2, y: 2 }]), null, 'menos de 3 pares');
  assert.strictEqual(Z.regresion([0.5, 0.5, 0.5].map(x => ({ x, y: x }))), null, 'x constante');
  near(Z.iafDeNDVI(0.6, { a: 4.1, b: -0.63 }), 1.83, 1e-9); assert.ok(isNaN(Z.iafDeNDVI(0.6, null)));
}
// 4) Pares NDVI–IAF de la finca, NDVI de la imagen más cercana y zonas del sector
{
  const reg = { serie: [
    { fecha: '2026-11-25', clusters: [{ id: 0, n: 30, areaHa: 1, media: 0.40 }, { id: 1, n: 70, areaHa: 2, media: 0.60 }], dominante: 1 },
    { fecha: '2026-12-02', nubosa: true, clusters: [{ id: 0, n: 30, areaHa: 1, media: 0.1 }, { id: 1, n: 70, areaHa: 2, media: 0.1 }], dominante: 1 },
    { fecha: '2026-12-20', clusters: [{ id: 0, n: 40, areaHa: 1.2, media: 0.45 }, { id: 1, n: 50, areaHa: 1.5, media: 0.62 }, { id: 2, n: 10, areaHa: 0.3, media: 0.75 }], dominante: 1 }] };
  assert.strictEqual(Z.ndviZonaCercano(reg, 1, '2026-12-05').fecha, '2026-11-25', 'la nublada no cuenta; 10 días a 11-25');
  assert.strictEqual(Z.ndviZonaCercano(reg, 1, '2026-12-05').dias, 10);
  near(Z.ndviZonaCercano(reg, 1, '2026-12-18').ndvi, 0.62);
  assert.strictEqual(Z.ndviZonaCercano(reg, 1, '2026-10-01'), null, 'fuera de ±15 días');
  const zs = Z.zonasSector(reg); assert.strictEqual(zs.fecha, '2026-12-20'); assert.strictEqual(zs.k, 3); assert.strictEqual(zs.dominante, 1);
  assert.deepStrictEqual(zs.zonas.map(z => z.nombre), ['Z1 · vigor bajo', 'Z2 · vigor medio', 'Z3 · vigor alto']);
  const mk = (id, nd, largos) => ({ id: 'm' + id, fecha: '2026-12-10', zona: id, ndvi: nd, plantas: largos.map(l => ({ mitad: false, largos: l })) });
  const s2 = Object.assign({}, sec, { medZonas: [mk(0, 0.45, [[60, 62], [58, 60], [65, 64], [62, 59]]), mk(1, 0.62, [[100, 110], [105, 95], [98, 102], [110, 108]]), mk(2, 0.75, [[130, 120], [125, 128], [135, 122], [127, 131]])] });
  const P = { demanda: cfg, sectores: [s2, { id: 's9', nombre: 'Sector 9', variedad: 'Malbec', medZonas: [mk(0, 0.4, [[70], [72], [68], [71]])] }] };
  const pares = Z.paresNDVIIAF(P, ''); assert.strictEqual(pares.length, 4); assert.strictEqual(Z.paresNDVIIAF(P, 'Malbec').length, 1);
  const aj = Z.ajustarNDVIIAF(P); assert.strictEqual(aj.n, 4); assert.ok(aj.a > 0 && aj.r2 > 0.8); assert.ok(aj.porVariedad.Chardonnay && !aj.porVariedad.Malbec);
  assert.strictEqual(Z.relacionPara(P, 'Chardonnay', aj).variedad, 'Chardonnay'); assert.strictEqual(Z.relacionPara(P, 'Malbec', aj).variedad, '');
  // medida de zona sin NDVI no entra a la relación
  s2.medZonas[0].ndvi = ''; assert.strictEqual(Z.paresNDVIIAF(P, '').length, 3);
}
// 5) Agua por zona
{
  const sem = [0, 1, 2, 3].map(i => ({ inicio: `2026-12-${String(1 + i * 7).padStart(2, '0')}`, fin: `2026-12-${String(7 + i * 7).padStart(2, '0')}` }));
  const etc = [30, 35, 40, 38], pef = [0, 5, 0, 0], ef = 0.75, area = 3;
  const dsem = etc.map((e, i) => ({ etcAj: e, pef: pef[i], etapaFeno: 'Envero' }));
  const db = dsem.map(w => Math.max(0, w.etcAj - w.pef) / ef);
  const R = { semanas: sem, dem: { sectores: [{ id: 's1', nombre: 'Sector 3', variedad: 'Chardonnay', area, efTotal: ef, semanas: dsem }] }, prog: [{ id: 's1', area, semanas: db.map(d => ({ db: d, m3: d * area * 10 })) }] };
  const P = { demanda: cfg, sectores: [sec] };
  const zonas = [{ id: 0, rank: 0, nombre: 'Z1 · vigor bajo', areaHa: 1.2, ndvi: 0.45 }, { id: 1, rank: 1, nombre: 'Z2 · vigor medio', areaHa: 1.5, ndvi: 0.62 }, { id: 2, rank: 2, nombre: 'Z3 · vigor alto', areaHa: 0.3, ndvi: 0.75 }];
  const r = Z.aguaPorZona(P, R, 's1', { zonas, dominante: 1, rel: null });
  const z = id => r.zonas.find(q => q.id === id), needDom = etc.reduce((s, e, i) => s + Math.max(0, e - pef[i]), 0);
  near(z(1).necesitaMm, needDom, 1e-9); near(z(1).difMm, 0, 1e-9, 'la zona dominante no tiene diferencia'); near(z(1).m3, 0, 1e-6);
  near(r.recibeMm, needDom, 1e-9);
  assert.ok(z(0).kc < z(1).kc && z(0).difMm > 0 && z(0).m3 > 0 && z(0).difPct > 0, 'zona de menor Kc: recibe de más');
  assert.ok(z(2).difMm < 0 && z(2).m3 < 0, 'zona de mayor Kc: recibe de menos');
  near(z(0).m3, z(0).difMm * 1.2 * 10, 1e-9); near(z(0).factor, (1.048 * 0.45 - 0.08) / (1.048 * 0.62 - 0.08), 1e-12);
  assert.strictEqual(z(0).fuenteIaf, '–'); assert.strictEqual(r.dominante, 1);
  assert.ok(/^En el Sector 3 \(Chardonnay\), la zona de follaje chico \(Z1 · 1,2 ha\) recibe \d+ mm más de lo que necesita en la temporada \(\+\d+ %\), unos [\d.]+ m³; la de follaje medio recibe lo que necesita; la de follaje grande recibe \d+ mm menos de lo que necesita \(−\d+ %\)\.$/.test(r.frase), r.frase);
  // con IAF medido y con IAF estimado (relación NDVI–IAF): Kc de Munitz
  const rel = { a: 4.1, b: -0.63 }, r2 = Z.aguaPorZona(P, R, 's1', { zonas: zonas.map(q => q.id === 0 ? Object.assign({}, q, { iaf: 0.8 }) : q), dominante: 1, rel });
  near(r2.zonas[0].kc, 0.54 * 0.8 + 0.16, 1e-12); assert.strictEqual(r2.zonas[0].fuenteIaf, 'medido');
  near(r2.zonas[1].iaf, 4.1 * 0.62 - 0.63, 1e-12); assert.strictEqual(r2.zonas[1].fuenteIaf, 'estimado desde el NDVI'); near(r2.zonas[1].kc, 0.54 * (4.1 * 0.62 - 0.63) + 0.16, 1e-12);
  // período (mes) y «recibe lo que necesita la zona dominante»
  const rm = Z.aguaPorZona(P, R, 's1', { zonas, dominante: 1, rel: null, periodo: '2026-12' }); assert.strictEqual(rm.nSemanas, 4);
  const rd = Z.aguaPorZona(P, R, 's1', { zonas, dominante: 1, rel: null, recibe: 'dominante' }); near(rd.zonas[1].difMm, 0, 1e-9);
  // el plan manda: si el productor aplica el 50 % del plan, todas las zonas quedan por debajo
  const r50 = Z.aguaPorZona(P, R, 's1', { zonas, dominante: 1, rel: null, efectivoM3: [db.map(d => d * area * 10 * 0.5)] });
  near(r50.recibeMm, needDom * 0.5, 1e-9); assert.ok(r50.zonas.every(q => q.difMm < 0 || q.id === 0));
  // días: con calendario diario el resultado es el mismo para la zona dominante
  R.dem.sectores[0].dias = []; sem.forEach((w, i) => { for (let d = 0; d < 7; d++) R.dem.sectores[0].dias.push({ fecha: `2026-12-${String(1 + i * 7 + d).padStart(2, '0')}`, etcAj: etc[i] / 7, pef: pef[i] / 7, etapaFeno: 'Envero' }); });
  const rdias = Z.aguaPorZona(P, R, 's1', { zonas, dominante: 1, rel: null }); near(rdias.zonas[1].difMm, 0, 1e-9);
  assert.strictEqual(Z.aguaPorZona(P, R, 'no-existe', {}), null);
  assert.ok(Z.aguaPorZona(P, R, 's1', { zonas: [], rel: null }).motivo);
}
// 6) Muestreo en cada zona: N plantas por zona dentro de la mancha de su zona
{
  const px = [], py = [], lab = [], vals = [], res = 10, w = 60, h = 40;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { px.push(i * res); py.push(j * res); const z = i < 20 ? 0 : i < 45 ? 1 : 2; lab.push(z); vals.push([0.4, 0.6, 0.75][z] + ((i * 7 + j * 3) % 5) * 0.002); }
  const G = { px, py, lab, vals, res }, zonaEn = (x, y) => lab[Math.floor(y / res) * w + Math.floor(x / res)];
  const r = M.generarPorZona(G, { n: 5, sepM: 20, areaHa: { 0: 8, 1: 25, 2: 15 } });
  assert.strictEqual(r.puntos.length, 15); assert.strictEqual(r.faltan, 0);
  [0, 1, 2].forEach(z => { const ps = r.puntos.filter(p => p.zona === z); assert.strictEqual(ps.length, 5, 'N por zona'); ps.forEach(p => assert.strictEqual(zonaEn(p.x, p.y), z, 'el punto cae en su zona')); });
  assert.deepStrictEqual(r.puntos.map(p => p.n), Array.from({ length: 15 }, (_, i) => i + 1));
  assert.strictEqual(r.puntos[0].etiqueta, 'Z1 · vigor bajo · P1'); assert.ok(r.puntos.some(p => p.etiqueta === 'Z2 · vigor medio · P3')); assert.ok(r.puntos.some(p => p.etiqueta === 'Z3 · vigor alto · P5'));
  assert.deepStrictEqual(r.zonas.map(z => z.nombre), ['Z1 · vigor bajo', 'Z2 · vigor medio', 'Z3 · vigor alto']);
  assert.strictEqual(M.generarPorZona(G, { n: 2 }).puntos.length, 12, 'mínimo 4 por zona');
  assert.strictEqual(M.generarPorZona(G, {}).puntos.length, 15, 'por defecto 5 por zona');
  assert.strictEqual(M.nombreZona(3, 3, 5, 0.62), 'Z4 · NDVI 0,62'); assert.strictEqual(M.nombreZona(0, 0, 2, 0.5), 'Z1 · vigor bajo'); assert.strictEqual(M.nombreZona(1, 1, 2, 0.5), 'Z2 · vigor alto');
  // el modo por defecto no cambió: todos en la zona de mayor área
  const d = M.generarMayor(G, { n: 5, sepM: 20, areaHa: { 0: 8, 1: 25, 2: 15 } }); assert.ok(d.puntos.every(p => p.zona === 1));
  // 7) KMZ/KML: una carpeta por zona dentro del sector, con ícono de color distinto
  const lat0 = -30.7, lon0 = -71.3, pts = r.puntos.map(q => ({ n: q.n, zn: q.zn, zona: q.zona, etiqueta: q.etiqueta, lat: lat0 + q.y / 111320, lon: lon0 + q.x / 96000, valor: q.valor, zonaHa: q.areaHa }));
  const set = { modo: 'vigor', etiqueta: 'NDVI · 2026-12-01', fecha: '2026-12-01', puntos: pts, zonas: r.zonas };
  const kml = X.kmlMuestreo([{ nombre: 'Sector 3', num: 3, geom: null, set }], { contorno: false });
  assert.strictEqual(kml.split('<Folder>').length - 1, 1 + 3, 'carpeta del sector + 1 por zona');
  assert.ok(/<name>Z1 · vigor bajo<\/name>/.test(kml) && /S3-Z2-P4/.test(kml));
  const cols = [...kml.matchAll(/<Style id="sec1z(\d)"><IconStyle><color>([0-9a-fA-F]{8})/g)].map(m => m[2]); assert.strictEqual(new Set(cols).size, 3, 'colores distintos por zona');
  const plano = X.kmlMuestreo([{ nombre: 'Sector 3', num: 3, geom: null, set: Object.assign({}, set, { modo: 'mayor' }) }], { contorno: false });
  assert.strictEqual(plano.split('<Folder>').length - 1, 1, 'el modo de siempre sigue con una carpeta por sector');
}
console.log('zonas v2.42 ok');
