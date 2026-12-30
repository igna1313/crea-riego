/* Water Budget · Núcleo de la aplicación */
(function (root) {
  'use strict';
  const E = root.Engine, S = root.Estado;
  const A = root.APP = { P: null, R: null, user: null, vista: 'inicio', vistas: {}, temp: {} };

  /* ---------- Utilidades DOM ---------- */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = (v, d) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: d ?? 0, minimumFractionDigits: d && d > 0 ? Math.min(d, 1) : 0 });
  const hm = h => { if (!isFinite(h) || h <= 0) return '–'; const t = Math.round(h * 60); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  Object.assign(A, { $, $$, esc, n0, hm });

  const ICON = {
    inicio: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    campo: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
    sectores: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    satelite: 'M13 7l4-4 4 4-4 4zM3 17l4-4 4 4-4 4zM8 12l4-4 4 4-4 4zM15 15a3 3 0 0 1-3 3M18.5 15a6.5 6.5 0 0 1-6.5 6.5',
    suelo: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 4.5 9-4.5',
    clima: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z',
    sondas: 'M12 2v13M8 5h8M8.5 8.5h7M9.5 12h5M12 15l-3.5 7h7z',
    agua: 'M12 2.8c4.2 5 6.4 8.4 6.4 11.4a6.4 6.4 0 0 1-12.8 0c0-3 2.2-6.4 6.4-11.4z',
    demanda: 'M5 20c0-9.5 6-15 15-15 0 9.5-5.5 15-15 15zM5 20l8-8',
    programa: 'M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5M8 14h3M13 14h3M8 17h3',
    balance: 'M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0zM8 21h8',
    historico: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3.5 2',
    ayuda: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v16H6.5A1.5 1.5 0 0 0 5 20.5zM5 4.5v16M9 7h6',
    perfil: 'M12 12a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zM4 21a8 8 0 0 1 16 0',
    cuaderno: 'M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 7h6M8 11h6M8 15h4M4 17.5A2 2 0 0 1 6 16h12',
    bitacora: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    admin: 'M12 3l7 3v5.5c0 4.3-3 8-7 9.5-4-1.5-7-5.2-7-9.5V6zM9 12l2 2 4-4',
    agrupar: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 15h5v5h-5z',
    llave: 'M14.5 3.5a5 5 0 1 1-4.3 7.6L3 18.3V21h2.7l.8-.8v-2h2v-2h2l1.1-1.1A5 5 0 0 1 14.5 3.5zM16 7.5h.01',
    mas: 'M12 5v14M5 12h14', subir: 'M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3', bajar: 'M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
    basura: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', editar: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4', lupa: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8', menu: 'M4 7h16M4 12h16M4 17h16', ok: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', pin: 'M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', foco: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3'
  };
  const ico = (k, cls) => `<svg class="ico ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[k] || ''}"/></svg>`;
  A.ico = ico;

  const NAV = [
    { g: 'Resumen', items: [['inicio', 'Inicio']] },
    { g: 'Mi campo', items: [['mapa', 'Mapa del campo', 'campo'], ['sectores', 'Sectores de riego'], ['agrupar', 'Agrupar sectores']] },
    { g: 'Datos', items: [['clima', 'Clima y ETo'], ['sondas', 'Sondas de humedad']] },
    { g: 'Agua', items: [['agua', 'Agua disponible'], ['demanda', 'Demanda'], ['metodos', 'Métodos y parámetros', 'ayuda'], ['programa', 'Programa de riego'], ['balance', 'Balance y recomendaciones'], ['historico', 'Comparar con histórico']] },
    { g: 'Registro', items: [['cuaderno', 'Cuaderno de campo'], ['bitacora', 'Bitácora de cambios']] },
    { g: 'Ayuda', items: [['ayuda', 'Fórmulas y glosario'], ['perfil', 'Mi cuenta y fincas']] }
  ];

  /* ---------- Avisos y modales ---------- */
  function toast(msg, tipo) {
    const t = document.createElement('div'); t.className = 'toast ' + (tipo || ''); t.textContent = String(msg ?? '');
    $('#toasts').appendChild(t); setTimeout(() => t.classList.add('out'), tipo === 'error' ? 6500 : 3200); setTimeout(() => t.remove(), tipo === 'error' ? 7000 : 3700);
  }
  function modal(o) {
    return new Promise(res => {
      const w = document.createElement('div'); w.className = 'modal-bg';
      w.innerHTML = `<div class="modal ${o.ancho ? 'ancho' : ''}" role="dialog"><div class="modal-h"><h3>${o.titulo || ''}</h3><button class="icon-btn" data-v="__x">${ico('x')}</button></div><div class="modal-b">${o.html || ''}</div><div class="modal-f">${(o.botones || [{ txt: 'Cerrar', v: null }]).map(b => `<button class="btn ${b.cls || ''}" data-v="${b.v}">${b.txt}</button>`).join('')}</div></div>`;
      document.body.appendChild(w);
      const close = v => { w.remove(); res(v === '__x' ? null : v); };
      w.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b && b.closest('.modal-h,.modal-f')) { const v = b.dataset.v; if (o.validar && v !== '__x' && v !== 'null' && o.validar(v, w) === false) return; close(v === 'null' ? null : v); } else if (e.target === w && !o.fijo) close(null); });
      if (o.onOpen) o.onOpen(w);
      const f = w.querySelector('input,select'); if (f) setTimeout(() => f.focus(), 30);
      A.temp.modal = w;
    });
  }
  function confirmar(texto, txtOk) { return modal({ titulo: 'Confirmar', html: `<p>${texto}</p>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: txtOk || 'Sí, continuar', v: 'ok', cls: 'danger' }] }).then(v => v === 'ok'); }
  function pedirArchivo(accept, multiple) {
    return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept || ''; i.multiple = !!multiple; i.style.display = 'none'; document.body.appendChild(i); i.onchange = () => { res(multiple ? [...i.files] : i.files[0]); i.remove(); }; i.click(); });
  }
  Object.assign(A, { toast, modal, confirmar, pedirArchivo });

  /** Diálogo para asignar columnas de un archivo a campos. fields: [{k, label, req, regs:[RegExp], multi}] */
  async function mapearColumnas(tabla, fields, titulo, extraHtml, onOpen) {
    const opts = (sel, multi) => (multi ? '' : '<option value="-1">— no usar —</option>') + tabla.headers.map((h, i) => `<option value="${i}" ${(multi ? sel.includes(i) : sel === i) ? 'selected' : ''}>${esc(h)}</option>`).join('');
    const prev = tabla.rows.slice(0, 5);
    const html = `<p class="muted">Archivo <b>${esc(tabla.nombre || '')}</b> · ${tabla.rows.length.toLocaleString('es-CL')} filas. Revisa que cada dato apunte a la columna correcta.</p>
      <div class="map-grid">${fields.map(f => { const g = f.multi ? tabla.headers.map((h, i) => i).filter(i => f.regs.some(r => r.test(tabla.headers[i].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')))) : IO.guess(tabla.headers, f.regs); return `<label class="fld"><span>${f.label}${f.req ? ' *' : ''}</span><select data-k="${f.k}" ${f.multi ? 'multiple size="6"' : ''}>${opts(g, f.multi)}</select>${f.help ? `<small>${f.help}</small>` : ''}</label>`; }).join('')}</div>
      ${extraHtml || ''}
      <div class="tabla-wrap prev"><table class="tbl"><thead><tr>${tabla.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${prev.map(r => `<tr>${tabla.headers.map((_, i) => `<td>${esc(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    let out = null;
    const v = await modal({
      titulo: titulo || 'Asignar columnas', html, ancho: true, onOpen,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Importar', v: 'ok', cls: 'primary' }],
      validar: (val, w) => {
        out = { extra: {} };
        for (const f of fields) { const s = w.querySelector(`[data-k="${f.k}"]`); out[f.k] = f.multi ? [...s.selectedOptions].map(o => +o.value) : +s.value; if (f.req && (f.multi ? !out[f.k].length : out[f.k] < 0)) { toast('Falta indicar: ' + f.label, 'error'); return false; } }
        w.querySelectorAll('[data-x]').forEach(i => out.extra[i.dataset.x] = i.type === 'checkbox' ? i.checked : i.value);
      }
    });
    return v === 'ok' ? out : null;
  }
  A.mapearColumnas = mapearColumnas;

  /* ---------- Acceso a rutas del proyecto ---------- */
  function getP(path, obj) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj || A.P); }
  function setP(path, v, obj) { const ks = path.split('.'); let o = obj || A.P; ks.slice(0, -1).forEach(k => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }); o[ks[ks.length - 1]] = v; }
  A.getP = getP; A.setP = setP;
  function leerInput(i) {
    if (i.type === 'checkbox') return i.checked;
    if (i.type === 'number' || i.dataset.num !== undefined) {
      if (i.value === '') return '';
      let v = E.num(i.value); if (!isFinite(v)) { i.value = ''; return ''; }
      if (i.min !== '' && i.min != null && v < +i.min) v = +i.min;
      if (i.max !== '' && i.max != null && v > +i.max) v = +i.max;
      if (String(v) !== i.value && i.type === 'number') i.value = v;
      return v;
    }
    return i.type === 'text' || i.tagName === 'TEXTAREA' ? i.value.slice(0, 500) : i.value;
  }
  /** Campo de formulario enlazado a una ruta del proyecto */
  function fld(label, path, o) {
    o = o || {};
    const v = getP(path, o.obj);
    const tip = o.help ? `<i class="q" tabindex="0" data-tip="${esc(o.help)}">?</i>` : '';
    const minDef = o.min != null ? o.min : (o.negativo || /\.(lat|lon|b|tb|tsup)$|^(lat|lon)$/.test(path) ? null : 0);
    const attrs = `data-b="${path}" ${minDef != null ? `min="${minDef}"` : ''} ${o.max != null ? `max="${o.max}"` : ''} ${o.step ? `step="${o.step}"` : 'step="any"'} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}`;
    let inp;
    if (o.options) inp = `<select data-b="${path}" ${o.numSel ? 'data-num' : ''}>${o.options.map(op => { const [val, txt] = Array.isArray(op) ? op : [op, op]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(txt)}</option>`; }).join('')}</select>`;
    else if (o.type === 'checkbox') return `<label class="chk"><input type="checkbox" data-b="${path}" ${v ? 'checked' : ''}><span>${label}</span>${tip}</label>`;
    else if (o.stepper) {
      inp = `<input type="number" ${attrs.replace(/step="[^"]*"/, '')} step="${o.step || 1}" data-paso="${o.step || 1}" value="${esc(v ?? '')}">`;
      const pres = o.presets ? `<div class="presets">${o.presets.map(x => `<button type="button" class="pre ${String(x) === String(v) ? 'on' : ''}" data-pre="${x}">${String(x).replace('.', ',')}${o.unitPre ?? (o.unit && o.unit.length <= 3 ? o.unit : '')}</button>`).join('')}</div>` : '';
      return `<label class="fld ${o.cls || ''}"><span>${label}${tip}</span><div class="stepper"><button type="button" class="st" data-st="-1" aria-label="Restar">−</button><div class="inp">${inp}${o.unit ? `<em>${o.unit}</em>` : ''}</div><button type="button" class="st" data-st="1" aria-label="Sumar">+</button></div>${pres}${o.small ? `<small>${o.small}</small>` : ''}</label>`;
    }
    else inp = `<input type="${o.type || 'number'}" ${attrs} value="${esc(v ?? '')}">`;
    return `<label class="fld ${o.cls || ''}"><span>${label}${tip}</span><div class="inp">${inp}${o.unit ? `<em>${o.unit}</em>` : ''}</div>${o.small ? `<small>${o.small}</small>` : ''}</label>`;
  }
  A.fld = fld;
  /** Botonera compacta para tablas */
  A.miniSt = (path, v, paso, ph, min) => `<div class="mini-st"><button type="button" class="st" data-st="-1">−</button><input type="number" min="${min ?? 0}" step="${paso}" data-paso="${paso}" data-b="${path}" value="${esc(v ?? '')}" placeholder="${esc(ph ?? '')}"><button type="button" class="st" data-st="1">+</button></div>`;
  function enlazar(root, obj, onCh) {
    $$('[data-b]', root).forEach(i => {
      if (i._b) return; i._b = true;
      i.addEventListener('change', () => { setP(i.dataset.b, leerInput(i), obj); (onCh || cambio)(i); });
    });
  }
  A.enlazar = enlazar;

  /* ---------- Recalcular y guardar ---------- */
  let tCalc = null, tSave = null;
  function recalc() {
    try { if (A.autoZonas) A.autoZonas(); } catch (e) { console.warn('zonas', e); }
    try { A.R = E.calcular(S.paraMotor(A.P)); A.errorCalc = null; }
    catch (e) { console.error(e); A.errorCalc = e; }
    actualizarCabecera();
    return A.R;
  }
  function cambio() {
    clearTimeout(tCalc);
    tCalc = setTimeout(() => { recalc(); const v = A.vistas[A.vista]; if (v && v.salidas) v.salidas($('#view')); }, 120);
    guardarLuego();
    if (A.revisarUbicacion) A.revisarUbicacion();
    if (A.revisarEstacion) A.revisarEstacion();
    if (A.autoRevisarGeom) A.autoRevisarGeom();
  }
  function guardarLuego() {
    clearTimeout(tSave); setEstadoGuardado('pendiente');
    tSave = setTimeout(guardarYa, Auth.user && Auth.user.nube ? 3000 : 1200); // en la nube se agrupan los cambios (menos escrituras)
  }
  async function guardarYa(op) {
    clearTimeout(tSave);
    if (!A.P) return;
    if (!puedeEditar()) { setEstadoGuardado('lectura'); return; }
    try { if (A.registrarCambios) A.registrarCambios(); await Auth.guardar(A.P, op); setEstadoGuardado('ok'); A.temp.pendienteNube = false; }
    catch (e) {
      if (e.code === 'conflicto') return resolverConflicto(e);
      if (e.code === 'unavailable' || /conexi|network|offline/i.test(e.message)) {
        setEstadoGuardado('local'); if (!A.temp.pendienteNube) { A.temp.pendienteNube = true; toast('Sin conexión: los cambios quedaron en este equipo y se subirán solos al volver internet.'); }
        return;
      }
      console.error(e); setEstadoGuardado('error'); toast('No se pudo guardar: ' + e.message, 'error');
      if (Auth.logError) Auth.logError({ msg: 'Guardar: ' + e.message, stack: e.stack, v: A.VERSION, vista: A.vista });
    }
  }
  window.addEventListener('online', () => { if (A.temp.pendienteNube) guardarYa(); if (A.P && A.esRegador()) Auth.vaciarAnotaciones(A.P.id).catch(() => { }); });
  async function resolverConflicto(e) {
    setEstadoGuardado('error');
    const cuando = e.cuando ? e.cuando.toLocaleString('es-CL') : 'hace poco';
    const v = await modal({ titulo: 'Otra persona modificó esta finca', html: `<p><b>${esc(e.por || 'Otro usuario')}</b> guardó cambios en esta finca (${esc(cuando)}) mientras tú la tenías abierta.</p><p class="muted small">Si recargas, verás su versión y perderás tus últimos cambios. Si guardas la tuya, reemplazará la suya (queda registrado en la bitácora).</p>`, botones: [{ txt: 'Recargar su versión', v: 'recargar', cls: '' }, { txt: 'Guardar la mía', v: 'mia', cls: 'primary' }], fijo: true });
    if (v === 'mia') { A.bitacora && A.bitacora('Finca', `Sobrescribió cambios de ${e.por || 'otro usuario'}`); return guardarYa({ sobrescribir: true }); }
    const N = await Auth.cargar(A.P.id); if (N) await abrirProyecto(N, false);
  }
  function puedeEditar() { return Auth.rol !== 'lector' && Auth.rol !== 'regador'; }
  A.puedeEditar = puedeEditar;
  /** Rol «regador» (F4): ve la finca y su programa, pero solo anota riegos, mediciones y visitas en los sectores que el dueño le asignó */
  A.esRegador = () => Auth.rol === 'regador';
  A.sectoresPermitidos = () => A.esRegador() ? Auth.sectores : (A.P ? A.P.sectores.map(s => s.id) : []);
  A.puedeAnotar = sid => A.esRegador() ? Auth.sectores.includes(sid) : Auth.rol !== 'lector';
  function setEstadoGuardado(s) { const e = $('#save-state'); if (!e) return; e.className = 'save ' + s; e.textContent = { ok: Auth.user && Auth.user.nube ? 'Guardado en la nube' : 'Guardado en este equipo', error: 'Error al guardar', lectura: 'Solo lectura', local: 'Guardado en este equipo · pendiente nube' }[s] || 'Guardando…'; }
  Object.assign(A, { recalc, cambio, guardarLuego, guardarYa });
  A.renderNav = () => renderNav();

  /* ---------- Navegación ---------- */
  /** «Mapa del campo» reúne tres vistas (pestañas): campo = Polígonos, satelite, suelo. La entrada de menú queda activa en cualquiera de ellas. */
  const navActivo = (k, v) => { const entre = v === 'vigorcem' && A.zonasGrupos && A.zonasGrupos.tab === 'entre'; if (k === 'agrupar') return k === v || entre; if (k === 'mapa') return !entre && ['campo', 'satelite', 'suelo', 'vigorcem'].includes(v); return k === v; };
  /* F4: el regador solo ve lo que necesita en terreno */
  const VISTAS_REGADOR = ['inicio', 'mapa', 'campo', 'programa', 'cuaderno', 'ayuda', 'perfil'];
  const permitida = k => !A.esRegador() || VISTAS_REGADOR.includes(k);
  A.vistaPermitida = permitida;
  function renderNav() {
    let grupos = NAV.concat(Auth.esAdmin && Auth.esAdmin() ? [{ g: 'Plataforma', items: [['admin', 'Administración']] }] : []);
    if (A.esRegador()) grupos = grupos.map(g => ({ g: g.g, items: g.items.filter(([k]) => permitida(k)) })).filter(g => g.items.length);
    $('#nav').innerHTML = grupos.map(g => `<div class="nav-g"><div class="nav-gt">${g.g}</div>${g.items.map(([k, t, ic]) => `<a href="#${k}" data-k="${k}" class="${navActivo(k, A.vista) ? 'on' : ''}">${ico(ic || k)}<span>${t}</span></a>`).join('')}</div>`).join('');
  }
  /** Carga diferida por vista (C4): en la versión compilada (dist) algunos módulos salen del paquete inicial y se piden al abrir su vista (CREA_LAZY lo define scripts/build.mjs). Sin compilar no hace nada. */
  const lazyPend = v => { const L = window.CREA_LAZY; return L && L[v] && !L[v].listo ? L[v] : null; };
  function cargarLazy(v) {
    const L = window.CREA_LAZY, urls = lazyPend(v); if (!urls) return null;
    return Promise.all(urls.map(u => IO.loadScript(u))).then(() => { L[v].listo = true; });
  }
  A.cargarLazy = cargarLazy;
  function ir(v) {
    const pedido = v;
    { const pr = cargarLazy(v); if (pr) { $('#view').innerHTML = '<div class="card"><p class="muted" role="status">Cargando la sección…</p></div>'; pr.then(() => ir(pedido), e => { console.error(e); toast('No se pudo cargar esta sección: ' + e.message, 'error'); }); return; } }
    if (v === 'agrupar' && A.zonasGrupos) { A.zonasGrupos.tab = 'entre'; A.zonasGrupos.seg = 'agrupar'; v = 'vigorcem'; } // «Agrupar sectores» es la sub-pestaña «Entre sectores» de Zonas y grupos
    if (v === 'mapa' || v === 'poligonos') v = v === 'mapa' && A.mapaCampo ? A.mapaCampo.ultima() : 'campo'; // alias de la sección unificada
    if (!A.vistas[v] || (A.esRegador() && v !== 'campo' && !permitida(v))) v = 'inicio';
    if (pedido !== v && location.hash.slice(1) === pedido) history.replaceState(null, '', '#' + v);
    const previo = A.vista;
    if (pedido === 'mapa' && v === previo) { if (location.hash.slice(1) === pedido) history.replaceState(null, '', '#' + v); return; } // ya estás en esa pestaña
    if (A.mapaCampo) A.mapaCampo.antes(previo, v);
    A.vista = v;
    $$('#nav a').forEach(a => a.classList.toggle('on', navActivo(a.dataset.k, v)));
    const el = $('#view'); el.innerHTML = ''; el.scrollTop = 0; window.scrollTo(0, 0);
    document.body.classList.remove('nav-open');
    const pintar = () => {
      try { A.vistas[v].render(el); enlazar(el); if (v === 'suelo' || v === 'satelite') A.enlacesMapa(el); }
      catch (e) { console.error(e); el.innerHTML = `<div class="card alerta"><h3>Ocurrió un error al mostrar esta sección</h3><pre>${esc(e.stack || e.message)}</pre></div>`; }
      if (A.mapaCampo) A.mapaCampo.despues(previo, v);
    };
    // carga diferida (v2.26): mapas, series antiguas, lecturas de sondas, fotos y CEM se leen solo cuando la vista los necesita
    const faltan = window.Almacen && A.P ? Almacen.tiposDeVista(v).filter(t => !Auth.estado.cargados.has(t)) : [];
    if (!faltan.length) return pintar();
    el.innerHTML = '<div class="card"><p class="muted" role="status">Cargando los datos de la finca…</p></div>';
    A.asegurar(faltan).then(() => { if (A.vista === v && $('#view') === el) { el.innerHTML = ''; pintar(); } }, e => { console.error(e); if (A.vista === v) el.innerHTML = `<div class="card alerta"><h3>No se pudieron cargar los datos de esta sección</h3><p>${esc(e.message)}</p><button class="btn" id="reint-carga">Reintentar</button></div>`; const b = $('#reint-carga'); if (b) b.onclick = () => ir(v); });
  }
  A.ir = ir;
  function actualizarCabecera() {
    if (!A.P) return;
    $('#hdr-finca').textContent = A.P.finca.nombre || 'Mi viñedo';
    const t = A.P.finca; $('#hdr-temp').textContent = `Temporada ${t.inicio.slice(0, 4)}–${t.fin.slice(2, 4)}`;
    const R = A.R; const chip = $('#hdr-cob');
    if (R && R.dem.total > 0) { const c = R.sim.cobertura; chip.className = 'chip ' + (c >= 0.995 ? 'verde' : c >= 0.85 ? 'sol' : 'coral'); chip.innerHTML = `${ico('agua')} Cobertura ${Math.round(c * 100)}%`; chip.style.display = ''; }
    else chip.style.display = 'none';
    const u = A.user; $('#hdr-user').innerHTML = u ? `${u.foto ? `<img src="${esc(u.foto)}" alt="">` : `<span class="av">${esc((A.P.usuario && A.P.usuario.nombre || u.nombre || '?').slice(0, 1).toUpperCase())}</span>`}<span class="nm">${esc((A.P.usuario && A.P.usuario.nombre) || u.nombre || '')}${u.numero ? `<small class="muted"> · N° ${u.numero}</small>` : ''}</span>${Auth.rol === 'lector' ? '<span class="chip sol sm">Solo lectura</span>' : Auth.rol === 'editor' ? '<span class="chip sm">Editor</span>' : ''}` : '';
  }

  /* ---------- Proyecto ---------- */
  /**
   * Defensa contra datos manipulados (fincas compartidas): ningún texto del proyecto puede traer etiquetas
   * HTML ni comillas dobles, y los identificadores deben ser simples. Se aplica a toda finca que se abre.
   */
  const ID_OK = /^[A-Za-z0-9_-]{1,40}$/;
  function sanear(o, prof) {
    if (prof > 40 || !o || typeof o !== 'object') return;
    const lim = s => /[<>"]/.test(s) ? s.replace(/</g, '‹').replace(/>/g, '›').replace(/"/g, '”') : s;
    if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { const v = o[i]; if (typeof v === 'string') o[i] = lim(v); else if (v && typeof v === 'object') sanear(v, prof + 1); } return; }
    for (const k of Object.keys(o)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype' || /[<>"]/.test(k)) { delete o[k]; continue; }
      const v = o[k]; if (typeof v === 'string') o[k] = lim(v); else if (v && typeof v === 'object') sanear(v, prof + 1);
    }
  }
  function normalizar(P) {
    sanear(P, 0);
    if (!ID_OK.test(String(P.id || ''))) P.id = S.uid();
    const cambio = {};
    (P.sectores || []).forEach(s => { if (s && !ID_OK.test(String(s.id || ''))) { const n = S.uid(); cambio[s.id] = n; s.id = n; } });
    if (P.cem && Array.isArray(P.cem.capas)) P.cem.capas.forEach(c => { if (c && !ID_OK.test(String(c.id || ''))) c.id = 'cem' + S.uid(); });
    if (Array.isArray(P.registros)) P.registros.forEach(r => { if (!r) return; if (!ID_OK.test(String(r.id || ''))) r.id = 'r' + S.uid(); r.sectores = (Array.isArray(r.sectores) ? r.sectores : []).map(x => cambio[x] || x).filter(x => ID_OK.test(String(x))); });
    S.migrarModoFrecuencia(P);   // v2.35: frecuencia de riego por defecto = ETc máxima semanal
    const base = S.proyectoVacio();
    const merge = (a, b) => { Object.keys(b).forEach(k => { if (a[k] === undefined) a[k] = b[k]; else if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]); }); return a; };
    merge(P, base);
    P.sectores = (P.sectores || []).map(s => S.sectorNuevo(s));
    if (A.migrarCEM) A.migrarCEM(P);
    if (P.demanda && !P.demanda.afVariedad) P.demanda.afVariedad = { usar: true };   // v2.48: ecuaciones propias de área foliar por variedad (Chardonnay, Malbec, Pinot Noir) activas por defecto
    if (!P.usuario) P.usuario = { nombre: A.user ? A.user.nombre : '', rol: 'Agricultor', empresa: '' };
    return P;
  }
  async function abrirProyecto(P, guardar) {
    if (!Auth.estado || Auth.estado.fid !== P.id) Auth.nueva(P);
    Auth.adoptar(P);
    A.P = normalizar(P);
    if (E.registrarIndicesUsuario) E.registrarIndicesUsuario(A.P.ndvi && A.P.ndvi.indicesUsuario);   // v2.46: índices propios de esta finca
    document.body.classList.toggle('solo-lectura', !puedeEditar());
    document.body.classList.toggle('rol-regador', A.esRegador());
    procesarSondas();
    recalc();
    A.temp.snapBit = null; A.temp.snapBitId = null; if (A.registrarCambios) A.registrarCambios();
    if (guardar) await guardarYa();
    else if (Auth.estado.migrar) { Auth.estado.migrar = false; guardarLuego(); } // finca en formato antiguo: se separa en piezas sin que el usuario haga nada
    renderNav(); ir(location.hash.slice(1) || 'inicio');
    if (A.actualizarEstacionAuto) A.actualizarEstacionAuto();
    if (A.autoIniciar) A.autoIniciar();
    if (A.migrarMuestreoAuto) A.migrarMuestreoAuto().catch(e => console.warn('Migración de puntos de muestreo:', e && e.message));
  }
  A.abrirProyecto = abrirProyecto; A.normalizar = normalizar; A.sanear = sanear;
  Auth.estado.limpiar = v => { if (v && typeof v === 'object') sanear(v, 0); return v; };
  /** Carga (si falta) lo pesado de la finca que necesita una vista o una función: tipos = mapas, series, sondas, fotos, cem; sin argumentos, todo. */
  A.asegurar = async function (tipos) {
    const P = A.P; if (!P || Auth.cargadosTodos(tipos)) return false;
    const n = await Auth.asegurar(P, tipos);
    if (n && A.P === P) { A.temp.snapBit = null; if (A.migrarCEM) A.migrarCEM(P); }
    return n;
  };

  /** Procesa lecturas de sondas → consumo diario, líneas de gestión y FI mensual */
  function procesarSondas() {
    const P = A.P; if (!P.sondas || !P.sondas.length) return;
    P.sondas.forEach(s => {
      if (!s.lecturas || !s.lecturas.length) return;
      const pr = E.procesarSonda(s.lecturas, s.opciones);
      // ETo del día: dato real si existe; si no, promedio histórico del mismo día del año
      const clim = new Map(E.serieTemporada(P.clima.dias, pr.desde, pr.hasta, +P.finca.lat, +P.finca.elev).map(d => [d.fecha, d]));
      s.etoRespaldo = [...clim.values()].filter(d => !d.origen.startsWith('real')).length;
      s.diario = pr.dias; s.desde = pr.desde; s.hasta = pr.hasta; s.nLecturas = pr.nLecturas;
      s.lineasSugeridas = pr.lineas;
      if (!s.lineas) s.lineas = { nll: +pr.lineas.nll.toFixed(1), ccs: +pr.lineas.ccs.toFixed(1), pr: +pr.lineas.pr.toFixed(1) };
      const fi = E.factorIrrigacion(pr.dias, clim);
      s.fiFilas = fi.filas.map(f => ({ fecha: f.fecha, etc: f.etc, eto: f.eto, fi: f.fi }));
      s.fiCalculado = fi.mensual;
      s.fiMensual = Object.assign({}, fi.mensual, s.fiAjuste || {});
    });
  }
  A.procesarSondas = procesarSondas;

  /* ---------- Ingreso ---------- */
  function pantallaLogin(msg) {
    const fbOk = Auth.configurado();
    const w = $('#login'); w.style.display = 'flex'; $('#shell').style.display = 'none';
    w.innerHTML = `<div class="login-card">
      <div class="login-brand">${logo(56)}<div><h1>Water Budget</h1><p>Plataforma de soporte para la gestión del riego</p></div></div>
      <p class="login-lead">Planifica tus riegos con el agua que <b>realmente</b> tienes: oferta, demanda, NDVI satelital, suelo y sondas en un solo lugar.</p>
      ${msg ? `<div class="aviso coral">${esc(msg)}</div>` : ''}
      ${fbOk ? `<button class="btn google" id="lg-google"><svg viewBox="0 0 48 48" width="20" height="20"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continuar con Google</button>
      <div class="sep"><span>O con tu correo</span></div>
      <form id="lg-form" class="lg-form">
        <input type="text" id="lg-nombre" placeholder="Tu nombre (solo para cuenta nueva)" autocomplete="name" maxlength="80">
        <input type="email" id="lg-email" placeholder="correo@ejemplo.cl" required autocomplete="email">
        <input type="password" id="lg-pass" placeholder="Contraseña (8+ caracteres, letras y números)" required autocomplete="current-password" maxlength="128">
        <p class="muted small">Al crear tu cuenta aceptas la <a href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a> y los <a href="terminos.html" target="_blank" rel="noopener">Términos de uso</a>.</p>
        <div class="row2"><button class="btn primary" type="submit" data-m="entrar">Entrar</button><button class="btn" type="submit" data-m="crear">Crear cuenta</button></div>
        <a href="#" id="lg-reset" class="link">¿Olvidaste tu contraseña?</a>
      </form>
      <div class="sep"><span>O</span></div>
      <button class="btn ghost w100" id="lg-local">Usar sin cuenta en este equipo</button>
      <p class="muted small center">Al continuar con Google aceptas la <a href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a> y los <a href="terminos.html" target="_blank" rel="noopener">Términos de uso</a>; te los mostraremos para confirmar.</p>`
      : `<form id="lg-localform" class="lg-form">
        <input type="text" id="lg-nombre" placeholder="Tu nombre" required maxlength="80" autocomplete="name">
        <input type="email" id="lg-email" placeholder="Correo (opcional)" autocomplete="email">
        <select id="lg-rol"><option>Agricultor</option><option>Empresario / administrador</option><option>Asesor de riego</option><option>Estudiante / investigador</option></select>
        <button class="btn primary w100" type="submit">Entrar</button>
      </form>
      <p class="muted small"><a href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a> · <a href="terminos.html" target="_blank" rel="noopener">Términos de uso</a></p>
      <p class="muted small">Modo local: tus datos se guardan en este navegador. Para entrar con cuenta Google y guardar en la nube, configura Firebase en <code>config.js</code> (instrucciones en README).</p>`}
    </div>`;
    if (fbOk) {
      $('#lg-google').onclick = async () => { try { await Auth.google(); } catch (e) { toast(e.message, 'error'); } };
      let modo = 'entrar';
      $$('#lg-form [data-m]').forEach(b => b.onclick = () => modo = b.dataset.m);
      $('#lg-form').onsubmit = async ev => { ev.preventDefault(); if (modo === 'crear') Auth.marcarAceptacion(true); try { await Auth.correo($('#lg-email').value.trim(), $('#lg-pass').value, modo === 'crear', $('#lg-nombre').value.trim()); } catch (e) { toast(e.message, 'error'); } };
      $('#lg-reset').onclick = async ev => { ev.preventDefault(); const em = $('#lg-email').value.trim(); if (!em) return toast('Escribe tu correo primero', 'error'); try { await Auth.recuperar(em); toast('Te enviamos un correo para restablecer la contraseña.'); } catch (e) { toast(e.message, 'error'); } };
      $('#lg-local').onclick = () => modal({ titulo: 'Usar sin cuenta', html: `<div class="lg-form"><input id="lg2-n" placeholder="Tu nombre" maxlength="80"><input id="lg2-e" placeholder="Correo (opcional)" maxlength="120"></div><p class="muted small">Los datos quedan solo en este navegador.</p>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Entrar', v: 'ok', cls: 'primary' }], validar: (v, w) => { A.temp.lg = { nombre: w.querySelector('#lg2-n').value.trim() || 'Usuario', email: w.querySelector('#lg2-e').value.trim() }; } }).then(v => { if (v === 'ok') entrarLocal(A.temp.lg); });
    } else {
      $('#lg-localform').onsubmit = ev => { ev.preventDefault(); entrarLocal({ nombre: $('#lg-nombre').value.trim(), email: $('#lg-email').value.trim(), rol: $('#lg-rol').value }); };
    }
  }
  async function entrarLocal(p) { const u = { uid: 'local', nombre: p.nombre || 'Usuario', email: p.email || '', rol: p.rol, nube: false }; await Auth.perfilLocal(u); await iniciarSesion(u); }
  /** Pantalla intermedia: correo sin verificar, cupo lleno, registro cerrado o cuenta bloqueada */
  function pantallaAviso(u, err) {
    const w = $('#login'); w.style.display = 'flex'; $('#shell').style.display = 'none';
    const verif = err.code === 'sin-verificar';
    w.innerHTML = `<div class="login-card"><div class="login-brand">${logo(56)}<div><h1>Water Budget</h1><p>${esc(u.email || '')}</p></div></div>
      ${verif ? `<h3>Verifica tu correo</h3><p>Te enviamos un enlace a <b>${esc(u.email)}</b>. Ábrelo (revisa también spam) y luego toca «Ya lo verifiqué».</p><div class="row2"><button class="btn primary" id="av-ok">Ya lo verifiqué</button><button class="btn" id="av-re">Reenviar correo</button></div>`
        : `<div class="aviso coral">${esc(err.message)}</div>`}
      <button class="btn ghost w100" id="av-salir">Salir</button></div>`;
    $('#av-salir').onclick = () => A.salir();
    if (verif) {
      $('#av-re').onclick = async () => { try { await Auth.enviarVerificacion(); toast('Correo reenviado'); } catch (e) { toast(e.message, 'error'); } };
      $('#av-ok').onclick = async () => { const x = await Auth.recargarUsuario(); if (x && x.verificado) entrarNube(x); else toast('Aún no aparece verificado. Abre el enlace del correo y vuelve a intentar.', 'error'); };
    }
  }
  /** Pantalla obligatoria de aceptación; devuelve false si la persona prefiere salir */
  async function pedirAceptacion() {
    for (;;) {
      const v = await modal({ titulo: 'Política de privacidad y Términos de uso', fijo: true, html: `<p>Para usar Water Budget con tu cuenta necesitas aceptar la <a href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a> y los <a href="terminos.html" target="_blank" rel="noopener">Términos de uso</a> (versión ${esc(Auth.TERMINOS_VERSION)}).</p><label class="chk-legal"><input type="checkbox" id="acp-ok"> <span>He leído y acepto ambos textos.</span></label><p class="muted small">Quedará registrada la versión y la fecha en tu perfil. Si no los aceptas, puedes salir sin que se guarde nada más.</p>`, botones: [{ txt: 'Salir', v: 'salir', cls: 'ghost' }, { txt: 'Aceptar y continuar', v: 'ok', cls: 'primary' }], validar: (val, w) => { if (val === 'ok' && !w.querySelector('#acp-ok').checked) { toast('Marca la casilla para continuar.', 'error'); return false; } } });
      if (v === 'ok') { try { await Auth.aceptarTerminos(); return true; } catch (e) { toast('No se pudo guardar tu aceptación: ' + e.message, 'error'); continue; } }
      await A.salir(); return false;
    }
  }
  A.pedirAceptacion = pedirAceptacion;
  async function entrarNube(u) {
    try { const pf = await Auth.asegurarPerfil(); u = Object.assign({}, u, { numero: pf.numero, nombre: pf.nombre || u.nombre }); }
    catch (e) { console.warn(e); if (!(await abrirSinConexion(e))) return pantallaAviso(u, e); return; }
    // Ley 21.719: antes de usar la plataforma hay que aceptar la versión vigente de la política y los términos (queda guardada en el perfil)
    // Aceptación implícita (aviso en la pantalla de ingreso): se registra en segundo plano, sin ventanas ni bloqueos
    if (Auth.necesitaAceptar()) Auth.aceptarTerminos().catch(() => { });
    Auth.guardarSesion(u).catch(() => { });
    await iniciarSesion(u);
  }
  /** Sin internet (F7): si esta cuenta ya entró antes en este equipo, abre la última finca guardada aquí; lo que se anote se sube al volver la conexión */
  async function abrirSinConexion(err) {
    if (err && err.code && ['sin-verificar', 'cupo', 'cerrado', 'bloqueado'].includes(err.code)) return false;
    if (navigator.onLine !== false && !(err && /unavailable|offline|network|conexi/i.test((err.code || '') + ' ' + (err.message || '')))) return false;
    const ses = await Auth.sesionOffline().catch(() => null); if (!ses) return false;
    toast('Sin conexión: abriste Water Budget con la copia de este equipo. Lo que anotes se sube solo al volver internet.');
    await iniciarSesion(ses); return true;
  }
  window.addEventListener('online', async () => { if (A.user && A.user.sesionOffline) { try { await guardarYa(); } catch (e) { /* queda en este equipo */ } toast('Volvió internet: se vuelve a abrir con tu cuenta para subir lo anotado.'); setTimeout(() => location.reload(), 1500); } });
  async function iniciarSesion(u) {
    A.user = u; Auth.setUser(u);
    $('#login').style.display = 'none'; $('#shell').style.display = '';
    let P = null;
    try { const id = await Auth.ultimo(); if (id) P = await Auth.cargar(id); } catch (e) { console.warn(e); }
    if (!P) { const lst = await Auth.listar().catch(() => []); if (lst.length) P = await Auth.cargar(lst[0].id); }
    if (!P) { P = S.proyectoVacio('Mi viñedo'); P.usuario = { nombre: u.nombre, rol: u.rol || 'Agricultor', empresa: '' }; Auth.nueva(P); }
    if (!P.usuario || !P.usuario.nombre) P.usuario = Object.assign(P.usuario || {}, { nombre: u.nombre });
    await abrirProyecto(P, puedeEditar());
    if (A.esRegador() && Auth.vaciarAnotaciones) Auth.vaciarAnotaciones(P.id).catch(() => { });
    if (Auth.estado && Auth.estado.fusionados) toast(`Se subieron ${Auth.estado.fusionados} anotación(es) hechas sin conexión, junto con los cambios de otra persona.`);
    if (u.nube) Auth.invitaciones().then(inv => { A.temp.invitaciones = inv; if (inv.length) toast(`Tienes ${inv.length} invitación(es) a fincas compartidas: revísalas en «Mi cuenta y fincas».`); renderNav(); }).catch(() => { });
  }
  A.salir = async () => { await Auth.salir(); A.user = null; location.hash = ''; pantallaLogin(); };

  function logo(sz) {
    // marca plana: gota de agua en azul petróleo con un pámpano (sarmiento) en arcilla
    return `<svg width="${sz}" height="${sz}" viewBox="0 0 64 64" class="logo" role="img" aria-label="Water Budget"><path d="M32 6c9 10.5 15 18.5 15 27a15 15 0 0 1-30 0C17 24.500 23 16.500 32 6z" style="fill:var(--verde)"/><path d="M32 48V30" stroke="#fff" stroke-width="2.600" stroke-linecap="round" fill="none"/><path d="M32 38c-6 0-9.500-3.500-9.500-9 6 0 9.500 3.500 9.500 9z" fill="#fff"/><path d="M32 33c5 0 8-2.800 8-7.500-5 0-8 2.800-8 7.500z" style="fill:var(--verde-b)"/><path d="M12 56h40" style="stroke:var(--coral)" stroke-width="3.500" stroke-linecap="round"/></svg>`;
  }
  A.logo = logo;

  /* ---------- Arranque ---------- */
  A.enlacesMapa = el => { if (!el || el.querySelector('#b-a-vigorcem')) return; const pp = el.querySelector('.vh p'); if (pp && !pp.querySelector('a[href="#agrupar"]')) pp.insertAdjacentHTML('beforeend', ' <a href="#agrupar">Agrupar sectores por suelo y vigor</a>.'); const vh = el.querySelector('.vh'), lk = '<a class="btn primary" id="b-a-vigorcem" href="#vigorcem">Combinar con vigor/CEM →</a>'; if (vh) { const ac = vh.querySelector('.vh-acc'); if (ac) ac.insertAdjacentHTML('beforeend', lk); else vh.insertAdjacentHTML('beforeend', '<div class="vh-acc">' + lk + '</div>'); } };
  A.VERSION = '2.48.0';
  window.addEventListener('error', e => { if (Auth.logError && e.message && !/ResizeObserver|Script error/.test(e.message)) Auth.logError({ msg: e.message, stack: e.error && e.error.stack, v: A.VERSION, vista: A.vista }); });
  window.addEventListener('unhandledrejection', e => { const r = e.reason || {}; if (Auth.logError && !/abort|cancel/i.test(String(r.message || r))) Auth.logError({ msg: 'Promesa: ' + (r.message || String(r)), stack: r.stack, v: A.VERSION, vista: A.vista }); });
  /* ---------- Versión nueva y aplicación sin conexión ---------- */
  async function revisarVersion() {
    try {
      const r = await fetch('version.json', { cache: 'no-store' }); if (!r.ok) return;
      const v = (await r.json()).version;
      if (v && v !== A.VERSION && !$('#aviso-version')) {
        const d = document.createElement('div'); d.id = 'aviso-version'; d.className = 'aviso-version';
        d.innerHTML = `<span>Hay una versión nueva de Water Budget (${esc(v)}).</span><button class="btn sm primary">Actualizar</button>`;
        d.querySelector('button').onclick = async () => { try { await guardarYa(); } catch (e) { } location.reload(); };
        document.body.appendChild(d);
      }
    } catch (e) { }
  }
  A.revisarVersion = revisarVersion;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e)));
  }
  setInterval(revisarVersion, 30 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisarVersion(); });
  async function arrancar() {
    $('#brand').innerHTML = `${logo(36)}<div><b>Water Budget</b><small>Gestión del riego</small></div>`;
    $('#menu-btn').innerHTML = ico('menu');
    $('#menu-btn').onclick = () => document.body.classList.toggle('nav-open');
    $('#scrim').onclick = () => document.body.classList.remove('nav-open');
    $('#hdr-user').onclick = () => ir('perfil');
    window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (A.P && v && v !== A.vista) ir(v); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && A.temp.modal && document.body.contains(A.temp.modal)) A.temp.modal.querySelector('[data-v="__x"]').click(); });
    // botoneras: + / − y valores rápidos
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-st],[data-pre]'); if (!b) return;
      e.preventDefault();
      const cont = b.closest('.fld, .mini-st'); const i = cont && cont.querySelector('input'); if (!i) return;
      if (b.dataset.pre !== undefined) { i.value = b.dataset.pre; cont.querySelectorAll('.pre').forEach(x => x.classList.toggle('on', x === b)); }
      else { const paso = +(i.dataset.paso || i.step || 1) || 1; const base = i.value === '' ? (E.num(i.placeholder) || 0) : E.num(i.value); let nv = Math.round(((base || 0) + paso * +b.dataset.st) * 1000) / 1000; if (i.min !== '' && nv < +i.min) nv = +i.min; if (i.max !== '' && nv > +i.max) nv = +i.max; i.value = nv; }
      i.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // tooltips de ayuda
    document.addEventListener('mouseover', e => { const q = e.target.closest('[data-tip]'); if (q) mostrarTip(q); });
    document.addEventListener('focusin', e => { const q = e.target.closest('[data-tip]'); if (q) mostrarTip(q); });
    document.addEventListener('mouseout', e => { if (e.target.closest('[data-tip]')) $('#tip').style.display = 'none'; });
    revisarVersion();
    if (navigator.onLine === false) { const ses = await Auth.sesionOffline().catch(() => null); if (ses) { toast('Sin conexión: abriste Water Budget con la copia de este equipo. Lo que anotes se sube solo al volver internet.'); await iniciarSesion(ses); return; } }
    let fbOk = false;
    try { fbOk = await Auth.initFirebase(); } catch (e) { console.warn(e); toast('No se pudo conectar con el servicio de cuentas. Puedes usar el modo local.', 'error'); }
    if (fbOk) {
      Auth.onUser(async u => { if (u) { if (!A.user || A.user.uid !== u.uid) await entrarNube(u); } else { const pl = await Auth.perfilLocal(); if (pl) await iniciarSesion(pl); else pantallaLogin(); } });
    } else {
      const pl = await Auth.perfilLocal().catch(() => null) || await Auth.sesionOffline().catch(() => null);
      if (pl) await iniciarSesion(pl); else pantallaLogin();
    }
  }
  function mostrarTip(q) { const t = $('#tip'); t.textContent = q.dataset.tip; t.style.display = 'block'; const r = q.getBoundingClientRect(); const w = Math.min(300, window.innerWidth - 20); t.style.maxWidth = w + 'px'; let x = r.left + r.width / 2 - t.offsetWidth / 2; x = Math.max(10, Math.min(window.innerWidth - t.offsetWidth - 10, x)); t.style.left = x + 'px'; t.style.top = (r.bottom + 8 + window.scrollY) + 'px'; }
  A.arrancar = arrancar;
  document.addEventListener('DOMContentLoaded', arrancar);
})(window);
