/* Water Budget · Registro: bitácora automática de cambios y cuaderno de campo */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, IO = root.IO;
  const { $, $$, esc, n0, ico, toast, card, cab, modal, confirmar } = A;
  const MAX_BITACORA = 3000, MAX_REGISTROS = 20000;
  const puedeEditar = () => (A.puedeEditar ? A.puedeEditar() : true);
  const hoyISO = () => new Date().toISOString().slice(0, 10);

  /* ================= Bitácora ================= */
  function quien() { const u = A.user || {}; return { u: (u.nombre || 'Usuario').slice(0, 80), uid: u.uid || 'local', e: (u.email || '').slice(0, 120) }; }
  /** Anota una acción en la bitácora del proyecto (y en la nube, si hay cuenta) */
  A.bitacora = function (seccion, texto) {
    const P = A.P; if (!P) return;
    const ent = Object.assign({ t: new Date().toISOString(), s: String(seccion).slice(0, 30), a: String(texto).slice(0, 400) }, quien());
    P.bitacora = P.bitacora || []; P.bitacora.push(ent);
    if (P.bitacora.length > MAX_BITACORA) P.bitacora.splice(0, P.bitacora.length - MAX_BITACORA);
    if (root.Auth && Auth.bitacoraNube) Auth.bitacoraNube(P.id, ent).catch(e => console.warn('bitácora nube', e));
  };

  // Comparación automática entre guardados: qué cambió y dónde
  const PESADOS = new Set(['fotos', 'dias', 'mapas', 'grSuave', 'grilla', 'puntos', 'lecturas', 'bitacora', 'registros', 'serie', 'porSector', 'campoGr', 'zonasPix', 'zonas', 'escenas', 'silScores', 'clusters', 'labels', 'X', 'geom', 'ndviSerie', 'diario', 'lineasSugeridas', 'fiFilas', 'fiCalculado', 'fiMensual', 'etoRespaldo', 'desde', 'hasta', 'nLecturas']);
  const IGNORAR = /(^|\.)(actualizado|_dueno|_rev|_acl|_ext|cemMedia|zonaManejo|ultimaFecha|estacionActualizada|indicesSel|zonasCfg|id)$|^ndvi\.auto\.|^_ext/;
  const SECCION = { finca: 'Finca', oferta: 'Agua disponible', demanda: 'Demanda y Kc', metodos: 'Métodos y parámetros', programa: 'Programa', sectores: 'Sectores', clima: 'Clima', usuario: 'Perfil', ndvi: 'Satélite', cem: 'Suelo', sondas: 'Sondas', historico: 'Histórico' };
  function ligero(P) { return JSON.parse(JSON.stringify(P, (k, v) => PESADOS.has(k) ? undefined : v)); }
  function conteos(P) {
    return {
      'días de clima': ((P.clima || {}).dias || []).length, 'imágenes satelitales procesadas': Object.keys((P.ndvi || {}).porSector || {}).length ? new Set(Object.values(P.ndvi.porSector).flatMap(r => (r.serie || []).map(x => x.fecha))).size : 0,
      'capas de CEM': ((P.cem || {}).capas || []).length, 'sondas': (P.sondas || []).length, 'sectores': (P.sectores || []).length, 'zonas de manejo': P.zonasPix && P.zonasPix.k ? P.zonasPix.k : 0
    };
  }
  function hojas(o, pre, out, sec) {
    if (o === null || typeof o !== 'object') { out[pre] = o; return out; }
    if (Array.isArray(o)) { o.forEach((v, i) => hojas(v, `${pre}[${v && typeof v === 'object' && (v.nombre || v.id) ? (v.nombre || v.id) : i}]`, out)); return out; }
    Object.keys(o).forEach(k => hojas(o[k], pre ? pre + '.' + k : k, out));
    return out;
  }
  const fmtV = v => v === undefined ? '∅' : v === null ? '–' : typeof v === 'number' ? n0(v, Number.isInteger(v) ? 0 : Math.abs(v) < 10 ? 3 : 1) : typeof v === 'boolean' ? (v ? 'sí' : 'no') : `«${String(v).slice(0, 40)}»`;
  /** Se llama antes de cada guardado: compara con la última versión y anota los cambios */
  A.registrarCambios = function () {
    const P = A.P; if (!P) return;
    const ahora = { h: hojas(ligero(P), '', {}), c: conteos(P) };
    const prev = A.temp.snapBit;
    A.temp.snapBit = ahora;
    if (!prev || A.temp.snapBitId !== P.id) { A.temp.snapBitId = P.id; return; }
    const porSec = {};
    const keys = new Set(Object.keys(prev.h).concat(Object.keys(ahora.h)));
    keys.forEach(k => {
      if (IGNORAR.test(k)) return;
      const a = prev.h[k], b = ahora.h[k]; if (a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9)) return;
      const top = k.split(/[.[]/)[0]; (porSec[top] = porSec[top] || []).push(`${k.slice(top.length).replace(/^\./, '') || top}: ${fmtV(a)} → ${fmtV(b)}`);
    });
    Object.entries(porSec).forEach(([top, lst]) => A.bitacora(SECCION[top] || top, lst.length <= 6 ? lst.join(' · ') : `${lst.slice(0, 5).join(' · ')} · y ${lst.length - 5} cambios más`));
    Object.keys(ahora.c).forEach(k => { if (prev.c[k] !== ahora.c[k]) A.bitacora('Datos', `${k}: ${prev.c[k]} → ${ahora.c[k]}`); });
  };

  /* ================= Cuaderno de campo ================= */
  const TIPOS = {
    riego: { n: 'Riego aplicado', campos: ['horas', 'mm', 'm3'] },
    fertilizacion: { n: 'Fertilización', campos: ['producto', 'dosis', 'unidad', 'via'] },
    fitosanitario: { n: 'Aplicación fitosanitaria', campos: ['producto', 'dosis', 'unidad', 'objetivo', 'carencia'] },
    labor: { n: 'Labor', campos: ['labor', 'jornadas'] },
    lectura: { n: 'Lectura / medición', campos: ['variable', 'valor', 'unidad'] },
    cosecha: { n: 'Cosecha', campos: ['kg'] },
    observacion: { n: 'Observación', campos: ['severidad'] }
  };
  A.TIPOS_REGISTRO = TIPOS;
  const LABORES = ['Poda', 'Amarra', 'Desbrote', 'Deshoje', 'Raleo', 'Chapoda', 'Control de malezas', 'Mantención de riego', 'Limpieza de filtros', 'Otra'];
  const VARIABLES = ['Potencial hídrico xilemático', 'Humedad de suelo', 'Tensiómetro', 'Largo de brote', 'Grados Brix', 'Otra'];
  const num = v => v === '' || v == null ? null : E.num(v);
  /** Valida y normaliza un registro. Devuelve {ok, errores, r} */
  function validarRegistro(r, P) {
    const err = [], o = { id: r.id || 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tipo: r.tipo };
    if (!TIPOS[r.tipo]) err.push('Tipo de registro no válido');
    const f = String(r.fecha || ''); const d = /^\d{4}-\d{2}-\d{2}$/.test(f) ? new Date(f + 'T12:00:00') : null;
    const max = new Date(); max.setDate(max.getDate() + 1);
    if (!d || isNaN(d)) err.push('Fecha no válida'); else if (d > max) err.push('La fecha no puede ser futura'); else if (d.getFullYear() < 2000) err.push('Fecha demasiado antigua');
    o.fecha = f;
    const ids = new Set((P.sectores || []).map(s => s.id));
    o.sectores = [...new Set((r.sectores || []).filter(id => ids.has(id)))];
    if (!o.sectores.length) err.push('Elige al menos un sector');
    const n = (k, lo, hi, et) => { const v = num(r[k]); if (v == null) return null; if (!isFinite(v) || v < lo || v > hi) { err.push(`${et}: debe estar entre ${lo} y ${hi}`); return null; } return +v.toFixed(3); };
    const t = (k, max) => { const v = String(r[k] ?? '').trim().slice(0, max); return v || null; };
    if (r.tipo === 'riego') {
      o.horas = n('horas', 0, 48, 'Horas'); o.mm = n('mm', 0, 300, 'Lámina (mm)'); o.m3 = n('m3', 0, 1e6, 'Volumen (m³)');
      if (['horas', 'mm', 'm3'].every(k => r[k] === '' || r[k] == null)) err.push('Indica horas, lámina o volumen');
    } else if (r.tipo === 'fertilizacion' || r.tipo === 'fitosanitario') {
      o.producto = t('producto', 80); if (!o.producto) err.push('Indica el producto');
      o.dosis = n('dosis', 0, 1e5, 'Dosis'); o.unidad = t('unidad', 20);
      if (r.tipo === 'fertilizacion') o.via = t('via', 30); else { o.objetivo = t('objetivo', 80); o.carencia = n('carencia', 0, 365, 'Carencia (días)'); }
    } else if (r.tipo === 'labor') { o.labor = t('labor', 60); if (!o.labor) err.push('Indica la labor'); o.jornadas = n('jornadas', 0, 1e4, 'Jornadas'); }
    else if (r.tipo === 'lectura') { o.variable = t('variable', 60); o.valor = n('valor', -1e6, 1e6, 'Valor'); o.unidad = t('unidad', 20); if (!o.variable || o.valor == null) err.push('Indica la variable y el valor'); }
    else if (r.tipo === 'cosecha') { o.kg = n('kg', 0, 1e8, 'Kilos'); if (o.kg == null) err.push('Indica los kilos cosechados'); }
    else if (r.tipo === 'observacion') { o.severidad = ['baja', 'media', 'alta'].includes(r.severidad) ? r.severidad : 'baja'; if (!String(r.nota || '').trim()) err.push('Escribe la observación'); }
    o.nota = t('nota', 500);
    return { ok: !err.length, errores: err, r: o };
  }
  A.validarRegistro = validarRegistro;
  /** Completa lámina y volumen de un riego con la precipitación del sistema de cada sector */
  function completarRiego(o, P) {
    if (o.tipo !== 'riego') return o;
    const ss = o.sectores.map(id => P.sectores.find(s => s.id === id)).filter(Boolean);
    const area = E.sum(ss.map(s => +s.areaHa || 0)), pp = ss.length ? E.mean(ss.map(s => E.ppSistema(s))) : NaN;
    if (o.mm == null && o.horas != null && isFinite(pp)) { o.mm = +(o.horas * pp).toFixed(2); o.mmCalc = true; }
    if (o.mm == null && o.m3 != null && area > 0) { o.mm = +(o.m3 / (area * 10)).toFixed(2); o.mmCalc = true; }
    if (o.m3 == null && o.mm != null && area > 0) { o.m3 = +(o.mm * area * 10).toFixed(1); o.m3Calc = true; }
    if (o.horas == null && o.mm != null && pp > 0) { o.horas = +(o.mm / pp).toFixed(2); o.horasCalc = true; }
    return o;
  }
  const resumenReg = (r, P) => { const ss = r.sectores.map(id => (P.sectores.find(s => s.id === id) || {}).nombre).filter(Boolean).join(', '); const T = TIPOS[r.tipo]; let d = ''; if (r.tipo === 'riego') d = `${r.horas != null ? n0(r.horas, 1) + ' h' : ''} ${r.mm != null ? n0(r.mm, 1) + ' mm' : ''} ${r.m3 != null ? n0(r.m3) + ' m³' : ''}`; else if (r.producto) d = `${r.producto} ${r.dosis != null ? n0(r.dosis, 2) + ' ' + (r.unidad || '') : ''}`; else if (r.labor) d = r.labor; else if (r.variable) d = `${r.variable}: ${n0(r.valor, 2)} ${r.unidad || ''}`; else if (r.kg != null) d = n0(r.kg) + ' kg'; return `${T ? T.n : r.tipo} ${r.fecha} · ${ss} · ${d.trim()}`; };

  /** El regador solo anota riegos, mediciones y visitas (observaciones) */
  const tiposPermitidos = k => !A.esRegador() || ['riego', 'lectura', 'observacion'].includes(k);
  async function formulario(prev) {
    const P = A.P;
    const r = Object.assign({ tipo: 'riego', fecha: hoyISO(), sectores: A.esRegador() && A.sectoresPermitidos().length === 1 ? A.sectoresPermitidos().slice() : [], severidad: 'baja' }, prev ? JSON.parse(JSON.stringify(prev)) : {});
    const html = () => {
      const T = TIPOS[r.tipo], c = T.campos, inp = (k, et, o) => { o = o || {}; return `<label class="fld"><span>${et}</span><div class="inp"><input data-rf="${k}" type="${o.type || 'number'}" ${o.type === 'text' ? `maxlength="${o.max || 80}"` : 'step="any" min="0"'} value="${esc(r[k] ?? '')}" ${o.list ? `list="${o.list}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${o.u ? `<em>${o.u}</em>` : ''}</div>${o.small ? `<small>${o.small}</small>` : ''}</label>`; };
      return `<div class="fgrid"><label class="fld"><span>Tipo</span><select data-rf="tipo">${Object.entries(TIPOS).filter(([k]) => tiposPermitidos(k)).map(([k, t]) => `<option value="${k}" ${k === r.tipo ? 'selected' : ''}>${t.n}</option>`).join('')}</select></label><label class="fld"><span>Fecha</span><div class="inp"><input type="date" data-rf="fecha" max="${hoyISO()}" value="${esc(r.fecha)}"></div></label></div>
        <div class="fld"><span>Sectores</span><div class="chips">${P.sectores.filter(s => A.puedeAnotar(s.id)).map(s => `<label class="chip-chk"><input type="checkbox" data-rs="${esc(s.id)}" ${r.sectores.includes(s.id) ? 'checked' : ''}><span>${esc(s.nombre)}</span></label>`).join('')}</div><button type="button" class="link small" data-todos>Marcar todos</button></div>
        <div class="fgrid">${c.includes('horas') ? inp('horas', 'Horas de riego', { u: 'h', small: 'Con las horas se calcula la lámina según la precipitación del sistema.' }) + inp('mm', 'Lámina', { u: 'mm' }) + inp('m3', 'Volumen', { u: 'm³' }) : ''}
        ${c.includes('producto') ? inp('producto', 'Producto', { type: 'text' }) + inp('dosis', 'Dosis') + inp('unidad', 'Unidad', { type: 'text', max: 20, ph: 'Kg/ha, L/ha, unid. N' }) : ''}
        ${c.includes('via') ? `<label class="fld"><span>Vía</span><select data-rf="via">${['Fertirriego', 'Al suelo', 'Foliar'].map(v => `<option ${r.via === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}
        ${c.includes('objetivo') ? inp('objetivo', 'Objetivo (plaga o enfermedad)', { type: 'text' }) + inp('carencia', 'Carencia', { u: 'días' }) : ''}
        ${c.includes('labor') ? `<label class="fld"><span>Labor</span><select data-rf="labor"><option value=""></option>${LABORES.map(v => `<option ${r.labor === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` + inp('jornadas', 'Jornadas hombre') : ''}
        ${c.includes('variable') ? `<label class="fld"><span>Variable</span><select data-rf="variable"><option value=""></option>${VARIABLES.map(v => `<option ${r.variable === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` + inp('valor', 'Valor', { type: 'number' }) + inp('unidad', 'Unidad', { type: 'text', max: 20, ph: 'MPa, %, cbar, cm, °Bx' }) : ''}
        ${c.includes('kg') ? inp('kg', 'Kilos cosechados', { u: 'kg' }) : ''}
        ${c.includes('severidad') ? `<label class="fld"><span>Importancia</span><select data-rf="severidad">${['baja', 'media', 'alta'].map(v => `<option ${r.severidad === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}</div>
        <label class="fld"><span>Nota${r.tipo === 'observacion' ? ' (obligatoria)' : ''}</span><textarea data-rf="nota" maxlength="500" rows="3">${esc(r.nota || '')}</textarea></label><div class="aviso coral small" data-rerr style="display:none"></div>`;
    };
    const leer = w => { $$('[data-rf]', w).forEach(i => r[i.dataset.rf] = i.value); r.sectores = $$('[data-rs]', w).filter(c => c.checked).map(c => c.dataset.rs); };
    let res = null;
    const v = await modal({
      titulo: prev ? 'Editar registro' : 'Nuevo registro de campo', html: '<div data-rbody></div>',
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Guardar', v: 'ok', cls: 'primary' }],
      onOpen: w => {
        const body = $('[data-rbody]', w), pintar = () => { body.innerHTML = html(); const t = $('[data-rf="tipo"]', body); t.onchange = () => { leer(w); pintar(); }; $('[data-todos]', body).onclick = () => { $$('[data-rs]', body).forEach(c => c.checked = true); }; };
        pintar();
      },
      validar: (val, w) => { leer(w); const x = validarRegistro(r, P); if (!x.ok) { const e = $('[data-rerr]', w); e.style.display = ''; e.innerHTML = x.errores.map(esc).join('<br>'); return false; } res = completarRiego(x.r, P); }
    });
    return v === 'ok' ? res : null;
  }

  function filtrar(P) {
    const F = A.temp.fReg = A.temp.fReg || { tipo: '', sector: '', desde: P.finca.inicio || '', hasta: '' };
    return (P.registros || []).filter(r => (!F.tipo || r.tipo === F.tipo) && (!F.sector || r.sectores.includes(F.sector)) && (!F.desde || r.fecha >= F.desde) && (!F.hasta || r.fecha <= F.hasta)).sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.creado || '').localeCompare(a.creado || ''));
  }
  A.vistas.cuaderno = {
    render(el) {
      const P = A.P; P.registros = P.registros || [];
      const F = A.temp.fReg = A.temp.fReg || { tipo: '', sector: '', desde: P.finca.inicio || '', hasta: '' };
      const lst = filtrar(P), ed = puedeEditar(), anota = ed || A.esRegador();
      el.innerHTML = cab('Cuaderno de campo', 'Registra lo que se hace en cada sector: riegos aplicados, fertilizaciones, aplicaciones, labores, mediciones y observaciones. Cada registro guarda quién lo hizo y cuándo.', anota ? `<button class="btn primary" id="b-reg">${ico('mas')} Nuevo registro</button>${ed ? '' : '<span class="chip sol">Regador: anotas riegos, mediciones y visitas en tus sectores</span>'}` : '<span class="chip sol">Solo lectura</span>') +
        `<div class="card"><div class="row wrap"><label class="fld inline"><span>Tipo</span><select data-f="tipo"><option value="">Todos</option>${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${F.tipo === k ? 'selected' : ''}>${t.n}</option>`).join('')}</select></label><label class="fld inline"><span>Sector</span><select data-f="sector"><option value="">Todos</option>${P.sectores.map(s => `<option value="${s.id}" ${F.sector === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label><label class="fld inline"><span>Desde</span><input type="date" data-f="desde" value="${esc(F.desde)}"></label><label class="fld inline"><span>Hasta</span><input type="date" data-f="hasta" value="${esc(F.hasta)}"></label><button class="btn sm" id="b-reg-xls">${ico('bajar')} Excel</button></div>
        ${lst.length ? `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Fecha</th><th>Tipo</th><th>Sectores</th><th>Detalle</th><th>Nota</th><th>Registró</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>${lst.map(r => `<tr><td>${esc(r.fecha)}</td><td><span class="chip sm ${r.tipo === 'riego' ? 'verde' : r.tipo === 'observacion' && r.severidad === 'alta' ? 'coral' : ''}">${TIPOS[r.tipo] ? TIPOS[r.tipo].n : esc(r.tipo)}</span></td><td>${r.sectores.map(id => esc((P.sectores.find(s => s.id === id) || {}).nombre || '?')).join(', ')}</td><td>${detalle(r)}</td><td class="small">${esc(r.nota || '')}</td><td class="small muted">${esc(r.u || '')}<br>${esc((r.creado || '').slice(0, 16).replace('T', ' '))}</td>${ed ? `<td><button class="icon-btn" data-redit="${esc(r.id)}" title="Editar">✎</button><button class="icon-btn" data-rdel="${esc(r.id)}" title="Eliminar">${ico('basura')}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : `<div class="vacio">${ico('cuaderno', 'xl')}<h3>Sin registros${(P.registros || []).length ? ' con estos filtros' : ''}</h3><p>Anota cada riego aplicado para comparar lo regado con lo programado, y cada labor o aplicación para tener la trazabilidad del campo.</p></div>`}</div>
        <div data-out="resreg"></div>`;
      $$('[data-f]', el).forEach(i => i.onchange = () => { F[i.dataset.f] = i.value; this.render(el); });
      const b = $('#b-reg'); if (b) b.onclick = async () => { const r = await formulario(); if (!r) return; agregar(r); this.render(el); toast('Registro guardado'); };
      $$('[data-redit]', el).forEach(x => x.onclick = async () => { const prev = P.registros.find(r => r.id === x.dataset.redit); const r = await formulario(prev); if (!r) return; Object.assign(r, { id: prev.id, creado: prev.creado, u: prev.u, uid: prev.uid, editado: new Date().toISOString(), editadoPor: quien().u }); P.registros[P.registros.indexOf(prev)] = r; A.bitacora('Cuaderno', 'Editó: ' + resumenReg(r, P)); A.cambio(); this.render(el); });
      $$('[data-rdel]', el).forEach(x => x.onclick = () => { const r = P.registros.find(q => q.id === x.dataset.rdel); if (!r) return; const res = resumenReg(r, P); A.eliminar220({ texto: `¿Eliminar el registro <b>${esc(res)}</b>?`, msg: 'Registro eliminado', bit: 'Eliminó: ' + res, zona: 'Cuaderno', hacer: () => { P.registros = P.registros.filter(q => q !== r); }, render: () => this.render(el) }); });
      $('#b-reg-xls').onclick = () => exportarRegistros(lst);
      this.resumen(el);
    },
    resumen(el) {
      const P = A.P, o = $('[data-out="resreg"]', el); if (!o) return;
      const ini = P.finca.inicio || '', fin = P.finca.fin || '9999';
      const rs = (P.registros || []).filter(r => r.fecha >= ini && r.fecha <= fin);
      if (!rs.length) { o.innerHTML = ''; return; }
      const filas = P.sectores.map(s => {
        const mine = rs.filter(r => r.sectores.includes(s.id)), rg = mine.filter(r => r.tipo === 'riego');
        const pesoArea = r => { const tot = E.sum(r.sectores.map(id => +(P.sectores.find(q => q.id === id) || {}).areaHa || 0)); return tot ? (+s.areaHa || 0) / tot : 1 / r.sectores.length; };
        return { s, n: rg.length, h: E.sum(rg.map(r => r.horas || 0)), mm: E.sum(rg.map(r => r.mm || 0)), m3: E.sum(rg.map(r => (r.m3 || 0) * pesoArea(r))), fert: mine.filter(r => r.tipo === 'fertilizacion').length, fito: mine.filter(r => r.tipo === 'fitosanitario').length, lab: mine.filter(r => r.tipo === 'labor').length, obs: mine.filter(r => r.tipo === 'observacion').length, kg: E.sum(mine.filter(r => r.tipo === 'cosecha').map(r => (r.kg || 0) * pesoArea(r))) };
      });
      o.innerHTML = card(`Resumen de la temporada (${esc(ini)} a ${esc(P.finca.fin || '')})`, `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Riegos</th><th>Horas</th><th>Lámina aplicada</th><th>Volumen</th><th>Fertilizaciones</th><th>Aplicaciones</th><th>Labores</th><th>Observaciones</th><th>Cosecha</th></tr></thead><tbody>${filas.map(f => `<tr><td>${esc(f.s.nombre)}</td><td>${f.n}</td><td>${n0(f.h, 1)}</td><td><b>${n0(f.mm, 1)} mm</b></td><td>${n0(f.m3)} m³</td><td>${f.fert}</td><td>${f.fito}</td><td>${f.lab}</td><td>${f.obs}</td><td>${f.kg ? n0(f.kg) + ' kg' : '–'}</td></tr>`).join('')}</tbody></table></div><p class="muted small">Cuando un registro abarca varios sectores, el volumen y la cosecha se reparten según la superficie de cada uno.</p>`);
    }
  };
  function detalle(r) {
    if (r.tipo === 'riego') return `${r.horas != null ? n0(r.horas, 1) + ' h' : ''}${r.mm != null ? ` · <b>${n0(r.mm, 1)} mm</b>` : ''}${r.m3 != null ? ` · ${n0(r.m3)} m³` : ''}${r.mmCalc || r.m3Calc || r.horasCalc ? ' <small class="muted">(calc.)</small>' : ''}`;
    if (r.producto) return `${esc(r.producto)}${r.dosis != null ? ' · ' + n0(r.dosis, 2) + ' ' + esc(r.unidad || '') : ''}${r.via ? ' · ' + esc(r.via) : ''}${r.objetivo ? ' · ' + esc(r.objetivo) : ''}${r.carencia != null ? ` · carencia ${n0(r.carencia)} d` : ''}`;
    if (r.tipo === 'labor') return esc(r.labor) + (r.jornadas != null ? ` · ${n0(r.jornadas, 1)} JH` : '');
    if (r.tipo === 'lectura') return `${esc(r.variable)}: <b>${n0(r.valor, 2)}</b> ${esc(r.unidad || '')}`;
    if (r.tipo === 'cosecha') return n0(r.kg) + ' kg';
    if (r.tipo === 'observacion') return `Importancia ${esc(r.severidad)}`;
    return '';
  }
  function agregar(r) {
    const P = A.P; P.registros = P.registros || [];
    if (A.esRegador()) { // F4: el regador no guarda la finca; su anotación va a la subcolección «anotaciones» (con cola sin conexión) y se ve de inmediato aquí
      if (!['riego', 'lectura', 'observacion'].includes(r.tipo)) throw new Error('Como regador solo puedes anotar riegos, mediciones y visitas.');
      if (!(r.sectores || []).length || r.sectores.some(sid => !A.puedeAnotar(sid))) throw new Error('Solo puedes anotar en los sectores que te asignó el dueño.');
      Object.assign(r, { creado: new Date().toISOString() }, (({ u, uid }) => ({ u, uid }))(quien()));
      Auth.anotar(P.id, r, Auth.sectores).then(n => { if (n > 0) toast('Sin conexión: tu anotación quedó en este equipo y se sube sola al volver internet.'); }).catch(e => toast('No se pudo anotar: ' + e.message, 'error'));
      r.porRegador = true; P.registros.push(r); if (A.vista) A.cambio(); return;
    }
    Object.assign(r, { creado: new Date().toISOString() }, (({ u, uid }) => ({ u, uid }))(quien()));
    P.registros.push(r); if (P.registros.length > MAX_REGISTROS) P.registros.splice(0, P.registros.length - MAX_REGISTROS);
    A.bitacora('Cuaderno', 'Registró: ' + resumenReg(r, P)); A.cambio();
  }
  A.agregarRegistro = r => { const x = validarRegistro(r, A.P); if (!x.ok) throw new Error(x.errores.join('; ')); agregar(completarRiego(x.r, A.P)); return x.r; };
  async function exportarRegistros(lst) {
    const P = A.P, nom = id => (P.sectores.find(s => s.id === id) || {}).nombre || id;
    const filas = [['Fecha', 'Tipo', 'Sectores', 'Horas', 'Lámina (mm)', 'Volumen (m³)', 'Producto', 'Dosis', 'Unidad', 'Vía', 'Objetivo', 'Carencia (d)', 'Labor', 'Jornadas', 'Variable', 'Valor', 'Kg', 'Importancia', 'Nota', 'Registró', 'Fecha de registro', 'Editado por', 'Editado']];
    lst.forEach(r => filas.push([r.fecha, TIPOS[r.tipo] ? TIPOS[r.tipo].n : r.tipo, r.sectores.map(nom).join(', '), r.horas ?? '', r.mm ?? '', r.m3 ?? '', r.producto || '', r.dosis ?? '', r.unidad || '', r.via || '', r.objetivo || '', r.carencia ?? '', r.labor || '', r.jornadas ?? '', r.variable || '', r.valor ?? '', r.kg ?? '', r.severidad || '', r.nota || '', r.u || '', r.creado || '', r.editadoPor || '', r.editado || '']));
    await IO.exportXLSX(`cuaderno_${hoyISO()}.xlsx`, { 'Cuaderno de campo': filas });
  }

  /* ================= Vista de la bitácora ================= */
  A.vistas.bitacora = {
    render(el) {
      const P = A.P, B = (P.bitacora || []).slice().reverse();
      const F = A.temp.fBit = A.temp.fBit || { s: '', u: '', q: '' };
      const secs = [...new Set(B.map(b => b.s))].sort(), us = [...new Set(B.map(b => b.u))].sort();
      const q = F.q.trim().toLowerCase();
      const lst = B.filter(b => (!F.s || b.s === F.s) && (!F.u || b.u === F.u) && (!q || (b.a || '').toLowerCase().includes(q)));
      el.innerHTML = cab('Bitácora de cambios', 'Registro automático de todo lo que se modifica en esta finca: qué cambió, quién y cuándo. No se puede editar.') +
        `<div class="card"><div class="row wrap"><label class="fld inline"><span>Sección</span><select data-bf="s"><option value="">Todas</option>${secs.map(x => `<option ${F.s === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label><label class="fld inline"><span>Usuario</span><select data-bf="u"><option value="">Todos</option>${us.map(x => `<option ${F.u === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label><label class="fld inline"><span>Buscar</span><input type="search" data-bf="q" value="${esc(F.q)}" placeholder="Texto"></label><button class="btn sm" id="b-bit-xls">${ico('bajar')} Excel</button><span class="muted small">${lst.length} de ${B.length} entradas${(P.bitacora || []).length >= MAX_BITACORA ? ` (se guardan las últimas ${MAX_BITACORA} en el proyecto${A.user && A.user.nube ? '; la nube conserva todas' : ''})` : ''}</span></div>
        ${lst.length ? `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Sección</th><th>Cambio</th></tr></thead><tbody>${lst.slice(0, 1000).map(b => `<tr><td class="small">${esc(new Date(b.t).toLocaleString('es-CL'))}</td><td class="small">${esc(b.u)}${b.e ? `<br><span class="muted">${esc(b.e)}</span>` : ''}</td><td><span class="chip sm">${esc(b.s)}</span></td><td class="small">${esc(b.a)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="vacio">${ico('bitacora', 'xl')}<h3>Sin entradas</h3><p>Los cambios quedarán registrados aquí automáticamente.</p></div>`}</div>`;
      $$('[data-bf]', el).forEach(i => i.onchange = () => { F[i.dataset.bf] = i.value; this.render(el); });
      $('#b-bit-xls').onclick = () => IO.exportXLSX(`bitacora_${hoyISO()}.xlsx`, { 'Bitácora': [['Fecha', 'Usuario', 'Correo', 'Sección', 'Cambio']].concat(lst.map(b => [b.t, b.u, b.e || '', b.s, b.a])) });
    }
  };
})(window);
