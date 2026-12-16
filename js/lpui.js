/* Water Budget · v2.19 · Interfaz de «Programación lineal (óptimo)» dentro de «Si el agua no alcanza» (vista Demanda y Kc).
   Se AGREGA debajo del método actual «Prioridad» (no se quita nada) y los compara lado a lado. El cálculo está en js/lpriego.js y js/lp.js. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, C = root.Charts, LPR = root.LPR;
  if (!A || !LPR) return;
  const { $, $$, esc, n0, ico, toast, COL } = A;
  const U = { clp: 'CLP', kg: 'kg', rel: '% del rendimiento' };

  const CFG0 = { metodo: 'ambos', piso: 'min', minApagado: 1, modo: 'valor', usarPozo: true, usarHoras: true };
  const cfg = () => { const d = A.P.demanda; d.lp219 = d.lp219 || {}; Object.keys(CFG0).forEach(k => { if (d.lp219[k] === undefined) d.lp219[k] = CFG0[k]; }); return d.lp219; };
  const apCfg = () => A.P.demanda.apagar213 || {};
  const clave = () => {
    const c = cfg(), ap = apCfg(), R = A.R;
    return JSON.stringify([c, ap.precio, ap.ky, ap.pesos, ap.valor, ap.piso, ap.metodo, A.P.sectores.map(s => [s.id, s.rend213, s.prioridad, s.areaHa]), R.of.map(w => Math.round(w.canal + w.pozo)), Math.round(R.dem.total), A.P.oferta.pozo, A.P.oferta.tranque]);
  };
  function calcular() {
    const R = A.R, ap = apCfg(), c = cfg(), Q = S.paraMotor(A.P);
    const Dm = R._m213 || (R._m213 = E.demandaMetodos(Q, R.clima, 'completo')), D = Dm.find(m => m.m === (ap.metodo || 'tabla')).D;
    return LPR.comparar(Q, R, D, { precio: ap.precio, ky: ap.ky, pesos: ap.pesos, valor: ap.valor, piso: ap.piso }, { piso: c.piso, minApagado: +c.minApagado || 1, modo: c.modo, usarPozo: c.usarPozo, usarHoras: c.usarHoras });
  }

  const money = (u, v) => !isFinite(v) ? '–' : u === 'clp' ? '$' + n0(v) : u === 'kg' ? n0(v) + ' kg' : n0(v, 2) + ' %';
  const COLOR = { completo: '#2e9d5b', deficitario: '#e6b422', apagado: '#d1453b', sin: '#e9e6df' };
  function rejilla(inp, plan, titulo) {
    const T = inp.T, cab = inp.semanas.map((w, t) => `<th class="lp-h" title="${esc(w.label + ' · ' + w.corta)}">${t % 4 === 0 ? t + 1 : ''}</th>`).join('');
    const filas = inp.sec.map((s, k) => `<tr><th class="lp-s" title="${esc(s.variedad)}">${esc(s.nombre)}</th>${plan[k].map((p, t) => `<td class="lp-c" style="background:${COLOR[p.estado]}" title="${esc(s.nombre + ' · ' + inp.semanas[t].label + ' (' + inp.semanas[t].corta + '): ' + ({ completo: 'riego completo', deficitario: 'deficitario', apagado: 'apagado', sin: 'sin demanda' }[p.estado]) + ' · demanda ' + n0(s.dm[t]) + ' m³ · asignado ' + n0(p.x) + ' m³ (' + n0(p.frac * 100) + ' %)')}"></td>`).join('')}</tr>`).join('');
    return `<h4>${titulo}</h4><div class="tabla-wrap"><table class="lp-grid" role="img" aria-label="${esc(titulo)}"><thead><tr><th class="lp-s">Sector \\ semana</th>${cab}</tr></thead><tbody>${filas}</tbody></table></div>`;
  }
  function filaM(nombre, a, b, fmt, mejorMenor) {
    const dif = isFinite(a) && isFinite(b) ? b - a : NaN, bien = mejorMenor && isFinite(dif) ? (dif < -1e-9 ? 'verde-t' : dif > 1e-9 ? 'mal-t' : '') : '';
    return `<tr><td>${nombre}</td><td>${fmt(a)}</td><td><b>${fmt(b)}</b></td><td class="${bien}">${isFinite(dif) ? (dif > 0 ? '+' : dif < 0 ? '−' : '') + fmt(Math.abs(dif)) : '–'}</td></tr>`;
  }
  function resultado(box, comp) {
    const { inp, lp, prio } = comp, c = cfg(), u = inp.unidad, ver = c.metodo;
    if (!lp.x) { box.innerHTML = `<p class="aviso small" role="alert"><b>Aviso:</b> el solver no encontró un reparto factible (${esc(lp.estado)}). Revisa la oferta y el tranque.</p>`; return; }
    const tot = r => u === 'clp' ? r.perdida.clp + r.energiaClp : u === 'kg' ? r.perdida.kg : r.perdida.pct;
    const ahorro = tot(prio) - tot(lp.x ? lp : prio), pct = tot(prio) > 0 ? ahorro / tot(prio) * 100 : 0;
    const demT = E.sum(inp.sec.map(s => s.dmTot)), pctDem = r => demT > 0 ? r.perdida.m3 / demT * 100 : 0;
    const conLP = ver !== 'prioridad', conPr = ver !== 'lp';
    const estadoTxt = lp.estado === 'optimo' ? 'óptimo demostrado' : 'mejor solución hallada' + (lp.heuristica ? ' (heurística de redondeo)' : '') + ' · brecha ≤ ' + n0((lp.gap || 0) * 100, 1) + ' %';
    box.innerHTML = `
      <div class="kpis">
        <div class="kpi ${conLP ? 'verde' : ''}">${ico('ok')}<div><small>Pérdida con programación lineal${u === 'clp' ? ' + energía' : ''}</small><b>${money(u, tot(lp))}</b><span>${u === 'clp' ? n0(lp.perdida.kg) + ' kg · ' : ''}${n0(lp.perdida.pct, 1)} % del rendimiento (ponderado por superficie)</span></div></div>
        <div class="kpi coral">${ico('balance')}<div><small>Pérdida con «Prioridad»${u === 'clp' ? ' + energía' : ''}</small><b>${money(u, tot(prio))}</b><span>${u === 'clp' ? n0(prio.perdida.kg) + ' kg · ' : ''}${n0(prio.perdida.pct, 1)} % del rendimiento</span></div></div>
        <div class="kpi agua">${ico('agua')}<div><small>Lo que ahorra la programación lineal</small><b>${money(u, ahorro)}</b><span>${n0(pct, 1)} % menos de pérdida que «Prioridad»</span></div></div>
        <div class="kpi lila">${ico('sectores')}<div><small>Sectores apagados alguna semana</small><b>${lp.sectoresConApagado} · ${prio.sectoresConApagado} de ${inp.S}</b><span>Programación lineal · Prioridad (${lp.semanasApagadas} y ${prio.semanasApagadas} semanas-sector apagadas)</span></div></div></div>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Indicador de la temporada</th><th>Prioridad</th><th>Programación lineal</th><th>Diferencia</th></tr></thead><tbody>
        ${filaM('Pérdida estimada de rendimiento (kg, FAO-33)', prio.perdida.kg, lp.perdida.kg, v => n0(v), true)}
        ${filaM('Pérdida estimada de valor (CLP)', prio.perdida.clp, lp.perdida.clp, v => '$' + n0(v), true)}
        ${filaM('Energía del pozo (CLP)', prio.energiaClp, lp.energiaClp, v => '$' + n0(v), true)}
        ${filaM('Pérdida de rendimiento (% ponderado por superficie)', prio.perdida.pct, lp.perdida.pct, v => n0(v, 2) + ' %', true)}
        ${filaM('Agua aplicada (m³)', prio.perdida.m3, lp.perdida.m3, v => n0(v), false)}
        ${filaM('Agua aplicada / demanda bruta', pctDem(prio), pctDem(lp), v => n0(v, 1) + ' %', false)}
        ${filaM('Pozo bombeado (m³)', E.sum(prio.pozo), E.sum(lp.pozo), v => n0(v), false)}
        ${filaM('Sectores apagados toda la temporada', prio.sectoresApagados, lp.sectoresApagados, v => n0(v), false)}
        ${filaM('Sectores con alguna semana apagada', prio.sectoresConApagado, lp.sectoresConApagado, v => n0(v), false)}
        ${filaM('Semanas-sector apagadas', prio.semanasApagadas, lp.semanasApagadas, v => n0(v), false)}
        <tr><td>Agua que «Prioridad» pidió y esa semana no había</td><td>${n0(prio.falta)} m³</td><td>0 m³ (el modelo respeta el agua de cada semana)</td><td></td></tr>
        <tr><td>Tiempo de resolución</td><td>${n0(prio.ms)} ms</td><td>${n0(lp.ms)} ms · ${esc(estadoTxt)} · ${lp.vars} variables y ${lp.filas} restricciones${lp.nodos > 1 ? ' · ' + lp.nodos + ' nodos' : ''}</td><td></td></tr></tbody></table></div>
      <p class="muted small">Ambos planes se evalúan con la misma física: tranque, evaporación, pozo, horas de riego y la pérdida FAO-33 por etapas (unidad: ${U[u]}). «Prioridad» decide por sector para toda la temporada y reparte el agua entre las semanas en proporción a la demanda; si en alguna semana no hay agua, lo pedido no se entrega.</p>
      <h4>Explicación</h4><ul class="small">${LPR.explicar(inp, lp, prio).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <div class="leyenda-sec"><span><i style="background:#2e9d5b"></i>Riego completo</span><span><i style="background:#e6b422"></i>Deficitario</span><span><i style="background:#d1453b"></i>Apagado</span><span><i style="background:#e9e6df"></i>Sin demanda</span></div>
      ${conLP ? rejilla(inp, lp.plan, 'Plan óptimo (programación lineal): sector × semana') : ''}
      ${conPr ? rejilla(inp, prio.plan, 'Plan con «Prioridad» (lo que realmente se entrega): sector × semana') : ''}
      <div class="grid2"><div><h4>Agua por semana: oferta, demanda y uso</h4><div id="lp-ch1"></div></div><div><h4>Precio sombra: valor del agua en cada semana</h4><div id="lp-ch2"></div>
        <p class="muted small">Cuánto se pierde de menos (${u === 'clp' ? 'CLP' : u === 'kg' ? 'kg' : '% de rendimiento'}) por cada m³ adicional disponible esa semana. Sirve para decidir en qué momento vale la pena arrendar o bombear agua extra.</p></div></div>
      <h4>Resultado por sector</h4><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Variedad</th><th>Demanda m³</th><th>Prioridad m³ (%)</th><th>Prog. lineal m³ (%)</th><th>Semanas apagadas (PL)</th><th>Pérdida kg (Prio · PL)</th><th>Pérdida CLP (Prio · PL)</th></tr></thead><tbody>
        ${inp.sec.map((s, k) => { const a = prio.perdida.porSector[k], b = lp.perdida.porSector[k]; return `<tr><td><b>${esc(s.nombre)}</b></td><td class="small">${esc(s.variedad)}</td><td>${n0(s.dmTot)}</td><td>${n0(a.m3)} (${n0(a.m3 / s.dmTot * 100)} %)</td><td>${n0(b.m3)} (${n0(b.m3 / s.dmTot * 100)} %)</td><td>${lp.semApagPorSector[k]}</td><td>${n0(a.kg)} · <b>${n0(b.kg)}</b></td><td>${isFinite(a.clp) ? '$' + n0(a.clp) + ' · <b>$' + n0(b.clp) + '</b>' : '–'}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="row"><button class="btn" id="lp-xls">${ico('bajar')} Exportar el plan a Excel</button></div>`;
    const x = inp.semanas.map(w => w.corta), xf = inp.semanas.map(w => w.label + ' · ' + w.inicio), dem = inp.semanas.map((w, t) => E.sum(inp.sec.map(s => s.dm[t]))), of = inp.canal.map((v, t) => v + inp.pozoPot[t]);
    const uso = r => inp.semanas.map((w, t) => E.sum(inp.sec.map((s, k) => r.x[k][t])));
    const ch1 = $('#lp-ch1', box); if (ch1) C.chart(ch1, { x, xFull: xf, height: 260, yLabel: 'm³ por semana', unit: 'm³', series: [{ name: 'Demanda bruta', type: 'line', color: COL.demanda, values: dem }, { name: 'Canal + pozo potencial', type: 'line', color: COL.agua, dash: '5 3', values: of }].concat(conPr ? [{ name: 'Prioridad', type: 'line', color: COL.hist, values: uso(prio) }] : []).concat(conLP ? [{ name: 'Programación lineal', type: 'line', color: COL.riego, width: 3, values: uso(lp) }] : []) });
    const ch2 = $('#lp-ch2', box); if (ch2) C.chart(ch2, { x, xFull: xf, height: 260, yLabel: u === 'clp' ? 'CLP por m³' : u === 'kg' ? 'kg por m³' : '% por m³', fmtDec: 2, series: [{ name: 'Valor marginal del agua', type: 'bar', color: COL.pozo, values: lp.lam.map(v => Math.max(0, v) * (u === 'rel' ? 100 : 1)) }] });
    const b = $('#lp-xls', box); if (b) b.onclick = () => exportar(comp);
    A.temp.lpComp = comp;
  }
  function exportar(comp) {
    const { inp, lp, prio } = comp, u = inp.unidad;
    const plan = [['Sector', 'Variedad'].concat(inp.semanas.map(w => w.label + ' ' + w.inicio))].concat(inp.sec.map((s, k) => [s.nombre, s.variedad].concat(lp.x[k].map(v => Math.round(v)))));
    const estado = [['Sector', 'Variedad'].concat(inp.semanas.map(w => w.label))].concat(inp.sec.map((s, k) => [s.nombre, s.variedad].concat(lp.plan[k].map(p => p.estado))));
    const prioP = [['Sector', 'Variedad'].concat(inp.semanas.map(w => w.label + ' ' + w.inicio))].concat(inp.sec.map((s, k) => [s.nombre, s.variedad].concat(prio.x[k].map(v => Math.round(v)))));
    const sombra = [['Semana', 'Inicio', 'Valor marginal del agua (' + U[u] + ' por m³)', 'Pozo bombeado (m³)', 'Tranque al final (m³)']].concat(inp.semanas.map((w, t) => [w.label, w.inicio, +lp.lam[t].toFixed(4), Math.round(lp.pozo[t]), Math.round(lp.V[t])]));
    const resumen = [['Indicador', 'Prioridad', 'Programación lineal'], ['Pérdida (kg)', Math.round(prio.perdida.kg), Math.round(lp.perdida.kg)], ['Pérdida (CLP)', Math.round(prio.perdida.clp), Math.round(lp.perdida.clp)], ['Energía pozo (CLP)', Math.round(prio.energiaClp), Math.round(lp.energiaClp)], ['Pérdida % (ponderada por superficie)', +prio.perdida.pct.toFixed(2), +lp.perdida.pct.toFixed(2)], ['Agua aplicada (m³)', Math.round(prio.perdida.m3), Math.round(lp.perdida.m3)], ['Semanas-sector apagadas', prio.semanasApagadas, lp.semanasApagadas], ['Tiempo de resolución (ms)', Math.round(prio.ms), Math.round(lp.ms)], ['Estado del solver', '', lp.estado]];
    IO.exportXLSX(`reparto_optimo_${(A.P.finca.nombre || 'finca').replace(/\W+/g, '_')}_${A.P.finca.inicio.slice(0, 4)}.xlsx`, { 'Resumen': resumen, 'Plan PL m3': plan, 'Plan PL estado': estado, 'Plan Prioridad m3': prioP, 'Precios sombra': sombra, 'Explicacion': LPR.explicar(inp, lp, prio).map(t => [t]) });
  }

  function pintar(el) {
    const raiz = $('#v219-lp', el); if (!raiz || !A.R) return;
    const c = cfg(), hayPrecios = (A.P.sectores || []).every(s => s.rend213 && (+s.rend213.kgHa > 0 || (s.rend213.hist || []).length)) && Object.values(apCfg().precio || {}).some(v => +v > 0);
    const opt = (k, t, sel) => `<option value="${k}" ${String(sel) === String(k) ? 'selected' : ''}>${t}</option>`;
    raiz.innerHTML = `<h3 class="mt">Reparto óptimo con programación lineal (toda la temporada)</h3>
      <p class="que-muestra"><b>Qué muestra:</b> en vez de decidir sector por sector con prioridades, el modelo mira las ${A.R.semanas.length} semanas y los ${A.P.sectores.length} sectores a la vez. Encuentra cuánto regar cada sector cada semana (completo, deficitario o apagado) para perder lo menos posible, respetando el agua que entra cada semana (canal y pozo), el tranque, el mínimo de riego deficitario de la tesis (RDC/RDS) y las horas de riego disponibles. Se compara lado a lado con «Prioridad».</p>
      <div class="row wrap" style="gap:14px"><div class="seg sm" data-tabs="lp-metodo">${[['prioridad', 'Prioridad (actual)'], ['lp', 'Programación lineal (óptimo)'], ['ambos', 'Comparar ambos']].map(([k, t]) => `<label class="${c.metodo === k ? 'on' : ''}"><input type="radio" name="lp-metodo" value="${k}" ${c.metodo === k ? 'checked' : ''}>${t}</label>`).join('')}</div></div>
      <details class="mt" ${c.metodo === 'prioridad' ? '' : ''}><summary class="link">Opciones del modelo</summary>
        <div class="fgrid">
          <label class="fld"><span>Qué se minimiza<i class="q" tabindex="0" data-tip="Con precios y rendimiento: la pérdida de dinero (CLP) por el estrés hídrico (FAO-33), más la energía del pozo. Sin ellos: el déficit relativo de rendimiento ponderado por superficie y prioridad del sector.">?</i></span><select data-lp="modo">${opt('valor', hayPrecios ? 'Pérdida de valor (CLP) + energía' : 'Pérdida (usa precios si están completos)', c.modo)}${opt('deficit', 'Déficit ponderado (sin precios)', c.modo)}</select></label>
          <label class="fld"><span>Mínimo de riego cuando el sector está encendido<i class="q" tabindex="0" data-tip="Si un sector riega esa semana, recibe al menos este porcentaje de su demanda según la etapa y variedad de la tesis. «El menor de RDC y RDS» deja más libertad al modelo.">?</i></span><select data-lp="piso">${opt('min', 'El menor entre RDC y RDS de la tesis', c.piso)}${opt('rdc', 'RDC por variedad', c.piso)}${opt('rds', 'RDS 70 % / 35 %', c.piso)}${opt('ninguno', 'Sin mínimo', c.piso)}</select></label>
          <label class="fld"><span>Semanas seguidas apagado, como mínimo<i class="q" tabindex="0" data-tip="1 = sin restricción. Con 2 o más, un sector que se apaga no se vuelve a encender antes de ese número de semanas (evita prender y apagar). Con valores altos el solver puede usar una heurística.">?</i></span><input type="number" min="1" max="12" step="1" data-lp="minApagado" value="${esc(c.minApagado)}"></label>
          <label class="chk"><input type="checkbox" data-lp="usarPozo" ${c.usarPozo ? 'checked' : ''}><span>Puede bombear el pozo (si tiene costo de energía, solo si conviene)</span></label>
          <label class="chk"><input type="checkbox" data-lp="usarHoras" ${c.usarHoras ? 'checked' : ''}><span>Respetar las horas de riego disponibles por semana</span></label></div>
        <p class="muted small">Usa el método de demanda, el rendimiento, los precios y el Ky de «Si el agua no alcanza» (arriba). La pérdida FAO-33 por etapas es lineal en el agua aplicada, por eso el modelo es exacto, sin aproximaciones por tramos.</p></details>
      <div id="v219-lp-out" class="mt"></div>`;
    $$('[name=lp-metodo]', raiz).forEach(r => r.onchange = () => { c.metodo = r.value; A.cambio(); pintar(el); });
    $$('[data-lp]', raiz).forEach(i => i.onchange = () => { const k = i.dataset.lp; c[k] = i.type === 'checkbox' ? i.checked : (k === 'minApagado' ? Math.max(1, Math.min(12, Math.round(+i.value) || 1)) : i.value); A.cambio(); pintar(el); });
    const out = $('#v219-lp-out', raiz);
    if (c.metodo === 'prioridad') { out.innerHTML = '<p class="muted small">Se muestra solo «Prioridad» (arriba). Elige «Programación lineal» o «Comparar ambos» para ver el reparto óptimo.</p>'; return; }
    const k = clave();
    if (A.temp.lpCache && A.temp.lpCache.k === k) { resultado(out, A.temp.lpCache.comp); return; }
    out.innerHTML = '<p class="muted small">Calculando el reparto óptimo…</p>';
    setTimeout(() => {
      if (!document.body.contains(out)) return;
      try { const comp = calcular(); A.temp.lpCache = { k, comp }; resultado(out, comp); }
      catch (e) { console.error('lp219', e); out.innerHTML = `<p class="aviso small" role="alert"><b>Aviso:</b> no se pudo calcular el reparto óptimo (${esc(e.message)}).</p>`; }
    }, 30);
  }

  function envolver(nombre, extra) {
    const v = A.vistas[nombre]; if (!v || v._v219lp) return; v._v219lp = true;
    const r0 = v.render, s0 = v.salidas;
    v.render = function (el) { r0.apply(this, arguments); try { extra.render(el); } catch (e) { console.error('v219 ' + nombre, e); } };
    if (s0) v.salidas = function (el) { s0.apply(this, arguments); try { extra.salidas(el || $('#view')); } catch (e) { console.error('v219 ' + nombre, e); } };
  }
  envolver('demanda', {
    render(el) { const caja = $('#v213-ap-out', el); if (!caja || !A.R) return; caja.insertAdjacentHTML('afterend', '<div id="v219-lp"></div>'); pintar(el); },
    salidas(el) { if ($('#v219-lp', el)) pintar(el); }
  });
  A.lpUI = { pintar, calcular };
})(window);
