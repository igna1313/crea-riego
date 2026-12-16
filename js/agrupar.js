/* Water Budget · Agrupar sectores de riego por variedad, vigor, suelo (CEM) y heterogeneidad interna (v2.7).
 * Variables numéricas estandarizadas; k-means++ (semilla fija) con k por silueta; Ckmeans 1D si hay una sola variable numérica. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, C = root.Charts, IO = root.IO, Geo = root.Geo;
  const { $, $$, esc, n0, ico, toast, card, cab, COL } = A;
  const COLORES = ['#1b9e77', '#d95f02', '#7570b3', '#e7298a', '#66a61e', '#e6ab02', '#a6761d', '#4a6fa5'];
  const colorG = g => COLORES[(g - 1) % COLORES.length];

  const CFG0 = { variedad: 'peso', pesoVar: 1, vigor: true, indice: 'ndvi', fecha: 'ultima', valor: 'dom', suelo: true, capa: '', cv: false, kMan: 0 };
  const cfg = () => { const P = A.P; if (!P.agrupSec || typeof P.agrupSec !== 'object') P.agrupSec = {}; Object.keys(CFG0).forEach(k => { if (P.agrupSec[k] === undefined) P.agrupSec[k] = CFG0[k]; }); return P.agrupSec; };
  const serieDe = sid => (((A.P.ndvi || {}).porSector || {})[sid] || {}).serie || [];
  const fechasVigor = () => [...new Set(A.P.sectores.flatMap(s => serieDe(s.id).filter(x => !x.nubosa).map(x => x.fecha)))].sort().reverse();
  const indicesDisp = () => { const ks = new Set(['ndvi']); A.P.sectores.forEach(s => serieDe(s.id).forEach(x => Object.keys(x.ind || {}).forEach(k => { if (E.INDICES[k]) ks.add(k); }))); return [...ks]; };
  /** Valor de vigor de un sector: media de la zona dominante o media del sector; en la última fecha del sector, una fecha o el promedio de la temporada */
  function vigorDe(sid, c) {
    const P = A.P; let ent = serieDe(sid).filter(x => !x.nubosa).sort((a, b) => a.fecha < b.fecha ? -1 : 1);
    if (c.fecha === 'temporada') ent = ent.filter(x => x.fecha >= P.finca.inicio && x.fecha <= P.finca.fin);
    else if (c.fecha === 'ultima') ent = ent.slice(-1); else ent = ent.filter(x => x.fecha === c.fecha);
    const k = c.indice, v = ent.map(x => {
      if (c.valor === 'dom') { if (k === 'ndvi') return x.ndviDom; return A.domMediaIndice(x, k); }
      return k === 'ndvi' ? (x.ndviMedio ?? x.ndviDom) : (x.ind && x.ind[k] ? x.ind[k].media : null);
    }).filter(q => q != null && isFinite(q));
    return v.length ? E.mean(v) : null;
  }
  const capasCEM = () => ((A.P.cem && A.P.cem.capas) || []).filter(c => A.P.cem.grilla && A.P.cem.grilla.vals && A.P.cem.grilla.vals[c.id]);
  const statCEM = (sid, id) => { const x = A.P.cem.porSector[sid] && A.P.cem.porSector[sid][id]; return x ? x.stats : null; };
  /** Filas de entrada del agrupamiento: una por sector con las variables disponibles */
  function filas(c) {
    const P = A.P, cap = capasCEM().find(q => q.id === c.capa) || capasCEM()[0];
    return P.sectores.map(s => {
      const st = cap ? statCEM(s.id, cap.id) : null;
      return { id: s.id, nombre: s.nombre, variedad: s.variedad || '', ha: +s.areaHa || (s.geom && Geo.areaHa ? Geo.areaHa(s.geom) : 0) || 0,
        vigor: vigorDe(s.id, c), suelo: st ? st.media : null, cv: st && st.cv != null ? st.cv : null, kc: A.ndviDomUltimo ? A.kcDeNDVI(A.ndviDomUltimo(s.id)) : null };
    });
  }
  /** Calcula el agrupamiento con la configuración elegida */
  function calcular(c) {
    const vars = []; if (c.vigor && fechasVigor().length) vars.push('vigor'); if (c.suelo && capasCEM().length) vars.push('suelo'); if (c.cv && capasCEM().length) vars.push('cv');
    const r = E.agruparSectores(filas(c), { vars, variedad: c.variedad === 'no' || !A.P.sectores.some(s => s.variedad) ? 'no' : c.variedad, peso: +c.pesoVar || 1, kMax: 8, kFijo: +c.kMan || undefined });
    r.cfg = JSON.parse(JSON.stringify(c)); return r;
  }
  A.agruparSectoresCalc = calcular;
  const unidadSuelo = () => { const c = capasCEM(); return c.length ? (c[0].unidad || '') : ''; };

  /* ---------- Vista ---------- */
  A.vistas.agrupar = {
    render(el) {
      const P = A.P;
      if (P.sectores.length < 3) { el.innerHTML = cab('Agrupar sectores', 'Junta sectores parecidos para regarlos como grupo.') + card('', `<div class="vacio">${ico('agrupar', 'xl')}<h3>Se necesitan al menos 3 sectores</h3><p>Agrega sectores en <a href="#sectores">Sectores de riego</a> o dibújalos en <a href="#campo">Mapa y polígonos</a>.</p></div>`); return; }
      const c = cfg(), cs = capasCEM(), idx = indicesDisp(), fechas = fechasVigor(), hayVig = fechas.length > 0, haySuelo = cs.length > 0;
      if (!c.capa || !cs.some(q => q.id === c.capa)) c.capa = cs.length ? cs[0].id : '';
      if (!idx.includes(c.indice)) c.indice = 'ndvi';
      if (c.fecha !== 'ultima' && c.fecha !== 'temporada' && !fechas.includes(c.fecha)) c.fecha = 'ultima';
      const vars = [...new Set(P.sectores.map(s => s.variedad).filter(Boolean))];
      el.innerHTML = cab('Agrupar sectores de riego', 'Junta los sectores que se parecen en variedad, vigor y suelo para manejarlos como un solo grupo de riego. El número de grupos lo decide el coeficiente silueta con k-means; puedes fijarlo a mano si lo necesitas.', '<a class="btn sm" href="#sectores">Sectores de riego</a>') +
        card('Variables para agrupar', `<div class="agr-vars">
          <div class="agr-v"><label class="chk"><input type="checkbox" data-ag="vigor" ${c.vigor && hayVig ? 'checked' : ''} ${hayVig ? '' : 'disabled'}><span><b>Vigor</b> (índice satelital)</span></label>
            ${hayVig ? `<div class="row wrap"><label class="fld inline"><span>Índice</span><select data-ag="indice">${idx.map(k => `<option value="${k}" ${k === c.indice ? 'selected' : ''}>${E.INDICES[k].nombre}</option>`).join('')}</select></label>
            <label class="fld inline"><span>Fecha</span><select data-ag="fecha"><option value="ultima" ${c.fecha === 'ultima' ? 'selected' : ''}>Última de cada sector</option><option value="temporada" ${c.fecha === 'temporada' ? 'selected' : ''}>Promedio de la temporada</option>${fechas.map(f => `<option value="${f}" ${f === c.fecha ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
            <label class="fld inline"><span>Valor del sector</span><select data-ag="valor"><option value="dom" ${c.valor === 'dom' ? 'selected' : ''}>Zona dominante</option><option value="media" ${c.valor === 'media' ? 'selected' : ''}>Media del sector</option></select></label></div>` : '<p class="muted small">Sin imágenes calculadas: calcula índices en <a href="#satelite">Satélite · índices</a> para usar el vigor.</p>'}</div>
          <div class="agr-v"><label class="chk"><input type="checkbox" data-ag="suelo" ${c.suelo && haySuelo ? 'checked' : ''} ${haySuelo ? '' : 'disabled'}><span><b>Suelo (CEM)</b> · media del sector</span></label>
            ${haySuelo ? `<div class="row wrap"><label class="fld inline"><span>Capa</span><select data-ag="capa">${cs.map(q => `<option value="${esc(q.id)}" ${q.id === c.capa ? 'selected' : ''}>${esc(q.nombre)}</option>`).join('')}</select></label>
            <label class="chk"><input type="checkbox" data-ag="cv" ${c.cv ? 'checked' : ''}><span>Agregar heterogeneidad interna (CV del CEM)</span></label></div>` : '<p class="muted small">Sin CEM: importa una capa en <a href="#suelo">Suelo · CEM</a> para usar el suelo.</p>'}</div>
          <div class="agr-v"><label class="fld inline"><span><b>Variedad</b></span><select data-ag="variedad"><option value="peso" ${c.variedad === 'peso' ? 'selected' : ''}>Como variable (one-hot con peso)</option><option value="dentro" ${c.variedad === 'dentro' ? 'selected' : ''}>Solo agrupar dentro de la misma variedad</option><option value="no" ${c.variedad === 'no' ? 'selected' : ''}>No usar la variedad</option></select></label>
            ${c.variedad === 'peso' ? `<label class="fld inline"><span>Peso de la variedad</span><input type="number" min="0" max="5" step="0.25" data-ag="pesoVar" value="${+c.pesoVar}"></label>` : ''}
            <span class="muted small">${vars.length ? 'Variedades: ' + vars.map(esc).join(', ') : 'Los sectores no tienen variedad.'}</span></div>
          <div class="agr-v"><label class="fld inline"><span><b>Número de grupos</b></span><select data-ag="kMan"><option value="0">Automático (silueta)</option>${Array.from({ length: Math.min(8, P.sectores.length - 1) - 1 }, (_, i) => i + 2).map(k => `<option value="${k}" ${+c.kMan === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label><span class="muted small">El automático prueba k = 2 a ${Math.min(8, P.sectores.length - 1)} y elige el de mayor silueta.</span></div></div>`) +
        `<div data-out="agr"></div>`;
      $$('[data-ag]', el).forEach(i => i.onchange = () => {
        const k = i.dataset.ag; c[k] = i.type === 'checkbox' ? i.checked : (i.type === 'number' ? +i.value : i.value); if (k === 'kMan') c.kMan = +c.kMan;
        A.cambio(); this.render(el);
      });
      this.salidas(el);
    },
    salidas(el) {
      const P = A.P, o = $('[data-out="agr"]', el); if (!o) return;
      const c = cfg(), r = A.temp.agrRes = calcular(c);
      if (!r.ok) { o.innerHTML = card('Resultado', `<div class="aviso sol">${esc(r.msg)}${r.excluidos && r.excluidos.length ? `<br><small>Sin datos: ${r.excluidos.map(x => `${esc(x.nombre)} (${esc(x.motivo)})`).join(', ')}.</small>` : ''}</div>`); return; }
      const u = unidadSuelo(), ex = r.excluidos || [], cal = r.silueta != null ? A.califSil(r.silueta) : null;
      const grupoDeSector = Object.fromEntries(r.asignacion.map(a => [a.id, a.grupo]));
      const usados = P.sectores.some(s => s.grupoRiego);
      o.innerHTML = card('Resultado', `<p><b>${r.k} grupo${r.k > 1 ? 's' : ''}</b> de ${r.n} sectores${r.homogeneo ? ' (los sectores son homogéneos)' : ''} · ${r.silueta != null ? `silueta <b>${n0(r.silueta, 2)}</b> ${cal ? `<span class="chip ${cal.cls} sm">${cal.txt}</span>` : ''}` : 'sin silueta (un solo grupo)'} · ${r.manual ? `k manual (automático: ${r.kAuto})` : 'k automático por silueta'} · <span class="muted">${esc(r.metodo)}</span></p>
        ${ex.length ? `<div class="aviso sol small">Sin datos para las variables elegidas, quedan fuera: ${ex.map(x => `<b>${esc(x.nombre)}</b> (${esc(x.motivo)})`).join(', ')}.</div>` : ''}
        <div id="agr-mapa" class="map-holder" style="height:340px"></div>
        <div class="mt"><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Grupo</th><th>Sectores</th><th>ha</th><th>Variedad(es)</th><th>${esc(E.INDICES[c.indice].nombre)} medio</th><th>CEM medio${u ? ' (' + esc(u) + ')' : ''}</th><th>Kc medio</th></tr></thead><tbody>${r.grupos.map(g => `<tr><td><span class="cl dom" style="--c:${colorG(g.id)}">${g.etiqueta}</span></td><td>${g.nombres.map(esc).join(', ')}</td><td>${n0(g.ha, 1)}</td><td>${g.variedades.map(esc).join(', ')}</td><td>${g.vigor != null ? n0(g.vigor, 3) : '–'}</td><td>${g.suelo != null ? n0(g.suelo, 1) : '–'}</td><td>${g.kc != null ? n0(g.kc, 2) : '–'}</td></tr>`).join('')}</tbody></table></div>
          <p class="muted small">Medias ponderadas por superficie. Variables numéricas estandarizadas (z); G1 = menor ${r.vars[0] === 'vigor' ? 'vigor' : r.vars[0] === 'suelo' ? 'CEM' : r.vars[0] === 'cv' ? 'CV' : 'valor'}. Variables usadas: ${[r.variedad !== 'no' ? 'variedad' : null].concat(r.vars.map(v => ({ vigor: 'vigor', suelo: 'suelo (CEM)', cv: 'CV' }[v]))).filter(Boolean).join(' + ')}.</p></div>
        ${r.porVariedad ? `<h4 class="mt">Grupos dentro de cada variedad</h4><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Variedad</th><th>Sectores</th><th>k</th><th>Silueta</th><th>Silueta por k</th></tr></thead><tbody>${r.porVariedad.map(q => `<tr><td>${esc(q.variedad)}</td><td>${q.n}</td><td>${q.k}${q.sinEstructura ? ' <small class="muted">(silueta &lt; 0,25: un solo grupo)</small>' : ''}</td><td>${q.silueta != null ? n0(q.silueta, 2) : '–'}</td><td class="muted">${q.silScores.map(z => `k=${z.k}: ${n0(z.s, 2)}`).join(' · ') || '–'}</td></tr>`).join('')}</tbody></table></div>` : (r.silScores.length ? `<h4 class="mt">Silueta por número de grupos</h4><div id="ch-agrsil"></div>` : '')}
        <div class="row wrap mt"><button class="btn primary" id="b-agr-usar">${ico('ok')} Usar estos grupos como grupos de riego</button>${usados ? '<button class="btn" id="b-agr-quitar">Quitar grupos de riego</button>' : ''}<button class="btn" id="b-agr-xls">${ico('bajar')} Descargar Excel</button></div>
        ${usados ? `<p class="muted small">Grupos de riego en uso: ${[...new Set(P.sectores.map(s => s.grupoRiego).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map(esc).join(', ')}. Se muestran en <a href="#sectores">Sectores de riego</a> y se pueden filtrar en el <a href="#programa">Programa de riego</a> (no cambian los cálculos).</p>` : ''}`);
      if (!r.porVariedad && r.silScores.length) C.chart($('#ch-agrsil', o), { x: r.silScores.map(q => 'k=' + q.k), height: 190, legend: false, series: [{ name: 'Silueta', type: 'bar', color: COL.agua, values: r.silScores.map(q => +q.s.toFixed(3)) }], fmtDec: 3, silInfo: { k: r.k, s: r.silueta } });
      $('#b-agr-usar').onclick = () => { usarGrupos(r); toast(`${r.k} grupos de riego guardados en los sectores`); this.salidas(el); };
      const q = $('#b-agr-quitar'); if (q) q.onclick = () => { quitarGrupos(); toast('Grupos de riego quitados'); this.salidas(el); };
      $('#b-agr-xls').onclick = () => exportar(r, c);
      dibujarMapa(r, grupoDeSector);
    }
  };
  /** Guarda el resultado como grupos de riego de los sectores (se reutiliza en la pestaña «Vigor + CEM») */
  function usarGrupos(r) {
    const P = A.P;
    P.sectores.forEach(s => { delete s.grupoRiego; }); r.asignacion.forEach(a => { const s = P.sectores.find(x => x.id === a.id); if (s) s.grupoRiego = 'G' + a.grupo; });
    P.agrupSecUso = { fecha: new Date().toISOString().slice(0, 10), k: r.k, silueta: r.silueta != null ? +r.silueta.toFixed(3) : null };
    if (A.bitacora) A.bitacora('sectores', `Definió ${r.k} grupos de riego (${r.metodo}, silueta ${r.silueta != null ? n0(r.silueta, 2) : '–'})`);
    A.cambio();
  }
  function quitarGrupos() { A.P.sectores.forEach(s => { delete s.grupoRiego; }); A.temp.grupoProg = ''; A.cambio(); }
  A.agruparUsar = usarGrupos; A.agruparQuitar = quitarGrupos;
  async function dibujarMapa(r, gd) {
    const box = $('#agr-mapa'); if (!box) return;
    try {
      await Geo.ensureLeaflet(); if (A.temp.mapaAgr) { try { A.temp.mapaAgr.remove(); } catch (e) { /* ya cerrado */ } A.temp.mapaAgr = null; }
      const con = A.P.sectores.filter(s => s.geom);
      if (!con.length) { box.innerHTML = '<div class="map-load">Los sectores no tienen polígono: dibújalos en Mapa y polígonos para ver el mapa.</div>'; return; }
      const m = A.temp.mapaAgr = L.map(box, { zoomControl: true, attributionControl: true, maxZoom: 20 });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, crossOrigin: 'anonymous', attribution: 'Imágenes © Esri' }).addTo(m);
      const grp = L.featureGroup().addTo(m);
      con.forEach(s => {
        const g = gd[s.id], col = g ? colorG(g) : '#888', ly = L.geoJSON({ type: 'Feature', geometry: s.geom }, { style: { color: '#fff', weight: 2, fillColor: col, fillOpacity: g ? 0.62 : 0.15, dashArray: g ? null : '4 4' } }).addTo(grp);
        ly.bindTooltip(`<b>${esc(s.nombre)}</b><br>${g ? 'G' + g : 'sin datos'}${s.variedad ? ' · ' + esc(s.variedad) : ''}`, { sticky: true });
        const c = ly.getBounds().getCenter(); L.marker(c, { interactive: false, icon: L.divIcon({ className: 'etq-sector', html: `<div class="etq-in" style="font-weight:700">${g ? 'G' + g : '–'}</div>`, iconSize: [0, 0] }) }).addTo(grp);
      });
      m.fitBounds(grp.getBounds(), { padding: [14, 14], animate: false }); setTimeout(() => { if (A.temp.mapaAgr === m && document.body.contains(box)) m.invalidateSize(); }, 100);
    } catch (e) { console.error(e); box.innerHTML = '<div class="map-load error">No se pudo cargar el mapa.</div>'; }
  }
  A.agruparMapa = (r, gd) => dibujarMapa(r, gd); A.agruparColor = colorG; A.agruparExportar = (r, c) => exportar(r, c);
  async function exportar(r, c) {
    const P = A.P, cap = capasCEM().find(q => q.id === c.capa), nom = id => (P.sectores.find(s => s.id === id) || {}).nombre || id;
    const gr = [['Grupo', 'Sectores', 'Superficie (ha)', 'Variedad(es)', `${E.INDICES[c.indice].nombre} medio`, `CEM medio${cap ? ' · ' + cap.nombre : ''}`, 'CV medio', 'Kc medio']].concat(r.grupos.map(g => [g.etiqueta, g.nombres.join(', '), g.ha, g.variedades.join(', '), g.vigor ?? '', g.suelo ?? '', g.cv ?? '', g.kc ?? '']));
    const sec = [['Sector', 'Grupo', 'Variedad', 'Superficie (ha)', 'Vigor', 'CEM', 'CV', 'Kc']];
    const fl = filas(c), gd = Object.fromEntries(r.asignacion.map(a => [a.id, a.grupo]));
    fl.forEach(f => sec.push([f.nombre, gd[f.id] ? 'G' + gd[f.id] : '(sin datos)', f.variedad, f.ha, f.vigor ?? '', f.suelo ?? '', f.cv ?? '', f.kc ?? '']));
    const sil = [['k', 'Silueta']].concat(r.silScores.map(q => [q.k, +q.s.toFixed(4)]));
    const par = [['Parámetro', 'Valor'], ['Variables numéricas', r.vars.join(', ') || '–'], ['Variedad', { peso: 'como variable (peso ' + c.pesoVar + ')', dentro: 'solo dentro de la misma variedad', no: 'no usada' }[r.variedad]], ['Índice de vigor', E.INDICES[c.indice].nombre], ['Fecha', c.fecha], ['Valor del sector', c.valor === 'dom' ? 'zona dominante' : 'media del sector'], ['Capa de suelo', cap ? cap.nombre : '–'], ['Método', r.metodo], ['k', r.k], ['k automático', r.kAuto], ['Silueta', r.silueta ?? '']];
    await IO.exportXLSX(`grupos_sectores_${(P.finca.nombre || 'campo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '')}.xlsx`, { 'Grupos': gr, 'Sectores': sec, 'Silueta por k': sil, 'Parámetros': par });
  }
})(window);
