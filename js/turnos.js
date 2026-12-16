/* Water Budget v2.37 · Turnos de riego (interfaz): operación del riego por sector, cabezales y calendario por día.
 * El cálculo vive en Engine.turnos (js/engine.js). Aquí solo se piden y se muestran los datos. Con los campos nuevos vacíos todo funciona como antes. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine;
  const { $, $$, esc, n0, ico, toast, card } = A;
  const DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], DIAS_ORDEN = [1, 2, 3, 4, 5, 6, 0];
  const COL_CAB = ['var(--verde)', 'var(--agua)', 'var(--tierra)', 'var(--coral)', '#6B4FA0', '#2E7D6B'];
  const num = v => { const x = E.num(v); return isFinite(x) ? x : NaN; };
  const NOTA_MANUAL = 'La plataforma solo programará este sector dentro de este horario, porque alguien debe abrir y cerrar la llave.';

  /* ---------- Sector: «Operación del riego» ---------- */
  A.operacionSectorHtml = function (s) {
    const auto = E.caudalSectorAuto(s), manual = s.tipoLlave === 'manual', vm = E.ventanaManual(s), cabs = E.cabezalesCfg(A.P);
    const dl = `dl-cab-${s.id}`, qAuto = n0(auto, 1);
    return `<div class="det-op" data-sid="${s.id}"><h4>Operación del riego</h4><div class="fgrid">
      <label class="fld"><span>Caudal del sector <i class="q" tabindex="0" data-tip="Agua que consume el sector mientras riega. Si lo dejas vacío, se calcula con el marco y los goteros: emisores por ha (10.000 / (entre hilera × distancia de goteros)) × líneas × caudal del gotero × área. Si escribes un valor (por ejemplo, el que mides en el medidor), manda el tuyo. Sirve para decidir cuántos sectores pueden regar a la vez.">?</i></span><div class="inp"><input type="number" min="0" step="any" data-op="caudalSector" value="${esc(s.caudalSector ?? '')}" placeholder="Automático: ${qAuto} m³/h"><em>m³/h</em></div><small data-op-auto>Automático: ${qAuto} m³/h</small></label>
      <label class="fld"><span>Llave de riego</span><div class="inp"><select data-op="tipoLlave"><option value="automatica" ${manual ? '' : 'selected'}>Automática (válvula eléctrica)</option><option value="manual" ${manual ? 'selected' : ''}>Manual (hay que abrirla en terreno)</option></select></div></label>
      <label class="fld"><span>Cabezal <i class="q" tabindex="0" data-tip="Cabezal o bomba que alimenta este sector. Los cabezales y su caudal máximo se definen en Programa → Operación de cabezales.">?</i></span><div class="inp"><input type="text" maxlength="60" list="${dl}" data-op="cabezal" value="${esc(s.cabezal ?? '')}" placeholder="Cabezal principal"><datalist id="${dl}">${cabs.map(c => `<option value="${esc(c.nombre)}">`).join('')}</datalist></div></label></div>
      ${manual ? `<div class="op-manual"><div class="fgrid"><label class="fld"><span>Desde</span><div class="inp"><input type="time" data-op="vm-inicio" value="${vm.inicio}"></div></label><label class="fld"><span>Hasta</span><div class="inp"><input type="time" data-op="vm-fin" value="${vm.fin}"></div></label></div>
        <div class="op-dias" role="group" aria-label="Días en que alguien puede abrir la llave">${DIAS_ORDEN.map(d => `<label class="chk"><input type="checkbox" data-op-dia="${d}" ${vm.dias.includes(d) ? 'checked' : ''}><span>${DIAS_CORTO[d]}</span></label>`).join('')}</div>
        <p class="muted small">${NOTA_MANUAL}</p></div>` : ''}</div>`;
  };
  A.enlazarOperacion = function (el) {
    $$('.det-op', el).forEach(div => {
      if (div._op) return; div._op = true;
      const s = A.P.sectores.find(x => x.id === div.dataset.sid); if (!s) return;
      const redibujar = () => { const nuevo = document.createElement('div'); nuevo.innerHTML = A.operacionSectorHtml(s); div.replaceWith(nuevo.firstElementChild); A.enlazarOperacion(el); };
      const vm = () => { s.ventanaManual = Object.assign({}, E.ventanaManual(s)); return s.ventanaManual; };
      div.addEventListener('change', e => {
        const i = e.target, k = i.dataset.op;
        if (k === 'caudalSector') { const v = num(i.value); s.caudalSector = i.value === '' || !(v > 0) ? '' : v; if (i.value !== '' && !(v > 0)) i.value = ''; }
        else if (k === 'tipoLlave') { s.tipoLlave = i.value === 'manual' ? 'manual' : 'automatica'; if (s.tipoLlave === 'manual' && !s.ventanaManual) vm(); A.cambio(); return redibujar(); }
        else if (k === 'cabezal') s.cabezal = i.value.trim().slice(0, 60);
        else if (k === 'vm-inicio' || k === 'vm-fin') {
          const w = vm(), n = k === 'vm-inicio' ? 'inicio' : 'fin', ant = w[n]; w[n] = i.value || ant;
          if (w.fin <= w.inicio) { w[n] = ant; i.value = ant; return toast('La hora de término debe ser posterior a la de inicio', 'error'); }
        } else if (i.dataset.opDia !== undefined) { const w = vm(), d = +i.dataset.opDia; w.dias = i.checked ? [...new Set([...w.dias, d])].sort() : w.dias.filter(x => x !== d); }
        else return;
        A.cambio();
      });
      const ex = div.closest('.det-extra');
      if (ex && !ex._opAuto) { ex._opAuto = true; ex.addEventListener('change', e => { if (!e.target.dataset || e.target.dataset.s === undefined) return; const q = n0(E.caudalSectorAuto(s), 1), inp = $('[data-op="caudalSector"]', ex); if (inp) inp.placeholder = `Automático: ${q} m³/h`; const sm = $('[data-op-auto]', ex); if (sm) sm.textContent = `Automático: ${q} m³/h`; }); }
    });
  };

  /* ---------- Programa: «Operación de cabezales» ---------- */
  const CAB_DEF = () => ({ nombre: 'Cabezal principal', caudalMax: '', inicio: '00:00', fin: '24:00' });
  const lista = () => { const pr = A.P.programa = A.P.programa || {}; if (!Array.isArray(pr.cabezales)) pr.cabezales = [CAB_DEF()]; return pr.cabezales; };
  function filasCab() {
    const L = Array.isArray(A.P.programa && A.P.programa.cabezales) ? A.P.programa.cabezales : [CAB_DEF()];
    return L.map((c, i) => `<tr data-cab="${i}"><td><input type="text" maxlength="60" data-cf="nombre" value="${esc(c.nombre ?? '')}" aria-label="Nombre del cabezal"></td><td><input type="number" min="0" step="any" data-cf="caudalMax" value="${esc(c.caudalMax ?? '')}" placeholder="Sin límite" aria-label="Caudal máximo (m³/h)"></td><td><input type="text" inputmode="numeric" maxlength="5" data-cf="inicio" value="${esc(c.inicio ?? '00:00')}" placeholder="00:00" aria-label="Hora de inicio"></td><td><input type="text" inputmode="numeric" maxlength="5" data-cf="fin" value="${esc(c.fin ?? '24:00')}" placeholder="24:00" aria-label="Hora de término"></td><td><button class="icon-btn" type="button" data-cab-del="${i}" title="Quitar esta fila" aria-label="Quitar cabezal">${ico('basura')}</button></td></tr>`).join('');
  }
  A.cabezalesCardHtml = function () {
    const L0 = Array.isArray(A.P.programa && A.P.programa.cabezales) ? A.P.programa.cabezales : [], abierto = L0.length > 1 || L0.some(c => +c.caudalMax > 0);   // v2.39: abierto solo si ya hay caudal máximo o más de un cabezal
    return `<div data-out="cabezales">${card('Operación de cabezales', `<details class="det-cab" ${abierto ? 'open' : ''}><summary class="link">Cabezales y bomba (opcional)</summary><p class="muted small">Cada cabezal (bomba y filtros) entrega un caudal máximo. Con él, la plataforma decide qué sectores pueden regar juntos en «Turnos de riego». Si dejas el caudal vacío, el límite es el número de sectores que riegan a la vez de «Criterios».</p>
      <div class="tabla-wrap"><table class="tbl edit cab-tbl"><thead><tr><th>Cabezal</th><th>Caudal máx. (m³/h)</th><th>Desde</th><th>Hasta</th><th></th></tr></thead><tbody data-cab-filas>${filasCab()}</tbody></table></div>
      <div class="row wrap"><button class="btn sm" type="button" data-cab-add>${ico('mas')} Agregar cabezal</button>${A.fld('Minutos entre cerrar un sector y abrir otro', 'programa.cambioMin', { unit: 'min', step: 1, ph: '0', help: 'Tiempo que toma cerrar una llave y abrir la siguiente en el mismo cabezal. Con 0 se asume que el cambio es inmediato.' })}</div>
      <h4>Horario punta eléctrico (opcional)</h4><p class="muted small">Si la bomba funciona con electricidad, puedes evitar regar en las horas punta de los meses que elijas. Los riegos de los sectores de ese cabezal se programan fuera de ese horario.</p><div data-punta-lista>${puntaHtml()}</div></details>`)}</div>`;
  };
  const NOMBRE_MES = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  /** v2.39 · «Evitar horario punta» por cabezal: casilla + desde/hasta + meses */
  function puntaHtml() {
    const L = Array.isArray(A.P.programa && A.P.programa.cabezales) ? A.P.programa.cabezales : [CAB_DEF()], cfg = E.cabezalesCfg(A.P);
    return L.map((c, i) => {
      const p = E.puntaCfg(c.punta), hm_ = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
      const act = !!(c.punta && c.punta.activo);
      return `<div class="det-punta" data-punta="${i}"><label class="chk"><input type="checkbox" data-pu="activo" ${act ? 'checked' : ''}><span>Evitar horario punta eléctrico · ${esc(c.nombre || cfg[i] && cfg[i].nombre || 'Cabezal')}</span></label>
        ${act ? `<div class="fgrid"><label class="fld"><span>Desde</span><div class="inp"><input type="time" data-pu="desde" value="${hm_(p.desde)}"></div></label><label class="fld"><span>Hasta</span><div class="inp"><input type="time" data-pu="hasta" value="${hm_(p.hasta)}"></div></label></div>
        <div class="op-dias" role="group" aria-label="Meses con horario punta">${NOMBRE_MES.slice(1).map((m, k) => `<label class="chk"><input type="checkbox" data-pu-mes="${k + 1}" ${p.meses.includes(k + 1) ? 'checked' : ''}><span>${m}</span></label>`).join('')}</div>` : ''}</div>`;
    }).join('');
  }
  A.enlazarCabezales = function (el) {
    const cont = $('[data-out="cabezales"]', el); if (!cont || cont._cab) return; cont._cab = true;
    const norm = (v, def) => { const m = /^\s*(\d{1,2})(?::?(\d{2}))?\s*$/.exec(String(v)); if (!m) return null; const h = +m[1], mi = +(m[2] || 0); return mi > 59 || h * 60 + mi > 1440 ? null : String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0'); };
    cont.addEventListener('change', e => {
      const i = e.target, tr = i.closest('tr[data-cab]'); if (!tr || i.dataset.cf === undefined) return;
      const L = lista(), c = L[+tr.dataset.cab], k = i.dataset.cf; if (!c) return;
      if (k === 'nombre') c.nombre = i.value.trim().slice(0, 60) || 'Cabezal principal';
      else if (k === 'caudalMax') { const v = num(i.value); c.caudalMax = i.value === '' || !(v > 0) ? '' : v; if (c.caudalMax === '') i.value = ''; }
      else { const v = norm(i.value); if (v == null) { i.value = c[k] || (k === 'inicio' ? '00:00' : '24:00'); return toast('Escribe la hora como HH:MM (00:00 a 24:00)', 'error'); } c[k] = v; i.value = v; if (hmMin(c.fin) <= hmMin(c.inicio)) toast('El horario del cabezal debe terminar después de la hora de inicio; mientras tanto se usa todo el día', 'error'); }
      A.cambio();
    });
    const hmMin = s => { const m = /^(\d+):(\d+)$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : 0; };
    const redibujar = () => { $('[data-cab-filas]', cont).innerHTML = filasCab(); const pl = $('[data-punta-lista]', cont); if (pl) pl.innerHTML = puntaHtml(); };
    cont.addEventListener('change', e => {   // v2.39 · horario punta por cabezal
      const i = e.target, div = i.closest('[data-punta]'); if (!div) return;
      const c = lista()[+div.dataset.punta]; if (!c) return;
      const p = c.punta = Object.assign({ activo: false, desde: '18:00', hasta: '23:00', meses: E.PUNTA_MESES_DEF.slice() }, c.punta || {});
      if (i.dataset.pu === 'activo') { p.activo = i.checked; const pl = $('[data-punta-lista]', cont); pl.innerHTML = puntaHtml(); }
      else if (i.dataset.pu === 'desde' || i.dataset.pu === 'hasta') { if (!i.value) { i.value = p[i.dataset.pu]; return; } p[i.dataset.pu] = i.value; if (p.desde === p.hasta) toast('El horario punta debe tener hora de inicio y término distintas; mientras tanto no se aplica', 'error'); }
      else if (i.dataset.puMes !== undefined) { const m = +i.dataset.puMes; p.meses = i.checked ? [...new Set([...p.meses, m])].sort((a, b) => a - b) : p.meses.filter(x => x !== m); }
      else return;
      A.cambio();
    });
    cont.addEventListener('click', e => {
      const add = e.target.closest('[data-cab-add]'), del = e.target.closest('[data-cab-del]');
      if (add) { const L = lista(); L.push(Object.assign(CAB_DEF(), { nombre: 'Cabezal ' + (L.length + 1) })); redibujar(); A.cambio(); }
      if (del) { const L = lista(); L.splice(+del.dataset.cabDel, 1); redibujar(); A.cambio(); }
    });
  };

  /* ---------- Programa: tarjeta «Turnos de riego · Semana N» ---------- */
  const horaH = m => { const h = Math.floor(m / 60); return (h < 10 ? '0' : '') + h; };
  /* v2.38 · Turno del canal de un día: tramos [inicio, fin] en minutos (incluye lo que viene del día anterior si el turno cruza la medianoche) */
  const hmMinC = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : 480; };
  const minHM = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  function tramosCanal(o, fecha) {
    if (!o || !o.calTurnos || !o.calTurnos.activo) return [];
    const c = E.calTurnosCfg(o), h = Math.round(E.calTurnosHoras(o) * 60), i0 = hmMinC(c.horaInicio), out = [];
    if (E.fechasTurnoCanal(o, fecha, fecha).length) out.push({ i: i0, f: Math.min(1440, i0 + h), fin: minHM(i0 + h), propio: true });
    const ayer = E.addDays(fecha, -1);
    if (i0 + h > 1440 && E.fechasTurnoCanal(o, ayer, ayer).length) out.push({ i: 0, f: Math.min(1440, i0 + h - 1440), fin: minHM(i0 + h), propio: false });
    return out;
  }
  function ganttDia(d, cabs, canal) {
    canal = canal || [];
    const sects = []; d.bloques.forEach(b => { if (!sects.includes(b.sectorId)) sects.push(b.sectorId); });
    const pc = m => (m / 14.4).toFixed(3) + '%', ticks = [0, 3, 6, 9, 12, 15, 18, 21, 24];
    const ejes = `<div class="gt-row gt-eje"><div class="gt-lab"></div><div class="gt-track">${ticks.map(h => `<span class="gt-tick" style="left:${(h / 24 * 100).toFixed(2)}%">${String(h).padStart(2, '0')}:00</span>`).join('')}</div></div>`;
    const filas = sects.map(id => {
      const bs = d.bloques.filter(b => b.sectorId === id), b0 = bs[0];
      const banda = b0.manual && b0.ventana ? (() => { const i = E.ventanaManual({ ventanaManual: b0.ventana }), a = +i.inicio.slice(0, 2) * 60 + +i.inicio.slice(3), f = +i.fin.slice(0, 2) * 60 + +i.fin.slice(3); return `<div class="gt-band" style="left:${pc(a)};width:${pc(f - a)}" title="Horario de la llave manual ${i.inicio}–${i.fin}"></div>`; })() : '';
      const barras = bs.map(b => { const ci = Math.max(0, cabs.findIndex(c => c.nombre === b.cabezal)); return `<div class="gt-bar ${b.manual ? 'man' : ''}" style="left:${pc(b.iMin)};width:${pc(b.fMin - b.iMin)};background:${COL_CAB[ci % COL_CAB.length]}" title="${esc(b.nombre)} · ${b.inicio}–${b.fin} · ${esc(b.cabezal)} · ${n0(b.caudal, 1)} m³/h${b.movido ? ' · movido desde el ' + b.movido.deNombre : ''}">${b.manual ? ico('llave') : ''}<span>${b.inicio}–${b.fin}</span></div>`; }).join('');
      const bandaCanal = canal.map(t => `<div class="gt-canal" style="left:${pc(t.i)};width:${pc(t.f - t.i)}" title="Turno del canal ${minHM(t.i)}–${t.fin}"></div>`).join('');
      return `<div class="gt-row"><div class="gt-lab"><b>${esc(b0.nombre)}</b>${b0.manual ? ` <span class="chip sm sol" title="Llave manual">${ico('llave')} Manual</span>` : ''}${bs.some(b => b.movido) ? ' <span class="chip sm" title="Movido a este día para respetar los días de la llave manual">Movido</span>' : ''}</div><div class="gt-track">${bandaCanal}${banda}${barras}</div></div>`;
    }).join('');
    return `<div class="gt-scroll"><div class="gt-in">${ejes}${filas}</div></div>`;
  }
  A.turnosCardHtml = function (R, i) {
    const P = A.P, w = R.semanas[i], res = E.turnos(P, R.prog, i, { inicio: w.inicio }), cabs = E.cabezalesCfg(P);
    const disp = cabs.every(c => c.caudalMax > 0) ? cabs.reduce((s, c) => s + c.caudalMax, 0) : null;
    const hay = res.dias.some(d => d.bloques.length), cabTxt = res.cabezales.map(c => `${esc(c.nombre)}: ${n0(c.pico, 1)}${c.caudalMax ? ' de ' + n0(c.caudalMax, 1) : ''} m³/h`).join(' · ');
    const kpis = `<div class="kpis">
      <div class="kpi agua">${ico('sectores')}<div><small>Sectores al unísono (máx.)</small><b>${res.maxSimultaneos}</b><span>${res.cabezales.some(c => c.sectoresMax) ? 'Límite en Criterios: ' + n0(+P.programa.sectoresSimultaneos || 1) : 'Limitado por el caudal'}</span></div></div>
      <div class="kpi ${disp != null && res.picoTotal > disp ? 'coral' : 'verde'}">${ico('agua')}<div><small>Caudal pico / disponible (m³/h)</small><b>${n0(res.picoTotal, 1)} / ${disp != null ? n0(disp, 1) : '–'}</b><span>${cabTxt}</span></div></div>
      <div class="kpi sol">${ico('llave')}<div><small>Llaves manuales</small><b>${res.llavesManuales}</b><span>${res.llavesManuales ? 'Alguien debe abrirlas y cerrarlas' : 'Todas son automáticas'}</span></div></div>
      <div class="kpi ${res.conflictos.length ? 'coral' : 'verde'}">${ico(res.conflictos.length ? 'demanda' : 'ok')}<div><small>Conflictos</small><b>${res.conflictos.length}</b><span>${res.conflictos.length ? 'Riegos que no caben' : 'Todo cabe en los horarios'}</span></div></div></div>`;
    const leyenda = cabs.length > 1 ? `<p class="small gt-ley">${cabs.map((c, k) => `<span class="gt-sw" style="background:${COL_CAB[k % COL_CAB.length]}"></span>${esc(c.nombre)}`).join(' &nbsp; ')}</p>` : '';
    const dias = res.dias.filter(d => d.bloques.length).map(d => {
      const ins = E.instruccionesDia(d), mov = d.bloques.filter(b => b.movido), tc = tramosCanal(P.oferta, d.fecha);
      const lineaCanal = tc.length ? `<p class="small tn-canal">${ico('agua')} <b>Turno del canal:</b> ${tc.map(t => `${minHM(t.i)}–${t.fin}`).join(' y ')} · conviene regar en este horario para usar el agua directo, sin pasar por el tranque</p>` : '';
      return `<div class="tn-dia"><h4>${esc(E.DIAS_NOMBRE[new Date(Date.parse(d.fecha + 'T00:00:00Z')).getUTCDay()].replace(/^./, c => c.toUpperCase()))} ${E.fmtCorta(d.fecha)} <small class="muted">· ${d.bloques.length} riego${d.bloques.length === 1 ? '' : 's'}</small></h4>${lineaCanal}${ganttDia(d, cabs, tc)}
        <p class="tn-ins small">${ins.map(x => `<span class="${x.manual ? 'man' : ''}"><b>${x.hora}</b> ${x.accion} ${esc(x.sectores.length <= 1 ? x.sectores[0] : x.sectores.slice(0, -1).join(', ') + ' y ' + x.sectores[x.sectores.length - 1])}</span>`).join(' · ')}</p>
        ${mov.map(b => `<p class="muted small">${esc(b.nombre)} se riega el ${b.movido.aNombre} en vez del ${b.movido.deNombre}, porque ese día no hay quien abra la llave manual.</p>`).join('')}</div>`;
    }).join('');
    const sinRiego = res.dias.filter(d => !d.bloques.length).map(d => d.nombreDia.slice(0, 3)).join(', ');
    const conf = res.conflictos.length ? `<div class="aviso coral"><b>No caben ${res.conflictos.length} riego${res.conflictos.length === 1 ? '' : 's'}:</b><ul>${res.conflictos.map(c => `<li><b>${esc(c.sector)}</b> · ${esc(c.diaNombre)} ${E.fmtCorta(c.dia)}: ${esc(c.motivo)}. <i>${esc(c.sugerencia)}.</i></li>`).join('')}</ul></div>` : '';
    const adv = res.advertencias.length === 1 ? `<div class="aviso sol small">${esc(res.advertencias[0].texto)}</div>` : res.advertencias.length ? `<div class="aviso sol small"><b>${res.advertencias.length} sectores tienen más caudal que el de su cabezal</b> y regarán con menos presión de la diseñada: ${esc(res.advertencias.map(a => a.sector).join(', '))}. Considera dividirlos en subsectores o revisar el caudal máximo.</div>` : '';
    const grupos = res.cabezales.map(c => { const g = res.gruposPosibles[c.nombre]; return g && g.de ? `<li><b>${esc(c.nombre)}</b>: hasta ${g.n} sector${g.n === 1 ? '' : 'es'} a la vez${g.n ? ' (' + esc(g.sectores.join(', ')) + ', ' + n0(g.caudal, 1) + ' m³/h)' : ''}</li>` : ''; }).join('');
    return card(`Turnos de riego · Semana ${i + 1}`, `<p class="aviso agua small"><b>Cómo se arma.</b> La frecuencia y la duración de cada riego salen del plan (criterio ETc máxima semanal). Esta tarjeta solo ordena <b>cuándo</b> riega cada sector dentro del día, para que los sectores que riegan juntos quepan en el caudal del cabezal y las llaves manuales se abran dentro de su horario. Configura los cabezales en «Operación de cabezales» y cada sector en Sectores → ficha → «Operación del riego».</p>
      ${kpis}${hay ? leyenda + dias : '<p class="muted">Esta semana no hay riegos que ordenar.</p>'}${hay && sinRiego ? `<p class="muted small">Sin riego: ${sinRiego}.</p>` : ''}${conf}${adv}
      ${grupos ? `<details class="small"><summary>Cuántos sectores pueden regar juntos</summary><ul>${grupos}</ul></details>` : ''}
      <div class="row wrap"><button class="btn sm" type="button" data-tn-wa>${ico('subir')} Copiar para WhatsApp</button><button class="btn sm" type="button" data-tn-csv>${ico('bajar')} Descargar CSV</button></div>`, { id: 'card-turnos' });
  };
  function copiar(txt) {
    const respaldo = () => { const t = document.createElement('textarea'); t.value = txt; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } t.remove(); return ok; };
    return (async () => { try { await navigator.clipboard.writeText(txt); return true; } catch (e) { return respaldo(); } })();
  }
  /* ---------- v2.38 · Agua disponible: «Calendario de turnos del canal» ---------- */
  const NOTA_CAL = 'El volumen del mes no cambia: solo se reparte en los días y horas en que llega el turno. Así el balance muestra cuánta agua se puede regar directo, cuánta cabe en el tranque y cuánta se pierde.';
  function camposCal(o) {
    const c = E.calTurnosCfg(o), hDef = E.calTurnosHoras({ horasTurno: o.horasTurno });
    const act = `<label class="chk"><input type="checkbox" data-ct="activo" ${c.activo ? 'checked' : ''}><span>Usar calendario de turnos del canal</span></label>`;
    if (!c.activo) return act + `<p class="muted small">${NOTA_CAL}</p>`;
    const cuando = c.tipo === 'ciclo'
      ? `<label class="fld"><span>Fecha del primer turno</span><div class="inp"><input type="date" data-ct="desde" value="${esc(c.desde)}"></div></label><label class="fld"><span>Cada cuántos días</span><div class="inp"><input type="number" min="1" max="60" step="1" data-ct="cadaDias" value="${c.cadaDias}"><em>días</em></div></label>`
      : `<div class="fld"><span>Días de la semana</span><div class="op-dias" role="group" aria-label="Días en que llega el turno">${DIAS_ORDEN.map(d => `<label class="chk"><input type="checkbox" data-ct-dia="${d}" ${c.dias.includes(d) ? 'checked' : ''}><span>${DIAS_CORTO[d]}</span></label>`).join('')}</div></div>`;
    return `${act}<div class="fgrid">
      <label class="fld"><span>Los turnos llegan…</span><div class="inp"><select data-ct="tipo"><option value="dias" ${c.tipo === 'dias' ? 'selected' : ''}>Ciertos días de la semana</option><option value="ciclo" ${c.tipo === 'ciclo' ? 'selected' : ''}>Cada cierto número de días</option></select></div></label>
      ${cuando}
      <label class="fld"><span>Hora de inicio</span><div class="inp"><input type="time" data-ct="horaInicio" value="${esc(c.horaInicio)}"></div></label>
      <label class="fld"><span>Duración de cada turno <i class="q" tabindex="0" data-tip="Horas que dura el turno. Si lo dejas vacío se usan las «Horas de cada turno» del canal (o 24 h si tampoco están).">?</i></span><div class="inp"><input type="number" min="0" max="24" step="any" data-ct="horas" value="${esc(c.horas)}" placeholder="${n0(hDef, 1)}"><em>h</em></div></label></div>
      <p class="muted small">${NOTA_CAL}</p>`;
  }
  A.calTurnosCardHtml = function (o) {
    return card('Calendario de turnos del canal', `<div data-out="calturnos">${camposCal(o)}</div><div data-out="calturnos-res"></div>`, { cls: 'span2', id: 'card-cal-turnos' });
  };
  A.enlazarCalTurnos = function (el) {
    const cont = $('[data-out="calturnos"]', el); if (!cont || cont._ct) return; cont._ct = true;
    const P = A.P, o = P.oferta;
    const ct = () => { if (!o.calTurnos) o.calTurnos = Object.assign({}, E.calTurnosCfg(o), { desde: '' }); return o.calTurnos; };
    cont.addEventListener('change', e => {
      const i = e.target, c = ct(); let redibujar = false;
      if (i.dataset.ctDia !== undefined) { const d = +i.dataset.ctDia, cur = Array.isArray(c.dias) ? c.dias : []; c.dias = i.checked ? [...new Set([...cur, d])].sort() : cur.filter(x => x !== d); }
      else if (i.dataset.ct === 'activo') { c.activo = i.checked; redibujar = true; }
      else if (i.dataset.ct === 'tipo') { c.tipo = i.value === 'ciclo' ? 'ciclo' : 'dias'; if (c.tipo === 'ciclo' && !c.desde) c.desde = P.finca.inicio; redibujar = true; }
      else if (i.dataset.ct === 'cadaDias') { const v = Math.round(num(i.value)); c.cadaDias = v >= 1 ? Math.min(v, 60) : 7; i.value = c.cadaDias; }
      else if (i.dataset.ct === 'horas') { const v = num(i.value); c.horas = i.value === '' || !(v > 0) ? '' : Math.min(v, 24); if (c.horas === '') i.value = ''; }
      else if (i.dataset.ct === 'horaInicio') { c.horaInicio = i.value || '08:00'; }
      else if (i.dataset.ct === 'desde') { c.desde = i.value; }
      else return;
      if (redibujar) cont.innerHTML = camposCal(o);
      A.cambio();
    });
  };
  /** Tabla por semana y KPIs del balance de turnos (se llama cada vez que se recalcula) */
  A.calTurnosSalida = function (el) {
    const out = $('[data-out="calturnos-res"]', el); if (!out) return;
    const R = A.R, o = A.P.oferta;
    if (!o.calTurnos || !o.calTurnos.activo || !R || !R.sim) { out.innerHTML = ''; return; }
    if (!R.sim.calendario) { out.innerHTML = '<p class="aviso sol small">Con estos datos no hay ninguna fecha de turno dentro de la temporada. Revisa los días de la semana, o la fecha del primer turno y cada cuántos días.</p>'; return; }
    const rows = R.sim.rows, sem = R.semanas, of = R.of;
    const llega = of.map(w => E.sum((w.turnos || []).map(t => t.m3))), T = E.sum(llega), pc = v => T > 0 ? n0(v / T * 100, 0) + '%' : '–';
    const tr = rows.map((r, i) => `<tr><td>${esc(sem[i].label)} <small class="muted">${E.fmtCorta(sem[i].inicio)}</small></td><td>${(of[i].turnos || []).length ? of[i].turnos.map(t => `${E.fmtCorta(t.fecha)} ${t.horaInicio}`).join(', ') : '–'}</td><td>${n0(llega[i])}</td><td>${n0(r.directo)}</td><td>${n0(r.aTranque)}</td><td>${n0(r.perdidaTurno)}</td></tr>`).join('');
    const sinMes = of.some(w => w.mesSinTurno) ? '<p class="muted small">En los meses sin ningún turno el volumen se reparte todos los días, como antes.</p>' : '';
    out.innerHTML = `<h4>Balance de los turnos</h4><div class="kpis">
      <div class="kpi agua">${ico('agua')}<div><small>Llega por canal</small><b>${n0(T)} m³</b><span>En turnos</span></div></div>
      <div class="kpi verde">${ico('ok')}<div><small>Regado directo</small><b>${n0(R.sim.directo)} m³</b><span>${pc(R.sim.directo)} del agua que llega</span></div></div>
      <div class="kpi lila">${ico('agua')}<div><small>Guardado en tranque</small><b>${n0(R.sim.aTranque)} m³</b><span>${pc(R.sim.aTranque)} del agua que llega</span></div></div>
      <div class="kpi ${R.sim.perdidaTurno > 0.05 * T ? 'coral' : 'verde'}">${ico('clima')}<div><small>Se pierde</small><b>${n0(R.sim.perdidaTurno)} m³</b><span>${pc(R.sim.perdidaTurno)} del agua que llega</span></div></div></div>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Semana</th><th>Turnos</th><th>m³ que llegan</th><th>Regado directo</th><th>Al tranque</th><th>Perdido</th></tr></thead><tbody>${tr}<tr class="tot"><td>Total</td><td></td><td>${n0(T)}</td><td>${n0(R.sim.directo)}</td><td>${n0(R.sim.aTranque)}</td><td>${n0(R.sim.perdidaTurno)}</td></tr></tbody></table></div>${sinMes}`;
  };
  A.pintarTurnos = function (cont, R, i) {
    if (!cont || !R || !R.semanas[i]) return;
    let res; try { cont.innerHTML = A.turnosCardHtml(R, i); res = E.turnos(A.P, R.prog, i, { inicio: R.semanas[i].inicio }); }
    catch (e) { console.warn('turnos', e); cont.innerHTML = ''; return; }
    const w = R.semanas[i], tit = `Turnos de riego · Semana ${i + 1} · ${E.fmtCorta(w.inicio)} al ${E.fmtCorta(w.fin)}${A.P.finca && A.P.finca.nombre ? ' · ' + A.P.finca.nombre : ''}`;
    const wa = $('[data-tn-wa]', cont), csv = $('[data-tn-csv]', cont);
    if (wa) wa.onclick = async () => toast(await copiar(E.textoTurnos(res, tit)) ? 'Texto copiado: pégalo en WhatsApp' : 'No se pudo copiar el texto', 'ok');
    if (csv) csv.onclick = () => IO.download(`Turnos_riego_semana_${i + 1}_${w.inicio}.csv`, '﻿' + E.csvTurnos(res), 'text/csv;charset=utf-8');
  };
})(window);
