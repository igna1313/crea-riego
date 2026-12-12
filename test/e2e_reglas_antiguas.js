// v2.31 · con las reglas ANTIGUAS de Firestore (sin subcolecciones) la finca se sigue guardando y cargando en el formato anterior, sin errores;
// al publicar las reglas nuevas, el siguiente guardado pasa solo al formato en piezas. Emulador + reglas cargadas por la API del emulador.
// Uso: (servidor estático en :8766) firebase emulators:exec --only auth,firestore --project demo-crea "node test/e2e_reglas_antiguas.js"
const { chromium } = require('playwright'), http = require('http'), fs = require('fs');
const PROJ = 'demo-crea', URL = 'http://localhost:8766/';
const CONFIG = `window.CREA_CONFIG = { firebase: { apiKey: 'demo-key', authDomain: '${PROJ}.firebaseapp.com', projectId: '${PROJ}' }, emulador: { auth: 'http://127.0.0.1:9099', host: '127.0.0.1', firestore: 8080 } };`;
function req(method, url, body, headers) { return new Promise((res, rej) => { const u = new (require('url').URL)(url); const r = http.request({ method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}) }, s => { let d = ''; s.on('data', c => d += c); s.on('end', () => res({ status: s.statusCode, body: d })); }); r.on('error', rej); if (body) r.write(typeof body === 'string' ? body : JSON.stringify(body)); r.end(); }); }
const FS = `http://127.0.0.1:8080/v1/projects/${PROJ}/databases/(default)/documents`, AUTH = { Authorization: 'Bearer owner' };
const listar = async ruta => (JSON.parse((await req('GET', `${FS}/${ruta}?pageSize=300`, null, AUTH)).body).documents || []);
const poner = async f => { const r = await req('PUT', `http://127.0.0.1:8080/emulator/v1/projects/${PROJ}:securityRules`, { rules: { files: [{ name: 'firestore.rules', content: fs.readFileSync(f, 'utf8') }] } }); if (r.status !== 200) throw new Error('No se pudieron cargar las reglas: ' + r.body); };
async function verificar(email) { for (let i = 0; i < 20; i++) { const r = JSON.parse((await req('GET', `http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/oobCodes`)).body); const c = (r.oobCodes || []).filter(x => x.email === email && x.requestType === 'VERIFY_EMAIL').pop(); if (c) { await req('GET', c.oobLink); return true; } await new Promise(z => setTimeout(z, 500)); } return false; }
let ok = 0, mal = 0; const check = (n, cond, det) => { if (cond) { ok++; console.log('  ✓', n); } else { mal++; console.log('  ✗', n, det !== undefined ? '→ ' + JSON.stringify(det).slice(0, 300) : ''); } };
(async () => {
  await req('DELETE', `http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`); await req('DELETE', `http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/accounts`);
  const px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch({ proxy: px ? { server: px, bypass: 'localhost,127.0.0.1' } : undefined });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, ignoreHTTPSErrors: true, bypassCSP: true, serviceWorkers: 'block' });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: CONFIG }));
  await ctx.route(/arcgisonline|openstreetmap|open-meteo|nominatim|earth-search|planetarycomputer/, r => r.abort());
  const abrir = async () => { const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const toasts = p => p.evaluate(() => (document.querySelector('#toasts') || {}).innerText || '');
  const estado = p => p.evaluate(() => (document.querySelector('#save-state') || {}).innerText || '');
  console.log('1. Reglas antiguas: finca de ejemplo con datos pesados');
  const p = await abrir(); await p.goto(URL); await p.waitForSelector('#lg-google', { timeout: 30000 });
  await p.fill('#lg-nombre', 'Ana Pérez'); await p.fill('#lg-email', 'ana@campo.cl'); await p.fill('#lg-pass', 'Riego2026seguro'); if (await p.$('#lg-acepto')) await p.check('#lg-acepto'); await p.click('#lg-form [data-m="crear"]');
  await p.waitForSelector('#av-ok', { timeout: 20000 }); await verificar('ana@campo.cl'); await p.click('#av-ok'); await p.waitForSelector('#shell', { state: 'visible', timeout: 20000 }); await p.waitForFunction(() => window.APP && APP.P, null, { timeout: 30000 });
  await poner(__dirname + '/datos/firestore_v20.rules'); // la cuenta ya existe; desde aquí rigen las reglas antiguas (las que hoy están publicadas)
  await p.evaluate(() => location.hash = 'perfil'); await p.waitForSelector('#b-demo2', { timeout: 15000 }); await p.click('#b-demo2'); await p.waitForTimeout(5000);
  const fid = await p.evaluate(() => APP.P.id);
  await p.evaluate(() => { const P = APP.P, sid = P.sectores[0].id; P.ndvi.mapas = { '2026-11-02': { epsg: 32719, res: 10, sids: [sid], pix: Array.from({ length: 8000 }, (_, i) => [300000 + i, 6600000, 0.5, 0, 0]), fuente: 'Sentinel-2' } }; P.fotos = { f1: 'data:image/jpeg;base64,' + 'A'.repeat(4000) }; APP.cambio(); });
  await p.waitForFunction(() => /nube/.test((document.querySelector('#save-state') || {}).innerText || ''), null, { timeout: 30000 }).catch(() => { });
  check('se guarda en la nube sin error', /nube/.test(await estado(p)), await estado(p));
  check('el usuario no ve ningún aviso de permisos', !/permiso|permission/i.test(await toasts(p)), await toasts(p));
  const partes = await listar(`fincas/${fid}/partes`), txt = partes.map(d => d.fields.d.stringValue).join('');
  check('formato anterior: todo en las partes del documento principal', txt.includes('"mapas"') && txt.includes('2026-11-02') && !txt.includes('"_ext"'), partes.length);
  check('no se escribió ninguna subcolección', (await listar(`fincas/${fid}/mapas`)).length === 0 && (await listar(`fincas/${fid}/fotos`)).length === 0);
  console.log('2. Se vuelve a abrir con los datos completos');
  const q = await abrir(); await q.goto(URL); await q.waitForFunction(() => window.APP && APP.P, null, { timeout: 40000 }); await q.waitForTimeout(1500);
  check('la finca abre con mapas y fotos (formato anterior)', await q.evaluate(() => Object.keys(APP.P.ndvi.mapas).length === 1 && Object.keys(APP.P.fotos).length === 1));
  await q.evaluate(() => { APP.P.oferta.acciones = 61; APP.cambio(); }); await q.waitForTimeout(6000);
  check('sigue guardando sin avisos', /nube/.test(await estado(q)) && !/permiso|permission/i.test(await toasts(q)), [await estado(q), await toasts(q)]);
  console.log('3. Se publican las reglas nuevas: el siguiente guardado pasa al formato en piezas');
  await poner(__dirname + '/../firestore.rules'); await q.evaluate(() => localStorage.removeItem('crea_sin_piezas'));
  await q.close(); await p.close();
  const r = await abrir(); await r.goto(URL); await r.waitForFunction(() => window.APP && APP.P, null, { timeout: 40000 }); await r.waitForTimeout(1500);
  await r.evaluate(() => { APP.P.oferta.acciones = 62; APP.cambio(); }); await r.waitForTimeout(8000);
  const partes2 = (await listar(`fincas/${fid}/partes`)).map(d => d.fields.d.stringValue).join('');
  check('el documento principal queda liviano (con índice de piezas)', partes2.includes('"_ext"') && !partes2.includes('"pix"'), partes2.length);
  check('los mapas y las fotos están en sus subcolecciones', (await listar(`fincas/${fid}/mapas`)).length > 0 && (await listar(`fincas/${fid}/fotos`)).length > 0);
  const s = await abrir(); await s.goto(URL); await s.waitForFunction(() => window.APP && APP.P, null, { timeout: 40000 }); await s.evaluate(() => location.hash = 'satelite');
  await s.waitForFunction(() => Object.keys(APP.P.ndvi.mapas || {}).length === 1 && Object.keys(APP.P.fotos || {}).length >= 0, null, { timeout: 20000 }).catch(() => { });
  check('al abrir Satélite los datos vuelven completos', await s.evaluate(() => Object.keys(APP.P.ndvi.mapas).length === 1 && APP.P.ndvi.mapas['2026-11-02'].pix.length === 8000));
  for (const pg of [r, s]) check('sin errores de página', pg.errs.length === 0, pg.errs);
  console.log(`\n${ok} correctas, ${mal} con problemas`); await b.close(); process.exit(mal ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
