/* =====================================================================
   CREA RIEGO · Lectura de KMZ / KML para mapas de CEM
   Funciones puras (sin DOM salvo DOMParser opcional). Funciona en navegador y en Node.
   - leerZip: lector ZIP mínimo (directorio central, métodos 0 y 8 con DecompressionStream('deflate-raw'))
   - parseKML: Placemark (Point, Polygon con huecos, MultiGeometry), ExtendedData, GroundOverlay (LatLonBox / gx:LatLonQuad)
   - valores numéricos, puntos en grilla dentro de polígonos, imagen + leyenda → puntos, resumen por sector, coincidencia de sectores por nombre
   Coordenadas KML: siempre lon,lat (WGS84).
   ===================================================================== */
(function (root) {
  'use strict';

  /* ---------------- ZIP ---------------- */
  const dec = (u8) => new TextDecoder('utf-8').decode(u8);
  async function inflarRaw(comp) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede descomprimir KMZ (falta DecompressionStream)');
    const ds = new DecompressionStream('deflate-raw');
    const buf = await new Response(new Blob([comp]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }
  /** Lee un ZIP completo en memoria. Devuelve [{name, data: Uint8Array}] (omite carpetas). */
  async function leerZip(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('El archivo no es un ZIP/KMZ válido');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    if (n === 0xffff || p === 0xffffffff) throw new Error('ZIP64 no soportado');
    const out = [];
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Directorio central del ZIP dañado');
      const flag = dv.getUint16(p + 8, true), met = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = dec(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      if (flag & 1) throw new Error('ZIP cifrado no soportado');
      if (name.endsWith('/')) continue;
      if (dv.getUint32(off, true) !== 0x04034b50) throw new Error('Entrada dañada en el ZIP: ' + name);
      const ds = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), comp = u8.subarray(ds, ds + cs);
      let data;
      if (met === 0) data = comp.slice(); else if (met === 8) data = await inflarRaw(comp); else throw new Error('Método de compresión ' + met + ' no soportado (' + name + ')');
      out.push({ name, data });
    }
    return out;
  }
  /** KMZ o KML → { kml: texto, imagenes: {ruta: Uint8Array} } */
  async function abrirKMZ(u8) {
    if (u8.length > 3 && u8[0] === 0x50 && u8[1] === 0x4b) {
      const fs = await leerZip(u8), kmls = fs.filter(f => /\.kml$/i.test(f.name));
      if (!kmls.length) throw new Error('El KMZ no contiene ningún archivo .kml');
      const doc = kmls.find(f => /(^|\/)doc\.kml$/i.test(f.name)) || kmls.find(f => !f.name.includes('/')) || kmls[0];
      const imagenes = {}; fs.forEach(f => { if (f !== doc && !/\.kml$/i.test(f.name)) imagenes[f.name] = f.data; });
      return { kml: dec(doc.data), imagenes, nombre: doc.name };
    }
    return { kml: dec(u8), imagenes: {}, nombre: 'doc.kml' };
  }
  /** Busca una imagen del zip por la ruta (href) del GroundOverlay */
  function buscarImagen(imagenes, href) {
    if (!href) return null;
    const h = decodeURIComponent(String(href).trim()).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
    if (imagenes[h]) return { ruta: h, data: imagenes[h] };
    const base = h.split('/').pop().toLowerCase();
    const k = Object.keys(imagenes).find(x => x.toLowerCase() === h.toLowerCase()) || Object.keys(imagenes).find(x => x.split('/').pop().toLowerCase() === base);
    return k ? { ruta: k, data: imagenes[k] } : null;
  }
  const mimeImg = ruta => /\.png$/i.test(ruta) ? 'image/png' : /\.jpe?g$/i.test(ruta) ? 'image/jpeg' : /\.gif$/i.test(ruta) ? 'image/gif' : /\.webp$/i.test(ruta) ? 'image/webp' : null;

  /* ---------------- XML ---------------- */
  const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const ent = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] != null ? ENT[e] : m));
  const local = s => s.includes(':') ? s.split(':').pop() : s;
  /** Analizador XML mínimo (para Node o si no hay DOMParser). Árbol {n, a, c, t}. */
  function xmlMini(txt) {
    const raiz = { n: '#', a: {}, c: [], t: '' }, pila = [raiz]; let i = 0;
    const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(txt))) {
      const cur = pila[pila.length - 1];
      if (m[1] != null) cur.t += m[1];
      else if (m[6] != null) cur.t += ent(m[6]);
      else if (m[2] != null) { if (pila.length > 1) pila.pop(); }
      else if (m[3] != null) {
        const a = {}; String(m[4] || '').replace(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_, k, v1, v2) => { a[local(k)] = ent(v1 != null ? v1 : v2); return ''; });
        const nodo = { n: local(m[3]), a, c: [], t: '' }; cur.c.push(nodo); if (!m[5]) pila.push(nodo);
      }
    }
    if (!raiz.c.length) throw new Error('XML vacío o dañado');
    return raiz.c[0];
  }
  function dom2arbol(el) {
    const o = { n: el.localName || local(el.nodeName), a: {}, c: [], t: '' };
    for (const at of Array.from(el.attributes || [])) o.a[local(at.name)] = at.value;
    for (const h of Array.from(el.childNodes)) { if (h.nodeType === 1) o.c.push(dom2arbol(h)); else if (h.nodeType === 3 || h.nodeType === 4) o.t += h.nodeValue; }
    return o;
  }
  function xml(txt) {
    txt = String(txt).replace(/^﻿/, '');
    if (typeof DOMParser !== 'undefined') {
      const d = new DOMParser().parseFromString(txt, 'application/xml');
      if (!d.getElementsByTagName('parsererror').length) return dom2arbol(d.documentElement);
      // ArcGIS exporta atributos con prefijos sin declarar (xsi:schemaLocation): el analizador estricto del navegador los rechaza; el mínimo los tolera
      try { return xmlMini(txt); } catch (e) { throw new Error('El KML tiene errores de formato XML'); }
    }
    return xmlMini(txt);
  }
  const hijos = (n, nom) => n.c.filter(x => x.n === nom);
  const hijo = (n, nom) => n.c.find(x => x.n === nom);
  const texto = (n, nom) => { const h = n && hijo(n, nom); return h ? h.t.trim() : ''; };
  function desc(n, nom, out) { out = out || []; n.c.forEach(h => { if (h.n === nom) out.push(h); desc(h, nom, out); }); return out; }

  /* ---------------- Números ---------------- */
  const quitarHtml = s => ent(String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  const aNum = s => { s = String(s).trim(); if (/,/.test(s) && /\./.test(s)) s = s.replace(/,/g, ''); else s = s.replace(',', '.'); return parseFloat(s); };
  const N = '[-+]?\\d+(?:[.,]\\d+)?';
  const reEstricto = new RegExp('^(' + N + ')\\s*(?:[a-zA-Zµ%/²³][a-zA-Z0-9µ%/²³.\\s]*)?$');
  const reRango = new RegExp('^(' + N.replace('[-+]?', '') + ')\\s*(?:-|–|—|a|to|hasta)\\s*(' + N.replace('[-+]?', '') + ')\\s*(?:[a-zA-Zµ%/²³][a-zA-Z0-9µ%/²³.\\s]*)?$', 'i');
  /** Valor numérico de un texto completo ("23,4", "23.4 mS/m"); con rango: "10-15" → 12,5. NaN si no es un número. */
  function numEstricto(s, rango) {
    s = quitarHtml(s); if (!s) return NaN;
    let m = reEstricto.exec(s); if (m) return aNum(m[1]);
    if (rango && (m = reRango.exec(s))) return (aNum(m[1]) + aNum(m[2])) / 2;
    return NaN;
  }
  /** Primer número dentro de un texto libre (acepta coma decimal) */
  function primerNumero(s, rango) {
    s = quitarHtml(s);
    if (rango) { const r = new RegExp('(\\d+(?:[.,]\\d+)?)\\s*[-–—]\\s*(\\d+(?:[.,]\\d+)?)').exec(s); if (r) return (aNum(r[1]) + aNum(r[2])) / 2; }
    const m = new RegExp(N).exec(s); return m ? aNum(m[0]) : NaN;
  }

  /* ---------------- KML ---------------- */
  function colorKml(c) { c = String(c || '').trim(); if (!/^[0-9a-f]{8}$/i.test(c)) return null; return '#' + c.slice(6, 8) + c.slice(4, 6) + c.slice(2, 4); }
  function coords(txt) { return String(txt || '').trim().split(/\s+/).map(t => t.split(',').map(Number)).filter(a => a.length >= 2 && isFinite(a[0]) && isFinite(a[1]) && Math.abs(a[0]) <= 180 && Math.abs(a[1]) <= 90).map(a => [a[0], a[1]]); }
  /** Pares clave/valor de tablas HTML de la descripción (Google Earth, QGIS): <td>CEa</td><td>23.4</td> */
  function tablaDesc(html) {
    const o = {}, c = '((?:(?!<\\/?t[dhr][\\s>]|<\\/?table)[\\s\\S])*)'; // celdas sin tablas anidadas (ArcGIS anida una tabla dentro de otra)
    String(html || '').replace(new RegExp('<tr[^>]*>\\s*<t[dh][^>]*>' + c + '</t[dh]>\\s*<t[dh][^>]*>' + c + '</t[dh]>', 'gi'), (_, k, v) => { k = quitarHtml(k); if (k && !(k in o)) o[k] = quitarHtml(v); return ''; });
    return o;
  }
  function estilos(raiz) {
    const E = {};
    desc(raiz, 'Style').forEach(s => { const id = s.a.id; if (!id) return; const ps = hijo(s, 'PolyStyle'), is = hijo(s, 'IconStyle'), ls = hijo(s, 'LineStyle'); E[id] = { color: colorKml(texto(ps, 'color')) || colorKml(texto(is, 'color')) || colorKml(texto(ls, 'color')) }; });
    desc(raiz, 'StyleMap').forEach(s => { const id = s.a.id; if (!id) return; const par = hijos(s, 'Pair').find(p => texto(p, 'key') === 'normal') || hijos(s, 'Pair')[0]; const ref = par && texto(par, 'styleUrl').replace(/^#/, ''); E[id] = { ref }; });
    return E;
  }
  const colorDe = (E, id, n) => { n = n || 0; const e = E[id]; if (!e) return null; if (e.color) return e.color; return e.ref && n < 4 ? colorDe(E, e.ref, n + 1) : null; };

  function parseKML(texto0) {
    const raiz = xml(texto0), E = estilos(raiz);
    const pms = [], overlays = [];
    const lista = []; (function rec(n, ruta) { n.c.forEach(h => { if (h.n === 'Placemark') lista.push([h, ruta]); else if (h.n === 'Folder' || h.n === 'Document') rec(h, h.n === 'Folder' && texto(h, 'name') ? ruta.concat(texto(h, 'name')) : ruta); }); })(raiz, []);
    lista.forEach(([pm, ruta]) => {
      const o = { nombre: texto(pm, 'name'), descripcion: texto(pm, 'description'), campos: {}, puntos: [], poligonos: [], color: null, carpeta: ruta };
      desc(pm, 'Data').forEach(d => { const k = d.a.name; if (k) o.campos[k] = quitarHtml(texto(d, 'value')); });
      desc(pm, 'SimpleData').forEach(d => { const k = d.a.name; if (k) o.campos[k] = d.t.trim(); });
      if (o.descripcion) { const t = tablaDesc(o.descripcion); Object.keys(t).forEach(k => { if (!(k in o.campos)) o.campos[k] = t[k]; }); }
      desc(pm, 'Point').forEach(p => { const c = coords(texto(p, 'coordinates'))[0]; if (c) o.puntos.push(c); });
      desc(pm, 'Polygon').forEach(pg => {
        const ext = desc(hijo(pg, 'outerBoundaryIs') || { c: [] }, 'coordinates').map(x => coords(x.t))[0];
        if (!ext || ext.length < 3) return;
        const huecos = hijos(pg, 'innerBoundaryIs').flatMap(ib => desc(ib, 'coordinates').map(x => coords(x.t))).filter(r => r.length >= 3);
        o.poligonos.push([ext].concat(huecos));
      });
      const su = texto(pm, 'styleUrl').replace(/^#/, ''), est = hijo(pm, 'Style');
      o.color = (est && (colorKml(texto(hijo(est, 'PolyStyle'), 'color')) || colorKml(texto(hijo(est, 'IconStyle'), 'color')))) || colorDe(E, su) || null;
      if (o.puntos.length || o.poligonos.length) pms.push(o);
    });
    desc(raiz, 'GroundOverlay').forEach(go => {
      const ic = hijo(go, 'Icon'), href = ic ? texto(ic, 'href') : '';
      let b = null, quad = null, rot = 0;
      const llb = hijo(go, 'LatLonBox');
      if (llb) { const S = +texto(llb, 'south'), Nn = +texto(llb, 'north'), Ee = +texto(llb, 'east'), W = +texto(llb, 'west'); rot = +texto(llb, 'rotation') || 0; if ([S, Nn, Ee, W].every(isFinite) && texto(llb, 'north') !== '') b = [S, W, Nn, Ee]; }
      const q = desc(go, 'LatLonQuad')[0];
      if (q) { const c = coords(texto(q, 'coordinates')); if (c.length === 4) { quad = c; const lo = c.map(x => x[0]), la = c.map(x => x[1]); b = [Math.min(...la), Math.min(...lo), Math.max(...la), Math.max(...lo)]; } }
      if (b) overlays.push({ nombre: texto(go, 'name') || href, href, bounds: b, quad, rotacion: rot });
    });
    return { placemarks: pms, overlays, nombre: texto(desc(raiz, 'Document')[0] || raiz, 'name') };
  }

  /* ---------------- Campos numéricos y valores ---------------- */
  const PSEUDO_N = '(nombre del elemento)', PSEUDO_D = '(primer número de la descripción)', PSEUDO_R = '(punto medio entre Lower y Upper)';
  const sinTilde = t => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  /** Campos que nunca son un valor de CEM: identificadores, superficies, perímetros, coordenadas, número de clase y límites (los límites se usan por su punto medio) */
  const RE_NO_CEM = /^(fid|oid|objectid|gid|id|cat|has?|hectareas?|hectares?|area|areas|perimeter|perimetro|shape(_?(area|leng|length))?|clase|clases|class|este|norte|east|easting|north|northing|x|y|lat|latitud|lon|lng|longitud|elev|elevacion|z|n|no|nro|num|numero|lower|upper|inferior|superior|desde|hasta|lim_?inf|lim_?sup)$/;
  const esNoCEM = k => RE_NO_CEM.test(sinTilde(k).replace(/[\s.°º]+/g, '_').replace(/^_+|_+$/g, '').replace(/_(\d+)$/, ''));
  const RE_LOW = /^(lower|inferior|desde|lim_?inf|min(imo)?)$/, RE_UP = /^(upper|superior|hasta|lim_?sup|max(imo)?)$/, RE_CLASE = /^(clases?|class)$/;
  const buscarCampo = (pm, re) => { const k = Object.keys(pm.campos).find(x => re.test(sinTilde(x))); return k ? pm.campos[k] : undefined; };
  /** Rango de una clase: {lower, upper, v: punto medio, clase} si el elemento trae Lower y Upper numéricos; si no, null */
  function rangoClase(pm) {
    const lo = numEstricto(buscarCampo(pm, RE_LOW)), up = numEstricto(buscarCampo(pm, RE_UP)); if (!isFinite(lo) || !isFinite(up)) return null;
    const cl = numEstricto(buscarCampo(pm, RE_CLASE));
    return { lower: lo, upper: up, v: (lo + up) / 2, clase: isFinite(cl) ? cl : null };
  }
  function valorPm(pm, clave, rango) {
    if (clave === PSEUDO_R) { const r = rangoClase(pm); return r ? r.v : NaN; }
    if (clave === PSEUDO_N) { const v = rango ? numEstricto(pm.nombre, true) : NaN; return isFinite(v) ? v : primerNumero(pm.nombre, rango); }
    if (clave === PSEUDO_D) return primerNumero(pm.descripcion);
    return numEstricto(pm.campos[clave], rango);
  }
  /** Campos con valores numéricos en ≥60 % de los elementos: [{clave, n, min, max, ejemplo}]. Excluye identificadores, áreas y coordenadas; con Lower y Upper ofrece su punto medio */
  function camposNumericos(pms, rango) {
    const claves = new Set(); pms.forEach(p => Object.keys(p.campos).forEach(k => claves.add(k)));
    const stats = k => { const vs = []; pms.forEach(p => { const v = valorPm(p, k, rango); if (isFinite(v)) vs.push(v); }); return vs.length && vs.length >= 0.6 * pms.length ? { clave: k, n: vs.length, min: Math.min(...vs), max: Math.max(...vs), ejemplo: vs[0] } : null; };
    const rg = stats(PSEUDO_R); if (rg) return [rg];
    const out = []; [...claves].filter(k => !esNoCEM(k)).forEach(k => { const x = stats(k); if (x) out.push(x); });
    if (out.length) return out;
    return [PSEUDO_N, PSEUDO_D].map(stats).filter(Boolean);
  }
  const RE_CEM = /cea|eca|cem|^ec|conduct|ms\/m/i;
  /** Adivina el campo de CEM por su nombre; null si ninguno coincide */
  function adivinarCampo(campos) { const r = campos.find(x => x.clave === PSEUDO_R); if (r) return r.clave; const c = campos.find(x => RE_CEM.test(x.clave)); return c ? c.clave : null; }

  /** Clases por color de polígono (sin valor numérico): [{color, n}] en orden de aparición */
  function clasesPorColor(pms) {
    const m = new Map(); pms.forEach(p => { if (p.poligonos.length && p.color) m.set(p.color, (m.get(p.color) || 0) + 1); });
    return [...m.entries()].map(([color, n]) => ({ color, n }));
  }

  /* ---------------- Geometría ---------------- */
  const KY = 110540;
  const kx = lat => 111320 * Math.cos(lat * Math.PI / 180);
  function enAnillos(x, y, rs) { let d = false; for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if (((a[1] > y) !== (b[1] > y)) && (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])) d = !d; } return d; }
  /**
   * Puntos de una grilla de `paso` metros dentro de un polígono (anillo exterior + huecos, regla par-impar).
   * rings = [[lon,lat]…] (primero el exterior). opts: {orig:[lon0,lat0] ancla de la grilla, filtro(lon,lat)}.
   */
  function puntosEnAnillos(rings, paso, opts) {
    opts = opts || {};
    const lat0 = opts.orig ? opts.orig[1] : rings[0][0][1], lon0 = opts.orig ? opts.orig[0] : rings[0][0][0], kX = kx(lat0);
    const m = rings.map(r => r.map(([lo, la]) => [(lo - lon0) * kX, (la - lat0) * KY]));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; m[0].forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
    const out = [], aristas = []; m.forEach(r => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if (a[0] !== b[0]) aristas.push(a[0] < b[0] ? [a[0], a[1], b[0], b[1]] : [b[0], b[1], a[0], a[1]]); } });
    // Línea vertical por columna de la grilla: cruces con las aristas (regla par-impar), de modo que el costo no depende de los puntos
    for (let x = Math.ceil(x0 / paso) * paso; x <= x1; x += paso) {
      const ys = []; for (const e of aristas) if (e[0] <= x && x < e[2]) ys.push(e[1] + (x - e[0]) * (e[3] - e[1]) / (e[2] - e[0]));
      ys.sort((a, b) => a - b);
      for (let q = 0; q + 1 < ys.length; q += 2) for (let y = Math.ceil(ys[q] / paso - 1e-9) * paso; y < ys[q + 1]; y += paso) {
        const lo = lon0 + x / kX, la = lat0 + y / KY;
        if (opts.filtro && !opts.filtro(lo, la)) continue;
        out.push({ lon: +lo.toFixed(7), lat: +la.toFixed(7) });
      }
    }
    return out;
  }
  /** Estimación del número de puntos de una lista de polígonos [[anillos]] para un paso dado */
  function estimarPuntos(pols, paso) {
    let a = 0; pols.forEach(rs => { const r = rs[0], kX = kx(r[0][1]); let s = 0; for (let i = 0; i < r.length - 1; i++) s += (r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]); a += Math.abs(s) / 2 * kX * KY; rs.slice(1).forEach(h => { let t = 0; for (let i = 0; i < h.length - 1; i++) t += (h[i][0] * h[i + 1][1] - h[i + 1][0] * h[i][1]); a -= Math.abs(t) / 2 * kX * KY; }); });
    return a / (paso * paso);
  }
  /**
   * Convierte placemarks con polígonos en puntos {lat, lon, v} (grilla de `paso` m, ancla común → sin duplicados entre vecinos).
   * Si superaría `max` puntos, agranda el paso. Devuelve {puntos, paso, poligonos, sinValor, lejos}.
   */
  function puntosDePoligonos(pms, clave, opts) {
    opts = opts || {}; let paso = opts.paso || 5; const max = opts.max || 60000, rango = opts.rango !== false;
    const items = []; let sinValor = 0;
    pms.forEach(p => { if (!p.poligonos.length) return; const v = opts.valores ? opts.valores(p) : valorPm(p, clave, rango); if (!isFinite(v)) { sinValor++; return; } p.poligonos.forEach(rs => items.push({ rs, v })); });
    if (!items.length) return { puntos: [], paso, poligonos: 0, sinValor, lejos: 0 };
    const orig = items[0].rs[0][0];
    const est = estimarPuntos(items.map(i => i.rs), paso);
    if (!opts.filtro && est > max) paso = Math.ceil(paso * Math.sqrt(est / max) * 10) / 10;
    let puntos = [], lejos = 0;
    items.forEach(it => { const ps = puntosEnAnillos(it.rs, paso, { orig, filtro: opts.filtro }); if (!ps.length && opts.filtro) lejos++; ps.forEach(q => { q.v = it.v; puntos.push(q); }); });
    if (puntos.length > max) { const k = Math.ceil(puntos.length / max); puntos = puntos.filter((_, i) => i % k === 0); }
    return { puntos, paso, poligonos: items.length, sinValor, lejos };
  }
  /** Puntos {lat, lon, v} de los placemarks Point */
  function puntosDePuntos(pms, clave) {
    const out = []; pms.forEach(p => { if (!p.puntos.length) return; const v = valorPm(p, clave, false); if (!isFinite(v)) return; p.puntos.forEach(([lon, lat]) => out.push({ lat, lon, v })); });
    return out;
  }

  /* ---------------- Estructura de un archivo de ArcGIS / QGIS (carpetas, contornos, clases, puntos de referencia) ---------------- */
  const shoelace = r => { let t = 0; for (let i = 0; i < r.length - 1; i++) t += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(t) / 2; };
  /** Superficie en ha de una lista de polígonos [[anillo exterior, huecos…]] en lon/lat (plano local equirrectangular, error < 0,1 % en un predio) */
  function areaHa(pols) {
    let a = 0; pols.forEach(rs => { const k = kx(rs[0][0][1]) * KY; a += shoelace(rs[0]) * k; rs.slice(1).forEach(h => { a -= shoelace(h) * k; }); });
    return a / 10000;
  }
  const RE_CONTORNO = /contorno|l[ií]mite|limite|per[ií]metro|boundary|outline|sectores?\b|cuarteles?|potreros?|predio/i;
  const numDe = t => { const m = /(\d+)\s*$/.exec(String(t)) || /(\d+)/.exec(String(t)); return m ? +m[1] : null; };
  /** Profundidad que sugiere el nombre ("CEM 150", "CEa_75cm", "0-30 cm") → [desde, hasta] en cm, o null */
  function profundidadDe(nombre) {
    let m = /(\d{1,3})\s*[-–a]\s*(\d{1,3})\s*cm/i.exec(nombre); if (m && +m[2] > +m[1]) return [+m[1], +m[2]];
    m = /(\d{2,3})\s*cm/i.exec(nombre) || /(?:cem|cea|eca|ec|ce)[\s_-]*(\d{2,3})(?!\d)/i.exec(nombre); return m && +m[1] >= 10 && +m[1] <= 300 ? [0, +m[1]] : null;
  }
  /** Número o nombre de sector de una subcarpeta ("CEM150_Parcela35_Sector3_Dic2018" → "3") */
  function sectorDeCarpeta(nombre) { const m = /(?:sector|sect|cuartel|potrero|bloque)[\s_-]*0*(\d+)/i.exec(nombre) || /(?:^|[_\s-])s0*(\d+)(?:[_\s-]|$)/i.exec(nombre); return m ? m[1] : null; }
  /**
   * Analiza los placemarks y los reparte en: contornos (polígonos de sectores), capas (carpeta de primer nivel con polígonos de clases con Lower/Upper,
   * uniendo sus subcarpetas por sector), grupos de puntos (con valor de CEM o de referencia / calicatas) y polígonos sueltos. No toca la geometría (solo la agrupa).
   */
  function analizarEstructura(pms) {
    const grupos = new Map();
    pms.forEach(p => { const clave = p.carpeta && p.carpeta.length ? p.carpeta.join(' / ') : ''; if (!grupos.has(clave)) grupos.set(clave, { ruta: p.carpeta || [], pms: [] }); grupos.get(clave).pms.push(p); });
    const contornos = [], capasMap = new Map(), puntos = [], otros = [];
    grupos.forEach((g, clave) => {
      const pols = g.pms.filter(p => p.poligonos.length), pts = g.pms.filter(p => p.puntos.length && !p.poligonos.length);
      const conRango = pols.filter(p => rangoClase(p));
      if (conRango.length >= Math.max(1, pols.length * 0.6)) {
        const top = g.ruta[0] || '(sin carpeta)'; if (!capasMap.has(top)) capasMap.set(top, { nombre: top, prof: profundidadDe(top), subs: [], pms: [] });
        const L = capasMap.get(top); L.subs.push({ nombre: g.ruta.length > 1 ? g.ruta[g.ruta.length - 1] : top, sector: sectorDeCarpeta(g.ruta.slice(1).join(' ') || top), pms: conRango }); L.pms.push(...conRango);
      } else if (pols.length && RE_CONTORNO.test(g.ruta.join(' '))) {
        pols.forEach((p, i) => {
          const id = buscarCampo(p, /^id$/) ?? (isFinite(numEstricto(p.nombre)) ? p.nombre : String(i + 1)), has = numEstricto(buscarCampo(p, /^(has?|hectareas?|hectares?|ha|superficie)$/));
          contornos.push({ id: String(id), nombre: 'Sector ' + id, poligonos: p.poligonos, haArchivo: isFinite(has) ? has : null, haCalc: areaHa(p.poligonos), carpeta: g.ruta.join(' / '), color: p.color });
        });
      } else if (pts.length) {
        const cands = camposNumericos(pts, false), guess = adivinarCampo(cands);
        const campoNum = cands.length ? cands[0].clave : null;
        puntos.push({ nombre: g.ruta[g.ruta.length - 1] || '(sin carpeta)', carpeta: clave, pms: pts, cands, campoCEM: guess, campoNumeracion: guess ? null : campoNum });
      } else if (pols.length) otros.push({ nombre: g.ruta[g.ruta.length - 1] || '(sin carpeta)', pms: pols });
    });
    const capas = [...capasMap.values()].map(L => {
      L.subs.sort((a, b) => (+a.sector || 0) - (+b.sector || 0) || a.nombre.localeCompare(b.nombre));
      let lo = Infinity, hi = -Infinity; L.pms.forEach(p => { const r = rangoClase(p); lo = Math.min(lo, r.lower); hi = Math.max(hi, r.upper); }); L.rango = [lo, hi];
      L.nPol = L.pms.reduce((a, p) => a + p.poligonos.length, 0); return L;
    });
    contornos.sort((a, b) => (+a.id || 0) - (+b.id || 0));
    return { contornos, capas, puntos, otros, rica: !!(contornos.length || capas.length || puntos.some(g => !g.campoCEM)) };
  }
  /**
   * Compara la superficie de los polígonos de clases de cada subcarpeta con la de los contornos que ocupa. La numeración de las subcarpetas
   * («Sector3») NO tiene por qué coincidir con el Id del contorno, así que se asocian por posición: un contorno cuenta si contiene ≥ 10 % de los
   * puntos de muestra de la subcarpeta. Devuelve [{capa, filas: [{sector, subcarpeta, haClases, haArchivo (suma de «Hectares»), contornos: [nombres], haContorno, difPct}]}]
   */
  function compararAreas(an) {
    const cs = an.contornos.map(c => ({ c, pols: c.poligonos.map(rs => ({ rs, bb: bbox(rs[0]) })) }));
    const dentro = (lo, la, x) => x.pols.some(p => lo >= p.bb[0] && lo <= p.bb[2] && la >= p.bb[1] && la <= p.bb[3] && enAnillos(lo, la, p.rs));
    return an.capas.map(L => ({ capa: L.nombre, filas: L.subs.map(sb => {
      const pols = sb.pms.flatMap(p => p.poligonos), cuenta = cs.map(() => 0); let tot = 0;
      pols.forEach(rs => puntosEnAnillos(rs, 10, { orig: pols[0][0][0] }).forEach(q => { tot++; cs.forEach((x, i) => { if (dentro(q.lon, q.lat, x)) cuenta[i]++; }); }));
      const ids = cs.map((x, i) => [x, cuenta[i] / (tot || 1)]).filter(([, f]) => f >= 0.1).map(([x]) => x.c);
      const haClases = sb.pms.reduce((a, p) => a + areaHa(p.poligonos), 0), hz = sb.pms.map(p => numEstricto(buscarCampo(p, /^(hectares?|hectareas?|has?)$/))).filter(isFinite), haC = ids.reduce((a, c) => a + c.haCalc, 0);
      return { sector: sb.sector, subcarpeta: sb.nombre, haClases, haArchivo: hz.length ? hz.reduce((a, b) => a + b, 0) : null, contornos: ids.map(c => c.nombre), haContorno: ids.length ? haC : null, difPct: ids.length ? (haClases - haC) / haC * 100 : null, clases: sb.pms.length };
    }) }));
  }
  /** Clases de una capa [{sector, clase, lower, upper, v, ha}] (el valor es el punto medio entre Lower y Upper) */
  function clasesDeCapa(L) {
    const out = []; L.subs.forEach(sb => sb.pms.forEach(p => { const r = rangoClase(p); out.push({ sector: sb.sector, clase: r.clase, lower: r.lower, upper: r.upper, v: r.v, ha: +areaHa(p.poligonos).toFixed(4) }); })); return out;
  }
  /** Fracción (0–1) del polígono A (lista [[anillos]] en lon/lat) que cae dentro de la geometría GeoJSON B */
  function fraccionDentro(polsA, geomB) {
    if (!geomB) return 0; const pb = geomB.type === 'MultiPolygon' ? geomB.coordinates : [geomB.coordinates];
    let tot = 0, dentro = 0; polsA.forEach(rs => puntosEnAnillos(rs, 10, { orig: polsA[0][0][0] }).forEach(q => { tot++; if (pb.some(b => enAnillos(q.lon, q.lat, b))) dentro++; }));
    return tot ? dentro / tot : 0;
  }
  /** GeoJSON (Polygon o MultiPolygon) de una lista de polígonos [[anillos]] */
  function aGeoJSON(pols) {
    const orient = (r, ccw) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return (a > 0) === ccw ? r : r.slice().reverse(); };
    const ps = pols.map(rs => rs.map((r, i) => orient(r.map(([x, y]) => [+x.toFixed(7), +y.toFixed(7)]), i === 0)));
    return ps.length === 1 ? { type: 'Polygon', coordinates: ps[0] } : { type: 'MultiPolygon', coordinates: ps };
  }

  /* ---------------- Imagen + leyenda ---------------- */
  const hex2rgb = h => { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
  /** Colores más frecuentes de una imagen RGBA (cuantizados a 16 niveles): [{hex, n}] */
  function coloresDominantes(img, max) {
    const m = new Map(); const d = img.data, paso = Math.max(1, Math.floor(img.w * img.h / 60000));
    for (let i = 0; i < img.w * img.h; i += paso) { const o = i * 4; if (d[o + 3] < 128) continue; const k = ((d[o] >> 4) << 8) | ((d[o + 1] >> 4) << 4) | (d[o + 2] >> 4); m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, max || 8).map(([k, n]) => ({ hex: '#' + [(k >> 8) & 15, (k >> 4) & 15, k & 15].map(v => (v * 17).toString(16).padStart(2, '0')).join(''), n }));
  }
  /**
   * Convierte una imagen RGBA {w,h,data} georreferenciada (bounds [S,W,N,E]) en puntos {lat,lon,v} cada `paso` m,
   * asignando a cada píxel el valor de la leyenda [{hex, v}] con el color más cercano (distancia RGB ≤ tol).
   */
  function puntosDeImagen(img, bounds, leyenda, opts) {
    opts = opts || {}; const paso = opts.paso || 5, tol = opts.tol || 60, [S, W, Nn, Ee] = bounds;
    const leg = leyenda.filter(l => isFinite(l.v)).map(l => ({ rgb: hex2rgb(l.hex), v: l.v }));
    if (!leg.length) return { puntos: [], paso, descartados: 0 };
    const lat0 = (S + Nn) / 2, kX = kx(lat0), anchoM = (Ee - W) * kX, altoM = (Nn - S) * KY, out = []; let desc = 0;
    let p = paso; const est = (anchoM / p) * (altoM / p); const max = opts.max || 60000; if (!opts.filtro && est > max) p = Math.ceil(paso * Math.sqrt(est / max) * 10) / 10;
    for (let y = p / 2; y < altoM; y += p) for (let x = p / 2; x < anchoM; x += p) {
      const lo = W + x / kX, la = Nn - y / KY;
      if (opts.filtro && !opts.filtro(lo, la)) continue;
      const px = Math.min(img.w - 1, Math.floor(x / anchoM * img.w)), py = Math.min(img.h - 1, Math.floor(y / altoM * img.h)), o = (py * img.w + px) * 4, d = img.data;
      if (d[o + 3] < 128) { desc++; continue; }
      let best = null, bd = Infinity; leg.forEach(l => { const dd = Math.hypot(d[o] - l.rgb[0], d[o + 1] - l.rgb[1], d[o + 2] - l.rgb[2]); if (dd < bd) { bd = dd; best = l; } });
      if (bd <= tol) out.push({ lat: +la.toFixed(7), lon: +lo.toFixed(7), v: best.v }); else desc++;
    }
    return { puntos: out, paso: p, descartados: desc };
  }

  /* ---------------- Resumen por sector ---------------- */
  const bbox = r => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
  function anillosSector(s) {
    const g = s && s.geom; if (!g) return [];
    const polys = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
    return polys.map(p => ({ rs: p, bb: bbox(p[0]) }));
  }
  /** Sector (índice) que contiene el punto; -1 si ninguno. */
  function sectorDe(lon, lat, sec) {
    for (let i = 0; i < sec.length; i++) for (const p of sec[i].pols) { const b = p.bb; if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue; if (enAnillos(lon, lat, p.rs)) return i; }
    return -1;
  }
  /** Cuenta de puntos por sector y fuera de ellos. sectores = [{id, nombre, geom}] */
  function resumenPuntos(pts, sectores) {
    const sec = sectores.filter(s => s.geom).map(s => ({ id: s.id, nombre: s.nombre, pols: anillosSector(s), n: 0, min: Infinity, max: -Infinity }));
    let fuera = 0, dentro = 0;
    pts.forEach(p => { const i = sectorDe(p.lon, p.lat, sec); if (i < 0) { fuera++; return; } const s = sec[i]; s.n++; dentro++; if (p.v < s.min) s.min = p.v; if (p.v > s.max) s.max = p.v; });
    return { total: pts.length, dentro, fuera, porSector: sec.filter(s => s.n).map(s => ({ id: s.id, nombre: s.nombre, n: s.n, min: s.min, max: s.max })) };
  }

  /* ---------------- Sectores por nombre (archivos sin coordenadas) ---------------- */
  /** Clave comparable: sin tildes ni mayúsculas; "Sector 3", "S3", "S-03", "3" → "3" */
  function claveSector(s) {
    let t = String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    t = t.replace(/[^a-z0-9]+/g, ' ').trim();
    t = t.replace(/^(sector|sect|sec|s)\s*(?=\d)/, '');
    t = t.replace(/^0+(?=\d)/, '').replace(/\s+/g, '');
    return t;
  }
  /** Asigna etiquetas a sectores: devuelve {mapa: {etiqueta: idSector}, sinCoincidencia: [etiqueta]} */
  function coincidirSectores(etiquetas, sectores) {
    const idx = new Map(); sectores.forEach(s => { const k = claveSector(s.nombre); if (k && !idx.has(k)) idx.set(k, s.id); });
    const mapa = {}, sin = [];
    etiquetas.forEach(e => { const id = idx.get(claveSector(e)); if (id) mapa[e] = id; else sin.push(e); });
    return { mapa, sinCoincidencia: sin };
  }

  const API = { leerZip, abrirKMZ, buscarImagen, mimeImg, xml, xmlMini, parseKML, numEstricto, primerNumero, valorPm, camposNumericos, adivinarCampo, clasesPorColor, puntosEnAnillos, estimarPuntos, puntosDePoligonos, puntosDePuntos, coloresDominantes, puntosDeImagen, resumenPuntos, claveSector, coincidirSectores, PSEUDO_N, PSEUDO_D, PSEUDO_R, hex2rgb, rangoClase, areaHa, analizarEstructura, compararAreas, clasesDeCapa, fraccionDentro, aGeoJSON, profundidadDe, sectorDeCarpeta, esNoCEM };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.KML = API;
})(typeof window !== 'undefined' ? window : globalThis);
