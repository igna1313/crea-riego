/* CREA RIEGO · Cuentas (Google / correo con Firebase), fincas compartidas con permisos, bitácora en la nube y errores */
(function (root) {
  'use strict';
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const ROLES = ['dueno', 'editor', 'lector'];
  const CHUNK = 700000, MAX_PARTES = 12;
  let fb = null, user = null, db = null, perfil = null, config = null;
  const estado = { rol: 'dueno', rev: null, fid: null, pendBit: [] };

  /* ---------- IndexedDB local (modo sin cuenta y copia de respaldo sin conexión) ---------- */
  const IDB = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((res, rej) => {
        try {
          const r = indexedDB.open('crea-riego', 1);
          r.onupgradeneeded = () => { r.result.createObjectStore('proyectos'); r.result.createObjectStore('meta'); };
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
  const mem = { proyectos: new Map(), meta: new Map() };
  async function lget(st, k) { try { return await IDB.get(st, k); } catch (e) { return mem[st].get(k); } }
  async function lput(st, k, v) { try { await IDB.put(st, k, v); } catch (e) { mem[st].set(k, v); } }
  async function ldel(st, k) { try { await IDB.del(st, k); } catch (e) { mem[st].delete(k); } }
  async function lkeys(st) { try { return await IDB.keys(st); } catch (e) { return [...mem[st].keys()]; } }

  /* ---------- Firebase ---------- */
  function configurado() { const c = root.CREA_CONFIG && root.CREA_CONFIG.firebase; return !!(c && c.apiKey && !/PEGAR|TU_/.test(c.apiKey)); }
  async function initFirebase() {
    if (!configurado()) return false;
    await IO.loadScript(FB + 'firebase-app-compat.js');
    await IO.loadScript(FB + 'firebase-auth-compat.js');
    await IO.loadScript(FB + 'firebase-firestore-compat.js');
    fb = root.firebase; if (!fb.apps.length) fb.initializeApp(root.CREA_CONFIG.firebase);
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
    let s = await uref.get();
    await leerConfig();
    if (!s.exists) {
      if (config && config.registroAbierto === false) { const e = new Error('El registro de nuevos usuarios está cerrado. Pide acceso al administrador.'); e.code = 'cerrado'; throw e; }
      try {
        await db.runTransaction(async tx => {
          const cref = db.doc('plataforma/contador'), c = await tx.get(cref), n = (c.exists ? c.data().n : 0) + 1;
          if (config && config.maxUsuarios > 0 && n > config.maxUsuarios) { const e = new Error(`La plataforma llegó a su cupo de ${config.maxUsuarios} usuarios. Pide acceso al administrador.`); e.code = 'cupo'; throw e; }
          tx.set(cref, { n });
          tx.set(uref, { nombre: (user.nombre || '').slice(0, 80), email: user.email, numero: n, creado: ts(), ultimoIngreso: ts(), proveedor: (user.proveedor || '').slice(0, 40) });
        });
      } catch (e) { if (e.code === 'cupo') throw e; if (e.code === 'permission-denied') { const x = new Error('No se pudo crear tu perfil: puede que la plataforma esté sin cupo o con el registro cerrado.'); x.code = 'cupo'; throw x; } throw traducir(e); }
      s = await uref.get();
    } else {
      if (s.data().bloqueado) { const e = new Error('Tu cuenta está bloqueada. Contacta al administrador.'); e.code = 'bloqueado'; throw e; }
      uref.update({ ultimoIngreso: ts() }).catch(() => { });
    }
    perfil = s.data();
    return perfil;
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
        const q = await db.collection('fincas').where(FP('miembros', user.uid), 'in', ROLES).get();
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
      const q = await db.collection('fincas').where(FP('invitaciones', user.email), 'in', ['editor', 'lector']).get();
      return q.docs.map(d => { const x = d.data(); return { id: d.id, nombre: x.nombre, rol: x.invitaciones[user.email], de: ((x.miembrosInfo || {})[x.dueno] || {}).nombre || '' }; });
    } catch (e) { console.warn(e); return []; }
  }
  async function aceptar(fid) { const r = await refF(fid).get(), rol = r.data().invitaciones[user.email]; await refF(fid).update(FP('miembros', user.uid), rol, FP('invitaciones', user.email), fb.firestore.FieldValue.delete(), FP('miembrosInfo', user.uid), { nombre: (user.nombre || '').slice(0, 80), email: user.email }); }
  async function rechazar(fid) { await refF(fid).update(FP('invitaciones', user.email), fb.firestore.FieldValue.delete()); }
  async function miembros(fid) {
    const d = (await refF(fid).get()).data();
    return { miembros: Object.entries(d.miembros).map(([uid, rol]) => Object.assign({ uid, rol }, (d.miembrosInfo || {})[uid] || {})), invitaciones: Object.entries(d.invitaciones || {}).map(([email, rol]) => ({ email, rol })), dueno: d.dueno };
  }
  async function invitar(fid, email, rol) {
    email = String(email || '').trim().toLowerCase();
    if (!validarCorreo(email)) throw new Error('Correo no válido');
    if (!['editor', 'lector'].includes(rol)) throw new Error('Rol no válido');
    if (email === user.email) throw new Error('No puedes invitarte a ti mismo');
    await refF(fid).update(FP('invitaciones', email), rol);
  }
  async function cancelarInvitacion(fid, email) { await refF(fid).update(FP('invitaciones', email), fb.firestore.FieldValue.delete()); }
  async function cambiarRol(fid, uid, rol) { if (!['editor', 'lector'].includes(rol)) throw new Error('Rol no válido'); await refF(fid).update(FP('miembros', uid), rol); }
  async function quitarMiembro(fid, uid) { await refF(fid).update(FP('miembros', uid), fb.firestore.FieldValue.delete(), FP('miembrosInfo', uid), fb.firestore.FieldValue.delete()); }
  async function salirDeFinca(fid) { await quitarMiembro(fid, user.uid); await ldel('proyectos', fid); }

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

  /** Guarda: siempre en este equipo; en la nube con control de versión (si otra persona guardó antes, avisa) */
  async function guardar(P, op) {
    op = op || {};
    if (estado.rol === 'lector' && !op.forzarLocal) { const e = new Error('Tienes acceso de solo lectura a esta finca.'); e.code = 'solo-lectura'; throw e; }
    P.actualizado = new Date().toISOString(); P._dueno = dueno(); P._rol = estado.rol;
    await lput('proyectos', P.id, JSON.parse(JSON.stringify(P)));
    await lput('meta', 'ultimo:' + dueno(), P.id);
    if (!nube()) { if (user && user.sesionOffline) await marcarPendiente(P.id); return { donde: 'local' }; }
    const s = JSON.stringify(P), n = Math.ceil(s.length / CHUNK);
    if (n > MAX_PARTES) { const e = new Error(`La finca es demasiado grande para la nube (${(s.length / 1e6).toFixed(1)} MB). Elimina imágenes antiguas o capas que no uses.`); e.code = 'grande'; throw e; }
    const ref = refF(P.id), nombre = String((P.finca && P.finca.nombre) || 'Finca').slice(0, 120), quien = (user.nombre || user.email || '').slice(0, 80);
    await marcarPendiente(P.id);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { const e = new Error('Sin conexión con la nube. Tus cambios quedaron en este equipo.'); e.code = 'unavailable'; throw e; }
    try {
      const rev = await db.runTransaction(async tx => {
        const d = await tx.get(ref);
        let nuevaRev, antes = 0;
        if (d.exists) {
          const x = d.data(); antes = x.partes || 0;
          if (!op.sobrescribir && estado.rev != null && estado.fid === P.id && x.rev !== estado.rev) { const e = new Error('conflicto'); e.code = 'conflicto'; e.por = x.actualizadoPor; e.cuando = x.actualizado && x.actualizado.toDate ? x.actualizado.toDate() : null; throw e; }
          nuevaRev = x.rev + 1;
          tx.update(ref, { nombre, actualizado: ts(), actualizadoPor: quien, partes: n, rev: nuevaRev, tam: s.length });
        } else {
          nuevaRev = 1;
          tx.set(ref, { nombre, dueno: user.uid, miembros: { [user.uid]: 'dueno' }, miembrosInfo: { [user.uid]: { nombre: quien, email: user.email } }, invitaciones: {}, creado: ts(), actualizado: ts(), actualizadoPor: quien, partes: n, rev: 1, tam: s.length });
        }
        for (let i = 0; i < n; i++) tx.set(ref.collection('partes').doc(String(i)), { d: s.slice(i * CHUNK, (i + 1) * CHUNK) });
        for (let i = n; i < antes; i++) tx.delete(ref.collection('partes').doc(String(i)));
        return nuevaRev;
      });
      estado.rev = rev; estado.fid = P.id; estado.pendienteLocal = false;
      await ldel('meta', 'pendiente:' + P.id); await lput('meta', 'rev:' + P.id, rev);
      db.doc('usuarios/' + user.uid).update({ ultimaFinca: P.id, ultimoIngreso: ts() }).catch(() => { });
      await vaciarBitacora(P.id);
      return { donde: 'nube', rev };
    } catch (e) { if (e.code === 'conflicto') { await ldel('meta', 'pendiente:' + P.id); throw e; } if (e.code === 'permission-denied') await ldel('meta', 'pendiente:' + P.id); throw traducir(e); }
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
          const modo = SS() && (x.miembros[user.uid] || 'lector') !== 'lector' ? SS().decidirCarga(pend, !!loc, x.rev) : 'nube';
          if (modo === 'local') { loc.id = id; estado.rol = x.miembros[user.uid]; estado.rev = x.rev; estado.fid = id; estado.pendBit = []; estado.pendienteLocal = true; estado.fusionados = 0; await lput('meta', 'ultimo:' + dueno(), id); return loc; }
          for (let i = 0; i < (x.partes || 1); i++) { const p = await ref.collection('partes').doc(String(i)).get(); if (!p.exists) throw new Error('Datos incompletos en la nube'); s += p.data().d; }
          const P = JSON.parse(s); P.id = id;
          if (solo) return P;
          estado.pendienteLocal = false; estado.fusionados = 0;
          if (modo === 'fusionar') { estado.fusionados = SS().fusionarRegistros(P, loc); estado.pendienteLocal = true; }
          await lput('meta', 'rev:' + id, x.rev);
          estado.rol = x.miembros[user.uid] || 'lector'; estado.rev = x.rev; estado.fid = id; estado.pendBit = [];
          P._rol = estado.rol; await lput('proyectos', id, JSON.parse(JSON.stringify(P)));
          await lput('meta', 'ultimo:' + dueno(), id);
          db.doc('usuarios/' + user.uid).update({ ultimaFinca: id }).catch(() => { });
          return P;
        }
      } catch (e) { console.warn('Nube no disponible, usando copia local', e); }
    }
    const P = await lget('proyectos', id);
    if (P && solo) return P;
    if (P) { estado.rol = P._rol || 'dueno'; estado.fid = id; if (!nube()) estado.rev = null; }
    return P;
  }
  /** Prepara una finca nueva (aún sin guardar): el usuario es dueño */
  function nueva(P) { estado.rol = 'dueno'; estado.rev = null; estado.fid = P.id; estado.pendBit = []; }
  async function ultimo() {
    if (nube()) { try { const d = await db.doc('usuarios/' + user.uid).get(); if (d.exists && d.data().ultimaFinca) return d.data().ultimaFinca; } catch (e) { } }
    return await lget('meta', 'ultimo:' + dueno());
  }
  async function borrar(id) {
    await ldel('proyectos', id);
    if (nube()) { const ref = refF(id); const d = await ref.get(); if (!d.exists) return; const ps = await ref.collection('partes').get(); const b = db.batch(); ps.docs.forEach(x => b.delete(x.ref)); b.delete(ref); await b.commit(); }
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
    try { await b.commit(); } catch (e) { console.warn('bitácora nube', e); estado.pendBit = lst.concat(estado.pendBit); }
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
  async function borrarLocal(id) { await ldel('proyectos', id); }

  root.Auth = {
    configurado, initFirebase, onUser, google, correo, recuperar, salir, validarClave, validarCorreo, enviarVerificacion, recargarUsuario, agregarClave, cambiarClave,
    asegurarPerfil, esAdmin, reclamarAdmin, leerConfig, listar, invitaciones, aceptar, rechazar, miembros, invitar, cancelarInvitacion, cambiarRol, quitarMiembro, salirDeFinca,
    guardar, cargar, nueva, ultimo, borrar, bitacoraNube, vaciarBitacora, leerBitacoraNube, logError, erroresLocales, admin, perfilLocal, setUser, borrarLocal, guardarSesion, sesionOffline, leerPush, guardarPush, quitarPush, cargarMensajeria,
    get user() { return user; }, get perfil() { return perfil; }, get config() { return config; }, get rol() { return estado.rol; }, get estado() { return estado; }
  };
})(window);
