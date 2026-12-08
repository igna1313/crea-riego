// v2.9 extremo a extremo con Sentinel-2 REAL (red + servidor estático en :8769): popup de un solo índice, botones del popup,
// muestreo arriba y abierto, botón en la barra del mapa y en la lista, «Ir al punto» con GPS simulado. Capturas /tmp/v29_*.png
const assert = require('assert'), { chromium } = require('playwright');
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  for (const [tag, vp] of [['esc', { width: 1280, height: 900 }], ['m380', { width: 380, height: 760 }]]) {
    const ctx = await b.newContext({ viewport: vp, ignoreHTTPSErrors: true, geolocation: { latitude: -30.7144, longitude: -71.3546, accuracy: 8 }, permissions: ['geolocation'] }), p = await ctx.newPage();
    p.on('pageerror', e => errs.push(tag + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load|tile|403|404/.test(m.text())) errs.push(tag + ' ' + m.text().slice(0, 200)); });
    await p.goto('http://localhost:8769/'); await p.waitForSelector('#lg-nombre, #lg-local');
    if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
    await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(3000);
    await p.evaluate(() => location.hash = 'campo'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(2000);
    assert(await p.$('#b-pmmapa') && await p.$('#sec-lista [data-pmu]'));
    await p.click('#b-pmmapa'); await p.waitForTimeout(300); assert(!(await p.$('#sp-bg')), 'sin sector seleccionado no abre');
    const sid = await p.evaluate(() => APP.P.sectores[3].id);
    await p.click(`#sec-lista [data-pmu="${sid}"]`); await p.waitForSelector('#sp-sec-pm [data-sp-pmcalc]'); await p.waitForTimeout(600); await p.screenshot({ path: `/tmp/v29_${tag}_00_sin_zonas.png` });
    await p.waitForFunction(() => { const S = APP.spS(); return S && S.escenas && S.escenas.length && !S.escaneo; }, null, { timeout: 150000 });
    await p.click('[data-sp-pmcalc]'); await p.waitForSelector('#sp-pm-box [data-pm="gen"]', { timeout: 200000 }); await p.waitForTimeout(1500);
    await p.click('[data-sp-x]'); await p.waitForTimeout(400);
    await p.evaluate(() => { APP.temp.verCapa = 'grupos'; APP.ir('campo'); }); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(2500);
    const pt = await p.evaluate(async () => { const cap = APP.capaActual(); await Geo.ensureProj4(); const pr = Geo.projector(cap.epsg), si = cap.sids.indexOf(APP.P.sectores[3].id), ids = cap.pix.map((q, k) => k).filter(k => cap.pix[k][2] === si && cap.vals[k] != null), k = ids[Math.floor(ids.length / 2)], [lo, la] = pr.inv(cap.pix[k][0], cap.pix[k][1]); Geo.map.setView([la, lo], 17); document.querySelector('#map-holder').scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 700)); const q = Geo.map.latLngToContainerPoint([la, lo]), r = Geo.map.getContainer().getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
    await p.mouse.click(pt.x, pt.y); await p.waitForSelector('.pop-pix');
    const pop = await p.innerText('.pop-pix'); console.log(tag, 'POPUP:', pop.replace(/\s+/g, ' ')); assert(!/EVI|SAVI|GNDVI|NDRE|CIre/.test(pop) && /Valor del píxel/.test(pop) && await p.$('[data-pp="sec"]'));
    await p.waitForTimeout(700); await p.evaluate(() => document.querySelector('.leaflet-popup').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: `/tmp/v29_${tag}_01_popup.png` });
    await p.click('[data-pp="pm"]'); await p.waitForSelector('#sp-bg #sp-sec-pm'); await p.waitForTimeout(2500);
    const orden = await p.evaluate(() => [...document.querySelectorAll('#sp-extra details.sp-sec')].map(d => d.firstElementChild.textContent + ':' + d.open)); console.log(tag, orden); assert(orden[0] === 'Puntos de muestreo:true');
    await p.screenshot({ path: `/tmp/v29_${tag}_02_panel_muestreo.png` });
    await p.click('[data-pm="gen"]'); await p.waitForSelector('#sp-pm-box [data-ir]', { timeout: 20000 }); await p.waitForTimeout(800);
    assert(await p.evaluate(() => document.querySelectorAll('#sp-bg .pin-ico').length) > 0, 'pines en el panel');
    await p.evaluate(() => document.querySelector('#sp-sec-pm').scrollIntoView()); await p.screenshot({ path: `/tmp/v29_${tag}_03_puntos.png` });
    await p.click('#sp-pm-box [data-ir]'); await p.waitForFunction(() => /\d/.test(document.querySelector('#nav-d').textContent)); await p.waitForTimeout(1500);
    console.log(tag, 'NAV:', (await p.innerText('.nav-pan')).replace(/\s+/g, ' ').slice(0, 160), await p.evaluate(() => document.querySelector('#nav-flecha').style.transform));
    await p.screenshot({ path: `/tmp/v29_${tag}_04_ir_al_punto.png` });
    const d = await p.evaluate(() => { const P = APP.muestreoSets(APP.spSector().id)[0].puntos[0]; return { lat: P.lat, lon: P.lon, href: document.querySelector('#nav-gm').href }; }); assert(/destination=/.test(d.href));
    await ctx.setGeolocation({ latitude: d.lat, longitude: d.lon, accuracy: 4 }); await p.waitForFunction(() => !document.querySelector('#nav-llego').hidden, null, { timeout: 10000 }); await p.screenshot({ path: `/tmp/v29_${tag}_05_llegaste.png` });
    await p.click('[data-nav="x"]'); assert(!(await p.$('#nav-bg')));
    await ctx.close();
  }
  // permiso denegado
  const c3 = await b.newContext({ viewport: { width: 380, height: 760 }, ignoreHTTPSErrors: true }), p3 = await c3.newPage();
  await p3.goto('http://localhost:8769/'); await p3.waitForSelector('#lg-nombre, #lg-local');
  if (await p3.$('#lg-local')) { await p3.click('#lg-local'); await p3.fill('#lg2-n', 'X'); await p3.click('.modal-bg button.primary'); } else { await p3.fill('#lg-nombre', 'X'); await p3.click('#lg-localform button'); }
  await p3.waitForSelector('#btn-demo'); await p3.click('#btn-demo'); await p3.waitForTimeout(2500);
  await p3.evaluate(() => { const s = APP.P.sectores[0], c = Geo.centroide ? Geo.centroide(s.geom) : null; const pts = [{ n: 1, zona: 0, lat: -30.71, lon: -71.35, zonaHa: 1, valor: 1 }]; APP.P.muestreo = { [s.id]: [{ id: 'mx', sid: s.id, puntos: pts, k: 2, etiqueta: 'x', fecha: '2026-01-01', ver: true }] }; APP.irAlPunto(s.id, 'mx', 1); });
  await p3.waitForSelector('#nav-bg'); await p3.waitForFunction(() => /denegado/.test(document.querySelector('#nav-msg').textContent), null, { timeout: 15000 }); await p3.screenshot({ path: '/tmp/v29_m380_06_permiso_denegado.png' });
  assert(!errs.length, errs.join('\n')); console.log('OK sin errores de consola'); await b.close();
})().catch(e => { console.error('FALLO', e); process.exit(1); });
