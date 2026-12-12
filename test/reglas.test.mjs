// Pruebas de las reglas de Firestore con el emulador.
// Ejecutar: firebase emulators:exec --only firestore --project demo-crea "node test/reglas.test.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, getDocs, query, where, runTransaction, serverTimestamp, deleteField, FieldPath } from 'firebase/firestore';

const env = await initializeTestEnvironment({ projectId: 'demo-crea', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':')[0], port: +(process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':')[1] } });
let ok = 0, mal = 0;
async function caso(nombre, fn) { try { await fn(); ok++; console.log('  ✓', nombre); } catch (e) { mal++; console.log('  ✗', nombre, '→', e.message.split('\n')[0]); } }
const ctx = (uid, email, verif = true) => env.authenticatedContext(uid, { email, email_verified: verif }).firestore();

async function registrar(db, uid, email, nombre) {
  return runTransaction(db, async tx => {
    const c = doc(db, 'plataforma/contador'), s = await tx.get(c), n = (s.exists() ? s.data().n : 0) + 1;
    tx.set(c, { n });
    tx.set(doc(db, 'usuarios', uid), { nombre, email, numero: n, creado: serverTimestamp(), ultimoIngreso: serverTimestamp(), proveedor: 'password' });
    return n;
  });
}
const fincaNueva = (uid, nombre) => ({ nombre: nombre || 'Viña', dueno: uid, miembros: { [uid]: 'dueno' }, miembrosInfo: { [uid]: { nombre: 'x', email: 'x' } }, invitaciones: {}, creado: serverTimestamp(), actualizado: serverTimestamp(), actualizadoPor: 'Ana', partes: 1, rev: 1, tam: 10 });

await env.clearFirestore();
const ana = ctx('ana', 'ana@campo.cl'), beto = ctx('beto', 'beto@campo.cl'), carla = ctx('carla', 'carla@campo.cl'), sinVerif = ctx('zz', 'zz@x.cl', false), anon = env.unauthenticatedContext().firestore();

console.log('Perfiles y número de usuario');
await caso('sin verificar el correo no puede crear perfil', () => assertFails(registrar(sinVerif, 'zz', 'zz@x.cl', 'Z')));
await caso('Ana se registra con N° 1', async () => { const n = await assertSucceeds(registrar(ana, 'ana', 'ana@campo.cl', 'Ana')); if (n !== 1) throw new Error('n=' + n); });
await caso('Beto se registra con N° 2', async () => { const n = await assertSucceeds(registrar(beto, 'beto', 'beto@campo.cl', 'Beto')); if (n !== 2) throw new Error('n=' + n); });
await caso('no se puede saltar el contador', () => assertFails(runTransaction(carla, async tx => { tx.set(doc(carla, 'plataforma/contador'), { n: 10 }); tx.set(doc(carla, 'usuarios/carla'), { nombre: 'C', email: 'carla@campo.cl', numero: 10, creado: serverTimestamp(), ultimoIngreso: serverTimestamp(), proveedor: 'p' }); })));
await caso('no se puede crear perfil con correo ajeno', () => assertFails(runTransaction(carla, async tx => { const s = await tx.get(doc(carla, 'plataforma/contador')); const n = s.data().n + 1; tx.set(doc(carla, 'plataforma/contador'), { n }); tx.set(doc(carla, 'usuarios/carla'), { nombre: 'C', email: 'ana@campo.cl', numero: n, creado: serverTimestamp(), ultimoIngreso: serverTimestamp(), proveedor: 'p' }); })));
await caso('Beto no puede leer el perfil de Ana', () => assertFails(getDoc(doc(beto, 'usuarios/ana'))));
await caso('Ana no puede darse otro número', () => assertFails(updateDoc(doc(ana, 'usuarios/ana'), { numero: 99 })));
await caso('Ana cambia su nombre', () => assertSucceeds(updateDoc(doc(ana, 'usuarios/ana'), { nombre: 'Ana P.' })));
const tokPush = 'fcm-token-de-prueba-0123456789abcdef';
await caso('Ana activa sus avisos push (token y fincas)', () => assertSucceeds(updateDoc(doc(ana, 'usuarios/ana'), { push: { token: tokPush, fincas: ['finca-ana'], actualizado: '2026-12-12T10:00:00Z' } })));
await caso('Beto no puede poner avisos push en el perfil de Ana', () => assertFails(updateDoc(doc(beto, 'usuarios/ana'), { push: { token: tokPush, fincas: [], actualizado: 'x' } })));
await caso('el aviso push no admite campos extra', () => assertFails(updateDoc(doc(ana, 'usuarios/ana'), { push: { token: tokPush, fincas: [], actualizado: 'x', admin: true } })));
await caso('el aviso push no admite un token enorme ni vacío', async () => { await assertFails(updateDoc(doc(ana, 'usuarios/ana'), { push: { token: 'x'.repeat(500), fincas: [], actualizado: 'x' } })); await assertFails(updateDoc(doc(ana, 'usuarios/ana'), { push: { token: 'x', fincas: [], actualizado: 'x' } })); });
await caso('el aviso push no admite más de 30 fincas', () => assertFails(updateDoc(doc(ana, 'usuarios/ana'), { push: { token: tokPush, fincas: Array.from({ length: 31 }, (_, i) => 'f' + i), actualizado: 'x' } })));
await caso('Ana desactiva sus avisos push', () => assertSucceeds(updateDoc(doc(ana, 'usuarios/ana'), { push: deleteField() })));
await caso('anónimo no lee nada', () => assertFails(getDoc(doc(anon, 'usuarios/ana'))));

