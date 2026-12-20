/* Water Budget · Puntos de muestreo (por sector y fecha, guardados en el proyecto) y puntos de referencia / calicatas.
 * Cálculo en js/muestreo.js. Aquí: guardado en P.muestreo / P.puntosRef, pines con número en el mapa principal y en el del sector,
 * tabla, comparación con calicatas y exportación (CSV, Excel, GPX, KML, KMZ). */
(function (root) {
  'use strict';
  const A = root.APP, Geo = root.Geo, IO = root.IO, X = root.Exportar, M = root.Muestreo;
  const { $, $$, esc, n0, toast } = A;
  const xml = t => String(t == null ? '' : t).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  const slug = t => String(t || 'puntos').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'puntos';
  const fc = (v, d) => v == null || !isFinite(v) ? '' : n0(v, d);
  const ML = () => { A.P.muestreo = A.P.muestreo && typeof A.P.muestreo === 'object' ? A.P.muestreo : {}; return A.P.muestreo; };
  const RF = () => { A.P.puntosRef = Array.isArray(A.P.puntosRef) ? A.P.puntosRef : []; return A.P.puntosRef; };
  const MAX_SETS = 12;

  /* ---------- Pin SVG con número ---------- */
  function pinSVG(txt, color, forma) {
    txt = String(txt); const fs = txt.length > 2 ? 9 : txt.length > 1 ? 11 : 13;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="42" viewBox="0 0 30 42"><path d="M15 40C15 40 2 25 2 15a13 13 0 0 1 26 0c0 10-13 25-13 25z" fill="${color}" stroke="#fff" stroke-width="2"/>${forma === 'cuadrado' ? '<rect x="7" y="7" width="16" height="16" rx="3" fill="#fff"/>' : '<circle cx="15" cy="15" r="9" fill="#fff"/>'}<text x="15" y="${15 + fs * 0.36}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${fs}" font-weight="800" fill="#1D3B33">${xml(txt)}</text></svg>`;
  }
  function pin(txt, color, forma) { return root.L.divIcon({ className: 'pin-ico', html: pinSVG(txt, color, forma), iconSize: [30, 42], iconAnchor: [15, 40], popupAnchor: [0, -36] }); }
  A.pinIcon = pin; A.pinSVG = pinSVG;
  const colorZona = (z, k, set) => (set && set.colores && set.colores[z]) || (A.colorCluster ? A.colorCluster(z, Math.max(2, k || 2)) : '#c0392b');
  const COLOR_REF = '#8A5A2B';

  /* ---------- Conjuntos de puntos de muestreo guardados ---------- */
  A.muestreoSets = sid => (ML()[sid] || []);
  /** Versión del generador (216 = v2.16): los conjuntos con gen < 216 y modo distinto de «mayor» son antiguos (repartidos por zonas) y se regeneran en la zona de mayor área,
   *  salvo que el usuario haya elegido repartir de forma explícita (usr = true, con gen ≥ 216). */
  const GEN = 216;
  const esAntiguo = set => !!set && set.modo !== 'mayor' && !(set.gen >= GEN && set.usr === true);
  A.muestreoAntiguo = esAntiguo;
  /** ¿Se dibuja en el mapa? Los conjuntos antiguos no se dibujan (pines dispersos) hasta regenerarlos */
  A.muestreoDibujable = set => !!set && !!set.ver && !esAntiguo(set);
  /** Pone pines de un conjunto en un grupo de capas de Leaflet */
  function pinesDe(set, nombre, grupo) {
    set.puntos.forEach(p => {
      const mk = root.L.marker([p.lat, p.lon], { icon: pin(set.modo === 'vigor' && p.zn != null ? `${p.zona + 1}.${p.zn}` : p.n, colorZona(set.modo === 'mayor' && set.info ? set.info.zona : p.zona, set.k, set)), title: `P${p.n}`, riseOnHover: true }).bindPopup(popupPunto(set, p, nombre)).addTo(grupo);
      mk.on('popupopen', ev => { const b = ev.popup.getElement().querySelector('[data-ir]'); if (b) b.onclick = e => { e.stopPropagation(); mk.closePopup(); A.irAlPunto(set.sid, set.id, p.n); }; });
    });
  }
  A.pinesDe = pinesDe;
  const popupPunto = (set, p, nombre) => `<b>${esc(nombre || 'Sector')} · ${p.etiqueta ? esc(p.etiqueta) : 'punto ' + p.n}</b><br>Zona Z${p.zona + 1} (${n0(p.zonaHa, 2)} ha)${set.info ? '<br><small>' + esc(A.lineaZonaMayor(set)) + '</small>' : ''}<br>${esc(set.etiqueta)}: ${n0(p.valor, 3)}<br>${p.lat.toFixed(6).replace('.', ',')}, ${p.lon.toFixed(6).replace('.', ',')}<br>UTM ${esc(p.huso || '')} ${n0(p.este, 0)} E ${n0(p.norte, 0)} N<br><small>${esc(set.fecha)}</small><div class="pop-bt"><button type="button" class="btn sm primary" data-ir="${p.n}">Ir al punto</button></div>`;
  /** Dibuja en el mapa principal los conjuntos visibles y los puntos de referencia */
  A.pintarPuntosMapa = function () {
    const L = root.L, gm = Geo.capa && Geo.capa('muestreo'), gr = Geo.capa && Geo.capa('refs'); if (!L || !gm || !gr) return;
    gm.clearLayers(); gr.clearLayers();
    const P = A.P;
    P.sectores.forEach(s => (ML()[s.id] || []).forEach(set => { if (A.muestreoDibujable(set)) pinesDe(set, s.nombre, gm); }));
    RF().forEach(r => { if ((P.puntosRefVer || {})[r.grupo] === false) return; L.marker([r.lat, r.lon], { icon: pin(r.n != null ? r.n : '·', COLOR_REF, 'cuadrado'), title: r.nombre, riseOnHover: true }).bindTooltip(esc(String(r.nombre || '')), { permanent: true, direction: 'right', offset: [12, -20], className: 'tt-ref' }).bindPopup(`<b>${esc(r.grupo)} · ${esc(r.nombre)}</b><br>${r.lat.toFixed(6).replace('.', ',')}, ${r.lon.toFixed(6).replace('.', ',')}`).addTo(gr); });
    if (Geo.ordenarEtiquetas) setTimeout(Geo.ordenarEtiquetas, 0);
  };

  /* ---------- Generar y guardar ---------- */
  function utm(lon, lat) { const e = Geo.epsgUTM(lon, lat), pr = Geo.projector(e), [x, y] = pr.fwd(lon, lat); return { huso: (e % 100) + (e < 32700 ? 'N' : 'S'), este: +x.toFixed(1), norte: +y.toFixed(1) }; }
  /** Entrada {px, py, lab, vals, res} del sector de un contexto de zonas {cap, zs, si} */
  function entradaGrilla(ctx) {
    const cap = ctx.cap, px = [], py = [], lab = [], vals = [];
    const ok = i => cap.pix[i][2] === ctx.si && ctx.zs.lab[i] != null && cap.vals[i] != null && isFinite(cap.vals[i]);
    // v2.44 · los puntos van en píxeles cuya propia clase del k-medias coincide con la zona dibujada (el dibujo suaviza bordes e islas).
    // Si en una zona esa coincidencia deja menos del 30 % de sus píxeles, en esa zona se usan todos sus píxeles dibujados.
    const kl = cap.labels, tot = new Map(), coin = new Map();
    if (kl) cap.pix.forEach((p, i) => { if (!ok(i)) return; const z = ctx.zs.lab[i]; tot.set(z, (tot.get(z) || 0) + 1); if (kl[i] === z) coin.set(z, (coin.get(z) || 0) + 1); });
    const filtra = z => kl && (coin.get(z) || 0) >= 0.3 * (tot.get(z) || 0) && (coin.get(z) || 0) >= 4;
    cap.pix.forEach((p, i) => { if (!ok(i)) return; const z = ctx.zs.lab[i]; if (filtra(z) && kl[i] !== z) return; px.push(p[0]); py.push(p[1]); lab.push(z); vals.push(cap.vals[i]); });
    return { px, py, lab, vals, res: cap.res };
  }
  /** Genera (sin guardar) los puntos de un contexto de zonas. prm = {modo: 'total'|'zona', n, sepM} */
  A.generarMuestreo = async function (ctx, prm) {
    await Geo.ensureProj4();
    const G = entradaGrilla(ctx), areaHa = {}; ((ctx.zs.zonas || [])[ctx.si] || []).forEach(z => { areaHa[z.c] = z.areaHa; });
    if (G.lab.length < 4) throw new Error('No hay píxeles con zona en este sector.');
    const o = { sepM: Math.max(5, Math.min(300, +prm.sepM || 20)), areaHa };
    if (prm.modo === 'vigor') { o.n = Math.max(4, Math.min(12, Math.floor(+prm.n || 5))); o.etiquetaValor = ctx.cap.D && /ndvi/i.test(ctx.cap.D.nombre) ? 'NDVI' : (ctx.cap.D ? ctx.cap.D.nombre : 'valor'); }
    else if (prm.modo === 'mayor') o.n = Math.max(1, Math.min(20, Math.floor(+prm.n || 1)));
    else if (prm.modo === 'zona') o.porZona = Math.max(1, Math.min(5, Math.floor(+prm.n || 1))); else o.total = Math.max(1, Math.min(20, Math.floor(+prm.n || 1)));
    const r = prm.modo === 'vigor' ? M.generarPorZona(G, o) : prm.modo === 'mayor' ? M.generarMayor(G, o) : M.generar(G, o), pr = Geo.projector(ctx.cap.epsg), k = Math.max(2, ...r.zonas.map(z => z.zona + 1));
    const puntos = r.puntos.map(q => { const [lon, lat] = pr.inv(q.x, q.y), u = utm(lon, lat); return { n: q.n, zona: q.zona, lat: +lat.toFixed(7), lon: +lon.toFixed(7), valor: +q.valor.toFixed(4), mediana: +q.mediana.toFixed(4), zonaHa: +q.areaHa.toFixed(3), manchaHa: +q.manchaHa.toFixed(3), dBordeM: Math.round(q.dBordeM), huso: u.huso, este: u.este, norte: u.norte, x: +q.x.toFixed(1), y: +q.y.toFixed(1), zn: q.zn, etiqueta: q.etiqueta }; });
    return { id: 'm' + Date.now().toString(36), sid: ctx.sid, fecha: ctx.fecha, creado: new Date().toISOString().slice(0, 10), fuente: ctx.tipo, etiqueta: ctx.etiqueta, indice: ctx.cap.D ? ctx.cap.D.nombre : '', epsg: ctx.cap.epsg, colores: ctx.cap.colorMedia && ctx.zs && ctx.zs.zonas[ctx.si] ? Object.fromEntries(ctx.zs.zonas[ctx.si].map(z => [z.c, ctx.cap.colorMedia(z.media)])) : undefined, modo: prm.modo, gen: GEN, usr: prm.modo !== 'mayor', n: +prm.n, sepM: o.sepM, k, ver: true, faltan: r.faltan, info: r.info && prm.modo !== 'vigor' ? { zona: r.info.zona, areaHa: +r.info.areaHa.toFixed(3), pctSector: +r.info.pctSector.toFixed(1), manchaHa: +r.info.manchaHa.toFixed(3), sepPedidaM: r.info.sepPedidaM, sepUsadaM: r.info.sepUsadaM, avisos: r.info.avisos } : undefined, zonas: r.zonas.map(z => ({ zona: z.zona, areaHa: +z.areaHa.toFixed(3), cuota: z.cuota, colocados: z.colocados, nManchas: z.nManchas, manchaHa: +z.manchaHa.toFixed(3), nombre: z.nombre, rank: z.rank })), avisos: prm.modo === 'vigor' ? r.info.avisos : undefined, puntos };
  };
  const etqModo = set => set.modo === 'vigor' ? set.n + ' plantas en cada zona de vigor' : set.modo === 'mayor' ? set.n + ' en la zona de mayor área' : set.modo === 'zona' ? set.n + ' por zona (elegido por el usuario)' : set.n + ' en total repartidos por zonas (elegido por el usuario)';
  /** Línea «Zona de mayor área: Zx · y ha (z % del sector) · mancha usada: w ha» */
  A.lineaZonaMayor = set => { const i = set && set.info; return i ? `Zona de mayor área: Z${i.zona + 1} · ${n0(i.areaHa, 2)} ha (${n0(i.pctSector, 0)} % del sector) · mancha usada: ${n0(i.manchaHa, 2)} ha` : ''; };
  /** Guarda el conjunto en el proyecto (reemplaza el del mismo sector, fuente y fecha) y deja visible solo este */
  A.guardarMuestreo = function (sid, set) {
    const L = ML(); L[sid] = (L[sid] || []).filter(s => !(s.fuente === set.fuente && s.etiqueta === set.etiqueta && s.fecha === set.fecha && (s.modo === 'vigor') === (set.modo === 'vigor')));
    L[sid].forEach(s => { s.ver = false; }); L[sid].unshift(set); if (L[sid].length > MAX_SETS) L[sid].length = MAX_SETS;
    if (A.bitacora) A.bitacora('suelo', `Generó ${set.puntos.length} puntos de muestreo (${set.etiqueta}, ${etqModo(set)}) en ${(A.P.sectores.find(s => s.id === sid) || {}).nombre || sid}`);
    A.cambio(); A.pintarPuntosMapa(); return set;
  };

  /* ---------- Migración (v2.16): conjuntos antiguos (repartidos por zonas) → zona de mayor área ---------- */
  const migrando = new Set(), fallidos = new Set();
  /** Regenera, en la zona de mayor área, los conjuntos antiguos del sector de `ctx` que vienen de la misma fuente (fecha, temporada o CEM). Conserva id, visibilidad, n.º de puntos y separación. Devuelve cuántos regeneró */
  A.migrarMuestreo = async function (ctx) {
    let hechos = 0; const sid = ctx.sid;
    for (const old of (ML()[sid] || []).slice()) {
      if (!esAntiguo(old) || old.fuente !== ctx.tipo || migrando.has(old.id) || fallidos.has(old.id)) continue;
      migrando.add(old.id);
      try {
        const n = Math.max(1, Math.min(20, (old.puntos || []).length || +old.n || 6)), ns = await A.generarMuestreo(ctx, { modo: 'mayor', n, sepM: old.sepM || 20 });
        ns.id = old.id; ns.ver = old.ver; const L = ML()[sid] || [], i = L.findIndex(x => x.id === old.id); if (i < 0) continue;
        L[i] = ns; hechos++;
        ML()[sid] = L.filter((x, j) => !(j > i && esAntiguo(x) && x.fuente === ns.fuente && x.etiqueta === ns.etiqueta && x.fecha === ns.fecha));
      } catch (e) { fallidos.add(old.id); console.warn('Migración de puntos de muestreo:', e.message); }
      finally { migrando.delete(old.id); }
    }
    if (hechos) { const nom = (A.P.sectores.find(s => s.id === sid) || {}).nombre || sid; if (A.bitacora) A.bitacora('suelo', `Regeneró ${hechos} conjunto(s) de puntos de muestreo antiguos de ${nom} en la zona de mayor área`); A.cambio(); A.pintarPuntosMapa(); }
    return hechos;
  };
  /** Al abrir el proyecto: regenera sin abrir el panel los conjuntos antiguos cuyas zonas se pueden reconstruir (mapa de la fecha guardado o capa CEM); el resto se regenera al abrir el sector */
  A.migrarMuestreoAuto = async function () {
    const P = A.P; A.temp.pm = { modo: 'mayor', n: 6, nz: 2, sep: 20 }; // el modo repartir solo rige si el usuario lo elige en esta sesión
    const pend = P.sectores.filter(s => (ML()[s.id] || []).some(esAntiguo)); if (!pend.length) return 0;
    await Geo.ensureProj4(); let tot = 0;
    for (const s of pend) {
      for (const f of [...new Set((ML()[s.id] || []).filter(esAntiguo).map(x => x.fuente + '|' + x.fecha + '|' + x.indice))]) {
        const [fuente, fecha, indN] = f.split('|'); let ctx = null;
        try {
          if (fuente === 'fecha' && P.ndvi && P.ndvi.mapas && P.ndvi.mapas[fecha]) {
            const ik = Object.keys(root.Engine.INDICES).find(k => root.Engine.INDICES[k].nombre === indN) || 'ndvi', cap = A.capaActual({ fecha, indice: ik }), zs = cap && A.zonasSuaves(cap, 'grupos'), si = cap ? cap.sids.indexOf(s.id) : -1;
            if (zs && si >= 0 && zs.zonas[si]) ctx = { sid: s.id, nombre: s.nombre, cap, zs, si, tipo: 'fecha', etiqueta: `${cap.D.nombre} · ${fecha}`, fecha };
          } else if (fuente === 'cem' && P.cem && P.cem.grilla && A.cemDescriptor) {
            const c = (P.cem.capas || []).find(q => P.cem.grilla.vals[q.id] && (ML()[s.id] || []).some(x => esAntiguo(x) && x.fuente === 'cem' && x.etiqueta.includes(q.nombre)));
            if (c) { const prev = A.temp.cemSel; A.temp.cemSel = c.id; const cap = A.cemDescriptor(); A.temp.cemSel = prev; const zs = cap && A.zonasSuaves(cap, 'grupos'), si = cap ? cap.sids.indexOf(s.id) : -1;
              if (zs && si >= 0 && zs.zonas[si]) ctx = { sid: s.id, nombre: s.nombre, cap, zs, si, tipo: 'cem', etiqueta: `Suelo · ${/cem/i.test(c.nombre) ? c.nombre : 'CEM ' + c.nombre}${c.profundidad ? ' (' + c.profundidad + ')' : ''}`, fecha: c.fecha || String(c.importado || new Date().toISOString()).slice(0, 10) }; }
          }
        } catch (e) { ctx = null; }
        if (ctx) tot += await A.migrarMuestreo(ctx);
      }
    }
    if (A.vista === 'campo' || A.vista === 'sectores') A.pintarPuntosMapa();
    return tot;
  };

  /* ---------- Exportación ---------- */
  const COLS = ['N°', 'Sector', 'Zona', 'Superficie de la zona (ha)', 'Latitud', 'Longitud', 'Huso UTM', 'Este (m)', 'Norte (m)', 'Valor', 'Mediana de la zona', 'Mancha mayor (ha)', 'Distancia al borde de la mancha (m)', 'Origen', 'Fecha'];
  const filas = (set, s) => [COLS].concat(set.puntos.map(p => [p.n, s.nombre, p.etiqueta || 'Z' + (p.zona + 1), p.zonaHa, p.lat, p.lon, p.huso, p.este, p.norte, p.valor, p.mediana, p.manchaHa, p.dBordeM, set.etiqueta, set.fecha]));
  const aCSV = f => '﻿' + f.map(r => r.map(c => { const t = typeof c === 'number' ? String(c).replace('.', ',') : String(c ?? ''); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(';')).join('\r\n');
  const descP = (set, p) => `Zona Z${p.zona + 1} (${n0(p.zonaHa, 2)} ha) · ${set.etiqueta}: ${n0(p.valor, 3)} · UTM ${p.huso} ${n0(p.este, 0)} E ${n0(p.norte, 0)} N`;
  A.kmlPuntos = (pts, nombre) => `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(nombre)}</name>${pts.map(p => `<Placemark><name>${xml(p.nombre)}</name><description>${xml(p.desc || '')}</description><Point><coordinates>${p.lon},${p.lat},0</coordinates></Point></Placemark>`).join('')}</Document></kml>`;
  A.exportarMuestreo = async function (set, s, tipo) {
    const nom = `puntos_muestreo_${slug(s.nombre)}_${set.fecha}`, pts = set.puntos.map(p => ({ lat: p.lat, lon: p.lon, nombre: p.etiqueta ? `${s.nombre} ${p.etiqueta}` : `${s.nombre} P${p.n}`, desc: descP(set, p) }));
    if (tipo === 'csv') IO.download(nom + '.csv', aCSV(filas(set, s)), 'text/csv;charset=utf-8');
    else if (tipo === 'xlsx') await IO.exportXLSX(nom + '.xlsx', { 'Puntos de muestreo': filas(set, s), 'Zonas': [['Zona', 'Superficie (ha)', 'Puntos pedidos', 'Puntos colocados', 'Manchas', 'Mancha mayor (ha)']].concat(set.zonas.map(z => ['Z' + (z.zona + 1), z.areaHa, z.cuota, z.colocados, z.nManchas, z.manchaHa])) });
    else if (tipo === 'gpx') IO.download(nom + '.gpx', X.gpx(pts, `Puntos de muestreo ${s.nombre}`), 'application/gpx+xml');
    else if (tipo === 'kml') IO.download(nom + '.kml', A.kmlPuntos(pts, `Puntos de muestreo ${s.nombre}`), 'application/vnd.google-earth.kml+xml');
  };

  /* ---------- KMZ de puntos de muestreo (v2.36): para usar en Map Marker / Google Earth mientras tanto ---------- */
  /** Conjunto que se exporta de un sector: el pedido (activo en pantalla), si no el que está visible en el mapa, si no el más reciente. Los conjuntos antiguos (sin regenerar) no se exportan */
  A.setParaKMZ = (sid, preferId) => {
    const vigor = (A.temp.pm || {}).donde === 'vigor'; // v2.42: «Dónde muestrear» decide qué conjunto se exporta (por defecto, el de siempre)
    const sets = (ML()[sid] || []).filter(x => !esAntiguo(x) && x.puntos && x.puntos.length && (x.modo === 'vigor') === vigor);
    return sets.find(x => x.id === preferId) || sets.find(x => x.ver) || sets.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0] || null;
  };
  /** Arma los sectores para el KMZ. sid = un sector, o null = todos los que tengan puntos. Los números de sector (S3) salen de todos los sectores del proyecto, así son iguales en ambos botones */
  A.sectoresKMZ = (sid, preferId, contorno) => {
    const todos = A.P.sectores, nums = X.numerosSector(todos.map(s => s.nombre));
    return todos.map((s, i) => ({ s, i })).filter(({ s }) => !sid || s.id === sid).map(({ s, i }) => ({ nombre: s.nombre, num: nums[i], color: X.COLORES_SECTOR[i % X.COLORES_SECTOR.length], geom: contorno === false ? null : s.geom, set: A.setParaKMZ(s.id, s.id === sid ? preferId : null) })).filter(q => q.set);
  };
  A.descargarKMZ = (sid, preferId) => {
    const st = A.temp.pm || {}, secs = A.sectoresKMZ(sid, preferId, st.contorno);
    if (!secs.length) { toast('No hay puntos de muestreo para exportar. Genera los puntos primero.', 'error'); return 0; }
    const nombre = sid ? `Puntos de muestreo ${secs[0].nombre}` : `Puntos de muestreo ${(A.P.finca && A.P.finca.nombre) || A.P.nombre || 'todos los sectores'}`;
    const arch = sid ? `puntos_muestreo_${slug(secs[0].nombre)}_${secs[0].set.fecha}.kmz` : `puntos_muestreo_todos_los_sectores_${new Date().toISOString().slice(0, 10)}.kmz`;
    IO.download(arch, X.kmzMuestreo(secs, { nombre, contorno: st.contorno !== false }), 'application/vnd.google-earth.kmz');
    const n = secs.reduce((a, q) => a + q.set.puntos.length, 0); toast(`KMZ listo: ${n} puntos en ${secs.length} sector(es)`); return n;
  };

  /* ---------- v2.36.2: un solo botón que genera los puntos de TODOS los sectores y descarga un único KMZ ---------- */
  const ultN = () => { try { const v = +localStorage.getItem('crea_pm_nsec'); return v >= 1 && v <= 20 ? Math.floor(v) : 3; } catch (e) { return 3; } };
  const archivoSeguro = t => String(t || 'finca').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_.]+/g, '_').replace(/^[_.]+|[_.]+$/g, '') || 'finca';
  /** Contexto de zonas vigente de un sector (fecha vigente del índice activo, zonas de temporada o CEM si es la capa activa): {ctx} | {motivo} */
  A.ctxMuestreoSector = async function (s) {
    if (!s.geom) return { motivo: 'sin polígono' };
    const P = A.P;
    if (A.temp.fuenteMapa === 'cem' && A.cemDescriptor) {
      const cap = A.cemDescriptor(), zs = cap && A.zonasSuaves(cap, 'grupos'), si = cap ? cap.sids.indexOf(s.id) : -1;
      if (zs && si >= 0 && zs.zonas[si] && zs.zonas[si].length) {
        const c = (P.cem && P.cem.capas || []).find(q => q.id === cap.clave);
        return { ctx: { sid: s.id, nombre: s.nombre, cap, zs, si, tipo: 'cem', etiqueta: c ? `Suelo · ${/cem/i.test(c.nombre) ? c.nombre : 'CEM ' + c.nombre}${c.profundidad ? ' (' + c.profundidad + ')' : ''}` : `${cap.D.nombre} · zonas del sector`, fecha: c ? (c.fecha || String(c.importado || new Date().toISOString()).slice(0, 10)) : new Date().toISOString().slice(0, 10), onPintar: () => { } } };
      }
      return { motivo: 'falta calcular las zonas de CEM' };
    }
    const ind = A.temp.indiceMapa || 'ndvi', f = A.ultimaFechaMapa && A.ultimaFechaMapa(), cap = f && A.capaActual({ fecha: f, indice: ind });
    if (cap && cap.clave === ind) {
      const zs = A.zonasSuaves(cap, 'grupos'), si = cap.sids.indexOf(s.id);
      if (zs && si >= 0 && zs.zonas[si] && zs.zonas[si].length) return { ctx: { sid: s.id, nombre: s.nombre, cap, zs, si, tipo: 'fecha', etiqueta: `${cap.D.nombre} · ${f}`, fecha: f, onPintar: () => { } } };
    }
    if (A.sp2 && A.sp2.ctxTemporadaSector) { const c = await A.sp2.ctxTemporadaSector(s, ind); if (c) return { ctx: c }; }
    return { motivo: 'falta calcular el índice' };
  };
  /** Genera (y guarda) los puntos de todos los sectores con zonas y descarga un único KMZ. opts = {n, contorno, progreso(i, total, nombre)} → {n, sectores, omitidos:[{nombre, motivo}], archivo} */
  A.generarKMZTodos = async function (opts) {
    opts = opts || {}; const vigor = opts.modo === 'vigor', P = A.P, n = vigor ? Math.max(4, Math.min(12, Math.floor(+opts.n || 5))) : Math.max(1, Math.min(20, Math.floor(+opts.n || 3))), sep = (A.temp.pm && A.temp.pm.sep) || 20, nums = X.numerosSector(P.sectores.map(s => s.nombre)), secs = [], omitidos = [];
    for (let i = 0; i < P.sectores.length; i++) {
      const s = P.sectores[i]; if (opts.progreso) opts.progreso(i, P.sectores.length, s.nombre); await new Promise(r => setTimeout(r, 0));
      const r = await A.ctxMuestreoSector(s); if (!r.ctx) { omitidos.push({ nombre: s.nombre, motivo: r.motivo }); continue; }
      try {
        const ns = await A.generarMuestreo(r.ctx, { modo: vigor ? 'vigor' : 'mayor', n, sepM: sep }); A.guardarMuestreo(s.id, ns);
        secs.push({ nombre: s.nombre, num: nums[i], color: X.COLORES_SECTOR[i % X.COLORES_SECTOR.length], geom: opts.contorno === false ? null : s.geom, set: ns });
      } catch (e) { omitidos.push({ nombre: s.nombre, motivo: e.message }); }
    }
    if (opts.progreso) opts.progreso(P.sectores.length, P.sectores.length, '');
    const out = { n: 0, sectores: secs.length, omitidos, archivo: null };
    if (!secs.length) return out;
    if (!vigor) try { localStorage.setItem('crea_pm_nsec', String(n)); } catch (e) { /* sin almacenamiento */ }
    const finca = (P.finca && P.finca.nombre) || P.nombre || 'finca', hoy = new Date().toISOString().slice(0, 10); out.archivo = `puntos_muestreo_${archivoSeguro(finca)}_${hoy}.kmz`;
    IO.download(out.archivo, X.kmzMuestreo(secs, { nombre: `Puntos de muestreo ${finca}`, contorno: opts.contorno !== false }), 'application/vnd.google-earth.kmz');
    out.n = secs.reduce((a, q) => a + q.set.puntos.length, 0); return out;
  };
  /** Control «Muestras por sector» + «Descargar KMZ de todos los sectores» (Satélite y Zonas y grupos) */
  A.muestreoTodosUI = function (box) {
    if (!box) return; const T = A.temp.pmt = A.temp.pmt || { n: ultN(), contorno: true, res: null };
    const sinGeom = !A.P.sectores.some(s => s.geom), r = T.res, vig = A.temp.pm.donde === 'vigor';
    const avisos = r ? `${r.archivo ? `<p class="small"><b>KMZ descargado:</b> ${esc(r.archivo)} · ${r.n} puntos en ${r.sectores} sector(es).</p>` : '<p class="small sol"><b>No se descargó nada:</b> ningún sector tiene zonas calculadas. Calcula un índice satelital (o importa CEM) para formar las zonas y vuelve a intentarlo.</p>'}${r.omitidos.length ? `<p class="small sol">${r.omitidos.map(o => `Sin puntos: ${esc(o.nombre)} (${esc(o.motivo)})`).join('<br>')}</p><div class="row wrap"><button class="btn sm" type="button" data-pmt="calc">Calcular índice</button></div>` : ''}` : '';
    box.innerHTML = `<div class="pmt-caja" style="border:2px solid var(--verde,#2f6b4f);border-radius:10px;padding:10px 12px;margin:8px 0"><div class="row wrap" style="align-items:flex-end;gap:10px"><label class="fld inline"><span>Dónde muestrear</span><select data-pmt="donde"><option value="mayor" ${vig ? '' : 'selected'}>Zona de mayor área (Kc del sector)</option><option value="vigor" ${vig ? 'selected' : ''}>Cada zona de vigor (evaluación por zona)</option></select></label>${vig ? `<label class="fld inline"><span>Plantas por zona (mín. 4)</span><input type="number" data-pmt="nv" min="4" max="12" step="1" value="${Math.max(4, Math.min(12, A.temp.pm.nv || 5))}" style="width:5.5em"></label>` : `<label class="fld inline"><span>Muestras por sector</span><input type="number" data-pmt="n" min="1" max="20" step="1" value="${T.n}" style="width:5.5em"></label>`}<button class="btn primary" type="button" data-pmt="go" ${sinGeom ? 'disabled' : ''} title="Genera los puntos de muestreo de todos los sectores con zonas y descarga un solo KMZ con una carpeta por sector">Descargar KMZ de todos los sectores</button><label class="chk"><input type="checkbox" data-pmt="cont" ${T.contorno ? 'checked' : ''}><span>Incluir contorno de sectores</span></label></div><progress data-pmt="bar" value="0" max="1" hidden style="width:100%;margin-top:6px"></progress><div data-pmt="msg" class="muted small" aria-live="polite"></div><div data-pmt="res">${avisos}</div></div>`;
    const q = k => box.querySelector(`[data-pmt="${k}"]`);
    if (q('n')) q('n').onchange = e => { T.n = Math.max(1, Math.min(20, Math.floor(+e.target.value || 1))); e.target.value = T.n; };
    if (q('nv')) q('nv').onchange = e => { A.temp.pm.nv = Math.max(4, Math.min(12, Math.floor(+e.target.value || 5))); e.target.value = A.temp.pm.nv; };
    q('donde').onchange = e => { A.temp.pm.donde = e.target.value; T.res = null; A.muestreoTodosUI(box); };
    q('cont').onchange = e => { T.contorno = e.target.checked; };
    const cb = q('calc'); if (cb) cb.onclick = () => { location.hash = 'satelite'; };
    q('go').onclick = async () => {
      const b = q('go'), bar = q('bar'), msg = q('msg'); if (q('n')) T.n = Math.max(1, Math.min(20, Math.floor(+q('n').value || 1))); b.disabled = true; bar.hidden = false;
      try {
        T.res = await A.generarKMZTodos({ modo: A.temp.pm.donde === 'vigor' ? 'vigor' : 'mayor', n: A.temp.pm.donde === 'vigor' ? A.temp.pm.nv : T.n, contorno: T.contorno, progreso: (i, t, nom) => { bar.max = t; bar.value = i; msg.textContent = nom ? `Generando ${nom} (${i + 1} de ${t})…` : 'Armando el KMZ…'; } });
        if (T.res.archivo) toast(`KMZ listo: ${T.res.n} puntos en ${T.res.sectores} sector(es)`); else toast('Ningún sector tiene zonas calculadas', 'error');
        if (A.pintarPuntosMapa) A.pintarPuntosMapa();
      } catch (e) { console.error(e); toast('No se pudo crear el KMZ: ' + e.message, 'error'); T.res = null; }
      if (box.isConnected) A.muestreoTodosUI(box);
    };
  };

  /* ---------- Interfaz de puntos de muestreo (panel del sector y vista Suelo) ---------- */
  A.temp.pm = A.temp.pm || { modo: 'mayor', n: 6, nz: 2, sep: 20 };
  /**
   * Dibuja los controles, la lista de conjuntos guardados del sector y la tabla del conjunto activo.
   * ctx = {sid, nombre, cap, zs, si, tipo, etiqueta, fecha, onPintar} | null (sin zonas).
   */
  A.muestreoUI = function (box, ctx, sector) {
    if (!box) return; const st = A.temp.pm, sid = sector.id, sets = A.muestreoSets(sid);
    if (!st.act || !sets.some(x => x.id === st.act)) st.act = (sets.find(x => x.ver) || sets[0] || {}).id;
    const set = sets.find(x => x.id === st.act);
    if (ctx && sets.some(x => esAntiguo(x) && x.fuente === ctx.tipo && !fallidos.has(x.id)) && !box.dataset.migrando) { // v2.16: conjunto antiguo → se regenera en la zona de mayor área
      box.dataset.migrando = '1';
      A.migrarMuestreo(ctx).then(n => { delete box.dataset.migrando; if (n) { if (ctx.onPintar) ctx.onPintar(); else A.pintarPuntosMapa(); if (box.isConnected) A.muestreoUI(box, ctx, sector); toast(`${n} conjunto(s) de puntos antiguos regenerado(s) en la zona de mayor área`); } }).catch(() => { delete box.dataset.migrando; });
    }
    const pintar = () => { A.pintarPuntosMapa(); if (ctx && ctx.onPintar) ctx.onPintar(); else if (A.pm2Pintar) A.pm2Pintar(); };
    const vig = st.donde === 'vigor';
    const nIn = st.modo === 'zona' ? `<input type="number" data-pm="n" min="1" max="5" step="1" value="${Math.min(5, st.nz)}">` : `<input type="number" data-pm="n" min="1" max="20" step="1" value="${Math.min(20, st.n)}">`;
    const refs = RF(), tabla = set && esAntiguo(set) ? `<p class="small"><span class="sol">Este conjunto se creó con una versión anterior (puntos repartidos por todas las zonas) y no se muestra en el mapa. ${ctx && ctx.tipo === set.fuente ? 'Se está regenerando en la zona de mayor área.' : 'Se regenerará en la zona de mayor área al abrir este sector con zonas de la misma fuente, o toca «Generar de nuevo».'}</span></p>` : set ? `${set.modo === 'vigor' ? `<p class="small" data-zvigor><b>Evaluación por zona de vigor:</b> ${set.n} plantas en cada una de las ${set.zonas.length} zona(s).${(set.avisos || []).map(a => `<br><span class="sol">${esc(a)}</span>`).join('')}</p>` : ''}${set.info ? `<p class="small" data-zmayor><b>${esc(A.lineaZonaMayor(set))}</b>${(set.info.avisos || []).map(a => `<br><span class="sol">${esc(a)}</span>`).join('')}</p>` : ''}<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>N°</th><th>Zona</th><th>Superficie de la zona</th><th>Latitud</th><th>Longitud</th><th>UTM (huso, este, norte)</th><th>${esc(set.indice || 'Valor')}</th><th></th></tr></thead><tbody>${set.puntos.map(p => `<tr data-pn="${p.n}"><td><b>${p.n}</b></td><td><i class="sw" style="background:${colorZona(p.zona, set.k, set)}"></i>${esc(p.etiqueta || 'Z' + (p.zona + 1))}</td><td>${n0(p.zonaHa, 2)} ha</td><td>${p.lat.toFixed(6).replace('.', ',')}</td><td>${p.lon.toFixed(6).replace('.', ',')}</td><td>${esc(p.huso)} · ${n0(p.este, 0)} · ${n0(p.norte, 0)}</td><td>${n0(p.valor, 3)}</td><td><button class="btn sm" data-ir="${p.n}">Ir al punto</button> <span class="ed-acc"><button class="icon-btn" data-pped="${p.n}" title="Editar punto (coordenadas)" aria-label="Editar punto ${p.n}">${A.ico('editar')}</button><button class="icon-btn" data-ppdel="${p.n}" title="Eliminar punto" aria-label="Eliminar punto ${p.n}">${A.ico('basura')}</button></span></td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">Zonas: ${set.zonas.filter(z => set.modo !== 'mayor' || z.cuota || z.colocados).map(z => `Z${z.zona + 1} ${n0(z.areaHa, 2)} ha → ${z.colocados} punto${z.colocados === 1 ? '' : 's'}${z.cuota !== z.colocados ? ` (pedidos ${z.cuota})` : ''}`).join(' · ')}.${set.faltan ? ` <span class="sol">No cupieron ${set.faltan} punto(s) con la separación de ${set.sepM} m.</span>` : ''}</p>
      <div class="row wrap"><button class="btn sm" data-pmx="csv">CSV</button><button class="btn sm" data-pmx="xlsx">Excel</button><button class="btn sm" data-pmx="gpx">GPX</button><button class="btn sm" data-pmx="kml">KML</button>${refs.length && ctx ? '<button class="btn sm" data-pmx="cmp">Comparar con calicatas</button>' : ''}</div><div data-pmcmp></div>` : '';
    box.innerHTML = `<p class="muted small">Por defecto los puntos van <b>todos en la zona de mayor superficie</b> del sector (la que decide el riego), dentro de su mancha contigua más grande, agrupados, en puntos interiores y con valor cercano a la mediana de la zona; si no caben con la separación pedida se reduce hasta 10 m y se avisa. Los conjuntos creados con versiones anteriores se regeneran solos así. Las otras opciones, que solo rigen si las eliges tú: <b>Repartir por todas las zonas</b> (los puntos se reparten entre las zonas según su superficie, mínimo 1 por zona si alcanzan, cada uno en la mancha mayor de su zona) o <b>Por zona</b> (1–5 en cada zona).</p>
      <div class="row wrap"><label class="fld inline"><span>Dónde muestrear</span><select data-pm="donde"><option value="mayor" ${vig ? '' : 'selected'}>Zona de mayor área (Kc del sector)</option><option value="vigor" ${vig ? 'selected' : ''}>Cada zona de vigor (evaluación por zona)</option></select></label>${vig ? `<label class="fld inline"><span>Plantas por zona (mín. 4)</span><input type="number" data-pm="nv" min="4" max="12" step="1" value="${Math.max(4, Math.min(12, st.nv || 5))}"></label>` : ''}</div>
      ${vig ? '<p class="muted small"><b>Evaluación por zona:</b> N plantas en cada zona de vigor, dentro de la mancha contigua mayor de la zona. En cada punto mide el largo de <b>todos los brotes de la planta entera</b> (o de media planta y se multiplica por 2); luego anota los largos en «Medición por zona de vigor» (Métodos y parámetros). El Kc del sector sigue usando la zona de mayor área.</p>' : ''}
      <div class="row wrap"><label class="fld inline" ${vig ? 'style="display:none"' : ''}><span>Cantidad</span><select data-pm="modo"><option value="mayor" ${st.modo === 'mayor' ? 'selected' : ''}>En la zona de mayor área</option><option value="total" ${st.modo === 'total' ? 'selected' : ''}>Repartir por todas las zonas</option><option value="zona" ${st.modo === 'zona' ? 'selected' : ''}>Por zona</option></select></label><label class="fld inline" ${vig ? 'style="display:none"' : ''}><span>${st.modo === 'zona' ? 'Puntos por zona (1–5)' : st.modo === 'mayor' ? 'Puntos en la zona mayor (1–20)' : 'Puntos en el sector (1–20)'}</span>${nIn}</label><label class="fld inline"><span>Separación mínima (m)</span><input type="number" data-pm="sep" min="5" max="300" step="5" value="${st.sep}"></label><button class="btn sm primary" data-pm="gen" ${ctx ? '' : 'disabled'}>${set ? 'Generar de nuevo' : 'Generar puntos'}</button></div>
      ${ctx ? `<p class="muted small">Zonas: ${esc(ctx.etiqueta)}.</p>` : '<p class="muted small">Necesita zonas en pantalla para este sector (calcula el índice o importa CEM).</p>'}
      <div class="kmz-fila"><button class="btn sm primary" type="button" data-kmz="sec" ${A.setParaKMZ(sid, st.act) ? '' : 'disabled'} title="KMZ con los puntos de este sector (nombres S&lt;sector&gt;-P&lt;n&gt;) para abrir en Map Marker o Google Earth">Descargar KMZ de puntos de muestreo</button><button class="btn sm" type="button" data-kmz="todos" ${A.sectoresKMZ(null).length ? '' : 'disabled'} title="Un solo KMZ con una carpeta por sector">Descargar KMZ · Todos los sectores</button><label class="chk"><input type="checkbox" data-kmz-cont ${st.contorno !== false ? 'checked' : ''}><span>Incluir el contorno del sector</span></label></div>
      ${sets.length ? `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Guardados en este sector</th><th>Fecha</th><th>Puntos</th><th>En el mapa</th><th></th></tr></thead><tbody>${sets.map(x => `<tr class="${x.id === st.act ? 'sel' : ''}" data-set="${esc(x.id)}"><td>${esc(x.etiqueta)}</td><td>${esc(x.fecha)}</td><td>${x.puntos.length} (${etqModo(x)}, ≥ ${(x.info && x.info.sepUsadaM) || x.sepM} m)${esAntiguo(x) ? ' · <span class="sol">antiguo: se regenera en la zona de mayor área</span>' : ''}</td><td><input type="checkbox" data-pver="${esc(x.id)}" ${x.ver ? 'checked' : ''}></td><td><span class="ed-acc"><button class="icon-btn" data-pedit="${esc(x.id)}" title="Editar nombre del conjunto" aria-label="Editar conjunto de puntos">${A.ico('editar')}</button><button class="icon-btn" data-pdel="${esc(x.id)}" title="Eliminar conjunto" aria-label="Eliminar conjunto de puntos">${A.ico('basura')}</button></span></td></tr>`).join('')}</tbody></table></div>` : ''}
      ${tabla}`;
    const rd = () => A.muestreoUI(box, ctx, sector);
    $$('[data-pm="modo"]', box).forEach(e => e.onchange = () => { st.modo = e.value; rd(); });
    $$('[data-pm="donde"]', box).forEach(e => e.onchange = () => { st.donde = e.value; rd(); });
    $$('[data-pm="nv"]', box).forEach(e => e.onchange = () => { st.nv = Math.max(4, Math.min(12, Math.floor(+e.value || 5))); e.value = st.nv; });
    $$('[data-pm="n"]', box).forEach(e => e.onchange = () => { const v = Math.max(1, Math.min(st.modo === 'zona' ? 5 : 20, Math.floor(+e.value || 1))); if (st.modo === 'zona') st.nz = v; else st.n = v; e.value = v; });
    $$('[data-pm="sep"]', box).forEach(e => e.onchange = () => { st.sep = Math.max(5, Math.min(300, +e.value || 20)); e.value = st.sep; });
    const g = $('[data-pm="gen"]', box); if (g) g.onclick = async () => {
      g.disabled = true; g.textContent = 'Calculando…';
      try { const n = vig ? Math.max(4, st.nv || 5) : st.modo === 'zona' ? st.nz : st.n, ns = await A.generarMuestreo(ctx, { modo: vig ? 'vigor' : st.modo, n, sepM: st.sep }); A.guardarMuestreo(sid, ns); st.act = ns.id; if (ctx.onPintar) ctx.onPintar(); toast(`${ns.puntos.length} puntos de muestreo en ${sector.nombre}${ns.faltan ? ` (no cupieron ${ns.faltan})` : ''}${ns.info && ns.info.avisos && ns.info.avisos.length ? ' · ' + ns.info.avisos[0] : ''}`); }
      catch (e) { console.error(e); toast(e.message, 'error'); }
      rd();
    };
    $$('[data-set]', box).forEach(tr => tr.onclick = e => { if (e.target.closest('[data-pver],[data-pdel],[data-pedit]')) return; st.act = tr.dataset.set; rd(); });
    $$('[data-pver]', box).forEach(c => c.onchange = () => { sets.find(x => x.id === c.dataset.pver).ver = c.checked; A.cambio(); pintar(); });
    $$('[data-pdel]', box).forEach(b => b.onclick = () => { const x = sets.find(q => q.id === b.dataset.pdel); if (!x) return; A.eliminar220({ texto: `¿Eliminar el conjunto de ${x.puntos.length} puntos de muestreo <b>${esc(x.etiqueta)}</b> (${esc(x.fecha)}) de ${esc(sector.nombre)}?`, msg: 'Conjunto de puntos eliminado', bit: `Eliminó un conjunto de puntos de muestreo (${x.etiqueta}) de ${sector.nombre}`, zona: 'suelo', hacer: () => { ML()[sid] = sets.filter(q => q !== x); if (!ML()[sid].length) delete ML()[sid]; }, render: () => { pintar(); rd(); } }); });
    $$('[data-pedit]', box).forEach(b => b.onclick = async () => { const x = sets.find(q => q.id === b.dataset.pedit); if (!x) return; const r = await A.pedirCampos('Editar conjunto de puntos', [{ k: 'etiqueta', label: 'Nombre del conjunto', val: x.etiqueta, max: 120 }, { k: 'fecha', label: 'Fecha', type: 'date', val: x.fecha }]); if (!r || !String(r.etiqueta).trim()) return; x.etiqueta = String(r.etiqueta).trim().slice(0, 120); if (r.fecha) x.fecha = r.fecha; A.cambio(); pintar(); rd(); toast('Conjunto actualizado'); });
    $$('[data-ppdel]', box).forEach(b => b.onclick = e => { e.stopPropagation(); const n = +b.dataset.ppdel; A.eliminar220({ texto: `¿Eliminar el punto <b>${n}</b> de este conjunto?`, msg: `Punto ${n} eliminado`, bit: `Eliminó el punto ${n} de un conjunto de muestreo de ${sector.nombre}`, zona: 'suelo', hacer: () => { set.puntos = set.puntos.filter(q => q.n !== n); if (!set.puntos.length) ML()[sid] = sets.filter(q => q !== set); }, render: () => { pintar(); rd(); } }); });
    $$('[data-pped]', box).forEach(b => b.onclick = async e => { e.stopPropagation(); const p = set.puntos.find(q => q.n === +b.dataset.pped); if (!p) return; const r = await A.pedirCampos(`Editar punto ${p.n}`, [{ k: 'lat', label: 'Latitud', type: 'number', step: 'any', val: p.lat }, { k: 'lon', label: 'Longitud', type: 'number', step: 'any', val: p.lon }], 'Mover el punto cambia solo sus coordenadas; la zona y el valor se conservan.'); if (!r) return; const la = +r.lat, lo = +r.lon; if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return toast('Coordenadas no válidas', 'error'); await Geo.ensureProj4(); const u = utm(lo, la); p.lat = +la.toFixed(7); p.lon = +lo.toFixed(7); p.huso = u.huso; p.este = u.este; p.norte = u.norte; if (set.epsg) { const [x, y] = Geo.projector(set.epsg).fwd(lo, la); p.x = +x.toFixed(1); p.y = +y.toFixed(1); } p.editado = true; A.cambio(); pintar(); rd(); toast('Punto actualizado'); });
    $$('[data-ir]', box).forEach(b => b.onclick = e => { e.stopPropagation(); A.irAlPunto(sid, set.id, +b.dataset.ir); });
    $$('[data-pn]', box).forEach(tr => tr.onclick = e => { if (e.target.closest('[data-ir],[data-pped],[data-ppdel]')) return; const p = set.puntos.find(q => q.n === +tr.dataset.pn); if (p && Geo.map && ctx && ctx.alMapa) ctx.alMapa(p); else if (p && Geo.map) Geo.map.setView([p.lat, p.lon], Math.max(Geo.map.getZoom(), 17)); });
    $$('[data-kmz]', box).forEach(b => b.onclick = () => { try { A.descargarKMZ(b.dataset.kmz === 'sec' ? sid : null, st.act); } catch (e) { console.error(e); toast('No se pudo crear el KMZ: ' + e.message, 'error'); } });
    $$('[data-kmz-cont]', box).forEach(c => c.onchange = () => { st.contorno = c.checked; });
    $$('[data-pmx]', box).forEach(b => b.onclick = async () => {
      if (b.dataset.pmx === 'cmp') return comparar(box.querySelector('[data-pmcmp]'), ctx, set, sector);
      try { await A.exportarMuestreo(set, sector, b.dataset.pmx); } catch (e) { toast('No se pudo exportar: ' + e.message, 'error'); }
    });
  };
  /** Compara las calicatas / puntos de referencia con los puntos sugeridos (zona en que cae cada una y distancia al punto sugerido más cercano de su zona) */
  A.compararCalicatas = async function (ctx, set) {
    await Geo.ensureProj4(); const pr = Geo.projector(ctx.cap.epsg), G = entradaGrilla(ctx);
    const refs = RF().filter(r => (A.P.puntosRefVer || {})[r.grupo] !== false), rp = refs.map(r => { const [x, y] = pr.fwd(r.lon, r.lat); return { x, y }; });
    const res = M.compararRefs(rp, G, set.puntos.map(p => ({ n: p.n, zona: p.zona, x: p.x, y: p.y })));
    return refs.map((r, i) => Object.assign({ ref: r }, res[i]));
  };
  async function comparar(el, ctx, set, sector) {
    const rows = (await A.compararCalicatas(ctx, set)).filter(r => r.zona != null), z = r => 'Z' + (r.zona + 1);
    if (!rows.length) { el.innerHTML = '<p class="muted small">Ninguna calicata cae dentro de este sector.</p>'; return; }
    const d = rows.filter(r => r.dZona != null).map(r => r.dZona), md = d.length ? d.reduce((a, b) => a + b, 0) / d.length : null;
    el.innerHTML = `<h4>Calicatas dentro del sector frente a los puntos sugeridos</h4><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Calicata</th><th>Zona en que cae</th><th>Punto sugerido más cercano de su zona</th><th>Distancia</th><th>Punto sugerido más cercano (cualquier zona)</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.ref.grupo)} ${esc(r.ref.nombre)}</td><td>${z(r)}</td><td>${r.nZona != null ? 'P' + r.nZona : '–'}</td><td>${r.dZona != null ? n0(r.dZona, 0) + ' m' : '–'}</td><td>${r.nMin != null ? 'P' + r.nMin + ' (' + n0(r.dMin, 0) + ' m)' : '–'}</td></tr>`).join('')}</tbody></table></div>${md != null ? `<p class="muted small">${rows.length} calicata(s) en el sector · distancia media al punto sugerido de su zona: ${n0(md, 0)} m.</p>` : ''}`;
  }

  /* ---------- Puntos de referencia / calicatas ---------- */
  /** Guarda (o reemplaza) un grupo de puntos de referencia. items = [{nombre, lon, lat, props}]; campoNum = campo que lleva la numeración (opcional). Devuelve cuántos guardó */
  A.puntosRefAgregar = function (grupo, items, campoNum) {
    const P = A.P, ya = RF().filter(r => r.grupo === grupo).length; P.puntosRef = RF().filter(r => r.grupo !== grupo);
    const nuevos = items.map((it, i) => {
      const num = campoNum && it.props && it.props[campoNum] != null ? parseFloat(String(it.props[campoNum]).replace(',', '.')) : parseFloat(String(it.nombre).replace(',', '.'));
      const n = isFinite(num) ? Math.round(num) : i + 1, props = {}; Object.entries(it.props || {}).slice(0, 12).forEach(([k, v]) => { props[String(k).slice(0, 40)] = String(v).slice(0, 80); });
      return { id: 'r' + Math.random().toString(36).slice(2, 8), grupo: String(grupo).slice(0, 60), n, nombre: String(it.nombre || n).slice(0, 60), lat: +(+it.lat).toFixed(7), lon: +(+it.lon).toFixed(7), props };
    }).filter(r => isFinite(r.lat) && isFinite(r.lon)).sort((a, b) => a.n - b.n);
    P.puntosRef.push(...nuevos); P.puntosRefVer = P.puntosRefVer || {}; P.puntosRefVer[grupo] = true;
    if (A.bitacora) A.bitacora('suelo', `${ya ? 'Actualizó' : 'Importó'} ${nuevos.length} puntos de referencia «${grupo}»`);
    A.pintarPuntosMapa(); return nuevos.length;
  };
  const filasRef = (rs) => { const u = r => utm(r.lon, r.lat); return [['Grupo', 'N°', 'Nombre', 'Latitud', 'Longitud', 'Huso UTM', 'Este (m)', 'Norte (m)']].concat(rs.map(r => { const q = u(r); return [r.grupo, r.n, r.nombre, r.lat, r.lon, q.huso, q.este, q.norte]; })); };
  /** Tarjeta con la lista de puntos de referencia y su exportación (vista Suelo) */
  A.puntosRefUI = function (el) {
    if (!el) return; const P = A.P, rs = RF(); if (!rs.length) { el.innerHTML = ''; return; }
    const grupos = [...new Set(rs.map(r => r.grupo))]; P.puntosRefVer = P.puntosRefVer || {};
    el.innerHTML = A.card('Puntos de referencia / calicatas', `<p class="muted small">Puntos con nombre o número y sin valor de CEM (por ejemplo las calicatas propuestas). Se muestran en el mapa con su número y se guardan en el proyecto.</p>
      ${grupos.map(g => { const l = rs.filter(r => r.grupo === g); return `<div class="row wrap"><label class="chk"><input type="checkbox" data-rgv="${esc(g)}" ${P.puntosRefVer[g] !== false ? 'checked' : ''}><span><b>${esc(g)}</b> · ${l.length} puntos</span></label><button class="btn sm" data-rgx="gpx" data-g="${esc(g)}">GPX</button><button class="btn sm" data-rgx="csv" data-g="${esc(g)}">CSV</button><button class="btn sm" data-rgx="kml" data-g="${esc(g)}">KML</button><span class="ed-acc"><button class="icon-btn" data-rge="${esc(g)}" title="Renombrar el grupo" aria-label="Renombrar el grupo ${esc(g)}">${A.ico('editar')}</button><button class="icon-btn" data-rgd="${esc(g)}" title="Eliminar el grupo" aria-label="Eliminar el grupo ${esc(g)}">${A.ico('basura')}</button></span></div>
        <details class="sp-sec"><summary>Lista (${l.length})</summary><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>N°</th><th>Nombre</th><th>Latitud</th><th>Longitud</th><th>UTM</th><th></th></tr></thead><tbody>${l.map(r => { let q = { huso: '', este: '', norte: '' }; try { q = utm(r.lon, r.lat); } catch (e) { /* proj4 aún no cargado */ } return `<tr data-rir="${esc(r.id)}"><td><b>${r.n}</b></td><td>${esc(r.nombre)}</td><td>${r.lat.toFixed(6).replace('.', ',')}</td><td>${r.lon.toFixed(6).replace('.', ',')}</td><td>${esc(q.huso)} · ${n0(q.este, 0)} · ${n0(q.norte, 0)}</td><td><span class="ed-acc"><button class="icon-btn" data-rpe="${esc(r.id)}" title="Editar punto" aria-label="Editar punto ${esc(r.nombre)}">${A.ico('editar')}</button><button class="icon-btn" data-rpd="${esc(r.id)}" title="Eliminar punto" aria-label="Eliminar punto ${esc(r.nombre)}">${A.ico('basura')}</button></span></td></tr>`; }).join('')}</tbody></table></div></details>`; }).join('')}`);
    $$('[data-rgv]', el).forEach(c => c.onchange = () => { P.puntosRefVer[c.dataset.rgv] = c.checked; A.cambio(); A.pintarPuntosMapa(); });
    $$('[data-rgd]', el).forEach(b => b.onclick = () => { const g = b.dataset.rgd; A.eliminar220({ texto: `¿Eliminar los puntos de referencia <b>${esc(g)}</b>?`, msg: `Puntos «${g}» eliminados`, bit: `Eliminó los puntos de referencia «${g}»`, zona: 'suelo', hacer: () => { P.puntosRef = RF().filter(r => r.grupo !== g); if (P.puntosRefVer) delete P.puntosRefVer[g]; }, render: () => { A.pintarPuntosMapa(); A.puntosRefUI(el); } }); });
    $$('[data-rge]', el).forEach(b => b.onclick = async () => { const g = b.dataset.rge; const r = await A.pedirCampos('Renombrar grupo de puntos de referencia', [{ k: 'nombre', label: 'Nombre del grupo', val: g, max: 60 }]); if (!r) return; const n = String(r.nombre || '').trim().slice(0, 60); if (!n || n === g) return; if (RF().some(x => x.grupo === n)) return toast('Ya existe un grupo con ese nombre', 'error'); RF().forEach(x => { if (x.grupo === g) x.grupo = n; }); if (P.puntosRefVer) { P.puntosRefVer[n] = P.puntosRefVer[g] !== false; delete P.puntosRefVer[g]; } A.cambio(); A.pintarPuntosMapa(); A.puntosRefUI(el); toast('Grupo renombrado'); });
    $$('[data-rpe]', el).forEach(b => b.onclick = async e => { e.stopPropagation(); const r0 = RF().find(x => x.id === b.dataset.rpe); if (!r0) return; const r = await A.pedirCampos('Editar punto de referencia', [{ k: 'nombre', label: 'Nombre', val: r0.nombre, max: 60 }, { k: 'n', label: 'Número', type: 'number', step: 1, val: r0.n }, { k: 'lat', label: 'Latitud', type: 'number', step: 'any', val: r0.lat }, { k: 'lon', label: 'Longitud', type: 'number', step: 'any', val: r0.lon }]); if (!r) return; const la = +r.lat, lo = +r.lon; if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return toast('Coordenadas no válidas', 'error'); r0.nombre = String(r.nombre || '').trim().slice(0, 60) || r0.nombre; if (isFinite(+r.n)) r0.n = Math.round(+r.n); r0.lat = +la.toFixed(7); r0.lon = +lo.toFixed(7); P.puntosRef = RF().sort((a, b) => a.n - b.n); A.cambio(); A.pintarPuntosMapa(); A.puntosRefUI(el); toast('Punto actualizado'); });
    $$('[data-rpd]', el).forEach(b => b.onclick = e => { e.stopPropagation(); const r0 = RF().find(x => x.id === b.dataset.rpd); if (!r0) return; A.eliminar220({ texto: `¿Eliminar el punto de referencia <b>${esc(r0.nombre)}</b> (${esc(r0.grupo)})?`, msg: 'Punto de referencia eliminado', bit: `Eliminó el punto de referencia «${r0.nombre}» (${r0.grupo})`, zona: 'suelo', hacer: () => { P.puntosRef = RF().filter(x => x !== r0); }, render: () => { A.pintarPuntosMapa(); A.puntosRefUI(el); } }); });
    $$('[data-rgx]', el).forEach(b => b.onclick = async () => {
      await Geo.ensureProj4(); const l = RF().filter(r => r.grupo === b.dataset.g), nom = 'puntos_ref_' + slug(b.dataset.g), pts = l.map(r => ({ lat: r.lat, lon: r.lon, nombre: `${r.grupo} ${r.nombre}`, desc: r.grupo }));
      if (b.dataset.rgx === 'gpx') IO.download(nom + '.gpx', X.gpx(pts, b.dataset.g), 'application/gpx+xml'); else if (b.dataset.rgx === 'kml') IO.download(nom + '.kml', A.kmlPuntos(pts, b.dataset.g), 'application/vnd.google-earth.kml+xml'); else IO.download(nom + '.csv', aCSV(filasRef(l)), 'text/csv;charset=utf-8');
    });
    $$('[data-rir]', el).forEach(tr => tr.onclick = e => { if (e.target.closest('[data-rpe],[data-rpd]')) return; const r = RF().find(x => x.id === tr.dataset.rir); if (r && Geo.map) Geo.map.setView([r.lat, r.lon], Math.max(Geo.map.getZoom(), 17)); });
  };
  A.pmFilasRef = filasRef;
})(window);
