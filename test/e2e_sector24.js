// Prueba de extremo a extremo v2.4 con Sentinel-2 REAL (necesita red y un servidor en :8766): nubes por sector, cálculo, zonas de temporada,
// evolución, diferencia, muestreo y exportaciones. Capturas en /home/claude/v24_*.png
const { chromium } = require('playwright'), fs = require('fs');
(async () => {
  const URL = 'http://localhost:8766/', px = process.env.HTTPS_PROXY || process.env.https_proxy, T = {}, t0 = () => Date.now();
  const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 950 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre'); await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(1000);
  console.log('version', await p.evaluate(() => APP.VERSION));
  await p.evaluate(() => location.hash = 'campo'); await p.waitForSelector('.leaflet-container'); await p.waitForTimeout(2500);
  const sid = await p.evaluate(() => APP.P.sectores[3].id);
  let t = t0(); await p.evaluate(id => APP.abrirSector(id), sid); await p.waitForSelector('#sp-bg'); await p.waitForTimeout(500);
  // nubes por sector en segundo plano
  await p.waitForFunction(() => { const S = APP.spS(); return S && S.escenas && S.escenas.length && !S.escaneo && !document.querySelector('#sp-fechas').innerText.includes('leyendo nubes'); }, null, { timeout: 120000 }); T.nubesSCL_ms = t0() - t;
  const filas = await p.evaluate(() => [...document.querySelectorAll('.sp-tbl tbody tr')].map(tr => tr.innerText.replace(/\s+/g, ' ').trim()));
  console.log('escenas', filas.length, 'primeras:', filas.slice(0, 6)); T.escenas = filas.length;
  console.log('cache SCL', await p.evaluate(() => Object.keys(APP.temp.nubesSec).length), 'sugerida', await p.evaluate(() => (document.querySelector('.chip.verde.sm[title^="Más reciente"]') || {}).parentElement?.innerText));
  await p.screenshot({ path: '/home/claude/v24_01_fechas_nubes.png' });
  // ordenar y filtrar
  await p.selectOption('[data-sp-o]', 'nubes'); await p.waitForTimeout(300); const ord = await p.evaluate(() => [...document.querySelectorAll('.sp-tbl tbody tr')].slice(0, 4).map(tr => tr.innerText.replace(/\s+/g, ' ')));
  await p.check('[data-sp-desp]'); await p.waitForTimeout(300); const nDesp = await p.evaluate(() => document.querySelectorAll('.sp-tbl tbody tr').length);
  console.log('orden por nubes:', ord, '· solo despejadas:', nDesp, 'de', filas.length);
  await p.uncheck('[data-sp-desp]'); await p.selectOption('[data-sp-o]', 'fecha');
  // calcular 3 fechas despejadas (< 10 % en el sector)
  const fechas = await p.evaluate(() => { const S = APP.spS(), s = APP.spSector(); return S.escenas.filter(e => { const v = (APP.temp.nubesSec || {})[`${s.id}|${e.id}|${APP.opcionesCalc().dilatar}`]; return v != null && v < 10 && e.cubre !== false; }).map(e => e.fecha).slice(0, 4); });
  console.log('fechas despejadas a calcular', fechas);
  for (const f of fechas) { t = t0(); await p.click(`[data-sp-calc="${f}"]`); await p.waitForFunction(fe => !document.querySelector('[data-sp-calc="' + fe + '"]') && !APP.spS().calculando, f, { timeout: 150000 }); T['calc_' + f] = t0() - t; await p.waitForTimeout(1200); }
  console.log('tiempos', JSON.stringify(T));
  console.log('maps', await p.evaluate(() => Object.keys(APP.P.ndvi.mapas)), 'margen', await p.evaluate(() => Object.values(APP.P.ndvi.mapas).map(m => [m.margenPedido, JSON.stringify(m.margen), m.dilat])));
  await p.waitForTimeout(1500); await p.screenshot({ path: '/home/claude/v24_02_zonas_fecha.png' });
  console.log('cabecera', await p.innerText('.sp-h')); console.log('tabla zonas', (await p.innerText('#sp-res .tbl')).replace(/\n/g, ' | ').slice(0, 700));
  console.log('nota riego', (await p.innerText('#sp-res')).split('\n').filter(l => /Semana|Sin lámina/.test(l)).join(' / ').slice(0, 400));
  // temporada
  const nT = await p.evaluate(() => document.querySelectorAll('[data-zt]:checked').length); console.log('fechas marcadas temporada', nT);
  await p.evaluate(() => { const d = document.querySelector('.sp-sec'); d.open = true; }); t = t0();
  await p.click('#sp-ztb'); await p.waitForFunction(() => APP.spS().zmodo === 'temporada' && !document.querySelector('#sp-ztb')?.disabled || (APP.P.ndvi.zonasTemporada || {})[APP.spS().sid], null, { timeout: 120000 }); await p.waitForTimeout(3000); T.temporada_ms = t0() - t;
  console.log('zonasTemporada', JSON.stringify(await p.evaluate(() => { const z = APP.P.ndvi.zonasTemporada[APP.spS().sid]; return z && { k: z.k, sil: z.silueta, n: z.n, fechas: z.fechas, scores: z.silScores.map(q => q.k + ':' + q.s + (q.ok ? '' : 'x')).join(' ') }; })));
  await p.screenshot({ path: '/home/claude/v24_03_temporada.png' }); await p.evaluate(() => document.querySelector('#sp-extra').scrollIntoView()); await p.waitForTimeout(500); await p.screenshot({ path: '/home/claude/v24_04_extra.png' });
  console.log('evolución svg', await p.evaluate(() => !!document.querySelector('#sp-evo svg')), (await p.innerText('#sp-res .tbl')).replace(/\n/g, ' | ').slice(0, 500));
  // diferencia
  await p.click('[data-sp="m:dif"]'); await p.waitForTimeout(2500); console.log('dif:', (await p.innerText('#sp-ley')).replace(/\n/g, ' '), '|', (await p.innerText('#sp-res')).split('\n').find(l => /bajó/.test(l)));
  await p.evaluate(() => document.querySelector('.sp-b').scrollTo(0, 0)); await p.screenshot({ path: '/home/claude/v24_05_diferencia.png' });
  // volver a zonas (fecha) y muestreo
  await p.click('[data-sp="m:zonas"]'); await p.waitForTimeout(1500);
  await p.evaluate(() => { document.querySelectorAll('.sp-sec').forEach(d => d.open = true); }); await p.fill('#sp-pm-box [data-pm="n"]', '7'); await p.dispatchEvent('#sp-pm-box [data-pm="n"]', 'change'); await p.click('#sp-pm-box [data-pm="gen"]'); await p.waitForSelector('#sp-pm-box [data-pmx="gpx"]'); await p.waitForTimeout(1500);
  console.log('puntos', await p.evaluate(() => ((APP.P.muestreo[APP.spSector().id] || [{ puntos: [] }])[0].puntos).map(q => q.n + ':Z' + (q.zona + 1) + ':' + q.valor.toFixed(3)).join(' ')));
  await p.evaluate(() => document.querySelector('.sp-b').scrollTo(0, 0)); await p.screenshot({ path: '/home/claude/v24_06_puntos.png' });
  const bajar = async (sel, nombre) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(sel)]); const path = '/home/claude/v24_' + d.suggestedFilename(); await d.saveAs(path); console.log('descarga', d.suggestedFilename(), fs.statSync(path).size, 'bytes'); return path; };
  await bajar('#sp-pm-box [data-pmx="csv"]'); await bajar('#sp-pm-box [data-pmx="gpx"]');
  try { await bajar('#sp-pm-box [data-pmx="xlsx"]'); } catch (e) { console.log('xlsx', e.message.slice(0, 80)); }
  const gj = await bajar('[data-ex="geojson"]'); const J = JSON.parse(fs.readFileSync(gj, 'utf8')); console.log('GeoJSON válido (JSON) features', J.features.length, JSON.stringify(J.features.map(f => f.properties)).slice(0, 400));
  await bajar('[data-ex="kml"]'); await bajar('[data-ex="shp"]'); t = t0(); await bajar('[data-ex="png"]'); T.png_ms = t0() - t;
  console.log('tiempos', JSON.stringify(T)); console.log('ERR', JSON.stringify(errs)); await b.close();
})().catch(e => { console.error('FALLO', e); process.exit(1); });
