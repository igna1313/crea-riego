/* Water Budget · Cuentas (Google / correo con Firebase), fincas compartidas con permisos, bitácora en la nube y errores */
(function (root) {
  'use strict';
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const ROLES = ['dueno', 'editor', 'lector', 'regador'];
  const CHUNK = 700000, MAX_PARTES = 12;
  /** Versión vigente de la Política de privacidad y los Términos de uso (privacidad.html y terminos.html). Si cambia, todos deben aceptar de nuevo. */
  const TERMINOS_VERSION = '2026-12', ACEPTA_KEY = 'crea_acepta';
  let fb = null, user = null, db = null, perfil = null, config = null;
  const Alm = root.Almacen;
  const estado = { rol: 'dueno', rev: null, fid: null, pendBit: [], cargados: new Set(Alm.TIPOS), cargando: {}, P: null, migrar: false, limpiar: null, sinPiezasHasta: (() => { try { return +root.localStorage.getItem('crea_sin_piezas') || 0; } catch (e) { return 0; } })() };
  const cuenta = (r, w) => { if (root.Uso && root.Uso.sumar) root.Uso.sumar(r, w); };

  /* ---------- IndexedDB local (modo sin cuenta y copia de respaldo sin conexión) ---------- */
  const IDB = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((res, rej) => {
        try {
          const r = indexedDB.open('crea-riego', 2);
          r.onupgradeneeded = () => { const d = r.result; ['proyectos', 'meta', 'ext'].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }); }; // 'ext': piezas pesadas de las fincas (v2.26)
          r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => rej(r.error);
        } catch (e) { rej(e); }
      });
    },
    async op(store, mode, fn) { const d = await this.open(); return new Promise((res, rej) => { const tx = d.transaction(store, mode); const st = tx.objectStore(store); const rq = fn(st); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); }); },
    get(store, k) { return this.op(store, 'readonly', s => s.get(k)); },
    put(store, k, v) { return this.op(store, 'readwrite', s => s.put(v, k)); },
    del(store, k) { return this.op(store, 'readwrite', s => s.delete(k)); },
    keys(store) { return this.op(store, 'readonly', s => s.getAllKeys()); }
  };
  const mem = { proyectos: new Map(), meta: new Map(), ext: new Map() };
  async function lget(st, k) { try { return await IDB.get(st, k); } catch (e) { return mem[st].get(k); } }
  async function lput(st, k, v) { try { await IDB.put(st, k, v); } catch (e) { mem[st].set(k, v); } }
  async function ldel(st, k) { try { await IDB.del(st, k); } catch (e) { mem[st].delete(k); } }
  async function lkeys(st) { try { return await IDB.keys(st); } catch (e) { return [...mem[st].keys()]; } }

  /* ---------- Firebase ---------- */
  function configurado() { const c = root.CREA_CONFIG && root.CREA_CONFIG.firebase; return !!(c && c.apiKey && !/PEGAR|TU_/.test(c.apiKey)); }
  /**
   * App Check (reCAPTCHA v3 o Enterprise): solo se activa si config.js trae appCheckSiteKey; con null no hace nada.
   * Modo debug (para probar sin reCAPTCHA y en localhost): appCheckDebug: true en config.js, o ?appcheck-debug=1 en la dirección,
   * o localStorage.crea_appcheck_debug = '1'. El token de depuración se imprime en la consola del navegador (hay que registrarlo en App Check).
   * Si algo falla, la aplicación sigue funcionando (mientras la consola de Firebase no esté en «Aplicar»).
   */
  async function activarAppCheck() {
    const c = root.CREA_CONFIG || {}, clave = c.appCheckSiteKey;
    if (!clave || /PEGAR|TU_/.test(String(clave))) return false;
    const emu = c.emulador && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (emu) return false;   // el emulador no usa App Check
    try {
      let debug = !!c.appCheckDebug; try { debug = debug || /[?&]appcheck-debug=1\b/.test(location.search) || localStorage.getItem('crea_appcheck_debug') === '1'; } catch (e) { }
      if (debug) { const tok = (() => { try { return localStorage.getItem('crea_appcheck_debug_token'); } catch (e) { return null; } })(); root.FIREBASE_APPCHECK_DEBUG_TOKEN = tok || true; }
      await IO.loadScript(FB + 'firebase-app-check-compat.js');
      const prov = c.appCheckProveedor === 'enterprise' ? new fb.appCheck.ReCaptchaEnterpriseProvider(clave) : new fb.appCheck.ReCaptchaV3Provider(clave);
      fb.appCheck().activate(prov, true);
      estado.appCheck = debug ? 'debug' : (c.appCheckProveedor === 'enterprise' ? 'enterprise' : 'v3');
      return true;
    } catch (e) { console.warn('App Check no se pudo activar:', e && e.message); estado.appCheck = 'error'; return false; }
  }
  async function initFirebase() {
    if (!configurado()) return false;
    await IO.loadScript(FB + 'firebase-app-compat.js');
    await IO.loadScript(FB + 'firebase-auth-compat.js');
    await IO.loadScript(FB + 'firebase-firestore-compat.js');
    fb = root.firebase; if (!fb.apps.length) fb.initializeApp(root.CREA_CONFIG.firebase);
    await activarAppCheck();
    db = fb.firestore();
    const emu = root.CREA_CONFIG.emulador;
    if (emu && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { fb.auth().useEmulator(emu.auth); db.useEmulator(emu.host || '127.0.0.1', emu.firestore || 8080); }
    try { await fb.auth().setPersistence(fb.auth.Auth.Persistence.LOCAL); } catch (e) { }
    fb.auth().languageCode = 'es';
    return true;
  }
  const nube = () => !!(user && user.nube && db);
  const ts = () => fb.firestore.FieldValue.serverTimestamp();
  const FP = (...a) => new fb.firestore.FieldPath(...a);
  function mapUser(u) { return u ? { uid: u.uid, email: (u.email || '').toLowerCase(), nombre: u.displayName || (u.email || '').split('@')[0], foto: u.photoURL, proveedor: (u.providerData[0] || {}).providerId || 'password', proveedores: u.providerData.map(p => p.providerId), verificado: !!u.emailVerified, nube: true } : null; }
  function onUser(cb) {
    if (!fb) return;
    fb.auth().getRedirectResult().catch(e => console.warn(traducir(e).message));
    fb.auth().onAuthStateChanged(u => { user = mapUser(u); perfil = null; cb(user); });
  }

  /* ---------- Ingreso y contraseñas ---------- */
  /** Política de contraseña: 8+ caracteres, con letras y números */
  function validarClave(p) {
    p = String(p || '');
    if (p.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    if (!/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(p) || !/\d/.test(p)) return 'La contraseña debe combinar letras y números.';
    if (p.length > 128) return 'La contraseña es demasiado larga.';
    return null;
  }
  const validarCorreo = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
  async function google() {
    const p = new fb.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    try { await fb.auth().signInWithPopup(p); } catch (e) { if (/popup-blocked|operation-not-supported|cancelled-popup/i.test(e.code || '')) await fb.auth().signInWithRedirect(p); else throw traducir(e); }
  }
  async function correo(email, pass, crear, nombre) {
    email = String(email || '').trim().toLowerCase();
    if (!validarCorreo(email)) throw new Error('El correo no es válido.');
    if (crear) { const er = validarClave(pass); if (er) throw new Error(er); if (!String(nombre || '').trim()) throw new Error('Escribe tu nombre para crear la cuenta.'); }
    try {
      if (crear) {
        const c = await fb.auth().createUserWithEmailAndPassword(email, pass);
        await c.user.updateProfile({ displayName: String(nombre).trim().slice(0, 80) });
        await c.user.sendEmailVerification().catch(() => { });
      } else await fb.auth().signInWithEmailAndPassword(email, pass);
    } catch (e) { throw traducir(e); }
  }
  async function recuperar(email) { if (!validarCorreo(email)) throw new Error('Escribe un correo válido.'); try { await fb.auth().sendPasswordResetEmail(String(email).trim()); } catch (e) { throw traducir(e); } }
  async function enviarVerificacion() { try { await fb.auth().currentUser.sendEmailVerification(); } catch (e) { throw traducir(e); } }
  /** Recarga el usuario para saber si ya verificó su correo (y refresca el token) */
  async function recargarUsuario() { const u = fb.auth().currentUser; if (!u) return null; await u.reload(); await u.getIdToken(true); user = mapUser(fb.auth().currentUser); return user; }
  /** Agrega contraseña a una cuenta que entró con Google (así puede entrar también con correo y contraseña) */
  async function agregarClave(pass) {
    const er = validarClave(pass); if (er) throw new Error(er);
    const u = fb.auth().currentUser;
    try { await u.linkWithCredential(fb.auth.EmailAuthProvider.credential(u.email, pass)); }
    catch (e) {
      // si el servicio no permite vincular (mismo correo ya registrado en esta cuenta), se asigna la contraseña a la sesión abierta
      if (!/email-already-in-use|credential-already-in-use/.test(e.code || '')) throw traducir(e);
      try { await u.updatePassword(pass); } catch (e2) { throw traducir(e2); }
    }
    await u.reload(); user = mapUser(fb.auth().currentUser);
  }
  async function cambiarClave(actual, nueva) {
    const er = validarClave(nueva); if (er) throw new Error(er);
    const u = fb.auth().currentUser;
    try { await u.reauthenticateWithCredential(fb.auth.EmailAuthProvider.credential(u.email, actual)); await u.updatePassword(nueva); }
    catch (e) { throw traducir(e); }
  }
  async function salir() { if (fb) await fb.auth().signOut(); user = null; perfil = null; await lput('meta', 'perfilLocal', null); await lput('meta', 'sesionNube', null); }
  function traducir(e) {
    const M = {
      'auth/invalid-email': 'El correo no es válido.', 'auth/user-not-found': 'No existe una cuenta con ese correo.', 'auth/wrong-password': 'Contraseña incorrecta.',
      'auth/invalid-credential': 'Correo o contraseña incorrectos.', 'auth/invalid-login-credentials': 'Correo o contraseña incorrectos.',
      'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Usa "Entrar" (o "Continuar con Google" si la creaste así).',
      'auth/weak-password': 'La contraseña es muy débil.', 'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.',
      'auth/unauthorized-domain': 'Este dominio no está autorizado en Firebase (Authentication → Settings → Authorized domains).',
      'auth/network-request-failed': 'Sin conexión a internet.', 'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
      'auth/requires-recent-login': 'Por seguridad, vuelve a entrar y repite la operación.', 'auth/provider-already-linked': 'Tu cuenta ya tiene contraseña.',
      'auth/credential-already-in-use': 'Ese correo ya tiene otra cuenta con contraseña.', 'auth/user-disabled': 'Esta cuenta está deshabilitada.',
      'permission-denied': 'No tienes permiso para esta acción.', 'unavailable': 'Sin conexión con la nube. Tus cambios quedaron en este equipo.'
    };
    const err = new Error(M[e.code] || e.message || String(e)); err.code = e.code; return err;
  }

  /* ---------- Perfil, número de usuario y cupo ---------- */
  async function leerConfig() { try { const d = await db.doc('plataforma/config').get(); config = d.exists ? d.data() : null; } catch (e) { config = null; } return config; }
  /**
   * Crea el perfil la primera vez (con número correlativo, respetando cupo y registro abierto) o actualiza el último ingreso.
   * Lanza un error con code 'sin-verificar' | 'cupo' | 'cerrado' | 'bloqueado'.
   */
  async function asegurarPerfil() {
    if (!nube()) return null;
    if (!user.verificado) { const e = new Error('Verifica tu correo para continuar.'); e.code = 'sin-verificar'; throw e; }
    const uref = db.doc('usuarios/' + user.uid);
    let s = await uref.get(); cuenta(2, 0);
    await leerConfig();
    if (!s.exists) {
      if (config && config.registroAbierto === false) { const e = new Error('El registro de nuevos usuarios está cerrado. Pide acceso al administrador.'); e.code = 'cerrado'; throw e; }
      try {
        await db.runTransaction(async tx => {
          const cref = db.doc('plataforma/contador'), c = await tx.get(cref), n = (c.exists ? c.data().n : 0) + 1;
          if (config && config.maxUsuarios > 0 && n > config.maxUsuarios) { const e = new Error(`La plataforma llegó a su cupo de ${config.maxUsuarios} usuarios. Pide acceso al administrador.`); e.code = 'cupo'; throw e; }
          tx.set(cref, { n });
          tx.set(uref, Object.assign({ nombre: (user.nombre || '').slice(0, 80), email: user.email, numero: n, creado: ts(), ultimoIngreso: ts(), proveedor: (user.proveedor || '').slice(0, 40) }, aceptacionMarcada() ? { terminosVersion: TERMINOS_VERSION, terminosFecha: ts() } : {}));
        });
      } catch (e) { if (e.code === 'cupo') throw e; if (e.code === 'permission-denied') { const x = new Error('No se pudo crear tu perfil: puede que la plataforma esté sin cupo o con el registro cerrado.'); x.code = 'cupo'; throw x; } throw traducir(e); }
      s = await uref.get();
    } else {
      if (s.data().bloqueado) { const e = new Error('Tu cuenta está bloqueada. Contacta al administrador.'); e.code = 'bloqueado'; throw e; }
      uref.update({ ultimoIngreso: ts() }).catch(() => { });
    }
    perfil = s.data();
    if (perfil.terminosVersion === TERMINOS_VERSION) marcarAceptacion(false);
    return perfil;
  }
  /* ---------- Aceptación de la política y los términos (Ley 21.719) ---------- */
  function marcarAceptacion(si) { try { if (si) sessionStorage.setItem(ACEPTA_KEY, TERMINOS_VERSION); else sessionStorage.removeItem(ACEPTA_KEY); } catch (e) { } }
  function aceptacionMarcada() { try { return sessionStorage.getItem(ACEPTA_KEY) === TERMINOS_VERSION; } catch (e) { return false; } }
  /** true si el perfil aún no aceptó la versión vigente (cuenta antigua o textos actualizados) */
  // Respaldo local de la aceptación: si Firestore aún no permite guardarla (reglas sin publicar o sin conexión),
  // la aceptación queda registrada en este navegador y se reintenta subirla en el próximo ingreso. No bloquea al usuario.
  const aceptaLocalKey = () => 'crea_acepta_' + (user && user.uid) + '_' + TERMINOS_VERSION;
  const aceptaLocal = () => { try { return !!localStorage.getItem(aceptaLocalKey()); } catch (e) { return false; } };
  const necesitaAceptar = () => !!(nube() && perfil && perfil.terminosVersion !== TERMINOS_VERSION && !aceptaLocal());
  async function subirAceptacion(fechaISO) {
    await db.doc('usuarios/' + user.uid).update({ terminosVersion: TERMINOS_VERSION, terminosFecha: ts() }); // fecha del servidor (las reglas exigen request.time)
  }
  async function aceptarTerminos() {
    if (!nube()) return;
    const ahora = new Date();
    try { localStorage.setItem(aceptaLocalKey(), ahora.toISOString()); } catch (e) { }
    try { await subirAceptacion(); try { localStorage.removeItem(aceptaLocalKey()); } catch (e) { } }
    catch (e) { console.warn('Aceptación guardada solo en este navegador; se reintentará al ingresar.', e); }
    perfil = Object.assign({}, perfil, { terminosVersion: TERMINOS_VERSION, terminosFecha: ahora }); marcarAceptacion(false);
  }
  /** Reintenta subir una aceptación que quedó solo en este navegador */
  async function reintentarAceptacion() {
    if (!nube() || !perfil || perfil.terminosVersion === TERMINOS_VERSION) return;
    let f = null; try { f = localStorage.getItem(aceptaLocalKey()); } catch (e) { }
    if (!f) return;
    try { await subirAceptacion(f); localStorage.removeItem(aceptaLocalKey()); perfil = Object.assign({}, perfil, { terminosVersion: TERMINOS_VERSION }); } catch (e) { /* las reglas aún no lo permiten: se intentará la próxima vez */ }
  }
  const esAdmin = () => !!(nube() && config && Array.isArray(config.admins) && config.admins.includes(user.email));
  /** El usuario N° 1 puede reclamar la administración una sola vez (si aún no hay configuración) */
  async function reclamarAdmin() { await db.doc('plataforma/config').set({ admins: [user.email], maxUsuarios: 0, registroAbierto: true, actualizado: new Date().toISOString() }); await leerConfig(); }

  /* ---------- Fincas ---------- */
  const refF = id => db.collection('fincas').doc(id);
  const dueno = () => user ? (user.uid || user.email || 'local') : 'local';
  async function listar() {
    if (nube()) {
      try {
        const q = await db.collection('fincas').where(FP('miembros', user.uid), 'in', ROLES).get(); cuenta(Math.max(1, q.size), 0);
        return q.docs.map(d => { const x = d.data(); return { id: d.id, nombre: x.nombre, actualizado: x.actualizado && x.actualizado.toDate ? x.actualizado.toDate().toISOString() : '', rol: x.miembros[user.uid], dueno: x.dueno, duenoNombre: ((x.miembrosInfo || {})[x.dueno] || {}).nombre || '' }; }).sort((a, b) => (b.actualizado || '').localeCompare(a.actualizado || ''));
      } catch (e) { console.warn('Sin conexión: se listan las copias locales', e); }
    }
    const ks = await lkeys('proyectos'); const out = [];
    for (const k of ks) { const p = await lget('proyectos', k); if (p && (!p._dueno || p._dueno === dueno())) out.push({ id: k, nombre: p.finca && p.finca.nombre, actualizado: p.actualizado, rol: p._rol || 'dueno' }); }
    return out.sort((a, b) => (b.actualizado || '').localeCompare(a.actualizado || ''));
  }
  async function invitaciones() {
    if (!nube() || !user.email) return [];
    try {
      const q = await db.collection('fincas').where(FP('invitaciones', user.email), 'in', ['editor', 'lector', 'regador']).get();
      return q.docs.map(d => { const x = d.data(); return { id: d.id, nombre: x.nombre, rol: x.invitaciones[user.email], de: ((x.miembrosInfo || {})[x.dueno] || {}).nombre || '' }; });
    } catch (e) { console.warn(e); return []; }
  }
  async function aceptar(fid) { const r = await refF(fid).get(), rol = r.data().invitaciones[user.email]; await refF(fid).update(FP('miembros', user.uid), rol, FP('invitaciones', user.email), fb.firestore.FieldValue.delete(), FP('miembrosInfo', user.uid), { nombre: (user.nombre || '').slice(0, 80), email: user.email }); }
  async function rechazar(fid) { await refF(fid).update(FP('invitaciones', user.email), fb.firestore.FieldValue.delete()); }
  async function miembros(fid) {
    const d = (await refF(fid).get()).data();
    return { miembros: Object.entries(d.miembros).map(([uid, rol]) => Object.assign({ uid, rol, sectores: (d.miembrosSectores || {})[uid] || [] }, (d.miembrosInfo || {})[uid] || {})), invitaciones: Object.entries(d.invitaciones || {}).map(([email, rol]) => ({ email, rol })), dueno: d.dueno };
  }
  async function invitar(fid, email, rol) {
    email = String(email || '').trim().toLowerCase();
    if (!validarCorreo(email)) throw new Error('Correo no válido');
    if (!['editor', 'lector', 'regador'].includes(rol)) throw new Error('Rol no válido');
    if (email === user.email) throw new Error('No puedes invitarte a ti mismo');
    await refF(fid).update(FP('invitaciones', email), rol);
  }
  async function cancelarInvitacion(fid, email) { await refF(fid).update(FP('invitaciones', email), fb.firestore.FieldValue.delete()); }
  async function cambiarRol(fid, uid, rol) {
    if (!['editor', 'lector', 'regador'].includes(rol)) throw new Error('Rol no válido');
    if (rol === 'regador') await refF(fid).update(FP('miembros', uid), rol); else await refF(fid).update(FP('miembros', uid), rol, FP('miembrosSectores', uid), fb.firestore.FieldValue.delete());
  }
  /** Rol «regador»: el dueño elige en qué sectores puede anotar (fincas/{fid}.miembrosSectores[uid]) */
  async function asignarSectores(fid, uid, sids) { sids = [...new Set((sids || []).map(String))].slice(0, 100); if (sids.length) await refF(fid).update(FP('miembrosSectores', uid), sids); else await refF(fid).update(FP('miembrosSectores', uid), fb.firestore.FieldValue.delete()); }
  async function quitarMiembro(fid, uid) { await refF(fid).update(FP('miembros', uid), fb.firestore.FieldValue.delete(), FP('miembrosInfo', uid), fb.firestore.FieldValue.delete(), FP('miembrosSectores', uid), fb.firestore.FieldValue.delete()); }
  async function salirDeFinca(fid) { await quitarMiembro(fid, user.uid); await borrarCopiaLocal(fid); }

  /* ---------- Sin conexión (F7): lo anotado sin señal no se pierde ---------- */
  const SS = () => root.SinSenal;
  /** Marca que la copia de este equipo tiene cambios que aún no llegaron a la nube (se guarda la versión de la nube sobre la que se editó) */
  async function marcarPendiente(id) {
    if (await lget('meta', 'pendiente:' + id)) return;
    const rev = estado.fid === id && estado.rev != null ? estado.rev : ((await lget('meta', 'rev:' + id)) ?? null);
    await lput('meta', 'pendiente:' + id, { rev, t: Date.now() });
  }
  /** Sesión de una cuenta de la nube, para poder abrir la app sin internet (solo datos de la cuenta, nunca contraseñas) */
  async function guardarSesion(u) { if (u && u.nube) await lput('meta', 'sesionNube', { uid: u.uid, nombre: u.nombre, email: u.email, numero: u.numero, proveedor: u.proveedor }); }
  async function sesionOffline() { const s = await lget('meta', 'sesionNube'); return s && s.uid ? Object.assign({}, s, { nube: false, sesionOffline: true }) : null; }

  /* ---------- Regador (F4): anotaciones por sector en fincas/{fid}/anotaciones ---------- */
  const CAMPOS_ANOT = ['nota', 'horas', 'mm', 'm3', 'variable', 'valor', 'unidad', 'severidad'];
  /** Registro del cuaderno → documentos de anotación (uno por sector asignado; los campos van sueltos para que las reglas los validen) */
  function aAnotaciones(r, sectores, quien) {
    return (r.sectores || []).filter(sid => sectores.includes(sid)).map((sid, i, a) => {
      const d = { sid, tipo: r.tipo, fecha: r.fecha, uid: quien.uid, u: String(quien.u || '').slice(0, 80) };
      CAMPOS_ANOT.forEach(k => { const v = r[k]; if (v != null && v !== '' && (typeof v === 'number' || typeof v === 'string')) d[k] = typeof v === 'string' ? v.slice(0, k === 'nota' ? 500 : 60) : v; });
      return { id: a.length > 1 ? r.id + '_' + sid : r.id, d };
    });
  }
  /** Documento de anotación → registro del cuaderno */
  function deAnotacion(id, d) {
    const r = { id, tipo: d.tipo, fecha: d.fecha, sectores: [d.sid], u: d.u, uid: d.uid, creado: d.ts && d.ts.toDate ? d.ts.toDate().toISOString() : (d.creado || new Date().toISOString()), porRegador: true };
    CAMPOS_ANOT.forEach(k => { if (d[k] !== undefined) r[k] = d[k]; });
    return r;
  }
  /** Agrega al proyecto abierto las anotaciones de regadores (y las pendientes de este equipo) que aún no están en el cuaderno */
  async function mezclarAnotaciones(ref, P, rol) {
    estado.anotIds = []; P.registros = P.registros || [];
    const ids = new Set(P.registros.map(r => r && r.id));
    try {
      const q = await ref.collection('anotaciones').orderBy('ts', 'desc').limit(400).get();
      q.docs.forEach(d => { if (ids.has(d.id)) { if (['dueno', 'editor'].includes(rol)) estado.anotIds.push(d.id); return; } P.registros.push(deAnotacion(d.id, d.data())); ids.add(d.id); estado.anotIds.push(d.id); });
    } catch (e) { console.warn('anotaciones', e); }
    ((await lget('meta', 'anot:' + P.id)) || []).forEach(x => { if (!ids.has(x.id)) { P.registros.push(deAnotacion(x.id, Object.assign({ creado: x.creado }, x.d))); ids.add(x.id); } });
    P.registros.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  }
  /** El regador anota: queda en una cola de este equipo y se sube (con la hora del servidor) en cuanto hay conexión */
  async function anotar(fid, r, sectores) {
    const docs = aAnotaciones(r, sectores, { uid: user.uid, u: user.nombre || user.email });
    if (!docs.length) throw new Error('Solo puedes anotar en los sectores que te asignó el dueño.');
    const cola = (await lget('meta', 'anot:' + fid)) || []; docs.forEach(x => cola.push({ id: x.id, d: x.d, creado: new Date().toISOString() }));
    await lput('meta', 'anot:' + fid, cola);
    return vaciarAnotaciones(fid);
  }
  /** Sube la cola de anotaciones; devuelve cuántas quedan sin subir */
  async function vaciarAnotaciones(fid) {
    const cola = (await lget('meta', 'anot:' + fid)) || []; if (!cola.length) return 0;
    if (!nube() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return cola.length;
    const quedan = [];
    for (const x of cola) { try { await refF(fid).collection('anotaciones').doc(x.id).set(Object.assign({}, x.d, { ts: ts() })); } catch (e) { if (e.code === 'permission-denied') continue; quedan.push(x); } }
    await lput('meta', 'anot:' + fid, quedan); return quedan.length;
  }
  /** Un dueño o editor ya guardó las anotaciones dentro del cuaderno: se borran de la subcolección para que no crezca */
  async function limpiarAnotaciones(fid, P) {
    if (!['dueno', 'editor'].includes(estado.rol) || !estado.anotIds || !estado.anotIds.length) return;
    const en = new Set((P.registros || []).map(r => r && r.id)), lst = estado.anotIds.filter(id => en.has(id)).slice(0, 400); if (!lst.length) return;
    try { const b = db.batch(); lst.forEach(id => b.delete(refF(fid).collection('anotaciones').doc(id))); await b.commit(); estado.anotIds = estado.anotIds.filter(id => !lst.includes(id)); } catch (e) { console.warn('limpiar anotaciones', e); }
  }

  /* ---------- Fotos en Firebase Storage (C2, apagado): solo si window.CREA_CONFIG.storage === true (requiere el plan Blaze) ---------- */
  const storageOn = () => !!(root.CREA_CONFIG && root.CREA_CONFIG.storage === true && nube());
  const RUTA_FOTO = fid => new RegExp('^fincas/' + fid.replace(/[^A-Za-z0-9_-]/g, '') + '/fotos/[A-Za-z0-9_.-]{1,80}\\.jpg$');
  async function storageRef(ruta) { if (!fb.storage) await IO.loadScript(FB + 'firebase-storage-compat.js'); return fb.storage().ref(ruta); }
  /** Sube la foto (data URL JPEG) y devuelve 'storage:ruta'; si algo falla devuelve null y la foto queda en los documentos de Firestore */
  async function subirFoto(fid, id, h, dataUrl) {
    try { const ruta = `fincas/${fid}/fotos/${id}.${h.slice(0, 8)}.jpg`; await (await storageRef(ruta)).putString(dataUrl, 'data_url', { contentType: 'image/jpeg' }); cuenta(0, 1); return 'storage:' + ruta; }
    catch (e) { console.warn('Storage no disponible; la foto se guarda en Firestore', e && e.code); return null; }
  }
  async function bajarFoto(fid, valor) {
    const ruta = String(valor).slice(8); if (!RUTA_FOTO(fid).test(ruta)) throw new Error('Ruta de foto no válida');
    const buf = await (await storageRef(ruta)).getBytes(900000), u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    cuenta(1, 0); return 'data:image/jpeg;base64,' + btoa(s);
  }
  /** Guarda: siempre en este equipo; en la nube con control de versión (si otra persona guardó antes, avisa) */
  /* ---------- Piezas pesadas (v2.26): documentos propios bajo fincas/{fid}/(mapas|series|sondas|fotos|cem) ---------- */
  const claveLocal = (fid, t, id) => fid + '|' + t + '|' + id;
  async function borrarCopiaLocal(fid) {
    await ldel('proyectos', fid);
    try { const ks = await lkeys('ext'); for (const k of ks) if (String(k).startsWith(fid + '|')) await ldel('ext', k); } catch (e) { }
  }
  async function leerPieza(fid, t, id, e) {
    const key = claveLocal(fid, t, id), c = await lget('ext', key);
    if (c && c.h === e.h && typeof c.j === 'string') return c.j;
    if (nube()) {
      const n = e.n || 1, docs = await Promise.all(Array.from({ length: n }, (_, i) => refF(fid).collection(t).doc(Alm.idDoc(id, e.h, i)).get()));
      cuenta(n, 0);
      if (docs.some(d => !d.exists)) throw new Error('Faltan datos de la finca en la nube (' + t + '). Vuelve a abrirla o pide a quien la guardó que la guarde de nuevo.');
      const dd = docs.map(d => d.data()), json = await Alm.decodificar(dd[0].z ? 1 : 0, dd.map(x => x.d));
      if (!e.s && Alm.hash(json) !== e.h) throw new Error('Los datos de la finca (' + t + ') llegaron incompletos. Inténtalo de nuevo.');
      await lput('ext', key, { h: e.h, j: json });
      return json;
    }
    throw new Error('Esta información (' + t + ') no está guardada en este equipo y no hay conexión.');
  }
  async function cargarTipo(P, t, op) {
    const idx = (P._ext || {})[t] || {}, pend = [];
    const json = await Promise.all(Object.entries(idx).map(([id, e]) => leerPieza(P.id, t, id, e)));
    if (!(op && op.libre) && estado.P !== P) return; // se cambió de finca mientras cargaba
    const instalarEn = (env, k) => {
      if (typeof k !== 'string' || k.length > 120 || /[<>"]|^(__proto__|constructor|prototype)$/.test(k)) return;
      const lim = (op && op.limpiar) || estado.limpiar; Alm.instalar(P, t, k, lim ? lim(env.v) : env.v);
    };
    json.forEach(j => {
      const env = JSON.parse(j), k = env && env.k;
      if (env && typeof env.v === 'string' && env.v.startsWith('storage:')) { pend.push(bajarFoto(P.id, env.v).then(v => { env.v = v; instalarEn(env, k); }).catch(x => console.warn('foto', x && x.message))); return; } // la foto está en Firebase Storage
      instalarEn(env, k);
    });
    await Promise.all(pend);
  }
  /** Finca abierta solo para consultar (comparar): se completan series y sondas (lo que usan los cálculos) sin tocar la finca activa */
  async function hidratarLibre(P) {
    if (P._ext === undefined) return;
    for (const t of ['series', 'sondas']) { try { await cargarTipo(P, t, { libre: true }); } catch (e) { console.warn('comparar: no se pudo leer', t, e && e.message); } }
    delete P._ext;
  }
  /** Carga (si falta) lo pesado que necesita una vista: tipos = ['mapas','series','sondas','fotos','cem']; sin argumentos, todo. Devuelve true si cargó algo. */
  async function asegurar(P, tipos, op) {
    const falta = (tipos && tipos.length ? tipos : Alm.TIPOS).filter(t => !estado.cargados.has(t));
    if (!falta.length) return false;
    await Promise.all(falta.map(t => estado.cargando[t] || (estado.cargando[t] = cargarTipo(P, t, op).then(() => { if (estado.P === P) estado.cargados.add(t); }).finally(() => { delete estado.cargando[t]; }))));
    return true;
  }
  const cargadosTodos = tipos => (tipos || Alm.TIPOS).every(t => estado.cargados.has(t));
  /** Una finca que no vino de cargar() (nueva, ejemplo, importada, copia) está completa en memoria */
  function adoptar(P) { if (estado.P === P) return; delete P._ext; estado.P = P; estado.cargados = new Set(Alm.TIPOS); estado.cargando = {}; estado.migrar = false; }

  let colaGuardar = Promise.resolve();
  /** Los guardados se hacen de a uno (dos a la vez se pisarían la versión) */
  function guardar(P, op) { const r = colaGuardar.then(() => guardarUno(P, op)); colaGuardar = r.catch(() => { }); return r; }
  async function guardarUno(P, op) {
    op = op || {};
    if ((estado.rol === 'lector' || estado.rol === 'regador') && !op.forzarLocal) { const e = new Error('Tienes acceso de solo lectura a esta finca.'); e.code = 'solo-lectura'; throw e; }
    P.actualizado = new Date().toISOString(); P._dueno = dueno(); P._rol = estado.rol;
    if (estado.P !== P) adoptar(P);
    // si algo pesado se agregó en memoria sin haber cargado ese tipo, se mezcla antes con lo guardado (nunca se pierde nada)
    for (const t of Alm.TIPOS) if (!estado.cargados.has(t) && Alm.hayEnMemoria(P, t)) await asegurar(P, [t], op.cargaOp);
    const idxPrev = P._ext || {}, { principal, piezas } = Alm.extraer(P, estado.cargados), enNube = nube();
    const sinCambio = p => { const e = (idxPrev[p.tipo] || {})[p.id]; return !!(e && e.h === p.h && (!enNube || e.n)); };
    const cambiadas = piezas.filter(p => !sinCambio(p));
    // 1) copia en este equipo: piezas y luego el documento principal
    for (const p of cambiadas) await lput('ext', claveLocal(P.id, p.tipo, p.id), { h: p.h, j: p.json });
    const idxLocal = Alm.indiceNuevo(idxPrev, piezas, estado.cargados);
    piezas.forEach(p => { const e = (idxPrev[p.tipo] || {})[p.id]; if (e && e.h === p.h && e.n) idxLocal[p.tipo][p.id] = e; });
    const idxViejoLoc = idxPrev; let idxFinal = idxLocal;
    const guardarLocal = async () => { principal._ext = idxFinal; await lput('proyectos', P.id, JSON.parse(JSON.stringify(principal))); };
    await guardarLocal();
    await lput('meta', 'ultimo:' + dueno(), P.id);
    const limpiarLocal = async () => { for (const t of Alm.TIPOS) { if (!estado.cargados.has(t)) continue; const vivos = new Set(Object.keys(idxFinal[t] || {})); for (const id of Object.keys(idxViejoLoc[t] || {})) if (!vivos.has(id)) await ldel('ext', claveLocal(P.id, t, id)); } };
    if (!enNube) { P._ext = idxFinal; await limpiarLocal(); if (user && user.sesionOffline) await marcarPendiente(P.id); return { donde: 'local' }; }
    // 2) nube
    const ref = refF(P.id), nombre = String((P.finca && P.finca.nombre) || 'Finca').slice(0, 120), quien = (user.nombre || user.email || '').slice(0, 80);
    await marcarPendiente(P.id);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { P._ext = idxFinal; const e = new Error('Sin conexión con la nube. Tus cambios quedaron en este equipo.'); e.code = 'unavailable'; throw e; }
    const probarPiezas = Date.now() >= estado.sinPiezasHasta;
    const codif = new Map();
    const aStorage = new Set();
    if (storageOn()) for (const p of cambiadas) if (p.tipo === 'fotos') { const ref_ = await subirFoto(P.id, p.id, p.h, JSON.parse(p.json).v); if (ref_) { p.alt = JSON.stringify({ k: p.clave, v: ref_ }); aStorage.add(p.tipo + '/' + p.id); } }
    for (const p of cambiadas) codif.set(p.tipo + '/' + p.id, await Alm.codificar(p.alt || p.json));
    idxFinal = Alm.indiceNuevo(idxPrev, piezas, estado.cargados, codif);
    piezas.forEach(p => { if (sinCambio(p)) idxFinal[p.tipo][p.id] = idxPrev[p.tipo][p.id]; else if (aStorage.has(p.tipo + '/' + p.id)) idxFinal[p.tipo][p.id].s = 1; });
    principal._ext = idxFinal;
    const tamPieza = Alm.tamIndice(idxFinal);
    const txPrincipal = async (obj, tamExt) => {
      const s = JSON.stringify(obj), n = Math.ceil(s.length / CHUNK);
      if (n > MAX_PARTES) { const e = new Error(`La finca es demasiado grande para la nube (${(s.length / 1e6).toFixed(1)} MB sin contar mapas, fotos ni CEM). Elimina capas que no uses.`); e.code = 'grande'; throw e; }
      return db.runTransaction(async tx => {
        const d = await tx.get(ref);
        let nuevaRev, antes = 0; const tam = s.length + tamExt;
        if (d.exists) {
          const x = d.data(); antes = x.partes || 0;
          if (!op.sobrescribir && estado.rev != null && estado.fid === P.id && x.rev !== estado.rev) { const e = new Error('conflicto'); e.code = 'conflicto'; e.por = x.actualizadoPor; e.cuando = x.actualizado && x.actualizado.toDate ? x.actualizado.toDate() : null; throw e; }
          nuevaRev = x.rev + 1;
          tx.update(ref, { nombre, actualizado: ts(), actualizadoPor: quien, partes: n, rev: nuevaRev, tam });
        } else {
          nuevaRev = 1;
          tx.set(ref, { nombre, dueno: user.uid, miembros: { [user.uid]: 'dueno' }, miembrosInfo: { [user.uid]: { nombre: quien, email: user.email } }, invitaciones: {}, creado: ts(), actualizado: ts(), actualizadoPor: quien, partes: n, rev: 1, tam });
        }
        for (let i = 0; i < n; i++) tx.set(ref.collection('partes').doc(String(i)), { d: s.slice(i * CHUNK, (i + 1) * CHUNK) });
        for (let i = n; i < antes; i++) tx.delete(ref.collection('partes').doc(String(i)));
        cuenta(1, n + 1 + Math.max(0, antes - n));
        return nuevaRev;
      });
    };
    const escritas = [];
    /** Respaldo (reglas antiguas sin subcolecciones): todo el contenido en las partes del documento principal, como antes de v2.31. Se reintenta con piezas en 10 minutos. */
    const guardarAntiguo = async () => {
      await asegurar(P, undefined, op.cargaOp); // el formato antiguo lleva todo en un solo documento
      const completo = JSON.parse(JSON.stringify(P)); delete completo._ext;
      let existe = estado.rev != null && estado.fid === P.id;
      const rev = await txPrincipal(completo, 0);
      estado.rev = rev; estado.fid = P.id; estado.pendienteLocal = false; P._ext = idxLocal;
      await ldel('meta', 'pendiente:' + P.id); await lput('meta', 'rev:' + P.id, rev);
      limpiarAnotaciones(P.id, P);
      db.doc('usuarios/' + user.uid).update({ ultimaFinca: P.id, ultimoIngreso: ts() }).catch(() => { });
      await vaciarBitacora(P.id);
      return { donde: 'nube', rev, formato: 'antiguo' };
    };
    let enPiezas = false;
    try {
      if (!probarPiezas && !Object.keys(idxPrev).some(t => Object.keys(idxPrev[t]).some(id => idxPrev[t][id].n))) return await guardarAntiguo();
      // finca que aún no existe en la nube: primero se crea (sin piezas) para que las reglas reconozcan al dueño
      let existe = estado.rev != null && estado.fid === P.id;
      if (!existe && cambiadas.length) { const d = await ref.get(); cuenta(1, 0); existe = d.exists; if (!existe) { estado.rev = await txPrincipal(Object.assign({}, principal, { _ext: {} }), 0); estado.fid = P.id; } }
      // piezas nuevas o cambiadas (el id lleva el hash: nunca pisan la versión que otros están leyendo)
      enPiezas = cambiadas.length > 0;
      let lote = db.batch(), nOps = 0, bytes = 0;
      const cerrar = async () => { if (nOps) { await lote.commit(); cuenta(0, nOps); } lote = db.batch(); nOps = 0; bytes = 0; };
      for (const p of cambiadas) {
        const c = codif.get(p.tipo + '/' + p.id);
        for (let i = 0; i < c.trozos.length; i++) {
          if (nOps >= 300 || bytes + c.trozos[i].length > 4e6) await cerrar();
          const dref = ref.collection(p.tipo).doc(Alm.idDoc(p.id, p.h, i)); lote.set(dref, { i, n: c.trozos.length, z: c.z, h: p.h, d: c.trozos[i] }); escritas.push(dref); nOps++; bytes += c.trozos[i].length;
        }
      }
      await cerrar(); enPiezas = false;
      const rev = await txPrincipal(principal, tamPieza);
      estado.rev = rev; estado.fid = P.id; P._ext = idxFinal; estado.pendienteLocal = false;
      await guardarLocal().catch(() => { });
      await ldel('meta', 'pendiente:' + P.id); await lput('meta', 'rev:' + P.id, rev);
      limpiarAnotaciones(P.id, P);
      // piezas que ya no se usan (versiones anteriores o borradas), solo de los tipos cargados
      const huerfanas = [];
      for (const t of Alm.TIPOS) { if (!estado.cargados.has(t)) continue; const vivos = idxFinal[t] || {}; Object.entries(idxPrev[t] || {}).forEach(([id, e]) => { const v = vivos[id]; if (e.n && (!v || v.h !== e.h)) for (let i = 0; i < e.n; i++) huerfanas.push(ref.collection(t).doc(Alm.idDoc(id, e.h, i))); }); }
      for (let i = 0; i < huerfanas.length; i += 300) { const b = db.batch(); huerfanas.slice(i, i + 300).forEach(r => b.delete(r)); await b.commit().then(() => cuenta(0, Math.min(300, huerfanas.length - i))).catch(e => console.warn('limpieza', e)); }
      if (storageOn()) for (const [id, e] of Object.entries(idxPrev.fotos || {})) { const v = (idxFinal.fotos || {})[id]; if (e.s && (!v || v.h !== e.h)) storageRef(`fincas/${P.id}/fotos/${id}.${e.h.slice(0, 8)}.jpg`).then(r => r.delete()).catch(() => { }); }
      await limpiarLocal();
      db.doc('usuarios/' + user.uid).update({ ultimaFinca: P.id, ultimoIngreso: ts() }).catch(() => { });
      await vaciarBitacora(P.id);
      return { donde: 'nube', rev };
    } catch (e) {
      if (enPiezas && e && e.code === 'permission-denied') { // las reglas publicadas aún no incluyen las piezas: se sigue guardando en el formato anterior, sin avisar
        estado.sinPiezasHasta = Date.now() + 10 * 60000; try { root.localStorage.setItem('crea_sin_piezas', String(estado.sinPiezasHasta)); } catch (x) { } console.info('Reglas sin subcolecciones: se guarda en el formato anterior (se reintentará)');
        try { return await guardarAntiguo(); } catch (e2) { if (e2.code === 'conflicto') { await ldel('meta', 'pendiente:' + P.id); throw e2; } if (e2.code === 'grande') throw e2; throw traducir(e2); }
      }
      // la versión no se publicó: se retiran las piezas recién escritas (best effort)
      for (let i = 0; i < escritas.length; i += 300) { const b = db.batch(); escritas.slice(i, i + 300).forEach(r => b.delete(r)); await b.commit().catch(() => { }); }
      if (e.code === 'conflicto') { await ldel('meta', 'pendiente:' + P.id); throw e; }
      if (e.code === 'permission-denied') await ldel('meta', 'pendiente:' + P.id);
      if (e.code === 'grande') throw e;
      throw traducir(e);
    }
  }
  /** op.soloLeer: abre la finca para consultarla (comparar) sin cambiar la finca activa, el rol, la versión ni la última finca del perfil */
  async function cargar(id, op) {
    const solo = !!(op && op.soloLeer);
    if (nube()) {
      try {
        const ref = refF(id), d = await ref.get();
        if (d.exists) {
          const x = d.data(); let s = '';
          // F7: si en este equipo hay cambios hechos sin conexión que no llegaron a la nube, no se pisan
          const pend = solo ? null : await lget('meta', 'pendiente:' + id), loc = pend ? await lget('proyectos', id) : null;
          const modo = SS() && ['dueno', 'editor'].includes(x.miembros[user.uid]) ? SS().decidirCarga(pend, !!loc, x.rev) : 'nube';
          if (modo === 'local') { loc.id = id; estado.sectores = []; estado.anotIds = []; estado.rol = x.miembros[user.uid]; estado.rev = x.rev; estado.fid = id; estado.pendBit = []; estado.pendienteLocal = true; estado.fusionados = 0; await lput('meta', 'ultimo:' + dueno(), id); prepararCarga(loc); return loc; }
          for (let i = 0; i < (x.partes || 1); i++) { const p = await ref.collection('partes').doc(String(i)).get(); if (!p.exists) throw new Error('Datos incompletos en la nube'); s += p.data().d; }
          const P = JSON.parse(s); P.id = id;
          cuenta(1 + (x.partes || 1), 0);
          estado.sectores = (x.miembrosSectores || {})[user.uid] || [];
          if (!solo) await mezclarAnotaciones(ref, P, x.miembros[user.uid]);
          if (solo) { P._ext = P._ext === undefined ? undefined : Alm.sanearIndice(P._ext); await hidratarLibre(P); return P; }
          estado.pendienteLocal = false; estado.fusionados = 0;
          if (modo === 'fusionar') { estado.fusionados = SS().fusionarRegistros(P, loc); estado.pendienteLocal = true; }
          await lput('meta', 'rev:' + id, x.rev);
          estado.rol = x.miembros[user.uid] || 'lector'; estado.rev = x.rev; estado.fid = id; estado.pendBit = [];
          P._rol = estado.rol; prepararCarga(P); await lput('proyectos', id, JSON.parse(JSON.stringify(P)));
          await lput('meta', 'ultimo:' + dueno(), id);
          db.doc('usuarios/' + user.uid).update({ ultimaFinca: id }).catch(() => { });
          return P;
        }
      } catch (e) { console.warn('Nube no disponible, usando copia local', e); }
    }
    const P = await lget('proyectos', id);
    if (P && solo) { P._ext = P._ext === undefined ? undefined : Alm.sanearIndice(P._ext); await hidratarLibre(P); return P; }
    if (P) { estado.rol = P._rol || 'dueno'; estado.fid = id; if (!nube()) estado.rev = null; prepararCarga(P); }
    return P;
  }
  /** Formato nuevo (con índice _ext): lo pesado se carga después. Formato antiguo: todo viene en el documento y se migra al guardar. */
  function prepararCarga(P) {
    const nuevo = P._ext !== undefined; estado.P = P; estado.cargando = {};
    P._ext = nuevo ? Alm.sanearIndice(P._ext) : undefined;
    estado.cargados = new Set(nuevo ? [] : Alm.TIPOS);
    estado.migrar = !nuevo && estado.rol !== 'lector' && Alm.TIPOS.some(t => Alm.hayEnMemoria(P, t));
    if (!nuevo) delete P._ext;
  }

  /** Prepara una finca nueva (aún sin guardar): el usuario es dueño */
  function nueva(P) { estado.rol = 'dueno'; estado.rev = null; estado.fid = P.id; estado.pendBit = []; estado.P = null; adoptar(P); }
  async function ultimo() {
    if (nube()) { try { const d = await db.doc('usuarios/' + user.uid).get(); if (d.exists && d.data().ultimaFinca) return d.data().ultimaFinca; } catch (e) { } }
    return await lget('meta', 'ultimo:' + dueno());
  }
  /** v2.32 (C3): resultados de escenas ya calculados en la nube (GitHub Actions). Silencioso: sin reglas nuevas, sin conexión o sin datos devuelve {} y la app calcula en el navegador. */
  async function leerPrecalculo(fid) {
    if (!nube() || !fid) return {};
    try {
      const q = await refF(fid).collection('precalculo').get(); cuenta(q.size || 1, 0);
      const g = {}; q.docs.forEach(d => { const m = /^(.+)\.([0-9a-f]{16})\.(\d+)$/.exec(d.id); if (m) ((g[m[1] + '.' + m[2]] = g[m[1] + '.' + m[2]] || []).push(d.data())); });
      const out = {};
      for (const k of Object.keys(g)) {
        const l = g[k].sort((a, b) => a.i - b.i); if (l.length !== l[0].n) continue;
        try { const json = await Alm.decodificar(l[0].z ? 1 : 0, l.map(x => x.d)); if (Alm.hash(json) !== l[0].h) continue; const e = JSON.parse(json); if (e && e.k && e.v && typeof e.v === 'object') out[e.k] = Object.assign({ _docs: l.length, _pid: k }, e.v); } catch (er) { console.warn('precalculo', er && er.message); }
      }
      return out;
    } catch (e) { return {}; }
  }
  /** Borra (sin avisar si falla) los documentos de una escena precalculada ya incorporada a la finca */
  async function borrarPrecalculo(fid, e) {
    if (!nube() || !e || !e._pid) return; try { const b = db.batch(); for (let i = 0; i < e._docs; i++) b.delete(refF(fid).collection('precalculo').doc(`${e._pid}.${i}`)); await b.commit(); } catch (er) { /* reglas antiguas o sin permiso: se limpia después */ }
  }
  async function borrar(id) {
    await borrarCopiaLocal(id);
    if (nube()) { const ref = refF(id); const d = await ref.get(); if (!d.exists) return; await borrarFincaNube(ref); }
  }
  /** Borra una finca de la nube con todo su contenido (partes y bitácora). v2.25: antes la bitácora quedaba huérfana. */
  async function borrarFincaNube(ref) {
    let marcada = true;
    try { await ref.update({ borrando: true }); } catch (e) { marcada = false; console.warn('Reglas antiguas: se borra sin la bitácora', e.code); }   // sin las reglas nuevas no se puede borrar la bitácora
    const vaciar = async col => { for (;;) { const q = await ref.collection(col).limit(400).get(); if (q.empty) break; const b = db.batch(); q.docs.forEach(x => b.delete(x.ref)); await b.commit(); } };
    for (const t of Alm.TIPOS.concat(['precalculo'])) await vaciar(t).catch(e => { if (t !== 'precalculo') throw e; });
    await vaciar('partes'); await vaciar('anotaciones').catch(() => { }); if (marcada) await vaciar('bitacora');
    await ref.delete();
  }

  /* ---------- Mis datos: descargar y borrar la cuenta (Ley 21.719) ---------- */
  const isoFecha = v => v && v.toDate ? v.toDate().toISOString() : (v instanceof Date ? v.toISOString() : (v || null));
  const fincasDelUsuario = () => db.collection('fincas').where(FP('miembros', user.uid), 'in', ROLES).get();
  /** Reúne todo lo que la plataforma guarda de la persona: perfil, fincas donde es dueña (completas, con bitácora) y datos básicos de las compartidas */
  async function misDatos() {
    if (!user) throw new Error('No has ingresado.');
    const out = { exportado: new Date().toISOString(), aplicacion: 'Water Budget', terminosVigentes: TERMINOS_VERSION, cuenta: { uid: user.uid, correo: user.email, nombre: user.nombre, proveedores: user.proveedores || [] }, perfil: null, fincasPropias: [], fincasCompartidas: [], fincasEnEsteNavegador: [] };
    if (nube()) {
      const d = await db.doc('usuarios/' + user.uid).get();
      if (d.exists) { const x = d.data(); out.perfil = Object.assign({}, x, { creado: isoFecha(x.creado), ultimoIngreso: isoFecha(x.ultimoIngreso), terminosFecha: isoFecha(x.terminosFecha) }); }
      const q = await fincasDelUsuario();
      for (const f of q.docs) {
        const x = f.data();
        if (x.dueno !== user.uid) { out.fincasCompartidas.push({ id: f.id, nombre: x.nombre, rol: x.miembros[user.uid], dueno: ((x.miembrosInfo || {})[x.dueno] || {}).nombre || '' }); continue; }
        let txt = ''; for (let i = 0; i < (x.partes || 1); i++) { const p = await f.ref.collection('partes').doc(String(i)).get(); if (p.exists) txt += p.data().d; }
        let proyecto = null; try { proyecto = JSON.parse(txt); } catch (e) { }
        const bit = (await f.ref.collection('bitacora').orderBy('ts', 'desc').limit(2000).get().catch(() => ({ docs: [] }))).docs.map(b => Object.assign({}, b.data(), { ts: isoFecha(b.data().ts) }));
        out.fincasPropias.push({ id: f.id, nombre: x.nombre, miembros: x.miembrosInfo || {}, invitaciones: Object.keys(x.invitaciones || {}), proyecto, bitacoraNube: bit });
      }
    } else out.perfil = (await lget('meta', 'perfilLocal')) || null;
    const ks = await lkeys('proyectos');
    for (const k of ks) { const p = await lget('proyectos', k); if (p && (!p._dueno || p._dueno === dueno()) && !out.fincasPropias.some(f => f.id === k)) out.fincasEnEsteNavegador.push(p); }
    return out;
  }
  /** Fincas que se borrarán o de las que se saldrá si la persona borra su cuenta (para avisarle antes) */
  async function resumenBorrado() {
    if (!nube()) return { propias: [], compartidas: [] };
    const q = await fincasDelUsuario(), propias = [], compartidas = [];
    q.docs.forEach(f => { const x = f.data(); if (x.dueno === user.uid) propias.push({ id: f.id, nombre: x.nombre, otros: Object.keys(x.miembros || {}).filter(u => u !== user.uid).map(u => ((x.miembrosInfo || {})[u] || {}).nombre || ((x.miembrosInfo || {})[u] || {}).email || 'otra persona') }); else compartidas.push({ id: f.id, nombre: x.nombre, rol: x.miembros[user.uid] }); });
    return { propias, compartidas };
  }
  /** Vuelve a pedir la identidad (contraseña, o ventana de Google) antes de una operación sensible */
  async function reautenticar(clave) {
    const u = fb.auth().currentUser; if (!u) throw new Error('No has ingresado.');
    const provs = u.providerData.map(p => p.providerId);
    try {
      if (provs.includes('password') && clave) await u.reauthenticateWithCredential(fb.auth.EmailAuthProvider.credential(u.email, clave));
      else if (provs.includes('google.com')) { const p = new fb.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await u.reauthenticateWithPopup(p); }
      else throw new Error('Escribe tu contraseña para confirmar.');
    } catch (e) { throw e.code ? traducir(e) : e; }
  }
  /** Borra las fincas propias (con todo su contenido), sale de las compartidas, borra el perfil y la cuenta de ingreso */
  async function borrarCuenta(clave, progreso) {
    if (!nube()) throw new Error('Solo se puede borrar una cuenta con ingreso en la nube.');
    const uid = user.uid, avisar = t => { if (progreso) progreso(t); };
    avisar('Confirmando tu identidad…'); await reautenticar(clave);
    const q = await fincasDelUsuario();
    for (const f of q.docs) {
      const x = f.data();
      if (x.dueno === uid) { avisar('Borrando la finca «' + (x.nombre || '') + '»…'); await borrarFincaNube(f.ref); }
      else { avisar('Saliendo de «' + (x.nombre || '') + '»…'); await quitarMiembro(f.id, uid); }
    }
    avisar('Borrando tu perfil…'); await db.doc('usuarios/' + uid).delete().catch(e => { throw traducir(e); });
    avisar('Borrando tu cuenta de ingreso…'); await fb.auth().currentUser.delete().catch(e => { throw traducir(e); });
    try { for (const k of await lkeys('proyectos')) { const p = await lget('proyectos', k); if (p && p._dueno === uid) await borrarCopiaLocal(k); } await ldel('meta', 'ultimo:' + uid); await lput('meta', 'perfilLocal', null); await lput('meta', 'errores', []); } catch (e) { }
    user = null; perfil = null; marcarAceptacion(false);
  }

  /* ---------- Bitácora en la nube (solo se agrega) ---------- */
  async function bitacoraNube(fid, ent) {
    if (!nube() || !['dueno', 'editor'].includes(estado.rol)) return;
    estado.pendBit.push({ fid, ent });
    if (estado.pendBit.length > 300) estado.pendBit.splice(0, estado.pendBit.length - 300);
  }
  async function vaciarBitacora(fid) {
    const lst = estado.pendBit.filter(x => x.fid === fid); if (!lst.length) return;
    estado.pendBit = estado.pendBit.filter(x => x.fid !== fid);
    const b = db.batch(), col = refF(fid).collection('bitacora');
    lst.slice(0, 400).forEach(({ ent }) => b.set(col.doc(), { t: ent.t, u: ent.u, uid: user.uid, e: ent.e || '', s: ent.s, a: ent.a, ts: ts() }));
    try { await b.commit(); cuenta(0, Math.min(lst.length, 400)); } catch (e) { console.warn('bitácora nube', e); estado.pendBit = lst.concat(estado.pendBit); }
  }
  async function leerBitacoraNube(fid, n) {
    if (!nube()) return [];
    const q = await refF(fid).collection('bitacora').orderBy('ts', 'desc').limit(n || 500).get();
    return q.docs.map(d => d.data());
  }

  /* ---------- Errores ---------- */
  let nErr = 0; const vistos = new Set();
  async function logError(info) {
    const msg = String(info.msg || '').slice(0, 500); if (!msg || vistos.has(msg) || nErr >= 20) return; vistos.add(msg); nErr++;
    const ent = { t: new Date().toISOString(), v: String(info.v || '').slice(0, 20), vista: String(info.vista || '').slice(0, 30), msg, stack: String(info.stack || '').slice(0, 2000), ua: navigator.userAgent.slice(0, 200) };
    try { const prev = (await lget('meta', 'errores')) || []; prev.push(ent); await lput('meta', 'errores', prev.slice(-200)); } catch (e) { }
    if (nube() && perfil) { const { t, ...resto } = ent; db.collection('errores').add(Object.assign(resto, { uid: user.uid, email: user.email || '', ts: ts() })).catch(() => { }); }
  }
  async function erroresLocales() { return (await lget('meta', 'errores')) || []; }

  /** Indicador de uso (v2.31): suma lecturas/escrituras del día con incrementos atómicos (plataforma/uso/dias/{AAAA-MM-DD}) */
  let usoHasta = 0;
  async function enviarUso(dia, r, w) {
    if (!nube() || !perfil || !(r || w) || Date.now() < usoHasta) return;
    const inc = fb.firestore.FieldValue.increment;
    try { await db.doc('plataforma/uso/dias/' + dia).set({ r: inc(r | 0), w: inc((w | 0) + 1), u: { [user.uid]: true }, actualizado: ts() }, { merge: true }); }
    catch (e) { usoHasta = Date.now() + 30 * 60000; if (e.code !== 'permission-denied') throw e; /* reglas antiguas: el indicador espera, sin molestar */ }
  }
  /* ---------- Administración ---------- */
  const admin = {
    async usuarios() { const q = await db.collection('usuarios').get(); return q.docs.map(d => Object.assign({ uid: d.id }, d.data(), { creado: fecha(d.data().creado), ultimoIngreso: fecha(d.data().ultimoIngreso) })).sort((a, b) => a.numero - b.numero); },
    async contador() { const d = await db.doc('plataforma/contador').get(); return d.exists ? d.data().n : 0; },
    config: () => leerConfig(),
    async guardarConfig(c) {
      const admins = [...new Set((c.admins || []).map(x => String(x).trim().toLowerCase()).filter(validarCorreo))];
      if (!admins.length) throw new Error('Debe quedar al menos un administrador');
      if (!admins.includes(user.email)) throw new Error('No puedes quitarte a ti mismo de administrador');
      const max = Math.max(0, Math.floor(+c.maxUsuarios || 0));
      await db.doc('plataforma/config').set({ admins, maxUsuarios: max, registroAbierto: !!c.registroAbierto, actualizado: new Date().toISOString() });
      return leerConfig();
    },
    bloquear: (uid, b, nota) => db.doc('usuarios/' + uid).update({ bloqueado: !!b, notaAdmin: String(nota || '').slice(0, 300) }),
    async errores(n) { const q = await db.collection('errores').orderBy('ts', 'desc').limit(n || 200).get(); return q.docs.map(d => Object.assign({ id: d.id }, d.data(), { ts: fecha(d.data().ts) })); },
    borrarError: id => db.collection('errores').doc(id).delete(),
    /** Uso por día (últimos 14): lecturas y escrituras estimadas por los clientes y usuarios distintos */
    async uso() { const q = await db.collection('plataforma/uso/dias').orderBy(fb.firestore.FieldPath.documentId(), 'desc').limit(14).get(); return q.docs.map(d => { const x = d.data(); return { dia: d.id, r: x.r || 0, w: x.w || 0, u: Object.keys(x.u || {}).length }; }); },
    async fincas() { const q = await db.collection('fincas').get(); return q.docs.map(d => { const x = d.data(); return { id: d.id, nombre: x.nombre, dueno: ((x.miembrosInfo || {})[x.dueno] || {}).email || x.dueno, miembros: Object.keys(x.miembros || {}).length, tam: x.tam || 0, actualizado: fecha(x.actualizado) }; }); }
  };
  const fecha = v => v && v.toDate ? v.toDate().toISOString() : (v || '');

  /* ---------- Avisos push (F6): el token de este navegador y las fincas suscritas viven en el perfil del propio usuario ---------- */
  async function leerPush() { if (!nube()) return null; const d = await db.doc('usuarios/' + user.uid).get(); return d.exists ? (d.data().push || null) : null; }
  async function guardarPush(token, fincas) {
    if (!nube()) throw new Error('Necesitas iniciar sesión con tu cuenta.');
    const p = { token: String(token).slice(0, 400), fincas: [...new Set(fincas || [])].slice(0, 30), actualizado: new Date().toISOString() };
    await db.doc('usuarios/' + user.uid).update({ push: p }); if (perfil) perfil.push = p; return p;
  }
  async function quitarPush() { if (!nube()) return; await db.doc('usuarios/' + user.uid).update({ push: fb.firestore.FieldValue.delete() }); if (perfil) delete perfil.push; }
  async function cargarMensajeria() { await IO.loadScript(FB + 'firebase-messaging-compat.js'); return fb.messaging(); }

  async function perfilLocal(p) { if (p === undefined) return await lget('meta', 'perfilLocal'); await lput('meta', 'perfilLocal', p); }
  function setUser(u) { user = u; if (!u || !u.nube) { estado.rol = 'dueno'; estado.rev = null; } }
  async function borrarLocal(id) { await borrarCopiaLocal(id); }

  root.Auth = {
    configurado, initFirebase, onUser, google, correo, recuperar, salir, validarClave, validarCorreo, enviarVerificacion, recargarUsuario, agregarClave, cambiarClave,
    asegurarPerfil, esAdmin, reclamarAdmin, leerConfig, listar, invitaciones, aceptar, rechazar, miembros, invitar, cancelarInvitacion, cambiarRol, quitarMiembro, salirDeFinca,
    TERMINOS_VERSION, marcarAceptacion, necesitaAceptar, reintentarAceptacion, aceptarTerminos, misDatos, resumenBorrado, reautenticar, borrarCuenta,
    enviarUso, guardar, cargar, leerPrecalculo, borrarPrecalculo, asegurar, cargadosTodos, adoptar, nueva, ultimo, borrar, bitacoraNube, vaciarBitacora, leerBitacoraNube, logError, erroresLocales, admin, perfilLocal, setUser, borrarLocal, guardarSesion, sesionOffline, asignarSectores, anotar, vaciarAnotaciones, leerPush, guardarPush, quitarPush, cargarMensajeria,
    get user() { return user; }, get perfil() { return perfil; }, get config() { return config; }, get rol() { return estado.rol; }, get sectores() { return estado.sectores || []; }, get estado() { return estado; }
  };
})(window);
