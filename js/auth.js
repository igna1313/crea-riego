/* CREA RIEGO · Ingreso (Google / correo con Firebase) y almacenamiento de proyectos */
(function (root) {
  'use strict';
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  let fb = null, user = null, db = null;

  /* ---------- IndexedDB local ---------- */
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
    fb = root.firebase; fb.initializeApp(root.CREA_CONFIG.firebase);
    db = fb.firestore();
    try { await fb.auth().setPersistence(fb.auth.Auth.Persistence.LOCAL); } catch (e) { }
    return true;
  }
  function onUser(cb) {
    if (!fb) return;
    fb.auth().getRedirectResult().catch(() => { });
    fb.auth().onAuthStateChanged(u => { user = u ? { uid: u.uid, email: u.email, nombre: u.displayName || (u.email || '').split('@')[0], foto: u.photoURL, proveedor: (u.providerData[0] || {}).providerId, nube: true } : null; cb(user); });
  }
  async function google() {
    const p = new fb.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    try { await fb.auth().signInWithPopup(p); } catch (e) { if (/popup|operation-not-supported/i.test(e.code || '')) await fb.auth().signInWithRedirect(p); else throw traducir(e); }
  }
  async function correo(email, pass, crear, nombre) {
    try {
      if (crear) { const c = await fb.auth().createUserWithEmailAndPassword(email, pass); if (nombre) await c.user.updateProfile({ displayName: nombre }); }
      else await fb.auth().signInWithEmailAndPassword(email, pass);
    } catch (e) { throw traducir(e); }
  }
  async function recuperar(email) { try { await fb.auth().sendPasswordResetEmail(email); } catch (e) { throw traducir(e); } }
  async function salir() { if (fb) await fb.auth().signOut(); user = null; await lput('meta', 'perfilLocal', null); }
  function traducir(e) {
    const M = { 'auth/invalid-email': 'El correo no es válido.', 'auth/user-not-found': 'No existe una cuenta con ese correo.', 'auth/wrong-password': 'Contraseña incorrecta.', 'auth/invalid-credential': 'Correo o contraseña incorrectos.', 'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Usa "Entrar".', 'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.', 'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.', 'auth/unauthorized-domain': 'Este dominio no está autorizado en Firebase (Authentication → Settings → Authorized domains).', 'auth/network-request-failed': 'Sin conexión a internet.' };
    return new Error(M[e.code] || e.message || String(e));
  }

  /* ---------- Proyectos (local + nube) ---------- */
  const CHUNK = 800000;
  function refProy(id) { return db.collection('usuarios').doc(user.uid).collection('proyectos').doc(id); }
  async function listar() {
    if (user && user.nube && db) {
      const q = await db.collection('usuarios').doc(user.uid).collection('proyectos').get();
      return q.docs.map(d => ({ id: d.id, nombre: d.data().nombre, actualizado: d.data().actualizado })).sort((a, b) => (b.actualizado || '').localeCompare(a.actualizado || ''));
    }
    const ks = await lkeys('proyectos'); const out = [];
    for (const k of ks) { const p = await lget('proyectos', k); if (p && (!p._dueno || p._dueno === dueno())) out.push({ id: k, nombre: p.finca && p.finca.nombre, actualizado: p.actualizado }); }
    return out.sort((a, b) => (b.actualizado || '').localeCompare(a.actualizado || ''));
  }
  function dueno() { return user ? (user.uid || user.email || 'local') : 'local'; }
  async function guardar(P) {
    P.actualizado = new Date().toISOString(); P._dueno = dueno();
    await lput('proyectos', P.id, JSON.parse(JSON.stringify(P)));
    await lput('meta', 'ultimo:' + dueno(), P.id);
    if (user && user.nube && db) {
      const s = JSON.stringify(P), n = Math.ceil(s.length / CHUNK);
      const ref = refProy(P.id), batch = db.batch();
      for (let i = 0; i < n; i++) batch.set(ref.collection('partes').doc(String(i)), { d: s.slice(i * CHUNK, (i + 1) * CHUNK) });
      batch.set(ref, { nombre: P.finca.nombre, actualizado: P.actualizado, partes: n });
      await batch.commit();
      await db.collection('usuarios').doc(user.uid).set({ ultimo: P.id, email: user.email || '', nombre: user.nombre || '' }, { merge: true });
    }
  }
  async function cargar(id) {
    if (user && user.nube && db) {
      try {
        const ref = refProy(id), d = await ref.get();
        if (d.exists) { const n = d.data().partes || 1; let s = ''; for (let i = 0; i < n; i++) { const p = await ref.collection('partes').doc(String(i)).get(); s += p.data().d; } return JSON.parse(s); }
      } catch (e) { console.warn('Nube no disponible, usando copia local', e); }
    }
    return await lget('proyectos', id);
  }
  async function ultimo() {
    if (user && user.nube && db) { try { const d = await db.collection('usuarios').doc(user.uid).get(); if (d.exists && d.data().ultimo) return d.data().ultimo; } catch (e) { } }
    return await lget('meta', 'ultimo:' + dueno());
  }
  async function borrar(id) {
    await ldel('proyectos', id);
    if (user && user.nube && db) { const ref = refProy(id); const ps = await ref.collection('partes').get(); const b = db.batch(); ps.docs.forEach(d => b.delete(d.ref)); b.delete(ref); await b.commit(); }
  }
  async function perfilLocal(p) { if (p === undefined) return await lget('meta', 'perfilLocal'); await lput('meta', 'perfilLocal', p); }
  function setUser(u) { user = u; }

  async function borrarLocal(id) { await ldel('proyectos', id); }
  root.Auth = { borrarLocal, configurado, initFirebase, onUser, google, correo, recuperar, salir, listar, guardar, cargar, ultimo, borrar, perfilLocal, setUser, get user() { return user; } };
})(window);
