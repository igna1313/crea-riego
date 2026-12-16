/* CREA RIEGO v2.37 · Turnos de riego (interfaz): operación del riego por sector, cabezales y calendario por día.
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
    return `<div data-out="cabezales">${card('Operación de cabezales', `<p class="muted small">Cada cabezal (bomba y filtros) entrega un caudal máximo. Con él, la plataforma decide qué sectores pueden regar juntos en «Turnos de riego». Si dejas el caudal vacío, el límite es el número de sectores que riegan a la vez de «Criterios».</p>
      <div class="tabla-wrap"><table class="tbl edit cab-tbl"><thead><tr><th>Cabezal</th><th>Caudal máx. (m³/h)</th><th>Desde</th><th>Hasta</th><th></th></tr></thead><tbody data-cab-filas>${filasCab()}</tbody></table></div>
      <div class="row wrap"><button class="btn sm" type="button" data-cab-add>${ico('mas')} Agregar cabezal</button>${A.fld('Minutos entre cerrar un sector y abrir otro', 'programa.cambioMin', { unit: 'min', step: 1, ph: '0', help: 'Tiempo que toma cerrar una llave y abrir la siguiente en el mismo cabezal. Con 0 se asume que el cambio es inmediato.' })}</div>`)}</div>`;
  };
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
    const redibujar = () => { $('[data-cab-filas]', cont).innerHTML = filasCab(); };
    cont.addEventListener('click', e => {
      const add = e.target.closest('[data-cab-add]'), del = e.target.closest('[data-cab-del]');
      if (add) { const L = lista(); L.push(Object.assign(CAB_DEF(), { nombre: 'Cabezal ' + (L.length + 1) })); redibujar(); A.cambio(); }
      if (del) { const L = lista(); L.splice(+del.dataset.cabDel, 1); redibujar(); A.cambio(); }
    });
  };

  /* ---------- Programa: tarjeta «Turnos de riego · Semana N» ---------- */
  const horaH = m => { const h = Math.floor(m / 60); return (h < 10 ? '0' : '') + h; };
  function ganttDia(d, cabs) {
    const sects = []; d.bloques.forEach(b => { if (!sects.includes(b.sectorId)) sects.push(b.sectorId); });
    const pc = m => (m / 14.4).toFixed(3) + '%', ticks = [0, 3, 6, 9, 12, 15, 18, 21, 24];
    const ejes = `<div class="gt-row gt-eje"><div class="gt-lab"></div><div class="gt-track">${ticks.map(h => `<span class="gt-tick" style="left:${(h / 24 * 100).toFixed(2)}%">${String(h).padStart(2, '0')}:00</span>`).join('')}</div></div>`;
    const filas = sects.map(id => {
      const bs = d.bloques.filter(b => b.sectorId === id), b0 = bs[0];
      const banda = b0.manual && b0.ventana ? (() => { const i = E.ventanaManual({ ventanaManual: b0.ventana }), a = +i.inicio.slice(0, 2) * 60 + +i.inicio.slice(3), f = +i.fin.slice(0, 2) * 60 + +i.fin.slice(3); return `<div class="gt-band" style="left:${pc(a)};width:${pc(f - a)}" title="Horario de la llave manual ${i.inicio}–${i.fin}"></div>`; })() : '';
      const barras = bs.map(b => { const ci = Math.max(0, cabs.findIndex(c => c.nombre === b.cabezal)); return `<div class="gt-bar ${b.manual ? 'man' : ''}" style="left:${pc(b.iMin)};width:${pc(b.fMin - b.iMin)};background:${COL_CAB[ci % COL_CAB.length]}" title="${esc(b.nombre)} · ${b.inicio}–${b.fin} · ${esc(b.cabezal)} · ${n0(b.caudal, 1)} m³/h${b.movido ? ' · movido desde el ' + b.movido.deNombre : ''}">${b.manual ? ico('llave') : ''}<span>${b.inicio}–${b.fin}</span></div>`; }).join('');
      return `<div class="gt-row"><div class="gt-lab"><b>${esc(b0.nombre)}</b>${b0.manual ? ` <span class="chip sm sol" title="Llave manual">${ico('llave')} Manual</span>` : ''}${bs.some(b => b.movido) ? ' <span class="chip sm" title="Movido a este día para respetar los días de la llave manual">Movido</span>' : ''}</div><div class="gt-track">${banda}${barras}</div></div>`;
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
      const ins = E.instruccionesDia(d), mov = d.bloques.filter(b => b.movido);
      return `<div class="tn-dia"><h4>${esc(E.DIAS_NOMBRE[new Date(Date.parse(d.fecha + 'T00:00:00Z')).getUTCDay()].replace(/^./, c => c.toUpperCase()))} ${E.fmtCorta(d.fecha)} <small class="muted">· ${d.bloques.length} riego${d.bloques.length === 1 ? '' : 's'}</small></h4>${ganttDia(d, cabs)}
        <p class="tn-ins small">${ins.map(x => `<span class="${x.manual ? 'man' : ''}"><b>${x.hora}</b> ${x.accion} ${esc(x.sectores.length <= 1 ? x.sectores[0] : x.sectores.slice(0, -1).join(', ') + ' y ' + x.sectores[x.sectores.length - 1])}</span>`).join(' · ')}</p>
        ${mov.map(b => `<p class="muted small">${esc(b.nombre)} se riega el ${b.movido.aNombre} en vez del ${b.movido.deNombre}, porque ese día no hay quien abra la llave manual.</p>`).join('')}</div>`;
    }).join('');
    const sinRiego = res.dias.filter(d => !d.bloques.length).map(d => d.nombreDia.slice(0, 3)).join(', ');
    const conf = res.conflictos.length ? `<div class="aviso coral"><b>No caben ${res.conflictos.length} riego${res.conflictos.length === 1 ? '' : 's'}:</b><ul>${res.conflictos.map(c => `<li><b>${esc(c.sector)}</b> · ${esc(c.diaNombre)} ${E.fmtCorta(c.dia)}: ${esc(c.motivo)}. <i>${esc(c.sugerencia)}.</i></li>`).join('')}</ul></div>` : '';
    const adv = res.advertencias.length === 1 ? `<div class="aviso sol small">${esc(res.advertencias[0].texto)}</div>` : res.advertencias.length ? `<div class="aviso sol small"><b>${res.advertencias.length} sectores necesitan más caudal que el máximo de su cabezal</b>, así que cada uno riega solo: ${esc(res.advertencias.map(a => a.sector).join(', '))}. Revisa el caudal máximo del cabezal o el caudal de esos sectores.</div>` : '';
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
