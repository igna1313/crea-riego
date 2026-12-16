/* Water Budget · F6 · Envío semanal de avisos push (lo ejecuta .github/workflows/avisos.yml).
 * Para cada usuario que activó los avisos (usuarios/{uid}.push = { token, fincas: [...] }) calcula el resumen «Esta semana» de cada finca suscrita
 * y lo envía por Firebase Cloud Messaging (API HTTP v1, vía firebase-admin). Necesita el secreto FIREBASE_SERVICE_ACCOUNT; sin él, no hace nada.
 * AVISOS_SECO=1 calcula y muestra sin enviar. */
'use strict';
const L = require('./avisos_lib.js');
const crudo = process.env.FIREBASE_SERVICE_ACCOUNT || '';
if (!crudo.trim()) { console.log('Sin FIREBASE_SERVICE_ACCOUNT: no se envían avisos.'); process.exit(0); }
const seco = process.env.AVISOS_SECO === '1';
(async () => {
  const admin = require('firebase-admin');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(crudo)) });
  const db = admin.firestore(), msg = admin.messaging(), hoy = new Date().toISOString().slice(0, 10);
  const us = await db.collection('usuarios').where('push.token', '>', '').get();
  let enviados = 0, saltados = 0, muertos = 0;
  console.log(`Usuarios con avisos activados: ${us.size}`);
  for (const u of us.docs) {
    const push = u.get('push') || {}, fincas = Array.isArray(push.fincas) ? push.fincas.slice(0, 30) : [];
    for (const fid of fincas) {
      try {
        const f = await db.collection('fincas').doc(String(fid)).get();
        if (!f.exists || !L.esMiembro(f.data(), u.id)) { saltados++; continue; }
        const ps = await f.ref.collection('partes').get();
        const partes = ps.docs.sort((a, b) => +a.id - +b.id).map(d => d.data());
        const av = L.aviso(L.proyectoDesdePartes(partes), hoy);
        if (!av) { saltados++; continue; }
        if (seco) { console.log(`[seco] ${u.id} · ${fid}: ${av.titulo} · ${av.cuerpo}`); continue; }
        await msg.send(L.mensaje(push.token, av, fid)); enviados++;
      } catch (e) {
        if (L.tokenMuerto(e.code)) { muertos++; await u.ref.update({ push: admin.firestore.FieldValue.delete() }).catch(() => { }); break; }
        console.warn(`No se pudo avisar a ${u.id} (${fid}): ${e.code || e.message}`); saltados++;
      }
    }
  }
  console.log(`Avisos enviados: ${enviados} · omitidos: ${saltados} · tokens vencidos quitados: ${muertos}`);
})().catch(e => { console.error(e); process.exit(1); });
