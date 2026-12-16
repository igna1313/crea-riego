/* Water Budget · v2.24 · P19 · Asistente de inicio en 5 pasos:
 * ubicación → sectores (dibujar o KML/KMZ) → agua disponible → clima (confirmar estación) → método de Kc.
 * No tiene lógica propia de cálculo: reutiliza la tarjeta de ubicación (ubicar.js), la importación de polígonos, los campos de «Agua disponible»,
 * la confirmación de estación y la guía de métodos de Kc (guia.js). Se ofrece al crear una finca, se reabre desde Inicio, se puede saltar y recuerda el avance
 * en P.asistente = { paso, saltado, terminado, metodo }. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const PASOS = [
    { k: 'ubicacion', t: 'Ubicación', d: 'Dónde está tu predio' },
    { k: 'sectores', t: 'Sectores', d: 'Dibújalos o impórtalos' },
    { k: 'agua', t: 'Agua disponible', d: 'Canal, pozo y tranque' },
    { k: 'clima', t: 'Clima', d: 'Confirma la estación' },
    { k: 'kc', t: 'Método de Kc', d: 'Qué datos usarás' }
  ];
  /** Estado del asistente de una finca (puro): qué pasos están completos y cuál toca. `ayuda.climaListo` es opcional (en Node no existe). */
  function estado(P, ayuda) {
    ayuda = ayuda || {};
    const a = Object.assign({ paso: 0, saltado: false, terminado: false, metodo: false }, P.asistente || {});
    const f = P.finca || {};
    const ok = [
      f.ubicada !== false,
      (P.sectores || []).length > 0,
      !!P._aguaRevisada,
      ayuda.climaListo ? !!ayuda.climaListo(P) : ((P.clima || {}).dias || []).length > 30,
      !!a.metodo
    ];
    const primero = ok.findIndex(x => !x);
    return { a, ok, hechos: ok.filter(Boolean).length, total: PASOS.length, siguiente: primero < 0 ? PASOS.length - 1 : primero, completo: primero < 0 };
  }
  /** ¿Debe ofrecerse solo al abrir una finca nueva y vacía? */
  const debeOfrecer = P => { const e = estado(P); return !e.completo && !e.a.saltado && !e.a.terminado && !(P.sectores || []).length; };
  if (isNode) { module.exports = { PASOS, estado, debeOfrecer }; return; }
  root.Asistente = { PASOS, estado, debeOfrecer };

  const A = root.APP; if (!A) return;
  const { $, $$, esc, n0, ico, toast, card } = A;
  const Geo = root.Geo, S = root.Estado, E = root.Engine, K = root.KML;
  let W = null; // asistente abierto: { bg, paso, timer }

  const ensure = () => { const P = A.P; P.asistente = Object.assign({ paso: 0, saltado: false, terminado: false, metodo: false }, P.asistente || {}); return P.asistente; };
  const guardar = () => { if (A.guardarLuego) A.guardarLuego(); };
  const ayuda = { climaListo: P => (A.climaListo ? A.climaListo(P) : false) };
  const st = () => estado(A.P, ayuda);

  function cerrar() {
    if (!W) return; clearInterval(W.timer); document.removeEventListener('keydown', W.tecla); W.bg.remove(); W = null;
    const v = $('#view'); if (v && A.vista === 'inicio' && A.vistas.inicio) { A.vistas.inicio.render(v); A.enlazar(v); }
  }
  A.cerrarAsistente = cerrar;

  /* ---- contenido de cada paso ---- */
  const cuerpo = {
    ubicacion() {
      const P = A.P, u = A.fincaUbicada ? A.fincaUbicada(P) : true;
      return `<p class="small">Con la ubicación se elige la estación de clima más cercana y el mapa abre en tu campo.</p>
        ${u ? `<div class="aviso bien small">Predio ubicado en (${n0(P.finca.lat, 4)}, ${n0(P.finca.lon, 4)})${P.finca.ubicacion ? ' · ' + esc(P.finca.ubicacion) : ''}. Si quieres cambiarlo, busca otro lugar aquí abajo.</div>` : ''}
        ${A.cardUbicar ? A.cardUbicar() : ''}`;
    },
    sectores() {
      const P = A.P, n = P.sectores.length, ha = E.sum(P.sectores.map(s => +s.areaHa || 0));
      return `<p class="small">Cada sector es una unidad de riego. Dibújalos sobre el mapa satelital o impórtalos desde un archivo.</p>
        <div class="aviso ${n ? 'bien' : 'sol'} small" data-asi-n>${n ? `Tienes <b>${n}</b> sector${n === 1 ? '' : 'es'} (${n0(ha, 1)} ha).` : 'Aún no hay sectores.'}</div>
        <div class="row wrap" style="gap:.5rem;margin:.6rem 0">
          <button class="btn primary" data-asi="dibujar" type="button">${ico('campo')} Dibujar en el mapa</button>
          <button class="btn" data-asi="importar" type="button">${ico('subir')} Importar KML / KMZ / GeoJSON</button>
          <button class="btn" data-asi="kmzsuelo" type="button">${ico('subir')} Importar KMZ de suelo (CEM)</button>
          <button class="btn ghost" data-asi="manual" type="button">Agregar a mano</button></div>
        <p class="muted small">«Dibujar en el mapa» cierra el asistente; cuando termines, vuelve a abrirlo desde Inicio: continúa en este mismo paso.</p>`;
    },
    agua() {
      const P = A.P, o = P.oferta, fld = A.fld;
      return `<p class="small">Ingresa el agua con la que cuentas. Lo demás (meses, turnos, compras) lo afinas después en <a href="#agua" data-asi="ira">Agua disponible</a>.</p>
        <h4>Canal</h4><div class="fgrid">${fld('Acciones de agua', 'oferta.acciones', { stepper: true, ph: 'Ej. 34', step: 1, min: 0 })}${fld('Caudal por acción', 'oferta.lsPorAccion', { stepper: true, step: 0.1, min: 0, unit: 'l/s' })}${fld('Desmarque', 'oferta.desmarque', { stepper: true, step: 0.5, min: 0, max: 100, unit: '%' })}${fld('Horas de cada turno', 'oferta.horasTurno', { stepper: true, step: 1, min: 0, max: 24, unit: 'h' })}${fld('Eficiencia de conducción', 'oferta.efConduccion', { stepper: true, step: 5, min: 1, max: 100, unit: '%' })}</div>
        <h4>Pozo</h4><div class="fgrid">${fld('Usar pozo', 'oferta.pozo.activo', { type: 'checkbox' })}${fld('Caudal', 'oferta.pozo.ls', { unit: 'l/s' })}${fld('Horas de bombeo por día', 'oferta.pozo.horasDia', { unit: 'h' })}${fld('Días por semana', 'oferta.pozo.diasSemana', { unit: 'd' })}</div>
        <h4>Tranque</h4><div class="fgrid">${fld('Hay tranque', 'oferta.tranque.activo', { type: 'checkbox' })}${fld('Área del espejo de agua', 'oferta.tranque.area', { unit: 'm²' })}${fld('Volumen máximo', 'oferta.tranque.volMax', { unit: 'm³' })}${fld('Volumen al inicio de temporada', 'oferta.tranque.volIni', { unit: 'm³' })}</div>
        <p class="muted small">Si no tienes pozo o tranque, déjalos sin marcar. ${P._aguaRevisada ? '<b>Agua revisada.</b>' : 'Al editar cualquier valor, este paso queda completo.'}</p>`;
    },
    clima() {
      const P = A.P, c = P.clima || {}, dias = (c.dias || []).length, pend = A.estacionPendiente && A.estacionPendiente(P), ub = A.fincaUbicada ? A.fincaUbicada(P) : true;
      let h = '<p class="small">El clima (ETo, lluvia) sale de la estación más cercana a tu predio. Debes confirmar que es la correcta.</p><div data-asi-clima>';
      if (!ub) h += '<div class="aviso sol small">Primero ubica tu predio (paso 1).</div>';
      else if (c.estacionAuto) h += `<div class="aviso ${pend ? 'sol' : 'bien'} small">Estación asignada: <b>${esc(c.estacionNombre || c.estacionAuto)}</b> (${esc(c.estacionAuto)}) · ${n0(dias)} días de datos.${pend ? ' <b>Falta confirmarla.</b>' : ' <b>Confirmada.</b>'}</div>${pend ? `<button class="btn primary" data-asi="confirmar" type="button">${ico('ok')} Confirmar esta estación</button>` : ''}`;
      else h += `<div class="aviso agua small">Buscando la estación más cercana… ${dias ? n0(dias) + ' días de clima cargados.' : 'Puede tardar unos segundos.'}</div>`;
      return h + `</div><p class="muted small mt">¿Quieres otra estación o cargar tus propios datos? Hazlo en <a href="#clima" data-asi="ira">Clima y ETo</a>.</p>`;
    },
    kc() {
      const P = A.P, g = A.guiaMetodos, a = ensure();
      const sel = g ? g.guia(P) : null, rec = sel ? sel.recom : 'tabla';
      const nom = { tabla: 'Tabulado (GDD)', iaf: 'IAF (largo de brote)', ndvi: 'NDVI Sentinel-2', fi: 'Factor de irrigación (sonda)' };
      return `<p class="small">El método depende de los datos que ya tienes. Con más datos puedes cambiar después, sector por sector, en Sectores de riego.</p>
        ${g ? `<section class="card">${g.html(P)}</section>` : ''}
        <div class="aviso bien small mt">Se recomienda <b>${esc(nom[rec] || rec)}</b>. ${P.sectores.length ? 'Puedes aplicarlo ahora a todos los sectores o dejar el método que ya tiene cada uno.' : 'Aún no hay sectores: se aplicará a los que agregues.'}</div>
        <div class="row wrap" style="gap:.5rem;margin-top:.5rem">${P.sectores.length ? `<button class="btn" data-asi="aplicar" data-m="${esc(rec)}" type="button">Usar «${esc(nom[rec] || rec)}» en todos los sectores</button>` : ''}<button class="btn primary" data-asi="mantener" type="button">${a.metodo ? 'Método confirmado' : 'Mantener el método de cada sector'}</button></div>`;
    }
  };

  function render() {
    if (!W) return; const e = st(), PK = PASOS[W.paso];
    W.bg.querySelector('.asi-pasos').innerHTML = PASOS.map((p, i) => `<button type="button" data-asi-ir="${i}" class="${i === W.paso ? 'on' : ''} ${e.ok[i] ? 'ok' : ''}" aria-label="Paso ${i + 1}: ${esc(p.t)}"><span class="n">${e.ok[i] ? '✓' : i + 1}</span><span class="t">${esc(p.t)}</span></button>`).join('');
    W.bg.querySelector('.asi-h .grow').innerHTML = `<b>Asistente de inicio</b><small>Paso ${W.paso + 1} de ${PASOS.length} · ${esc(PK.d)} · ${e.hechos} de ${e.total} listos</small>`;
    const b = W.bg.querySelector('.asi-b'); b.innerHTML = cuerpo[PK.k]();
    A.enlazar(b, null, () => { if (PK.k === 'agua') A.P._aguaRevisada = true; A.cambio(); refrescarPasos(); });
    if (A.enlazarUbicar) A.enlazarUbicar(b);
    const ult = W.paso === PASOS.length - 1;
    W.bg.querySelector('.asi-f').innerHTML = `<button class="btn ghost" data-asi="saltar" type="button">Saltar el asistente</button><span class="grow"></span><button class="btn" data-asi="atras" type="button" ${W.paso ? '' : 'disabled'}>‹ Atrás</button><button class="btn primary" data-asi="sig" type="button">${ult ? 'Terminar' : 'Siguiente ›'}</button>`;
    const a = ensure(); if (a.paso !== W.paso) { a.paso = W.paso; guardar(); }
  }
  function refrescarPasos() { if (!W) return; const e = st(); $$('[data-asi-ir]', W.bg).forEach((bt, i) => { bt.classList.toggle('ok', e.ok[i]); bt.querySelector('.n').textContent = e.ok[i] ? '✓' : i + 1; }); W.bg.querySelector('.asi-h small').textContent = `Paso ${W.paso + 1} de ${PASOS.length} · ${PASOS[W.paso].d} · ${e.hechos} de ${e.total} listos`; }

  async function importarSectores() {
    const f = await A.pedirArchivo('.kml,.kmz,.geojson,.json'); if (!f) return;
    try {
      let texto, nombre = f.name;
      if (/\.kmz$/i.test(f.name) && K) { const k = await K.abrirKMZ(new Uint8Array(await f.arrayBuffer())); texto = k.kml; nombre = 'doc.kml'; }
      else texto = await IO.readText(f);
      const pols = Geo.leerPoligonos(texto, nombre);
      if (!pols.length) return toast('No se encontraron polígonos en el archivo. Si es un KMZ de suelo (CEM), usa «Importar KMZ de suelo».', 'error');
      pols.forEach(p => A.P.sectores.push(S.sectorNuevo({ nombre: p.nombre, geom: p.geom, areaHa: +Geo.areaHa(p.geom).toFixed(3), variedad: (p.props && (p.props.variedad || p.props.Variedad)) || 'Chardonnay' })));
      if (A.sueloObsoleto) A.sueloObsoleto(); if (A.alCambiarSectores) A.alCambiarSectores();
      if (A.bitacora) A.bitacora('sectores', `Asistente: importó ${pols.length} sectores desde ${f.name}`);
      A.cambio(); toast(pols.length + ' sectores importados'); render();
    } catch (e) { toast('No se pudo leer el archivo: ' + e.message, 'error'); }
  }

  function abrir(o) {
    if (!A.P) return; if (W) cerrar();
    const a = ensure(), e = st();
    a.saltado = false; // al reabrirlo a mano, vuelve a ofrecerse como siempre
    const paso = o && o.paso != null ? o.paso : (a.paso > 0 && !e.completo ? a.paso : e.siguiente);
    const bg = document.createElement('div'); bg.className = 'asi-bg'; bg.id = 'asi-bg';
    bg.innerHTML = `<div class="asi" role="dialog" aria-label="Asistente de inicio"><div class="asi-h"><div class="grow"></div><button class="icon-btn" data-asi="cerrar" title="Cerrar (el avance queda guardado)" aria-label="Cerrar">${ico('x')}</button></div><div class="asi-pasos"></div><div class="asi-b"></div><div class="asi-f"></div></div>`;
    document.body.appendChild(bg);
    W = { bg, paso: Math.max(0, Math.min(PASOS.length - 1, paso)), tecla: ev => { if (ev.key === 'Escape' && !document.querySelector('.modal-bg')) cerrar(); } };
    document.addEventListener('keydown', W.tecla);
    // el estado del clima llega solo (descarga de la estación): se refresca la parte de estado sin tocar el resto
    W.timer = setInterval(() => { if (!W) return; if (PASOS[W.paso].k === 'clima') { const x = $('[data-asi-clima]', W.bg); if (x) { const t = cuerpo.clima(), tmp = document.createElement('div'); tmp.innerHTML = t; const nx = tmp.querySelector('[data-asi-clima]'); if (nx && nx.innerHTML !== x.innerHTML) { x.innerHTML = nx.innerHTML; } } } refrescarPasos(); }, 2000);
    bg.addEventListener('click', async ev => {
      if (!W) return;
      const ir = ev.target.closest('[data-asi-ir]'); if (ir) { W.paso = +ir.dataset.asiIr; render(); return; }
      const b = ev.target.closest('[data-asi]'); if (!b) { if (ev.target === bg) cerrar(); return; }
      const k = b.dataset.asi, a2 = ensure();
      if (k === 'cerrar') cerrar();
      else if (k === 'saltar') { a2.saltado = true; guardar(); cerrar(); toast('Asistente omitido. Puedes abrirlo cuando quieras desde Inicio.'); }
      else if (k === 'atras') { W.paso = Math.max(0, W.paso - 1); render(); }
      else if (k === 'sig') { if (W.paso === PASOS.length - 1) { a2.terminado = st().completo; if (!a2.terminado) a2.paso = st().siguiente; guardar(); cerrar(); toast(a2.terminado ? 'Asistente completo. ¡Tu finca está lista!' : 'Asistente cerrado: aún faltan pasos, puedes continuar desde Inicio.'); } else { W.paso++; render(); } }
      else if (k === 'dibujar') { guardar(); cerrar(); location.hash = '#campo'; }
      else if (k === 'manual') { guardar(); cerrar(); location.hash = '#sectores'; }
      else if (k === 'ira') { ev.preventDefault(); const h = b.getAttribute('href'); guardar(); cerrar(); location.hash = h; }
      else if (k === 'importar') importarSectores();
      else if (k === 'kmzsuelo') { if (A.cemImportar && A.cemImportar.kmz) { if (!A.P.sectores.some(s => s.geom)) toast('Si el KMZ trae los sectores, se crearán al importarlo; si no, primero agrega los sectores.'); await A.cemImportar.kmz(); render(); } }
      else if (k === 'confirmar') { A.confirmarEstacion(); render(); }
      else if (k === 'aplicar') { const m = b.dataset.m; A.P.sectores.forEach(s => { s.metodoKc = m; }); a2.metodo = true; if (A.bitacora) A.bitacora('Sectores', `Asistente: método de Kc «${m}» en todos los sectores`); A.cambio(); toast('Método aplicado a todos los sectores'); render(); }
      else if (k === 'mantener') { a2.metodo = true; guardar(); toast('Método confirmado'); render(); }
    });
    render();
  }
  A.asistente = { abrir, cerrar, estado: () => st(), PASOS };

  // al ubicar el predio o confirmar la estación con el asistente abierto, se actualiza
  const envolver = nom => { const f0 = A[nom]; if (typeof f0 !== 'function' || f0._asi) return; A[nom] = function () { const r = f0.apply(this, arguments); if (W) setTimeout(render, 60); return r; }; A[nom]._asi = true; };
  envolver('ubicarFinca');

  /* ---- Inicio: tarjeta del asistente (se agrega; no reemplaza nada) ---- */
  function cardAsistente() {
    const e = st(), P = A.P; if (e.completo && e.a.terminado) return `<section class="card card-asistente" id="card-asistente"><div class="card-h"><h3>Asistente de inicio</h3></div><p class="small">Completaste los 5 pasos. Puedes repasarlos cuando quieras.</p><div class="row"><button class="btn sm" data-asi-abrir type="button">Abrir el asistente</button></div></section>`;
    return `<section class="card card-asistente" id="card-asistente"><div class="card-h"><h3>${ico('ok')} Asistente de inicio</h3></div>
      <p class="small">En 5 pasos dejas la finca lista: ubicación, sectores, agua, clima y método de Kc. ${e.a.saltado ? 'Lo omitiste: puedes retomarlo.' : ''} Llevas <b>${e.hechos} de ${e.total}</b>.</p>
      <div class="row wrap">${PASOS.map((p, i) => `<span class="chip sm ${e.ok[i] ? 'verde' : ''}">${e.ok[i] ? '✓ ' : ''}${esc(p.t)}</span>`).join('')}</div>
      <div class="row"><button class="btn primary" data-asi-abrir type="button">${e.hechos ? 'Continuar el asistente' : 'Empezar el asistente'}</button></div></section>`;
  }
  const vi = A.vistas.inicio;
  if (vi && !vi._asi224) {
    vi._asi224 = true; const r0 = vi.render;
    vi.render = function (el) {
      const out = r0.apply(this, arguments);
      try { const h = el.querySelector('.hero'); if (h && !el.querySelector('#card-asistente')) { h.insertAdjacentHTML('afterend', cardAsistente()); const b = el.querySelector('[data-asi-abrir]'); if (b) b.onclick = () => abrir(); } } catch (e) { console.error('asistente', e); }
      return out;
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
