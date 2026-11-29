/* CREA RIEGO · Vistas: Programa de riego, Balance, Histórico, Fórmulas, Cuenta */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, C = root.Charts;
  const { $, $$, esc, n0, hm, ico, fld, toast, modal, confirmar, pedirArchivo, card, cab, COL, ESTR, mesesTemp, sinSectores } = A;
  const parseHM = s => { s = String(s || '').trim(); if (!s) return NaN; const m = s.match(/^(\d+):(\d{1,2})$/); return m ? +m[1] + +m[2] / 60 : E.num(s); };

  /** m³ efectivos por sector y semana, considerando ajustes manuales del productor */
  function efectivo(R, P) {
    const aj = (P.programa && P.programa.ajustes) || {};
    return R.prog.map(s => s.semanas.map((w, i) => { const a = aj[s.id + '|' + i]; if (!a) return w.m3; const mm = (+a.riegos || 0) * (+a.tRiego || 0) * s.pp; return mm * s.area * 10; }));
  }
  A.efectivo = efectivo;

  /* ================= PROGRAMA ================= */
  A.vistas.programa = {
    render(el) {
      const P = A.P;
      if (!P.sectores.length) { el.innerHTML = cab('Programa de riego') + sinSectores(); return; }
      if (A.temp.sem == null) A.temp.sem = A.semanaHoy();
      el.innerHTML = cab('Programa de riego', 'Tiempos y frecuencias de riego por sector y semana, ajustados al agua disponible. Puedes modificar cualquier semana a tu criterio: la plataforma recalcula el balance.', `<button class="btn" id="b-xls">${ico('bajar')} Descargar Excel</button>`) +
        card('Criterios', `<div class="fgrid">${fld('Frecuencia de riego según', 'programa.modoFrecuencia', { options: [['suelo', 'Balance de agua en el suelo (planilla)'], ['lamina', 'Lámina máxima por riego']], help: 'Suelo: se riega cuando se agota el umbral (CC − PMP)·MAD del sector. Lámina: riegos = lámina semanal / lámina máxima.' })}${fld('Lámina máxima por riego', 'programa.lamMaxRiego', { unit: 'mm', help: 'Agua que cabe en el bulbo sin percolar (NLL − PR de la sonda). Si un sector tiene sonda, se usa la de su sonda.' })}${fld('Riegos máximos por semana', 'programa.maxRiegosSemana', { step: 1 })}${fld('Riegos mínimos por semana', 'programa.minRiegosSemana', { step: 1 })}${fld('Horas de operación del cabezal por día', 'programa.horasDia', { unit: 'h' })}${fld('Sectores que riegan a la vez', 'programa.sectoresSimultaneos', { step: 1, help: 'Según el caudal del cabezal o bomba.' })}${fld('Ajustar al agua disponible (plan optimizado)', 'programa.aplicarOptimizacion', { type: 'checkbox', help: 'Si falta agua, recorta la demanda según la prioridad de cada sector para que el plan sea factible.' })}</div>`) +
        `<div data-out="semana"></div>` +
        card('Recomendación por etapa fenológica', '<p class="muted small">Como en la planilla: frecuencia = días de la etapa / riegos (balance de suelo); tiempo de cada riego = umbral / (pp · Ea · CU · Es); tiempo diario equivalente = ETc máxima de la etapa / (pp · Ea · CU · Es).</p><div data-out="etapas"></div>') +
        card('Temporada completa', '<p class="muted small">Cada celda: número de riegos × duración de cada riego (h:mm). Toca una semana para verla en detalle.</p><div data-out="matriz"></div>') +
        card('Horas de riego requeridas vs disponibles', '<div data-out="cap"></div>');
      $('#b-xls').onclick = () => exportarExcel();
      this.salidas(el);
    },
    salidas(el) {
      const P = A.P, R = A.R; if (!R || !P.sectores.length) return;
      const i = Math.min(A.temp.sem, R.semanas.length - 1), w = R.semanas[i];
      const aj = P.programa.ajustes = P.programa.ajustes || {};
      const ef = efectivo(R, P);
      const o = $('[data-out="semana"]', el);
      if (o) {
        o.innerHTML = card(`Semana ${i + 1} · ${E.fmtCorta(w.inicio)} al ${E.fmtCorta(w.fin)}`, `<div class="row wrap"><button class="btn sm" id="s-prev">‹ Anterior</button><select id="s-sel">${R.semanas.map((x, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${x.label} · ${E.fmtCorta(x.inicio)}${k === A.semanaHoy() ? ' (hoy)' : ''}</option>`).join('')}</select><button class="btn sm" id="s-next">Siguiente ›</button><span class="chip ${R.capacidad[i].ok ? 'verde' : 'coral'}">${n0(R.capacidad[i].req, 1)} h de ${n0(R.capacidad[i].disp)} h disponibles</span></div>
          <div class="tabla-wrap"><table class="tbl prog"><thead><tr><th>Sector</th><th>Etapa</th><th>ETo sem.</th><th>Kc</th><th>Lámina bruta</th><th>Volumen</th><th>Horas totales</th><th>Riegos</th><th>Duración c/u</th><th>Frecuencia</th><th>Ajuste del productor<br><small>riegos · h:mm</small></th></tr></thead><tbody>${R.prog.map((s, k) => { const x = s.semanas[i], d = R.dem.sectores[k].semanas[i], a = aj[s.id + '|' + i]; return `<tr class="${a ? 'ajust' : ''}"><td><i class="dot" style="background:${Geo.colorVariedad(s.variedad)}"></i><b>${esc(s.nombre)}</b><small class="muted"> ${esc(s.variedad)}</small></td><td><small>${E.ETAPAS[d.etapa] || ''} · ${n0(d.pct)}%</small></td><td>${n0(d.eto, 1)} mm</td><td>${n0(d.kc, 2)}</td><td>${n0(x.db, 1)} mm</td><td>${n0(x.m3)} m³</td><td>${hm(x.horas)}</td><td><b>${x.riegos || '–'}</b></td><td><b>${hm(x.tRiego)}</b></td><td>${x.intervalo ? 'cada ' + n0(x.intervalo, 1) + ' d' : '–'}</td><td class="aj"><input type="number" step="1" min="0" data-ajr="${s.id}" value="${a ? a.riegos : ''}" placeholder="${x.riegos || 0}"><input type="text" data-ajt="${s.id}" value="${a ? hm(a.tRiego) : ''}" placeholder="${hm(x.tRiego)}">${a ? `<button class="icon-btn" data-ajx="${s.id}" title="Quitar ajuste">${ico('x')}</button>` : ''}${a ? `<small>${n0(ef[k][i])} m³</small>` : ''}</td></tr>`; }).join('')}
          <tr class="tot"><td colspan="5">Total semana</td><td>${n0(E.sum(R.prog.map(s => s.semanas[i].m3)))} m³</td><td>${hm(E.sum(R.prog.map(s => s.semanas[i].horas)))}</td><td colspan="3"></td><td>${Object.keys(aj).some(k => k.endsWith('|' + i)) ? n0(E.sum(ef.map(r => r[i]))) + ' m³ ajustado' : ''}</td></tr></tbody></table></div>
          <p class="muted small">Duración = lámina bruta / precipitación del sistema. Riegos = ${A.P.programa.modoFrecuencia === 'lamina' ? 'lámina semanal / lámina máxima por riego' : 'eventos del balance de agua en el suelo de esa semana (mínimo 1 si hay demanda)'}. Factor de recorte del plan: ${R.prog.map(s => `${esc(s.nombre)} ${Math.round(s.factor * 100)}%`).join(' · ')}</p>`);
        $('#s-prev').onclick = () => { A.temp.sem = Math.max(0, i - 1); this.salidas(el); };
        $('#s-next').onclick = () => { A.temp.sem = Math.min(R.semanas.length - 1, i + 1); this.salidas(el); };
        $('#s-sel').onchange = e => { A.temp.sem = +e.target.value; this.salidas(el); };
        const setAj = (sid, k, v) => { const key = sid + '|' + i, s = R.prog.find(x => x.id === sid), x = s.semanas[i]; const a = aj[key] || { riegos: x.riegos, tRiego: x.tRiego }; a[k] = v; if (!isFinite(a.riegos) || !isFinite(a.tRiego)) delete aj[key]; else aj[key] = a; A.cambio(); };
        $$('[data-ajr]', o).forEach(inp => inp.onchange = () => setAj(inp.dataset.ajr, 'riegos', inp.value === '' ? NaN : E.num(inp.value)));
        $$('[data-ajt]', o).forEach(inp => inp.onchange = () => setAj(inp.dataset.ajt, 'tRiego', parseHM(inp.value)));
        $$('[data-ajx]', o).forEach(b => b.onclick = () => { delete aj[b.dataset.ajx + '|' + i]; A.cambio(); });
      }
      const et = $('[data-out="etapas"]', el);
      if (et) {
        const FE = ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez', 'Postcosecha'].filter(f => R.dem.sectores.some(x => x.porEtapa.some(e => e.etapa === f)));
        et.innerHTML = `<div class="tabla-wrap"><table class="tbl compacta nowrap"><thead><tr><th rowspan="2">Sector</th><th rowspan="2">Umbral</th>${FE.map(f => `<th colspan="3" class="c">${f}</th>`).join('')}</tr><tr>${FE.map(() => '<th>Frec.</th><th>T. riego</th><th>T. diario</th>').join('')}</tr></thead><tbody>${R.dem.sectores.map(x => `<tr><td><b>${esc(x.nombre)}</b></td><td>${n0(x.suelo.umbral, 1)} mm</td>${FE.map(f => { const e = x.porEtapa.find(q => q.etapa === f); return e ? `<td>${e.frecuencia ? 'c/' + n0(e.frecuencia, 1) + ' d' : '<span class="muted">sin riego</span>'}</td><td>${hm(e.tiempoRiego)} h</td><td>${hm(e.tiempoDiario)} h</td>` : '<td colspan="3" class="muted">–</td>'; }).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">Fechas de cada etapa (${esc(R.dem.sectores[0] ? R.dem.sectores[0].nombre : '')}): ${R.dem.sectores[0] ? R.dem.sectores[0].porEtapa.map(e => `${e.etapa} ${E.fmtCorta(e.desde)}–${E.fmtCorta(e.hasta)}`).join(' · ') : ''}</p>`;
      }
      const m = $('[data-out="matriz"]', el);
      if (m) {
        const mx = Math.max(1, ...R.prog.flatMap(s => s.semanas.map(x => x.horas)));
        m.innerHTML = `<div class="tabla-wrap"><table class="tbl matriz"><thead><tr><th>Sector</th>${R.semanas.map((x, k) => `<th class="${k === i ? 'sel' : ''}" data-col="${k}">${x.corta}</th>`).join('')}<th>Total</th></tr></thead><tbody>${R.prog.map(s => `<tr><td><b>${esc(s.nombre)}</b></td>${s.semanas.map((x, k) => { const a = aj[s.id + '|' + k]; const r = a ? a.riegos : x.riegos, t = a ? a.tRiego : x.tRiego, h = a ? a.riegos * a.tRiego : x.horas; return `<td data-col="${k}" class="${k === i ? 'sel' : ''} ${a ? 'ajust' : ''}" style="--h:${(h / mx).toFixed(2)}">${r ? `${r}×${hm(t)}` : '·'}</td>`; }).join('')}<td><b>${hm(s.totalHoras)}</b><small> ${n0(s.totalM3)} m³</small></td></tr>`).join('')}</tbody></table></div>`;
        $$('[data-col]', m).forEach(c => c.onclick = () => { A.temp.sem = +c.dataset.col; this.salidas(el); $('[data-out="semana"]').scrollIntoView({ behavior: 'smooth' }); });
      }
      const cp = $('[data-out="cap"]', el);
      if (cp) C.chart(cp, { x: R.semanas.map(w => w.corta), height: 220, yLabel: 'horas/semana', unit: 'h', series: [{ name: 'Horas requeridas (suma de sectores)', type: 'bar', color: COL.agua, values: R.capacidad.map(c => c.req) }, { name: 'Horas disponibles', type: 'line', color: COL.deficit, dash: '6 4', values: R.capacidad.map(c => c.disp) }] });
    }
  };
  async function exportarExcel() {
    const P = A.P, R = A.R, ef = efectivo(R, P);
    const prog = [['Semana', 'Inicio', 'Fin', 'Sector', 'Variedad', 'Etapa', 'ETo (mm)', 'Kc', '% ETc', 'Lámina bruta (mm)', 'Volumen (m³)', 'Horas totales', 'Riegos', 'Duración por riego (h)', 'Frecuencia (días)', 'Volumen ajustado (m³)']];
    R.semanas.forEach((w, i) => R.prog.forEach((s, k) => { const x = s.semanas[i], d = R.dem.sectores[k].semanas[i]; prog.push([w.label, w.inicio, w.fin, s.nombre, s.variedad, E.ETAPAS[d.etapa], +d.eto.toFixed(2), +d.kc.toFixed(3), +d.pct.toFixed(0), +x.db.toFixed(2), +x.m3.toFixed(1), +x.horas.toFixed(2), x.riegos, +x.tRiego.toFixed(2), x.intervalo ? +x.intervalo.toFixed(1) : '', +ef[k][i].toFixed(1)]); }));
    const bal = [['Semana', 'Inicio', 'Canal (m³)', 'Pozo (m³)', 'Evaporación (m³)', 'Demanda (m³)', 'Riego propuesto (m³)', 'Déficit (m³)', 'Tranque (m³)']];
    R.optim.sim.rows.forEach((r, i) => bal.push([R.semanas[i].label, R.semanas[i].inicio, +r.canal.toFixed(1), +r.pozo.toFixed(1), +r.evap.toFixed(1), +r.demanda.toFixed(1), +r.riego.toFixed(1), +r.deficit.toFixed(1), +r.almacen.toFixed(1)]));
    const sec = [['Sector', 'Variedad', 'Área (ha)', 'Método Kc', 'Prioridad', 'Demanda (m³)', 'Demanda (mm)', 'Plan (m³)', 'Cobertura plan']];
    R.dem.sectores.forEach((s, k) => { const ps = P.sectores.find(x => x.id === s.id) || {}; sec.push([s.nombre, s.variedad, +s.area.toFixed(3), ps.metodoKc, ps.prioridad, +s.totalM3.toFixed(0), +s.totalMm.toFixed(1), +R.prog[k].totalM3.toFixed(0), +(R.prog[k].factor * 100).toFixed(0) + '%']); });
    const est = [['Estrategia', 'Demanda (m³)', 'Riego posible (m³)', 'Déficit (m³)', 'Cobertura', 'Pozo (m³)', 'Evaporación (m³)']];
    ['completo', 'rdc', 'rds'].forEach(k => { const x = R.estrategias[k]; est.push([ESTR[k], +x.dem.total.toFixed(0), +x.sim.riego.toFixed(0), +x.sim.deficit.toFixed(0), +(x.sim.cobertura * 100).toFixed(1) + '%', +x.sim.pozo.toFixed(0), +x.sim.evap.toFixed(0)]); });
    const etp = [['Sector', 'Etapa', 'Desde', 'Hasta', 'Días', 'Riegos', 'Frecuencia (días)', 'Tiempo por riego (h)', 'Tiempo diario equivalente (h)', 'Kc medio', 'ETc media (mm/d)']];
    R.dem.sectores.forEach(x => x.porEtapa.forEach(e => etp.push([x.nombre, e.etapa, e.desde, e.hasta, e.dias, e.riegos, e.frecuencia ? +e.frecuencia.toFixed(1) : '', +e.tiempoRiego.toFixed(2), +e.tiempoDiario.toFixed(2), +e.kc.toFixed(3), +e.etcMedia.toFixed(2)])));
    await IO.exportXLSX(`Programa_riego_${(P.finca.nombre || 'finca').replace(/\W+/g, '_')}_${P.finca.inicio.slice(0, 4)}.xlsx`, { 'Programa semanal': prog, 'Por etapa': etp, 'Balance semanal': bal, 'Sectores': sec, 'Estrategias': est });
  }

  /* ================= BALANCE ================= */
  A.vistas.balance = {
    render(el) {
      el.innerHTML = cab('Balance oferta – demanda', 'Cómo se cruza el agua que tienes con lo que piden tus viñas, semana a semana, y qué hacer con la diferencia.') +
        `<div data-out="kpis" class="kpis"></div>` +
        card('Dinámica de la dotación de agua (tipo Anexo 3)', '<div data-out="ch1"></div><p class="muted small">Referencia: ETc con el Kc de cada sector (100%). Optimizado: lo que la plataforma propone regar con el agua real. Ajustado: lo que tú definiste en el programa.</p>') +
        `<div class="grid2">${card('Déficit acumulado', '<div data-out="ch2"></div>')}${card('Recomendaciones', '<div data-out="recs"></div>')}</div>` +
        card('Comparación de estrategias', '<div data-out="estr"></div>') +
        `<div class="grid2">${card('Resumen mensual', '<div data-out="mes"></div>')}${card('Reparto por sector', '<div data-out="sec"></div>')}</div>`;
      this.salidas(el);
    },
    salidas(el) {
      const P = A.P, R = A.R, est = R.estrategias, op = R.optim.sim;
      const ef = efectivo(R, P), efSem = R.semanas.map((w, i) => E.sum(ef.map(r => r[i])));
      const Q = S.paraMotor(P), simAj = E.simular(Q, R.of, efSem);
      const ref = est.completo.dem.totalSem;
      const k = $('[data-out="kpis"]', el);
      if (k) k.innerHTML = `<div class="kpi agua">${ico('agua')}<div><small>Oferta neta</small><b>${n0(op.canal + op.pozo - op.evap)} m³</b><span>canal ${n0(op.canal)} + pozo ${n0(op.pozo)} − evap. ${n0(op.evap)}</span></div></div>
        <div class="kpi coral">${ico('demanda')}<div><small>Demanda referencia (100%)</small><b>${n0(est.completo.dem.total)} m³</b><span>estrategia actual: ${n0(R.dem.total)} m³</span></div></div>
        <div class="kpi verde">${ico('ok')}<div><small>Riego propuesto</small><b>${n0(op.riego)} m³</b><span>${Math.round(op.riego / Math.max(1, est.completo.dem.total) * 100)}% de la referencia</span></div></div>
        <div class="kpi ${simAj.deficit > 0.005 * simAj.demanda + 1 ? 'coral' : 'verde'}">${ico('programa')}<div><small>Tu programa ajustado</small><b>${n0(simAj.riego)} m³</b><span>${simAj.deficit > 0.005 * simAj.demanda + 1 ? 'faltarían ' + n0(simAj.deficit) + ' m³' : 'es factible con el agua disponible'}</span></div></div>`;
      const x = R.semanas.map(w => w.corta), xf = R.semanas.map(w => `${w.label} · ${w.inicio}`);
      const c1 = $('[data-out="ch1"]', el);
      if (c1) C.chart(c1, { x, xFull: xf, height: 320, yLabel: 'm³/semana', y2Label: 'm³ en tranque', unit: 'm³', stacked: true, series: [
        { name: 'Oferta (canal + pozo)', type: 'bar', color: '#BDE7F3', values: op.rows.map(r => r.canal + r.pozo) },
        { name: 'Referencia ETc', type: 'line', color: COL.demanda, width: 2.6, values: ref },
        { name: 'Optimizado propuesto', type: 'line', color: COL.riego, width: 3.2, values: op.rows.map(r => r.riego) },
        { name: 'Ajustado por productor', type: 'line', color: COL.pozo, dash: '6 4', values: simAj.rows.map(r => r.riego) },
        ...(P.oferta.tranque.activo ? [{ name: 'Tranque', type: 'line', axis: 'y2', color: COL.tranque, dash: '2 3', values: op.rows.map(r => r.almacen) }] : [])] });
      let a1 = 0, a2 = 0, a3 = 0;
      const c2 = $('[data-out="ch2"]', el);
      if (c2) C.chart(c2, { x, xFull: xf, height: 240, yLabel: 'm³ acumulados', unit: 'm³', series: [
        { name: 'Déficit vs referencia (propuesto)', type: 'area', color: COL.deficit, values: ref.map((d, i) => a1 += Math.max(0, d - op.rows[i].riego)) },
        { name: 'Déficit vs referencia (ajustado)', type: 'line', color: COL.pozo, dash: '6 4', values: ref.map((d, i) => a2 += Math.max(0, d - simAj.rows[i].riego)) },
        { name: 'Agua no utilizada / rebalse', type: 'line', color: COL.agua, values: op.rows.map(r => a3 += r.sobrante) }] });
      const rc = $('[data-out="recs"]', el); if (rc) rc.innerHTML = A.recsHTML(R.recomendaciones);
      const es = $('[data-out="estr"]', el);
      if (es) es.innerHTML = `<div class="tabla-wrap"><table class="tbl"><thead><tr><th>Estrategia</th><th>Demanda</th><th>Riego posible</th><th>Déficit</th><th>Cobertura</th><th>Pozo usado</th><th>Evaporación</th><th>Sobrante</th></tr></thead><tbody>${['completo', 'rdc', 'rds'].map(k => { const s = est[k].sim; return `<tr class="${P.demanda.estrategia === k ? 'sel' : ''}"><td><b>${ESTR[k]}</b></td><td>${n0(s.demanda)} m³</td><td>${n0(s.riego)} m³</td><td class="${s.deficit > 1 ? 'mal-t' : ''}">${n0(s.deficit)} m³</td><td><div class="barra"><i style="width:${Math.min(100, s.cobertura * 100)}%;background:${s.cobertura >= 0.995 ? COL.riego : s.cobertura >= 0.85 ? COL.eto : COL.deficit}"></i><span>${Math.round(s.cobertura * 100)}%</span></div></td><td>${n0(s.pozo)} m³</td><td>${n0(s.evap)} m³</td><td>${n0(s.sobrante)} m³</td></tr>`; }).join('')}</tbody></table></div>`;
      const ms = $('[data-out="mes"]', el);
      if (ms) { const M = mesesTemp(); ms.innerHTML = `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Mes</th><th>Oferta</th><th>Referencia</th><th>Propuesto</th><th>Déficit</th></tr></thead><tbody>${M.map(m => { const ix = R.semanas.map((w, i) => E.month(w.inicio) === m ? i : -1).filter(i => i >= 0); const g = f => E.sum(ix.map(f)); return `<tr><td>${E.MESES[m]}</td><td>${n0(g(i => op.rows[i].canal + op.rows[i].pozo))}</td><td>${n0(g(i => ref[i]))}</td><td>${n0(g(i => op.rows[i].riego))}</td><td>${n0(g(i => Math.max(0, ref[i] - op.rows[i].riego)))}</td></tr>`; }).join('')}</tbody></table></div><p class="muted small">Valores en m³; las semanas se asignan al mes en que comienzan.</p>`; }
      const sc = $('[data-out="sec"]', el);
      if (sc) sc.innerHTML = `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Prioridad</th><th>Demanda</th><th>Asignado</th><th>Cobertura</th></tr></thead><tbody>${R.prog.map((s, k) => { const ps = P.sectores.find(x => x.id === s.id) || {}; const d = R.dem.sectores[k]; return `<tr><td>${esc(s.nombre)}</td><td>${['', 'Alta', 'Media', 'Baja'][ps.prioridad || 2]}</td><td>${n0(d.totalM3)} m³</td><td>${n0(s.totalM3)} m³</td><td><div class="barra"><i style="width:${s.factor * 100}%"></i><span>${Math.round(s.factor * 100)}%</span></div></td></tr>`; }).join('')}</tbody></table></div>`;
    }
  };

  /* ================= HISTÓRICO ================= */
  A.vistas.historico = {
    render(el) {
      const P = A.P;
      el.innerHTML = cab('Comparar con el riego histórico', 'Carga los riegos reales de una temporada (volúmenes, horas o láminas por sector) y compáralos con la distribución que propone la plataforma, con la misma oferta y clima.', `<button class="btn primary" id="b-hist">${ico('subir')} Importar riegos históricos</button>`) +
        `<div class="aviso agua small">Para evaluar una temporada pasada, duplica la finca en "Mi cuenta", cambia las fechas de la temporada y carga su clima y su oferta. Los registros con fechas de otras temporadas se trasladan por año a la temporada actual.</div>` +
        `<div data-out="res"></div>`;
      $('#b-hist').onclick = () => this.importar();
      this.salidas(el);
    },
    async importar() {
      const P = A.P, f = await pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
      const t = await IO.readTable(f);
      const m = await A.mapearColumnas(t, [
        { k: 'fecha', label: 'Fecha', req: true, regs: [/fecha|date|dia/] }, { k: 'sector', label: 'Sector (opcional)', regs: [/sector|cuartel|lote|nombre/] },
        { k: 'valor', label: 'Cantidad regada', req: true, regs: [/m3|volumen|horas|tiempo|lamina|mm|riego|valor/] }
      ], 'Importar riegos históricos', `<label class="fld"><span>Unidad</span><select data-x="unidad"><option value="m3">m³</option><option value="horas">horas de riego</option><option value="mm">mm (lámina)</option></select></label><label class="chk"><input type="checkbox" data-x="reemplazar" checked><span>Reemplazar registros anteriores</span></label>`);
      if (!m) return;
      const areaTot = E.sum(P.sectores.map(s => +s.areaHa || 0));
      const regs = [];
      t.rows.forEach(r => {
        const ts = E.parseFecha(r[m.fecha]), v = E.num(r[m.valor]); if (!ts || !isFinite(v)) return;
        const nm = m.sector >= 0 ? String(r[m.sector]).trim().toLowerCase() : '';
        const s = nm ? P.sectores.find(x => x.nombre.trim().toLowerCase() === nm) : null;
        let m3 = v;
        if (m.extra.unidad === 'mm') m3 = v * (s ? +s.areaHa : areaTot) * 10;
        if (m.extra.unidad === 'horas') m3 = s ? v * E.ppSistema(s) * s.areaHa * 10 : NaN;
        if (isFinite(m3)) regs.push({ fecha: E.iso(ts), sectorId: s ? s.id : null, m3 });
      });
      if (!regs.length) return toast('No se reconocieron registros (revisa fechas, sectores y unidad)', 'error');
      P.historico = (m.extra.reemplazar ? [] : P.historico).concat(regs);
      A.cambio(); this.salidas($('#view')); toast(regs.length + ' registros importados');
    },
    salidas(el) {
      const P = A.P, R = A.R, o = $('[data-out="res"]', el); if (!o) return;
      if (!P.historico || !P.historico.length) { o.innerHTML = card('', `<div class="vacio">${ico('historico', 'xl')}<h3>Sin registros históricos</h3><p>Formato sugerido: <code>fecha;sector;m3</code> (una fila por riego). También se aceptan horas o mm.</p></div>`); return; }
      const ini = P.finca.inicio, fin = P.finca.fin, y0 = +ini.slice(0, 4);
      const mover = f => { for (let d = -6; d <= 6; d++) { const g = (+f.slice(0, 4) + d) + f.slice(4); if (g >= ini && g <= fin) return g; } return null; };
      const hist = R.semanas.map(() => 0);
      let fuera = 0, movidos = 0;
      P.historico.forEach(h => { const f = h.fecha >= ini && h.fecha <= fin ? h.fecha : (movidos++, mover(h.fecha)); if (!f) { fuera++; return; } const i = R.semanas.findIndex(w => f >= w.inicio && f <= w.fin); if (i >= 0) hist[i] += h.m3; });
      const refSel = A.temp.refHist || 'actual';
      const ref = refSel === 'completo' ? R.estrategias.completo.dem.totalSem : R.dem.totalSem;
      const prop = R.optim.sim.rows.map(r => r.riego);
      const cmp = E.compararHistorico(ref, hist, prop);
      const area = E.sum(P.sectores.map(s => +s.areaHa || 0)) || 1, mm = v => v / area / 10;
      o.innerHTML = `<div class="kpis"><div class="kpi">${ico('historico')}<div><small>Riego histórico</small><b>${n0(E.sum(hist))} m³</b><span>${n0(P.historico.length)} registros${movidos ? ` · ${movidos} trasladados de año` : ''}${fuera ? ` · ${fuera} fuera de temporada` : ''}</span></div></div>
        <div class="kpi coral">${ico('demanda')}<div><small>Déficit acumulado histórico</small><b>${n0(mm(cmp.deficitHist))} mm</b><span>${n0(cmp.deficitHist)} m³</span></div></div>
        <div class="kpi verde">${ico('ok')}<div><small>Déficit con la plataforma</small><b>${n0(mm(cmp.deficitProp))} mm</b><span>${n0(cmp.deficitProp)} m³</span></div></div>
        <div class="kpi agua">${ico('balance')}<div><small>Reducción del déficit</small><b>${n0(cmp.reduccionPct, 1)}%</b><span>${n0(mm(cmp.reduccion), 1)} mm${cmp.ttest ? ` · t pareada p = ${cmp.ttest.p < 0.001 ? '< 0,001' : n0(cmp.ttest.p, 3)}` : ''}</span></div></div></div>` +
        card('Distribución semanal', `<div class="row"><label class="fld inline"><span>Demanda de referencia</span><select id="ref-h"><option value="actual" ${refSel === 'actual' ? 'selected' : ''}>Estrategia seleccionada (${ESTR[P.demanda.estrategia]})</option><option value="completo" ${refSel === 'completo' ? 'selected' : ''}>100% ETc</option></select></label></div><div id="ch-h1"></div>`) +
        card('Déficit acumulado semanal', `<div id="ch-h2"></div>${cmp.ttest ? `<p class="muted small">Prueba t de Student pareada (déficit semanal histórico vs propuesto, n = ${cmp.ttest.gl + 1} semanas): t = ${n0(cmp.ttest.t, 2)}, gl = ${cmp.ttest.gl}, p = ${n0(cmp.ttest.p, 4)}. ${cmp.ttest.p < 0.05 ? 'Diferencia significativa (p < 0,05).' : 'Sin diferencia significativa.'}</p>` : ''}`);
      $('#ref-h').onchange = e => { A.temp.refHist = e.target.value; this.salidas(el); };
      const x = R.semanas.map(w => w.corta);
      C.chart($('#ch-h1'), { x, height: 280, yLabel: 'm³/semana', unit: 'm³', series: [{ name: 'Histórico', type: 'bar', color: '#C9D6D1', values: hist }, { name: 'Demanda referencia', type: 'line', color: COL.demanda, values: ref }, { name: 'Propuesto plataforma', type: 'line', color: COL.riego, width: 3, values: prop }] });
      C.chart($('#ch-h2'), { x, height: 240, yLabel: 'mm acumulados', unit: 'mm', fmtDec: 1, series: [{ name: 'Histórico', type: 'area', color: COL.deficit, values: cmp.filas.map(f => mm(f.acH)) }, { name: 'Plataforma', type: 'area', color: COL.riego, values: cmp.filas.map(f => mm(f.acP)) }] });
    }
  };

  /* ================= FÓRMULAS Y GLOSARIO ================= */
  A.vistas.ayuda = {
    render(el) {
      const F = (n, t, f, d) => `<div class="formula"><span class="fn">${n}</span><div><b>${t}</b><code>${f}</code><small>${d}</small></div></div>`;
      el.innerHTML = cab('Fórmulas y glosario', 'Todo lo que calcula la plataforma, con su referencia. Los coeficientes se editan en "Demanda y Kc".') +
        `<div class="grid2">${card('Oferta hídrica', [
          F('Canal', 'Desmarque y turnos (planilla)', 'Q (m³/h) = acciones × l/s por acción × desmarque × Ef. conducción × 3,6; V mes = Q × horas de turno × turnos', 'Delorit et al. (2019); Guzmán (2008). 1 acción ≈ 1 l/s = 0,001 m³/s.'),
          F('Canal', 'Caudal continuo con prorrata', 'Q = acciones × l/s × prorrata × (días con turno / días del mes) × Ef. conducción', '1 l/s = 86,4 m³/día.'),
          F('Canal', 'Volumen por acción', 'V = acciones × m³/acción × % mensual × Ef. conducción', 'Volumen por acción fijado por la Junta de Vigilancia.'),
          F('Pozo', 'Pozo profundo', 'V = Q (l/s) × 3,6 × horas/día × días', 'Limitado por el máximo de temporada; costo = V × kWh/m³ × $/kWh.'),
          F('Ec. 1', 'Volumen evaporado del tranque', 'E_vol = A · E · D / 1000', 'A área espejo (m²), E evaporación (mm/d), D días (Tian et al., 2022).'),
          F('Ec. 2', 'Evaporación Penman simplificada', 'E₀ ≈ 0,047·Rs·√(T+9,5) − 2,4·(Rs/Ra)² + 0,09·(T+20)·(1−HR/100)', 'Valiantzas (2006). Ra según FAO-56 ec. 21.'),
          F('Balance', 'Tranque semanal', 'S(t+1) = mín(Vmáx, S + canal + pozo − evap − riego)', 'El exceso sobre Vmáx se registra como rebalse.')].join(''))}
        ${card('Demanda hídrica', [
          F('ETo', 'Penman-Monteith FAO-56', 'ETo = [0,408Δ(Rn−G) + γ·900/(T+273)·u₂·(es−ea)] / [Δ + γ(1+0,34u₂)]', 'Allen et al. (1998). Si falta Rs se estima por Hargreaves-Samani.'),
          F('ETc', 'Evapotranspiración del cultivo', 'ETc = Kc · ETo', 'FAO-56; Kc tabulado: curva vs GDD desde brotación (Anexo 2, Fidelibus et al., 2022) o valor por etapa.'),
          F('GDD', 'Tiempo térmico', 'Promedio: máx(0,(Tmáx+Tmín)/2 − Tb) · Modificado · Seno simple · Triángulo simple', 'Tb = 10 °C; acumulado desde el 1 de agosto. Etapas: brotación 80, floración 350, cuaje 450, envero 850, madurez 1200 GDD (Paredes et al., 2025).'),
          F('Ec. 3', 'Área foliar', 'AF = 17,184 · LBP − 325,03', 'Costanza et al. (2004). Se aplica por brote (cm²) y se multiplica por los brotes de la planta.'),
          F('Ec. 4', 'Índice de área foliar', 'IAF = AF / superficie de suelo', 'Watson (1947). 2,2 × 0,8 = 1,76 m² por planta.'),
          F('Ec. 5', 'Kc por IAF', 'Kc = 0,54 · IAF + 0,16', 'Munitz et al. (2019).'),
          F('Ec. 6', 'Kc por NDVI', 'Kc = 1,048 · NDVI − 0,080', 'Al-Bakri et al. (2022). NDVI = media del cluster de mayor superficie.'),
          F('Ec. 7–8', 'Balance en la zona radical', 'ETc = R + Pef + Ac − Es − Pprof − ΔS → fuera de riegos: ETc = ΔS', 'Hillel (1998). Se excluye la fase de drenaje tras cada aporte.'),
          F('Ec. 9', 'Factor de irrigación', 'FI = ETc / ETo', 'Vera et al. (2019); Gárate-Cortés et al. (2025). Mediana mensual de la sonda o FI por etapa.'),
          F('Suelo', 'Umbral de riego (planilla)', 'CC perfil = CC/100·Da·prof; umbral = (CC − PMP) perfil · MAD; se riega si Hw < CC − umbral', 'Con CC 28%, PMP 14%, Da 1,35, 400 mm y MAD 0,3 → 22,68 mm.'),
          F('Bruta', 'Lámina bruta', 'Db = (ETc × %estrategia − Pef) / (Ea · CU · Es)', 'Gurovich (1985); Oker et al. (2019).')].join(''))}</div>
        <div class="grid2">${card('Programa y análisis', [
          F('pp', 'Precipitación del sistema', 'pp (mm/h) = q gotero × líneas / (dist. goteros × entre hilera)', '4 L/h, 0,8 m × 2,2 m → 2,27 mm/h.'),
          F('Tiempo', 'Duración y frecuencia', 'Balance de suelo: riegos/semana = eventos del balance; duración = Db / (riegos · pp)', 'Alternativa: riegos = ⌈Db / lámina máx⌉. Con sonda: frecuencia = (CCS − PR)/ETc; tiempo = (NLL − PR)/pp (Callejas y Seguel, 2021).'),
          F('k-medias', 'Segmentación por vigor', 'k = argmax Silhouette(k), k = 2…5', 'Mirhashemi y Mirzaei (2022). Silhouette s = (b − a)/máx(a, b).'),
          F('Zonas', 'Zonas de manejo', 'k-medias sobre [NDVI, CEM] estandarizados + variedad', 'Yu y Kurtural (2020).'),
          F('Plan', 'Reparto con escasez', 'f_sector = máx(0, 1 − x·w_prioridad); x mínimo factible', 'w = 0,5 alta · 1 media · 1,5 baja.'),
          F('t', 'Comparación con histórico', 't pareada sobre déficit semanal', 'Di Rienzo et al. (2005). Significativo si p < 0,05.')].join(''))}
        ${card('Glosario', `<dl class="glos">
          <dt>Acción de agua</dt><dd>Cuota proporcional del caudal de un canal o embalse, transferible. En el Limarí ≈ 1 l/s.</dd>
          <dt>Prorrata</dt><dd>Porcentaje del derecho que la Junta de Vigilancia entrega según la disponibilidad.</dd>
          <dt>Desmarque</dt><dd>Volumen por acción asignado para la temporada desde el embalse.</dd>
          <dt>Eficiencia de conducción</dt><dd>Fracción del agua de bocatoma que llega al predio (pérdidas por infiltración).</dd>
          <dt>NDVI</dt><dd>Índice de vegetación (NIR − Rojo)/(NIR + Rojo). Más alto = más vigor.</dd>
          <dt>CEM / CEa</dt><dd>Conductividad electromagnética aparente del suelo; refleja textura, humedad y sales.</dd>
          <dt>NLL · CCS · PR</dt><dd>Nivel de lleno, capacidad de campo sonda y punto de recarga: líneas de gestión del riego inteligente.</dd>
          <dt>RDC</dt><dd>Riego deficitario controlado: menos agua en etapas fenológicas no críticas.</dd>
          <dt>RDS</dt><dd>Riego deficitario sostenido: fracción constante de la ETc.</dd>
          <dt>GDD</dt><dd>Grados-día: Σ máx(0, Tmedia − 10 °C) desde brotación.</dd></dl>`)}</div>
        ${card('Formatos de archivo aceptados', `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Dato</th><th>Columnas mínimas</th><th>Ejemplo</th></tr></thead><tbody>
          <tr><td>Clima diario u horario</td><td>fecha, (hora), tmax/tmin o temperatura, hr, radiación, viento, lluvia, (eto)</td><td><code>2025-10-01;24,1;9,3;62;21,4;1,8;0;4,2</code></td></tr>
          <tr><td>Sonda de capacitancia</td><td>fecha y hora + humedad por profundidad (% vol) o suma (mm)</td><td><code>01/10/2025 13:00;28,1;30,4;31,2</code></td></tr>
          <tr><td>CEM</td><td>lat, lon (o X, Y UTM) y valor</td><td><code>-30.7121;-71.3570;34,5</code></td></tr>
          <tr><td>NDVI</td><td>lat, lon, ndvi (puntos) o fecha, sector, ndvi (promedios) o GeoTIFF</td><td><code>2025-12-20;Sector 1;0,62</code></td></tr>
          <tr><td>Riego histórico</td><td>fecha, sector, m³ | horas | mm</td><td><code>2024-12-03;Sector 4;180</code></td></tr></tbody></table></div><p class="muted small">Se aceptan separadores ; , o tabulación, coma decimal y archivos Excel (.xlsx). Hay plantillas en la carpeta <code>plantillas/</code>.</p>`)}`;
    }
  };

  /* ================= CUENTA Y FINCAS ================= */
  A.vistas.perfil = {
    async render(el) {
      const P = A.P, u = A.user || {};
      P.usuario = P.usuario || {};
      el.innerHTML = cab('Mi cuenta y fincas') + `<div class="grid2">
        ${card('Usuario', `<div class="user-card">${u.foto ? `<img src="${esc(u.foto)}" alt="">` : `<span class="av xl">${esc((P.usuario.nombre || u.nombre || '?').slice(0, 1).toUpperCase())}</span>`}<div><b>${esc(u.email || 'Sin correo')}</b><small>${u.nube ? 'Cuenta ' + (u.proveedor === 'google.com' ? 'Google' : 'con correo') + ' · datos en la nube' : 'Modo local · datos solo en este navegador'}</small></div></div>
          <div class="fgrid">${fld('Nombre de usuario', 'usuario.nombre', { type: 'text' })}${fld('Rol', 'usuario.rol', { options: ['Agricultor', 'Empresario / administrador', 'Asesor de riego', 'Estudiante / investigador'] })}${fld('Empresa o viña', 'usuario.empresa', { type: 'text' })}</div>
          <button class="btn ghost" id="b-salir">Cerrar sesión</button>`)}
        ${card('Finca y temporada', `<div class="fgrid">${fld('Nombre de la finca', 'finca.nombre', { type: 'text' })}${fld('Ubicación', 'finca.ubicacion', { type: 'text' })}${fld('Latitud', 'finca.lat', { help: 'Se usa para la radiación extraterrestre, la ETo y el clima virtual.' })}${fld('Longitud', 'finca.lon')}${fld('Altitud', 'finca.elev', { unit: 'm' })}${fld('Inicio de temporada', 'finca.inicio', { type: 'date' })}${fld('Fin de temporada', 'finca.fin', { type: 'date' })}</div>`)}
        </div>
        ${card('Mis fincas', `<div id="fincas" class="fincas"><p class="muted">Cargando…</p></div><div class="row wrap"><button class="btn primary" id="b-nueva">${ico('mas')} Nueva finca</button><button class="btn" id="b-dup">Duplicar esta finca</button><button class="btn" id="b-exp">${ico('bajar')} Exportar respaldo (JSON)</button><button class="btn" id="b-imp">${ico('subir')} Importar respaldo</button><button class="btn" id="b-demo2">Cargar ejemplo del Limarí</button><button class="btn" id="b-proto">Cargar datos de mi planilla (TESIS_EXCEL)</button></div>`)}
        ${card('Privacidad y datos', `<p class="small">En modo local tus fincas se guardan solo en este navegador; nadie más las ve. Con cuenta Google o correo se guardan además en tu espacio privado de la nube, al que solo tú tienes acceso. La plataforma no usa cookies de seguimiento ni publicidad.</p><div class="row wrap"><button class="btn ghost" id="b-borrar-todo">${ico('basura')} Borrar todos mis datos de este navegador</button></div>`)}`;
      $('#b-salir').onclick = () => A.salir();
      $('#b-nueva').onclick = async () => { await A.guardarYa(); const N = S.proyectoVacio('Finca ' + new Date().toLocaleDateString('es-CL')); N.usuario = P.usuario; await A.abrirProyecto(N, true); location.hash = 'perfil'; A.ir('perfil'); toast('Finca nueva creada'); };
      $('#b-dup').onclick = async () => { await A.guardarYa(); const N = JSON.parse(JSON.stringify(P)); N.id = S.uid(); N.finca.nombre += ' (copia)'; await A.abrirProyecto(N, true); A.ir('perfil'); toast('Finca duplicada'); };
      $('#b-exp').onclick = () => IO.download(`crea-riego_${(P.finca.nombre || 'finca').replace(/\W+/g, '_')}.json`, JSON.stringify(P), 'application/json');
      $('#b-imp').onclick = async () => { const f = await pedirArchivo('.json'); if (!f) return; try { const N = S.validarProyecto(JSON.parse(await IO.readText(f))); if (await confirmar('¿Importar como finca nueva?', 'Importar')) { N.id = S.uid(); await A.abrirProyecto(N, true); A.ir('perfil'); } } catch (e) { toast(e.message, 'error'); } };
      $('#b-demo2').onclick = async () => { await A.guardarYa(); await A.cargarDemo(); };
      $('#b-proto').onclick = async () => { await A.guardarYa(); await A.cargarPrototipo(); };
      $('#b-borrar-todo').onclick = async () => {
        if (!await confirmar('Se borrarán <b>todas las fincas guardadas en este navegador</b> y tu perfil local. No se puede deshacer. Si quieres conservarlas, primero descarga un respaldo (JSON).', 'Borrar todo')) return;
        try { const l = await Auth.listar(); for (const f of l) await Auth.borrarLocal(f.id); await Auth.perfilLocal(null); } catch (e) { console.warn(e); }
        location.hash = ''; location.reload();
      };
      $('#b-borrar-todo').onclick = async () => {
        if (!await confirmar('Se borrarán <b>todas las fincas guardadas en este navegador</b> y tu perfil local. No se puede deshacer. Si quieres conservarlas, primero descarga un respaldo (JSON).', 'Borrar todo')) return;
        try { const l = await Auth.listar(); for (const f of l) await Auth.borrarLocal(f.id); await Auth.perfilLocal(null); } catch (e) { console.warn(e); }
        location.hash = ''; location.reload();
      };
      A.enlazar(el, null, i => { if (i.dataset.b === 'finca.inicio' || i.dataset.b === 'finca.fin') { if (P.finca.fin <= P.finca.inicio) { toast('El fin debe ser posterior al inicio', 'error'); return; } } A.cambio(); });
      const lst = await Auth.listar().catch(() => []);
      const box = $('#fincas'); if (!box) return;
      box.innerHTML = lst.map(f => `<div class="finca ${f.id === P.id ? 'on' : ''}"><div class="grow"><b>${esc(f.nombre || 'Sin nombre')}</b><small>${f.actualizado ? 'Actualizada ' + new Date(f.actualizado).toLocaleString('es-CL') : ''}</small></div>${f.id === P.id ? '<span class="chip verde sm">abierta</span>' : `<button class="btn sm" data-abrir="${f.id}">Abrir</button><button class="icon-btn" data-borrar="${f.id}">${ico('basura')}</button>`}</div>`).join('') || '<p class="muted">Sin fincas guardadas.</p>';
      $$('[data-abrir]', box).forEach(b => b.onclick = async () => { await A.guardarYa(); const N = await Auth.cargar(b.dataset.abrir); if (N) { await A.abrirProyecto(N, true); A.ir('inicio'); location.hash = 'inicio'; } });
      $$('[data-borrar]', box).forEach(b => b.onclick = async () => { if (!await confirmar('¿Borrar esta finca de forma permanente?', 'Borrar')) return; await Auth.borrar(b.dataset.borrar); this.render(el); });
    }
  };
})(window);
