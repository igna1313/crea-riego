// Water Budget · respaldo semanal: cifrado AES-256-GCM (clave derivada con scrypt) y armado del JSON. Sin dependencias (solo Node 18+).
// Formato del archivo .enc: "CRBK1" (5 bytes) + sal (16) + iv (12) + etiqueta GCM (16) + datos cifrados (JSON comprimido con gzip).
'use strict';
const crypto = require('crypto'), zlib = require('zlib');
const MAGIA = Buffer.from('CRBK1');
const claveDe = (frase, sal) => crypto.scryptSync(String(frase), sal, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });

function cifrar(obj, frase) {
  if (!frase || String(frase).length < 12) throw new Error('RESPALDO_CLAVE debe tener al menos 12 caracteres');
  const sal = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', claveDe(frase, sal), iv);
  const datos = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'))), c.final()]);
  return Buffer.concat([MAGIA, sal, iv, c.getAuthTag(), datos]);
}
function descifrar(buf, frase) {
  if (buf.length < 50 || !buf.subarray(0, 5).equals(MAGIA)) throw new Error('El archivo no es un respaldo de Water Budget');
  const sal = buf.subarray(5, 21), iv = buf.subarray(21, 33), tag = buf.subarray(33, 49), d = crypto.createDecipheriv('aes-256-gcm', claveDe(frase, sal), iv);
  d.setAuthTag(tag);
  try { return JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(buf.subarray(49)), d.final()])).toString('utf8')); }
  catch (e) { throw new Error('No se pudo descifrar: clave incorrecta o archivo dañado'); }
}
/** Convierte valores de Firestore (Timestamp) a texto ISO para que el JSON sea portable */
function plano(x) {
  if (x && typeof x.toDate === 'function') return { __ts: x.toDate().toISOString() };
  if (Array.isArray(x)) return x.map(plano);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plano(v)]));
  return x;
}
/** Arma el respaldo: perfiles, contador/config de la plataforma y cada finca con sus partes (el proyecto en texto) y su bitácora */
function armar({ usuarios, plataforma, fincas, fecha }) {
  return { formato: 'crea-riego-respaldo', version: 1, fecha: fecha || new Date().toISOString(), plataforma: plano(plataforma || {}), usuarios: plano(usuarios || []), fincas: plano(fincas || []) };
}
module.exports = { cifrar, descifrar, armar, plano };
