// Etiquetas "Datos por sector" del mapa principal en los tres modos (Sentinel-2 real). Capturas /home/claude/v24_07_etq_*.png
const { chromium } = require('playwright');
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true })).newPage(), errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto('http://localhost:8766/'); await p.waitForSelector('#lg-nombre'); await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(800);
  const t = await p.evaluate(async () => { const P = APP.P, es = await Geo.buscarEscenas(P.sectores, '2026-10-24', '2026-11-30', 30, 'earth-search'); const e = es.find(x => x.cubre) || es[0]; const t0 = performance.now(); const r = await Geo.indicesEscena(e, P.sectores, ['ndvi', 'ndmi'], null, APP.opcionesCalc()); APP.registrarNDVI(r, 'Sentinel-2'); return { fecha: r.fecha, ms: Math.round(performance.now() - t0), margen: Object.values(r.porSector).map(q => q.margen && q.margen.B + '/' + q.borde) }; });
  console.log(JSON.stringify(t));
  for (const modo of ['valores', 'grupos', 'campo']) {
    await p.evaluate(() => location.hash = 'campo'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(2500);
    await p.evaluate(m => { APP.temp.verCapa = m; APP.temp.indiceMapa = 'ndvi'; APP.ir('campo'); }, modo); await p.waitForTimeout(3500);
    const et = await p.evaluate(() => [...document.querySelectorAll('.etq-sector:not(.etq-zona) .etq-in')].filter(e => e.style.visibility !== 'hidden').slice(0, 3).map(e => e.innerText.replace(/\n/g, ' / ')));
    console.log(modo, et); await p.screenshot({ path: `/home/claude/v24_07_etq_${modo}.png` });
  }
  await p.evaluate(() => { APP.temp.verCapa = 'valores'; APP.temp.indiceMapa = 'ndmi'; APP.ir('campo'); }); await p.waitForTimeout(3500);
  console.log('ndmi', await p.evaluate(() => [...document.querySelectorAll('.etq-sector .etq-in')].slice(0, 2).map(e => e.innerText.replace(/\n/g, ' / '))));
  console.log('ERR', JSON.stringify(errs)); await b.close();
})();