console.log('Administración');
await caso('Beto (N° 2) no puede reclamar la administración', () => assertFails(setDoc(doc(beto, 'plataforma/config'), { admins: ['beto@campo.cl'], maxUsuarios: 0, registroAbierto: true })));
await caso('Ana (N° 1) no puede poner a otro como admin al crear', () => assertFails(setDoc(doc(ana, 'plataforma/config'), { admins: ['beto@campo.cl'], maxUsuarios: 0, registroAbierto: true })));
await caso('Ana (N° 1) reclama la administración', () => assertSucceeds(setDoc(doc(ana, 'plataforma/config'), { admins: ['ana@campo.cl'], maxUsuarios: 0, registroAbierto: true })));
await caso('Beto no puede cambiar la configuración', () => assertFails(updateDoc(doc(beto, 'plataforma/config'), { maxUsuarios: 1000 })));
await caso('Ana (admin) lista usuarios', () => assertSucceeds(getDocs(collection(ana, 'usuarios'))));
await caso('Beto no lista usuarios', () => assertFails(getDocs(collection(beto, 'usuarios'))));
await caso('Ana fija cupo de 3 usuarios', () => assertSucceeds(updateDoc(doc(ana, 'plataforma/config'), { maxUsuarios: 3 })));
await caso('Carla entra (N° 3, dentro del cupo)', () => assertSucceeds(registrar(carla, 'carla', 'carla@campo.cl', 'Carla')));
const dani = ctx('dani', 'dani@campo.cl');
await caso('Dani queda fuera del cupo (N° 4)', () => assertFails(registrar(dani, 'dani', 'dani@campo.cl', 'Dani')));
await caso('admin bloquea a Carla', () => assertSucceeds(updateDoc(doc(ana, 'usuarios/carla'), { bloqueado: true })));
await caso('Carla bloqueada no puede crear fincas', () => assertFails(setDoc(doc(carla, 'fincas/finca-carla'), fincaNueva('carla'))));
await caso('admin desbloquea a Carla', () => assertSucceeds(updateDoc(doc(ana, 'usuarios/carla'), { bloqueado: false })));
await caso('admin no puede cambiar el nombre de Carla', () => assertFails(updateDoc(doc(ana, 'usuarios/carla'), { nombre: 'X' })));

