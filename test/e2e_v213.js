// v2.13: recorre las vistas nuevas con la finca de ejemplo, importa sondas tipo DropControl y hace el inventario de controles.
// Uso: URL=http://localhost:8769/ TAG=despues node test/e2e_v213.js   (TAG=antes sobre v2.12.0 para el inventario)
const fs = require('fs'), assert = require('assert'), { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8769/', TAG = process.env.TAG || 'despues', NUEVA = TAG !== 'antes', SS = '/tmp/v213_';
(async () => {
  const px = process.env.HTTPS_PROXY || process.env.https_proxy, b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {}), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 950 }, ignoreHTTPSErrors: true, acceptDownloads: true }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Failed to load resource|tile|403|404/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 300)); });
  await p.goto(URL); await p.waitForSelector('#lg-nombre, #lg-local, #btn-demo');
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n', 'X'); await p.click('.modal-bg button.primary'); } else if (await p.$('#lg-localform')) { await p.fill('#lg-nombre', 'X'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#btn-demo'); await p.click('#btn-demo'); await p.waitForTimeout(1500);
  const ir = async v => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(2200); };
  const inv = () => p.evaluate(() => [...document.querySelectorAll('#view button, #view a[href], #view input, #view select, #view textarea, #view summary')].map(e => { const da = [...e.attributes].filter(a => /^(data-|id$|type$)/.test(a.name) && a.name !== 'data-i').map(a => a.name + (a.name === 'id' || a.name === 'type' ? '=' + a.value : '')).sort().join(','), t = (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60); return e.tagName.toLowerCase() + '|' + da + '|' + t + (e.tagName === 'A' ? '|' + e.getAttribute('href') : ''); }).sort());
  const el = async (sel, nombre) => { const h = await p.$(sel); if (h) { await h.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await h.screenshot({ path: SS + nombre + '.png' }); } else if (NUEVA) throw new Error('falta ' + sel); };
  // inventario de todas las vistas (antes = después en las no tocadas; en las tocadas el "antes" debe estar contenido)
  const VISTAS = ['inicio', 'sectores', 'agrupar', 'programa', 'balance', 'historico', 'cuaderno', 'bitacora', 'ayuda', 'perfil', 'clima', 'sondas', 'agua', 'demanda'];
  for (const v of VISTAS) { await ir(v); fs.writeFileSync(`/tmp/inv213_${TAG}_${v}.json`, JSON.stringify(await inv(), null, 1)); }
  if (!NUEVA) { console.log('inventario antes listo'); await b.close(); return; }

  // 1) Clima: fuente exacta
  await ir('clima'); await p.evaluate(() => { const P = APP.P; P.clima.estacionAuto = 'LCAR'; APP.vistas.clima.render(document.querySelector('#view')); APP.enlazar(document.querySelector('#view')); }); await p.waitForTimeout(2500);
  await el('#v213-clima', '1_clima_fuente'); const txt = await p.textContent('#v213-clima'); assert.ok(/LCAR/.test(txt) && /ceazamet\.cl/.test(txt) && /UTC-4/.test(txt)); const href = await p.getAttribute('#v213-clima a[href*="mod_estacion"]', 'href'); assert.ok(/e_cod=LCAR/.test(href));
  // 2) Demanda: métodos
  await ir('demanda');
  for (const [k, n] of [['tabla', '2a_tabulado'], ['iaf', '2b_iaf'], ['ndvi', '2c_ndvi'], ['fi', '2d_fi']]) {
    if (k === 'iaf') await p.selectOption('#m213-sec', { index: 9 }); if (k === 'ndvi') await p.selectOption('#m213-sec', { index: 0 }); if (k === 'fi') await p.selectOption('#m213-sec', { index: 8 });
    await p.click(`[name=m213-tab][value=${k}]`, { force: true }).catch(async () => { await p.evaluate(k => { const r = document.querySelector(`[name=m213-tab][value=${k}]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, k); }); await p.waitForTimeout(500);
    if (k === 'iaf') { // ingresar una medición 4 × 5
      const vals = [[60, 62, 64, 66, 68], [70, 72, 74, 76, 78], [58, 60, 62, 64, 66], [66, 68, 70, 72, 74]];
      for (let a = 0; a < 4; a++) for (let c = 0; c < 5; c++) await p.fill(`[data-pl="${a}"][data-br="${c}"]`, String(vals[a][c]).replace('.', ','));
      await p.fill('#m213-iaf-f', '2026-12-05'); const prev = await p.textContent('#m213-iaf-prev'); assert.ok(/LBP medio/.test(prev) && /20/.test(prev), prev);
      const n0 = await p.evaluate(() => APP.P.sectores[9].iafMediciones.length); await p.click('#m213-iaf-ok'); await p.waitForTimeout(800);
      assert.strictEqual(await p.evaluate(() => APP.P.sectores[9].iafMediciones.length), n0 + 1, 'medición guardada'); assert.ok(/05-12-2026/.test(await p.textContent('#m213-body')));
    }
    await el('#m213', n);
  }
  // 3) Agua escasa: oferta baja para que se apaguen sectores
  const sem = await p.evaluate(() => APP.semanaHoy()); await p.selectOption('[data-ap=periodo]', 'semana'); await p.waitForTimeout(600); await p.fill('[data-ap=ofertaManual]', '900'); await p.dispatchEvent('[data-ap=ofertaManual]', 'change'); await p.waitForTimeout(800);
  const apag = await p.evaluate(() => APP.temp.plan213.resumen); console.log('apagar:', JSON.stringify(apag)); assert.ok(apag.nApagados + apag.nDef > 0);
  await el('#v213-apagar', '3_agua_escasa');
  // 5) Agua disponible
  await ir('agua'); await p.click('[data-t213-add=comunicados]'); await p.waitForTimeout(300); await p.fill('[data-t213="comunicados.0.prorrata"]', '60'); await p.dispatchEvent('[data-t213="comunicados.0.prorrata"]', 'change'); await p.waitForTimeout(500);
  await p.click('[data-t213-add=facturas]'); await p.fill('[data-t213="facturas.0.monto"]', '150000'); await p.dispatchEvent('[data-t213="facturas.0.monto"]', 'change'); await p.fill('[data-t213="facturas.0.m3"]', '1000'); await p.dispatchEvent('[data-t213="facturas.0.m3"]', 'change'); await p.waitForTimeout(800);
  await el('#v213-oferta', '5_oferta'); assert.ok(/150/.test(await p.textContent('#v213-of-out')));
  // 4) Sondas: importar el CSV del repo y uno sintético de 10 min
  const sint = ['Fecha;Hora;Sensor 10 cm (%);Sensor 20 cm (%);Sensor 30 cm (%);Sensor 40 cm (%);Sensor 50 cm (%);Sensor 60 cm (%);Sensor 70 cm (%);Sensor 80 cm (%)']; let tot = 22; const f2 = n => String(n).padStart(2, '0');
  for (let d = 0; d < 40; d++) for (let h = 0; h < 144; h++) { const dt = new Date(Date.UTC(2026, 0, 1 + d, 0, h * 10)); tot -= 0.45 / 144 * (dt.getUTCHours() > 6 && dt.getUTCHours() < 20 ? 1.6 : 0.4); if (d % 3 === 0 && h === 130) tot += 3.2; if (d === 25 && h === 40) tot += 5; if (tot > 29) tot -= (tot - 29) * 0.3; const v = [1.15, 1.1, 1.05, 1, 0.95, 0.9, 0.85, 0.8].map((w, i) => (tot * w - i * 0.8).toFixed(2).replace('.', ',')); sint.push(`${f2(dt.getUTCDate())}-${f2(dt.getUTCMonth() + 1)}-${dt.getUTCFullYear()};${f2(dt.getUTCHours())}:${f2(dt.getUTCMinutes())};${v.join(';')}`); }
  fs.writeFileSync('/tmp/dc_sintetico.csv', sint.join('\n'));
  await ir('sondas'); const nS0 = await p.evaluate(() => APP.P.sondas.length);
  for (const f of ['/tmp/cr8/plantillas/sonda_dropcontrol.csv', '/tmp/dc_sintetico.csv']) {
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#b-son')]); await fc.setFiles(f); await p.waitForSelector('.modal-b [data-k="fecha"]'); await p.click('.modal-f button.primary'); await p.waitForTimeout(2500);
  }
  const sd = await p.evaluate(() => APP.P.sondas.map(s => [s.nombre, s.lecturas.length, (s.lecturas[0].p || []).length])); console.log('sondas:', JSON.stringify(sd)); assert.strictEqual(sd.length, nS0 + 2); assert.ok(sd[nS0][2] === 6 && sd[nS0 + 1][2] === 8);
  await el('[data-dc="0"]', '4a_sonda_demo'); await el('[data-dc="1"]', '4b_sonda_repo'); await el('[data-dc="2"]', '4c_sonda_sintetica_todo');
  await p.click('[data-dc-r="2"] label:has-text("Semana")'); await p.waitForTimeout(600); await p.click('[data-dc-u="2"] label:has-text("%")'); await p.waitForTimeout(600); await el('[data-dc="2"]', '4d_sonda_sintetica_semana_pct'); await el('#dc-cmp', '4e_varias_sondas');
  const ev = await p.evaluate(() => APP.sonda213.analisis(APP.P.sondas[2])); console.log('sintética: eventos', ev.evs.length, 'líneas', JSON.stringify(ev.sug), 'Kcs', ev.kcs.filter(k => k.ok).map(k => +k.kcs.toFixed(2)).join(','));
  assert.ok(ev.evs.length >= 12);
  // inventario: nada de lo anterior desapareció
  console.log('errores de consola:', errs.length ? '\n' + errs.join('\n') : 'ninguno'); assert.strictEqual(errs.length, 0); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
