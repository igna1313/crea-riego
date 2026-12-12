// Prueba de extremo a extremo con el archivo REAL del usuario (privado, NO está en el repositorio): se omite si no existe.
// Proyecto nuevo → importar KMZ → sectores desde contornos → 2 capas CEM → calicatas como referencia → zonas por silueta → puntos de muestreo.
// Necesita un servidor estático del repo en :8766 (python3 -m http.server 8766). Capturas en /home/claude/real_*.png
const fs = require('fs'), assert = require('assert');
const REAL = process.env.KMZ_REAL || '/mnt/user-data/uploads/aec37919-CEM_Parcela35_Dic2018.kmz';
if (!fs.existsSync(REAL)) { console.log('e2e_real omitido: no existe', REAL); process.exit(0); }
const { chromium } = require('playwright');
(async () => {
  const URL = 'http://localhost:8766/', px = process.env.HTTPS_PROXY || process.env.https_proxy, SS = '/home/claude/real_';
  const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre'); await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); await p.waitForTimeout(1500);
  assert.strictEqual(await p.evaluate(() => APP.P.sectores.length), 0, 'proyecto nuevo y vacío');
  await p.evaluate(() => location.hash = 'suelo'); await p.waitForSelector('#b-cemk'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(1500);
  const btn = t => p.click(`.modal-f button:has-text("${t}")`);
  const t0 = Date.now();
  await p.evaluate(() => { APP.P.ndvi.auto = APP.P.ndvi.auto || {}; APP.P.ndvi.auto.confirmado = 'despues'; }); // v2.22: la búsqueda satelital de una finca nueva se confirma; las pruebas la posponen
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cemk')]); await fc.setFiles(REAL);
  await p.waitForSelector('.modal-b input[data-w="sec"]', { timeout: 60000 }); const tLeer = Date.now() - t0;
  const tm = await p.evaluate(() => APP.temp.kmzTiempos); console.log('tiempo hasta mostrar el contenido:', tLeer, 'ms · zip', Math.round(tm.zip), 'parse', Math.round(tm.parse), 'análisis', Math.round(tm.analisis));
  console.log('contenido:', (await p.innerText('.modal-b')).replace(/\s*\n\s*/g, ' | ').slice(0, 1800));
  await p.screenshot({ path: SS + '01_contenido.png' });
  // cantidad de opciones: sectores, 2 capas, 1 grupo de referencia
  assert.strictEqual(await p.$$eval('[data-wc]', e => e.length), 2); assert.strictEqual(await p.$$eval('[data-wr]', e => e.length), 1); assert.strictEqual(await p.$$eval('[data-acc]', e => e.length), 6);
  await p.evaluate(() => { const d = document.querySelector('.modal-b details'); if (d) d.open = true; }); await p.waitForTimeout(200); await p.screenshot({ path: SS + '01b_contenido_areas.png' });
  const t1 = Date.now(); await btn('Importar lo marcado');
  const res = [];
  { await p.waitForSelector('.lista-res', { timeout: 60000 }); res.push((await p.innerText('.modal-b')).replace(/\s*\n\s*/g, ' | '), ''); await p.screenshot({ path: SS + '02_resumen.png' }); await btn('Importar todo'); await p.waitForTimeout(300); } // v2.22: un solo resumen con todas las capas
  console.log('RESUMEN 1:', res[0].slice(0, 1500)); console.log('RESUMEN 2:', res[1].slice(0, 1500));
  await p.waitForFunction(() => APP.temp.kmzTiempos && APP.temp.kmzTiempos.total, null, { timeout: 120000 });
  const T = await p.evaluate(() => APP.temp.kmzTiempos), tImp = Date.now() - t1; await p.waitForTimeout(2500);
  console.log('tiempos (ms):', JSON.stringify(Object.fromEntries(Object.entries(T).filter(([k, v]) => typeof v === 'number').map(([k, v]) => [k, Math.round(v)]))), '· después del OK:', tImp);
  const st = await p.evaluate(() => { const P = APP.P; return {
    sectores: P.sectores.map(s => [s.nombre, s.areaHa]), finca: [P.finca.lat, P.finca.lon],
    capas: P.cem.capas.map(c => ({ id: c.id, nombre: c.nombre, unidad: c.unidad, prof: c.profundidad, puntos: c.puntos.length, resM: c.resM, clases: c.clases.length, rangoV: [Math.min(...c.puntos.map(q => q.v)), Math.max(...c.puntos.map(q => q.v))], origen: c.origen })),
    porSector: P.sectores.map(s => ({ nombre: s.nombre, ha: s.areaHa, capas: P.cem.capas.map(c => { const x = P.cem.porSector[s.id] && P.cem.porSector[s.id][c.id]; return x ? { capa: c.nombre, celdas: x.n, cobertura: x.cobertura, min: x.stats.min, media: x.stats.media, max: x.stats.max, k: x.grupos && x.grupos.k, sil: x.grupos && x.grupos.silueta, zonasHa: x.grupos && x.grupos.clusters.map(q => q.areaHa) } : null; }) })),
    refs: P.puntosRef.length, refsEj: P.puntosRef.slice(0, 3), jsonKB: Math.round(JSON.stringify(P).length / 1024) }; });
  console.log('ESTADO:', JSON.stringify(st, null, 1).slice(0, 6000));
  assert.strictEqual(st.sectores.length, 6); assert.strictEqual(st.capas.length, 2); assert.strictEqual(st.refs, 19);
  // mapa con CEM
  await p.evaluate(() => document.querySelector('#map-holder').scrollIntoView()); await p.waitForTimeout(1500); await p.screenshot({ path: SS + '03_mapa_cem_valores.png' });
  console.log('botones del mapa:', await p.$$eval('#panel-capas button, #panel-capas label', e => e.map(x => x.textContent.trim().slice(0, 30))));
  await p.evaluate(() => document.querySelector('[data-out="puntosref"]').scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: SS + '04_puntos_referencia.png' });
  // ---- zonas por silueta (grupos por sector) en el mapa, encuadrado a los sectores
  await p.evaluate(() => { APP.temp.cemSel = APP.P.cem.capas[0].id; }); await p.click('#panel-capas button:has-text("CEM 150")').catch(() => { });
  await p.click('#panel-capas button:has-text("Zonas suaves")').catch(() => { }); await p.click('#panel-capas button:has-text("Grupos por sector")'); await p.evaluate(() => { Geo.encuadrar(); document.querySelector('#map-holder').scrollIntoView(); }); await p.waitForTimeout(3500);
  await p.screenshot({ path: SS + '05_zonas_silueta_cem150.png' });
  // ---- puntos de muestreo: interfaz (sector 2) + todos los sectores sobre CEM 150
  await p.evaluate(() => document.querySelector('[data-out="muestreo"]').scrollIntoView()); await p.waitForTimeout(500);
  await p.selectOption('[data-pms]', { label: 'Sector 2' }); await p.waitForTimeout(800);
  await p.fill('[data-pm="n"]', '8'); await p.dispatchEvent('[data-pm="n"]', 'change'); await p.click('[data-pm="gen"]'); await p.waitForSelector('[data-pmx="csv"]'); await p.waitForTimeout(500);
  await p.screenshot({ path: SS + '06_muestreo_tabla_sector2.png' });
  await p.click('[data-pmx="cmp"]'); await p.waitForSelector('[data-pmcmp] table'); await p.evaluate(() => document.querySelector('[data-pmcmp]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: SS + '06b_comparar_calicatas.png' });
  const mu = await p.evaluate(async () => {
    const A = APP, P = A.P, c = P.cem.capas[0]; A.temp.cemSel = c.id; const cap = A.cemDescriptor(), zs = A.zonasSuaves(cap, 'grupos'), out = [];
    for (const s of P.sectores) {
      const si = cap.sids.indexOf(s.id), ctx = { sid: s.id, nombre: s.nombre, cap, zs, si, tipo: 'cem', etiqueta: 'Suelo · CEM ' + c.nombre + ' (0–150 cm)', fecha: '2018-12-01' }, n = Math.max(2, Math.round(0.7 * s.areaHa));
      const t0 = performance.now(), set = await A.generarMuestreo(ctx, { modo: 'total', n, sepM: 20 }), ms = performance.now() - t0; A.guardarMuestreo(s.id, set);
      const cmp = await A.compararCalicatas(ctx, set);
      let dmin = 1e9; for (let i = 0; i < set.puntos.length; i++) for (let j = i + 1; j < set.puntos.length; j++) dmin = Math.min(dmin, Math.hypot(set.puntos[i].x - set.puntos[j].x, set.puntos[i].y - set.puntos[j].y));
      out.push({ sector: s.nombre, ha: s.areaHa, n, puntos: set.puntos.length, faltan: set.faltan, ms: Math.round(ms), sepMin: Math.round(dmin), k: zs.zonas[si].length, zonas: set.zonas.map(z => [z.zona + 1, z.areaHa, z.cuota, z.colocados, z.nManchas]), pts: set.puntos.map(q => [q.n, 'Z' + (q.zona + 1), q.valor, q.dBordeM, q.manchaHa]), cal: cmp.filter(r => r.zona != null).map(r => ({ cal: r.ref.n, zona: 'Z' + (r.zona + 1), dZona: r.dZona == null ? null : Math.round(r.dZona), pZona: r.nZona, dMin: Math.round(r.dMin), pMin: r.nMin })) });
    }
    return out;
  });
  console.log('MUESTREO CEM 150:', JSON.stringify(mu));
  const calTot = mu.flatMap(m => m.cal.map(c => c.cal)); console.log('calicatas dentro de sectores:', new Set(calTot).size, 'de 19; puntos sugeridos:', mu.reduce((a, m) => a + m.puntos, 0));
  const dz = mu.flatMap(m => m.cal.map(c => c.dZona).filter(d => d != null)).sort((a, b) => a - b); console.log('distancia calicata → punto sugerido de su zona (m): n', dz.length, 'mediana', dz[Math.floor(dz.length / 2)], 'media', Math.round(dz.reduce((a, b) => a + b, 0) / dz.length), 'mín', dz[0], 'máx', dz[dz.length - 1]);
  mu.forEach(m => { assert(m.puntos + m.faltan >= m.n); if (m.puntos > 1) assert(m.sepMin >= 20, 'separación ' + m.sector + ' ' + m.sepMin); });
  await p.evaluate(() => { APP.vistas.suelo.salidasMuestreo(); Geo.encuadrar(); document.querySelector('#map-holder').scrollIntoView(); }); await p.waitForTimeout(2500); await p.screenshot({ path: SS + '07_mapa_pines_muestreo_calicatas.png' });
  // zoom al sector 2 con pines
  await p.evaluate(() => { const s = APP.P.sectores[1], b = L.geoJSON(s.geom).getBounds(); Geo.map.fitBounds(b, { padding: [30, 30] }); }); await p.waitForTimeout(3000); await p.screenshot({ path: SS + '08_sector2_pines.png' });
  // persistencia: recargar
  const antes = await p.evaluate(() => [Object.values(APP.P.muestreo).reduce((a, v) => a + v.reduce((b, s) => b + s.puntos.length, 0), 0), APP.P.puntosRef.length]);
  await p.waitForTimeout(2500); await p.reload(); await p.waitForTimeout(3000);
  if (await p.$('#lg-nombre')) { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); await p.waitForTimeout(2000); }
  await p.screenshot({ path: '/tmp/kmzw/recarga.png' }); console.log('tras recargar:', await p.evaluate(() => [location.hash, document.title, document.body.innerText.slice(0, 200)]));
  await p.evaluate(() => location.hash = 'suelo'); await p.waitForSelector('#b-cemk'); await p.waitForSelector('.leaflet-marker-icon', { timeout: 20000 }); await p.waitForTimeout(1500);
  const desp = await p.evaluate(() => [Object.values(APP.P.muestreo).reduce((a, v) => a + v.reduce((b, s) => b + s.puntos.length, 0), 0), APP.P.puntosRef.length, document.querySelectorAll('.pin-ico').length, APP.P.sectores.length]);
  console.log('persistencia (puntos muestreo, calicatas) antes', antes, 'después de recargar', desp); assert.deepStrictEqual(desp.slice(0, 2), antes); const vis = await p.evaluate(() => Object.values(APP.P.muestreo).reduce((a, v) => a + v.filter(x => x.ver).reduce((b, x) => b + x.puntos.length, 0), 0)); assert.strictEqual(desp[2], vis + antes[1], 'pines = puntos de muestreo visibles + calicatas');
  await p.evaluate(() => { Geo.encuadrar(); document.querySelector('#map-holder').scrollIntoView(); }); await p.waitForTimeout(1500); await p.screenshot({ path: SS + '09_tras_recargar.png' });
  // ---- v2.7.1: escala de color del CEM por sector (zoom a sectores 1-3 y campo completo); el panel del sector usa siempre su escala
  await p.evaluate(() => { APP.temp.fuenteMapa = 'cem'; APP.temp.cemSel = APP.P.cem.capas[0].id; APP.temp.verCapa = 'valores'; APP.P.cem.escala = 'sector'; APP.pintarCapas('valores'); });
  assert.strictEqual(await p.evaluate(() => APP.cemDescriptor().escala), 'sector'); assert.strictEqual(await p.evaluate(() => APP.cemDescriptor({ escala: 'campo' }).escala), 'campo');
  await p.evaluate(() => { const b = L.featureGroup(APP.P.sectores.slice(0, 3).map(s => L.geoJSON(s.geom))).getBounds(); Geo.map.fitBounds(b, { padding: [30, 30] }); document.querySelector('#map-holder').scrollIntoView(); }); await p.waitForTimeout(3000);
  await p.screenshot({ path: '/home/claude/v271_cem.png' });
  await p.evaluate(() => { Geo.encuadrar(); }); await p.waitForTimeout(2000); await p.screenshot({ path: '/home/claude/v271_cem_campo.png' });
  const dis = await p.evaluate(() => { const c = APP.cemDescriptor(), cf = APP.cemDescriptor({ escala: 'campo' }); return c.rangosSector.map((r, i) => [r.map(v => +v.toFixed(1)), c.colorMedia((r[0] + r[1]) / 2, i), cf.colorMedia((r[0] + r[1]) / 2, i)]); }); console.log('rango por sector, color sector vs campo:', JSON.stringify(dis));
  console.log('ERRORES:', errs.length ? errs : 'ninguno');
  fs.writeFileSync('/tmp/real_estado.json', JSON.stringify(st));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
