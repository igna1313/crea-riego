// v2.28 · F6 avisos push: el resumen del servidor es el mismo «Esta semana» de la app; el mensaje FCM v1 es solo de datos (puro, sin red)
const assert = require('assert'), E = require('../js/engine.js'), S = require('../js/state.js'), AV = require('../js/aviso.js'), L = require('../scripts/avisos_lib.js');
const P = S.demo(), R = E.calcular(S.paraMotor(P)), hoy = R.semanas[10].inicio;
// finca guardada en partes de 700 kB como hace la app → se reconstruye igual
const s = JSON.stringify(P), partes = []; for (let i = 0; i < s.length; i += 700000) partes.push({ d: s.slice(i, i + 700000) });
assert(partes.length >= 1); const Q = L.proyectoDesdePartes(partes);
const a = L.aviso(Q, hoy), r = AV.resumen(P, R, hoy);
assert.strictEqual(a.cuerpo, AV.cuerpoNotif(P, r)); assert.strictEqual(a.clave, r.clave); assert.strictEqual(a.titulo, 'Water Budget · ' + P.finca.nombre); assert(/Semana S11/.test(a.cuerpo) && /m³/.test(a.cuerpo)); assert(/Total: /.test(a.texto));
// finca sin sectores: no se avisa
assert.strictEqual(L.aviso(S.proyectoVacio('Vacía'), hoy), null);
// mensaje FCM v1: solo datos, con el token, la finca y el enlace
const m = L.mensaje('tok123', a, 'finca-1'); assert.strictEqual(m.token, 'tok123'); assert(!m.notification, 'solo datos: el service worker arma la notificación');
assert.strictEqual(m.data.fid, 'finca-1'); assert(/#inicio$/.test(m.data.url)); assert.strictEqual(m.data.body, a.cuerpo); assert(Object.values(m.data).every(v => typeof v === 'string'), 'FCM exige datos de texto');
// miembros y tokens vencidos
assert(L.esMiembro({ miembros: { u1: 'lector' } }, 'u1') && !L.esMiembro({ miembros: { u1: 'lector' } }, 'u2') && !L.esMiembro(null, 'u1'));
assert(L.tokenMuerto('messaging/registration-token-not-registered') && !L.tokenMuerto('messaging/internal-error'));
// sin secreto el script termina sin error y sin red
const { spawnSync } = require('child_process'), env = Object.assign({}, process.env); delete env.FIREBASE_SERVICE_ACCOUNT;
const x = spawnSync('node', [__dirname + '/../scripts/avisos.js'], { env, encoding: 'utf8' }); assert.strictEqual(x.status, 0); assert(/Sin FIREBASE_SERVICE_ACCOUNT/.test(x.stdout));
console.log('avisos ok ·', a.cuerpo);