console.log('Fincas y permisos');
await caso('Beto (usuario común) consulta si existe una finca nueva', () => assertSucceeds(getDoc(doc(beto, 'fincas/finca-beto'))));
await caso('Beto crea su finca en una transacción (como la aplicación)', () => assertSucceeds(runTransaction(beto, async tx => { const d = await tx.get(doc(beto, 'fincas/finca-beto')); if (d.exists()) throw new Error('ya existe'); tx.set(doc(beto, 'fincas/finca-beto'), fincaNueva('beto', 'Viña Beto')); tx.set(doc(beto, 'fincas/finca-beto/partes/0'), { d: '{}' }); })));
await caso('no se puede crear finca a nombre de otro', () => assertFails(setDoc(doc(ana, 'fincas/f-falsa'), fincaNueva('beto'))));
await caso('Carla (no es miembro) no lee la finca de Beto', () => assertFails(getDoc(doc(carla, 'fincas/finca-beto'))));
await caso('Carla no lee las partes de la finca de Beto', () => assertFails(getDoc(doc(carla, 'fincas/finca-beto/partes/0'))));
await caso('Carla no puede listar todas las fincas', () => assertFails(getDocs(collection(carla, 'fincas'))));
await caso('Ana (admin) ve los datos generales de la finca', () => assertSucceeds(getDoc(doc(ana, 'fincas/finca-beto'))));
await caso('Beto guarda contenido subiendo versión', () => assertSucceeds(updateDoc(doc(beto, 'fincas/finca-beto'), { rev: 2, actualizado: serverTimestamp(), partes: 1, actualizadoPor: 'Beto' })));
await caso('no puede guardar sin subir la versión (conflicto)', () => assertFails(updateDoc(doc(beto, 'fincas/finca-beto'), { rev: 2, actualizado: serverTimestamp(), actualizadoPor: 'Beto' })));
await caso('Beto escribe una parte', () => assertSucceeds(setDoc(doc(beto, 'fincas/finca-beto/partes/0'), { d: '{"x":1}' })));
await caso('el admin NO lee el contenido de la finca', () => assertFails(getDoc(doc(ana, 'fincas/finca-beto/partes/0'))));
const PZ = () => ({ i: 0, n: 1, z: 1, h: '0123456789abcdef', d: 'H4sIAAAA' }), PID = 'mapa-1.0123456789abcdef.0';
await caso('Beto (dueño) escribe una pieza en mapas/series/sondas/fotos/cem', async () => { for (const t of ['mapas', 'series', 'sondas', 'fotos', 'cem']) await assertSucceeds(setDoc(doc(beto, 'fincas/finca-beto/' + t + '/' + PID), PZ())); });
await caso('pieza con campos de más se rechaza', () => assertFails(setDoc(doc(beto, 'fincas/finca-beto/mapas/x.0123456789abcdef.1'), Object.assign(PZ(), { extra: 1 }))));
await caso('pieza con id mal formado se rechaza', () => assertFails(setDoc(doc(beto, 'fincas/finca-beto/mapas/sin-hash'), PZ())));
await caso('pieza de más de 900 000 caracteres se rechaza', () => assertFails(setDoc(doc(beto, 'fincas/finca-beto/mapas/g.0123456789abcdef.0'), Object.assign(PZ(), { d: 'x'.repeat(900001) }))));
await caso('pieza con índice fuera de rango se rechaza', () => assertFails(setDoc(doc(beto, 'fincas/finca-beto/mapas/g.0123456789abcdef.0'), Object.assign(PZ(), { i: 3, n: 2 }))));
await caso('subcolección desconocida se rechaza', () => assertFails(setDoc(doc(beto, 'fincas/finca-beto/otros/' + PID), PZ())));
await caso('Carla (ajena) no lee ni escribe piezas', async () => { await assertFails(getDoc(doc(carla, 'fincas/finca-beto/mapas/' + PID))); await assertFails(setDoc(doc(carla, 'fincas/finca-beto/mapas/c.0123456789abcdef.0'), PZ())); });
await caso('el admin NO lee las piezas', () => assertFails(getDoc(doc(ana, 'fincas/finca-beto/mapas/' + PID))));
await caso('Beto invita a Ana como lectora', () => assertSucceeds(updateDoc(doc(beto, 'fincas/finca-beto'), new FieldPath('invitaciones', 'ana@campo.cl'), 'lector')));
await caso('no se puede invitar como dueño', () => assertFails(updateDoc(doc(beto, 'fincas/finca-beto'), new FieldPath('invitaciones', 'x@y.cl'), 'dueno')));
await caso('Ana busca sus invitaciones', () => assertSucceeds(getDocs(query(collection(ana, 'fincas'), where(new FieldPath('invitaciones', 'ana@campo.cl'), 'in', ['editor', 'lector'])))));
await caso('Ana no puede aceptar como editora (la invitaron de lectora)', () => assertFails(updateDoc(doc(ana, 'fincas/finca-beto'), new FieldPath('miembros', 'ana'), 'editor', new FieldPath('invitaciones', 'ana@campo.cl'), deleteField(), new FieldPath('miembrosInfo', 'ana'), { nombre: 'Ana', email: 'ana@campo.cl' })));
await caso('Ana acepta como lectora', () => assertSucceeds(updateDoc(doc(ana, 'fincas/finca-beto'), new FieldPath('miembros', 'ana'), 'lector', new FieldPath('invitaciones', 'ana@campo.cl'), deleteField(), new FieldPath('miembrosInfo', 'ana'), { nombre: 'Ana', email: 'ana@campo.cl' })));
await caso('Ana lee la finca y sus partes', async () => { await assertSucceeds(getDoc(doc(ana, 'fincas/finca-beto'))); await assertSucceeds(getDoc(doc(ana, 'fincas/finca-beto/partes/0'))); });
await caso('Ana lista sus fincas', () => assertSucceeds(getDocs(query(collection(ana, 'fincas'), where(new FieldPath('miembros', 'ana'), 'in', ['dueno', 'editor', 'lector'])))));
await caso('Ana (lectora) no puede guardar contenido', () => assertFails(updateDoc(doc(ana, 'fincas/finca-beto'), { rev: 3, actualizado: serverTimestamp(), actualizadoPor: 'Ana' })));
await caso('Ana (lectora) no puede escribir partes', () => assertFails(setDoc(doc(ana, 'fincas/finca-beto/partes/0'), { d: 'hack' })));
await caso('Ana (lectora) lee piezas pero no las escribe ni borra', async () => { await assertSucceeds(getDoc(doc(ana, 'fincas/finca-beto/fotos/' + PID))); await assertSucceeds(getDocs(collection(ana, 'fincas/finca-beto/cem'))); await assertFails(setDoc(doc(ana, 'fincas/finca-beto/fotos/z.0123456789abcdef.0'), PZ())); await assertFails(deleteDoc(doc(ana, 'fincas/finca-beto/fotos/' + PID))); });
await caso('Ana (lectora) no puede subirse a editora', () => assertFails(updateDoc(doc(ana, 'fincas/finca-beto'), new FieldPath('miembros', 'ana'), 'editor')));
await caso('Beto la sube a editora', () => assertSucceeds(updateDoc(doc(beto, 'fincas/finca-beto'), new FieldPath('miembros', 'ana'), 'editor')));
await caso('Ana (editora) guarda contenido', () => assertSucceeds(updateDoc(doc(ana, 'fincas/finca-beto'), { rev: 3, actualizado: serverTimestamp(), actualizadoPor: 'Ana' })));
await caso('Ana (editora) escribe y borra piezas', async () => { await assertSucceeds(setDoc(doc(ana, 'fincas/finca-beto/series/e.0123456789abcdef.0'), PZ())); await assertSucceeds(deleteDoc(doc(ana, 'fincas/finca-beto/series/e.0123456789abcdef.0'))); });
await caso('Ana (editora) no puede cambiar miembros', () => assertFails(updateDoc(doc(ana, 'fincas/finca-beto'), new FieldPath('invitaciones', 'z@z.cl'), 'editor')));
await caso('Beto no puede nombrar otro dueño', () => assertFails(updateDoc(doc(beto, 'fincas/finca-beto'), new FieldPath('miembros', 'ana'), 'dueno')));
await caso('Ana (editora) no puede borrar la finca', () => assertFails(deleteDoc(doc(ana, 'fincas/finca-beto'))));

