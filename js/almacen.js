/* Water Budget · Almacén por piezas (v2.26)
 * La finca ya no viaja como un solo bloque: lo pesado (mapas por píxel, series de temporadas anteriores, lecturas de sondas,
 * fotos y datos del CEM) se separa en «piezas» que se guardan como documentos propios, de menos de 900 KB cada uno
 * (fincas/{fid}/mapas|series|sondas|fotos|cem/{id}), comprimidos con gzip + base64 cuando el navegador puede.
 * El documento principal queda liviano y lleva un índice (P._ext) con el hash de cada pieza; así solo se escribe lo que cambió
 * y solo se lee lo que una vista necesita. Este módulo es puro (sin Firebase ni IndexedDB): se prueba en Node. */
(function (root) {
  'use strict';
  const TIPOS = ['mapas', 'series', 'sondas', 'fotos', 'cem'];
  const TROZO_GZ = 700000, TROZO_TXT = 300000;      // caracteres por documento (con gzip+base64 / en texto plano)
  const DIAS_MARGEN_SERIE = 60;                     // las series de los 60 días previos a la temporada quedan en el documento principal
  const ID_OK = /^[A-Za-z0-9_-]{1,60}$/;
  const esObj = x => x && typeof x === 'object' && !Array.isArray(x);

  /* ---------- Hash (64 bits, dos FNV de 32 bits) para detectar qué cambió ---------- */
  function hash(s) {
    let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a ^= c; a = Math.imul(a, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b); b ^= b >>> 13; }
    return ((a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'));
  }
  /** Identificador de documento seguro derivado de la clave original (la clave real viaja dentro de la pieza) */
  function idSeguro(clave) {
    const s = String(clave);
    return ID_OK.test(s) && s.length <= 40 ? s : s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 30) + '_' + hash(s).slice(0, 8);
  }

  /* ---------- gzip + base64 ---------- */
  const puedeComprimir = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined' && typeof Response !== 'undefined';
  function aB64(buf) {
    if (typeof Buffer !== 'undefined') return Buffer.from(buf).toString('base64');
    const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s);
  }
  function deB64(b64) {
    if (typeof Buffer !== 'undefined') { const b = Buffer.from(b64, 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.length); }
    const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
  }
  async function flujo(bytes, T) { const t = new T('gzip'), w = t.writable.getWriter(); w.write(bytes); w.close(); return new Response(t.readable).arrayBuffer(); }
  /** Texto → { z, trozos[] } listos para guardar (cada trozo < 900 KB) */
  async function codificar(json, opts) {
    const z = !(opts && opts.sinGzip) && puedeComprimir() ? 1 : 0;
    const data = z ? aB64(await flujo(new TextEncoder().encode(json), CompressionStream)) : json, T = z ? TROZO_GZ : TROZO_TXT, trozos = [];
    for (let i = 0; i < data.length; i += T) trozos.push(data.slice(i, i + T));
    return { z, trozos: trozos.length ? trozos : [''] };
  }
  async function decodificar(z, trozos) {
    const data = trozos.join('');
    if (!z) return data;
    if (!puedeComprimir()) throw new Error('Este navegador no puede descomprimir los datos de la finca (actualízalo).');
    return new TextDecoder().decode(await flujo(deB64(data), DecompressionStream));
  }

  /* ---------- Separar la finca en documento principal + piezas ---------- */
  const corteSerie = P => { const ini = P && P.finca && P.finca.inicio; if (!/^\d{4}-\d{2}-\d{2}$/.test(ini || '')) return null; return new Date(Date.parse(ini + 'T00:00:00Z') - DIAS_MARGEN_SERIE * 864e5).toISOString().slice(0, 10); };
  /**
   * extraer(P, cargados) → { principal, piezas:[{tipo, clave, id, json, h}] }
   * Solo se separan los tipos que están cargados en memoria; los demás se dejan como están en el almacenamiento (su índice se conserva).
   * No modifica P.
   */
  function extraer(P, cargados) {
    const R = Object.assign({}, P), piezas = [];
    const add = (tipo, clave, valor) => { const json = JSON.stringify({ k: String(clave), v: valor }); piezas.push({ tipo, clave: String(clave), id: idSeguro(clave), json, h: hash(json) }); };
    if (cargados.has('mapas') && P.ndvi && esObj(P.ndvi.mapas)) {
      Object.keys(P.ndvi.mapas).forEach(f => add('mapas', f, P.ndvi.mapas[f]));
      R.ndvi = Object.assign({}, P.ndvi, { mapas: {} });
    }
    if (cargados.has('series') && P.ndvi && esObj(P.ndvi.porSector)) {
      const cut = corteSerie(P), ps = {};
      Object.keys(P.ndvi.porSector).forEach(sid => {
        const reg = P.ndvi.porSector[sid]; if (!esObj(reg) || !Array.isArray(reg.serie) || !cut) { ps[sid] = reg; return; }
        const viejas = reg.serie.filter(x => x && typeof x.fecha === 'string' && x.fecha < cut), nuevas = reg.serie.filter(x => !(x && typeof x.fecha === 'string' && x.fecha < cut));
        if (viejas.length) add('series', sid, viejas);
        ps[sid] = viejas.length ? Object.assign({}, reg, { serie: nuevas }) : reg;
      });
      R.ndvi = Object.assign({}, R.ndvi || P.ndvi, { porSector: ps });
    }
    if (cargados.has('sondas') && Array.isArray(P.sondas)) {
      R.sondas = P.sondas.map(s => {
        if (!esObj(s) || !s.id || !Array.isArray(s.lecturas) || !s.lecturas.length) return s;
        add('sondas', s.id, s.lecturas); const c = Object.assign({}, s); delete c.lecturas; return c;
      });
    }
    if (cargados.has('fotos') && esObj(P.fotos)) { Object.keys(P.fotos).forEach(k => add('fotos', k, P.fotos[k])); R.fotos = {}; }
    if (cargados.has('cem') && esObj(P.cem)) {
      const c = Object.assign({}, P.cem);
      if (c.grilla) { add('cem', 'grilla', c.grilla); delete c.grilla; }
      if (Array.isArray(c.puntos) && c.puntos.length) { add('cem', 'puntos', c.puntos); c.puntos = []; }
      if (Array.isArray(c.capas)) c.capas = c.capas.map(k => { if (!esObj(k) || !Array.isArray(k.puntos) || !k.puntos.length) return k; add('cem', 'capa_' + k.id, k.puntos); return Object.assign({}, k, { puntos: [] }); });
      if (Array.isArray(c.refs)) c.refs = c.refs.map(r => { if (!esObj(r) || !r.url) return r; add('cem', 'ref_' + r.id, r.url); const q = Object.assign({}, r); delete q.url; return q; });
      R.cem = c;
    }
    return { principal: R, piezas };
  }
  /** Índice nuevo = piezas actuales de los tipos cargados + el índice anterior de los tipos no cargados */
  function indiceNuevo(prev, piezas, cargados, codif) {
    const out = {};
    TIPOS.forEach(t => { if (!cargados.has(t) && prev && prev[t]) out[t] = prev[t]; });
    piezas.forEach(p => { const c = codif && codif.get(p.tipo + '/' + p.id); (out[p.tipo] = out[p.tipo] || {})[p.id] = c ? { k: p.clave, h: p.h, n: c.trozos.length, z: c.z, b: c.trozos.reduce((a, s) => a + s.length, 0) } : { k: p.clave, h: p.h }; });
    return out;
  }
  const idDoc = (id, h, i) => `${id}.${h}.${i}`;

  /* ---------- Reponer una pieza leída en la finca (la memoria manda: no pisa lo que ya hay) ---------- */
  function instalar(P, tipo, clave, valor) {
    if (tipo === 'mapas') { P.ndvi = P.ndvi || {}; P.ndvi.mapas = P.ndvi.mapas || {}; if (!P.ndvi.mapas[clave]) P.ndvi.mapas[clave] = valor; }
    else if (tipo === 'series') {
      if (!Array.isArray(valor) || !(P.sectores || []).some(s => s && s.id === clave)) return; P.ndvi = P.ndvi || {}; P.ndvi.porSector = P.ndvi.porSector || {};
      const reg = P.ndvi.porSector[clave] = P.ndvi.porSector[clave] || { serie: [] }, tiene = new Set((reg.serie || []).map(x => x.fecha));
      reg.serie = valor.filter(x => x && !tiene.has(x.fecha)).concat(reg.serie || []).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    }
    else if (tipo === 'sondas') { const s = (P.sondas || []).find(x => x && x.id === clave); if (s && Array.isArray(valor) && !(s.lecturas && s.lecturas.length)) s.lecturas = valor; }
    else if (tipo === 'fotos') { P.fotos = P.fotos || {}; if (P.fotos[clave] == null && /^[A-Za-z0-9_-]{1,40}$/.test(clave) && typeof valor === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(valor)) P.fotos[clave] = valor; }
    else if (tipo === 'cem') {
      P.cem = P.cem || {};
      if (clave === 'grilla') { if (!P.cem.grilla) P.cem.grilla = valor; }
      else if (clave === 'puntos') { if (!(P.cem.puntos && P.cem.puntos.length)) P.cem.puntos = valor; }
      else if (clave.startsWith('capa_')) { const c = (P.cem.capas || []).find(x => x && 'capa_' + x.id === clave); if (c && !(c.puntos && c.puntos.length)) c.puntos = valor; }
      else if (clave.startsWith('ref_')) { const r = (P.cem.refs || []).find(x => x && 'ref_' + x.id === clave); if (r && !r.url && typeof valor === 'string' && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+$/.test(valor)) r.url = valor; }
    }
  }
  /** ¿Hay en memoria datos de este tipo? (si el tipo no está cargado, hay que mezclar con lo guardado antes de guardar) */
  function hayEnMemoria(P, tipo) {
    if (tipo === 'mapas') return !!(P.ndvi && esObj(P.ndvi.mapas) && Object.keys(P.ndvi.mapas).length);
    if (tipo === 'series') { const cut = corteSerie(P); return !!(cut && P.ndvi && esObj(P.ndvi.porSector) && Object.values(P.ndvi.porSector).some(r => r && Array.isArray(r.serie) && r.serie.some(x => x && x.fecha < cut))); }
    if (tipo === 'sondas') return (P.sondas || []).some(s => s && s.lecturas && s.lecturas.length);
    if (tipo === 'fotos') return !!(esObj(P.fotos) && Object.keys(P.fotos).length);
    if (tipo === 'cem') return !!(P.cem && (P.cem.grilla || (P.cem.puntos && P.cem.puntos.length) || (P.cem.capas || []).some(c => c && c.puntos && c.puntos.length) || (P.cem.refs || []).some(r => r && r.url)));
    return false;
  }
  /** Índice recibido de la nube o de la copia local: solo entradas con forma válida */
  function sanearIndice(x) {
    const out = {};
    if (!esObj(x)) return out;
    TIPOS.forEach(t => {
      if (!esObj(x[t])) return;
      Object.keys(x[t]).slice(0, 400).forEach(id => {
        const e = x[t][id]; if (!ID_OK.test(id) || !esObj(e) || !/^[0-9a-f]{16}$/.test(e.h || '')) return;
        (out[t] = out[t] || {})[id] = { k: String(e.k == null ? id : e.k).slice(0, 120), h: e.h, n: Math.min(60, Math.max(1, e.n | 0 || 1)), z: e.z ? 1 : 0, b: Math.max(0, +e.b || 0), s: e.s ? 1 : undefined };
      });
    });
    return out;
  }
  const tamIndice = idx => Object.values(idx || {}).reduce((a, t) => a + Object.values(t).reduce((b, e) => b + (e.b || 0), 0), 0);
  /** Vistas que necesitan cada tipo de datos (las demás no cargan nada pesado) */
  const NO_NECESITA = new Set(['inicio', 'perfil', 'agua', 'programa', 'balance', 'clima', 'bitacora', 'ayuda', 'admin']);
  function tiposDeVista(v) {
    if (NO_NECESITA.has(v)) return [];
    if (v === 'cuaderno' || v === 'visita') return ['fotos'];
    if (v === 'sondas') return ['sondas'];
    if (v === 'historico') return ['series'];
    if (v === 'demanda' || v === 'metodos') return ['series', 'sondas'];
    return ['mapas', 'series', 'cem', 'sondas'];
  }

  const API = { TIPOS, TROZO_GZ, TROZO_TXT, hash, idSeguro, codificar, decodificar, extraer, indiceNuevo, idDoc, instalar, hayEnMemoria, sanearIndice, tamIndice, tiposDeVista, corteSerie, puedeComprimir };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Almacen = API;
})(typeof window !== 'undefined' ? window : globalThis);
