// Prueba de punta a punta con el emulador de Firebase (cuentas, permisos, conflictos, administración)
const { chromium } = require('playwright');
const http = require('http');
const PROJ = 'demo-crea', URL = 'http://localhost:8766/';
const CONFIG = `window.CREA_CONFIG = { firebase: { apiKey: 'demo-key', authDomain: '${PROJ}.firebaseapp.com', projectId: '${PROJ}' }, emulador: { auth: 'http://127.0.0.1:9099', host: '127.0.0.1', firestore: 8080 } };`;
function req(method, url, body, headers) { return new Promise((res, rej) => { const u = new (require('url').URL)(url); const r = http.request({ method, hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}) }, s => { let d = ''; s.on('data', c => d += c); s.on('end', () => res({ status: s.statusCode, body: d })); }); r.on('error', rej); if (body) r.write(typeof body === 'string' ? body : JSON.stringify(body)); r.end(); }); }
const FS = `http://127.0.0.1:8080/v1/projects/${PROJ}/databases/(default)/documents`;
const leerFS = async ruta => JSON.parse((await req('GET', `${FS}/${ruta}`, null, { Authorization: 'Bearer owner' })).body);
async function verificar(email) { for (let i = 0; i < 20; i++) { const r = JSON.parse((await req('GET', `http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/oobCodes`)).body); const c = (r.oobCodes || []).filter(x => x.email === email && x.requestType === 'VERIFY_EMAIL').pop(); if (c) { await req('GET', c.oobLink); return true; } await new Promise(z => setTimeout(z, 500)); } return false; }
let ok = 0, mal = 0; const check = (n, cond, det) => { if (cond) { ok++; console.log('  ✓', n); } else { mal++; console.log('  ✗', n, det !== undefined ? '→ ' + JSON.stringify(det).slice(0, 300) : ''); } };
(async () => {
  await req('DELETE', `http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`);
  await req('DELETE', `http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/accounts`);
  const px = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch({ proxy: px ? { server: px, bypass: 'localhost,127.0.0.1' } : undefined });
  const nueva = async () => {
    const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, ignoreHTTPSErrors: true, bypassCSP: true });
    await ctx.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: CONFIG }));
    await ctx.route(/arcgisonline|openstreetmap|open-meteo|nominatim/, r => r.abort());
    const p = await ctx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/net::|Failed to load|ERR_/.test(m.text())) p.errs.push('CONSOLE ' + m.text().slice(0, 200)); });
    return p;
  };
  const texto = (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).innerText || '', sel);
  const estado = p => texto(p, '#save-state');

  console.log('1. Registro con correo y verificación');
  const ana = await nueva(); await ana.goto(URL); await ana.waitForSelector('#lg-google', { timeout: 30000 });
  await ana.fill('#lg-nombre', 'Ana Pérez'); await ana.fill('#lg-email', 'ana@campo.cl'); await ana.fill('#lg-pass', 'corta1');
  await ana.click('#lg-form [data-m="crear"]'); await ana.waitForTimeout(800);
  check('rechaza contraseña débil', /al menos 8/.test(await texto(ana, '#toasts')), await texto(ana, '#toasts'));
  await ana.fill('#lg-pass', 'Riego2026seguro'); await ana.click('#lg-form [data-m="crear"]');
  await ana.waitForSelector('#av-ok', { timeout: 20000 });
  check('pide verificar el correo', /Verifica tu correo/.test(await texto(ana, '#login')));
  await ana.click('#av-ok'); await ana.waitForTimeout(1500);
  check('sin verificar no deja pasar', await ana.$('#av-ok') !== null);
  check('se envió el correo de verificación', await verificar('ana@campo.cl'));
  await ana.click('#av-ok'); await ana.waitForSelector('#shell', { state: 'visible', timeout: 20000 }); await ana.waitForTimeout(2500);
  check('Ana entra como usuario N° 1', /N° 1/.test(await texto(ana, '#hdr-user')), await texto(ana, '#hdr-user'));
  const perfilAna = await leerFS('usuarios/' + (await ana.evaluate(() => APP.user.uid)));
  check('perfil creado en la nube con número 1', perfilAna.fields && perfilAna.fields.numero.integerValue === '1', perfilAna);

  console.log('2. Administración y finca en la nube');
  await ana.evaluate(() => location.hash = 'perfil'); await ana.waitForSelector('#b-admin', { timeout: 10000 });
  await ana.click('#b-admin'); await ana.waitForTimeout(1500);
  check('Ana es administradora (menú)', /Administración/.test(await texto(ana, '#nav')));
  await ana.click('#b-demo2'); await ana.waitForTimeout(6000);
  check('finca guardada en la nube', /nube/.test(await estado(ana)), await estado(ana));
  const fid = await ana.evaluate(() => APP.P.id);
  const fdoc = await leerFS('fincas/' + fid);
  check('finca con dueño y versión', fdoc.fields && fdoc.fields.rev && fdoc.fields.miembros, fdoc.error);
  await ana.evaluate(() => location.hash = 'perfil'); await ana.waitForSelector('#f-invitar', { timeout: 15000 });
  await ana.fill('#inv-email', 'beto@campo.cl'); await ana.selectOption('#inv-rol', 'lector'); await ana.click('#f-invitar button'); await ana.waitForTimeout(1500);
  check('invitación a Beto pendiente', /beto@campo.cl/.test(await texto(ana, '[data-out="compartir"]')));

  console.log('3. Beto entra con Google y acepta como lector');
  const beto = await nueva(); await beto.goto(URL); await beto.waitForSelector('#lg-google', { timeout: 30000 });
  const [pop] = await Promise.all([beto.waitForEvent('popup'), beto.click('#lg-google')]);
  await pop.waitForLoadState(); await pop.waitForTimeout(800);
  console.log('    (ventana Google del emulador:', (await pop.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 120), ')');
  await pop.getByText(/Add new account/i).first().click(); await pop.waitForTimeout(500);
  const inputs = await pop.evaluate(() => [...document.querySelectorAll('input')].map(i => i.id + ':' + i.type));
  console.log('    campos:', inputs.join(' '));
  await pop.fill('#email-input', 'beto@campo.cl'); await pop.fill('#display-name-input', 'Beto Rojas').catch(() => { });
  await pop.waitForTimeout(300);
  console.log('    antes de entrar:', (await pop.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 200));
  console.log('    texto:', (await pop.evaluate(() => document.body.innerText)).replace(/\s+/g, ' '));
  console.log('    clicables:', await pop.evaluate(() => [...document.querySelectorAll('[id]')].filter(e => /sign|submit|btn|button/i.test(e.id + e.className)).map(e => e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 30)).join(' | ')));
  console.log('    botones:', await pop.evaluate(() => [...document.querySelectorAll('button')].map(b => (b.id || '-') + ':' + b.innerText.trim() + (b.disabled ? '(off)' : '')).join(' | ')));
  console.log('    sign-in deshabilitado:', await pop.evaluate(() => document.querySelector('#sign-in').disabled), ' email:', await pop.inputValue('#email-input'));
  pop.on('console', m => console.log('    [popup]', m.type(), m.text().slice(0, 200)));
  pop.on('requestfailed', r => console.log('    [popup falla]', r.url().slice(0, 120), r.failure() && r.failure().errorText));
  pop.on('framenavigated', f => console.log('    [popup nav]', f.url().slice(0, 150)));
  await Promise.all([pop.waitForEvent('close', { timeout: 15000 }).catch(() => console.log('    (el popup no se cerró)')), pop.evaluate(() => document.querySelector('#sign-in').click())]);
  if (!(await beto.evaluate(() => !!firebase.auth().currentUser))) {
    console.log('    → usando credencial Google simulada del emulador');
    if (!pop.isClosed()) await pop.close();
    await beto.evaluate(() => firebase.auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(JSON.stringify({ sub: 'beto-google', email: 'beto@campo.cl', email_verified: true, name: 'Beto Rojas' }))));
  }
  await beto.waitForTimeout(3000);
  console.log('    popup cerrado:', pop.isClosed(), ' usuario:', await beto.evaluate(() => { const u = firebase.auth().currentUser; return u ? u.email + ' verif=' + u.emailVerified : null; }));
  try { await beto.waitForSelector('#shell', { state: 'visible', timeout: 20000 }); } catch (e) { console.log('    LOGIN BETO:', (await texto(beto, '#login')).replace(/\s+/g, ' ').slice(0, 300), '\n    ERR:', beto.errs.join(' | '), '\n    TOASTS:', await texto(beto, '#toasts')); throw e; }
  await beto.waitForTimeout(3000);
  check('Beto entra con Google como N° 2', /N° 2/.test(await texto(beto, '#hdr-user')), await texto(beto, '#hdr-user'));
  await beto.evaluate(() => location.hash = 'perfil'); await beto.waitForSelector('[data-acep]', { timeout: 15000 });
  await beto.click('[data-acep]'); await beto.waitForTimeout(4000);
  check('Beto abrió la finca de Ana', await beto.evaluate(f => APP.P.id === f, fid));
  check('Beto la ve en solo lectura', /solo lectura/i.test(await texto(beto, '#hdr-user')) && await beto.evaluate(() => document.body.classList.contains('solo-lectura')));
  const rev0 = (await leerFS('fincas/' + fid)).fields.rev.integerValue;
  await beto.evaluate(() => { APP.P.oferta.acciones = 99; APP.cambio(); }); await beto.waitForTimeout(4500);
  check('lector no guarda cambios', (await leerFS('fincas/' + fid)).fields.rev.integerValue === rev0 && /lectura/i.test(await estado(beto)), await estado(beto));
  await beto.evaluate(() => location.hash = 'cuaderno'); await beto.waitForTimeout(800);
  check('lector no ve "Nuevo registro"', !(await beto.$('#b-reg')));

  console.log('4. Permisos: Ana sube a Beto a editor; conflicto de edición');
  await ana.evaluate(() => location.hash = 'inicio'); await ana.waitForTimeout(500); await ana.evaluate(() => location.hash = 'perfil'); await ana.waitForSelector('[data-rolm]', { timeout: 15000 });
  await ana.selectOption('[data-rolm]', 'editor'); await ana.waitForTimeout(2000);
  await beto.reload(); await beto.waitForSelector('#shell', { state: 'visible', timeout: 20000 }); await beto.waitForTimeout(3500);
  console.log('    DEBUG miembros en nube:', JSON.stringify((await leerFS('fincas/' + fid)).fields.miembros), '\n    DEBUG Beto:', await beto.evaluate(async f => JSON.stringify({ rol: Auth.rol, pid: APP.P.id, esFid: APP.P.id === f, nombre: APP.P.finca.nombre, lista: await Auth.listar().catch(e => 'ERR ' + e.message), ultimo: await Auth.ultimo() }), fid), '\n    ERR beto:', beto.errs.join(' | '), '\n    ERR ana:', ana.errs.join(' | '));
  check('Beto ahora es editor', /editor/i.test(await texto(beto, '#hdr-user')) && !(await beto.evaluate(() => document.body.classList.contains('solo-lectura'))), await texto(beto, '#hdr-user'));
  await beto.evaluate(() => { APP.P.oferta.acciones = 41; APP.cambio(); }); await beto.waitForTimeout(5000);
  check('Beto (editor) guarda en la nube', /nube/.test(await estado(beto)), await estado(beto));
  await ana.evaluate(() => { APP.P.oferta.desmarque = 13; APP.cambio(); }); await ana.waitForTimeout(5000);
  check('Ana recibe aviso de conflicto', /Otra persona modificó/.test(await texto(ana, '.modal')), await texto(ana, '.modal'));
  await ana.click('.modal [data-v="recargar"]'); await ana.waitForTimeout(3000);
  check('Ana recarga y ve el cambio de Beto', await ana.evaluate(() => APP.P.oferta.acciones) === 41);

  console.log('5. Bitácora en la nube');
  const bit = JSON.parse((await req('GET', `${FS}/fincas/${fid}/bitacora?pageSize=100`, null, { Authorization: 'Bearer owner' })).body);
  const textos = (bit.documents || []).map(d => d.fields.u.stringValue + ': ' + d.fields.a.stringValue);
  check('bitácora en la nube registra a Beto', textos.some(t => /Beto/.test(t) && /acciones/.test(t)), textos.slice(0, 5));
  check('bitácora registra la invitación', textos.some(t => /Invitó a beto/.test(t)), textos.slice(0, 8));

  console.log('5b. Cuenta Google crea contraseña y entra con correo');
  await beto.evaluate(() => location.hash = 'inicio'); await beto.waitForTimeout(400); await beto.evaluate(() => location.hash = 'perfil'); await beto.waitForSelector('#b-agregar-clave', { timeout: 15000 });
  await beto.click('#b-agregar-clave'); await beto.waitForSelector('#ck-nueva');
  await beto.fill('#ck-nueva', 'abc'); await beto.fill('#ck-rep', 'abc'); await beto.click('.modal .btn.primary'); await beto.waitForTimeout(300);
  check('rechaza contraseña débil al crearla', /8 caracteres/.test(await texto(beto, '#ck-err')), await texto(beto, '#ck-err'));
  await beto.fill('#ck-nueva', 'Beto2026riego'); await beto.fill('#ck-rep', 'Beto2026riego'); await beto.click('.modal .btn.primary'); await beto.waitForTimeout(2500);
  check('contraseña creada para cuenta Google', /Contraseña creada/.test(await texto(beto, '#toasts')) && !!(await beto.$('#b-cambiar-clave')), await texto(beto, '#toasts'));
  await beto.evaluate(() => APP.salir()); await beto.waitForSelector('#lg-email', { timeout: 15000 });
  await beto.fill('#lg-email', 'beto@campo.cl'); await beto.fill('#lg-pass', 'Beto2026riego'); await beto.click('#lg-form [data-m="entrar"]');
  await beto.waitForSelector('#shell', { state: 'visible', timeout: 20000 }); await beto.waitForTimeout(3000);
  check('Beto entra con correo y contraseña (mismo N° 2)', /N° 2/.test(await texto(beto, '#hdr-user')), await texto(beto, '#hdr-user'));
  check('vuelve a su última finca (la de Ana)', await beto.evaluate(f => APP.P.id === f, fid));
  await beto.evaluate(() => location.hash = 'inicio'); await beto.waitForTimeout(400); await beto.evaluate(() => location.hash = 'perfil'); await beto.waitForSelector('#b-cambiar-clave', { timeout: 15000 });
  await beto.click('#b-cambiar-clave'); await beto.waitForSelector('#ck-actual');
  await beto.fill('#ck-actual', 'equivocada1'); await beto.fill('#ck-nueva', 'Nueva2026clave'); await beto.fill('#ck-rep', 'Nueva2026clave'); await beto.click('.modal .btn.primary'); await beto.waitForFunction(() => document.querySelector('#toasts').innerText.length > 0, null, { timeout: 8000 }).catch(() => { });
  console.log('    DEBUG modal:', (await texto(beto, '.modal')).slice(0, 200), '| toasts:', await texto(beto, '#toasts'), '| errs:', beto.errs.join(' '));
  check('cambiar contraseña exige la actual correcta', /incorrect/i.test(await texto(beto, '#toasts')), await texto(beto, '#toasts'));

  console.log('6. Administración: errores, bloqueo y cupo');
  await beto.evaluate(() => Auth.logError({ msg: 'Error de prueba e2e', v: APP.VERSION, vista: 'agua' })); await beto.waitForTimeout(1200);
  await ana.evaluate(() => location.hash = 'admin'); await ana.waitForSelector('#adm-tab', { timeout: 15000 });
  const adm = await texto(ana, '#view');
  check('panel muestra 2 usuarios', /Usuarios registrados\s*2/.test(adm), adm.slice(0, 300));
  check('panel muestra el error de Beto', /Error de prueba e2e/.test(adm));
  check('panel no muestra contenido de fincas', !/acciones|Sector 1/.test(adm));
  await ana.click('[data-bloq]'); await ana.waitForSelector('.modal'); await ana.click('.modal .btn.primary, .modal .btn.danger'); await ana.waitForTimeout(1500);
  await beto.reload(); await beto.waitForTimeout(5000);
  check('Beto bloqueado no entra', /bloqueada/.test(await texto(beto, '#login')), await texto(beto, '#login'));
  await ana.evaluate(() => location.hash = 'inicio'); await ana.waitForTimeout(500); await ana.evaluate(() => location.hash = 'admin'); await ana.waitForSelector('#cfg-max', { timeout: 15000 });
  await ana.fill('#cfg-max', '2'); await ana.click('#b-cfg'); await ana.waitForTimeout(1500);
  const carla = await nueva(); await carla.goto(URL); await carla.waitForSelector('#lg-google', { timeout: 30000 });
  await carla.fill('#lg-nombre', 'Carla'); await carla.fill('#lg-email', 'carla@campo.cl'); await carla.fill('#lg-pass', 'Clave2026carla'); await carla.click('#lg-form [data-m="crear"]');
  await carla.waitForSelector('#av-ok', { timeout: 20000 }); await verificar('carla@campo.cl'); await carla.click('#av-ok'); await carla.waitForTimeout(3000);
  check('Carla queda fuera del cupo', /cupo/.test(await texto(carla, '#login')), await texto(carla, '#login'));

  console.log('7. Contraseña para cuenta Google');
  await beto.evaluate(() => 0);
  for (const [n, p] of [['Ana', ana], ['Beto', beto], ['Carla', carla]]) check(`sin errores en la página de ${n}`, !p.errs.length, p.errs);
  console.log(`\n${ok} correctas, ${mal} con problemas`);
  await b.close(); process.exit(mal ? 1 : 0);
})().catch(e => { console.error('FALLÓ', e); process.exit(2); });