console.log('Bitácora y errores');
const ent = u => ({ t: new Date().toISOString(), u, uid: u === 'Ana' ? 'ana' : 'beto', e: '', s: 'Agua', a: 'acciones 30 → 40', ts: serverTimestamp() });
await caso('Ana (editora) agrega a la bitácora', () => assertSucceeds(addDoc(collection(ana, 'fincas/finca-beto/bitacora'), ent('Ana'))));
await caso('no se puede firmar como otro', () => assertFails(addDoc(collection(ana, 'fincas/finca-beto/bitacora'), Object.assign(ent('Ana'), { uid: 'beto' }))));
await caso('no se puede inventar la hora del servidor', () => assertFails(addDoc(collection(ana, 'fincas/finca-beto/bitacora'), Object.assign(ent('Ana'), { ts: new Date(2020, 0, 1) }))));
await caso('nadie puede borrar la bitácora', async () => { const q = await getDocs(collection(beto, 'fincas/finca-beto/bitacora')); await assertFails(deleteDoc(q.docs[0].ref)); });
await caso('Beto registra un error', () => assertSucceeds(addDoc(collection(beto, 'errores'), { uid: 'beto', email: 'beto@campo.cl', ts: serverTimestamp(), v: '1', vista: 'agua', msg: 'x', stack: '', ua: 'test' })));
await caso('usuario sin verificar no puede registrar errores', () => assertFails(addDoc(collection(sinVerif, 'errores'), { uid: 'zz', email: 'zz@x.cl', ts: serverTimestamp(), v: '1', vista: 'x', msg: 'spam', stack: '', ua: 't' })));
await caso('Beto no lee los errores', () => assertFails(getDocs(collection(beto, 'errores'))));
await caso('el admin lee los errores', () => assertSucceeds(getDocs(collection(ana, 'errores'))));

