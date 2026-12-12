// v2.20 · pestaña «Vigor + CEM» y editar / eliminar con «Deshacer». Finca de ejemplo con NDVI sintético por píxel (solo para probar, no son datos reales).
// Uso: (python3 -m http.server 8769 en la raíz del repo)  node test/e2e_v220.js    · capturas /tmp/v220_*.png
const assert = require('assert'), fs = require('fs'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/', SS = '/tmp/v220_';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => APP.VERSION), '2.20.0');
  const ir = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(1500); };
  const ndvi = (fecha, sem) => p.evaluate(async ([fecha, sem]) => {
    const P = APP.P; if (!P.cem.grilla) await APP.construirCEM(); const g = P.cem.grilla, cem = g.vals[P.cem.capas[0].id], vs = cem.filter(v => v != null), mu = vs.reduce((a, c) => a + c, 0) / vs.length, sd = Math.sqrt(vs.reduce((a, c) => a + (c - mu) ** 2, 0) / vs.length) || 1;
    let s = sem * 9301 + 49297; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
    const pix = [], porSector = {}; g.sids.forEach(id => porSector[id] = { vals: [], total: 0, nubes: 0 });
    g.pix.forEach((q, i) => { const sid = g.sids[q[2]], z = cem[i] != null ? (cem[i] - mu) / sd : 0, v = Math.max(0.15, Math.min(0.85, 0.52 + 0.1 * Math.sin(q[0] / 70 + sem) + 0.07 * Math.cos(q[1] / 55) - 0.05 * z + 0.02 * rnd())); pix.push({ x: q[0], y: q[1], v, sid }); porSector[sid].vals.push(v); porSector[sid].total++; });
    APP.registrarNDVI({ fecha, epsg: g.epsg, res: g.res, pix, porSector }, 'Sintético (prueba)'); APP.cambio(); return pix.length;
  }, [fecha, sem]);
  const tabs = await p.evaluate(() => [...document.querySelectorAll('#tabs-mapa [data-tabmapa]')].map(a => a.textContent)); console.log('pestañas:', tabs.join(' | '));
  /* ---- 1) pestaña Vigor + CEM sin índice por píxel ---- */
  await ir('suelo'); assert.strictEqual(await p.$$eval('#tabs-mapa [data-tabmapa]', e => e.length), 4); assert(await p.$('#b-a-vigorcem'), 'enlace desde Suelo');
  await ir('satelite'); assert(await p.$('#b-a-vigorcem'), 'enlace desde Satélite');
  await p.click('#b-a-vigorcem'); await p.waitForSelector('#vc-calcular-vigor'); await p.waitForSelector('#vc-sim-card'); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => APP.vista), 'vigorcem'); assert(await p.$('#b-vc-auto'), 'botón calcular / usar el automático');
  assert(await p.$('#vc-tab-grupos'), 'sectores similares ya funciona con las series por sector');
  await p.screenshot({ path: SS + '01_sin_indice_pixel.png' });
  /* ---- 2) sin CEM: tarjeta «Cargar datos de CEM» (se elimina la capa con confirmación y se deshace) ---- */
  await ir('suelo'); await p.waitForSelector('[data-cdel]'); assert(await p.$('[data-cedit]'), 'editar capa visible');
  await p.click('[data-cdel]'); await p.waitForSelector('.modal-bg'); await p.click('.modal-f button.danger'); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => APP.P.cem.capas.length), 0); await ir('vigorcem'); await p.waitForSelector('#vc-cargar-cem');
  assert.strictEqual(await p.$$eval('#vc-cargar-cem button', e => e.length), 3); await p.screenshot({ path: SS + '02_cargar_cem.png' });
  await ir('suelo'); await p.waitForSelector('.vacio'); await p.screenshot({ path: SS + '02b_suelo_vacio.png' });
  // (el Deshacer del aviso dura 9 s; se vuelve a la capa por Deshacer en una segunda eliminación más abajo) → aquí se recarga el ejemplo
  await p.evaluate(() => APP.cargarDemo()); await p.waitForTimeout(3000); await ir('suelo'); await p.waitForSelector('[data-cdel]');
  const antes = await p.evaluate(() => APP.P.cem.capas.length);
  await p.click('[data-cdel]'); await p.click('.modal-f button.danger'); await p.waitForSelector('.toast-acc'); assert.strictEqual(await p.evaluate(() => APP.P.cem.capas.length), antes - 1);
  await p.click('.toast-acc button'); await p.waitForTimeout(2500); assert.strictEqual(await p.evaluate(() => APP.P.cem.capas.length), antes, 'Deshacer repone la capa');
  /* ---- 3) con índice por píxel: zonas ---- */
  console.log('píxeles NDVI sintético:', await ndvi('2025-01-10', 1), await ndvi('2025-02-09', 2));
  await ir('vigorcem'); await p.waitForSelector('#vc-mapa-card', { timeout: 60000 }); await p.waitForTimeout(3500);
  const r1 = await p.evaluate(() => { const R = APP.temp.vcR; return { ks: R.r.porSector.map(q => q.k), sil: R.r.porSector.map(q => q.silueta && +q.silueta.toFixed(2)), filas: R.filas.length, fecha: R.fechaTxt, ambito: R.r.ambito }; }); console.log('zonas por sector:', JSON.stringify(r1));
  assert(r1.filas >= 12 && r1.ks.every(k => k >= 1 && k <= 8)); assert.strictEqual(r1.fecha, await p.evaluate(() => APP.ultimaFechaMapa()), 'usa la fecha más reciente');
  assert((await p.$$('#vc-tab-zonas tbody tr')).length === r1.filas); assert((await p.$$('.etq-zona')).length > 0, 'etiquetas Z#'); assert(/NDVI .* CEM/.test(await p.innerText('.etq-zona')));
  await p.evaluate(() => document.querySelector('#vc-mapa-card').scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: SS + '03_zonas_por_sector.png' });
  await p.evaluate(() => document.querySelector('#vc-tab-zonas').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: SS + '03b_tabla_zonas.png' });
  // curva de silueta del sector elegido
  assert(await p.$('#vc-sil svg, #vc-sil canvas, #vc-sil .chart, #vc-sil *'), 'curva de silueta');
  // ponderación y k manual
  await p.evaluate(() => { const i = document.querySelector('[data-vc=peso]'); i.value = 80; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(3500);
  assert.strictEqual(await p.evaluate(() => APP.temp.vcR.c.peso), 80);
  await p.selectOption('[data-vc=kMan]', '3'); await p.waitForTimeout(3500); assert((await p.evaluate(() => APP.temp.vcR.r.porSector.filter(q => q.k).every(q => q.k === 3 || q.homogeneo))), 'k manual = 3');
  await p.selectOption('[data-vc=kMan]', '0'); await p.click('#b-vc-5050'); await p.waitForTimeout(3500);
  await p.selectOption('[data-vc=fecha]', 'temporada'); await p.waitForTimeout(3500); assert(/promedio/.test(await p.evaluate(() => APP.temp.vcR.fechaTxt)), 'promedio de la temporada');
  await p.selectOption('[data-vc=fecha]', 'ultima'); await p.waitForTimeout(3000);
  // todo el campo
  await p.selectOption('[data-vc=ambito]', 'campo'); await p.waitForTimeout(4000);
  const campo = await p.evaluate(() => { const R = APP.temp.vcR; return { k: R.r.campo && R.r.campo.k, sil: R.r.campo && +R.r.campo.silueta.toFixed(2), ks: R.r.porSector.map(q => q.k) }; }); console.log('todo el campo:', JSON.stringify(campo)); assert(campo.k >= 2);
  await p.evaluate(() => document.querySelector('#vc-mapa-card').scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: SS + '04_zonas_todo_el_campo.png' });
  await p.selectOption('[data-vc=ambito]', 'sector'); await p.waitForTimeout(3500);
  // exportar
  for (const [t, re] of [['xlsx', /zonas_vigor_cem.*\.xlsx$/], ['geojson', /\.geojson$/], ['kml', /\.kml$/]]) { const [d] = await Promise.all([p.waitForEvent('download'), p.click(`[data-vcx=${t}]`)]); assert(re.test(d.suggestedFilename()), d.suggestedFilename()); const f = await d.path(); assert(fs.statSync(f).size > 500); if (t === 'geojson') { const gj = JSON.parse(fs.readFileSync(f, 'utf8')); assert(gj.features.length >= 12 && gj.features[0].properties.cem_media != null && gj.features[0].properties.media_indice != null); } }
  /* ---- 4) sectores similares ---- */
  await p.evaluate(() => document.querySelector('#vc-sim-card').scrollIntoView()); await p.waitForTimeout(1500);
  const sim = await p.evaluate(() => { const x = APP.temp.vcSim.r; return { ok: x.ok, k: x.k, sil: x.silueta, vars: x.vars, grupos: x.grupos.map(g => g.nombres.join('+')) }; }); console.log('sectores similares:', JSON.stringify(sim)); assert(sim.ok && sim.vars.includes('vigor') && sim.vars.includes('suelo'));
  await p.screenshot({ path: SS + '05_sectores_similares.png' });
  await p.click('#b-vc-usar'); await p.waitForTimeout(500); assert((await p.evaluate(() => APP.P.sectores.filter(s => /^G\d$/.test(s.grupoRiego)).length)) === 12, 'grupos de riego asignados');
  await p.click('#b-vc-quitar'); assert.strictEqual(await p.evaluate(() => APP.P.sectores.filter(s => s.grupoRiego).length), 0);
  /* ---- 5) puntos de muestreo sobre las zonas ---- */
  await p.evaluate(() => document.querySelector('#vc-pm-card').scrollIntoView()); await p.waitForSelector('[data-pm=gen]');
  await p.fill('[data-pm=n]', '5'); await p.dispatchEvent('[data-pm=n]', 'change'); await p.click('[data-pm=gen]'); await p.waitForSelector('[data-pmx=csv]'); await p.waitForTimeout(600);
  const pm = await p.evaluate(() => { const sid = APP.temp.vcSec, set = APP.muestreoSets(sid)[0], R = APP.temp.vcR, si = R.g.sids.indexOf(sid), mayor = R.filas.filter(f => f.si === si).sort((a, b) => b.ha - a.ha)[0]; return { fuente: set.fuente, modo: set.modo, n: set.puntos.length, zonaMayor: mayor.zona, zonaSet: set.info.zona, zonas: [...new Set(set.puntos.map(q => q.zona))] }; }); console.log('muestreo:', JSON.stringify(pm));
  assert.strictEqual(pm.fuente, 'vigorcem'); assert.strictEqual(pm.modo, 'mayor'); assert.strictEqual(pm.zonaSet, pm.zonaMayor); assert.deepStrictEqual(pm.zonas, [pm.zonaMayor]);
  await p.evaluate(() => document.querySelector('#vc-pm-card').scrollIntoView({ block: 'start' })); await p.screenshot({ path: SS + '06_muestreo.png' });
  // editar / eliminar puntos y conjunto
  assert(await p.$('[data-pped]') && await p.$('[data-ppdel]') && await p.$('[data-pedit]') && await p.$('[data-pdel]'));
  const np = await p.evaluate(() => APP.muestreoSets(APP.temp.vcSec)[0].puntos.length); await p.click('[data-ppdel]'); await p.click('.modal-f button.danger'); await p.waitForSelector('.toast-acc');
  assert.strictEqual(await p.evaluate(() => APP.muestreoSets(APP.temp.vcSec)[0].puntos.length), np - 1); await p.click('.toast-acc button'); await p.waitForTimeout(800); assert.strictEqual(await p.evaluate(() => APP.muestreoSets(APP.temp.vcSec)[0].puntos.length), np, 'Deshacer repone el punto');
  /* ---- 6) sectores: menú con clic derecho, editar datos, editar polígono, eliminar y deshacer ---- */
  await ir('campo'); await p.waitForSelector('#sec-lista .sec-item'); await p.waitForTimeout(2500);
  assert(await p.$('[data-edit]') && await p.$('[data-edg]') && await p.$('[data-del]'), 'botones editar / eliminar en la lista de sectores');
  const centro = async nom => p.evaluate(nom => { const s = APP.P.sectores.find(x => x.nombre === nom), c = Geo.centroide(s.geom), pt = Geo.map.latLngToContainerPoint([c[1], c[0]]), r = Geo.map.getContainer().getBoundingClientRect(); return [r.left + pt.x, r.top + pt.y]; }, nom);
  await p.evaluate(() => { Geo.encuadrar(); }); await p.waitForTimeout(800);
  let [cx, cy] = await centro('Sector 3'); await p.mouse.click(cx, cy, { button: 'right' }); await p.waitForSelector('#menu-sector'); await p.screenshot({ path: SS + '07_menu_sector.png' });
  assert.deepStrictEqual(await p.$$eval('#menu-sector [data-ms]', e => e.map(x => x.dataset.ms)), ['abrir', 'datos', 'geom', 'del']);
  await p.click('#menu-sector [data-ms=datos]'); await p.waitForSelector('.modal-b [data-b=nombre]'); await p.fill('.modal-b [data-b=nombre]', 'Cuartel Editado'); await p.dispatchEvent('.modal-b [data-b=nombre]', 'change'); await p.click('.modal-f button.primary'); await p.waitForTimeout(600);
  assert.strictEqual(await p.evaluate(() => APP.P.sectores[2].nombre), 'Cuartel Editado'); await p.screenshot({ path: SS + '08_editar_sector.png' });
  // editar polígono
  [cx, cy] = await centro('Cuartel Editado'); await p.mouse.click(cx, cy, { button: 'right' }); await p.click('#menu-sector [data-ms=geom]'); await p.waitForSelector('#barra-edicion');
  const area0 = await p.evaluate(() => APP.P.sectores[2].areaHa);
  await p.evaluate(() => { const s = APP.P.sectores[2]; let l = null; Geo.capa('sectores').eachLayer(x => { if (x._sid === s.id) l = x; }); const ll = l.getLatLngs()[0]; l.setLatLngs([ll.map((q, i) => i === 0 ? L.latLng(q.lat + 0.0006, q.lng) : q)]); l.fire('pm:edit'); });
  await p.waitForTimeout(400); assert.notStrictEqual(await p.evaluate(() => APP.P.sectores[2].areaHa), area0, 'la superficie se recalcula al editar vértices'); await p.screenshot({ path: SS + '09_editar_poligono.png' }); await p.click('#barra-edicion button');
  // eliminar con clic derecho y deshacer: se vuelve a poner el nombre y se guardan los datos derivados
  const sx = await p.evaluate(() => { const s = APP.P.sectores[2]; return { n: APP.P.sectores.length, id: s.id, serie: (APP.P.ndvi.porSector[s.id] || {}).serie.length, pix: Object.values(APP.P.ndvi.mapas).reduce((a, m) => a + m.pix.length, 0) }; });
  [cx, cy] = await centro('Cuartel Editado'); await p.mouse.click(cx, cy, { button: 'right' }); await p.click('#menu-sector [data-ms=del]'); await p.waitForSelector('.modal-bg'); await p.screenshot({ path: SS + '10_confirmar_eliminar.png' }); await p.click('.modal-f button.danger'); await p.waitForSelector('.toast-acc'); await p.waitForTimeout(800);
  const des = await p.evaluate(id => ({ n: APP.P.sectores.length, serie: !!APP.P.ndvi.porSector[id], pix: Object.values(APP.P.ndvi.mapas).reduce((a, m) => a + m.pix.length, 0), capas: Geo.capa('sectores').getLayers().length }), sx.id);
  console.log('tras eliminar:', JSON.stringify(des)); assert.strictEqual(des.n, sx.n - 1); assert(!des.serie); assert(des.pix < sx.pix, 'se quitaron los píxeles del sector de los mapas'); assert.strictEqual(des.capas, sx.n - 1);
  await p.screenshot({ path: SS + '11_eliminado_con_deshacer.png' }); await p.click('.toast-acc button'); await p.waitForTimeout(1200);
  const rest = await p.evaluate(id => ({ n: APP.P.sectores.length, serie: (APP.P.ndvi.porSector[id] || {}).serie.length, pix: Object.values(APP.P.ndvi.mapas).reduce((a, m) => a + m.pix.length, 0), capas: Geo.capa('sectores').getLayers().length }), sx.id); assert.deepStrictEqual([rest.n, rest.serie, rest.pix, rest.capas], [sx.n, sx.serie, sx.pix, sx.n], 'Deshacer repone el sector y sus datos');
  // eliminar con la papelera de la lista (sin deshacer): las zonas y el CEM se recalculan con los sectores que quedan
  await p.click('#sec-lista [data-del]'); await p.click('.modal-f button.danger'); await p.waitForTimeout(500); await ir('vigorcem'); await p.waitForSelector('#vc-mapa-card', { timeout: 60000 }); await p.waitForTimeout(3000);
  assert.strictEqual(await p.evaluate(() => APP.temp.vcR.g.sids.length), 11, 'las zonas se recalculan con 11 sectores');
  // panel del sector
  await ir('campo'); await p.waitForSelector('#sec-lista .sec-item'); await p.evaluate(() => APP.abrirSector(APP.P.sectores[0].id)); await p.waitForSelector('.sp [data-sp-ed]'); assert(await p.$('.sp [data-sp-eg]') && await p.$('.sp [data-sp-del]')); await p.screenshot({ path: SS + '12_panel_sector.png' });
  await p.evaluate(() => APP.cerrarSector());
  console.log('errores de consola:', errs); assert.deepStrictEqual(errs, []);
  await b.close(); console.log('e2e_v220 ok');
})().catch(e => { console.error('FALLÓ', e); process.exit(1); });
