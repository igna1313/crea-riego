/* Water Budget · v2.20 · Editar y eliminar siempre disponible.
 * Núcleo común: confirmar antes de eliminar, «Deshacer» por unos segundos (foto del proyecto antes de borrar), limpieza de los datos derivados
 * (series, mapas, zonas, puntos de muestreo) y las acciones de sectores: editar datos, editar polígono, eliminar y menú con clic derecho.
 * Las demás vistas (CEM, referencias, muestreo, satélite, sondas, brotes, histórico, clima) llaman a A.eliminar220 / A.ed desde sus propias tarjetas. */
(function (root) {
  'use strict';
  const A = root.APP, Geo = root.Geo, E = root.Engine, S = root.Estado;
  const { $, $$, esc, n0, ico, toast, modal } = A;
  const SEG = 9000; // tiempo que dura el aviso con «Deshacer»

  /* ---------- Foto del proyecto y «Deshacer» ---------- */
  const clonar = o => { try { return root.structuredClone(o); } catch (e) { return JSON.parse(JSON.stringify(o)); } };
  A.instantanea = () => clonar(A.P);
  /** Vuelve el proyecto al estado de la foto (claves nuevas se quitan; las demás se reponen) */
  A.restaurarP = function (snap) {
    const P = A.P, s = clonar(snap), ext = P._ext; // el índice de piezas guardadas (_ext) no se deshace: describe lo que ya está en la nube
    Object.keys(P).forEach(k => { if (!(k in s)) delete P[k]; });
    Object.assign(P, s); if (ext !== undefined) P._ext = ext; else delete P._ext;
    A.temp.zt = {}; A.temp.firmaZonas = null; A.temp.vc = null; A.temp.agrRes = null;
  };
  /** Aviso con un botón de acción (por defecto «Deshacer»); se cierra solo a los 9 s */
  function toastAccion(msg, fn, txt) {
    const cont = $('#toasts'); if (!cont) return;
    const t = document.createElement('div'); t.className = 'toast toast-acc'; t.setAttribute('role', 'status');
    t.innerHTML = `<span></span><button type="button" class="btn sm" data-toast-acc>${esc(txt || 'Deshacer')}</button>`;
    t.firstChild.textContent = msg; cont.appendChild(t);
    const quitar = () => { t.classList.add('out'); setTimeout(() => t.remove(), 500); };
    const tm = setTimeout(quitar, SEG);
    t.querySelector('button').onclick = async () => { clearTimeout(tm); t.remove(); try { await fn(); } catch (e) { console.error(e); toast('No se pudo deshacer: ' + e.message, 'error'); } };
  }
  A.toastAccion = toastAccion;
  const rerender = () => { const v = A.vistas[A.vista], el = $('#view'); if (v && el) { try { v.render(el); A.enlazar(el); } catch (e) { console.error(e); } } };
  A.rerender220 = rerender;
  /**
   * Elimina algo con confirmación y «Deshacer».
   * o = {texto (HTML de la pregunta), txt (botón), msg (aviso al terminar), bit (línea de bitácora), zona, hacer (fn), render (fn, por defecto vuelve a dibujar la vista), alDeshacer (fn)}
   * Devuelve true si se eliminó.
   */
  A.eliminar220 = async function (o) {
    if (!await A.confirmar(o.texto, o.txt || 'Eliminar')) return false;
    if (A.asegurar) { try { await A.asegurar(); } catch (e) { A.toast('No se pudieron cargar todos los datos de la finca: ' + e.message, 'error'); return false; } } // «Deshacer» necesita la finca completa
    const snap = A.instantanea(), draw = o.render || rerender;
    await o.hacer();
    if (o.bit && A.bitacora) A.bitacora(o.zona || 'datos', o.bit);
    A.cambio(); draw();
    toastAccion(o.msg || 'Eliminado', async () => {
      A.restaurarP(snap); if (o.alDeshacer) await o.alDeshacer();
      if (A.bitacora && o.bit) A.bitacora(o.zona || 'datos', 'Deshizo: ' + o.bit);
      A.cambio(); draw(); toast('Se restauró lo eliminado');
    });
    return true;
  };

  /* ---------- Sectores: limpiar lo derivado ---------- */
  /** Quita de los mapas satelitales guardados los píxeles de un sector (y los arreglos paralelos de índices y grupos) */
  function quitarPixelesSector(id) {
    const P = A.P; let tocados = 0;
    Object.values(P.ndvi.mapas || {}).forEach(m => {
      const si = (m.sids || []).indexOf(id); if (si < 0) return;
      const keep = []; m.pix.forEach((p, i) => { if (p[4] !== si) keep.push(i); });
      if (keep.length === m.pix.length) return;
      m.pix = keep.map(i => m.pix[i]);
      ['ind', 'gr'].forEach(c => { if (m[c]) Object.keys(m[c]).forEach(k => { if (Array.isArray(m[c][k])) m[c][k] = keep.map(i => m[c][k][i]); }); });
      if (m.grSuave) m.grSuave = {};
      tocados++;
    });
    return tocados;
  }
  /** Limpia todo lo que dependía del sector: series, mapas, zonas de temporada, CEM por sector, puntos de muestreo y sondas */
  A.limpiarSector = function (id) {
    const P = A.P;
    if (P.ndvi) { if (P.ndvi.porSector) delete P.ndvi.porSector[id]; if (P.ndvi.zonasTemporada) delete P.ndvi.zonasTemporada[id]; }
    const mapasTocados = quitarPixelesSector(id);
    if (P.cem) { if (P.cem.porSector) delete P.cem.porSector[id]; }
    if (A.sueloObsoleto) A.sueloObsoleto(); // la grilla de 10 m y las zonas por píxel se rehacen con los sectores que quedan
    if (P.muestreo) delete P.muestreo[id];
    (P.sondas || []).forEach(s => { if (s.sectorId === id) s.sectorId = ''; });
    if (P.agrupSecUso && !P.sectores.some(s => s.grupoRiego)) delete P.agrupSecUso;
    P.zonas = null; A.temp.zt = {}; A.temp.firmaZonas = null;
    if (mapasTocados && A.reagrupar) { try { A.reagrupar(); } catch (e) { console.warn('reagrupar', e); } }
  };
  const refrescarSectores = () => { if (A.refrescarListaSectores && $('#sec-lista')) A.refrescarListaSectores(); };
  /** Elimina un sector (confirmación + Deshacer). o.yaQuitadoDelMapa: vino de la herramienta de borrar del mapa; si se cancela se vuelve a dibujar */
  A.borrarSector = async function (id, o) {
    o = o || {}; const P = A.P, s = P.sectores.find(x => x.id === id); if (!s) return false;
    const ok = await A.eliminar220({
      texto: `¿Eliminar el sector <b>${esc(s.nombre)}</b>?<br><small>Se borran también sus series y mapas satelitales, sus zonas, su CEM por sector y sus puntos de muestreo. Podrás deshacerlo unos segundos.</small>`,
      msg: `Sector «${s.nombre}» eliminado`, bit: `Eliminó el sector «${s.nombre}»`, zona: 'sectores',
      hacer: () => { P.sectores = P.sectores.filter(x => x.id !== id); A.limpiarSector(id); if (Geo.map) Geo.dibujarSectores(P.sectores); },
      render: () => { if (Geo.map) Geo.dibujarSectores(A.P.sectores); if ($('#sec-lista')) refrescarSectores(); else if (['sectores', 'suelo', 'satelite', 'agrupar', 'vigorcem', 'inicio'].includes(A.vista)) rerender(); },
      alDeshacer: () => { if (Geo.map) Geo.dibujarSectores(A.P.sectores); }
    });
    if (!ok && o.yaQuitadoDelMapa && Geo.map) Geo.dibujarSectores(P.sectores);
    return ok;
  };

  /* ---------- Sectores: editar datos y polígono ---------- */
  A.editarSectorDatos = async function (id) {
    const P = A.P, s = P.sectores.find(x => x.id === id); if (!s) return;
    const t = A.temp.edSec = { nombre: s.nombre, variedad: s.variedad || 'Chardonnay', prioridad: +s.prioridad || 2, areaHa: +s.areaHa || 0, recalcular: false };
    const v = await modal({
      titulo: `Editar sector · ${esc(s.nombre)}`,
      html: `<div class="fgrid">${A.fld('Nombre del sector', 'nombre', { type: 'text', obj: t })}${A.fld('Variedad', 'variedad', { options: S.VARIEDADES, obj: t })}${A.fld('Prioridad de riego', 'prioridad', { options: [[1, 'Alta'], [2, 'Media'], [3, 'Baja']], numSel: true, obj: t })}${A.fld('Superficie (ha)', 'areaHa', { obj: t, step: 0.01 })}</div>
        ${s.geom ? A.fld('Calcular la superficie desde el polígono', 'recalcular', { type: 'checkbox', obj: t }) : '<p class="muted small">Este sector no tiene polígono: la superficie es la que escribas.</p>'}
        <p class="muted small">El marco de plantación, los goteros y el método de Kc se editan en «Sectores de riego». Para mover los vértices usa «Editar polígono».</p>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Guardar cambios', v: 'ok', cls: 'primary' }], onOpen: w => A.enlazar(w, t, () => { })
    });
    if (v !== 'ok') return;
    const nom = String(t.nombre || '').trim().slice(0, 60); if (!nom) return toast('El sector necesita un nombre', 'error');
    const antes = s.nombre; s.nombre = nom; s.variedad = t.variedad; s.prioridad = +t.prioridad || 2;
    if (t.recalcular && s.geom) { s.areaHa = +Geo.areaHa(s.geom).toFixed(3); s.areaManual = false; } else if (isFinite(+t.areaHa) && +t.areaHa >= 0 && +t.areaHa !== +s.areaHa) { s.areaHa = +t.areaHa; s.areaManual = true; }
    if (A.bitacora) A.bitacora('sectores', `Editó los datos del sector «${antes}»${antes !== nom ? ` (ahora «${nom}»)` : ''}`);
    if (Geo.map) Geo.dibujarSectores(P.sectores);
    A.cambio(); refrescarSectores(); if (['sectores', 'suelo', 'satelite', 'agrupar', 'vigorcem'].includes(A.vista)) rerender(); toast('Sector actualizado');
  };
  const esperarMapa = async () => { for (let i = 0; i < 60; i++) { if (Geo.map && $('#map-holder .leaflet-container') && Geo.capa('sectores') && Geo.capa('sectores').getLayers().length) return true; await new Promise(r => setTimeout(r, 150)); } return false; };
  /** Activa la edición de vértices de un solo sector en el mapa (muestra una barra para terminar) */
  A.editarSectorGeom = async function (id) {
    const s = A.P.sectores.find(x => x.id === id); if (!s) return;
    if (!s.geom) return toast('Este sector aún no tiene polígono: dibújalo con ⬠ o ▭ en el mapa.', 'error');
    if (A.cerrarSector) A.cerrarSector();
    if (A.vista !== 'campo') A.ir('campo');
    if (!await esperarMapa()) return toast('No se pudo abrir el mapa', 'error');
    const n = Geo.editarSector(id); if (!n) return toast('No se encontró el polígono en el mapa', 'error');
    const bb = Geo.bboxGeoms([s.geom]); Geo.map.fitBounds([[bb[1], bb[0]], [bb[3], bb[2]]], { padding: [60, 60] });
    quitarBarraEdicion();
    const barra = document.createElement('div'); barra.id = 'barra-edicion'; barra.className = 'barra-edicion';
    barra.innerHTML = `<span>Editando el polígono de <b>${esc(s.nombre)}</b>: arrastra los vértices (los puntos intermedios agregan vértices).</span><button class="btn sm primary" type="button">Terminar edición</button>`;
    const h = $('#map-holder'); (h && h.parentNode ? h.parentNode : document.body).insertBefore(barra, h || null);
    barra.querySelector('button').onclick = () => { Geo.terminarEdicion(); quitarBarraEdicion(); toast('Polígono guardado'); };
  };
  function quitarBarraEdicion() { const b = $('#barra-edicion'); if (b) b.remove(); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#barra-edicion') && !document.querySelector('.modal-bg')) { Geo.terminarEdicion(); quitarBarraEdicion(); } });

  /* ---------- Menú del sector (clic derecho en el mapa) ---------- */
  function cerrarMenu() { const m = $('#menu-sector'); if (m) m.remove(); document.removeEventListener('click', cerrarMenu, true); document.removeEventListener('keydown', teclaMenu, true); }
  function teclaMenu(e) { if (e.key === 'Escape') cerrarMenu(); }
  A.menuSector = function (id, ev) {
    const s = A.P && A.P.sectores.find(x => x.id === id); if (!s) return;
    cerrarMenu();
    const m = document.createElement('div'); m.id = 'menu-sector'; m.className = 'menu-sector'; m.setAttribute('role', 'menu');
    m.innerHTML = `<div class="ms-t">${esc(s.nombre)}</div><button type="button" role="menuitem" data-ms="abrir">Abrir panel del sector</button><button type="button" role="menuitem" data-ms="datos">Editar datos…</button><button type="button" role="menuitem" data-ms="geom">Editar polígono</button><button type="button" role="menuitem" data-ms="del" class="peligro">Eliminar sector…</button>`;
    const oe = (ev && ev.originalEvent) || ev || {}; const x = oe.clientX != null ? oe.clientX : 200, y = oe.clientY != null ? oe.clientY : 200;
    document.body.appendChild(m);
    m.style.left = Math.max(6, Math.min(x, innerWidth - m.offsetWidth - 6)) + 'px'; m.style.top = Math.max(6, Math.min(y, innerHeight - m.offsetHeight - 6)) + 'px';
    m.onclick = e => { const b = e.target.closest('[data-ms]'); if (!b) return; e.stopPropagation(); const k = b.dataset.ms; cerrarMenu(); if (k === 'abrir') A.abrirSector && A.abrirSector(id); else if (k === 'datos') A.editarSectorDatos(id); else if (k === 'geom') A.editarSectorGeom(id); else A.borrarSector(id); };
    setTimeout(() => { document.addEventListener('click', cerrarMenu, true); document.addEventListener('keydown', teclaMenu, true); }, 0);
  };
  A.cerrarMenuSector = cerrarMenu;

  /** Al eliminar una capa de CEM: quita las zonas por píxel que la usaban y los conjuntos de puntos de muestreo hechos con ella */
  A.limpiarDerivadosCapa = function (c) {
    const P = A.P; if (P.zonasPix && (P.zonasPix.sel || []).includes('c:' + c.id)) P.zonasPix = null;
    Object.keys(P.muestreo || {}).forEach(sid => { P.muestreo[sid] = (P.muestreo[sid] || []).filter(set => !((set.fuente === 'cem' || set.fuente === 'vigorcem') && String(set.etiqueta || '').includes(c.nombre))); if (!P.muestreo[sid].length) delete P.muestreo[sid]; });
    A.temp.vc = null; if (A.pintarPuntosMapa && Geo.map) A.pintarPuntosMapa();
  };
  /* ---------- Utilidades para tablas de edición pequeñas ---------- */
  /** Modal de campos de texto/número. campos = [{k, label, type, val, step}]; devuelve {k: valor} o null */
  A.pedirCampos = async function (titulo, campos, intro) {
    const r = {};
    const v = await modal({
      titulo, html: `${intro ? `<p class="muted small">${intro}</p>` : ''}<div class="fgrid">${campos.map(c => `<label class="fld"><span>${esc(c.label)}</span>${c.options ? `<select data-ped="${c.k}">${c.options.map(([a, b]) => `<option value="${esc(a)}" ${String(a) === String(c.val) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : `<input data-ped="${c.k}" type="${c.type || 'text'}" ${c.step ? `step="${c.step}"` : ''} ${c.min != null ? `min="${c.min}"` : ''} maxlength="${c.max || 80}" value="${esc(c.val ?? '')}">`}</label>`).join('')}</div>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Guardar', v: 'ok', cls: 'primary' }],
      validar: (x, w) => { campos.forEach(c => { r[c.k] = w.querySelector(`[data-ped="${c.k}"]`).value; }); }
    });
    return v === 'ok' ? r : null;
  };

  /* ====================================================================
     Imágenes calculadas (mapas y series satelitales): editar (excluir / usar) y eliminar una fecha
     ==================================================================== */
  const fechasSat = () => { const reg = (A.P.ndvi && A.P.ndvi.porSector) || {}; return [...new Set(Object.values(reg).flatMap(r => (r.serie || []).map(x => x.fecha)))].sort().reverse(); };
  A.cardFechasCalc = function () {
    const P = A.P, reg = P.ndvi.porSector || {}, fs = fechasSat(); if (!fs.length) return '';
    const filas = fs.map(f => {
      const ents = P.sectores.map(s => ((reg[s.id] || {}).serie || []).find(x => x.fecha === f)).filter(Boolean), nub = ents.filter(x => x.nubesPct != null).map(x => x.nubesPct), excl = ents.length && ents.every(x => x.nubosa);
      return `<tr data-fsat="${esc(f)}"><td><b>${esc(f)}</b></td><td>${ents.length}</td><td>${P.ndvi.mapas && P.ndvi.mapas[f] ? 'Sí' : '<span class="muted">Solo la serie</span>'}</td><td>${nub.length ? n0(E.mean(nub), 0) + ' %' : '–'}</td><td>${excl ? '<span class="chip sol sm">Excluida (nublada)</span>' : '<span class="chip verde sm">En uso</span>'}</td><td><span class="ed-acc"><button class="icon-btn" data-fed="${esc(f)}" title="Editar: usar o excluir esta fecha" aria-label="Editar la imagen del ${esc(f)}">${ico('editar')}</button><button class="icon-btn" data-fdel="${esc(f)}" title="Eliminar esta fecha" aria-label="Eliminar la imagen del ${esc(f)}">${ico('basura')}</button></span></td></tr>`;
    }).join('');
    return A.card('Imágenes calculadas · editar o eliminar', `<p class="muted small">Cada fecha tiene la serie de índices de los sectores y, en las 4 más recientes, el mapa por píxel. «Excluir» saca la fecha de los gráficos, el Kc←NDVI y los grupos (como si estuviera nublada) sin borrarla; «Eliminar» la quita junto con su mapa y las zonas que dependen de ella.</p><div class="tabla-wrap"><table class="tbl compacta" id="tab-fechas-sat"><thead><tr><th>Fecha</th><th>Sectores</th><th>Mapa por píxel</th><th>Nubes (media)</th><th>Estado</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>`, { id: 'card-fechas-sat' });
  };
  A.enlazarFechasCalc = function (raiz, redibujar) {
    const P = A.P;
    $$('[data-fed]', raiz).forEach(b => b.onclick = async () => {
      const f = b.dataset.fed, reg = P.ndvi.porSector || {}, ents = P.sectores.map(s => ((reg[s.id] || {}).serie || []).find(x => x.fecha === f)).filter(Boolean), excl = ents.length && ents.every(x => x.nubosa);
      const r = await A.pedirCampos(`Editar la imagen del ${f}`, [{ k: 'uso', label: 'Uso de esta fecha', val: excl ? '1' : '0', options: [['0', 'Usar (despejada)'], ['1', 'Excluir (tratar como nublada)']] }], 'Excluir no borra datos: la fecha deja de contar en los gráficos de vigor, el Kc←NDVI y los grupos de sectores.');
      if (!r) return; const ex = r.uso === '1'; ents.forEach(x => { x.nubosa = ex; }); if (A.bitacora) A.bitacora('satelite', `${ex ? 'Excluyó' : 'Volvió a usar'} la imagen del ${f}`);
      A.temp.zt = {}; A.temp.vc = null; A.cambio(); redibujar(); toast(ex ? 'Fecha excluida' : 'Fecha en uso');
    });
    $$('[data-fdel]', raiz).forEach(b => b.onclick = () => {
      const f = b.dataset.fdel;
      A.eliminar220({ texto: `¿Eliminar la imagen calculada del <b>${esc(f)}</b>?<br><small>Se borran su serie en todos los sectores, su mapa por píxel y las zonas de temporada o los puntos de muestreo que dependían de esa fecha. Podrás deshacerlo unos segundos.</small>`, msg: `Imagen del ${f} eliminada`, bit: `Eliminó la imagen calculada del ${f}`, zona: 'satelite',
        hacer: () => {
          Object.values(P.ndvi.porSector || {}).forEach(r => { r.serie = (r.serie || []).filter(x => x.fecha !== f); });
          if (P.ndvi.mapas) delete P.ndvi.mapas[f];
          Object.keys(P.ndvi.zonasTemporada || {}).forEach(sid => { if ((P.ndvi.zonasTemporada[sid].fechas || []).includes(f)) delete P.ndvi.zonasTemporada[sid]; });
          Object.keys(P.muestreo || {}).forEach(sid => { P.muestreo[sid] = (P.muestreo[sid] || []).filter(set => !(set.fuente === 'fecha' && set.fecha === f)); if (!P.muestreo[sid].length) delete P.muestreo[sid]; });
          const ks = Object.keys(P.ndvi.mapas || {}).sort(); P.ndvi.ultimaFecha = ks.length ? ks[ks.length - 1] : null;
          if (A.temp.fechaMapa === f) A.temp.fechaMapa = null; if (A.temp.fechaRes === f) A.temp.fechaRes = null;
          A.temp.zt = {}; A.temp.vc = null; P.zonasPix = (P.zonasPix && P.zonasPix.fecha === f) ? null : P.zonasPix;
        }, render: redibujar });
    });
  };

  /* ====================================================================
     Sondas: quitar lecturas de un rango de fechas
     ==================================================================== */
  A.quitarLecturasSonda = async function (i, desde, hasta, redibujar) {
    const P = A.P, s = P.sondas[i]; if (!s) return;
    if (!desde || !hasta || desde > hasta) return toast('Indica un rango de fechas (desde ≤ hasta)', 'error');
    const dia = t => new Date(t).toISOString().slice(0, 10), fuera = (s.lecturas || []).filter(l => { const d = dia(l.t); return d >= desde && d <= hasta; });
    if (!fuera.length) return toast('No hay lecturas en ese rango', 'error');
    if ((s.lecturas.length - fuera.length) < 48) return toast('Quedarían muy pocas lecturas (mínimo 48): elimina la sonda completa si quieres quitar todo', 'error');
    await A.eliminar220({ texto: `¿Quitar <b>${fuera.length.toLocaleString('es-CL')}</b> lecturas de la sonda <b>${esc(s.nombre)}</b> entre ${esc(desde)} y ${esc(hasta)}?<br><small>Se recalculan las líneas sugeridas, el consumo diario y el FI. Podrás deshacerlo unos segundos.</small>`, txt: 'Quitar lecturas', msg: `${fuera.length} lecturas quitadas`, bit: `Quitó ${fuera.length} lecturas de la sonda «${s.nombre}» (${desde} a ${hasta})`, zona: 'sondas',
      hacer: () => { s.lecturas = s.lecturas.filter(l => { const d = dia(l.t); return !(d >= desde && d <= hasta); }); A.procesarSondas(); },
      alDeshacer: () => A.procesarSondas(), render: redibujar });
  };

  /* ====================================================================
     Riegos históricos importados (P.historico): ver, editar y eliminar
     ==================================================================== */
  A.cardRiegosHist = function () {
    const P = A.P, h = P.historico || []; if (!h.length) return '';
    const MAXF = 300, filas = h.slice(0, MAXF).map((r, i) => `<tr><td><input type="date" data-rh="fecha" data-i="${i}" value="${esc(r.fecha)}"></td><td><select data-rh="sectorId" data-i="${i}"><option value="">Toda la finca</option>${P.sectores.map(s => `<option value="${esc(s.id)}" ${s.id === r.sectorId ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></td><td><input type="number" min="0" step="any" data-rh="m3" data-i="${i}" value="${+(+r.m3).toFixed(2)}"></td><td><button class="icon-btn" data-rhdel="${i}" title="Eliminar este riego" aria-label="Eliminar el riego ${i + 1}">${ico('basura')}</button></td></tr>`).join('');
    return A.card('Riegos históricos cargados · editar o eliminar', `<details><summary class="link">Ver, editar o eliminar los ${n0(h.length)} registros</summary><div class="tabla-wrap alto mt"><table class="tbl compacta" id="tab-riegos-hist"><thead><tr><th>Fecha</th><th>Sector</th><th>m³</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>${h.length > MAXF ? `<p class="muted small">Se muestran los primeros ${MAXF}.</p>` : ''}</details><div class="row mt"><button class="btn sm ghost" id="b-rh-todos">${ico('basura')} Quitar todos los registros</button></div>`, { id: 'card-riegos-hist' });
  };
  A.enlazarRiegosHist = function (raiz, redibujar) {
    const P = A.P;
    $$('[data-rh]', raiz).forEach(i => i.onchange = () => { const r = P.historico[+i.dataset.i]; if (!r) return; const k = i.dataset.rh; if (k === 'm3') { const v = E.num(i.value); if (!isFinite(v) || v < 0) { i.value = r.m3; return toast('El volumen debe ser un número ≥ 0', 'error'); } r.m3 = v; } else if (k === 'fecha') { if (!i.value) { i.value = r.fecha; return; } r.fecha = i.value; } else r.sectorId = i.value || null; A.cambio(); redibujar(); });
    $$('[data-rhdel]', raiz).forEach(b => b.onclick = () => { const i = +b.dataset.rhdel, r = P.historico[i]; if (!r) return; A.eliminar220({ texto: `¿Eliminar el riego histórico del <b>${esc(r.fecha)}</b> (${n0(r.m3, 1)} m³)?`, msg: 'Riego histórico eliminado', bit: `Eliminó un riego histórico del ${r.fecha}`, zona: 'historico', hacer: () => { P.historico.splice(i, 1); }, render: redibujar }); });
    const t = $('#b-rh-todos', raiz); if (t) t.onclick = () => A.eliminar220({ texto: `¿Quitar los <b>${n0(P.historico.length)}</b> registros de riego histórico?`, txt: 'Quitar todos', msg: 'Riegos históricos quitados', bit: 'Quitó todos los riegos históricos importados', zona: 'historico', hacer: () => { P.historico = []; }, render: redibujar });
  };

  /* ====================================================================
     Clima propio: editar un día, quitar un rango, desconectar la estación
     ==================================================================== */
  const CAMPOS_CLIMA = [['tmax', 'T máx (°C)'], ['tmin', 'T mín (°C)'], ['hr', 'HR (%)'], ['rs', 'Radiación (MJ/m²/d)'], ['u2', 'Viento a 2 m (m/s)'], ['pp', 'Lluvia (mm)'], ['eto', 'ETo (mm/d)']];
  A.cardClimaGestion = function () {
    const P = A.P, dias = (P.clima && P.clima.dias) || [], c = P.clima || {};
    const ini = dias.length ? dias[0].fecha : '', fin = dias.length ? dias[dias.length - 1].fecha : '';
    if (!dias.length && !c.estacionAuto) return '';
    return A.card('Datos de clima cargados · editar o eliminar', `<p class="muted small">${dias.length ? `${n0(dias.length)} días (${esc(ini)} a ${esc(fin)})${c.fuente ? ' · ' + esc(c.fuente) : ''}.` : 'Sin días cargados.'} ${c.estacionAuto ? `Estación conectada: <b>${esc(c.estacionNombre || c.estacionAuto)}</b>.` : ''}</p>
      ${dias.length ? `<div class="row wrap pc-fila"><label class="fld inline"><span>Editar el día</span><input type="date" id="cl-ed-f" min="${esc(ini)}" max="${esc(fin)}" value="${esc(fin)}"></label><button class="btn sm" id="b-cl-ed">${ico('editar')} Editar día…</button>
        <label class="fld inline"><span>Quitar desde</span><input type="date" id="cl-rg-d" value="${esc(ini)}"></label><label class="fld inline"><span>hasta</span><input type="date" id="cl-rg-h" value="${esc(ini)}"></label><button class="btn sm" id="b-cl-rg">${ico('basura')} Quitar rango</button></div>` : ''}
      ${c.estacionAuto ? `<div class="row wrap"><button class="btn sm" id="b-cl-desc">Desconectar la estación (se conservan los días cargados)</button></div>` : ''}`, { id: 'card-clima-gestion' });
  };
  A.enlazarClimaGestion = function (raiz, redibujar) {
    const P = A.P;
    const e = $('#b-cl-ed', raiz); if (e) e.onclick = async () => {
      const f = $('#cl-ed-f', raiz).value, d = (P.clima.dias || []).find(x => x.fecha === f); if (!d) return toast('No hay datos de clima para ese día', 'error');
      const r = await A.pedirCampos(`Editar el clima del ${f}`, CAMPOS_CLIMA.map(([k, t]) => ({ k, label: t, type: 'number', step: 'any', val: d[k] != null ? d[k] : '' })), 'Deja vacío un campo para quitar ese dato del día (se recalcula la ETo si falta).');
      if (!r) return; const nuevo = { fecha: f };
      for (const [k, t] of CAMPOS_CLIMA) { const v = String(r[k]).trim() === '' ? null : E.num(r[k]); if (v != null && !isFinite(v)) return toast(`«${t}» no es un número`, 'error'); if (v != null) nuevo[k] = v; }
      if (nuevo.tmed == null && d.tmed != null && nuevo.tmax != null && nuevo.tmin != null) nuevo.tmed = +((nuevo.tmax + nuevo.tmin) / 2).toFixed(2); else if (nuevo.tmax != null && nuevo.tmin != null) nuevo.tmed = +((nuevo.tmax + nuevo.tmin) / 2).toFixed(2);
      if (d.pron) nuevo.pron = d.pron;
      P.clima.dias[P.clima.dias.indexOf(d)] = nuevo; if (A.bitacora) A.bitacora('clima', `Editó el clima del ${f}`); A.procesarSondas && A.procesarSondas(); A.cambio(); redibujar(); toast('Día actualizado');
    };
    const q = $('#b-cl-rg', raiz); if (q) q.onclick = () => {
      const d = $('#cl-rg-d', raiz).value, h = $('#cl-rg-h', raiz).value; if (!d || !h || d > h) return toast('Indica un rango (desde ≤ hasta)', 'error');
      const n = P.clima.dias.filter(x => x.fecha >= d && x.fecha <= h).length; if (!n) return toast('No hay días de clima en ese rango', 'error');
      A.eliminar220({ texto: `¿Quitar <b>${n}</b> días de clima entre ${esc(d)} y ${esc(h)}?<br><small>Esos días se vuelven a estimar con el clima promedio hasta que cargues datos reales. Podrás deshacerlo unos segundos.</small>`, txt: 'Quitar días', msg: `${n} días de clima quitados`, bit: `Quitó ${n} días de clima (${d} a ${h})`, zona: 'clima', hacer: () => { P.clima.dias = P.clima.dias.filter(x => !(x.fecha >= d && x.fecha <= h)); A.procesarSondas && A.procesarSondas(); }, alDeshacer: () => A.procesarSondas && A.procesarSondas(), render: redibujar });
    };
    const x = $('#b-cl-desc', raiz); if (x) x.onclick = () => A.eliminar220({ texto: `¿Desconectar la estación <b>${esc(P.clima.estacionNombre || P.clima.estacionAuto)}</b>?<br><small>Dejará de actualizarse sola; los días ya cargados se conservan.</small>`, txt: 'Desconectar', msg: 'Estación desconectada', bit: 'Desconectó la estación de clima', zona: 'clima', hacer: () => { ['estacionAuto', 'estacionNombre', 'estacionActualizada', 'estacionManual'].forEach(k => { delete P.clima[k]; }); A.temp.horaCache = {}; }, render: redibujar });
  };
  A.ed = { toastAccion, clonar };
})(window);

/* Los enlaces «Agrupar…» y «Combinar con vigor/CEM» también deben estar cuando Suelo / Satélite se redibujan solos (p. ej. al terminar de construir la grilla). */
(function () { const A = window.APP; ['suelo', 'satelite'].forEach(v => { const V = A.vistas[v]; if (!V || V._enl220) return; const r = V.render; V.render = function (el) { const x = r.apply(this, arguments); try { A.enlacesMapa(el || document.getElementById('view')); } catch (e) { } return x; }; V._enl220 = true; }); })();