console.log('Regador (rol por sector)');
const anot = (o) => { const x = Object.assign({ sid: 's1', tipo: 'riego', fecha: '2026-12-12', uid: 'carla', u: 'Carla', ts: serverTimestamp(), horas: 4 }, o || {}); Object.keys(x).forEach(k => x[k] === undefined && delete x[k]); return x; };
const colA = 'fincas/finca-beto/anotaciones';
await caso('Beto invita a Carla como regadora', () => assertSucceeds(updateDoc(doc(beto, 'fincas/finca-beto'), new FieldPath('invitaciones', 'carla@campo.cl'), 'regador')));
await caso('Carla acepta como regadora', () => assertSucceeds(updateDoc(doc(carla, 'fincas/finca-beto'), new FieldPath('miembros', 'carla'), 'regador', new FieldPath('invitaciones', 'carla@campo.cl'), deleteField(), new FieldPath('miembrosInfo', 'carla'), { nombre: 'Carla', email: 'carla@campo.cl' })));
await caso('la regadora ve la finca y sus partes', async () => { await assertSucceeds(getDoc(doc(carla, 'fincas/finca-beto'))); await assertSucceeds(getDoc(doc(carla, 'fincas/finca-beto/partes/0'))); });
await caso('la regadora lista sus fincas', () => assertSucceeds(getDocs(query(collection(carla, 'fincas'), where(new FieldPath('miembros', 'carla'), 'in', ['dueno', 'editor', 'lector', 'regador'])))));
await caso('la regadora no puede editar sectores ni la oferta (guardar contenido)', () => assertFails(updateDoc(doc(carla, 'fincas/finca-beto'), { rev: 4, actualizado: serverTimestamp(), actualizadoPor: 'Carla', partes: 1 })));
await caso('la regadora no puede escribir partes (sectores, oferta, registros)', () => assertFails(setDoc(doc(carla, 'fincas/finca-beto/partes/0'), { d: 'hack' })));
await caso('la regadora no puede asignarse sectores', () => assertFails(updateDoc(doc(carla, 'fincas/finca-beto'), new FieldPath('miembrosSectores', 'carla'), ['s1', 's2', 's3'])));
await caso('la regadora no puede subirse a editora', () => assertFails(updateDoc(doc(carla, 'fincas/finca-beto'), new FieldPath('miembros', 'carla'), 'editor')));
await caso('la regadora no escribe en la bitácora', () => assertFails(addDoc(collection(carla, 'fincas/finca-beto/bitacora'), { t: new Date().toISOString(), u: 'Carla', uid: 'carla', e: '', s: 'Agua', a: 'x', ts: serverTimestamp() })));
await caso('sin sectores asignados la regadora no puede anotar', () => assertFails(addDoc(collection(carla, colA), anot())));
await caso('Beto (dueño) asigna los sectores s1 y s2 a Carla', () => assertSucceeds(updateDoc(doc(beto, 'fincas/finca-beto'), new FieldPath('miembrosSectores', 'carla'), ['s1', 's2'])));
await caso('Ana (editora) no puede asignar sectores', () => assertFails(updateDoc(doc(ana, 'fincas/finca-beto'), new FieldPath('miembrosSectores', 'carla'), ['s1', 's2', 's3'])));
await caso('Carla anota un riego en su sector s1', () => assertSucceeds(addDoc(collection(carla, colA), anot())));
await caso('Carla anota una medición en s2', () => assertSucceeds(addDoc(collection(carla, colA), anot({ sid: 's2', tipo: 'lectura', variable: 'Largo de brote', valor: 62, unidad: 'cm', horas: undefined }))));
await caso('Carla anota una visita (observación) en s2', () => assertSucceeds(addDoc(collection(carla, colA), anot({ sid: 's2', tipo: 'observacion', nota: 'Goteros tapados', severidad: 'media', horas: undefined }))));
await caso('Carla no puede anotar en el sector s3 (no asignado)', () => assertFails(addDoc(collection(carla, colA), anot({ sid: 's3' }))));
await caso('no se puede anotar a nombre de otro', () => assertFails(addDoc(collection(carla, colA), anot({ uid: 'beto' }))));
await caso('no se puede inventar la hora', () => assertFails(addDoc(collection(carla, colA), anot({ ts: new Date(2020, 0, 1) }))));
await caso('la regadora no puede anotar fertilizaciones ni otros tipos', () => assertFails(addDoc(collection(carla, colA), anot({ tipo: 'fertilizacion' }))));
await caso('no se admiten campos extra en la anotación', () => assertFails(addDoc(collection(carla, colA), anot({ rol: 'dueno' }))));
await caso('no se admiten valores fuera de rango (horas > 48)', () => assertFails(addDoc(collection(carla, colA), anot({ horas: 100 }))));
await caso('la fecha debe ser AAAA-MM-DD', () => assertFails(addDoc(collection(carla, colA), anot({ fecha: '12/12/2026' }))));
await caso('las anotaciones no se editan', async () => { const q = await getDocs(collection(carla, colA)); await assertFails(updateDoc(q.docs[0].ref, { horas: 1 })); });
await caso('la regadora no borra anotaciones', async () => { const q = await getDocs(collection(carla, colA)); await assertFails(deleteDoc(q.docs[0].ref)); });
await caso('Ana (editora) no crea anotaciones de regador', () => assertFails(addDoc(collection(ana, colA), anot({ uid: 'ana', u: 'Ana' }))));
await caso('Ana (editora) lee las anotaciones', async () => { const q = await assertSucceeds(getDocs(collection(ana, colA))); if (q.size !== 3) throw new Error('size=' + q.size); });
await caso('alguien de afuera no lee las anotaciones', () => assertFails(getDocs(collection(dani, colA))));
await caso('Ana (editora) consolida y borra una anotación', async () => { const q = await getDocs(collection(ana, colA)); await assertSucceeds(deleteDoc(q.docs[0].ref)); });
await caso('Beto quita los sectores de Carla: ya no puede anotar', async () => { await assertSucceeds(updateDoc(doc(beto, 'fincas/finca-beto'), new FieldPath('miembrosSectores', 'carla'), deleteField())); await assertFails(addDoc(collection(carla, colA), anot())); });
await caso('una regadora sale de la finca', () => assertSucceeds(updateDoc(doc(carla, 'fincas/finca-beto'), new FieldPath('miembros', 'carla'), deleteField(), new FieldPath('miembrosInfo', 'carla'), deleteField())));

