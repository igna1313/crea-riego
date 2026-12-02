// Prueba de extremo a extremo v2.5: importar los 3 KMZ de test/datos y un CSV sin coordenadas sobre la finca de ejemplo.
// Necesita un servidor estático del repo en :8766 (python3 -m http.server 8766). Capturas en /home/claude/kmz_*.png
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert');
(async () => {
  const URL = 'http://localhost:8766/', D = path.join(__dirname, 'datos'), px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 950 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre'); await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(1000);
  console.log('version', await p.evaluate(() => APP.VERSION)); assert.strictEqual(await p.evaluate(() => APP.VERSION), '2.6.0');
  await p.evaluate(() => location.hash = 'suelo'); await p.waitForSelector('#b-cemk'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(2500);
  const btn = t => p.click(`.modal-f button:has-text("${t}")`);
  const subir = async f => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cemk')]); await fc.setFiles(path.join(D, f)); };
  const capas = () => p.evaluate(() => APP.P.cem.capas.map(c => [c.nombre, c.origen, c.puntos.length, c.unidad, !!c.porClases]));
  const n0 = (await capas()).length;

  // 1) puntos con ExtendedData: varios campos → pregunta; adivina CEa_30
  await subir('cem_puntos.kmz'); await p.waitForSelector('.modal select[data-k="campo"]');
  console.log('campo adivinado', await p.inputValue('.modal select[data-k="campo"]'), '| opciones', await p.$$eval('.modal select[data-k="campo"] option', o => o.map(x => x.textContent.slice(0, 40))));
  assert.strictEqual(await p.inputValue('.modal select[data-k="campo"]'), 'CEa_30');
  await p.screenshot({ path: '/home/claude/kmz_01_campo.png' }); await btn('Continuar');
  await p.waitForSelector('.lista-res'); console.log('resumen puntos:', (await p.innerText('.modal-b')).replace(/\n+/g, ' | ').slice(0, 600));
  await p.screenshot({ path: '/home/claude/kmz_02_resumen_puntos.png' }); await btn('Importar capa'); await p.waitForTimeout(2500);

  // 2) polígonos por clases (valor en el nombre)
  await subir('cem_poligonos.kmz'); await p.waitForSelector('.modal select[data-k="campo"]'); console.log('campo polígonos', await p.inputValue('.modal select[data-k="campo"]')); await btn('Continuar');
  await p.waitForSelector('.lista-res'); console.log('resumen polígonos:', (await p.innerText('.modal-b')).replace(/\n+/g, ' | ').slice(0, 700));
  await p.screenshot({ path: '/home/claude/kmz_03_resumen_poligonos.png' }); await btn('Importar capa'); await p.waitForTimeout(3000);
  await p.evaluate(() => document.querySelector('#map-holder').scrollIntoView()); await p.waitForTimeout(800); await p.screenshot({ path: '/home/claude/kmz_04_mapa_clases.png' });

  // 3) imagen: primero solo referencia, luego con leyenda
  await subir('cem_overlay.kmz'); await p.waitForSelector('.modal-b'); await p.screenshot({ path: '/home/claude/kmz_05_imagen.png' }); await btn('Solo imagen de referencia'); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => APP.P.cem.refs.length), 1); assert(await p.$('.leaflet-pane.leaflet-refsCEM-pane img'), 'imagen en el mapa');
  await p.evaluate(() => document.querySelector('#map-holder').scrollIntoView()); await p.waitForTimeout(1200); await p.addStyleTag({ content: '.leaflet-overlay-pane img, .leaflet-overlay-pane canvas{display:none}' }); await p.waitForTimeout(300); await p.screenshot({ path: '/home/claude/kmz_06_imagen_referencia.png' }); await p.evaluate(() => [...document.querySelectorAll('style')].pop().remove());
  await subir('cem_overlay.kmz'); await p.waitForSelector('.modal-b'); await btn('Convertir con leyenda'); await p.waitForSelector('#leg-b');
  const vals = { 'dc': 15, 'fa': 25, '28aa': 35, '285a': 45 }; const hexes = await p.$$eval('[data-lc]', i => i.map(x => x.value)); console.log('colores detectados', hexes);
  const cols = { 15: [220, 30, 30], 25: [250, 220, 40], 35: [40, 170, 60], 45: [40, 90, 210] };
  const filas = await p.$$('#leg-b tr');
  for (let i = 0; i < filas.length; i++) { const [r, g, bl] = [1, 3, 5].map(k => parseInt(hexes[i].slice(k, k + 2), 16)); let best = null, bd = 1e9; Object.entries(cols).forEach(([v, c]) => { const d = Math.hypot(r - c[0], g - c[1], bl - c[2]); if (d < bd) { bd = d; best = v; } }); if (bd < 40) await (await filas[i].$('[data-lv]')).fill(best); }
  await p.screenshot({ path: '/home/claude/kmz_07_leyenda.png' }); await btn('Convertir en puntos'); await p.waitForSelector('.lista-res'); console.log('resumen imagen:', (await p.innerText('.modal-b')).replace(/\n+/g, ' | ').slice(0, 500)); await btn('Importar capa'); await p.waitForTimeout(3000);

  // 4) CSV sin coordenadas: sector + valor (uno no coincide)
  fs.writeFileSync('/tmp/cem_sectores.csv', 'Sector,CEa\nS1,20\nsector 2,30,\nSector 02,32\n3,41\nCuartel X,50\n');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cem')]); await fc.setFiles('/tmp/cem_sectores.csv');
  await p.waitForSelector('.modal [data-k="sec"]'); console.log('columna sector', await p.inputValue('.modal [data-k="sec"]'), 'valor', await p.inputValue('.modal [data-k="v"]')); await btn('Importar');
  await p.waitForSelector('[data-as]'); await p.selectOption('[data-as="0"]', { index: (await p.$$('[data-as="0"] option')).length - 1 }); await btn('Continuar');
  await p.waitForSelector('.lista-res'); console.log('resumen sector:', (await p.innerText('.modal-b')).replace(/\n+/g, ' | ').slice(0, 600)); await p.screenshot({ path: '/home/claude/kmz_08_resumen_sector.png' }); await btn('Importar capa'); await p.waitForTimeout(2500);

  // 5) archivo de otro predio: aviso y no se crea capa
  const G = require('./datos/generar_kmz.js'); const ajeno = require('fs').readFileSync(path.join(D, 'cem_puntos.kmz'));
  const antes = (await capas()).length;
  await p.evaluate(() => { const c = APP.P.cem; c._t = 1; });
  const kml = require('../js/kml.js'); const ab = await kml.abrirKMZ(new Uint8Array(ajeno)); const lejos = ab.kml.replace(/<coordinates>(-?[\d.]+),(-?[\d.]+)/g, (m, lo, la) => `<coordinates>${+lo + 5},${la}`);
  fs.writeFileSync('/tmp/cem_ajeno.kml', lejos); const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cemk')]); await fc2.setFiles('/tmp/cem_ajeno.kml');
  await p.waitForSelector('.modal select[data-k="campo"]'); await btn('Continuar'); await p.waitForSelector('.modal-b'); await p.waitForTimeout(500);
  console.log('aviso ajeno:', (await p.innerText('.modal-b')).replace(/\n+/g, ' | ').slice(0, 400)); await p.screenshot({ path: '/home/claude/kmz_09_aviso_fuera.png' }); await btn('Entendido');
  assert.strictEqual((await capas()).length, antes, 'no se crea capa vacía');

  // resultados
  console.log('capas', JSON.stringify(await capas())); assert.strictEqual((await capas()).length, n0 + 4);
  await p.waitForSelector('[data-out="capas"] table'); await p.evaluate(() => document.querySelector('[data-out="capas"]').scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: '/home/claude/kmz_10_capas.png' });
  // zonas por silueta con todas las capas
  await p.evaluate(() => document.querySelector('#b-zpix').scrollIntoView()); await p.click('#b-zpix'); await p.waitForFunction(() => APP.P.zonasPix && APP.P.zonasPix.labels, null, { timeout: 60000 }); await p.waitForTimeout(2500);
  console.log('zonas', await p.evaluate(() => [APP.P.zonasPix.k, APP.P.zonasPix.silueta, APP.P.zonasPix.vars.join(' + ')]));
  await p.screenshot({ path: '/home/claude/kmz_11_zonas.png' }); await p.evaluate(() => { APP.temp.verCapa = 'zonas'; }); await p.click('text=Zonas de manejo >> nth=-1').catch(() => {}); await p.evaluate(() => document.querySelector('#map-holder').scrollIntoView()); await p.waitForTimeout(1500); await p.screenshot({ path: '/home/claude/kmz_12_mapa_zonas.png' });
  console.log('silueta por sector', await p.evaluate(() => { const s = APP.P.cem.porSector, o = {}; Object.entries(s).slice(0, 3).forEach(([k, v]) => o[k] = Object.values(v).map(x => x.grupos && [x.grupos.k, x.grupos.silueta])); return JSON.stringify(o); }));
  console.log('errores de consola:', errs.length ? errs : 'ninguno'); await b.close(); if (errs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
