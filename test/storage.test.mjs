// Reglas de Firebase Storage (C2): solo miembros de la finca; solo dueño/editor escriben; JPEG < 700 KB.
// Ejecutar: firebase emulators:exec --only firestore,storage --project demo-crea "node test/storage.test.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';
const env = await initializeTestEnvironment({ projectId: 'demo-crea',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  storage: { rules: readFileSync(new URL('../storage.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9199 } });
let ok = 0, mal = 0; const caso = async (n, fn) => { try { await fn(); ok++; console.log('  ✓', n); } catch (e) { mal++; console.log('  ✗', n, '→', e.message.split('\n')[0]); } };
await env.withSecurityRulesDisabled(async c => { const { doc, setDoc } = await import('firebase/firestore'); await setDoc(doc(c.firestore(), 'fincas/finca-1'), { nombre: 'x', dueno: 'beto', miembros: { beto: 'dueno', ana: 'editor', luis: 'lector', rosa: 'regador' } }); });
const st = (uid, verif = true) => env.authenticatedContext(uid, { email: uid + '@x.cl', email_verified: verif }).storage();
const jpg = new Uint8Array(1000), R = (s, p) => ref(s, 'fincas/finca-1/fotos/' + p), meta = { contentType: 'image/jpeg' };
await caso('el dueño sube una foto JPEG', () => assertSucceeds(uploadBytes(R(st('beto'), 'f1.abcd1234.jpg'), jpg, meta)));
await caso('un editor sube una foto', () => assertSucceeds(uploadBytes(R(st('ana'), 'f2.abcd1234.jpg'), jpg, meta)));
await caso('un lector no sube', () => assertFails(uploadBytes(R(st('luis'), 'f3.abcd1234.jpg'), jpg, meta)));
await caso('un regador no sube', () => assertFails(uploadBytes(R(st('rosa'), 'f3.abcd1234.jpg'), jpg, meta)));
await caso('un ajeno no sube ni lee', async () => { await assertFails(uploadBytes(R(st('zeta'), 'f4.abcd1234.jpg'), jpg, meta)); await assertFails(getBytes(R(st('zeta'), 'f1.abcd1234.jpg'))); });
await caso('lector y regador leen', async () => { await assertSucceeds(getBytes(R(st('luis'), 'f1.abcd1234.jpg'))); await assertSucceeds(getBytes(R(st('rosa'), 'f1.abcd1234.jpg'))); });
await caso('sin verificar el correo no lee', () => assertFails(getBytes(R(st('beto', false), 'f1.abcd1234.jpg'))));
await caso('no se aceptan archivos que no sean JPEG', () => assertFails(uploadBytes(R(st('beto'), 'f5.abcd1234.jpg'), jpg, { contentType: 'text/html' })));
await caso('no se aceptan fotos de 700 KB o más', () => assertFails(uploadBytes(R(st('beto'), 'f6.abcd1234.jpg'), new Uint8Array(700 * 1024), meta)));
await caso('no se acepta otro nombre ni otra ruta', async () => { await assertFails(uploadBytes(R(st('beto'), 'f7.html'), jpg, meta)); await assertFails(uploadBytes(ref(st('beto'), 'otros/f.jpg'), jpg, meta)); });
await caso('un lector no borra; el editor sí', async () => { await assertFails(deleteObject(R(st('luis'), 'f2.abcd1234.jpg'))); await assertSucceeds(deleteObject(R(st('ana'), 'f2.abcd1234.jpg'))); });
console.log(`\n${ok} correctas, ${mal} con problemas`); await env.cleanup(); process.exit(mal ? 1 : 0);
