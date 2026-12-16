/* Water Budget · v2.28 · F6 · Avisos push con la app cerrada (preparado).
 * Firebase Cloud Messaging en el cliente: permiso explícito del navegador, token guardado en el perfil (usuarios/{uid}.push) junto con las fincas suscritas,
 * y el service worker (sw.js) muestra la notificación aunque la app esté cerrada. El envío semanal lo hace .github/workflows/avisos.yml (scripts/avisos.js).
 * Requiere la clave pública VAPID en config.js (vapidKey): sin ella, el botón explica cómo obtenerla. */
(function (root) {
  'use strict';
  const A = root.APP; if (!A) return;
  const { $, $$, esc, ico, toast, modal } = A;
  const vapid = () => { const k = root.CREA_CONFIG && root.CREA_CONFIG.vapidKey; return typeof k === 'string' && k.length > 40 ? k : null; };
  const soporta = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in root;
  let estado = { cargado: false, push: null };

  async function leer() { try { estado.push = await Auth.leerPush(); } catch (e) { estado.push = null; } estado.cargado = true; }
  const suscrita = () => !!(estado.push && estado.push.token && (estado.push.fincas || []).includes(A.P.id));

  function explicarVapid() {
    return modal({ titulo: 'Falta un paso para activar los avisos con la app cerrada', html: `<p>Los avisos push necesitan una clave pública (VAPID) del proyecto de Firebase. La genera quien administra la plataforma una sola vez:</p>
      <ol class="small"><li>Entra a la <a href="https://console.firebase.google.com" target="_blank" rel="noopener">consola de Firebase</a> → tu proyecto → ⚙ <b>Configuración del proyecto</b> → pestaña <b>Cloud Messaging</b>.</li>
      <li>En <b>Certificados push web</b> pulsa <b>Generar par de claves</b> y copia la clave pública.</li><li>Pégala en <code>config.js</code>, en <code>vapidKey: "…"</code>, y publica el cambio.</li>
      <li>Para que lleguen los avisos cada lunes, crea en GitHub el secreto <code>FIREBASE_SERVICE_ACCOUNT</code> (ver README, «Avisos push»).</li></ol><p class="muted small">Mientras tanto puedes usar el aviso semanal de Inicio, que funciona al abrir la app.</p>`, botones: [{ txt: 'Entendido', v: 'ok', cls: 'primary' }] });
  }
  async function activar() {
    if (!vapid()) return explicarVapid();
    if (!soporta()) return toast('Este navegador no permite avisos con la app cerrada. En iPhone, instala la app en la pantalla de inicio primero.', 'error');
    if (!A.user || !A.user.nube) return toast('Inicia sesión con tu cuenta para recibir avisos con la app cerrada.', 'error');
    if (Notification.permission === 'denied') return toast('Las notificaciones están bloqueadas: actívalas en los ajustes del sitio (candado junto a la dirección).', 'error');
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') return toast('No se activaron los avisos (no diste permiso).');
    try {
      const msg = await Auth.cargarMensajeria(), reg = await navigator.serviceWorker.getRegistration();
      if (!reg) throw new Error('El service worker aún no está listo: recarga la página e inténtalo de nuevo.');
      const token = await msg.getToken({ vapidKey: vapid(), serviceWorkerRegistration: reg });
      if (!token) throw new Error('No se obtuvo el token de avisos.');
      const fincas = new Set((estado.push && estado.push.token === token ? estado.push.fincas : []) || []); fincas.add(A.P.id);
      estado.push = await Auth.guardarPush(token, [...fincas]); toast('Avisos con la app cerrada activados para esta finca');
    } catch (e) { console.error(e); toast('No se pudo activar: ' + (e.message || e), 'error'); }
    pintar();
  }
  async function desactivar() {
    try {
      const f = new Set((estado.push && estado.push.fincas) || []); f.delete(A.P.id);
      if (f.size && estado.push) estado.push = await Auth.guardarPush(estado.push.token, [...f]);
      else { await Auth.quitarPush(); estado.push = null; try { (await Auth.cargarMensajeria()).deleteToken(); } catch (e) { /* ya no había token */ } }
      toast('Avisos con la app cerrada desactivados para esta finca');
    } catch (e) { toast('No se pudo desactivar: ' + (e.message || e), 'error'); }
    pintar();
  }
  function cardHtml() {
    if (!A.P) return '';
    const on = suscrita(), v = vapid();
    const msg = !v ? 'Aún no está habilitado por el administrador (falta la clave VAPID). Toca el botón para ver el paso.' : !soporta() ? 'Este navegador no permite avisos con la app cerrada.' : !(A.user && A.user.nube) ? 'Inicia sesión con tu cuenta para activarlos.' : on ? 'Activados: cada lunes recibirás el resumen «Esta semana» de esta finca aunque la app esté cerrada.' : 'Recibe cada lunes el resumen «Esta semana» de esta finca aunque la app esté cerrada. Te pediremos permiso al activarlos.';
    return `<section class="card" id="card-push"><div class="card-h"><h3>Avisos con la app cerrada</h3></div><p class="small" data-push-msg>${esc(msg)}</p>
      <div class="row wrap">${on ? `<button class="btn sm" type="button" data-push="off">Desactivar para esta finca</button>` : `<button class="btn sm primary" type="button" data-push="on">${ico('ok')} Activar avisos con la app cerrada</button>`}</div>
      <p class="muted small">Se guarda en tu perfil el identificador de este navegador (no tu contraseña). Puedes desactivarlos cuando quieras.</p></section>`;
  }
  function pintar() {
    const v = $('#view'); if (!v || A.vista !== 'inicio') return;
    const viejo = v.querySelector('#card-push'), h = cardHtml();
    if (viejo) viejo.outerHTML = h; else { const av = v.querySelector('#card-aviso'); if (av) av.insertAdjacentHTML('afterend', h); else { const hero = v.querySelector('.hero'); if (hero) hero.insertAdjacentHTML('afterend', h); } }
    const c = v.querySelector('#card-push'); if (!c) return;
    const on = c.querySelector('[data-push=on]'), off = c.querySelector('[data-push=off]');
    if (on) on.onclick = activar; if (off) off.onclick = desactivar;
  }
  A.avisosPush = { activar, desactivar, pintar };
  const vi = A.vistas.inicio;
  if (vi && !vi._push228) {
    vi._push228 = true; const r0 = vi.render;
    vi.render = function (el) {
      const out = r0.apply(this, arguments);
      try { if (A.P && A.P.sectores.length) { pintar(); if (!estado.cargado && A.user && A.user.nube) leer().then(pintar); } } catch (e) { console.warn('push', e); }
      return out;
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
