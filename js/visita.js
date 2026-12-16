/* Water Budget · v2.24 · P24 · Modo «Visita a terreno» (celular).
 * Pantalla simple: mapa del sector con sus puntos de muestreo, «Ir al punto» (js/navegar.js) y un formulario rápido para anotar la medición del punto
 * (largo de brote, Ψ xilema, observación y foto opcional). Todo va al Cuaderno de campo (registros del sector); la foto se guarda en P.fotos[idRegistro]
 * solo si pesa menos de 500 KB (se reduce antes de guardar). Se abre desde Inicio y desde el panel del sector. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const MAX_FOTO = 500 * 1024, MAX_TOTAL_FOTOS = 40 * 1024 * 1024, MAX_FOTOS = 100; // bytes de texto (data URL) por foto y en total, y cantidad máxima
  const VAR_BROTE = 'Largo de brote', VAR_XIL = 'Potencial hídrico xilemático';
  const num = v => { if (v == null || v === '') return NaN; const s = String(v).trim().replace(/[−–]/g, '-').replace(',', '.'); const x = parseFloat(s); return isFinite(x) ? x : NaN; };

  /** ¿Se puede guardar la foto? Menos de 500 KB, y sin pasar el cupo total de fotos de la finca (cada foto es un documento propio en la nube) */
  function puedeGuardarFoto(fotos, len) {
    const vals = Object.values(fotos || {}), total = vals.reduce((a, s) => a + String(s).length, 0);
    if (!(len > 0)) return { ok: false, motivo: 'La foto está vacía.' };
    if (len >= MAX_FOTO) return { ok: false, motivo: `La foto pesa ${Math.round(len / 1024)} KB: el límite es 500 KB.` };
    if (vals.length >= MAX_FOTOS) return { ok: false, motivo: `Ya hay ${vals.length} fotos guardadas en la finca (máximo ${MAX_FOTOS}).` };
    if (total + len > MAX_TOTAL_FOTOS) return { ok: false, motivo: 'Las fotos guardadas ya ocupan el espacio permitido en la finca.' };
    return { ok: true };
  }
  const esDataJpeg = s => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
  /** Nota común de los registros de un punto */
  const notaPunto = (set, p) => p ? `Punto ${p.n}${p.zona != null ? ' (zona Z' + (p.zona + 1) + ')' : ''}${set && set.etiqueta ? ' · ' + set.etiqueta : ''}` : 'Sin punto de muestreo';
  /** Convierte el formulario en registros del cuaderno (pura). f = {sectorId, fecha, brote, xilema, obs, conFoto}; devuelve [{rol, registro}] */
  function registrosDe(f, set, p) {
    const base = { fecha: f.fecha, sectores: [f.sectorId] }, np = notaPunto(set, p), out = [];
    const brote = num(f.brote), xil = num(f.xilema);
    if (isFinite(brote)) out.push({ rol: 'brote', registro: Object.assign({ tipo: 'lectura', variable: VAR_BROTE, valor: brote, unidad: 'cm', nota: np }, base) });
    if (isFinite(xil)) out.push({ rol: 'xilema', registro: Object.assign({ tipo: 'lectura', variable: VAR_XIL, valor: -Math.abs(xil), unidad: 'MPa', nota: np }, base) });
    const obs = String(f.obs || '').trim();
    if (obs || f.conFoto) out.push({ rol: 'obs', registro: Object.assign({ tipo: 'observacion', severidad: 'baja', nota: (np + ' · ' + (obs || 'Foto del punto')).slice(0, 500) }, base) });
    return out;
  }
  /** Conjunto de puntos a mostrar de un sector: el visible, o el más reciente no antiguo */
  function conjuntoPara(sets, dibujable) {
    sets = sets || []; return sets.find(s => dibujable(s)) || sets.find(s => s.puntos && s.puntos.length && s.modo === 'mayor') || sets.find(s => s.puntos && s.puntos.length) || null;
  }
  const API = { MAX_FOTO, MAX_FOTOS, MAX_TOTAL_FOTOS, VAR_BROTE, VAR_XIL, puedeGuardarFoto, esDataJpeg, registrosDe, notaPunto, conjuntoPara, num };
  if (isNode) { module.exports = API; return; }
  root.Visita = API;

  const A = root.APP; if (!A) return;
  const { $, $$, esc, n0, ico, toast } = A;
  const Geo = root.Geo, E = root.Engine;
  const hoyISO = () => new Date().toISOString().slice(0, 10);
  let V = null;

  function cerrar() {
    if (!V) return; const v = V; V = null; document.removeEventListener('keydown', v.tecla);
    try { v.mapa && v.mapa.remove(); } catch (e) { /* mapa ya liberado */ }
    v.bg.remove();
  }
  A.cerrarVisita = cerrar;

  /** Reduce una foto a JPEG (lado mayor 1280 px) hasta que pese menos de 500 KB; devuelve el data URL o null */
  async function fotoJpeg(file) {
    if (!file) return null;
    if (file.type === 'image/jpeg' && file.size < MAX_FOTO * 0.7) { const d = await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsDataURL(file); }); if (esDataJpeg(d) && d.length < MAX_FOTO) return d; }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la imagen')); i.src = url; });
      for (const [lado, q] of [[1280, 0.72], [1024, 0.65], [800, 0.6], [640, 0.55]]) {
        const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const d = c.toDataURL('image/jpeg', q);
        if (d.length < MAX_FOTO) return d;
      }
      return null;
    } finally { URL.revokeObjectURL(url); }
  }

  function recientes(sid) {
    const P = A.P, fo = P.fotos || {};
    return (P.registros || []).filter(r => (r.sectores || []).includes(sid) && (r.tipo === 'lectura' || r.tipo === 'observacion') && /Punto|terreno/i.test(r.nota || '') ).sort((a, b) => (b.creado || b.fecha).localeCompare(a.creado || a.fecha)).slice(0, 8)
      .map(r => `<li><b>${esc(r.fecha)}</b> · ${r.tipo === 'lectura' ? esc(r.variable) + ': <b>' + n0(r.valor, 2) + '</b> ' + esc(r.unidad || '') : 'Observación'} <small class="muted">${esc(r.nota || '')}</small>${fo[r.id] ? ` <img class="vt-th" src="${fo[r.id]}" alt="Foto">` : ''}</li>`).join('');
  }
  function pintarSector() {
    if (!V) return; const P = A.P, s = P.sectores.find(x => x.id === V.sid); if (!s) return;
    const sets = A.muestreoSets ? A.muestreoSets(s.id) : [], dib = A.muestreoDibujable || (() => false);
    V.sets = sets.filter(x => x.puntos && x.puntos.length);
    V.set = V.setId ? V.sets.find(x => x.id === V.setId) || conjuntoPara(V.sets, dib) : conjuntoPara(V.sets, dib); V.setId = V.set ? V.set.id : null;
    V.pt = V.set ? (V.set.puntos.find(p => p.n === V.pn) || V.set.puntos[0]) : null; V.pn = V.pt ? V.pt.n : null;
    pintarPanel(); pintarMapa();
  }
  function pintarPanel() {
    const P = A.P, s = P.sectores.find(x => x.id === V.sid), set = V.set, pt = V.pt, ed = A.puedeAnotar ? A.puedeAnotar(V.sid) && (A.puedeEditar() || A.esRegador()) : true, reg = A.esRegador && A.esRegador();
    const q = V.bg.querySelector('.vt-pan');
    const selSet = V.sets.length > 1 ? `<label class="fld inline"><span>Conjunto de puntos</span><select data-vt-set>${V.sets.map(x => `<option value="${esc(x.id)}" ${x.id === V.setId ? 'selected' : ''}>${esc(x.etiqueta || 'Puntos')} · ${x.puntos.length}</option>`).join('')}</select></label>` : '';
    const cab = set ? `<div class="vt-pts">${set.puntos.map(p => `<button type="button" class="vt-pt ${p.n === V.pn ? 'on' : ''}" data-vt-pt="${p.n}">${p.n}</button>`).join('')}</div>
        <div class="vt-sel"><b>${esc(notaPunto(set, pt))}</b><button class="btn primary sm" data-vt="ir" type="button">${ico('foco')} Ir al punto</button></div>` : '<div class="aviso sol small">Este sector todavía no tiene puntos de muestreo. Puedes anotar igual la medición del sector; para generar puntos ve a Mapa del campo → Zonas y grupos.</div>';
    const form = ed ? `<form class="vt-form" data-vt-form><div class="fgrid">
        <label class="fld"><span>Largo de brote</span><div class="inp"><input type="text" inputmode="decimal" data-vt-f="brote" placeholder="Ej. 62"><em>cm</em></div></label>
        <label class="fld"><span>Ψ xilema (mediodía)</span><div class="inp"><input type="text" inputmode="decimal" data-vt-f="xilema" placeholder="Ej. -1,1"><em>MPa</em></div></label></div>
        <label class="fld"><span>Observación</span><textarea data-vt-f="obs" rows="2" maxlength="300" placeholder="Estado de la planta, suelo, plagas…"></textarea></label>
        ${reg ? '<input type="hidden" data-vt-f="foto">' : '<label class="fld"><span>Foto (opcional, se guarda si pesa menos de 500 KB)</span><input type="file" accept="image/*" capture="environment" data-vt-f="foto"></label>'}
        <div class="row wrap"><button class="btn primary" type="submit">Guardar en el cuaderno</button><span class="muted small" data-vt-msg></span></div></form>` : `<div class="aviso agua small">${reg ? 'Este sector no está asignado a ti: puedes verlo, pero no anotar.' : 'Tienes acceso de solo lectura en esta finca.'}</div>`;
    const rec = recientes(V.sid);
    q.innerHTML = `${selSet}${cab}${form}<h4>Anotaciones recientes de ${esc(s.nombre)}</h4>${rec ? `<ul class="vt-rec">${rec}</ul>` : '<p class="muted small">Aún no hay anotaciones de terreno en este sector.</p>'}${sinSenalHtml(s)}<p><a href="#cuaderno" data-vt="cuaderno">Ver todo en el Cuaderno de campo</a></p>`;
    const ss = $('[data-vt-set]', q); if (ss) ss.onchange = () => { V.setId = ss.value; V.pn = null; pintarSector(); };
    $$('[data-vt-pt]', q).forEach(b => b.onclick = () => { V.pn = +b.dataset.vtPt; pintarSector(); if (V.mapa && V.pt) V.mapa.panTo([V.pt.lat, V.pt.lon]); });
    const fm = $('[data-vt-form]', q); if (fm) fm.onsubmit = ev => { ev.preventDefault(); guardar(fm); };
    enlazarSinSenal(q);
  }
  /* ---- F7: usar sin internet ---- */
  const nMB = b => (b / 1048576).toLocaleString('es-CL', { maximumFractionDigits: 1 });
  function fichaHtml(s) {
    const SS = root.SinSenal, f = SS && SS.ficha ? SS.ficha(A.P, A.R, s.id, hoyISO(), root.Plan) : null; if (!f) return '';
    const pl = f.plan ? `${f.semana.label}: ${f.plan.riegos} riego${f.plan.riegos === 1 ? '' : 's'} de ${A.hm(f.plan.tRiego)} h · ${n0(f.plan.m3)} m³` : 'sin plan para esta semana';
    return `<details class="vt-ficha"><summary>Ficha del sector</summary><p class="small"><b>${esc(f.nombre)}</b> · ${esc(f.variedad || '')} · ${n0(f.areaHa, 2)} ha<br>Plan: ${esc(pl)}</p>${f.registros.length ? `<ul class="vt-rec">${f.registros.map(r => `<li><b>${esc(r.fecha)}</b> · ${esc(r.tipo)} ${esc(r.texto)}</li>`).join('')}</ul>` : ''}</details>`;
  }
  function sinSenalHtml(s) {
    const SS = root.SinSenal; if (!SS || !s.geom) return fichaHtml(s);
    const e = SS.estado(A, s.id), pv = SS.proveedorActual();
    const ya = e ? `<div class="aviso bien small" data-ss-ok>Descargado el ${esc(e.fecha.slice(0, 10))}: ${n0(e.tiles)} mosaicos (zoom ${e.zmin} a ${e.zmax}), ${nMB(e.bytes)} MB. ${e.recortado ? 'Se bajó el zoom máximo para no pasar de 30 MB. ' : ''}Funciona en modo avión (el GPS no necesita internet).</div>` : '';
    return `${fichaHtml(s)}<section class="vt-ss" data-ss><h4>Usar sin internet</h4><p class="small muted">Guarda en este equipo el mapa del sector (zoom 15 a 19, menos de 30 MB), la ficha y los puntos. Lo que anotes sin señal se sube solo al volver internet.</p>${ya}
      <div class="row wrap"><button class="btn sm primary" type="button" data-ss="bajar">${ico('bajar')} ${e ? 'Actualizar la descarga del sector' : 'Descargar el sector para usar sin internet'}</button>${e ? '<button class="btn sm" type="button" data-ss="quitar">Quitar la descarga</button>' : ''}<span class="small muted" data-ss-est></span></div>
      <p class="muted small">Mapa base: ${esc(pv.atribucion)}. Uso en terreno de este sector; no sirve para copiar mapas.</p></section>`;
  }
  function enlazarSinSenal(q) {
    const SS = root.SinSenal, c = q.querySelector('[data-ss]'); if (!SS || !c) return;
    const est = t => { const x = c.querySelector('[data-ss-est]'); if (x) x.textContent = t || ''; };
    const b = c.querySelector('[data-ss=bajar]'), x = c.querySelector('[data-ss=quitar]');
    if (b) b.onclick = async () => {
      b.disabled = true; const sid = V && V.sid;
      try { const r = await SS.descargar(A, sid, p => est(`Descargando… ${p.hechos} de ${p.total} mosaicos (${nMB(p.bytes)} MB)`)); toast(`Sector descargado: ${r.tiles} mosaicos, ${nMB(r.bytes)} MB`); }
      catch (e) { toast(e.message || String(e), 'error'); }
      if (V) pintarPanel();
    };
    if (x) x.onclick = async () => { await SS.quitar(A, V.sid); toast('Descarga eliminada'); pintarPanel(); };
  }
  function pintarMapa() {
    if (!V.mapa || !V.capaP) return; const L = root.L; V.capaP.clearLayers();
    if (!V.set) return; const set = V.set;
    set.puntos.forEach(p => { const sel = p.n === V.pn, col = (set.colores && set.colores[p.zona]) || (A.colorCluster ? A.colorCluster(p.zona, Math.max(2, set.k || 2)) : '#c0392b'); L.marker([p.lat, p.lon], { icon: A.pinIcon(p.n, col), opacity: sel ? 1 : 0.6, zIndexOffset: sel ? 1000 : 0 }).on('click', () => { V.pn = p.n; pintarSector(); }).addTo(V.capaP); });
    if (V.pos) L.circleMarker([V.pos.lat, V.pos.lon], { radius: 8, color: '#fff', weight: 2, fillColor: '#2F6FEB', fillOpacity: 1, interactive: false }).addTo(V.capaP);
  }
  async function guardar(fm) {
    const P = A.P, s = P.sectores.find(x => x.id === V.sid), msg = $('[data-vt-msg]', fm), g = k => fm.querySelector(`[data-vt-f="${k}"]`);
    const file = g('foto').files && g('foto').files[0]; // regador: campo oculto, sin archivos
    const f = { sectorId: V.sid, fecha: hoyISO(), brote: g('brote').value, xilema: g('xilema').value, obs: g('obs').value, conFoto: !!file };
    const lista = registrosDe(f, V.set, V.pt);
    if (!lista.length) { msg.textContent = 'Escribe al menos una medición, una observación o agrega una foto.'; return; }
    const bt = fm.querySelector('button[type=submit]'); bt.disabled = true;
    try {
      let foto = null, aviso = '';
      if (file) { foto = await fotoJpeg(file); if (!foto) aviso = 'La foto es demasiado pesada y no se guardó (límite 500 KB).'; else { const c = puedeGuardarFoto(P.fotos, foto.length); if (!c.ok) { aviso = c.motivo + ' No se guardó la foto.'; foto = null; } } }
      let idObs = null;
      for (const it of lista) { const r = A.agregarRegistro(it.registro); if (it.rol === 'obs') idObs = r.id; }
      if (foto && idObs) { P.fotos = P.fotos || {}; P.fotos[idObs] = foto; if (A.bitacora) A.bitacora('Cuaderno', `Foto guardada en ${s.nombre} (${Math.round(foto.length / 1024)} KB)`); A.guardarLuego(); }
      toast(`Anotado en el cuaderno: ${lista.length} registro${lista.length === 1 ? '' : 's'} en ${s.nombre}${foto ? ' y foto' : ''}`); if (aviso) toast(aviso, 'error');
      pintarPanel();
    } catch (e) { toast('No se pudo anotar: ' + e.message, 'error'); bt.disabled = false; }
  }

  /** Quita las fotos de registros que ya no existen (por ejemplo, borrados del cuaderno) */
  function huerfanas() { const P = A.P; if (!P.fotos) return; const ids = new Set((P.registros || []).map(r => r.id)); let n = 0; Object.keys(P.fotos).forEach(k => { if (!ids.has(k)) { delete P.fotos[k]; n++; } }); if (n) A.guardarLuego(); }
  async function abrir(sid) {
    const P = A.P; if (!P || !P.sectores.length) return toast('Agrega sectores para usar la visita a terreno', 'error');
    sid = sid && P.sectores.some(s => s.id === sid) ? sid : (A.temp.vtSector && P.sectores.some(s => s.id === A.temp.vtSector) ? A.temp.vtSector : P.sectores[0].id);
    if (V) cerrar();
    huerfanas();
    const bg = document.createElement('div'); bg.className = 'vt-bg'; bg.id = 'vt-bg';
    bg.innerHTML = `<div class="vt" role="dialog" aria-label="Visita a terreno"><div class="vt-h"><div class="grow"><b>Visita a terreno</b><label class="fld inline vt-sec"><span class="sr">Sector</span><select data-vt-sector>${P.sectores.filter(s => !A.esRegador || !A.esRegador() || A.puedeAnotar(s.id)).map(s => `<option value="${esc(s.id)}" ${s.id === sid ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label></div><button class="icon-btn" data-vt="x" title="Cerrar" aria-label="Cerrar">${ico('x')}</button></div><div class="vt-mapa" id="vt-mapa"></div><div class="vt-pan"></div></div>`;
    document.body.appendChild(bg);
    V = { bg, sid, tecla: e => { if (e.key === 'Escape' && !document.querySelector('.modal-bg') && !document.getElementById('nav-bg')) cerrar(); } };
    document.addEventListener('keydown', V.tecla);
    bg.addEventListener('click', e => { const b = e.target.closest('[data-vt]'); if (!b || !V) return; const k = b.dataset.vt; if (k === 'x') cerrar(); else if (k === 'ir') { if (V.set && V.pt) A.irAlPunto(V.sid, V.set.id, V.pt.n); } else if (k === 'cuaderno') { e.preventDefault(); A.temp.fReg = Object.assign(A.temp.fReg || { tipo: '', desde: A.P.finca.inicio || '', hasta: '' }, { sector: V.sid }); cerrar(); location.hash = '#cuaderno'; if (A.vista === 'cuaderno') A.ir('cuaderno'); } });
    $('[data-vt-sector]', bg).onchange = e => { V.sid = A.temp.vtSector = e.target.value; V.setId = null; V.pn = null; ajustarMapa(); pintarSector(); };
    A.temp.vtSector = sid;
    try { await Geo.ensureLeaflet(); if (!V || V.bg !== bg) return; const L = root.L; V.mapa = L.map($('#vt-mapa', bg), { zoomControl: true, attributionControl: true, maxZoom: 20 }); V.mapa.attributionControl.setPrefix(false); const pv = root.SinSenal ? root.SinSenal.proveedorActual() : { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', atribucion: 'Imágenes © Esri, Maxar, Earthstar Geographics' }; L.tileLayer(pv.url, { maxZoom: 20, maxNativeZoom: 19, crossOrigin: 'anonymous', attribution: pv.atribucion }).addTo(V.mapa); V.capaS = L.layerGroup().addTo(V.mapa); V.capaP = L.layerGroup().addTo(V.mapa); ajustarMapa(); setTimeout(() => V && V.mapa && V.mapa.invalidateSize(), 150); }
    catch (e) { console.error(e); $('#vt-mapa', bg).innerHTML = '<div class="map-load error">No se pudo cargar el mapa; igual puedes anotar las mediciones.</div>'; }
    pintarSector();
  }
  function ajustarMapa() {
    if (!V || !V.mapa) return; const L = root.L, s = A.P.sectores.find(x => x.id === V.sid); V.capaS.clearLayers(); if (!s || !s.geom) return;
    L.geoJSON({ type: 'Feature', geometry: s.geom }, { style: { color: '#FFD166', weight: 2.5, fill: false }, interactive: false }).addTo(V.capaS);
    const g = Geo.bboxGeoms([s.geom]); try { V.mapa.fitBounds([[g[1], g[0]], [g[3], g[2]]], { padding: [12, 12], animate: false }); } catch (e) { /* mapa sin tamaño aún */ }
  }
  A.visitaTerreno = { abrir, cerrar };

  /* ---- accesos: Inicio (botón en la cabecera) y panel del sector ---- */
  const vi = A.vistas.inicio;
  if (vi && !vi._vt224) {
    vi._vt224 = true; const r0 = vi.render;
    vi.render = function (el) {
      const out = r0.apply(this, arguments);
      try { if (A.P.sectores.length) { const acc = el.querySelector('.hero-acc'); if (acc && !acc.querySelector('[data-vt-abrir]')) { acc.insertAdjacentHTML('beforeend', `<button class="btn" data-vt-abrir type="button">${ico('pin')} Visita a terreno</button>`); acc.querySelector('[data-vt-abrir]').onclick = () => abrir(); } } } catch (e) { console.error('visita a terreno', e); }
      return out;
    };
  }
  const as0 = A.abrirSector;
  if (as0 && !as0._vt224) {
    A.abrirSector = function (sid) {
      const r = as0.apply(this, arguments);
      try { const h = document.querySelector('#sp-bg .sp-h'); if (h && !h.querySelector('[data-sp-vt]')) { const x = h.querySelector('[data-sp-x]'); const b = document.createElement('button'); b.className = 'icon-btn'; b.setAttribute('data-sp-vt', ''); b.title = 'Visita a terreno'; b.setAttribute('aria-label', 'Visita a terreno'); b.innerHTML = ico('pin'); b.onclick = () => abrir(sid); h.insertBefore(b, x); } } catch (e) { console.error('visita en el panel', e); }
      return r;
    };
    A.abrirSector._vt224 = true;
  }
})(typeof window !== 'undefined' ? window : globalThis);
