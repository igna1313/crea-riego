/* Water Budget · v2.16 · Frío invernal, brotación unificada y fases por variedad
   · Clima: horas frío base 7 °C (Weinberger) y unidades Utah (Richardson, 1974) acumuladas en el período (1 mayo–31 agosto, editable), GDD plataforma frente a CEAZA
   · Demanda y Kc: requerimientos de frío por variedad (editables, con fuentes), GDD de forzamiento, fecha de brotación observada y fechas estimadas de cada fase
   · Una sola fecha de brotación por variedad para todas las vistas (Engine.brotacionVariedad); A.fenoPrincipal() la entrega al resto de la aplicación.
   Se AGREGA a las vistas existentes (mismo mecanismo que js/ui213.js). */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, C = root.Charts;
  const { $, $$, esc, n0, ico, toast, card, COL } = A;
  const fd = f => f ? f.slice(8, 10) + '-' + f.slice(5, 7) + '-' + f.slice(0, 4) : '–';
  const FASES = ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'];
  const METODO = { manual: 'observada', frio: 'frío + calor con compensación (GDD base 5)', gdd80: '80 GDD desde el inicio (sin datos de frío)' };
  const MESES = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

  /** Asegura la configuración de frío en el proyecto (proyectos antiguos) */
  function asegurar() {
    const d = A.P.demanda; if (!d.frio || typeof d.frio !== 'object') d.frio = JSON.parse(JSON.stringify(E.FRIO_DEF));
    const f = d.frio; if (f.v == null) { if (f.forzModelo === 'gdd5') f.forzModelo = 'comp'; f.v = 218; } if (!(+f.compPhi >= 1)) f.compPhi = E.FRIO_DEF.compPhi; f.req = f.req || {}; f.req.hf7 = f.req.hf7 || {}; f.req.utah = f.req.utah || {}; f.forz = f.forz || {};
    const D = E.FRIO_DEF; ['forzModelo', 'forzTb', 'forzIni'].forEach(k => { if (f[k] == null || f[k] === '') f[k] = D[k]; });
    f.forzReq = Object.assign({}, D.forzReq, f.forzReq); f.ventana = Object.assign({}, D.ventana, f.ventana);
    return f;
  }
  const variedades = () => [...new Set(A.P.sectores.map(s => s.variedad).filter(Boolean))];
  /** Variedad de mayor superficie del proyecto y su información de brotación (la de «_todas» si no hay sectores con variedad) */
  A.fenoPrincipal = function () {
    const R = A.R, P = A.P; if (!R || !R.feno) return null;
    const sup = {}; P.sectores.forEach(s => { if (s.variedad && R.feno[s.variedad]) sup[s.variedad] = (sup[s.variedad] || 0) + (+s.areaHa || 0); });
    const v = Object.keys(sup).sort((a, b) => sup[b] - sup[a])[0] || '_todas';
    return Object.assign({ nombre: v === '_todas' ? 'Otras variedades' : v }, R.feno[v]);
  };
  /** GDD acumulados desde la brotación unificada, día a día de la serie de la temporada */
  A.gddDesdeBrotUnificada = function (clima) {
    const f = A.fenoPrincipal(); if (!f) return null;
    return { feno: f, acum: E.gddDesdeBrotacion(clima, f, Object.assign({}, E.UMBRALES_GDD, A.P.demanda.umbralesGDD || {})) };
  };

  /* ====================================================================
     CLIMA · frío invernal acumulado
     ==================================================================== */
  function climaFrio(box) {
    if (!box) return; const P = A.P, fr = E.frioCfg(P.demanda), anio = E.anioFrio(P.finca.inicio, fr), raw = P.clima.dias || [], ac = E.frioAcumulado(raw, anio, fr), n = ac.filas.length;
    const g = P.demanda.gdd || {}, M = new Map(raw.map(d => [d.fecha, d]));
    const mes = {}; let gP = 0, gC = 0, nG = 0;
    ac.filas.forEach(x => {
      const d = M.get(x.fecha), m = +x.fecha.slice(5, 7), q = mes[m] = mes[m] || { hf: 0, utah: 0, gp: 0, gc: 0, n: 0, nd: 0 }; q.n++;
      if (x.hf != null) { q.hf += x.hf; q.nd++; } if (x.utah != null) q.utah += x.utah;
      if (d && d.gd10 != null && isFinite(+d.gd10)) { const gp = E.gddDia(d.tmax, d.tmin, g); if (isFinite(gp)) { q.gp += gp; q.gc += d.gd10; gP += gp; gC += d.gd10; nG++; } }
    });
    const con = n - ac.faltan, hay = con > 0, utDia = ac.filas.map(x => x.utahAc);
    const ini = `${anio}-${fr.ini}`, fin = `${anio}-${fr.fin}`;
    box.innerHTML = card(`${ico('clima')} Frío invernal y brotación (horas frío base 7 °C y unidades Utah)`, `
      <p class="que-muestra"><b>Qué muestra:</b> el frío acumulado entre el ${fd(ini)} y el ${fd(fin)} (editable): <b>horas frío base 7 °C</b> (horas con T ≤ 7 °C, Weinberger, 1950) y <b>unidades Utah</b> (Richardson et al., 1974; la suma diaria puede ser negativa y la acumulada no baja de 0). Vienen de los sensores de CEAZA-Met (shf7, sufu) o, si la estación no los tiene, se calculan de su serie horaria de temperatura. Con ellas se calcula la fecha de brotación (ver «Frío, brotación y fases por variedad» en Demanda y Kc).</p>
      <div class="row wrap"><label class="fld inline"><span>Desde</span><input type="date" data-fr="ini" value="${ini}"></label><label class="fld inline"><span>Hasta</span><input type="date" data-fr="fin" value="${fin}"></label><span class="muted small">Año del período: ${anio} (el de la temporada que parte el ${fd(P.finca.inicio)}).</span></div>
      ${hay ? `<div class="kpis"><div class="kpi agua"><div><small>Horas frío base 7 °C</small><b>${n0(ac.hf)} h</b><span>${n0(con)} de ${n0(n)} días con dato</span></div></div>
        <div class="kpi eto"><div><small>Unidades Utah</small><b>${n0(ac.utah)}</b><span>Acumuladas con piso en 0 (suma simple ${n0(ac.filas.reduce((s, x) => s + (x.utah || 0), 0))})</span></div></div>
        <div class="kpi sol"><div><small>GDD base 10 plataforma</small><b>${nG ? n0(gP) : '–'}</b><span>${nG ? `CEAZA (sgd10): ${n0(gC)} · dif. ${n0(gP - gC, 1)} (${n0(gC ? (gP - gC) / gC * 100 : 0, 1)} %) en ${nG} días` : 'sin sgd10 de CEAZA en el período'}</span></div></div></div>
        <div id="v216-ch-frio"></div>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Mes</th><th>Horas frío</th><th>Utah (suma)</th><th>GDD plataforma</th><th>GDD CEAZA (sgd10)</th><th>Días con dato</th></tr></thead><tbody>${Object.keys(mes).map(Number).sort((a, b) => a - b).map(m => { const q = mes[m]; return `<tr><td>${MESES[m]} ${anio}</td><td>${n0(q.hf)}</td><td>${n0(q.utah)}</td><td>${q.gc ? n0(q.gp, 1) : '–'}</td><td>${q.gc ? n0(q.gc, 1) : '–'}</td><td>${q.nd} / ${q.n}</td></tr>`; }).join('')}</tbody></table></div>`
        : `<div class="aviso sol small">Este clima no trae horas frío ni Utah en ese período (${con} de ${n} días). Llegan con las estaciones CEAZA-Met / INIA descargadas por la plataforma; con clima propio (CSV/Excel) no se calculan. Mientras tanto la brotación se estima con el método anterior: 80 GDD desde el inicio de la temporada.</div>`}
      <p class="muted small">Plataforma: GDD con el método elegido en Métodos y parámetros (${esc((E.GDD_METODOS || {})[g.metodo || 'promedio'] || g.metodo || 'promedio')}) sobre Tmín y Tmáx diarias. CEAZA publica sgd10 como promedio simple (Tmáx + Tmín)/2 − 10.</p>`);
    $$('[data-fr]', box).forEach(i => i.onchange = () => { if (!i.value) return; const f = asegurar(); f[i.dataset.fr] = i.value.slice(5); A.cambio(); climaFrio(box); });
    const ch = $('#v216-ch-frio', box);
    if (ch && hay) {
      const p = A.fenoPrincipal(), hl = [];
      if (p && p.req && p.criterio === 'hf7') hl.push({ y: p.req, label: `Requerimiento ${p.nombre}: ${p.req} h`, color: COL.gris || '#888' });
      C.chart(ch, { x: ac.filas.map(x => E.fmtCorta(x.fecha)), xFull: ac.filas.map(x => `${x.fecha} · ${x.hf == null ? 'sin dato' : n0(x.hf) + ' h ese día'}`), height: 240, legend: true, yLabel: 'Horas frío acumuladas', y2Label: 'Utah acumulado', fmtDec: 0, hlines: hl,
        series: [{ name: 'Horas frío base 7 °C', type: 'line', color: COL.agua, values: ac.filas.map(x => x.hfAc) }, { name: 'Utah acumulado', type: 'line', axis: 'y2', color: COL.riego, values: utDia }] });
    }
  }

  /* ====================================================================
     DEMANDA · requerimientos, brotación y fases por variedad
     ==================================================================== */
  function tarjetaDemanda() {
    const f = asegurar(), vars = [...new Set(['Chardonnay', 'Pinot Noir', 'Malbec', 'Merlot', 'Cabernet Sauvignon'].concat(variedades()))], d = A.P.demanda, req = E.frioCfg(d).req;
    const filas = vars.concat(['_otra']).map(v => {
      const fen = (d.fenologia || {})[v === '_otra' ? '_todas' : v] || {};
      return `<tr><td>${v === '_otra' ? 'Otras variedades' : esc(v)}</td>
        <td><input type="number" min="0" step="1" data-b="demanda.frio.req.hf7.${esc(v)}" value="${esc(((f.req.hf7 || {})[v] ?? '') === '' ? '' : f.req.hf7[v])}" placeholder="${esc(req.hf7[v] ?? req.hf7._otra ?? '')}"></td>
        <td><input type="number" min="0" step="1" data-b="demanda.frio.req.utah.${esc(v)}" value="${esc((f.req.utah || {})[v] ?? '')}" placeholder="Sin valor"></td>
        <td><input type="number" min="0" step="5" data-b="demanda.frio.forzReq.${esc(v)}" value="${esc((f.forzReq || {})[v] ?? '')}" placeholder="${esc(E.FRIO_DEF.forzReq[v] ?? E.FRIO_DEF.forzReq._otra)}"></td>
        <td><input type="number" min="0" step="5" data-b="demanda.frio.forz.${esc(v)}" value="${esc(f.forz[v] ?? '')}" placeholder="${esc(f.forzGDD)}"></td>
        <td>${v === '_otra' ? '<span class="muted small">–</span>' : `<input type="date" data-brotobs="${esc(v)}" value="${esc(fen.brotObs || '')}">`}</td></tr>`;
    }).join('');
    return `<div id="v216-demanda">${card(`${ico('demanda')} Frío, brotación y fases por variedad`, `
      <p class="que-muestra"><b>Qué muestra:</b> cómo se fija la fecha de brotación de cada variedad y de ahí las demás fases. <b>Una sola fecha de brotación</b> alimenta todas las vistas (Kc tabulado, etapas, riego deficitario, Clima). Orden de prioridad: (1) la fecha <b>observada</b> que escribas; (2) <b>frío + calor con compensación</b>: se suman los GDD base 5 °C desde el 1 de agosto y la brotación llega cuando superan un requerimiento de calor que <b>baja a medida que se acumula frío</b> (con poco frío igual brota, pero más tarde, y se avisa «brotación dispareja probable» con el % del requerimiento de frío; nunca se bloquea) (si la fecha cae fuera de la ventana plausible de la región se avisa y se usa el límite); (3) si no hay datos de frío suficientes, el método anterior: ${n0(E.UMBRALES_GDD['Brotación'])} GDD desde el inicio de la temporada (la nota de cada variedad lo dice). Las fases siguientes (floración, cuaje, envero, madurez) ocurren a los GDD base 10 acumulados <b>desde la brotación</b> (umbrales de la planilla menos los GDD de brotación; curva de Kc de Fidelibus et al., 2022).</p>
      <div class="fgrid">${A.fld('Calcular la brotación con el frío invernal', 'demanda.frio.usar', { type: 'checkbox' })}${A.fld('Criterio de frío', 'demanda.frio.metodo', { options: [['hf7', 'Horas frío base 7 °C (Weinberger)'], ['utah', 'Unidades Utah (Richardson, 1974)']] })}${A.fld('Modelo de forzamiento', 'demanda.frio.forzModelo', { options: [['comp', 'Compensación frío-calor: con menos frío se exige más calor (recomendado)'], ['gdd5', 'Compuerta de v2.17.1: GDD base 5 °C, sin brotar antes del frío cumplido'], ['gdd10', 'Método de v2.17.0: GDD base 10 °C tras el frío']] })}${A.fld('Calor sin frío ÷ calor con frío completo (φ)', 'demanda.frio.compPhi', { stepper: true, step: 0.1, help: 'Compensación frío-calor: F*(C) = a + b·exp(−c·C/Creq). Con frío completo se exigen los GDD de la tabla; sin frío, φ veces esos GDD (2 por defecto, ajuste de escala propio; 1 = sin compensación). Forma: Cannell y Smith (1983), Harrington et al. (2010), Prats-Llinàs et al. (2018) en Chardonnay.' })}${A.fld('Temperatura base del forzamiento', 'demanda.frio.forzTb', { stepper: true, step: 0.5, unit: '°C', help: 'Base 5 °C (García de Cortázar-Atauri et al., 2009; Moncur et al., 1989).' })}${A.fld('Inicio del forzamiento (mm-dd)', 'demanda.frio.forzIni', { type: 'text', help: 'Fecha desde la que se suman los GDD (1 de agosto en el hemisferio sur; Nendel, 2010: inicio propio del sitio). La brotación no ocurre antes de cumplido el frío.' })}${A.fld('Ventana plausible desde (mm-dd)', 'demanda.frio.ventana.ini', { type: 'text', help: 'Si el modelo da una fecha fuera de la ventana, se avisa y se usa el límite.' })}${A.fld('Ventana plausible hasta (mm-dd)', 'demanda.frio.ventana.fin', { type: 'text' })}${A.fld('GDD de forzamiento del método de v2.17.0', 'demanda.frio.forzGDD', { stepper: true, step: 5, unit: 'GDD', help: 'Solo con el modelo «Método de v2.17.0»: GDD base 10 tras cumplido el frío (80 de la planilla).' })}</div>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Variedad</th><th>Requerimiento de frío (horas ≤ 7 °C)</th><th>Requerimiento Utah</th><th>GDD base 5 hasta brotación (desde el inicio de forzamiento)</th><th>GDD base 10 del método de v2.17.0 (vacío = general)</th><th>Brotación observada</th></tr></thead><tbody>${filas}</tbody></table></div>
      <div id="v216-fases"></div>
      <details class="mt"><summary class="link">Fuentes de los requerimientos y por qué no hay consenso</summary>
        <p class="small">${esc(E.FRIO_NOTA)}</p><ul class="small">${E.FRIO_FUENTES.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
        <p class="small">Valores iniciales: Chardonnay 136 h, Merlot 298 h y Cabernet Sauvignon 392 h (Anzanello et al., 2018, horas ≤ 7,2 °C; aquí se cuentan las horas ≤ 7 °C de CEAZA, que difieren poco). Pinot Noir, Malbec, Syrah, Carménère, Sauvignon Blanc y otras: 225 h, punto medio del rango de 50–400 h de Dokoozlian (1999); no es un valor medido para la variedad. Unidades Utah: sin valores publicados con respaldo para vid, por eso el campo parte vacío (si eliges Utah y no hay valor se usan horas frío y se avisa).</p></details>`)}</div>`;
  }
  function fasesSalidas(el) {
    const box = $('#v216-fases', el); if (!box) return; const R = A.R; if (!R || !R.feno) { box.innerHTML = ''; return; }
    const vars = variedades().filter(v => R.feno[v]).concat(['_todas']);
    const modo = (A.P.demanda.fenoModo || 'gdd') === 'gdd';
    box.innerHTML = `<h4>Fechas estimadas de cada fase</h4>${modo ? '' : '<p class="aviso sol small">Las etapas del cálculo usan hoy «Fechas por variedad»; estas fechas son la estimación por frío y GDD (cámbialo en «Etapas fenológicas según»).</p>'}
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Variedad</th><th>Frío acumulado / cumplido</th><th>Brotación</th><th>Floración</th><th>Cuaje</th><th>Envero</th><th>Madurez</th><th>Cómo se calculó</th></tr></thead><tbody>${vars.map(v => {
        const x = R.feno[v], gd = x.gddDesdeBrot || {};
        return `<tr><td>${v === '_todas' ? 'Otras variedades' : esc(v)}</td><td>${x.frioPct != null ? `<b>${n0(x.frioPct)} %</b> del requerimiento<br><small class="muted">${n0(x.frioFinal)} de ${n0(x.req)} ${x.criterio === 'utah' ? 'Utah' : 'h'}</small>${x.disparejaProbable ? '<br><span class="aviso sol small">Brotación dispareja probable</span>' : ''}` : x.frioCumplido ? fd(x.frioCumplido) + `<br><small class="muted">${n0(x.frioAcum)} ${x.criterio === 'utah' ? 'Utah' : 'h'} ≥ ${n0(x.req)}</small>` : '–'}</td>${FASES.map(k => `<td>${x.fases[k] ? '<b>' + fd(x.fases[k]) + '</b>' : '–'}<br><small class="muted">${k === 'Brotación' ? esc(METODO[x.metodo] || x.metodo) + (x.limitada ? ' · <b>limitada a la ventana regional</b> (modelo: ' + fd(x.fechaModelo) + ')' : '') : n0(gd[k]) + ' GDD'}</small></td>`).join('')}<td class="small">${x.limitada ? '<span class="aviso sol small">' + esc(x.nota) + '</span>' : esc(x.nota)}</td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="muted small">GDD base ${n0((A.P.demanda.gdd || {}).tb ?? 10, 1)} °C, método «${esc(E.GDD_METODOS[(A.P.demanda.gdd || {}).metodo] || 'Promedio simple (Winkler)')}». Días sin datos reales usan el promedio histórico del día. «–» = la fase no se alcanza dentro de la temporada.</p>`;
  }
  function enlazarDemanda(el) {
    const box = $('#v216-demanda', el); if (!box) return;
    A.enlazar(box, null, i => { A.cambio(); if (/demanda\.frio\.(metodo|usar|forz\w*|ventana\.\w+)(\.|$)/.test(i.dataset.b)) setTimeout(() => fasesSalidas(el), 200); });
    $$('[data-brotobs]', box).forEach(i => i.onchange = () => {
      const v = i.dataset.brotobs, d = A.P.demanda; d.fenologia = d.fenologia || {};
      d.fenologia[v] = d.fenologia[v] || Object.assign({}, d.fenologia._todas, { brotObs: undefined }); d.fenologia[v].brotObs = i.value || '';
      A.cambio(); toast(i.value ? `Brotación observada de ${v}: ${fd(i.value)} (tiene prioridad)` : `Brotación de ${v}: se calcula por frío y GDD`);
    });
  }

  function envolver(nombre, extra) {
    const v = A.vistas[nombre]; if (!v || v._v216) return; v._v216 = true;
    const r0 = v.render, s0 = v.salidas;
    v.render = function (el) { r0.apply(this, arguments); try { extra.render(el); } catch (e) { console.error('v216 ' + nombre, e); } };
    v.salidas = function (el) { if (s0) s0.apply(this, arguments); try { extra.salidas && extra.salidas(el || $('#view')); } catch (e) { console.error('v216 ' + nombre, e); } };
  }
  function iniciar() {
    envolver('clima', {
      render(el) { el.insertAdjacentHTML('beforeend', '<div id="v216-clima"></div>'); climaFrio($('#v216-clima', el)); },
      salidas(el) { const b = $('#v216-clima', el); if (b) climaFrio(b); }
    });
    envolver('demanda', {
      render(el) {
        if (!A.P.sectores.length || !A.R) return;
        const ancla = $('[data-out="estr"]', el); const c = ancla && ancla.closest('.card');
        if (c) c.insertAdjacentHTML('afterend', tarjetaDemanda()); else el.insertAdjacentHTML('beforeend', tarjetaDemanda());
        enlazarDemanda(el); fasesSalidas(el);
      },
      salidas(el) { if ($('#v216-demanda', el)) fasesSalidas(el); }
    });
  }
  A.frio216 = { iniciar, climaFrio };
  iniciar();
})(window);
