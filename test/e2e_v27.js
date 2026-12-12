// v2.7 extremo a extremo: (1) archivo REAL privado (se omite si no existe): k y silueta por sector, CEM espectral con zonas, panel del sector, agrupar sectores solo con suelo;
// (2) finca de ejemplo: agrupar sectores (variedad + vigor + suelo), usar como grupos de riego, filtro en el programa. Capturas /home/claude/v27_*.png
// Necesita un servidor estático del repo en :8766 (python3 -m http.server 8766)
const fs = require('fs'), assert = require('assert');
const REAL = process.env.KMZ_REAL || '/mnt/user-data/uploads/aec37919-CEM_Parcela35_Dic2018.kmz';
const { chromium } = require('playwright');
(async () => {
  const URL = 'http://localhost:8766/', px = process.env.HTTPS_PROXY || process.env.https_proxy, SS = '/home/claude/v27_';
  const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
  const nuevo = async () => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 4).join(' | '))); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
    await p.goto(URL); await p.waitForSelector('#lg-nombre'); await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); await p.waitForTimeout(1500); return [p, errs];
  };
  const todoErr = [];
  // ---------- (2) ejemplo
  {
    const [p, errs] = await nuevo(); await p.click('#btn-demo'); await p.waitForTimeout(6000);
    await p.evaluate(() => location.hash = 'suelo'); await p.waitForSelector('#b-cemk'); await p.waitForTimeout(3500);
    console.log('EJEMPLO cem.algo', await p.evaluate(() => [APP.P.cem.algo, APP.P.cem.capas.length, APP.P.sectores.length, APP.P.sectores.map(s => s.cemMedia).filter(v => v != null).length]));
    await p.evaluate(() => location.hash = 'agrupar'); await p.waitForSelector('#b-agr-usar'); await p.waitForSelector('#agr-mapa.leaflet-container'); await p.waitForTimeout(2500);
    const r = await p.evaluate(() => { const r = APP.temp.agrRes; return { ok: r.ok, k: r.k, kAuto: r.kAuto, sil: r.silueta, metodo: r.metodo, n: r.n, grupos: r.grupos.map(g => [g.etiqueta, g.nombres.join('+'), g.ha, g.variedades.join('/'), g.vigor && +g.vigor.toFixed(3), g.suelo && +g.suelo.toFixed(1), g.kc && +g.kc.toFixed(2)]), excl: r.excluidos.length, sil_k: r.silScores.map(q => [q.k, +q.s.toFixed(2)]) }; });
    console.log('AGRUPAR EJEMPLO:', JSON.stringify(r)); assert(r.ok && r.n === 12);
    await p.screenshot({ path: SS + '02_agrupar_ejemplo.png', fullPage: true });
    // otras combinaciones: variedad dentro, solo suelo
    for (const [sel, v] of [['variedad', 'dentro'], ['variedad', 'no']]) { await p.selectOption(`[data-ag="${sel}"]`, v); await p.waitForTimeout(800); const q = await p.evaluate(() => { const r = APP.temp.agrRes; return [APP.P.agrupSec.variedad, r.k, r.silueta && +r.silueta.toFixed(3), r.metodo]; }); console.log('variedad=' + v, JSON.stringify(q)); }
    await p.selectOption('[data-ag="variedad"]', 'peso'); await p.waitForSelector('#b-agr-usar');
    await p.click('#b-agr-usar'); await p.waitForTimeout(400);
    const gs = await p.evaluate(() => APP.P.sectores.map(s => s.grupoRiego)); console.log('grupoRiego guardado:', JSON.stringify(gs)); assert(gs.every(g => /^G\d$/.test(g)));
    await p.evaluate(() => location.hash = 'sectores'); await p.waitForSelector('#b-add'); await p.waitForTimeout(600);
    assert((await p.innerText('.tbl.edit')).includes('G1') || (await p.innerText('.tbl.edit')).includes(gs[0]));
    await p.evaluate(() => location.hash = 'programa'); await p.waitForSelector('[data-gprog]'); await p.selectOption('[data-gprog]', gs[0]); await p.waitForTimeout(500);
    const vis = await p.evaluate(() => [...document.querySelectorAll('table.prog tbody tr[data-gr]')].filter(r => r.style.display !== 'none').map(r => r.dataset.gr));
    console.log('filas visibles del programa con filtro', gs[0], vis.length, 'de', gs.length); assert(vis.length && vis.every(g => g === gs[0]));
    await p.screenshot({ path: SS + '03_programa_filtro_grupo.png' });
    // recarga: el grupo persiste
    await p.waitForTimeout(2500); todoErr.push(...errs); await p.close();
  }
  // ---------- (1) archivo real
  if (!fs.existsSync(REAL)) console.log('archivo real omitido');
  else {
    const [p, errs] = await nuevo();
    await p.evaluate(() => location.hash = 'suelo'); await p.waitForSelector('#b-cemk'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(1500);
    const btn = t => p.click(`.modal-f button:has-text("${t}")`);
    await p.evaluate(() => { APP.P.ndvi.auto = APP.P.ndvi.auto || {}; APP.P.ndvi.auto.confirmado = 'despues'; }); // v2.22: la búsqueda satelital de una finca nueva se confirma; las pruebas la posponen
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-cemk')]); await fc.setFiles(REAL);
    await p.waitForSelector('.modal-b input[data-w="sec"]', { timeout: 60000 }); await btn('Importar lo marcado');
    { await p.waitForSelector('.lista-res', { timeout: 60000 }); await p.click('.modal-f button.primary'); await p.waitForTimeout(500); } // v2.22: un solo resumen con todas las capas
    await p.waitForFunction(() => APP.temp.kmzTiempos && APP.temp.kmzTiempos.total, null, { timeout: 120000 }); await p.waitForTimeout(3000);
    const tab = await p.evaluate(() => APP.P.sectores.map(s => ({ s: s.nombre, capas: APP.P.cem.capas.map(c => { const x = APP.P.cem.porSector[s.id][c.id], g = x && x.grupos; return [c.nombre, g.k, g.silueta == null ? null : +g.silueta.toFixed(2), g.nClases, g.kMaxUsado, g.clusters.map(q => +q.areaHa.toFixed(2)).join('/')]; }) })));
    tab.forEach(t => console.log('REAL', t.s, JSON.stringify(t.capas))); console.log('campo', JSON.stringify(await p.evaluate(() => Object.values(APP.P.cem.campoGr).map(g => [g.k, g.silueta, g.nClases, g.kMaxUsado]))));
    const s5 = tab[4].capas[0]; assert(s5[1] <= Math.max(1, s5[3] - 1), 'Sector 5 CEM 150: k ' + s5[1]);
    tab.forEach(t => t.capas.forEach(c => assert(c[1] <= Math.max(1, c[3] - 1))));
    // mapa: CEM 150 espectral con zonas por silueta
    await p.evaluate(() => { APP.temp.cemSel = APP.P.cem.capas[0].id; }); await p.click('#panel-capas button:has-text("CEM 150")').catch(() => { });
    await p.click('#panel-capas button:has-text("Grupos por sector")'); await p.evaluate(() => { Geo.encuadrar(); document.querySelector('#map-holder').scrollIntoView(); }); await p.waitForTimeout(4000);
    await (await p.$('#map-holder')).evaluateHandle(e => e.closest('.card')).then(h => h.asElement().screenshot({ path: SS + '01_cem_espectral_zonas.png' }));
    assert.strictEqual(await p.evaluate(() => APP.paletaCEM()), 'espectral');
    await p.evaluate(() => { const b = L.geoJSON(APP.P.sectores[3].geom).getBounds().extend(L.geoJSON(APP.P.sectores[4].geom).getBounds()); Geo.map.fitBounds(b, { padding: [40, 40] }); }); await p.waitForTimeout(3500); await (await p.$('#map-holder')).screenshot({ path: SS + '01g_zoom_sectores_4_5.png' });
    await p.click('#panel-capas button:has-text("Valores")'); await p.waitForTimeout(2500); await (await p.$('#map-holder')).evaluateHandle(e => e.closest('.card')).then(h => h.asElement().screenshot({ path: SS + '01b_cem_valores_espectral.png' }));
    await p.selectOption('[data-pc-pal]', 'viridis'); await p.waitForTimeout(2500); assert.strictEqual(await p.evaluate(() => APP.P.cem.paleta), 'viridis'); await p.screenshot({ path: SS + '01c_cem_viridis.png' });
    await p.selectOption('[data-pc-pal]', 'espectral'); await p.click('#panel-capas button:has-text("Segmentos del campo")'); await p.waitForTimeout(3000); await p.screenshot({ path: SS + '01d_segmentos_campo.png' });
    await p.evaluate(() => document.querySelector('[data-out="sectores"]').scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: SS + '01e_silueta_por_sector.png' });
    // panel del sector con CEM
    await p.evaluate(() => A_abrir = null).catch(() => { });
    await p.evaluate(() => APP.abrirSector(APP.P.sectores[4].id)); await p.waitForSelector('.sp [data-spc]', { timeout: 20000 }); await p.waitForTimeout(3500); await p.screenshot({ path: SS + '01f_panel_sector5_cem.png' });
    console.log('panel sector 5:', (await p.innerText('#sp-res')).replace(/\s+/g, ' ').slice(0, 400)); await p.evaluate(() => APP.cerrarSector());
    // agrupar sectores: solo suelo
    await p.evaluate(() => location.hash = 'agrupar'); await p.waitForSelector('#b-agr-usar'); await p.waitForSelector('#agr-mapa.leaflet-container'); await p.waitForTimeout(3000);
    const r = await p.evaluate(() => { const r = APP.temp.agrRes; return { ok: r.ok, k: r.k, sil: r.silueta, metodo: r.metodo, vars: r.vars, grupos: r.grupos.map(g => [g.etiqueta, g.nombres.join('+'), g.ha, g.suelo && +g.suelo.toFixed(1)]), sil_k: r.silScores.map(q => [q.k, +q.s.toFixed(2)]), cfg: [APP.P.agrupSec.variedad, APP.P.agrupSec.vigor, APP.P.agrupSec.suelo] }; });
    console.log('AGRUPAR REAL:', JSON.stringify(r)); assert(r.ok && r.vars.join() === 'suelo');
    await p.screenshot({ path: SS + '04_agrupar_real.png', fullPage: true });
    todoErr.push(...errs); await p.close();
  }
  console.log('ERRORES:', todoErr.length ? todoErr : 'ninguno'); await b.close(); assert.strictEqual(todoErr.length, 0);
})().catch(e => { console.error(e); process.exit(1); });
