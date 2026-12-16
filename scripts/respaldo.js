#!/usr/bin/env node
// Water Budget · exporta Firestore (perfiles, plataforma y fincas) a un JSON cifrado.
// Uso: GOOGLE_APPLICATION_CREDENTIALS=cuenta.json RESPALDO_CLAVE=... node scripts/respaldo.js <proyecto> <salida.enc>
'use strict';
const fs = require('fs'), { cifrar, armar } = require('./respaldo_lib.js');
(async () => {
  const [proyecto, salida] = process.argv.slice(2);
  if (!proyecto || !salida) { console.error('Uso: node scripts/respaldo.js <proyecto> <salida.enc>'); process.exit(2); }
  const admin = require('firebase-admin'); admin.initializeApp({ projectId: proyecto }); const db = admin.firestore();
  const usuarios = (await db.collection('usuarios').get()).docs.map(d => Object.assign({ uid: d.id }, d.data()));
  const plataforma = {}; for (const id of ['contador', 'config']) { const d = await db.doc('plataforma/' + id).get(); if (d.exists) plataforma[id] = d.data(); }
  const fincas = [];
  for (const f of (await db.collection('fincas').get()).docs) {
    const x = f.data(); let texto = '';
    for (let i = 0; i < (x.partes || 1); i++) { const p = await f.ref.collection('partes').doc(String(i)).get(); if (p.exists) texto += p.data().d; }
    const bitacora = (await f.ref.collection('bitacora').get()).docs.map(b => b.data());
    fincas.push({ id: f.id, general: x, proyecto: texto, bitacora });
  }
  const R = armar({ usuarios, plataforma, fincas });
  fs.writeFileSync(salida, cifrar(R, process.env.RESPALDO_CLAVE));
  console.log(`Respaldo listo: ${usuarios.length} perfiles, ${fincas.length} fincas → ${salida} (${fs.statSync(salida).size} bytes)`);
})().catch(e => { console.error('Error:', e.message); process.exit(1); });
