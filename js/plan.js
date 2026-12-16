/* Water Budget · v2.24 · P21 · Plan vs aplicado.
 * En Programa de riego: por sector y semana, botón «Anotar riego aplicado» (un clic con lo planificado, o editable en horas o m³) que crea el registro
 * de riego en el cuaderno (A.agregarRegistro), y una tabla semanal plan vs aplicado con diferencia y acumulado.
 * El «aplicado» sale de los registros de riego del cuaderno (Engine.aplicadoRiego), igual que en Demanda; también se muestra en Demanda y en Comparar con histórico (temporada actual). */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine;
  const n = (v, d) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: 0 });
  const hm = h => { if (!isFinite(h) || h <= 0) return '0:00'; const t = Math.round(h * 60); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const hoyISO = () => new Date().toISOString().slice(0, 10);

  /** Índice de la semana en curso (clamp a la temporada) */
  function semHoy(R, hoy) { const i = R.semanas.findIndex(w => hoy >= w.inicio && hoy <= w.fin); return i >= 0 ? i : (hoy < R.semanas[0].inicio ? -1 : R.semanas.length - 1); }

  /** Lo que dice el plan para un sector y semana (con el ajuste del productor, si lo hay) */
  function valorPlan(P, R, sid, i) {
    const k = R.prog.findIndex(s => s.id === sid); if (k < 0) return null;
    const s = R.prog[k], x = s.semanas[i], fte = E.riego233 ? E.riego233.fuenteDe(P, sid) : 'manual'; // v2.33: la fuente de los riegos del sector (plataforma | histórico | ingresado)
    const a = fte === 'manual' ? ((P.programa || {}).ajustes || {})[sid + '|' + i] : null;
    let hv = null; if (fte === 'historico') { const sec = R.prog.map(q => (P.sectores || []).find(z => z.id === q.id) || { id: q.id }); hv = E.riego233.histSemanal(P, sec, R.semanas).H[k][i]; }
    const pr = !a && hv == null && x.practico ? x.practico : null; // v2.39 · plan práctico (riegos cortos juntados, misma agua)
    const riegos = a ? (+a.riegos || 0) : pr ? pr.riegos : x.riegos, tRiego = a ? (+a.tRiego || 0) : pr ? pr.tRiego : (hv != null && x.riegos > 0 && s.pp > 0 && s.area > 0 ? hv / (s.area * 10) / s.pp / x.riegos : x.tRiego), horas = riegos * tRiego;
    const m3 = a ? horas * s.pp * s.area * 10 : hv != null ? hv : x.m3;
    return { riegos, tRiego, horas, m3, mm: s.area > 0 ? m3 / (s.area * 10) : 0, ajustado: !!a, pp: s.pp, area: s.area };
  }
  /** Tabla plan vs aplicado por sector y semana, con diferencia (aplicado − plan) y acumulados. Las semanas futuras no cuentan para la diferencia acumulada. */
  function tabla(P, R, hoy) {
    hoy = hoy || hoyISO();
    const hasta = semHoy(R, hoy), sem = R.semanas;
    const sectores = R.prog.map(s => {
      const apl = E.aplicadoRiego(P, [s.id], sem), plan = sem.map((w, i) => valorPlan(P, R, s.id, i).m3);
      return fila(s.id, s.nombre, s.area, plan, apl.m3, apl.n, hasta, sem);
    });
    const suma = (arr, i) => arr.reduce((a, s) => a + s[i], 0);
    const finca = fila('todos', 'Toda la finca', sectores.reduce((a, s) => a + s.area, 0), sem.map((_, i) => suma(sectores.map(s => s.plan), i)), sem.map((_, i) => suma(sectores.map(s => s.aplicado), i)), sectores.reduce((a, s) => a + s.nRegistros, 0), hasta, sem);
    return { hoy, hasta, semanas: sem, sectores, finca };
  }
  function fila(id, nombre, area, plan, aplicado, nRegistros, hasta, sem) {
    let ap = 0, aa = 0;
    const filas = sem.map((w, i) => { const futura = i > hasta; if (!futura) { ap += plan[i]; aa += aplicado[i]; } return { i, label: w.label, inicio: w.inicio, fin: w.fin, plan: plan[i], aplicado: aplicado[i], dif: aplicado[i] - plan[i], planAc: ap, aplAc: aa, difAc: aa - ap, futura }; });
    const totPlan = plan.reduce((a, v) => a + v, 0);
    return { id, nombre, area, plan, aplicado, nRegistros, filas, totalPlan: totPlan, totalAplicado: aplicado.reduce((a, v) => a + v, 0), planAFecha: ap, aplicadoAFecha: aa, difAFecha: aa - ap, cumplimiento: ap > 0 ? aa / ap * 100 : null };
  }
  /** Registro de riego del cuaderno a partir del plan de un sector y semana. modo: 'plan' (lo planificado), 'horas' o 'm3' (valor editado). Devuelve null si la semana aún no empieza. */
  function registroDePlan(P, R, sid, i, hoy, o) {
    hoy = hoy || hoyISO(); o = o || {};
    const w = R.semanas[i], v = valorPlan(P, R, sid, i); if (!w || !v || w.inicio > hoy) return null;
    const fecha = o.fecha || (hoy < w.fin ? hoy : w.fin);
    const r = { tipo: 'riego', fecha, sectores: [sid], horas: '', mm: '', m3: '', nota: o.nota != null ? o.nota : `Anotado desde el Programa: ${w.label}${o.modo && o.modo !== 'plan' ? ' (valor editado)' : ` (${v.riegos} riego${v.riegos === 1 ? '' : 's'} de ${hm(v.tRiego)} h)`}` };
    const modo = o.modo || 'plan';
    if (modo === 'm3') r.m3 = +(+o.valor).toFixed(1);
    else if (modo === 'horas') r.horas = +(+o.valor).toFixed(2);
    else if (v.horas > 0 && v.horas <= 48) r.horas = +v.horas.toFixed(2); // el registro admite hasta 48 h: si el plan semanal es mayor se anota por volumen
    else r.m3 = +v.m3.toFixed(1);
    return r;
  }
  /** Filas para Excel */
  function filasExcel(T, sid) {
    const x = sid && sid !== 'todos' ? T.sectores.find(s => s.id === sid) : T.finca;
    return [['Semana', 'Inicio', 'Fin', 'Plan (m³)', 'Aplicado (m³)', 'Diferencia (m³)', 'Plan acumulado (m³)', 'Aplicado acumulado (m³)', 'Diferencia acumulada (m³)']].concat(x.filas.map(f => [f.label, f.inicio, f.fin, Math.round(f.plan), f.futura ? '' : Math.round(f.aplicado), f.futura ? '' : Math.round(f.dif), f.futura ? '' : Math.round(f.planAc), f.futura ? '' : Math.round(f.aplAc), f.futura ? '' : Math.round(f.difAc)]));
  }
  const API = { semHoy, valorPlan, tabla, registroDePlan, filasExcel };
  if (isNode) { module.exports = API; return; }
  root.Plan = API;

  const A = root.APP; if (!A) return;
  const { $, $$, esc, ico, toast, card, modal } = A;
  const C = root.Charts, COL = A.COL;
  const R_ = () => A.R, P_ = () => A.P;
  const T = () => tabla(A.P, A.R);

  /* ---- celda por sector en la tabla del plan semanal (la llama vistas3.js al dibujar cada fila) ---- */
  A.planCelda = function (s, i) {
    const P = A.P, R = A.R, w = R.semanas[i], v = valorPlan(P, R, s.id, i), hoy = hoyISO();
    const apl = E.aplicadoRiego(P, [s.id], R.semanas).m3[i];
    const ed = A.puedeAnotar ? A.puedeAnotar(s.id) : true;
    const dato = apl > 0 ? `<div class="pa-ap"><b>${n(apl)} m³</b> aplicados <small class="muted">(${n(v.m3 > 0 ? apl / v.m3 * 100 : 0)} % del plan)</small></div>` : '<div class="pa-ap muted small">Sin riego anotado</div>';
    if (w.inicio > hoy) return `<td class="apl">${dato}<span class="muted small">La semana aún no empieza</span></td>`;
    if (!ed) return `<td class="apl">${dato}</td>`;
    return `<td class="apl">${dato}<div class="pa-bt"><button type="button" class="btn sm" data-apl="${esc(s.id)}" title="Anota en el cuaderno el riego planificado: ${n(v.horas, 1)} h (${n(v.m3)} m³)">Anotar riego aplicado</button><button type="button" class="link small" data-apl-ed="${esc(s.id)}">Editar</button></div></td>`;
  };
  A.planTotal = function (i) {
    const P = A.P, R = A.R, ids = R.prog.map(s => s.id), apl = E.aplicadoRiego(P, ids, R.semanas).m3[i], plan = ids.reduce((a, id) => a + valorPlan(P, R, id, i).m3, 0);
    return apl > 0 ? `${n(apl)} m³ aplicados (${n(plan > 0 ? apl / plan * 100 : 0)} % del plan)` : '';
  };

  async function anotar(sid, i, editar) {
    const P = A.P, R = A.R, hoy = hoyISO(), w = R.semanas[i], v = valorPlan(P, R, sid, i), s = P.sectores.find(x => x.id === sid);
    if (!w || !v || !s) return;
    if (w.inicio > hoy) return toast('Esa semana aún no empieza: no se puede anotar riego.', 'error');
    const ya = E.aplicadoRiego(P, [sid], R.semanas).m3[i];
    let r;
    if (!editar && !(ya > 0)) r = registroDePlan(P, R, sid, i, hoy);
    else {
      const f0 = hoy < w.fin ? hoy : w.fin, st = { modo: 'horas', fecha: f0, horas: +v.horas.toFixed(2), m3: +v.m3.toFixed(1) };
      let el = null;
      const html = `<p class="small"><b>${esc(s.nombre)}</b> · ${esc(w.label)} (${esc(E.fmtCorta(w.inicio))} al ${esc(E.fmtCorta(w.fin))}). Plan: ${v.riegos} riego${v.riegos === 1 ? '' : 's'} de ${hm(v.tRiego)} h = <b>${n(v.horas, 1)} h</b> · <b>${n(v.m3)} m³</b>.${ya > 0 ? ` <span class="chip sm sol">Ya hay ${n(ya)} m³ anotados esta semana</span>` : ''}</p>
        <div class="fgrid"><label class="fld"><span>Fecha del riego</span><div class="inp"><input type="date" data-pa="fecha" min="${w.inicio}" max="${hoy < w.fin ? hoy : w.fin}" value="${f0}"></div></label>
        <label class="fld"><span>Anotar en</span><select data-pa="modo"><option value="horas">Horas de riego</option><option value="m3">Volumen (m³)</option></select></label>
        <label class="fld"><span data-pa-et>Horas de riego</span><div class="inp"><input type="number" step="any" min="0" data-pa="valor" value="${st.horas}"><em data-pa-un>h</em></div></label></div>
        <p class="muted small">Con las horas, la lámina se calcula con la precipitación del sistema del sector. Queda en el Cuaderno de campo como «Riego aplicado».</p><div class="aviso coral small" data-pa-err style="display:none"></div>`;
      const ok = await modal({
        titulo: 'Anotar riego aplicado', html, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Anotar riego', v: 'ok', cls: 'primary' }],
        onOpen: m => { const sel = $('[data-pa=modo]', m), val = $('[data-pa=valor]', m); sel.onchange = () => { const h = sel.value === 'horas'; val.value = h ? st.horas : st.m3; $('[data-pa-un]', m).textContent = h ? 'h' : 'm³'; $('[data-pa-et]', m).textContent = h ? 'Horas de riego' : 'Volumen'; }; },
        validar: (x, m) => { const modo = $('[data-pa=modo]', m).value, val = E.num($('[data-pa=valor]', m).value), fecha = $('[data-pa=fecha]', m).value; if (!isFinite(val) || val <= 0) { const e = $('[data-pa-err]', m); e.style.display = ''; e.textContent = 'Escribe un valor mayor que cero.'; return false; } el = { modo, valor: val, fecha }; }
      });
      if (ok !== 'ok' || !el) return;
      r = registroDePlan(P, R, sid, i, hoy, el);
    }
    if (!r) return;
    try { A.agregarRegistro(r); toast(`Riego anotado en el cuaderno: ${s.nombre} · ${w.label}`); }
    catch (e) { toast('No se pudo anotar: ' + e.message, 'error'); }
  }
  A.planAnotar = anotar;

  /* ---- tarjeta «Plan vs aplicado» en Programa ---- */
  function cardPlan() {
    const P = A.P, sel = A.temp.planSel && (A.temp.planSel === 'todos' || P.sectores.some(s => s.id === A.temp.planSel)) ? A.temp.planSel : 'todos';
    A.temp.planSel = sel;
    return `<section class="card" id="card-plan-apl"><div class="card-h"><h3>Plan vs aplicado</h3><div class="card-acc"><button class="btn sm" data-pa-xls type="button">${ico('bajar')} Excel</button></div></div>
      <p class="small">Lo que dice el plan de cada semana (con tus ajustes) frente al riego que anotaste en el Cuaderno de campo. Diferencia = aplicado − plan; las semanas que aún no empiezan no cuentan en el acumulado.</p>
      <div class="row wrap"><label class="fld inline"><span>Sector</span><select data-pa-sel><option value="todos">Toda la finca</option>${P.sectores.map(s => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label><span data-pa-kpi></span></div>
      <div data-pa-ch></div><div data-pa-tab></div></section>`;
  }
  function pintarPlan(el) {
    const c = el.querySelector('#card-plan-apl'); if (!c || !A.R || !A.P.sectores.length) return;
    const t = T(), sel = A.temp.planSel, x = sel === 'todos' ? t.finca : t.sectores.find(s => s.id === sel) || t.finca;
    $('[data-pa-kpi]', c).innerHTML = `<span class="chip sm">Plan a la fecha: <b>${n(x.planAFecha)} m³</b></span> <span class="chip sm verde">Aplicado: <b>${n(x.aplicadoAFecha)} m³</b></span> <span class="chip sm ${x.difAFecha < -0.05 * Math.max(1, x.planAFecha) ? 'coral' : ''}">Diferencia: <b>${x.difAFecha > 0 ? '+' : ''}${n(x.difAFecha)} m³</b>${x.cumplimiento != null ? ` · ${n(x.cumplimiento)} % del plan` : ''}</span>`;
    const ch = $('[data-pa-ch]', c);
    if (C && ch) C.chart(ch, { x: x.filas.map(f => f.label), xFull: x.filas.map(f => `${f.label} · ${E.fmtCorta(f.inicio)} a ${E.fmtCorta(f.fin)}`), height: 220, yLabel: 'm³ por semana', unit: 'm³', series: [{ name: 'Plan', type: 'bar', color: COL.agua, values: x.filas.map(f => f.plan) }, { name: 'Aplicado (cuaderno)', type: 'line', color: COL.riego, width: 3, values: x.filas.map(f => f.futura ? NaN : f.aplicado) }] });
    $('[data-pa-tab]', c).innerHTML = `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Semana</th><th>Plan m³</th><th>Aplicado m³</th><th>Diferencia m³</th><th>Plan acum.</th><th>Aplicado acum.</th><th>Dif. acum.</th></tr></thead><tbody>${x.filas.map(f => `<tr class="${f.i === t.hasta ? 'sel' : ''} ${f.futura ? 'muted' : ''}"><td>${esc(f.label)} · ${esc(E.fmtCorta(f.inicio))}</td><td>${n(f.plan)}</td><td>${f.futura ? '–' : n(f.aplicado)}</td><td>${f.futura ? '–' : (f.dif > 0 ? '+' : '') + n(f.dif)}</td><td>${f.futura ? '–' : n(f.planAc)}</td><td>${f.futura ? '–' : n(f.aplAc)}</td><td>${f.futura ? '–' : (f.difAc > 0 ? '+' : '') + n(f.difAc)}</td></tr>`).join('')}</tbody></table></div>`;
    { const tw = $('.tabla-wrap.alto', c), fr = $('tr.sel', c); if (tw && fr) tw.scrollTop = Math.max(0, fr.offsetTop - tw.clientHeight / 2); }
    $('[data-pa-sel]', c).onchange = e => { A.temp.planSel = e.target.value; pintarPlan(el); };
    $('[data-pa-xls]', c).onclick = () => IO.exportXLSX(`Plan_vs_aplicado_${(A.P.finca.nombre || 'finca').replace(/\W+/g, '_')}_${A.P.finca.inicio.slice(0, 4)}.xlsx`, { 'Plan vs aplicado': filasExcel(t, sel), 'Toda la finca': filasExcel(t, 'todos') });
  }

  const vp = A.vistas.programa;
  if (vp && !vp._pa224) {
    vp._pa224 = true; const s0 = vp.salidas;
    vp.salidas = function (el) {
      const out = s0.apply(this, arguments);
      try {
        if (!A.R || !A.P.sectores.length) return out;
        const o = $('[data-out="semana"]', el);
        if (o) {
          $$('[data-apl]', o).forEach(b => b.onclick = () => anotar(b.dataset.apl, Math.min(A.temp.sem, A.R.semanas.length - 1), false));
          $$('[data-apl-ed]', o).forEach(b => b.onclick = () => anotar(b.dataset.aplEd, Math.min(A.temp.sem, A.R.semanas.length - 1), true));
          if (!el.querySelector('#card-plan-apl')) o.insertAdjacentHTML('afterend', cardPlan());
          pintarPlan(el);
        }
      } catch (e) { console.error('plan vs aplicado', e); }
      return out;
    };
  }

  /* ---- Demanda: nota de aplicado real según el plan ---- */
  const vd = A.vistas.demanda;
  if (vd && !vd._pa224) {
    vd._pa224 = true; const s0 = vd.salidas;
    vd.salidas = function (el) {
      const out = s0.apply(this, arguments);
      try {
        const na = el && el.querySelector('[data-out="dm-nota-acum"]'); if (!na || !A.R || !A.P.sectores.length) return out;
        const t = T(), sid = A.temp.demSel, x = sid && sid !== 'todos' ? t.sectores.find(s => s.id === sid) : t.finca; if (!x) return out;
        na.insertAdjacentHTML('beforeend', `<p class="small" data-dm-plan>Plan vs aplicado${sid && sid !== 'todos' ? '' : ' (toda la finca)'}: a la fecha el plan lleva <b>${n(x.planAFecha)} m³</b> y se han anotado <b>${n(x.aplicadoAFecha)} m³</b>${x.cumplimiento != null ? ` (${n(x.cumplimiento)} %)` : ''}. <a href="#programa">Anotar riego en el Programa</a>.</p>`);
      } catch (e) { console.error('plan en demanda', e); }
      return out;
    };
  }

  /* ---- Comparar con histórico: temporada actual ---- */
  function cardHist() {
    const P = A.P, R = A.R, t = T(), x = t.finca, h = t.hasta;
    if (!P.sectores.length || h < 0) return '';
    if (!(P.registros || []).some(r => r.tipo === 'riego')) return card('Temporada actual: plan vs aplicado', '<p class="small muted">Aún no hay riegos anotados en esta temporada. Anótalos desde el <a href="#programa">Programa de riego</a> («Anotar riego aplicado») o en el <a href="#cuaderno">Cuaderno de campo</a>, y aquí verás cuánto déficit llevas con lo que realmente aplicaste.</p>', { id: 'card-hist-actual' });
    const ref = R.dem.totalSem.slice(0, h + 1), apl = x.aplicado.slice(0, h + 1), prop = R.optim.sim.rows.slice(0, h + 1).map(r => r.riego);
    const cmp = E.compararHistorico(ref, apl, prop), area = P.sectores.reduce((a, s) => a + (+s.areaHa || 0), 0) || 1, mm = v => v / area / 10;
    return card('Temporada actual: plan vs aplicado', `<p class="small">Hasta la semana ${esc(R.semanas[h].label)} de la temporada en curso. El déficit es máx(0, demanda − agua aplicada) acumulado.</p>
      <div class="kpis"><div class="kpi">${ico('cuaderno')}<div><small>Aplicado (cuaderno)</small><b>${n(x.aplicadoAFecha)} m³</b><span>Plan a la fecha: ${n(x.planAFecha)} m³ · ${x.cumplimiento != null ? n(x.cumplimiento) + ' %' : '–'}</span></div></div>
      <div class="kpi coral">${ico('demanda')}<div><small>Déficit con lo aplicado</small><b>${n(mm(cmp.deficitHist))} mm</b><span>${n(cmp.deficitHist)} m³</span></div></div>
      <div class="kpi verde">${ico('ok')}<div><small>Déficit con la propuesta de la plataforma</small><b>${n(mm(cmp.deficitProp))} mm</b><span>${n(cmp.deficitProp)} m³</span></div></div></div>
      <div data-hist-act-ch></div>`, { id: 'card-hist-actual' });
  }
  const vh = A.vistas.historico;
  if (vh && !vh._pa224) {
    vh._pa224 = true; const s0 = vh.salidas;
    vh.salidas = function (el) {
      const out = s0.apply(this, arguments);
      try {
        const o = el && el.querySelector('[data-out="res"]'); if (!o || !A.R) return out;
        const old = o.querySelector('#card-hist-actual'); if (old) old.remove();
        const h = cardHist(); if (!h) return out;
        o.insertAdjacentHTML('afterbegin', h);
        const ch = o.querySelector('[data-hist-act-ch]');
        if (ch && C) { const t = T(), x = t.finca, k = t.hasta + 1, R = A.R; C.chart(ch, { x: R.semanas.slice(0, k).map(w => w.corta), height: 220, yLabel: 'm³/semana', unit: 'm³', series: [{ name: 'Aplicado', type: 'bar', color: COL.hist || COL.agua, values: x.aplicado.slice(0, k) }, { name: 'Plan', type: 'line', color: COL.riego, width: 3, values: x.plan.slice(0, k) }, { name: 'Demanda', type: 'line', color: COL.demanda, values: R.dem.totalSem.slice(0, k) }] }); }
      } catch (e) { console.error('histórico actual', e); }
      return out;
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