console.log('Indicador de uso');
const hoyStr = new Date().toISOString().slice(0, 10);
await caso('Beto suma su uso del día (crea el documento)', () => assertSucceeds(setDoc(doc(beto, 'plataforma/uso/dias/' + hoyStr), { r: 30, w: 4, u: { beto: true }, actualizado: serverTimestamp() }, { merge: true })));
await caso('Ana (admin y otro usuario) suma al mismo día', () => assertSucceeds(updateDoc(doc(ana, 'plataforma/uso/dias/' + hoyStr), { r: 50, w: 6, 'u.ana': true, actualizado: serverTimestamp() })));
await caso('no se puede restar ni inflar el uso', async () => { await assertFails(updateDoc(doc(beto, 'plataforma/uso/dias/' + hoyStr), { r: 1, actualizado: serverTimestamp() })); await assertFails(updateDoc(doc(beto, 'plataforma/uso/dias/' + hoyStr), { r: 60000, actualizado: serverTimestamp() })); });
await caso('no se puede anotar a otro usuario como activo', () => assertFails(updateDoc(doc(beto, 'plataforma/uso/dias/' + hoyStr), { 'u.zeta': true, actualizado: serverTimestamp() })));
await caso('no se puede escribir un día futuro ni un id raro', async () => { await assertFails(setDoc(doc(beto, 'plataforma/uso/dias/2099-01-01'), { r: 1, w: 1, u: { beto: true }, actualizado: serverTimestamp() })); await assertFails(setDoc(doc(beto, 'plataforma/uso/dias/x'), { r: 1, w: 1, u: { beto: true }, actualizado: serverTimestamp() })); });
await caso('solo el administrador lee el uso', async () => { await assertSucceeds(getDocs(collection(ana, 'plataforma/uso/dias'))); await assertFails(getDocs(collection(beto, 'plataforma/uso/dias'))); });
await caso('nadie borra el uso', () => assertFails(deleteDoc(doc(ana, 'plataforma/uso/dias/' + hoyStr))));

