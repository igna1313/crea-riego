/* Water Budget · Vistas: Programa de riego, Balance, Histórico, Fórmulas, Cuenta */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, C = root.Charts;
  const { $, $$, esc, n0, hm, ico, fld, toast, modal, confirmar, pedirArchivo, card, cab, COL, ESTR, mesesTemp, sinSectores } = A;
  const parseHM = s => { s = String(s || '').trim(); if (!s) return NaN; const m = s.match(/^(\d+):(\d{1,2})$/); return m ? +m[1] + +m[2] / 60 : E.num(s); };

  /** m³ efectivos por sector y semana, considerando ajustes manuales del productor */
  function efectivo(R, P) {
    if (E.riego233) return E.riego233.efectivoPorFuente(R, P); // v2.33: cada sector usa su fuente de riegos (plataforma, histórico o ingresado); sin elección es igual que antes
    const aj = (P.programa && P.programa.ajustes) || {};
    return R.prog.map(s => s.semanas.map((w, i) => { const a = aj[s.id + '|' + i]; if (!a) return w.m3; const mm = (+a.riegos || 0) * (+a.tRiego || 0) * s.pp; return mm * s.area * 10; }));
  }
  A.efectivo = efectivo;

  /* ================= PROGRAMA ================= */
  const grDe = sid => ((A.P.sectores.find(x => x.id === sid)) || {}).grupoRiego || '';
  /** Filtro por grupo de riego (v2.7): solo muestra u oculta filas; no cambia ningún cálculo. Subtotales del grupo en la semana. */
  function filtroGrupoHtml(R, i) {
    const grs = [...new Set(A.P.sectores.map(s => s.grupoRiego).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    if (!grs.length) return '';
    const sel = A.temp.grupoProg || '', sub = grs.map(g => { const ps = R.prog.filter(p => grDe(p.id) === g); return `<span class="chip sm ${sel === g ? 'verde' : ''}">${esc(g)}: ${n0(E.sum(ps.map(p => p.semanas[i].m3)))} m³ · ${hm(E.sum(ps.map(p => p.semanas[i].horas)))} h (${ps.length} sect.)</span>`; }).join(' ');
    return `<div class="row wrap"><label class="fld inline"><span>Grupo de riego</span><select data-gprog><option value="">Todos</option>${grs.map(g => `<option value="${esc(g)}" ${sel === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>${sub}<a class="small" href="#agrupar">Cambiar grupos</a></div>`;
  }
  function aplicarFiltroGrupo(el) { const g = A.temp.grupoProg || ''; $$('tr[data-gr]', el).forEach(tr => { tr.style.display = g && tr.dataset.gr !== g ? 'none' : ''; }); }
  A.vistas.programa = {
    render(el) {
      const P = A.P;
      if (!P.sectores.length) { el.innerHTML = cab('Programa de riego') + sinSectores(); return; }
      if (A.temp.sem == null) A.temp.sem = A.semanaHoy();
      if (P.programa && P.programa.tiempoMinRiego === undefined) P.programa.tiempoMinRiego = 1;   // v2.39: valor por defecto visible (0 o vacío = sin mínimo)
      el.innerHTML = cab('Programa de riego', 'Tiempos y frecuencias de riego por sector y semana, ajustados al agua disponible. Puedes modificar cualquier semana a tu criterio: la plataforma recalcula el balance.', `<button class="btn" id="b-xls">${ico('bajar')} Descargar Excel</button>`) +
        card('Criterios', `<div class="fgrid">${fld('Frecuencia de riego según', 'programa.modoFrecuencia', { options: Object.entries(E.MODOS_FRECUENCIA), help: 'ETc máxima semanal (por defecto, tu planilla): cada día se descuenta del suelo lo que gastó el viñedo (ETc); se riega cuando lo que falta para llenar el suelo alcanza la ETc del día de más consumo de esa semana. Así los riegos son más seguidos en semanas de calor y más espaciados en las frescas, y cada riego dura lo que el día más exigente de la semana. Los riegos se cuentan por semanas numeradas desde el inicio de temporada: semana 1 = días 1–7, semana 2 = días 8–14. Balance de suelo (MAD): se riega solo cuando se agota la parte del agua útil que permites perder; da pocos riegos largos. Lámina máxima: riegos = lámina semanal / lámina máxima por riego.' })}${fld('Lámina máxima por riego', 'programa.lamMaxRiego', { unit: 'mm', help: 'Agua que cabe en el bulbo sin percolar (NLL − PR de la sonda). Si un sector tiene sonda, se usa la de su sonda.' })}${fld('Riegos máximos por semana', 'programa.maxRiegosSemana', { step: 1 })}${fld('Riegos mínimos por semana', 'programa.minRiegosSemana', { step: 1 })}${fld('Horas de operación del cabezal por día', 'programa.horasDia', { unit: 'h' })}${fld('Sectores que riegan a la vez', 'programa.sectoresSimultaneos', { step: 1, help: 'Según el caudal del cabezal o bomba.' })}${fld('Ajustar al agua disponible (plan optimizado)', 'programa.aplicarOptimizacion', { type: 'checkbox', help: 'Si falta agua, recorta la demanda según la prioridad de cada sector para que el plan sea factible.' })}</div>
          <details class="mt det-prac"><summary class="link">Ajustes prácticos (opcional)</summary><div class="fgrid">${fld('Tiempo mínimo por riego', 'programa.tiempoMinRiego', { unit: 'h', ph: '0 = sin mínimo', step: 0.25, help: 'Un riego más corto que esto no alcanza a presurizar las líneas ni a mojar parejo. Si el plan de la tesis da riegos más cortos, se juntan en menos riegos más largos con la misma agua. El valor de la tesis se sigue mostrando al lado.' })}</div><p class="muted small">Con 0 o vacío no se juntan riegos y el plan es el de la tesis.</p></details>`) +
        (A.cabezalesCardHtml ? A.cabezalesCardHtml() : '') +
        `<div data-out="semana"></div>` +
        `<div data-out="calendario"></div>` +
        `<div data-out="turnos"></div>` +
        `<div data-out="verif"></div>` +
        card('Referencia por etapa fenológica (no es el plan)', '<p class="aviso sol small"><b>¿Cuál tiempo de riego aplico?</b> El del <b>plan semanal</b> (tabla «Semana …» de arriba, columna «Duración c/u (plan)»): ya considera la demanda real de esa semana y el agua disponible. Esta tabla es solo una <b>referencia</b>: muestra el riego «tipo» de cada etapa con su ETc máxima y sin recortes, por eso sus tiempos y frecuencias no coinciden con los del plan.</p><p class="muted small">Como en la planilla: frecuencia = días de la etapa / riegos (balance de suelo); tiempo de cada riego = umbral / (pp · Ea · CU · Es); tiempo diario equivalente = ETc máxima de la etapa / (pp · Ea · CU · Es).</p><div data-out="etapas"></div>') +
        card('Temporada completa', '<p class="muted small">Cada celda: número de riegos × duración de cada riego (h:mm). Toca una semana para verla en detalle. Un asterisco (*) marca las semanas en que el tiempo mínimo por riego juntó riegos cortos.</p><div data-out="matriz"></div>') +
        card('Horas de riego requeridas vs disponibles', '<div data-out="cap"></div>');
      $('#b-xls').onclick = () => exportarExcel();
      if (A.enlazarCabezales) A.enlazarCabezales(el);
      this.salidas(el);
    },
    salidas(el) {
      const P = A.P, R = A.R; if (!R || !P.sectores.length) return;
      const i = Math.min(A.temp.sem, R.semanas.length - 1), w = R.semanas[i];
      const aj = P.programa.ajustes = P.programa.ajustes || {};
      const ef = efectivo(R, P);
      const o = $('[data-out="semana"]', el);
      if (o) {
        o.innerHTML = card(`Plan de riego · Semana ${i + 1} · ${E.fmtCorta(w.inicio)} al ${E.fmtCorta(w.fin)}`, `<p class="small" data-plan><b>Este es el plan:</b> los tiempos y frecuencias de esta tabla son los que se aplican esta semana.</p><div class="row wrap"><button class="btn sm" id="s-prev">‹ Anterior</button><select id="s-sel">${R.semanas.map((x, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${x.label} · ${E.fmtCorta(x.inicio)}${k === A.semanaHoy() ? ' (hoy)' : ''}</option>`).join('')}</select><button class="btn sm" id="s-next">Siguiente ›</button><span class="chip ${R.capacidad[i].ok ? 'verde' : 'coral'}">${n0(R.capacidad[i].req, 1)} h de ${n0(R.capacidad[i].disp)} h disponibles</span></div>
          ${filtroGrupoHtml(R, i)}
          <div class="tabla-wrap"><table class="tbl prog"><thead><tr><th>Sector</th><th>Etapa</th><th>ETo sem.</th><th>Kc</th><th>Lámina bruta</th><th>Volumen</th><th>Horas totales</th><th>Riegos</th><th>Duración c/u<br><small>(plan)</small></th><th>Frecuencia<br><small>(plan · días enteros)</small> <i class="q" tabindex="0" data-tip="${esc(E.NOTA_FRECUENCIA)}">?</i></th><th>Ajuste del productor<br><small>Riegos · h:mm</small></th><th>Riego aplicado<br><small>(cuaderno)</small></th></tr></thead><tbody>${R.prog.map((s, k) => { const x = s.semanas[i], d = R.dem.sectores[k].semanas[i], a = aj[s.id + '|' + i], pr = !a && x.practico ? x.practico : null; return `<tr class="${a ? 'ajust' : ''}" data-gr="${esc(grDe(s.id))}"><td><i class="dot" style="background:${Geo.colorVariedad(s.variedad)}"></i><b>${esc(s.nombre)}</b><small class="muted"> ${esc(s.variedad)}</small>${grDe(s.id) ? ` <span class="chip sm" title="Grupo de riego">${esc(grDe(s.id))}</span>` : ''}</td><td><small>${E.ETAPAS[d.etapa] || ''} · ${n0(d.pct)}%</small></td><td>${n0(d.eto, 1)} mm</td><td>${n0(d.kc, 2)}</td><td>${n0(x.db, 1)} mm${x.dbDemanda != null ? `<br><small class="muted" title="Demanda bruta de la semana (para comparar)">Demanda ${n0(x.dbDemanda, 1)} mm</small>` : ''}</td><td>${n0(x.m3)} m³</td><td>${hm(x.horas)}</td><td><b>${pr ? pr.riegos : x.riegos || '–'}</b></td><td><b>${hm(pr ? pr.tRiego : x.tRiego)}</b></td><td class="td-frec">${x.riegos || (a && a.riegos) ? E.frecuenciaHtml(frecSemana(x, w.inicio, a), { sinN: true }) : '–'}${pr ? `<small class="muted prac-tesis" style="display:block" data-tesis title="Plan de la tesis (sin tiempo mínimo por riego)">Tesis: ${x.riegos} × ${hm(x.tRiego)} · ${x.frec.cada}</small>${pr.corto ? '<small class="prac-corto" style="display:block" data-corto>Riego corto: considera sumarlo a la semana siguiente</small>' : ''}` : ''}</td><td class="aj"><input type="number" step="1" min="0" data-ajr="${s.id}" value="${a ? a.riegos : ''}" placeholder="${pr ? pr.riegos : x.riegos || 0}"><input type="text" data-ajt="${s.id}" value="${a ? hm(a.tRiego) : ''}" placeholder="${hm(pr ? pr.tRiego : x.tRiego)}">${a ? `<button class="icon-btn" data-ajx="${s.id}" title="Quitar ajuste">${ico('x')}</button>` : ''}${a ? `<small>${n0(ef[k][i])} m³</small>` : ''}</td>${A.planCelda ? A.planCelda(s, i) : '<td></td>'}</tr>`; }).join('')}
          <tr class="tot"><td colspan="5">Total semana</td><td>${n0(E.sum(R.prog.map(s => s.semanas[i].m3)))} m³</td><td>${hm(E.sum(R.prog.map(s => s.semanas[i].horas)))}</td><td colspan="3"></td><td>${Object.keys(aj).some(k => k.endsWith('|' + i)) ? n0(E.sum(ef.map(r => r[i]))) + ' m³ ajustado' : ''}</td><td>${A.planTotal ? A.planTotal(i) : ''}</td></tr></tbody></table></div>
          <p class="muted small">Duración = lámina bruta / precipitación del sistema. Riegos = ${A.P.programa.modoFrecuencia === 'lamina' ? 'lámina semanal / lámina máxima por riego' : A.P.programa.modoFrecuencia === 'suelo' ? 'eventos del balance de agua en el suelo de esa semana, con agotamiento permitido (mínimo 1 si hay demanda)' : 'días en que el déficit acumulado del suelo alcanza la ETc del día de más consumo de la semana (planilla); la duración de cada riego es esa ETc máxima / (PP·Ea·CU·Es). Si el agua no alcanza, se acorta la duración de cada riego y se mantienen los días. Semana N = días (N−1)·7+1 a N·7 desde el inicio de temporada'}. Factor de recorte del plan: ${R.prog.map(s => `${esc(s.nombre)} ${Math.round(s.factor * 100)}%`).join(' · ')}</p>
          <p class="aviso agua small frec-nota" data-frec-nota><i class="q" tabindex="0" data-tip="${esc(E.NOTA_FRECUENCIA)}">?</i> <b>Frecuencia en días enteros.</b> La planilla calcula la frecuencia como promedio (días de la semana ÷ riegos), por eso puede dar 1,8 días. En el campo se riega en días enteros: ${notaSemana(R, i)}</p>`);
        $('#s-prev').onclick = () => { A.temp.sem = Math.max(0, i - 1); this.salidas(el); };
        $('#s-next').onclick = () => { A.temp.sem = Math.min(R.semanas.length - 1, i + 1); this.salidas(el); };
        $('#s-sel').onchange = e => { A.temp.sem = +e.target.value; this.salidas(el); };
        const setAj = (sid, k, v) => { const key = sid + '|' + i, s = R.prog.find(x => x.id === sid), x = s.semanas[i]; const b0 = x.practico || x, a = aj[key] || { riegos: b0.riegos, tRiego: b0.tRiego }; a[k] = v; if (!isFinite(a.riegos) || !isFinite(a.tRiego)) delete aj[key]; else aj[key] = a; A.cambio(); };
        $$('[data-ajr]', o).forEach(inp => inp.onchange = () => setAj(inp.dataset.ajr, 'riegos', inp.value === '' ? NaN : E.num(inp.value)));
        $$('[data-ajt]', o).forEach(inp => inp.onchange = () => setAj(inp.dataset.ajt, 'tRiego', parseHM(inp.value)));
        $$('[data-ajx]', o).forEach(b => b.onclick = () => { delete aj[b.dataset.ajx + '|' + i]; A.cambio(); });
      }
      const et = $('[data-out="etapas"]', el);
      if (et) {
        const FE = ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez', 'Postcosecha'].filter(f => R.dem.sectores.some(x => x.porEtapa.some(e => e.etapa === f)));
        et.innerHTML = `<div class="tabla-wrap"><table class="tbl compacta nowrap"><thead><tr><th rowspan="2">Sector</th><th rowspan="2">Umbral</th>${FE.map(f => `<th colspan="3" class="c">${f}</th>`).join('')}</tr><tr>${FE.map(() => '<th>Frec. (ref.)</th><th>T. riego (ref.)</th><th>T. diario (ref.)</th>').join('')}</tr></thead><tbody>${R.dem.sectores.map(x => `<tr><td><b>${esc(x.nombre)}</b></td><td>${n0(x.suelo.umbral, 1)} mm</td>${FE.map(f => { const e = x.porEtapa.find(q => q.etapa === f); return e ? `<td>${e.frecuencia ? 'c/' + E.frecuenciaEtapaEntera(e.frecuencia) + ' d <small class="frec-prom">Promedio ' + n0(e.frecuencia, 1) + ' d</small>' : '<span class="muted">Sin riego</span>'}</td><td>${hm(e.tiempoRiego)} h</td><td>${hm(e.tiempoDiario)} h</td>` : '<td colspan="3" class="muted">–</td>'; }).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">Fechas de cada etapa (${esc(R.dem.sectores[0] ? R.dem.sectores[0].nombre : '')}): ${R.dem.sectores[0] ? R.dem.sectores[0].porEtapa.map(e => `${e.etapa} ${E.fmtCorta(e.desde)}–${E.fmtCorta(e.hasta)}`).join(' · ') : ''}</p>`;
      }
      const m = $('[data-out="matriz"]', el);
      if (m) {
        const mx = Math.max(1, ...R.prog.flatMap(s => s.semanas.map(x => x.horas)));
        m.innerHTML = `<div class="tabla-wrap"><table class="tbl matriz"><thead><tr><th>Sector</th>${R.semanas.map((x, k) => `<th class="${k === i ? 'sel' : ''}" data-col="${k}">${x.corta}</th>`).join('')}<th>Total</th></tr></thead><tbody>${R.prog.map(s => `<tr data-gr="${esc(grDe(s.id))}"><td><b>${esc(s.nombre)}</b>${grDe(s.id) ? ` <span class="chip sm">${esc(grDe(s.id))}</span>` : ''}</td>${s.semanas.map((x, k) => { const a = aj[s.id + '|' + k]; const pr = !a && x.practico ? x.practico : null, r = a ? a.riegos : pr ? pr.riegos : x.riegos, t = a ? a.tRiego : pr ? pr.tRiego : x.tRiego, h = a ? a.riegos * a.tRiego : x.horas; return `<td data-col="${k}" class="${k === i ? 'sel' : ''} ${a ? 'ajust' : ''}" style="--h:${(h / mx).toFixed(2)}">${r ? `${r}×${hm(t)}` : '·'}${pr ? `<small class="prac-mk" title="Plan práctico. Tesis: ${x.riegos} × ${hm(x.tRiego)}">*</small>` : ''}</td>`; }).join('')}<td><b>${hm(s.totalHoras)}</b><small> ${n0(s.totalM3)} m³</small></td></tr>`).join('')}</tbody></table></div>`;
        $$('[data-col]', m).forEach(c => c.onclick = () => { A.temp.sem = +c.dataset.col; this.salidas(el); $('[data-out="semana"]').scrollIntoView({ behavior: 'smooth' }); });
      }
      const fg = $('[data-gprog]', el); if (fg) fg.onchange = () => { A.temp.grupoProg = fg.value; this.salidas(el); };
      aplicarFiltroGrupo(el);
      if (A.pintarCalendario) A.pintarCalendario($('[data-out="calendario"]', el), R);   // v2.47: calendario mensual del plan (solo lectura)
      if (A.pintarTurnos) A.pintarTurnos($('[data-out="turnos"]', el), R, i);
      pintarVerif($('[data-out="verif"]', el), R);
      const cp = $('[data-out="cap"]', el);
      if (cp) C.chart(cp, { x: R.semanas.map(w => w.corta), height: 220, yLabel: 'horas/semana', unit: 'h', series: [{ name: 'Horas requeridas (suma de sectores)', type: 'bar', color: COL.agua, values: R.capacidad.map(c => c.req) }, { name: 'Horas disponibles', type: 'line', color: COL.deficit, dash: '6 4', values: R.capacidad.map(c => c.disp) }] });
    }
  };
  /** v2.39 · «Verificación: agua del suelo con el riego aplicado»: solo lectura, plegada por defecto */
  function pintarVerif(cont, R) {
    if (!cont) return;
    const abierto = cont.querySelector('details') ? cont.querySelector('details').open : !!A.temp.verifAbierta;
    let V; try { V = E.verificarSuelo(A.P, R); } catch (e) { console.warn('verificarSuelo', e); cont.innerHTML = ''; return; }
    if (!V.sectores.length) { cont.innerHTML = ''; return; }
    if (!V.sectores.some(s => s.id === A.temp.verifSec)) A.temp.verifSec = V.sectores[0].id;
    const sel = V.sectores.find(s => s.id === A.temp.verifSec), fm = v => n0(v, 1).replace(/^-0$/, '0');
    const filas = V.sectores.map(s => `<tr class="${s.diasBajo > 0 ? 'ajust' : ''}"><td><b>${esc(s.nombre)}</b></td><td>${fm(s.hwMin)} mm · ${n0(s.hwMinPct, 0)} % CC</td><td>${s.fechaMin ? E.fmtCorta(s.fechaMin) : '–'}</td><td>${s.diasBajo}${s.dias ? ` <small class="muted">de ${s.dias}</small>` : ''}</td><td>${fm(s.umbral)} mm <small class="muted">${esc(s.umbralFuente)}</small></td><td>${s.diasPmp || 0}</td><td>${fm(s.etcNoCubierta || 0)} mm</td></tr>`).join('');
    const bajo = V.sectores.filter(s => s.diasBajo > 0);
    const aviso = bajo.length ? `<div class="aviso sol small" data-verif-aviso>Con el agua que se aplica, ${bajo.length === 1 ? 'el sector' : 'los sectores'} <b>${esc(bajo.map(s => s.nombre + ' (' + s.diasBajo + (s.diasBajo === 1 ? ' día' : ' días') + ')').join(', '))}</b> ${bajo.length === 1 ? 'queda' : 'quedan'} bajo el umbral de agua del suelo. Revisa la semana de cada caso en el gráfico.</div>` : '';
    cont.innerHTML = card('Verificación del suelo', `<details class="det-verif" ${abierto ? 'open' : ''}><summary class="link">Verificación: agua del suelo con el riego aplicado (opcional)</summary>
      <p class="muted small">Igual que el criterio de la tesis: cada semana (7 días) se riega cuando lo que falta para capacidad de campo alcanza la ETc máxima diaria de la semana, y el riego deja el suelo otra vez en capacidad de campo. La demanda se ajusta con el NDVI, el IAF o el factor de irrigación. Esta verificación sigue el agua del suelo día a día con el plan que se aplica: si el agua disponible no alcanza y el plan viene recortado (o lo ajustaste), cada riego repone solo esa parte. No cambia el plan.</p>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Agua mínima en el suelo (Hw)</th><th>Fecha</th><th>Días bajo el umbral</th><th>Umbral usado</th><th>Días en punto de marchitez</th><th>ETc no cubierta</th></tr></thead><tbody>${filas}</tbody></table></div><p class="muted small">El agua del suelo no baja del punto de marchitez del perfil: cuando el riego no alcanza, la diferencia se suma en «ETc no cubierta» (lo que el cultivo habría consumido y no tuvo). «Días bajo el umbral» cuenta los días con menos agua que el umbral.</p>${aviso}
      <div class="row wrap"><label class="fld inline"><span>Sector del gráfico</span><select data-verif-sec>${V.sectores.map(s => `<option value="${esc(s.id)}" ${s.id === sel.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label></div>
      <div data-out="verif-ch"></div></details>`);
    const det = cont.querySelector('details'), pintar = () => { const ch = $('[data-out="verif-ch"]', cont); if (ch && det.open) C.chart(ch, { x: R.semanas.map(w => w.corta), height: 220, yLabel: 'mm de agua en el suelo', unit: 'mm', series: [{ name: 'Agua en el suelo al final de la semana', type: 'line', color: COL.agua, values: R.semanas.map((w, k) => { const p = sel.semanal.find(q => q.i === k); return p ? +p.hw.toFixed(1) : null; }) }, { name: 'Umbral', type: 'line', color: COL.deficit, dash: '6 4', values: R.semanas.map(() => +sel.umbral.toFixed(1)) }, { name: 'Capacidad de campo', type: 'line', color: COL.verde || COL.agua, dash: '2 3', values: R.semanas.map(() => +sel.cc.toFixed(1)) }] }); };
    det.addEventListener('toggle', () => { A.temp.verifAbierta = det.open; if (det.open) pintar(); });
    $('[data-verif-sec]', cont).onchange = e => { A.temp.verifSec = e.target.value; pintarVerif(cont, R); };
    pintar();
  }
  /** v2.39 · Frecuencia entera de la semana que seguirá el productor: su ajuste, si no el plan práctico (si hay) y si no el de la tesis */
  function frecSemana(x, inicio, a) {
    if (!a && x.practico) return E.frecuenciaEntera({ riegos: x.practico.riegos, dias: x.practico.frec.dias, offsets: x.practico.frec.offsets, inicio });
    return E.frecuenciaPlan(x, inicio, a);
  }
  /** Frase para el productor: cuántos riegos hay esta semana en cada sector y en qué días (días enteros) */
  function notaSemana(R, i) {
    const w = R.semanas[i], aj = A.P.programa.ajustes || {};
    const L = R.prog.filter(s => s.semanas[i].riegos > 0 || aj[s.id + '|' + i]).map(s => { const f = frecSemana(s.semanas[i], w.inicio, aj[s.id + '|' + i]); return f.riegos ? `${esc(s.nombre)}: ${f.riegos} riego${f.riegos === 1 ? '' : 's'}, ${f.cada}, en estos días ${f.diasTxt}` : ''; }).filter(Boolean);
    return L.length ? 'esta semana son ' + L.join(' · ') + '.' : 'esta semana no hay riegos.';
  }
  async function exportarExcel() {
    const P = A.P, R = A.R, ef = efectivo(R, P);
    const prog = [['Semana', 'Inicio', 'Fin', 'Sector', 'Variedad', 'Etapa', 'ETo (mm)', 'Kc', '% ETc', 'Lámina bruta (mm)', 'Volumen (m³)', 'Horas totales', 'Riegos/semana', 'Duración por riego (h)', 'Días de riego', 'Intervalo (días enteros)', 'Frecuencia promedio (d)', 'Volumen ajustado (m³)', 'Riegos prácticos', 'Duración práctica por riego (h)', 'Días de riego prácticos', 'Frecuencia práctica']];
    R.semanas.forEach((w, i) => R.prog.forEach((s, k) => { const x = s.semanas[i], d = R.dem.sectores[k].semanas[i], fe = E.frecuenciaPlan(x, w.inicio, null), pf = x.practico ? frecSemana(x, w.inicio, null) : null; prog.push([w.label, w.inicio, w.fin, s.nombre, s.variedad, E.ETAPAS[d.etapa], +d.eto.toFixed(2), +d.kc.toFixed(3), +d.pct.toFixed(0), +x.db.toFixed(2), +x.m3.toFixed(1), +x.horas.toFixed(2), x.riegos, +x.tRiego.toFixed(2), fe.diasFechas, fe.riegos ? fe.cada : '', x.intervalo ? +x.intervalo.toFixed(1) : '', +ef[k][i].toFixed(1), x.practico ? x.practico.riegos : '', x.practico ? +x.practico.tRiego.toFixed(2) : '', pf ? pf.diasFechas : '', pf ? pf.cada : '']); }));
    const bal = [['Semana', 'Inicio', 'Canal (m³)', 'Pozo (m³)', 'Evaporación (m³)', 'Demanda (m³)', 'Riego propuesto (m³)', 'Déficit (m³)', 'Tranque (m³)']];
    R.optim.sim.rows.forEach((r, i) => bal.push([R.semanas[i].label, R.semanas[i].inicio, +r.canal.toFixed(1), +r.pozo.toFixed(1), +r.evap.toFixed(1), +r.demanda.toFixed(1), +r.riego.toFixed(1), +r.deficit.toFixed(1), +r.almacen.toFixed(1)]));
    const sec = [['Sector', 'Variedad', 'Área (ha)', 'Método Kc', 'Prioridad', 'Demanda (m³)', 'Demanda (mm)', 'Plan (m³)', 'Cobertura plan']];
    R.dem.sectores.forEach((s, k) => { const ps = P.sectores.find(x => x.id === s.id) || {}; sec.push([s.nombre, s.variedad, +s.area.toFixed(3), ps.metodoKc, ps.prioridad, +s.totalM3.toFixed(0), +s.totalMm.toFixed(1), +R.prog[k].totalM3.toFixed(0), +(R.prog[k].factor * 100).toFixed(0) + '%']); });
    const est = [['Estrategia', 'Demanda (m³)', 'Riego posible (m³)', 'Déficit (m³)', 'Cobertura', 'Pozo (m³)', 'Evaporación (m³)']];
    ['completo', 'rdc', 'rds'].forEach(k => { const x = R.estrategias[k]; est.push([ESTR[k], +x.dem.total.toFixed(0), +x.sim.riego.toFixed(0), +x.sim.deficit.toFixed(0), +(x.sim.cobertura * 100).toFixed(1) + '%', +x.sim.pozo.toFixed(0), +x.sim.evap.toFixed(0)]); });
    const etp = [['Sector', 'Etapa', 'Desde', 'Hasta', 'Días', 'Riegos', 'Frecuencia promedio (d)', 'Intervalo (días enteros)', 'Tiempo por riego (h)', 'Tiempo diario equivalente (h)', 'Kc medio', 'ETc media (mm/d)']];
    R.dem.sectores.forEach(x => x.porEtapa.forEach(e => etp.push([x.nombre, e.etapa, e.desde, e.hasta, e.dias, e.riegos, e.frecuencia ? +e.frecuencia.toFixed(1) : '', e.frecuencia ? E.frecuenciaEtapaEntera(e.frecuencia) : '', +e.tiempoRiego.toFixed(2), +e.tiempoDiario.toFixed(2), +e.kc.toFixed(3), +e.etcMedia.toFixed(2)])));
    const hojas = { 'Programa semanal': prog, 'Por etapa': etp, 'Balance semanal': bal, 'Sectores': sec, 'Estrategias': est };
    if (A.calendarioFilasExcel) { try { hojas['Calendario diario'] = A.calendarioFilasExcel(P, R); } catch (e) { console.warn('calendario excel', e); } }   // v2.47
    await IO.exportXLSX(`Programa_riego_${(P.finca.nombre || 'finca').replace(/\W+/g, '_')}_${P.finca.inicio.slice(0, 4)}.xlsx`, hojas);
  }

  /* ================= BALANCE ================= */
  A.vistas.balance = {
    render(el) {
      el.innerHTML = cab('Balance oferta – demanda', 'Cómo se cruza el agua que tienes con lo que piden tus viñas, semana a semana, y qué hacer con la diferencia.') +
        `<div data-out="kpis" class="kpis"></div>` +
        card('Dinámica de la dotación de agua (tipo Anexo 3)', '<div data-out="ch1"></div><p class="muted small">Referencia: ETc con el Kc de cada sector (100%). Optimizado: lo que la plataforma propone regar con el agua real. Ajustado: lo que tú definiste en el programa.</p>') +
        (A.anexo3Html ? A.anexo3Html() : '') +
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
      if (k) k.innerHTML = `<div class="kpi agua">${ico('agua')}<div><small>Oferta neta</small><b>${n0(op.canal + op.pozo - op.evap)} m³</b><span>Canal ${n0(op.canal)} + pozo ${n0(op.pozo)} − evap. ${n0(op.evap)}</span></div></div>
        <div class="kpi coral">${ico('demanda')}<div><small>Demanda referencia (100%)</small><b>${n0(est.completo.dem.total)} m³</b><span>Estrategia actual: ${n0(R.dem.total)} m³</span></div></div>
        <div class="kpi verde">${ico('ok')}<div><small>Riego propuesto</small><b>${n0(op.riego)} m³</b><span>${Math.round(op.riego / Math.max(1, est.completo.dem.total) * 100)}% de la referencia</span></div></div>
        <div class="kpi ${simAj.deficit > 0.005 * simAj.demanda + 1 ? 'coral' : 'verde'}">${ico('programa')}<div><small>Tu programa ajustado</small><b>${n0(simAj.riego)} m³</b><span>${simAj.deficit > 0.005 * simAj.demanda + 1 ? 'Faltarían ' + n0(simAj.deficit) + ' m³' : 'Es factible con el agua disponible'}</span></div></div>`;
      const x = R.semanas.map(w => w.corta), xf = R.semanas.map(w => `${w.label} · ${w.inicio}`);
      const c1 = $('[data-out="ch1"]', el);
      if (c1) C.chart(c1, { x, xFull: xf, height: 320, yLabel: 'm³/semana', y2Label: 'm³ en tranque', unit: 'm³', stacked: true, series: [
        { name: 'Oferta (canal + pozo)', type: 'bar', color: COL.oferta2, values: op.rows.map(r => r.canal + r.pozo) },
        { name: 'Referencia ETc', type: 'line', color: COL.demanda, width: 2.6, values: ref },
        { name: 'Optimizado propuesto', type: 'line', color: COL.riego, width: 3.2, values: op.rows.map(r => r.riego) },
        { name: 'Ajustado por productor', type: 'line', color: COL.pozo, dash: '6 4', values: simAj.rows.map(r => r.riego) },
        ...(P.oferta.tranque.activo ? [{ name: 'Tranque', type: 'line', axis: 'y2', color: COL.tranque, dash: '2 3', values: op.rows.map(r => r.almacen) }] : [])] });
      if (A.pintarAnexo3) A.pintarAnexo3(el);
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
  const nRegs4 = () => ((A.P.hist4 && A.P.hist4.regs) || []).length;
  /** Aviso de estado según los registros realmente cargados */
  function avisoHistorico() {
    const P = A.P, a = (P.historico || []).length, b = nRegs4();
    if (!a && !b) return 'Aún no hay riegos históricos cargados. Usa «Importar riegos históricos»: puedes cargar hasta 3 temporadas con la plantilla Excel; no necesitas duplicar la finca.';
    return `Hay <b>${(a + b).toLocaleString('es-CL')} registros</b> de riego histórico cargados${b ? ` (${b.toLocaleString('es-CL')} por temporada, objetivo 4${a ? '; ' + a.toLocaleString('es-CL') + ' en la comparación simple' : ''})` : ' (comparación simple de una temporada)'}. Los registros con fechas de otras temporadas se trasladan por año a la temporada actual en la comparación simple.`;
  }
  A.vistas.historico = {
    render(el) {
      const P = A.P;
      el.innerHTML = cab('Comparar con el riego histórico', 'Carga los riegos reales de una temporada (volúmenes, horas o láminas por sector) y compáralos con la distribución que propone la plataforma, con la misma oferta y clima.', `<button class="btn primary" id="b-hist">${ico('subir')} Importar riegos históricos</button>`) +
        `<div class="aviso agua small" data-aviso-hist>${avisoHistorico()}</div>` +
        `<div data-out="res"></div>`;
      $('#b-hist').onclick = () => this.elegirImportacion();
      this.salidas(el);
    },
    /** Un solo botón de importación: pregunta qué tipo de archivo se va a cargar (v2.22) */
    async elegirImportacion() {
      const v = await modal({ titulo: 'Importar riegos históricos', html: `<p>¿Qué tipo de archivo vas a cargar?</p><p class="small"><b>Hasta 3 temporadas por sector (recomendado):</b> volumen, o riegos × horas por riego, por sector y fecha. Alimenta la comparación completa del objetivo 4 (déficit, prueba t, curvas); incluye plantilla Excel.</p><p class="small"><b>Una temporada simple:</b> fecha, sector y cantidad en m³, horas de riego o mm. Alimenta la comparación semanal simple.</p>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Una temporada simple', v: 'simple' }, { txt: 'Hasta 3 temporadas', v: 'h4', cls: 'primary' }] });
      if (v === 'h4') { if (A.hist4UI && A.hist4UI.importar) A.hist4UI.importar(); } else if (v === 'simple') this.importar();
    },
    async importar() {
      const P = A.P, f = await pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
      const t = await IO.readTable(f);
      const m = await A.mapearColumnas(t, [
        { k: 'fecha', label: 'Fecha', req: true, regs: [/fecha|date|dia/] }, { k: 'sector', label: 'Sector (opcional)', regs: [/sector|cuartel|lote|nombre/] },
        { k: 'valor', label: 'Cantidad regada', req: true, regs: [/m3|volumen|horas|tiempo|lamina|mm|riego|valor/] }
      ], 'Importar riegos históricos', `<label class="fld"><span>Unidad</span><select data-x="unidad"><option value="m3">m³</option><option value="horas">Horas de riego</option><option value="mm">mm (lámina)</option></select></label><label class="chk"><input type="checkbox" data-x="reemplazar" checked><span>Reemplazar registros anteriores</span></label>`);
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
      const da = $('[data-aviso-hist]', el); if (da) da.innerHTML = avisoHistorico();
      if ((!P.historico || !P.historico.length) && nRegs4() > 0) { o.innerHTML = ''; return; } // hay registros por temporada: el detalle está en la sección del objetivo 4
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
      o.insertAdjacentHTML('beforeend', A.cardRiegosHist()); A.enlazarRiegosHist(o, () => this.salidas(el));
      $('#ref-h').onchange = e => { A.temp.refHist = e.target.value; this.salidas(el); };
      const x = R.semanas.map(w => w.corta);
      C.chart($('#ch-h1'), { x, height: 280, yLabel: 'm³/semana', unit: 'm³', series: [{ name: 'Histórico', type: 'bar', color: COL.hist, values: hist }, { name: 'Demanda referencia', type: 'line', color: COL.demanda, values: ref }, { name: 'Propuesto plataforma', type: 'line', color: COL.riego, width: 3, values: prop }] });
      C.chart($('#ch-h2'), { x, height: 240, yLabel: 'mm acumulados', unit: 'mm', fmtDec: 1, series: [{ name: 'Histórico', type: 'area', color: COL.deficit, values: cmp.filas.map(f => mm(f.acH)) }, { name: 'Plataforma', type: 'area', color: COL.riego, values: cmp.filas.map(f => mm(f.acP)) }] });
    }
  };

  /* ================= FÓRMULAS Y GLOSARIO ================= */
  A.vistas.ayuda = {
    render(el) {
      const F = (n, t, f, d) => `<div class="formula"><span class="fn">${n}</span><div><b>${t}</b><code>${f}</code><small>${d}</small></div></div>`;
      el.innerHTML = cab('Fórmulas y glosario', 'Todo lo que calcula la plataforma, con su referencia. Los coeficientes se editan en "Métodos y parámetros".') +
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
          F('GDD', 'Tiempo térmico', 'Promedio: máx(0,(Tmáx+Tmín)/2 − Tb) · Modificado · Seno simple · Triángulo simple', 'Tb = 10 °C. Etapas: brotación 80, floración 350, cuaje 450, envero 850, madurez 1200 GDD (Paredes et al., 2025); desde v2.16 las fases posteriores cuentan los GDD desde la fecha de brotación de la variedad (observada, o frío + forzamiento, o 80 GDD desde el inicio si no hay datos de frío).'),
          F('Horas frío', 'Frío invernal (base 7 °C)', 'HF = nº de horas con T ≤ 7 °C entre el 1 de mayo y el 31 de agosto', 'Weinberger (1950). Brotación = día en que, cumplido el requerimiento de frío de la variedad, se acumulan los GDD de forzamiento (80 por defecto). Requerimientos en Demanda y Kc.'),
          F('Utah', 'Unidades de frío Utah', 'Por hora: T ≤ 1,4 → 0 · 1,5–2,4 → 0,5 · 2,5–9,1 → 1 · 9,2–12,4 → 0,5 · 12,5–15,9 → 0 · 16–18 → −0,5 · > 18 → −1', 'Richardson et al. (1974). La acumulación no baja de 0.'),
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
          <dt>Índice propio</dt><dd>Índice espectral definido por ti con una fórmula de bandas Sentinel-2 (p. ej. NBR = (B08 − B12) / (B08 + B12)), en Satélite e índices. Se calcula píxel a píxel como los demás y aparece en mapas, zonas, series y exportes. Las fechas ya calculadas no lo incluyen hasta que las recalculas (hay que descargar las bandas otra vez).</dd>
          <dt>Acción de agua</dt><dd>Cuota proporcional del caudal de un canal o embalse, transferible. En el Limarí ≈ 1 l/s.</dd>
          <dt>Prorrata</dt><dd>Porcentaje del derecho que la Junta de Vigilancia entrega según la disponibilidad.</dd>
          <dt>Desmarque</dt><dd>Volumen por acción asignado para la temporada desde el embalse.</dd>
          <dt>Turno de riego</dt><dd>Grupo de sectores que riegan al mismo tiempo desde un cabezal, con hora de apertura y de cierre. Juntos no pueden superar el caudal máximo del cabezal.</dd>
          <dt>Llave manual</dt><dd>Válvula de un sector que alguien debe abrir y cerrar en terreno. Solo se programa dentro del horario y los días en que hay operador.</dd>
          <dt>Caudal del sector</dt><dd>Agua que consume un sector mientras riega (m³/h): emisores por hectárea × líneas por hilera × caudal del gotero × superficie.</dd>
          <dt>Turno del canal</dt><dd>Días y horas en que el agua del canal llega al predio. Durante el turno solo se puede regar directo (hasta el caudal de los cabezales y lo que piden los sectores) o guardar en el tranque (hasta que se llene).</dd>
          <dt>Rebalse</dt><dd>Agua del turno que no se alcanza a regar ni a guardar en el tranque, y se pierde.</dd>
          <dt>Eficiencia de conducción</dt><dd>Fracción del agua de bocatoma que llega al predio (pérdidas por infiltración).</dd>
          <dt>Copernicus Data Space Ecosystem</dt><dd>Distribución oficial de los datos del programa Copernicus (Unión Europea y Agencia Espacial Europea, ESA). La plataforma busca ahí cada imagen Sentinel-2 y, con tu cuenta gratuita (Mi cuenta → Imágenes Copernicus), lee los píxeles directamente desde ese servidor. Sin cuenta usa una copia en AWS del mismo producto, verificada contra el catálogo oficial.</dd>
          <dt>Producto L2A (línea base)</dt><dd>Imagen Sentinel-2 de reflectancia en superficie (nivel 2A) con el nombre oficial de la ESA, p. ej. S2B_MSIL2A_20261213T143649_N0513_R096_T19JBG_…; N0513 es la línea base de procesamiento (05.13). Cambiar de línea base puede modificar levemente los valores, por eso cada fecha calculada guarda su producto y su línea base.</dd>
          <dt>NDVI</dt><dd>Índice de vegetación (NIR − Rojo)/(NIR + Rojo). Más alto = más vigor.</dd>
          <dt>Zona de vigor</dt><dd>Parte de un sector con NDVI parecido, formada con k-medias sobre los píxeles de Sentinel-2 (k elegido por silueta). El sector se riega según la zona de mayor superficie (la dominante); la evaluación por zona mide cuánta agua más o menos necesitan las otras.</dd>
          <dt>IAF por zona</dt><dd>Índice de área foliar medido en 4–5 plantas de cada zona: largo de todos los brotes de la planta (o de media planta × 2) → área foliar por brote (Costanza) → AF de la planta ÷ (entre hilera × sobre hilera). Se promedia entre plantas.</dd>
          <dt>Relación NDVI–IAF</dt><dd>Recta IAF = a·NDVI + b ajustada por mínimos cuadrados con las zonas medidas de la finca (con R² y n). Permite leer la imagen satelital como IAF y estimarlo en zonas sin medición.</dd>
          <dt>CEM / CEa</dt><dd>Conductividad electromagnética aparente del suelo; refleja textura, humedad y sales.</dd>
          <dt>NLL · CCS · PR</dt><dd>Nivel de lleno, capacidad de campo sonda y punto de recarga: líneas de gestión del riego inteligente.</dd>
          <dt>RDC</dt><dd>Riego deficitario controlado: menos agua en etapas fenológicas no críticas.</dd>
          <dt>RDS</dt><dd>Riego deficitario sostenido: fracción constante de la ETc.</dd>
          <dt>GDD</dt><dd>Grados-día: Σ máx(0, Tmedia − 10 °C) desde brotación.</dd><dt>Horas frío / Utah</dt><dd>Frío invernal acumulado (≤ 7 °C; unidades Utah de Richardson) que libera la dormancia de las yemas; fija la fecha de brotación junto con los GDD de forzamiento.</dd>
          <dt>Tiempo mínimo por riego</dt><dd>Duración más corta que se considera práctica para regar (por defecto 1 h). Un riego más corto no alcanza a presurizar las líneas ni a mojar parejo, así que se juntan en menos riegos más largos con la misma agua. El valor de la tesis se sigue mostrando al lado.</dd>
          <dt>Horario punta</dt><dd>Horas del día, en ciertos meses, en que la electricidad es más cara. Si la bomba es eléctrica, se puede pedir que los riegos de un cabezal se programen fuera de ese horario.</dd></dl>`)}</div>
        ${card('Formatos de archivo aceptados', `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Dato</th><th>Columnas mínimas</th><th>Ejemplo</th></tr></thead><tbody>
          <tr><td>Clima diario u horario</td><td>fecha, (hora), tmax/tmin o temperatura, hr, radiación, viento, lluvia, (eto)</td><td><code>2025-10-01;24,1;9,3;62;21,4;1,8;0;4,2</code></td></tr>
          <tr><td>Sonda de capacitancia</td><td>fecha y hora + humedad por profundidad (% vol) o suma (mm)</td><td><code>01/10/2025 13:00;28,1;30,4;31,2</code></td></tr>
          <tr><td>CEM</td><td>lat, lon (o X, Y UTM) y valor</td><td><code>-30.7121;-71.3570;34,5</code></td></tr>
          <tr><td>NDVI</td><td>lat, lon, ndvi (puntos) o fecha, sector, ndvi (promedios) o GeoTIFF</td><td><code>2025-12-20;Sector 1;0,62</code></td></tr>
          <tr><td>Riego histórico</td><td>fecha, sector, m³ | horas | mm</td><td><code>2024-12-03;Sector 4;180</code></td></tr></tbody></table></div><p class="muted small">Se aceptan separadores ; , o tabulación, coma decimal y archivos Excel (.xlsx). Hay plantillas en la carpeta <code>plantillas/</code>.</p>`)}`;
    }
  };

  /* ================= CUENTA Y FINCAS ================= */
  /* La vista «Mi cuenta y fincas» está en js/cuenta.js */
})(window);
