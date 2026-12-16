/* Water Budget · F6 · Lógica pura de los avisos push semanales (se prueba en Node sin red ni Firebase).
 * Reutiliza el motor: Engine.calcular → Aviso.resumen (el mismo «Esta semana» que ve el usuario en Inicio). */
'use strict';
const E = require('../js/engine.js'), S = require('../js/state.js'), AV = require('../js/aviso.js');

/** Une las partes de la finca (fincas/{fid}/partes/{n}.d, en orden) y devuelve el proyecto listo para el motor */
function proyectoDesdePartes(partes) {
  const P = JSON.parse(partes.map(p => p.d).join(''));
  const base = S.proyectoVacio();
  const merge = (a, b) => { Object.keys(b).forEach(k => { if (a[k] === undefined) a[k] = b[k]; else if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]); }); return a; };
  merge(P, base);
  P.sectores = (P.sectores || []).map(s => S.sectorNuevo(s));
  return P;
}
/** Resumen «Esta semana» de una finca: { titulo, cuerpo, clave, semana } o null si no hay sectores ni plan */
function aviso(P, hoy) {
  if (!P || !(P.sectores || []).length) return null;
  const R = E.calcular(S.paraMotor(P)), r = AV.resumen(P, R, hoy);
  if (!r) return null;
  return { titulo: `Water Budget · ${(P.finca && P.finca.nombre) || 'Mi viñedo'}`, cuerpo: AV.cuerpoNotif(P, r), clave: r.clave, semana: r.semana.label, texto: AV.texto(P, r) };
}
/** Mensaje FCM HTTP v1 (solo datos: el service worker de la app arma la notificación) */
function mensaje(token, av, fid, urlApp) {
  return { token, data: { title: av.titulo, body: av.cuerpo, fid: String(fid), url: (urlApp || 'https://igna1313.github.io/crea-riego/') + '#inicio', semana: String(av.clave) }, webpush: { headers: { TTL: '259200', Urgency: 'normal' } } };
}
/** ¿Este usuario puede recibir avisos de esta finca? (es miembro y no es solo regador sin plan visible: los regadores sí ven su programa) */
const esMiembro = (finca, uid) => !!(finca && finca.miembros && finca.miembros[uid]);
/** Errores de FCM que significan «este token ya no sirve»: hay que borrarlo del perfil */
const tokenMuerto = code => /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(String(code || ''));
module.exports = { proyectoDesdePartes, aviso, mensaje, esMiembro, tokenMuerto };
