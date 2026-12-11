// v2.14: puntos de muestreo en la zona de mayor área (grilla sintética sobre el sector del ejemplo) y fenología (GDD). Capturas /tmp/v214_*.png
const assert = require('assert'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 950 }, ignoreHTTPSErrors: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(2500);
  assert.strictEqual(await p.evaluate(() => APP.VERSION), '2.14.0');
  await p.evaluate(() => { location.hash = 'campo'; }); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(1500);
  // grilla sintética 10 m sobre el centro del sector 3: tres zonas, la mayor con una mancha grande y una isla
  const r = await p.evaluate(async () => {
    const s = APP.P.sectores[3]; await Geo.ensureProj4(); const c = Geo.centroide(s.geom), epsg = Geo.epsgUTM(c[0], c[1]), pr = Geo.projector(epsg), [x0, y0] = pr.fwd(c[0], c[1]);
    const res = 10, W = 40, H = 24, pix = [], vals = [], lab = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let z = null, v = 0; if (i < 10) { z = 0; v = 0.4; } else if (i < 32) { z = 1; v = 0.6 + ((i * 7 + j * 3) % 5) * 0.01; } else if (i < 38 && j < 5) { z = 1; v = 0.6; } else if (i >= 12 && i < 30 && j >= 18) { z = 2; v = 0.8; } if (z == null) continue; pix.push([x0 + (i - W / 2) * res + res / 2, y0 + (j - H / 2) * res + res / 2, 0]); vals.push(v); lab.push(z); }
    const zonas = [0, 1, 2].map(z => ({ c: z, areaHa: lab.filter(l => l === z).length * 0.01, media: [0.4, 0.6, 0.8][z] }));
    const cap = { pix, vals, res, epsg, D: { nombre: 'NDVI' }, colorMedia: m => m < 0.5 ? '#d73027' : m < 0.7 ? '#fee08b' : '#1a9850' };
    const ctx = { sid: s.id, nombre: s.nombre, cap, zs: { lab, zonas: [zonas] }, si: 0, tipo: 'fecha', etiqueta: 'NDVI · 2026-12-01', fecha: '2026-12-01', onPintar: () => {} };
    const set = await APP.generarMuestreo(ctx, { modo: 'mayor', n: 6, sepM: 20 }); APP.guardarMuestreo(s.id, set);
    const d = document.createElement('div'); d.id = 'pm-test'; d.style.cssText = 'background:#fff;padding:12px;position:relative;z-index:9999'; document.querySelector('#view').prepend(d); APP.muestreoUI(d, ctx, s);
    const set2 = await APP.generarMuestreo(ctx, { modo: 'total', n: 6, sepM: 20 });
    return { zonas: set.puntos.map(q => q.zona), info: set.info, linea: APP.lineaZonaMayor(set), total: set2.puntos.map(q => q.zona), lat: set.puntos[0].lat, lon: set.puntos[0].lon };
  });
  console.log(JSON.stringify(r)); assert(r.zonas.length === 6 && r.zonas.every(z => z === 1), 'todos en la zona mayor'); assert(new Set(r.total).size >= 2, 'el modo repartir sigue disponible');
  const txt = await p.innerText('#pm-test'); assert(/Zona de mayor área: Z2 · \d/.test(txt) && /% del sector/.test(txt) && /mancha usada/.test(txt) && /Repartir por todas las zonas/.test(txt), txt.slice(0, 600));
  await p.evaluate(() => { const s = APP.P.sectores[3], set = APP.muestreoSets(s.id)[0]; Geo.map.setView([set.puntos[0].lat, set.puntos[0].lon], 17); }); await p.waitForTimeout(1500);
  await p.screenshot({ path: '/tmp/v214_muestreo_zona_mayor.png' });
  await p.locator('#pm-test').screenshot({ path: '/tmp/v214_muestreo_tabla.png' });
  // fenología / GDD
  await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForTimeout(2500);
  const h = await p.evaluate(() => { const e = [...document.querySelectorAll('#view .card, #view details, #view h3')].find(x => /Tiempo térmico/.test(x.textContent)); if (e) { e.scrollIntoView(); return true; } return false; });
  await p.waitForTimeout(800); await p.screenshot({ path: '/tmp/v214_fenologia.png' }); console.log('fenologia visible', h);
  assert(!errs.length, errs.join('\n')); console.log('OK sin errores de consola'); await b.close();
})().catch(e => { console.error('FALLO', e); process.exit(1); });