console.log('Bloqueo y salida');
await caso('Ana sale de la finca de Beto', () => assertSucceeds(updateDoc(doc(ana, 'fincas/finca-beto'), new FieldPath('miembros', 'ana'), deleteField(), new FieldPath('miembrosInfo', 'ana'), deleteField())));
await caso('Carla (activa) crea su finca', () => assertSucceeds(setDoc(doc(carla, 'fincas/finca-carla'), fincaNueva('carla'))));
await caso('admin vuelve a bloquear a Carla', () => assertSucceeds(updateDoc(doc(ana, 'usuarios/carla'), { bloqueado: true })));
await caso('Carla bloqueada no lee ni su propia finca', () => assertFails(getDoc(doc(carla, 'fincas/finca-carla'))));
await caso('Beto borra su finca', () => assertSucceeds(deleteDoc(doc(beto, 'fincas/finca-beto'))));
console.log('Ley 21.719: aceptación de términos, descarga y borrado de cuenta');
await caso('Ana sube el cupo para las pruebas siguientes', () => assertSucceeds(updateDoc(doc(ana, 'plataforma/config'), { maxUsuarios: 0 })));
const eva = ctx('eva', 'eva@campo.cl'), fede = ctx('fede', 'fede@campo.cl');
const registrarT = (db, uid, email, extra) => runTransaction(db, async tx => {
  const c = doc(db, 'plataforma/contador'), s = await tx.get(c), n = (s.exists() ? s.data().n : 0) + 1;
  tx.set(c, { n });
  tx.set(doc(db, 'usuarios', uid), Object.assign({ nombre: uid, email, numero: n, creado: serverTimestamp(), ultimoIngreso: serverTimestamp(), proveedor: 'password' }, extra));
});
await caso('el perfil nuevo guarda versión y fecha de aceptación', () => assertSucceeds(registrarT(eva, 'eva', 'eva@campo.cl', { terminosVersion: '2026-12', terminosFecha: serverTimestamp() })));
await caso('la fecha de aceptación no puede ser inventada', () => assertFails(registrarT(fede, 'fede', 'fede@campo.cl', { terminosVersion: '2026-12', terminosFecha: new Date('2020-01-01') })));
await caso('la versión aceptada no puede ser un texto enorme', () => assertFails(registrarT(fede, 'fede', 'fede@campo.cl', { terminosVersion: 'x'.repeat(40), terminosFecha: serverTimestamp() })));
await caso('no se aceptan otros campos en el perfil nuevo', () => assertFails(registrarT(fede, 'fede', 'fede@campo.cl', { terminosVersion: '2026-12', terminosFecha: serverTimestamp(), admin: true })));
await caso('Fede se registra (sin aceptación aún)', () => assertSucceeds(registrarT(fede, 'fede', 'fede@campo.cl', {})));
await caso('Fede acepta la versión vigente (versión y fecha juntas)', () => assertSucceeds(updateDoc(doc(fede, 'usuarios/fede'), { terminosVersion: '2026-12', terminosFecha: serverTimestamp() })));
await caso('no se puede cambiar solo la versión sin la fecha', () => assertFails(updateDoc(doc(fede, 'usuarios/fede'), { terminosVersion: '2027-01' })));
await caso('no se puede poner una fecha de aceptación falsa', () => assertFails(updateDoc(doc(fede, 'usuarios/fede'), { terminosVersion: '2027-01', terminosFecha: new Date('2020-01-01') })));
await caso('Eva no puede aceptar por Fede', () => assertFails(updateDoc(doc(eva, 'usuarios/fede'), { terminosVersion: '2027-01', terminosFecha: serverTimestamp() })));
await caso('Eva no puede borrar el perfil de Fede', () => assertFails(deleteDoc(doc(eva, 'usuarios/fede'))));
// finca de Eva con un editor (Fede), partes y bitácora
await caso('Eva crea su finca', () => assertSucceeds(runTransaction(eva, async tx => { tx.set(doc(eva, 'fincas/finca-eva'), fincaNueva('eva')); tx.set(doc(eva, 'fincas/finca-eva/partes/0'), { d: '{}' }); })));
await caso('Eva anota en la bitácora', () => assertSucceeds(addDoc(collection(eva, 'fincas/finca-eva/bitacora'), { t: 'x', u: 'Eva', uid: 'eva', e: '', s: 'Finca', a: 'creó', ts: serverTimestamp() })));
await caso('Eva invita a Fede como editor', () => assertSucceeds(updateDoc(doc(eva, 'fincas/finca-eva'), new FieldPath('invitaciones', 'fede@campo.cl'), 'editor')));
await caso('Fede acepta como editor', () => assertSucceeds(updateDoc(doc(fede, 'fincas/finca-eva'), new FieldPath('miembros', 'fede'), 'editor', new FieldPath('invitaciones', 'fede@campo.cl'), deleteField(), new FieldPath('miembrosInfo', 'fede'), { nombre: 'Fede', email: 'fede@campo.cl' })));
await caso('Fede (editor) no puede marcar la finca para borrar', () => assertFails(updateDoc(doc(fede, 'fincas/finca-eva'), { borrando: true })));
await caso('Eva no puede marcarla con otro valor', () => assertFails(updateDoc(doc(eva, 'fincas/finca-eva'), { borrando: false })));
await caso('Eva no puede borrar la bitácora si la finca no está marcada', async () => { const q = await getDocs(collection(eva, 'fincas/finca-eva/bitacora')); await assertFails(deleteDoc(q.docs[0].ref)); });
await caso('Eva marca su finca para borrar', () => assertSucceeds(updateDoc(doc(eva, 'fincas/finca-eva'), { borrando: true })));
await caso('Fede (editor) tampoco borra la bitácora de una finca marcada', async () => { const q = await getDocs(collection(eva, 'fincas/finca-eva/bitacora')); await assertFails(deleteDoc(doc(fede, q.docs[0].ref.path))); });
await caso('no se puede desmarcar la finca', () => assertFails(updateDoc(doc(eva, 'fincas/finca-eva'), { borrando: deleteField() })));
await caso('Eva borra la bitácora de su finca marcada', async () => { const q = await getDocs(collection(eva, 'fincas/finca-eva/bitacora')); for (const d of q.docs) await assertSucceeds(deleteDoc(d.ref)); });
await caso('Eva borra las partes y la finca', async () => { await assertSucceeds(deleteDoc(doc(eva, 'fincas/finca-eva/partes/0'))); await assertSucceeds(deleteDoc(doc(eva, 'fincas/finca-eva'))); });
await caso('Fede borra su perfil', () => assertSucceeds(deleteDoc(doc(fede, 'usuarios/fede'))));
await caso('Fede ya no puede usar la plataforma sin perfil', () => assertFails(setDoc(doc(fede, 'fincas/finca-fede'), fincaNueva('fede'))));
await caso('un usuario bloqueado no puede borrar su perfil (evita saltarse el bloqueo)', () => assertFails(deleteDoc(doc(carla, 'usuarios/carla'))));
await caso('un anónimo no borra perfiles', () => assertFails(deleteDoc(doc(anon, 'usuarios/eva'))));
await caso('Eva borra su perfil', () => assertSucceeds(deleteDoc(doc(eva, 'usuarios/eva'))));
await caso('colecciones no previstas están cerradas', () => assertFails(setDoc(doc(beto, 'otra/cosa'), { a: 1 })));

console.log(`\n${ok} correctas, ${mal} con problemas`);
await env.cleanup();
process.exit(mal ? 1 : 0);
