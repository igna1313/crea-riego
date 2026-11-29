// Una finca manipulada (como la escribiría un editor malicioso) no debe ejecutar código al abrirse
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { errs.push('DIALOGO ' + d.message()); d.dismiss(); });
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto('http://localhost:8766/'); await p.waitForSelector('#lg-nombre'); await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(1200);
  await p.evaluate(async () => {
    const P = JSON.parse(JSON.stringify(APP.P)); const mal = '"><img src=x onerror=window.__xss=1>';
    P.sectores[0].id = 'x"><img src=x onerror=window.__xss=2>'; P.sectores[1].nombre = mal; P.finca.nombre = mal;
    P.registros = [{ id: 'r1"><img src=x onerror=window.__xss=3>', tipo: 'fitosanitario', fecha: '2026-11-01"><img src=x onerror=window.__xss=4>', sectores: [P.sectores[1].id], producto: mal, carencia: '<img src=x onerror=window.__xss=5>', nota: mal }];
    P.bitacora = [{ t: new Date().toISOString(), u: mal, s: mal, a: mal, uid: 'x', e: mal }];
    P.cem.capas = [{ id: 'c1"><img src=x onerror=window.__xss=6>', nombre: mal, unidad: mal, origen: 'puntos', puntos: APP.P.cem.puntos }];
    await APP.abrirProyecto(P, false);
  });
  for (const v of ['inicio', 'sectores', 'cuaderno', 'bitacora', 'suelo', 'perfil', 'programa', 'balance', 'campo']) { await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(1500); }
  console.log('XSS ejecutado:', await p.evaluate(() => window.__xss || 'no'), '· imgs inyectadas:', await p.evaluate(() => document.querySelectorAll('img[src="x"]').length));
  console.log('nombre mostrado:', await p.evaluate(() => document.querySelector('#hdr-finca').innerText));
  console.log('ERR', errs);
  await b.close();
})();
