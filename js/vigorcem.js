/* Water Budget · v2.20 · Pestaña «Vigor + CEM» de «Mapa del campo».
 * Un solo lugar para formar zonas con el vigor (índice satelital) y el suelo (CEM) a la vez:
 *   · a nivel de PÍXEL (grilla de 10 m), dentro de cada sector o en todo el campo, sobre variables estandarizadas (z) con ponderación opcional (50/50 por defecto);
 *   · k-means++ (semilla fija) con k de 2 a 8 elegido por el coeficiente silueta y la regla de superficie mínima de Satélite; k manual opcional;
 *   · mapa de zonas suaves (el mismo render de v2.2), etiquetas Z# con índice medio y CEM medio, tabla por zona con Kc←NDVI, curva de silueta, Excel / GeoJSON / KML;
 *   · «Sectores similares»: agrupa sectores completos con vigor y CEM parecidos (reutiliza «Agrupar sectores») y los puede usar como grupos de riego;
 *   · puntos de muestreo sobre estas zonas (zona de mayor área, regla de siempre).
 * La parte numérica (agruparPixeles) no usa el DOM y se prueba en Node (test/vigorcem.test.js). */
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.Engine;

  /* ============ Parte numérica (sin DOM) ============ */
  /** Pesos de las dos variables estandarizadas: con 50 % de CEM ambas pesan 1 (sin ponderar); 0 % = solo vigor, 100 % = solo CEM */
  function pesos(pctCEM) { const c = Math.max(0, Math.min(100, isFinite(+pctCEM) ? +pctCEM : 50)) / 100; return [2 * (1 - c), 2 * c]; }
  const media = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
  /**
   * Agrupa píxeles con vigor y CEM. ent = {si: sector de cada píxel (índice), vig, cem (arreglos alineados, null = sin dato), res (m)}
   * op = {ambito: 'sector' | 'campo', pesoCEM (0–100), kMax (2–8), kFijo (opcional), minFrac, minHa, nSectores}
   * Devuelve {labels (null = sin zona), porSector: [{si, n, k, silueta, kAuto, silAuto, silScores, homogeneo, manual, dominante, clusters:[{id, n, areaHa, vig, cem}] | null, motivo}], campo: {…} | null}.
   * Las zonas salen numeradas de menor a mayor vigor (Z1 = vigor más bajo).
   */
  function agruparPixeles(ent, op) {
    op = op || {}; const n = ent.vig.length, pixelHa = ent.res * ent.res / 10000, ns = op.nSectores || (Math.max(-1, ...ent.si) + 1);
    const base = { kMax: Math.max(2, Math.min(8, op.kMax || 8)), kFijo: op.kFijo || undefined, minFrac: op.minFrac ?? 0.05, minHa: op.minHa ?? 0.05, pixelHa, estandarizar: true, pesos: pesos(op.pesoCEM), muestraSil: 3000, reps: 10 };
    const ok = i => ent.vig[i] != null && ent.cem[i] != null && isFinite(ent.vig[i]) && isFinite(ent.cem[i]);
    const labels = new Array(n).fill(null);
    const agrupa = pos => {
      const X = pos.map(i => [ent.vig[i], ent.cem[i]]), v = pos.map(i => ent.vig[i]);
      const cl = E.clusterAuto(X, Object.assign({}, base, { valsOrig: v, ordenVals: v }));
      const clusters = cl.clusters.map((c, j) => { const ii = []; cl.labels.forEach((l, q) => { if (l === j) ii.push(pos[q]); }); return { id: j, n: ii.length, areaHa: ii.length * pixelHa, vig: media(ii.map(i => ent.vig[i])), cem: media(ii.map(i => ent.cem[i])) }; });
      return { cl, clusters };
    };
    const resumen = (cl, clusters, extra) => Object.assign({ n: cl.labels.length, k: cl.k, silueta: cl.silueta != null ? cl.silueta : null, kAuto: cl.kAuto, silAuto: cl.silAuto, silScores: (cl.silScores || []).map(q => ({ k: q.k, s: q.s, ok: q.ok })), homogeneo: !!cl.homogeneo, manual: !!cl.manual, dominante: cl.dominante, clusters }, extra);
    const porSector = [];
    for (let s = 0; s < ns; s++) {
      const pos = []; for (let i = 0; i < n; i++) if (ent.si[i] === s && (op.ambito === 'campo' ? true : ok(i)) && ok(i)) pos.push(i);
      if (op.ambito === 'campo') { porSector.push({ si: s, n: pos.length, k: null, clusters: null }); continue; }
      if (pos.length < 10) { porSector.push({ si: s, n: pos.length, k: null, clusters: null, motivo: pos.length ? 'menos de 10 píxeles con vigor y CEM' : 'sin píxeles con vigor y CEM' }); continue; }
      const { cl, clusters } = agrupa(pos); pos.forEach((i, j) => { labels[i] = cl.labels[j]; });
      porSector.push(Object.assign({ si: s }, resumen(cl, clusters)));
    }
    let campo = null;
    if (op.ambito === 'campo') {
      const pos = []; for (let i = 0; i < n; i++) if (ent.si[i] >= 0 && ok(i)) pos.push(i);
      if (pos.length >= 10) {
        const { cl, clusters } = agrupa(pos); pos.forEach((i, j) => { labels[i] = cl.labels[j]; }); campo = resumen(cl, clusters);
        for (let s = 0; s < ns; s++) { const ii = pos.filter(i => ent.si[i] === s); const p = porSector[s]; p.n = ii.length; if (ii.length) { p.k = cl.k; p.silueta = cl.silueta; p.clusters = cl.clusters.map((c, j) => { const q = ii.filter(i => labels[i] === j); return { id: j, n: q.length, areaHa: q.length * pixelHa, vig: media(q.map(i => ent.vig[i])), cem: media(q.map(i => ent.cem[i])) }; }); } else p.motivo = 'sin píxeles con vigor y CEM'; }
      } else for (let s = 0; s < ns; s++) porSector[s].motivo = 'muy pocos píxeles con vigor y CEM';
    }
    return { labels, porSector, campo, ambito: op.ambito === 'campo' ? 'campo' : 'sector', pesos: base.pesos };
  }
  const API = { pesos, agruparPixeles };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.VigorCEM = API;

  /* ============ Pestaña (navegador) ============ */
  const A = root.APP, Geo = root.Geo, C = root.Charts, IO = root.IO, X = root.Exportar;
  const { $, $$, esc, n0, ico, toast, card, cab, COL } = A;
  const slug = t => String(t || 'campo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'campo';
  const DEF = { indice: 'ndvi', fecha: 'ultima', capa: '', peso: 50, ambito: 'sector', kMan: 0, variedadSim: false, kManSim: 0 };
  const cfg = () => { const P = A.P; if (!P.vigorCem || typeof P.vigorCem !== 'object') P.vigorCem = {}; Object.keys(DEF).forEach(k => { if (P.vigorCem[k] === undefined) P.vigorCem[k] = DEF[k]; }); return P.vigorCem; };
  const capasCEM = () => ((A.P.cem && A.P.cem.capas) || []).filter(c => A.P.cem.grilla && A.P.cem.grilla.vals && A.P.cem.grilla.vals[c.id]);
  const todasCapas = () => (A.P.cem && A.P.cem.capas) || [];
  const mapasOrd = () => Object.keys((A.P.ndvi && A.P.ndvi.mapas) || {}).sort();
  const indicesDe = () => { const ks = new Set(['ndvi']); mapasOrd().forEach(f => { const m = A.P.ndvi.mapas[f]; Object.keys(m.ind || {}).forEach(k => { if (E.INDICES[k]) ks.add(k); }); }); return [...ks]; };
  const hoyTemp = () => { const f = A.P.finca || {}; return mapasOrd().filter(d => d >= (f.inicio || '0') && d <= (f.fin || '9')); };
  const tok = { n: 0 };

  /** Vigor de cada píxel de la grilla del CEM: de una fecha o promedio de los mapas guardados de la temporada */
  async function vigorAlineado(c, g) {
    const fechas = c.fecha === 'temporada' ? (hoyTemp().length ? hoyTemp() : mapasOrd()) : [c.fecha === 'ultima' || !A.P.ndvi.mapas[c.fecha] ? mapasOrd().pop() : c.fecha];
    const cols = [];
    for (const f of fechas) {
      const m = A.P.ndvi.mapas[f]; if (!m) continue; const arr = c.indice === 'ndvi' ? m.pix.map(p => p[2]) : (m.ind && m.ind[c.indice]);
      if (!arr) continue; const mapa = await A.indicePixeles({ epsg: g.epsg, pix: g.pix }, m);
      cols.push(mapa.map(i => i >= 0 && arr[i] != null && isFinite(arr[i]) ? arr[i] : null));
    }
    if (!cols.length) return null;
    return { fechas: fechas.slice(0, cols.length), vig: g.pix.map((_, i) => { const v = cols.map(q => q[i]).filter(x => x != null); return v.length ? E.mean(v) : null; }) };
  }
  /** Calcula las zonas de píxel (grilla del CEM + vigor) y arma el descriptor de capa para dibujar zonas suaves */
  async function calcular(c) {
    const P = A.P;
    if (P.cem && !P.cem.grilla && todasCapas().length && A.construirCEM) await A.construirCEM();
    const g = P.cem.grilla, capa = capasCEM().find(q => q.id === c.capa) || capasCEM()[0];
    if (!g || !capa) throw new Error('Falta la capa de CEM');
    const v = await vigorAlineado(c, g); if (!v) throw new Error('El índice elegido no está en las imágenes guardadas');
    await Geo.ensureProj4();
    const cfgA = A.cfgAgrupar(), cem = g.vals[capa.id];
    const ent = { si: g.pix.map(p => p[2]), vig: v.vig, cem, res: g.res };
    const r = agruparPixeles(ent, { ambito: c.ambito, pesoCEM: c.peso, kMax: cfgA.kMax, kFijo: +c.kMan || undefined, minFrac: cfgA.minFrac, minHa: cfgA.minHa, nSectores: g.sids.length });
    const D = E.INDICES[c.indice] || E.INDICES.ndvi, fechaTxt = v.fechas.length > 1 ? `promedio ${v.fechas[0]} a ${v.fechas[v.fechas.length - 1]}` : v.fechas[0];
    const vals = g.pix.map((_, i) => r.labels[i] != null ? v.vig[i] : null);
    const kSec = r.porSector.map(p => p.k || 1), kMax = Math.max(2, ...kSec);
    const gDe = id => { const si = g.sids.indexOf(id), p = r.porSector[si]; if (!p || !p.k) return null; const cl = p.clusters, dom = cl.reduce((a, q, j) => q.n > cl[a].n ? j : a, 0); return { k: p.k, dominante: dom, domMedia: cl[dom].vig, silueta: p.silueta, silScores: p.silScores || (r.campo ? r.campo.silScores : []), clusters: cl.map(q => ({ id: q.id, n: q.n, areaHa: q.areaHa, media: q.vig })) }; };
    const cap = { tipo: 'vigorcem', clave: `vc:${Date.now().toString(36)}:${c.indice}:${c.fecha}:${capa.id}:${c.peso}:${c.ambito}`, D: { nombre: `${D.nombre} + CEM`, titulo: 'Zonas por vigor y CEM', unidad: '', rampa: 'agua', rango: [0, 1], bajo: 'vigor bajo', alto: 'vigor alto' }, fecha: fechaTxt,
      epsg: g.epsg, res: g.res, sids: g.sids, pix: g.pix, vals, labels: r.labels, labelsCampo: null, resumenCampo: null, suaveEtiquetas: true, k: kMax, kSec, kcEtiqueta: false,
      sector: id => { const si = g.sids.indexOf(id), q = vals.filter((x, i) => x != null && g.pix[i][2] === si); return { media: q.length ? E.mean(q) : null, grupos: gDe(id), nubosa: false }; } };
    const zs = A.zonasSuaves(cap, 'grupos');
    // CEM medio y Kc de cada zona suave (con los píxeles originales que caen en ella)
    const filas = [];
    g.sids.forEach((sid, si) => {
      const sec = P.sectores.find(s => s.id === sid), zz = (zs && zs.zonas[si]) || [], tot = E.sum(zz.map(z => z.areaHa)) || 1, p = r.porSector[si];
      zz.forEach(z => { const ii = []; zs.lab.forEach((l, i) => { if (l === z.c && g.pix[i][2] === si) ii.push(i); }); z.cemMedia = ii.length ? E.mean(ii.map(i => cem[i])) : null; z.kc = c.indice === 'ndvi' && z.media != null ? A.kcDeNDVI(z.media) : null;
        filas.push({ sid, sector: sec ? sec.nombre : sid, si, zona: z.c, k: kSec[si], ha: z.areaHa, pct: z.areaHa / tot * 100, vig: z.media, cem: z.cemMedia, kc: z.kc, n: z.n, x: z.x, y: z.y }); });
      if (p && p.k) p.zonasHa = tot;
    });
    return { c: Object.assign({}, c), r, g, capa, cap, zs, D, fechas: v.fechas, fechaTxt, filas, unidad: capa.unidad || '', cemNombre: capa.nombre };
  }
  const claveCfg = c => JSON.stringify([c.indice, c.fecha, c.capa, c.peso, c.ambito, c.kMan, A.cfgAgrupar(), A.P.cem.grilla ? A.P.cem.grilla.pix.length : 0, mapasOrd().join(','), (A.P.cem.capas || []).map(q => q.id).join(','), A.P.sectores.map(s => s.id + (s.geom ? 1 : 0)).join(',')]);

  /* ---------- Exportar ---------- */
  function itemsExport(R, si, sec) {
    const fino = R.zs.fino && R.zs.fino[si]; if (!fino) return [];
    const { L: Lz, sf } = fino, pr = Geo.projector(R.cap.epsg), vec = E.vectorizarZonas(Lz, sf.W, sf.H, { tol: 1 / sf.f });
    const ll = ([u, v]) => { const [x, y] = sf.uvXY(u, v), [lo, la] = pr.inv(x, y); return [lo, la]; }, k = R.cap.kSec[si] || 1, zonas = R.zs.zonas[si] || [];
    return Object.keys(vec).map(Number).sort((a, b) => a - b).map(cc => {
      const polis = vec[cc].map(p => ({ ext: p.ext.map(ll), holes: p.holes.map(h => h.map(ll)) })), z = zonas.find(q => q.c === cc) || {};
      const ha = polis.reduce((a, p) => a + Geo.areaHa({ type: 'Polygon', coordinates: [X.anillo(p.ext, true)].concat(p.holes.map(h => X.anillo(h, false))) }), 0), p0 = R.r.porSector[si];
      return { polis, props: { sector: sec.nombre, zona: cc + 1, indice: R.D.nombre, media_indice: z.media != null ? +z.media.toFixed(4) : null, cem_media: z.cemMedia != null ? +z.cemMedia.toFixed(3) : null, cem_capa: R.cemNombre, ha: +ha.toFixed(3), kc: z.kc != null ? +z.kc.toFixed(3) : null, fecha: R.fechaTxt, k, silueta: p0 && p0.silueta != null ? +p0.silueta.toFixed(3) : null, peso_cem_pct: R.c.peso, ambito: R.c.ambito, color: A.colorCluster(cc, k) } };
    });
  }
  async function exportar(R, tipo) {
    const P = A.P, nom = `zonas_vigor_cem_${slug(P.finca.nombre)}`;
    if (tipo === 'xlsx') {
      const z = [['Sector', 'Zona', 'Superficie (ha)', '% del sector', `${R.D.nombre} medio`, `CEM medio${R.unidad ? ' (' + R.unidad + ')' : ''} · ${R.cemNombre}`, 'Kc←NDVI', 'Píxeles', 'k del sector']].concat(R.filas.map(f => [f.sector, 'Z' + (f.zona + 1), +f.ha.toFixed(3), +f.pct.toFixed(1), f.vig != null ? +f.vig.toFixed(4) : '', f.cem != null ? +f.cem.toFixed(3) : '', f.kc != null ? +f.kc.toFixed(3) : '', f.n, f.k]));
      const s = [['Sector', 'Píxeles con vigor y CEM', 'k', 'k automático', 'Silueta', 'Calificación', 'Método']].concat(R.r.porSector.map((p, i) => { const sec = P.sectores.find(q => q.id === R.g.sids[i]); return [sec ? sec.nombre : R.g.sids[i], p.n, p.k || '', p.kAuto || '', p.silueta != null ? +p.silueta.toFixed(3) : '', p.silueta != null ? A.califSil(p.silueta).txt : (p.motivo || ''), p.manual ? 'k manual' : 'k automático por silueta']; }));
      const sc = R.r.ambito === 'campo' && R.r.campo ? R.r.campo.silScores : null, sil = [['Sector', 'k', 'Silueta', 'Cumple superficie mínima']];
      if (sc) sc.forEach(q => sil.push(['Todo el campo', q.k, +q.s.toFixed(4), q.ok ? 'sí' : 'no'])); else R.r.porSector.forEach((p, i) => { const sec = P.sectores.find(q => q.id === R.g.sids[i]); (p.silScores || []).forEach(q => sil.push([sec ? sec.nombre : '', q.k, +q.s.toFixed(4), q.ok ? 'sí' : 'no'])); });
      const par = [['Parámetro', 'Valor'], ['Índice de vigor', R.D.nombre], ['Imagen(es)', R.fechaTxt], ['Capa de CEM', R.cemNombre], ['Peso del CEM (%)', R.c.peso], ['Peso del vigor (%)', 100 - R.c.peso], ['Ámbito', R.c.ambito === 'campo' ? 'Todo el campo' : 'Dentro de cada sector'], ['k', R.c.kMan ? 'manual ' + R.c.kMan : 'automático (silueta, 2 a ' + A.cfgAgrupar().kMax + ')'], ['Zona mínima', `${n0(A.cfgAgrupar().minFrac * 100, 1)} % y ${A.cfgAgrupar().minHa} ha`], ['Variables', 'Estandarizadas (z) con k-means++ de semilla fija']];
      await IO.exportXLSX(nom + '.xlsx', { 'Zonas': z, 'Sectores': s, 'Silueta por k': sil, 'Parámetros': par }); return;
    }
    const items = []; P.sectores.forEach(sec => { const si = R.g.sids.indexOf(sec.id); if (si >= 0) items.push(...itemsExport(R, si, sec)); });
    if (!items.length) return toast('No hay zonas para exportar', 'error');
    if (tipo === 'geojson') { const gj = X.geojson(items), v = X.validarGeoJSON(gj); if (!v.ok) { console.error(v.errores); toast('El GeoJSON tiene problemas: ' + v.errores[0], 'error'); } IO.download(nom + '.geojson', JSON.stringify(gj), 'application/geo+json'); toast(`GeoJSON con ${gj.features.length} zonas descargado`); }
    else if (tipo === 'kml') { IO.download(nom + '.kml', X.kml(items, `${P.finca.nombre || 'Finca'} · zonas por vigor y CEM`), 'application/vnd.google-earth.kml+xml'); toast('KML descargado'); }
  }

  /* ---------- Vista ---------- */
  A.vistas.vigorcem = {
    render(el) {
      const P = A.P, c = cfg(); const mi = ++tok.n;
      if (A.migrarCEM) A.migrarCEM(P);
      const hayGeom = P.sectores.some(s => s.geom);
      el.innerHTML = cab('Vigor + CEM · zonas y sectores parecidos', 'Un solo lugar para agrupar con el vigor (índice satelital) y el suelo (CEM) a la vez: zonas por píxel dentro de cada sector o en todo el campo y, además, sectores completos que se parecen para regarlos como grupo. El número de zonas lo decide el coeficiente silueta; puedes fijarlo a mano.',
        '<a class="btn sm" href="#suelo">Suelo · CEM y zonas</a><a class="btn sm" href="#satelite">Satélite e índices</a><a class="btn sm" href="#agrupar">Agrupar sectores</a>') +
        '<div data-out="vc-estado"></div><div data-out="vc-ctrl"></div><div data-out="vc-zonas"></div><div data-out="vc-sim"></div><div data-out="vc-pmt"></div><div data-out="vc-pm"></div>';
      { const t = $('[data-out="vc-pmt"]', el); if (t && A.muestreoTodosUI) { if (!t.firstChild) t.innerHTML = '<div class="card"><h3>Puntos de muestreo de todos los sectores</h3><div data-in="pmt"></div></div>'; A.muestreoTodosUI(t.querySelector('[data-in="pmt"]')); } }
      if (!hayGeom) { $('[data-out="vc-estado"]', el).innerHTML = card('', `<div class="vacio">${ico('sectores', 'xl')}<h3>Primero dibuja los sectores</h3><p>Las zonas se forman dentro de los sectores. Dibújalos en la pestaña <a href="#campo">Polígonos</a> o impórtalos con un KMZ.</p></div>`); return; }
      if (todasCapas().length && !P.cem.grilla && A.construirCEM) { $('[data-out="vc-estado"]', el).innerHTML = '<div class="map-load">Calculando la grilla de suelo de 10 m…</div>'; A.construirCEM().then(() => { if (tok.n === mi && A.vista === 'vigorcem') this.render(el); }).catch(e => { console.error(e); toast('No se pudo calcular la grilla de CEM: ' + e.message, 'error'); }); return; }
      this.estado(el, mi);
    },
    salidas() { /* los cambios de esta pestaña se dibujan solos; evita redibujar el mapa en cada guardado */ },
    estado(el, mi) {
      const P = A.P, c = cfg(), cs = capasCEM(), hayVig = mapasOrd().length > 0, o = $('[data-out="vc-estado"]', el), serie = Object.values(P.ndvi.porSector || {}).some(r => (r.serie || []).length);
      let h = '';
      if (!cs.length) h += card('Cargar datos de CEM', `<p>Para combinar el suelo con el vigor falta una capa de <b>CEM (conductividad eléctrica aparente)</b>. Cada capa se lleva a una grilla de 10 m dentro de los sectores. Puedes importar puntos medidos (CSV o Excel), un mapa KMZ/KML (puntos, polígonos por clases o imagen con leyenda) o un GeoTIFF ya interpolado; se pueden cargar varias capas (por ejemplo CEM 75 y CEM 150).</p>
        <div class="row wrap"><button class="btn primary" id="b-vc-cemp">${ico('subir')} CEM puntos (CSV / Excel)</button><button class="btn" id="b-vc-cemk">${ico('subir')} Mapa KMZ / KML</button><button class="btn" id="b-vc-cemr">${ico('subir')} Mapa CEM (GeoTIFF)</button></div>`, { id: 'vc-cargar-cem' });
      if (!hayVig) h += card('Falta calcular el vigor (índice por píxel)', `<p class="aviso sol small">${serie ? 'Tienes NDVI por sector, pero no el mapa por píxel de ninguna fecha (solo se guardan los 4 más recientes). ' : 'Aún no hay imágenes satelitales calculadas. '}Las zonas por píxel necesitan al menos una imagen Sentinel-2 calculada (o un GeoTIFF de NDVI importado).</p>
        <div class="row wrap"><button class="btn primary" id="b-vc-auto">${ico('lupa')} Calcular / usar el automático</button><a class="btn" href="#satelite">Buscar imágenes en Satélite e índices</a><button class="btn ghost" id="b-vc-autol">Ver fechas revisadas</button></div><p class="muted small">El cálculo automático busca las imágenes despejadas de la temporada y calcula los índices por sector y por píxel (las 4 fechas más recientes quedan como mapa). Necesita conexión a internet.</p>`, { id: 'vc-calcular-vigor' });
      o.innerHTML = h;
      const q = (id, f) => { const b = $(id, o); if (b) b.onclick = f; };
      clearInterval(A.temp.vcVigia); // mientras no haya mapa por píxel, vigila: cuando llega la primera imagen (auto o Satélite) la pestaña se dibuja sola
      if (!hayVig) A.temp.vcVigia = setInterval(() => { if (A.vista !== 'vigorcem' || !document.body.contains(el)) return clearInterval(A.temp.vcVigia); if (mapasOrd().length) { clearInterval(A.temp.vcVigia); this.render(el); } }, 2500);
      q('#b-vc-cemp', () => A.cemImportar.puntos()); q('#b-vc-cemk', () => A.cemImportar.kmz()); q('#b-vc-cemr', () => A.cemImportar.raster());
      q('#b-vc-auto', () => { if (A.autoAhora) { A.autoAhora(); toast('Buscando imágenes Sentinel-2 de la temporada… el indicador de arriba muestra el avance'); } });
      q('#b-vc-autol', () => A.autoLista && A.autoLista());
      if (!cs.length || !hayVig) { $('[data-out="vc-ctrl"]', el).innerHTML = ''; $('[data-out="vc-zonas"]', el).innerHTML = ''; this.similares(el); return; }
      this.controles(el, mi);
    },
    controles(el, mi) {
      const P = A.P, c = cfg(), cs = capasCEM(), fechas = mapasOrd().slice().reverse(), idx = indicesDe(), o = $('[data-out="vc-ctrl"]', el);
      if (!c.capa || !cs.some(q => q.id === c.capa)) c.capa = cs[0].id;
      if (!idx.includes(c.indice)) c.indice = 'ndvi';
      if (c.fecha !== 'ultima' && c.fecha !== 'temporada' && !fechas.includes(c.fecha)) c.fecha = 'ultima';
      const kMax = A.cfgAgrupar().kMax, sel = (k, ops) => `<select data-vc="${k}">${ops.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(c[k]) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      o.innerHTML = card('Zonas por píxel: vigor + CEM', `<div class="row wrap pc-fila">
          <label class="fld inline"><span>Índice de vigor</span>${sel('indice', idx.map(k => [k, E.INDICES[k].nombre + (k === 'ndvi' ? ' (por defecto)' : '')]))}</label>
          <label class="fld inline"><span>Imagen</span>${sel('fecha', [['ultima', 'La más reciente'], ['temporada', 'Promedio de las imágenes guardadas (temporada)']].concat(fechas.map(f => [f, f])))}</label>
          <label class="fld inline"><span>Capa de CEM</span>${sel('capa', cs.map(q => [q.id, q.nombre]))}</label>
          <label class="fld inline"><span>Ámbito</span>${sel('ambito', [['sector', 'Dentro de cada sector'], ['campo', 'Todo el campo (zonas comunes)']])}</label>
          <label class="fld inline"><span>Número de zonas</span>${sel('kMan', [[0, 'Automático (silueta)']].concat(Array.from({ length: kMax - 1 }, (_, i) => [i + 2, String(i + 2)])))}</label></div>
        <div class="row wrap pc-fila"><label class="fld inline vc-peso"><span>Ponderación: CEM <b data-vc-pc>${c.peso}</b> % · vigor <b data-vc-pv>${100 - c.peso}</b> %</span><input type="range" min="0" max="100" step="5" value="${c.peso}" data-vc="peso" aria-label="Peso del CEM en porcentaje"></label>
          <button class="btn sm" type="button" id="b-vc-5050">50 / 50</button><span class="muted small">Variables estandarizadas (z): 50/50 las deja con el mismo peso.</span></div>
        <p class="muted small">k-means++ con k de 2 a ${kMax} por coeficiente silueta, descartando los k con alguna zona menor a ${n0(A.cfgAgrupar().minFrac * 100, 1)} % del sector o ${A.cfgAgrupar().minHa} ha (se cambia en Satélite e índices). Z1 = menor vigor.</p>`, { id: 'vc-ctrl-card' });
      $$('[data-vc]', o).forEach(i => { const k = i.dataset.vc; const ev = i.type === 'range' ? 'input' : 'change'; i.addEventListener(ev, () => {
        if (k === 'peso') { c.peso = +i.value; $('[data-vc-pc]', o).textContent = c.peso; $('[data-vc-pv]', o).textContent = 100 - c.peso; if (ev === 'input') return; }
        else c[k] = (k === 'kMan') ? +i.value : i.value;
        A.guardarLuego(); this.zonas(el, mi);
      }); if (i.type === 'range') i.addEventListener('change', () => { c.peso = +i.value; A.guardarLuego(); this.zonas(el, mi); }); });
      $('#b-vc-5050', o).onclick = () => { c.peso = 50; A.guardarLuego(); this.controles(el, mi); };
      this.zonas(el, mi);
    },
    async zonas(el, mi) {
      const o = $('[data-out="vc-zonas"]', el); if (!o) return; const c = cfg(), id = ++tok.z || (tok.z = 1);
      const clave = claveCfg(c); let R = A.temp.vc && A.temp.vc.clave === clave ? A.temp.vc.R : null;
      if (!R) {
        o.innerHTML = '<div class="map-load">Agrupando píxeles con vigor y CEM…</div>';
        try { await new Promise(r => setTimeout(r, 15)); R = await calcular(c); } catch (e) { if (tok.z !== id) return; console.error(e); o.innerHTML = card('Zonas', `<div class="aviso sol">${esc(e.message)}</div>`); this.similares(el); return; }
        if (tok.z !== id) return; A.temp.vc = { clave, R };
      }
      A.temp.vcR = R; this.dibujarZonas(el, R); this.similares(el); this.muestreo(el, R);
    },
    dibujarZonas(el, R) {
      const P = A.P, o = $('[data-out="vc-zonas"]', el), c = R.c, r = R.r, esN = c.indice === 'ndvi';
      const nZ = R.filas.length, sinZ = r.porSector.filter(p => !p.k).length;
      const selId = A.temp.vcSec && R.g.sids.includes(A.temp.vcSec) ? A.temp.vcSec : (R.g.sids.find((s, i) => r.porSector[i].k) || R.g.sids[0]), selSi = R.g.sids.indexOf(selId);
      A.temp.vcSec = selId;
      const resum = R.g.sids.map((sid, si) => { const p = r.porSector[si], sec = P.sectores.find(x => x.id === sid), cal = p.silueta != null ? A.califSil(p.silueta) : null; return `<tr data-vcs="${esc(sid)}" class="${sid === selId ? 'sel' : ''}"><td>${esc(sec ? sec.nombre : sid)}</td><td>${n0(p.n)}</td><td>${p.k ? (p.homogeneo ? '1 (homogéneo)' : p.k) : '–'}${p.manual ? ' <small class="muted">manual</small>' : ''}</td><td>${p.silueta != null ? n0(p.silueta, 2) + ` <span class="chip ${cal.cls} sm">${cal.txt}</span>` : (p.motivo ? `<span class="muted small">${esc(p.motivo)}</span>` : '–')}</td><td>${p.k && r.ambito === 'sector' ? (p.kAuto != null ? p.kAuto : '–') : ''}</td></tr>`; }).join('');
      const lines = R.filas.map(f => `<tr><td>${esc(f.sector)}</td><td><i class="sw" style="background:${A.colorCluster(f.zona, f.k)}"></i>Z${f.zona + 1}</td><td>${n0(f.ha, 2)}</td><td>${n0(f.pct, 0)} %</td><td><b>${n0(f.vig, 3)}</b></td><td>${f.cem != null ? n0(f.cem, 1) : '–'}</td><td>${f.kc != null ? n0(f.kc, 2) : '<span class="muted" title="Kc←NDVI solo con el NDVI">–</span>'}</td></tr>`).join('');
      const scC = r.ambito === 'campo' && r.campo ? r.campo : r.porSector[selSi];
      o.innerHTML = card('Mapa de zonas · ' + esc(R.D.nombre) + ' + CEM ' + esc(R.cemNombre), `
        <p class="small">Imagen: <b>${esc(R.fechaTxt)}</b> · peso del CEM ${c.peso} % / vigor ${100 - c.peso} % · ${r.ambito === 'campo' ? 'zonas comunes de todo el campo' : 'zonas dentro de cada sector'} · ${nZ} zonas${sinZ ? ` · ${sinZ} sector(es) sin zonas por falta de píxeles con vigor y CEM` : ''}${r.ambito === 'campo' && r.campo ? ` · k=${r.campo.k}, silueta ${n0(r.campo.silueta, 2)}` : ''}</p>
        <div id="map-holder" class="map-holder"></div>
        <div class="vc-ley" id="vc-ley"></div>
        <div class="row wrap mt"><button class="btn sm" data-vcx="xlsx">${ico('bajar')} Excel</button><button class="btn sm" data-vcx="geojson">${ico('bajar')} GeoJSON</button><button class="btn sm" data-vcx="kml">${ico('bajar')} KML</button></div>
        <h4 class="mt">Resultado por sector</h4>
        <div class="tabla-wrap"><table class="tbl compacta clickable" id="vc-tab-sec"><thead><tr><th>Sector</th><th>Píxeles</th><th>k</th><th>Silueta</th><th>k automático</th></tr></thead><tbody>${resum}</tbody></table></div>
        <div class="grid2 mt"><div><h4>Silueta por número de zonas · <span>${r.ambito === 'campo' ? 'todo el campo' : esc(((P.sectores.find(s => s.id === selId)) || {}).nombre || '')}</span></h4><div id="vc-sil"></div></div>
        <div><h4>Zonas del sector elegido</h4><div id="vc-zsel" class="small"></div></div></div>
        <h4 class="mt">Zonas por sector</h4>
        <div class="tabla-wrap"><table class="tbl compacta" id="vc-tab-zonas"><thead><tr><th>Sector</th><th>Zona</th><th>ha</th><th>% del sector</th><th>${esc(R.D.nombre)} medio</th><th>CEM medio${R.unidad ? ' (' + esc(R.unidad) + ')' : ''}</th><th>Kc←NDVI</th></tr></thead><tbody>${lines || '<tr><td colspan="7" class="muted">Sin zonas</td></tr>'}</tbody></table></div>
        <p class="muted small">Medias con los píxeles originales de 10 m que caen en cada zona suave. ${esN ? 'Kc←NDVI con la ecuación de Munitz del proyecto.' : 'El Kc←NDVI solo se calcula con el NDVI.'}</p>`, { id: 'vc-mapa-card' });
      $$('[data-vcx]', o).forEach(b => b.onclick = async () => { try { await exportar(R, b.dataset.vcx); } catch (e) { console.error(e); toast('No se pudo exportar: ' + e.message, 'error'); } });
      $$('[data-vcs]', o).forEach(tr => tr.onclick = () => { A.temp.vcSec = tr.dataset.vcs; this.dibujarZonas(el, R); this.muestreo(el, R); });
      const sc = scC && scC.silScores && scC.silScores.length ? scC.silScores : [];
      if (sc.length) C.chart($('#vc-sil', o), { x: sc.map(q => 'k=' + q.k), height: 200, legend: false, series: [{ name: 'Silueta', type: 'bar', color: COL.agua, values: sc.map(q => +q.s.toFixed(3)) }], fmtDec: 3, silInfo: { k: scC.k, s: scC.silueta } }); else $('#vc-sil', o).innerHTML = '<p class="muted small">Sin curva de silueta (sector homogéneo o con pocos píxeles).</p>';
      const zs = R.filas.filter(f => f.sid === selId);
      $('#vc-zsel', o).innerHTML = zs.length ? zs.map(f => `<div><i class="sw" style="background:${A.colorCluster(f.zona, f.k)}"></i><b>Z${f.zona + 1}</b> · ${n0(f.ha, 2)} ha · ${esc(R.D.nombre)} ${n0(f.vig, 3)} · CEM ${f.cem != null ? n0(f.cem, 1) : '–'}${f.kc != null ? ' · Kc ' + n0(f.kc, 2) : ''}</div>`).join('') : '<p class="muted small">Este sector no tiene zonas.</p>';
      this.mapa(R);
    },
    async mapa(R) {
      const holder = $('#map-holder'); if (!holder) return;
      const ok = await A.montarMapa(holder); if (!ok || A.vista !== 'vigorcem' || !holder.isConnected) return;
      try {
        const zs = R.zs; Geo.capaImagenes('clusters', zs.imgs, true, true); Geo.capaImagenes('bordes', zs.contornos, true, false, -1);
        Geo.rellenoSectores(0); await Geo.ensureProj4();
        const pr = Geo.projector(R.cap.epsg), items = [];
        R.filas.forEach(f => { if (f.x == null) return; const [lo, la] = pr.inv(f.x, f.y); items.push({ lat: la, lon: lo, clase: 'etq-zona', html: `Z${f.zona + 1} · ${R.D.nombre === 'NDVI' ? 'NDVI' : esc(R.D.nombre)} ${n0(f.vig, 2)} · CEM ${f.cem != null ? n0(f.cem, 0) : '–'}` }); });
        Geo.etiquetasSectores(items, true);
        const ley = $('#vc-ley'); if (ley) ley.innerHTML = '<span class="muted small">Colores de zona (por orden de vigor en cada sector):</span> ' + [[0, 5, 'menor vigor'], [2, 5, 'intermedio'], [4, 5, 'mayor vigor']].map(([c0, k0, t]) => `<span class="pc-g"><i style="background:${A.colorCluster(c0, k0)}"></i>${t}</span>`).join('');
        if (A.pintarPuntosMapa) A.pintarPuntosMapa();
      } catch (e) { console.error(e); }
    },
    /* ---- Sectores similares ---- */
    similares(el) {
      const P = A.P, o = $('[data-out="vc-sim"]', el); if (!o) return;
      const c = cfg(), cs = capasCEM(), hayVig = Object.values(P.ndvi.porSector || {}).some(r => (r.serie || []).some(x => !x.nubosa));
      if (P.sectores.length < 3) { o.innerHTML = card('Sectores similares (vigor + CEM)', '<p class="muted">Se necesitan al menos 3 sectores para agruparlos.</p>'); return; }
      if (!cs.length || !hayVig) { o.innerHTML = card('Sectores similares (vigor + CEM)', `<p class="aviso sol small">Para agrupar sectores por vigor y CEM juntos faltan ${!cs.length ? 'datos de CEM' : ''}${!cs.length && !hayVig ? ' y ' : ''}${!hayVig ? 'imágenes calculadas (vigor por sector)' : ''}. Carga lo que falta arriba o usa «<a href="#agrupar">Agrupar sectores</a>» con lo que tengas.</p>`, { id: 'vc-sim-card' }); return; }
      const fs = [...new Set(P.sectores.flatMap(s => (((P.ndvi.porSector || {})[s.id] || {}).serie || []).filter(x => !x.nubosa).map(x => x.fecha)))];
      const ind = c.indice !== 'ndvi' && !P.sectores.some(s => (((P.ndvi.porSector || {})[s.id] || {}).serie || []).some(x => x.ind && x.ind[c.indice])) ? 'ndvi' : c.indice;
      const cf = { variedad: c.variedadSim ? 'peso' : 'no', pesoVar: 1, vigor: true, indice: ind, fecha: c.fecha === 'temporada' ? 'temporada' : (fs.includes(c.fecha) ? c.fecha : 'ultima'), valor: 'media', suelo: true, capa: c.capa || cs[0].id, cv: false, kMan: +c.kManSim || 0 };
      const r = A.agruparSectoresCalc(cf); A.temp.vcSim = { r, cf };
      const usados = P.sectores.some(s => s.grupoRiego), kmax = Math.min(8, P.sectores.length - 1);
      const head = `<div class="row wrap pc-fila"><label class="fld inline"><span>Número de grupos</span><select data-vcsim="kManSim"><option value="0">Automático (silueta)</option>${Array.from({ length: kmax - 1 }, (_, i) => i + 2).map(k => `<option value="${k}" ${+c.kManSim === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label class="chk"><input type="checkbox" data-vcsim="variedadSim" ${c.variedadSim ? 'checked' : ''}><span>Considerar también la variedad</span></label><span class="muted small">Variables: ${esc(E.INDICES[ind].nombre)} del sector (${esc(cf.fecha === 'ultima' ? 'imagen más reciente de cada uno' : cf.fecha)}) + CEM medio de «${esc((cs.find(q => q.id === cf.capa) || cs[0]).nombre)}», estandarizados.</span></div>`;
      if (!r.ok) { o.innerHTML = card('Sectores similares (vigor + CEM)', head + `<div class="aviso sol">${esc(r.msg)}</div>`, { id: 'vc-sim-card' }); this.enlazarSim(el, o); return; }
      const cal = r.silueta != null ? A.califSil(r.silueta) : null, u = (cs.find(q => q.id === cf.capa) || cs[0]).unidad || '';
      o.innerHTML = card('Sectores similares (vigor + CEM)', head + `<p><b>${r.k} grupo${r.k > 1 ? 's' : ''}</b> de ${r.n} sectores${r.homogeneo ? ' (homogéneos)' : ''} · ${r.silueta != null ? `silueta <b>${n0(r.silueta, 2)}</b> ${cal ? `<span class="chip ${cal.cls} sm">${cal.txt}</span>` : ''}` : 'sin silueta (un solo grupo)'} · ${r.manual ? `k manual (automático: ${r.kAuto})` : 'k automático por silueta'}</p>
        <div id="agr-mapa" class="map-holder" style="height:320px"></div>
        <div class="tabla-wrap mt"><table class="tbl compacta" id="vc-tab-grupos"><thead><tr><th>Grupo</th><th>Sectores</th><th>ha</th><th>${esc(E.INDICES[ind].nombre)} medio</th><th>CEM medio${u ? ' (' + esc(u) + ')' : ''}</th><th>Kc medio</th></tr></thead><tbody>${r.grupos.map(g => `<tr><td><span class="cl dom" style="--c:${A.agruparColor(g.id)}">${g.etiqueta}</span></td><td>${g.nombres.map(esc).join(', ')}</td><td>${n0(g.ha, 1)}</td><td>${g.vigor != null ? n0(g.vigor, 3) : '–'}</td><td>${g.suelo != null ? n0(g.suelo, 1) : '–'}</td><td>${g.kc != null ? n0(g.kc, 2) : '–'}</td></tr>`).join('')}</tbody></table></div>
        <div class="row wrap mt"><button class="btn primary" id="b-vc-usar">${ico('ok')} Usar como grupos de riego</button>${usados ? '<button class="btn" id="b-vc-quitar">Quitar grupos de riego</button>' : ''}<button class="btn" id="b-vc-sxls">${ico('bajar')} Descargar Excel</button></div>
        ${usados ? `<p class="muted small">Grupos de riego en uso: ${[...new Set(P.sectores.map(s => s.grupoRiego).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map(esc).join(', ')}. No cambian los cálculos: se ven en <a href="#sectores">Sectores de riego</a> y filtran el <a href="#programa">Programa de riego</a>.</p>` : ''}`, { id: 'vc-sim-card' });
      this.enlazarSim(el, o);
      $('#b-vc-usar', o).onclick = () => { A.agruparUsar(r); toast(`${r.k} grupos de riego guardados en los sectores`); this.similares(el); };
      const q = $('#b-vc-quitar', o); if (q) q.onclick = () => { A.agruparQuitar(); toast('Grupos de riego quitados'); this.similares(el); };
      $('#b-vc-sxls', o).onclick = () => A.agruparExportar(r, cf);
      A.agruparMapa(r, Object.fromEntries(r.asignacion.map(a => [a.id, a.grupo])));
    },
    enlazarSim(el, o) { $$('[data-vcsim]', o).forEach(i => i.onchange = () => { const c = cfg(), k = i.dataset.vcsim; c[k] = i.type === 'checkbox' ? i.checked : +i.value; A.guardarLuego(); this.similares(el); }); },
    /* ---- Puntos de muestreo ---- */
    muestreo(el, R) {
      const P = A.P, o = $('[data-out="vc-pm"]', el); if (!o) return;
      const con = P.sectores.filter(s => { const si = R.g.sids.indexOf(s.id); return si >= 0 && R.zs.zonas[si] && R.zs.zonas[si].length; });
      if (!con.length || !A.muestreoUI) { o.innerHTML = ''; return; }
      const sSel = con.find(s => s.id === A.temp.vcSec) || con[0];
      o.innerHTML = card('Puntos de muestreo en estas zonas', `<div class="row wrap"><label class="fld inline"><span>Sector</span><select data-vcpm>${con.map(s => `<option value="${esc(s.id)}" ${s.id === sSel.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label></div><div id="vc-pm-box"></div>`, { id: 'vc-pm-card' });
      $('[data-vcpm]', o).onchange = e => { A.temp.vcSec = e.target.value; this.muestreo(el, R); };
      const si = R.g.sids.indexOf(sSel.id), ctx = { sid: sSel.id, nombre: sSel.nombre, cap: R.cap, zs: R.zs, si, tipo: 'vigorcem', etiqueta: `Vigor + CEM · ${R.D.nombre} + ${R.cemNombre}${R.c.ambito === 'campo' ? ' (campo)' : ''} · ${R.fechaTxt}`, fecha: R.fechas[R.fechas.length - 1], onPintar: () => A.pintarPuntosMapa() };
      A.muestreoUI($('#vc-pm-box', o), ctx, sSel);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
