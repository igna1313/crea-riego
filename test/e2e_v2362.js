// v2.36.2 · botón «Descargar KMZ de todos los sectores» (Satélite y Zonas y grupos) con la finca de ejemplo. Uso: servir la raíz en :8769 y  node test/e2e_v2362.js
const assert = require('assert'), fs = require('fs'), { abrir } = require('./lib_e2e224.js');
(async () => {
  const t = await abrir({ base: process.env.BASE_URL || 'http://localhost:8769/', ctx: { acceptDownloads: true } }), p = t.p;
  await t.demo(); console.log('versión', await p.evaluate(() => APP.VERSION));
  // la finca de ejemplo no trae mapas: se carga un NDVI sintético (grilla de 10 m) y un sector extra sin cobertura
  const info = await p.evaluate(async () => {
    const P = APP.P; if (!P.cem.grilla) await APP.construirCEM(); const g = P.cem.grilla; let s = 7; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
    const pix = [], porSector = {}; g.sids.forEach(id => porSector[id] = { vals: [], total: 0, nubes: 0 });
    g.pix.forEach(q => { const sid = g.sids[q[2]], v = Math.max(0.15, Math.min(0.85, 0.52 + 0.12 * Math.sin(q[0] / 70) + 0.08 * Math.cos(q[1] / 55) + 0.02 * rnd())); pix.push({ x: q[0], y: q[1], v, sid }); porSector[sid].vals.push(v); porSector[sid].total++; });
    APP.registrarNDVI({ fecha: new Date().toISOString().slice(0, 10), epsg: g.epsg, res: g.res, pix, porSector }, 'Sintético (prueba)');
    const g0 = P.sectores[0].geom.coordinates[0][0], d = 0.002; P.sectores.push(Estado.sectorNuevo({ nombre: 'Sector sin datos', variedad: 'Chardonnay', geom: { type: 'Polygon', coordinates: [[[g0[0] + 0.05, g0[1]], [g0[0] + 0.05 + d, g0[1]], [g0[0] + 0.05 + d, g0[1] + d], [g0[0] + 0.05, g0[1] + d], [g0[0] + 0.05, g0[1]]]] }, areaHa: 4 }));
    APP.cambio(); return { sectores: P.sectores.length, mapas: Object.keys(P.ndvi.mapas).length };
  });
  console.log('demo', JSON.stringify(info)); assert(info.mapas > 0);
  // Zonas y grupos
  await p.evaluate(() => APP.ir('vigorcem')); await p.waitForSelector('[data-pmt="go"]', { timeout: 20000 });
  assert.strictEqual((await p.innerText('[data-pmt="go"]')).trim(), 'Descargar KMZ de todos los sectores');
  // Satélite
  await p.evaluate(() => APP.ir('satelite')); await p.waitForSelector('[data-pmt="go"]', { timeout: 20000 }); await p.waitForTimeout(1500);
  assert.strictEqual(await p.getAttribute('[data-pmt="n"]', 'min'), '1'); assert.strictEqual(await p.getAttribute('[data-pmt="n"]', 'max'), '20');
  assert.strictEqual(await p.inputValue('[data-pmt="n"]'), '3', 'por defecto 3'); assert(await p.isChecked('[data-pmt="cont"]'), 'contorno marcado');
  await p.fill('[data-pmt="n"]', '4'); await p.dispatchEvent('[data-pmt="n"]', 'change');
  await p.evaluate(() => document.querySelector('.pmt-caja').scrollIntoView({ block: 'center' })); await p.waitForTimeout(3500); await p.screenshot({ path: '/tmp/m3_boton.png' });
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('[data-pmt="go"]')]); await d.saveAs('/tmp/m3_todos.kmz');
  const nom = d.suggestedFilename(); console.log('archivo', nom); assert(/^puntos_muestreo_[A-Za-z0-9_.]+_\d{4}-\d{2}-\d{2}\.kmz$/.test(nom) || /^puntos_muestreo_[A-Za-z0-9_.]+\.kmz$/.test(nom), nom);
  await p.waitForSelector('[data-pmt="res"] p', { timeout: 20000 }); await p.waitForTimeout(500);
  assert(/Sin puntos: Sector sin datos \(falta calcular el índice\)/.test(await p.innerText('[data-pmt="res"]')), 'aviso de omitidos'); assert(await p.$('[data-pmt="calc"]'), 'opción de calcular');
  console.log('resumen:', (await p.innerText('[data-pmt="res"]')).replace(/\n+/g, ' | '));
  const z = fs.readFileSync('/tmp/m3_todos.kmz'); assert(z[0] === 0x50 && z[1] === 0x4b, 'ZIP');
  const r = await p.evaluate(async () => {
    const K = window.Kml || window.KML, A = APP; const sets = A.P.sectores.map(s => ({ n: s.nombre, k: (A.P.muestreo[s.id] || []).filter(x => x.ver).map(x => x.puntos.length) }));
    return { sets };
  });
  const K = require('./../js/kml.js'), ab = await K.abrirKMZ(new Uint8Array(z)), kml = ab.kml, carpetas = kml.split('<Folder>').slice(1);
  const conPts = r.sets.filter(s => s.k.length && s.k[0] > 0); console.log('carpetas', carpetas.length, 'sectores con puntos guardados', conPts.length);
  assert(carpetas.length >= 1 && carpetas.length === conPts.length, 'una carpeta por sector con zonas');
  carpetas.forEach(c => assert.strictEqual((c.match(/<Placemark><name>S\d+-P\d+/g) || []).length, 4, 'N=4 placemarks por carpeta')); assert(/<Polygon>/.test(kml), 'contorno');
  assert(await p.evaluate(() => APP.P.sectores.some(s => (APP.P.muestreo[s.id] || []).some(x => x.ver && x.puntos.length === 4))), 'los puntos quedaron guardados');
  assert.strictEqual(await p.evaluate(() => localStorage.getItem('crea_pm_nsec')), '4');
  console.log('errores:', t.errs.length ? t.errs : 'ninguno'); assert.strictEqual(t.errs.length, 0, t.errs.join(' | '));
  await t.cerrar(); console.log('e2e v2.36.2 ok');
})().catch(e => { console.error(e); process.exit(1); });
