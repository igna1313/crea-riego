#!/usr/bin/env node
// Water Budget · restaura un respaldo cifrado (ver README → «Respaldo semanal y restauración»).
//   Descifrar a un JSON legible (no toca la nube):  RESPALDO_CLAVE=... node scripts/restaurar.js respaldo.enc --json > respaldo.json
//   Listar su contenido:                            RESPALDO_CLAVE=... node scripts/restaurar.js respaldo.enc --listar
//   Sacar una finca como archivo importable en la aplicación («Importar respaldo»):  ... --finca ID > finca.json
//   Restaurar en Firestore (necesita GOOGLE_APPLICATION_CREDENTIALS):  ... --a-firestore PROYECTO [--finca ID] [--perfiles]
'use strict';
const fs = require('fs'), { descifrar } = require('./respaldo_lib.js');
const CHUNK = 700000;
(async () => {
  const a = process.argv.slice(2), archivo = a[0], op = f => a.includes(f), val = f => a[a.indexOf(f) + 1];
  if (!archivo || !process.env.RESPALDO_CLAVE) { console.error('Uso: RESPALDO_CLAVE=... node scripts/restaurar.js <respaldo.enc> (--json | --listar | --finca ID | --a-firestore PROYECTO [--finca ID] [--perfiles])'); process.exit(2); }
  const R = descifrar(fs.readFileSync(archivo), process.env.RESPALDO_CLAVE);
  if (op('--json')) return process.stdout.write(JSON.stringify(R, null, 1));
  if (op('--listar')) { console.log(`Respaldo del ${R.fecha}: ${R.usuarios.length} perfiles, ${R.fincas.length} fincas`); R.fincas.forEach(f => console.log(`  ${f.id}  ${f.general.nombre}  (${(f.proyecto || '').length} bytes, bitácora ${f.bitacora.length})`)); return; }
  const sel = op('--finca') ? R.fincas.filter(f => f.id === val('--finca')) : R.fincas;
  if (op('--finca') && !op('--a-firestore')) { if (!sel.length) throw new Error('No existe esa finca en el respaldo'); return process.stdout.write(sel[0].proyecto); }
  if (op('--a-firestore')) {
    const admin = require('firebase-admin'); admin.initializeApp({ projectId: val('--a-firestore') }); const db = admin.firestore(), T = admin.firestore.Timestamp;
    const vuelve = x => x && typeof x === 'object' ? (x.__ts ? T.fromDate(new Date(x.__ts)) : Array.isArray(x) ? x.map(vuelve) : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, vuelve(v)]))) : x;
    for (const f of sel) {
      const n = Math.max(1, Math.ceil((f.proyecto || '').length / CHUNK)), ref = db.collection('fincas').doc(f.id);
      await ref.set(vuelve(f.general));
      for (let i = 0; i < n; i++) await ref.collection('partes').doc(String(i)).set({ d: f.proyecto.slice(i * CHUNK, (i + 1) * CHUNK) });
      for (const b of f.bitacora) await ref.collection('bitacora').add(vuelve(b));
      console.log('Finca restaurada:', f.id, f.general.nombre);
    }
    if (op('--perfiles')) for (const u of R.usuarios) { const { uid, ...r } = u; await db.collection('usuarios').doc(uid).set(vuelve(r)); console.log('Perfil restaurado:', uid); }
  }
})().catch(e => { console.error('Error:', e.message); process.exit(1); });
