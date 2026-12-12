// Ayudas comunes de las pruebas de navegador v2.24 (servidor estático en :8769 por defecto)
const { chromium } = require('playwright');
async function abrir(o) {
  o = o || {}; const px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext(Object.assign({ viewport: o.viewport || { width: 1280, height: 900 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' }, o.ctx || {}));
  const p = await ctx.newPage(); const base = o.base || process.env.BASE_URL || 'http://localhost:8769/';
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load|tile|403|404|Content Security|firebase|gstatic|googleapis/i.test(m.text())) errs.push(m.text().slice(0, 220)); });
  const entrar = async () => {
    await p.goto(base); await p.waitForSelector('#lg-nombre, #lg-local, #btn-demo, #hdr-finca', { timeout: 30000 });
    if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'Prueba'); await p.click('.modal-bg button.primary'); }
    else if (await p.$('#lg-nombre')) { await p.fill('#lg-nombre', 'Prueba'); await p.click('#lg-localform button'); }
    await p.waitForSelector('#hdr-finca', { timeout: 30000 });
  };
  const demo = async () => { await entrar(); await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForFunction(() => APP.P && APP.P.sectores.length > 0); await p.waitForTimeout(500); };
  return { b, ctx, p, errs, entrar, demo, cerrar: () => b.close() };
}
module.exports = { abrir };
