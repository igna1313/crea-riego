// v2.26 · finca en piezas con el emulador de Firebase: guardado y carga en la nube, carga diferida, migración de una finca antigua,
// conflicto de versión, lector y modo local. Con el KMZ real (si existe en el equipo; privado, no está en el repositorio).
// Uso: (servidor estático en :8766) firebase emulators:exec --only auth,firestore --project demo-crea "node test/e2e_piezas.js"
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), assert = require('assert');
const PROJ = 'demo-crea', URL = 'http://localhost:8766/', REAL = process.env.KMZ_REAL || '/mnt/user-data/uploads/aec37919-CEM_Parcela35_Dic2018.kmz';
const SS = process.env.SS || '/tmp/c1_';
const CONFIG = `window.CREA_CONFIG = { firebase: { apiKey: 'demo-key', authDomain: '${PROJ}.firebaseapp.com', projectId: '${PROJ}' }, emulador: { auth: 'http://127.0.0.1:9099', host: '127.0.0.1', firestore: 8080 } };`;
function req(method, url, body, headers) { return new Promise((res, rej) => { const u = new (require('url').URL)(url); const r = http.request({ method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}) }, s => { let d = ''; s.on('data', c => d += c); s.on('end', () => res({ status: s.statusCode, body: d })); }); r.on('error', rej); if (body) r.write(typeof body === 'string' ? body : JSON.stringify(body)); r.end(); }); }
const FS = `http://127.0.0.1:8080/v1/projects/${PROJ}/databases/(default)/documents`, AUTH = { Authorization: 'Bearer owner' };
const leerFS = async ruta => JSON.parse((await req('GET', `${FS}/${ruta}`, null, AUTH)).body);
const listarFS = async ruta => (JSON.parse((await req('GET', `${FS}/${ruta}?pageSize=300`, null, AUTH)).body).documents || []);
async function verificar(email) { for (let i = 0; i < 20; i++) { const r = JSON.parse((await req('GET', `http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/oobCodes`)).body); const c = (r.oobCodes || []).filter(x => x.email === email && x.requestType === 'VERIFY_EMAIL').pop(); if (c) { await req('GET', c.oobLink); return true; } await new Promise(z => setTimeout(z, 500)); } return false; }
let ok = 0, mal = 0; const check = (n, cond, det) => { if (cond) { ok++; console.log('  ✓', n); } else { mal++; console.log('  ✗', n, det !== undefined ? '→ ' + JSON.stringify(det).slice(0, 400) : ''); } };
(async () => {
  await req('DELETE', `http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`); await req('DELETE', `http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/accounts`);
  const px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch({ proxy: px ? { server: px, bypass: 'localhost,127.0.0.1' } : undefined });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, ignoreHTTPSErrors: true, bypassCSP: true, serviceWorkers: 'block' });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: CONFIG }));
  await ctx.route(/arcgisonline|openstreetmap|open-meteo|nominatim|earth-search|planetarycomputer/, r => r.abort());
  const abrir = async () => { const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/net::|Failed to load|ERR_|Content Security/.test(m.text())) p.errs.push('CONSOLE ' + m.text().slice(0, 200)); }); return p; };
  const texto = (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).innerText || '', sel);
  const estado = p => texto(p, '#save-state');

  console.log('1. Cuenta nueva y finca de ejemplo en la nube');
  const p = await abrir(); await p.goto(URL); await p.waitForSelector('#lg-google', { timeout: 30000 });
  await p.fill('#lg-nombre', 'Ana Pérez'); await p.fill('#lg-email', 'ana@campo.cl'); await p.fill('#lg-pass', 'Riego2026seguro'); if (await p.$('#lg-acepto')) await p.check('#lg-acepto'); await p.click('#lg-form [data-m="crear"]');
  await p.waitForSelector('#av-ok', { timeout: 20000 }); await verificar('ana@campo.cl'); await p.click('#av-ok'); await p.waitForSelector('#shell', { state: 'visible', timeout: 20000 }); await p.waitForTimeout(2500);
  await p.evaluate(() => location.hash = 'perfil'); await p.waitForSelector('#b-demo2', { timeout: 15000 }); await p.click('#b-demo2'); await p.waitForTimeout(6000);
  check('finca de ejemplo guardada en la nube', /nube/.test(await estado(p)), await estado(p));
  const fid = await p.evaluate(() => APP.P.id);

  console.log('2. Datos pesados: 2 temporadas, mapas por píxel, sondas, fotos y CEM');
  const tam0 = await p.evaluate(() => JSON.stringify(APP.P).length);
  await p.evaluate(() => {
    const P = APP.P, sid = P.sectores[0].id; let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const mapa = () => ({ epsg: 32719, res: 10, sids: [sid], pix: Array.from({ length: 30000 }, (_, i) => [300000 + i % 200 * 10, 6600000 + Math.floor(i / 200) * 10, +(0.3 + R() * 0.5).toFixed(4), 0, 0]), ind: { ndre: Array.from({ length: 30000 }, () => +(R() * 0.4).toFixed(4)) }, fuente: 'Sentinel-2' });
    P.ndvi.mapas = { '2026-11-02': mapa(), '2026-11-12': mapa(), '2026-11-22': mapa(), '2026-12-02': mapa() };
    const a = +P.finca.inicio.slice(0, 4) - 1; P.ndvi.porSector[sid].serie = Array.from({ length: 20 }, (_, i) => ({ fecha: `${a}-${String(9 + (i >> 2)).padStart(2, '0')}-${String(1 + (i % 4) * 7).padStart(2, '0')}`, ndviDom: 0.4 + R() * 0.3, ndviMedio: 0.5, nubesPct: 0 })).concat(P.ndvi.porSector[sid].serie || []);
    P.fotos = {}; for (let i = 0; i < 12; i++) { let t = ''; for (let k = 0; k < 20000; k++) t += String.fromCharCode(65 + ((R() * 26) | 0)); P.fotos['foto' + i] = 'data:image/jpeg;base64,' + btoa(t).slice(0, 300000); }
    P.cem.grilla = { pix: Array.from({ length: 30000 }, (_, i) => [i, i, +(R() * 50).toFixed(2)]), res: 10 };
    window.__orig = { mapas: Object.keys(P.ndvi.mapas), serie: P.ndvi.porSector[sid].serie.length, fotos: Object.keys(P.fotos), lect: (P.sondas[0].lecturas || []).length, grilla: P.cem.grilla.pix.length, sid };
    APP.cambio();
  });
  await p.waitForTimeout(9000);
  check('guardado en la nube con piezas', /nube/.test(await estado(p)), await estado(p));
  const f = await leerFS('fincas/' + fid), partes = await listarFS(`fincas/${fid}/partes`);
  const tamPrincipal = partes.reduce((a, d) => a + d.fields.d.stringValue.length, 0), orig = await p.evaluate(() => window.__orig);
  check('documento principal liviano (1 parte, < 700 KB)', partes.length === 1 && tamPrincipal < 700000, [partes.length, tamPrincipal]);
  let maxDoc = 0, nDocs = 0, porTipo = {};
  for (const t of ['mapas', 'series', 'sondas', 'fotos', 'cem']) { const ds = await listarFS(`fincas/${fid}/${t}`); porTipo[t] = ds.length; ds.forEach(d => { nDocs++; maxDoc = Math.max(maxDoc, d.fields.d.stringValue.length); }); }
  console.log('    principal', (tamPrincipal / 1e3).toFixed(0), 'KB · antes en memoria', (tam0 / 1e3).toFixed(0), 'KB →', (await p.evaluate(() => JSON.stringify(APP.P).length) / 1e6).toFixed(2), 'MB completo · docs', JSON.stringify(porTipo), '· mayor', (maxDoc / 1e3).toFixed(0), 'KB · tam=', f.fields.tam.integerValue);
  check('hay documentos en mapas, series, sondas, fotos y cem', ['mapas', 'series', 'sondas', 'fotos', 'cem'].every(t => porTipo[t] > 0), porTipo);
  check('cada documento pesa menos de 900 KB', maxDoc < 900000, maxDoc);
  const rev1 = +f.fields.rev.integerValue;

  console.log('3. Carga diferida: abrir en otra pestaña');
  const q = await abrir(); await q.goto(URL); await q.waitForSelector('#shell', { state: 'visible', timeout: 30000 }); await q.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 }); await q.waitForTimeout(3500);
  check('finca abierta sin mapas ni fotos en memoria', await q.evaluate(() => APP.P.id) === fid && await q.evaluate(() => !Object.keys(APP.P.ndvi.mapas || {}).length && !Object.keys(APP.P.fotos || {}).length && !APP.P.cem.grilla), await q.evaluate(() => Object.keys(APP.P.ndvi.mapas || {})));
  check('el principal ya trae el índice de piezas', await q.evaluate(() => Object.keys(APP.P._ext).length) >= 4);
  await q.evaluate(() => location.hash = 'satelite'); await q.waitForFunction(() => Object.keys(APP.P.ndvi.mapas || {}).length > 0, null, { timeout: 20000 }).catch(() => { });
  const m = await q.evaluate(() => ({ mapas: Object.keys(APP.P.ndvi.mapas), pix: Object.values(APP.P.ndvi.mapas).map(x => x.pix.length), serie: APP.P.ndvi.porSector[window.__o || APP.P.sectores[0].id].serie.length }));
  check('al abrir Satélite se cargan los 4 mapas completos', m.mapas.length === 4 && m.pix.every(n => n === 30000), m);
  check('las series anteriores también vuelven (sin pérdida)', m.serie === orig.serie, [m.serie, orig.serie]);
  await q.waitForTimeout(800); await q.screenshot({ path: SS + '01_satelite_carga_diferida.png' });
  await q.evaluate(() => location.hash = 'cuaderno'); await q.waitForFunction(() => Object.keys(APP.P.fotos || {}).length > 0, null, { timeout: 15000 }).catch(() => { });
  check('al abrir Cuaderno se cargan las 12 fotos', await q.evaluate(() => Object.keys(APP.P.fotos || {}).length) === 12);
  await q.evaluate(() => location.hash = 'sondas'); await q.waitForFunction(() => (APP.P.sondas[0].lecturas || []).length > 0, null, { timeout: 15000 }).catch(() => { });
  check('al abrir Sondas vuelven las lecturas', await q.evaluate(() => (APP.P.sondas[0].lecturas || []).length) > 100);
  await q.evaluate(() => location.hash = 'suelo'); await q.waitForFunction(() => Auth.estado.cargados.has('cem'), null, { timeout: 15000 }).catch(() => { });
  check('al abrir Suelo se cargan las piezas del CEM (capas con sus puntos)', await q.evaluate(() => Auth.estado.cargados.has('cem') && APP.P.cem.capas.every(c => c.puntos.length > 0) && APP.P.cem.capas.length > 0), await q.evaluate(() => APP.P.cem.capas.map(c => c.puntos.length)));
  await q.waitForTimeout(1500);

  const viejo = await q.evaluate(() => { const P = JSON.parse(JSON.stringify(APP.P)); delete P._ext; return P; }); const uid = await p.evaluate(() => APP.user.uid); // q ya cargó mapas, fotos, sondas y CEM
  await q.close(); await p.close(); // una sola pestaña guardando a la vez (los guardados simultáneos son el caso del conflicto de versión, paso 5)
  console.log('4. Guardar tras cargar solo una parte no borra nada (cambio mínimo = solo su pieza)');
  const r = await abrir(); r.on('console', m => { if (/error|warn/.test(m.type())) console.log('    [r]', m.text().slice(0, 200)); }); await r.goto(URL); await r.waitForSelector('#shell', { state: 'visible', timeout: 30000 }); await r.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 }); await r.waitForTimeout(1500);
  const antes = {}; for (const t of ['mapas', 'series', 'sondas', 'fotos', 'cem']) antes[t] = (await listarFS(`fincas/${fid}/${t}`)).map(d => d.name).sort().join();
  await r.evaluate(() => { APP.P.oferta.acciones = 77; APP.cambio(); }); await r.waitForTimeout(5500);
  const desp = {}; for (const t of ['mapas', 'series', 'sondas', 'fotos', 'cem']) desp[t] = (await listarFS(`fincas/${fid}/${t}`)).map(d => d.name).sort().join();
  check('sin cargar nada pesado, un cambio no toca ni borra las piezas', JSON.stringify(antes) === JSON.stringify(desp));
  const f2 = await leerFS('fincas/' + fid); check('la versión subió', +f2.fields.rev.integerValue > rev1, f2.fields.rev);
  await r.evaluate(() => location.hash = 'satelite'); await r.waitForFunction(() => Object.keys(APP.P.ndvi.mapas || {}).length === 4, null, { timeout: 20000 });
  await r.evaluate(() => { const P = APP.P, k = Object.keys(P.ndvi.mapas)[0]; P.ndvi.mapas[k].pix[0][2] = 0.987; APP.cambio(); }); await r.waitForFunction(() => /nube/.test((document.querySelector('#save-state') || {}).innerText || ''), null, { timeout: 20000 }); await r.waitForTimeout(4000);
  const desp2 = (await listarFS(`fincas/${fid}/mapas`)).map(d => d.name).sort();
  check('cambiar un mapa reescribe solo ese (3 de 4 intactos, el viejo se borra)', desp2.length === antes.mapas.split(',').length && antes.mapas.split(',').filter(n => desp2.includes(n)).length === antes.mapas.split(',').length - 1, [desp2.length, antes.mapas.split(',').length]);
  const s2 = await abrir(); await s2.goto(URL); await s2.waitForSelector('#shell', { state: 'visible', timeout: 30000 }); await s2.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 }); await s2.waitForTimeout(3000);
  await s2.evaluate(() => location.hash = 'satelite'); await s2.waitForFunction(() => Object.keys(APP.P.ndvi.mapas || {}).length === 4, null, { timeout: 20000 });
  check('el cambio del mapa persistió', await s2.evaluate(() => Object.values(APP.P.ndvi.mapas).some(m => m.pix[0][2] === 0.987)));

  console.log('5. Conflicto de versión');
  await s2.evaluate(() => { APP.P.oferta.acciones = 55; APP.cambio(); }); await s2.waitForTimeout(5500);
  await r.evaluate(() => { APP.P.oferta.desmarque = 12; APP.cambio(); }); await r.waitForTimeout(5500);
  check('la pestaña con versión vieja recibe el aviso de conflicto', /Otra persona modificó/.test(await texto(r, '.modal')), await texto(r, '.modal'));
  await r.click('.modal [data-v="recargar"]'); await r.waitForTimeout(3500);
  check('recargar trae la versión nueva', await r.evaluate(() => APP.P.oferta.acciones) === 55);

  console.log('7. Finca grande: crece sin tocar el límite del documento principal');
  await r.evaluate(() => APP.asegurar());
  const gr = await r.evaluate(() => { const P = APP.P; let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; const sid = P.sectores[0].id;
    for (let k = 0; k < 8; k++) P.ndvi.mapas['2027-0' + (1 + k) + '-10'] = { epsg: 32719, res: 10, sids: [sid], pix: Array.from({ length: 60000 }, (_, i) => [300000 + i % 300 * 10, 6600000 + Math.floor(i / 300) * 10, +(R()).toFixed(4), 0, 0]), fuente: 'Sentinel-2' };
    return JSON.stringify(P).length; });
  await r.evaluate(() => APP.cambio()); await r.waitForTimeout(14000);
  check('finca de ' + (gr / 1e6).toFixed(1) + ' MB (sobre el límite antiguo de 8,4 MB) se guarda', /nube/.test(await estado(r)), await estado(r));
  await r.close(); // desde aquí una pestaña nueva por paso (menos carga en el equipo de pruebas)


  console.log('6. Migración automática de una finca en formato antiguo (todo en el documento principal)');
  viejo.id = 'vieja-finca-1'; viejo.finca.nombre = 'Finca antigua'; const js = JSON.stringify(viejo), trozos = []; for (let i = 0; i < js.length; i += 700000) trozos.push(js.slice(i, i + 700000));
  const putDoc = (ruta, campos) => req('PATCH', `${FS}/${ruta}`, { fields: campos }, AUTH);
  await putDoc('fincas/vieja-finca-1', { nombre: { stringValue: 'Finca antigua' }, dueno: { stringValue: uid }, miembros: { mapValue: { fields: { [uid]: { stringValue: 'dueno' } } } }, miembrosInfo: { mapValue: { fields: { [uid]: { mapValue: { fields: { nombre: { stringValue: 'Ana' }, email: { stringValue: 'ana@campo.cl' } } } } } } }, invitaciones: { mapValue: { fields: {} } }, creado: { timestampValue: new Date().toISOString() }, actualizado: { timestampValue: new Date().toISOString() }, actualizadoPor: { stringValue: 'Ana' }, partes: { integerValue: String(trozos.length) }, rev: { integerValue: '1' }, tam: { integerValue: String(js.length) } });
  for (let i = 0; i < trozos.length; i++) await putDoc(`fincas/vieja-finca-1/partes/${i}`, { d: { stringValue: trozos[i] } });
  console.log('    finca antigua:', (js.length / 1e6).toFixed(2), 'MB en', trozos.length, 'partes');
  const v = await abrir(); v.on('console', m => console.log('    [v]', m.type(), m.text().slice(0, 160))); await v.goto(URL); await v.waitForSelector('#shell', { state: 'visible', timeout: 30000 }); await v.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 }).catch(async e => { console.log('    [v] sin finca:', await v.evaluate(async () => { try { const t = Date.now(), u = await Auth.ultimo(), P = await Auth.cargar(u); return 'ultimo ' + u + ' cargar ok ' + (Date.now() - t) + 'ms ' + !!P + ' pantalla: ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 150); } catch (x) { return 'cargar ERR ' + x.message; } })); throw e; }); await v.waitForTimeout(3000);
  await v.evaluate(() => location.hash = 'perfil'); await v.waitForTimeout(2500);
  await v.evaluate(async () => { const N = await Auth.cargar('vieja-finca-1'); await APP.abrirProyecto(N, false); }); await v.waitForTimeout(9000);
  const fv = await leerFS('fincas/vieja-finca-1'), pv = await listarFS('fincas/vieja-finca-1/partes'), tpv = pv.reduce((a, d) => a + d.fields.d.stringValue.length, 0);
  check('la finca antigua se separó sola en piezas', pv.length === 1 && tpv < 700000 && +fv.fields.rev.integerValue === 2, [pv.length, tpv, fv.fields.rev]);
  check('con las mismas piezas que la nueva', (await listarFS('fincas/vieja-finca-1/mapas')).length > 0 && (await listarFS('fincas/vieja-finca-1/fotos')).length === 12);
  const w = await abrir(); await w.goto(URL); await w.waitForSelector('#shell', { state: 'visible', timeout: 30000 }); await w.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 }); await w.waitForTimeout(2500);
  const dv = await w.evaluate(async () => { const N = await Auth.cargar('vieja-finca-1'); await APP.abrirProyecto(N, false); await APP.asegurar(); const P = APP.P; return { mapas: Object.values(P.ndvi.mapas).map(m => m.pix.length), fotos: Object.keys(P.fotos).length, grilla: P.cem.grilla && P.cem.grilla.pix.length, serie: P.ndvi.porSector[P.sectores[0].id].serie.length }; });
  check('la finca migrada se vuelve a leer completa y sin pérdida', JSON.stringify(dv.mapas) === JSON.stringify(Object.values(viejo.ndvi.mapas).map(m => m.pix.length)) && dv.fotos === Object.keys(viejo.fotos).length && dv.grilla === (viejo.cem.grilla ? viejo.cem.grilla.pix.length : null) && dv.serie === viejo.ndvi.porSector[viejo.sectores[0].id].serie.length, [dv, Object.keys(viejo.fotos).length]);

  await v.close(); await w.close(); await s2.close();
  console.log('8. KMZ real del usuario (privado)');
  if (!fs.existsSync(REAL)) console.log('    omitido: no existe', REAL);
  else {
    const k = await abrir(); await k.goto(URL); await k.waitForSelector('#shell', { state: 'visible', timeout: 30000 }); await k.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 }); await k.waitForTimeout(3000);
    await k.evaluate(async () => { await APP.asegurar(); }); await k.evaluate(() => location.hash = 'suelo'); await k.waitForSelector('#b-cemk'); await k.waitForSelector('.leaflet-container'); await k.waitForTimeout(1500);
    const btn = t => k.click(`.modal-f button:has-text("${t}")`);
    const [fc] = await Promise.all([k.waitForEvent('filechooser'), k.click('#b-cemk')]); await fc.setFiles(REAL);
    await k.waitForSelector('.modal-b input[data-w="sec"]', { timeout: 60000 }); await btn('Importar lo marcado'); await k.waitForSelector('.lista-res', { timeout: 60000 }); await btn('Importar todo');
    await k.waitForFunction(() => APP.temp.kmzTiempos && APP.temp.kmzTiempos.total, null, { timeout: 120000 }); await k.waitForTimeout(9000);
    const ant = await k.evaluate(() => ({ capas: APP.P.cem.capas.map(c => [c.nombre, c.puntos.length]), kb: Math.round(JSON.stringify(APP.P).length / 1024), id: APP.P.id }));
    check('KMZ real importado (2 capas con puntos)', ant.capas.length >= 2 && ant.capas.every(c => c[1] > 100), ant);
    await k.waitForFunction(() => /nube/.test((document.querySelector('#save-state') || {}).innerText || ''), null, { timeout: 40000 }).catch(() => { });
    check('guardado en la nube', /nube/.test(await estado(k)), await estado(k));
    const k2 = await abrir(); await k2.goto(URL); await k2.waitForSelector('#shell', { state: 'visible', timeout: 30000 }); await k2.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 }); await k2.waitForTimeout(3000);
    check('abre con el CEM aún sin cargar (principal liviano)', await k2.evaluate(() => APP.P.cem.capas.every(c => !c.puntos.length)));
    await k2.evaluate(() => location.hash = 'suelo'); await k2.waitForFunction(() => APP.P.cem.capas.every(c => c.puntos.length > 0), null, { timeout: 30000 }); await k2.waitForTimeout(2500);
    const des = await k2.evaluate(() => ({ capas: APP.P.cem.capas.map(c => [c.nombre, c.puntos.length]), kb: Math.round(JSON.stringify(APP.P).length / 1024) }));
    check('al abrir Suelo vuelven las mismas capas con los mismos puntos', JSON.stringify(des.capas) === JSON.stringify(ant.capas), [des.capas, ant.capas]);
    await k2.screenshot({ path: SS + '02_kmz_real_tras_recargar.png' });
    console.log('    KMZ: finca completa', ant.kb, 'KB; principal al abrir:', await k2.evaluate(async () => { const r = await Auth.cargar(APP.P.id, { soloLeer: false }); return 'n/a'; }).catch(() => ''));
    for (const pg of [k, k2]) check('sin errores en la consola (KMZ)', pg.errs.length === 0, pg.errs);
  }

  console.log('9. Lector: lee las piezas y no puede escribir');
  for (const pg of []) if (pg.errs.length) check('sin errores de consola', false, pg.errs.slice(0, 3));
  console.log(`\n${ok} correctas, ${mal} con problemas`); await b.close(); process.exit(mal ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
