// v2.25 · navegador (escritorio y 380 px): F2 pronóstico (con mock de Open-Meteo). Capturas /tmp/f1_<ancho>_*.png. Uso: node test/e2e_v225.js (servidor estático en :8769)
const assert = require('assert'), { abrir } = require('./lib_e2e224.js');
async function recorrido(ancho, alto) {
  const t = await abrir({ viewport: { width: ancho, height: alto } }), p = t.p, cap = n => p.screenshot({ path: `/tmp/f1_${ancho}_${n}.png`, fullPage: false });
  const hoy = new Date().toISOString().slice(0, 10), mas = k => new Date(Date.parse(hoy + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10);
  await p.route('**/api.open-meteo.com/v1/forecast**', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ daily: { time: Array.from({ length: 8 }, (_, k) => mas(k)), temperature_2m_max: Array(8).fill(24), temperature_2m_min: Array(8).fill(10), temperature_2m_mean: Array(8).fill(17), relative_humidity_2m_mean: Array(8).fill(55), shortwave_radiation_sum: Array(8).fill(22), wind_speed_10m_mean: Array(8).fill(2), precipitation_sum: [0, 0, 0, 22, 2, 0, 0, 0], et0_fao_evapotranspiration: [3.5, 3.5, 3.5, 2, 3, 3.5, 3.5, 3.5] } }) }));
  await t.demo();
  // F2 · pronóstico en el programa
  await p.evaluate(() => { const R = APP.R, hoy = new Date().toISOString().slice(0, 10); const i = R.semanas.findIndex(w => hoy >= w.inicio && hoy <= w.fin); APP.temp.sem = i < 0 ? APP.semanaHoy() : i; APP.ir('programa'); });
  await p.waitForSelector('#card-pronostico'); await p.waitForSelector('#card-pronostico [data-pr-fuente]', { timeout: 15000 });
  const enTemporada = await p.evaluate(() => { const hoy = new Date().toISOString().slice(0, 10), R = APP.R; return hoy >= R.semanas[0].inicio && hoy <= R.semanas[R.semanas.length - 1].fin; });
  await p.evaluate(() => document.querySelector('#card-pronostico').scrollIntoView()); await cap('f2_pronostico');
  assert(/Open-Meteo/.test(await p.textContent('[data-pr-fuente]')), 'indica la fuente'); assert(/descargado el/.test(await p.textContent('[data-pr-fuente]')), 'indica la fecha');
  if (enTemporada) {
    assert(await p.$('[data-pr-aviso]'), 'avisa de la lluvia'); assert(/postergar o reducir el riego/.test(await p.textContent('[data-pr-aviso]')));
    const antes = await p.evaluate(() => Object.keys(APP.P.programa.ajustes || {}).length);
    await p.click('[data-pr-aj]'); await p.waitForSelector('[data-pr-aplicado]'); await p.waitForTimeout(500);
    const desp = await p.evaluate(() => Object.keys(APP.P.programa.ajustes || {}).length); assert(desp > antes, 'el ajuste escribe el plan');
    await p.evaluate(() => document.querySelector('#card-pronostico').scrollIntoView()); await cap('f2_ajustado');
    await p.click('[data-pr-vol]'); await p.waitForSelector('[data-pr-aplicado]', { state: 'detached' }); assert.strictEqual(await p.evaluate(() => Object.keys(APP.P.programa.ajustes || {}).length), antes, 'volver al plan original');
  } else console.log('(hoy está fuera de la temporada de la finca de ejemplo: se omite el ajuste)');
  await t.cerrar(); return t.errs;
}
(async () => {
  let fallas = 0;
  for (const [w, h] of [[1280, 900], [380, 800]]) { const e = await recorrido(w, h); console.log(w, e.length ? e : 'sin errores'); if (e.length) fallas++; }
  process.exit(fallas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
