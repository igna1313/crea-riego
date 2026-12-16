/* Water Budget · v2.22 · Reportes (tarjeta en «Balance y recomendaciones»).
 * 1) Reporte semanal por sector tipo Anexo 3 de la tesis: referencia (100 % ETc con el Kc del sector), optimizado propuesto y ajustado por el productor.
 * 2) Resumen estadístico por método de Kc y sector: media, DE, mínimo, máximo y CV de la ETc y de la demanda bruta semanales, y semanas críticas de déficit.
 * Descarga en Excel y versión imprimible (PDF desde la ventana de impresión). El cálculo (construir) no depende de la interfaz. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine, S = isNode ? require('./state.js') : root.Estado;

  const r1 = (v, d) => (v == null || !isFinite(v)) ? '' : +(+v).toFixed(d == null ? 1 : d);
  function estad(v) {
    v = v.filter(x => isFinite(x)); if (!v.length) return { n: 0, media: NaN, de: NaN, min: NaN, max: NaN, cv: NaN };
    const m = E.mean(v), de = v.length > 1 ? E.sd(v) : 0;
    return { n: v.length, media: m, de, min: Math.min(...v), max: Math.max(...v), cv: m ? Math.abs(de / m) * 100 : NaN };
  }
  /** Reporte semanal por sector (Anexo 3): una fila por semana y sector */
  function semanal(P, R) {
    const aj = (P.programa && P.programa.ajustes) || {}, ref = R.estrategias.completo.dem;
    return R.prog.map((s, k) => {
      const filas = R.semanas.map((w, i) => {
        const x = s.semanas[i], d = R.dem.sectores[k].semanas[i], rf = ref.sectores[k].semanas[i], a = aj[s.id + '|' + i];
        const ajustado = a ? (+a.riegos || 0) * (+a.tRiego || 0) * s.pp * s.area * 10 : x.m3;
        return { semana: w.label, inicio: w.inicio, fin: w.fin, etapa: E.ETAPAS[d.etapa] || '', eto: d.eto, kc: d.kc, etc: d.etc, pct: d.pct, referencia: rf.m3, optimizado: x.m3, ajustado, horas: x.horas, riegos: x.riegos, tRiego: x.tRiego, intervalo: x.intervalo, frec: E.frecuenciaPlan(x, w.inicio, null), manual: !!a };
      });
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, area: s.area, filas };
    });
  }
  /** Resumen estadístico por método y sector (más «Toda la finca») sobre las semanas con el cultivo activo */
  function resumenMetodos(P, R) {
    const Q = S.paraMotor(P), an = E.demandaMetodos(Q, R.clima, 'completo'), out = [];
    const ids = [['todos', 'Toda la finca']].concat(Q.sectores.map(s => [s.id, s.nombre]));
    ids.forEach(([id, nombre]) => {
      const sel = E.seleccionDemanda(Q, R.of, an, id);
      sel.metodos.forEach(M => {
        if (!M.disponible || !M.serie) { out.push({ sector: nombre, metodo: M.nombre, disponible: false, falta: M.falta }); return; }
        const act = i => M.serie.activa[i], rows = M.sim.rows;
        const etc = estad(M.serie.etc.filter((_, i) => act(i))), dem = estad(M.serie.m3.filter((_, i) => act(i)));
        const crit = rows.map((r, i) => ({ i, d: r.deficit })).filter(q => q.d > 1e-6 && act(q.i));
        out.push({ sector: nombre, metodo: M.nombre, disponible: true, parcial: M.parcial, nSem: etc.n, etc, dem, criticas: crit.map(q => sel.semanas[q.i].label), deficitM3: M.deficit, cobertura: M.cobertura, kcMedio: M.kcMedio });
      });
    });
    return out;
  }
  const construir = (P, R) => ({ semanal: semanal(P, R), metodos: resumenMetodos(P, R) });

  /** Hojas de Excel */
  function hojas(P, R, d) {
    d = d || construir(P, R);
    const H = {}, usados = new Set();
    const nom = n => { let b = String(n).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 24).trim() || 'Sector', x = b, k = 2; while (usados.has(x.toLowerCase())) x = b.slice(0, 22) + ' ' + k++; usados.add(x.toLowerCase()); return x; };
    const res = [['Sector', 'Variedad', 'Área (ha)', 'Referencia 100 % ETc (m³)', 'Optimizado propuesto (m³)', 'Ajustado por el productor (m³)', 'Horas de riego', 'Riegos']];
    d.semanal.forEach(s => res.push([s.nombre, s.variedad, r1(s.area, 2), Math.round(E.sum(s.filas.map(f => f.referencia))), Math.round(E.sum(s.filas.map(f => f.optimizado))), Math.round(E.sum(s.filas.map(f => f.ajustado))), r1(E.sum(s.filas.map(f => f.horas)), 1), E.sum(s.filas.map(f => f.riegos || 0))]));
    H[nom('Resumen')] = res;
    d.semanal.forEach(s => {
      H[nom(s.nombre)] = [['Semana', 'Inicio', 'Fin', 'Etapa', 'ETo (mm)', 'Kc', 'ETc (mm)', '% de la ETc', 'Referencia (m³)', 'Optimizado propuesto (m³)', 'Ajustado por el productor (m³)', 'Horas totales', 'Riegos/semana', 'Duración por riego (h)', 'Días de riego', 'Intervalo (días enteros)', 'Frecuencia promedio (d)', 'Ajuste manual']]
        .concat(s.filas.map(f => [f.semana, f.inicio, f.fin, f.etapa, r1(f.eto, 2), r1(f.kc, 3), r1(f.etc, 2), r1(f.pct, 0), r1(f.referencia, 1), r1(f.optimizado, 1), r1(f.ajustado, 1), r1(f.horas, 2), f.riegos, r1(f.tRiego, 2), f.frec.diasFechas, f.frec.riegos ? f.frec.cada : '', f.intervalo ? r1(f.intervalo, 1) : '', f.manual ? 'sí' : '']));
    });
    const est = [['Sector', 'Método de Kc', 'Semanas con cultivo activo', 'ETc media (mm/sem)', 'DE', 'Mín', 'Máx', 'CV %', 'Demanda bruta media (m³/sem)', 'DE', 'Mín', 'Máx', 'CV %', 'Semanas críticas (déficit)', 'N.º semanas críticas', 'Déficit de temporada (m³)', 'Cobertura %']];
    d.metodos.forEach(m => est.push(!m.disponible ? [m.sector, m.metodo, 'sin datos: ' + (m.falta || '')] : [m.sector, m.metodo, m.nSem, r1(m.etc.media, 2), r1(m.etc.de, 2), r1(m.etc.min, 2), r1(m.etc.max, 2), r1(m.etc.cv, 1), r1(m.dem.media, 1), r1(m.dem.de, 1), r1(m.dem.min, 1), r1(m.dem.max, 1), r1(m.dem.cv, 1), m.criticas.join(', '), m.criticas.length, Math.round(m.deficitM3), r1(m.cobertura * 100, 0)]));
    H[nom('Estadística por método')] = est;
    H[nom('Notas')] = [['Cómo leer este reporte'], ['Referencia: demanda bruta al 100 % de la ETc con el Kc del método de cada sector (sistema de referencia del Anexo 3).'], ['Optimizado propuesto: lo que la plataforma propone regar con el agua real de la temporada.'], ['Ajustado: lo que el productor definió en el Programa (si no ajustó una semana, es igual al optimizado).'], ['Estadística: solo semanas con el cultivo activo (sin reposo). Semana crítica = semana en que, con la oferta del predio repartida por superficie, la demanda del método no se cubre.']];
    return H;
  }

  /** Página imprimible (se abre en otra ventana y se imprime / guarda como PDF) */
  function htmlImpresion(P, R, d) {
    d = d || construir(P, R);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = (v, k) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: k == null ? 0 : k, minimumFractionDigits: k || 0 });
    const tabSec = s => `<h3>${esc(s.nombre)} <small>${esc(s.variedad)} · ${n(s.area, 2)} ha</small></h3><table><thead><tr><th>Semana</th><th>Inicio</th><th>Etapa</th><th>ETo</th><th>Kc</th><th>Referencia m³</th><th>Optimizado m³</th><th>Ajustado m³</th><th>Horas</th><th>Riegos/semana</th><th>Duración c/u (h)</th><th>Frecuencia (días enteros)</th></tr></thead><tbody>${s.filas.map(f => `<tr class="${f.manual ? 'aj' : ''}"><td>${esc(f.semana)}</td><td>${esc(f.inicio)}</td><td>${esc(f.etapa)}</td><td>${n(f.eto, 1)}</td><td>${n(f.kc, 2)}</td><td>${n(f.referencia)}</td><td>${n(f.optimizado)}</td><td>${n(f.ajustado)}</td><td>${n(f.horas, 1)}</td><td>${f.riegos || '–'}</td><td>${n(f.tRiego, 2)}</td><td>${f.frec.riegos ? esc(f.frec.cada) + '<br><small>' + esc(f.frec.diasTxt) + ' · promedio ' + n(f.frec.promedio, 1) + ' d</small>' : '–'}</td></tr>`).join('')}<tr class="tot"><td colspan="5">Total</td><td>${n(E.sum(s.filas.map(f => f.referencia)))}</td><td>${n(E.sum(s.filas.map(f => f.optimizado)))}</td><td>${n(E.sum(s.filas.map(f => f.ajustado)))}</td><td>${n(E.sum(s.filas.map(f => f.horas)), 1)}</td><td>${E.sum(s.filas.map(f => f.riegos || 0))}</td><td></td><td></td></tr></tbody></table><p class="n">${esc(E.NOTA_FRECUENCIA)}</p>`;
    const est = `<h2>Resumen estadístico por método de Kc y sector</h2><p class="n">Solo semanas con el cultivo activo. ETc en mm/semana; demanda bruta en m³/semana. Semana crítica: la demanda del método no se cubre con la oferta del predio repartida por superficie.</p><table><thead><tr><th>Sector</th><th>Método</th><th>ETc media</th><th>DE</th><th>Mín</th><th>Máx</th><th>CV %</th><th>Dem. media</th><th>DE</th><th>Mín</th><th>Máx</th><th>CV %</th><th>Semanas críticas</th></tr></thead><tbody>${d.metodos.map(m => !m.disponible ? `<tr><td>${esc(m.sector)}</td><td>${esc(m.metodo)}</td><td colspan="11" class="n">sin datos (${esc(m.falta || '')})</td></tr>` : `<tr><td>${esc(m.sector)}</td><td>${esc(m.metodo)}</td><td>${n(m.etc.media, 2)}</td><td>${n(m.etc.de, 2)}</td><td>${n(m.etc.min, 2)}</td><td>${n(m.etc.max, 2)}</td><td>${n(m.etc.cv, 0)}</td><td>${n(m.dem.media)}</td><td>${n(m.dem.de)}</td><td>${n(m.dem.min)}</td><td>${n(m.dem.max)}</td><td>${n(m.dem.cv, 0)}</td><td>${m.criticas.length ? esc(m.criticas.join(', ')) : '–'}</td></tr>`).join('')}</tbody></table>`;
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Reporte semanal · ${esc(P.finca.nombre)}</title><style>
      body{font:11px/1.35 "IBM Plex Sans",Arial,sans-serif;color:#222;margin:14mm} h1{font-size:18px;margin:0 0 2px} h2{font-size:14px;margin:18px 0 4px} h3{font-size:12px;margin:14px 0 3px;page-break-after:avoid} h3 small{font-weight:400;color:#666}
      table{border-collapse:collapse;width:100%;margin-bottom:6px;page-break-inside:auto} tr{page-break-inside:avoid} th,td{border:1px solid #bbb;padding:2px 4px;text-align:right} th{background:#eee} td:nth-child(1),td:nth-child(2),th:nth-child(1),th:nth-child(2){text-align:left}
      tr.aj td{background:#fff6e0} tr.tot td{font-weight:700;background:#f3f3f3} .n{color:#555} .barra{margin:10px 0}.barra button{font:inherit;padding:4px 10px} @media print{.barra{display:none} body{margin:8mm}}</style></head><body>
      <div class="barra"><button onclick="window.print()">Imprimir / guardar como PDF</button></div>
      <h1>Reporte semanal por sector (tipo Anexo 3)</h1><p class="n">${esc(P.finca.nombre)} · temporada ${esc(P.finca.inicio)} a ${esc(P.finca.fin)} · generado el ${new Date().toLocaleDateString('es-CL')} · Water Budget<br>Referencia = 100 % de la ETc con el Kc del sector; Optimizado = propuesta con el agua real; Ajustado = lo definido por el productor (filas amarillas).</p>
      ${d.semanal.map(tabSec).join('')}${est}</body></html>`;
  }
  const API = { construir, semanal, resumenMetodos, hojas, htmlImpresion, estad };
  if (isNode) { module.exports = API; return; }
  root.Reportes = API;

  /* ---- Tarjeta «Reportes» dentro de Balance y recomendaciones ---- */
  const A = root.APP; if (!A) return;
  const { $, esc, ico, toast } = A;
  function cardReportes() {
    return `<section class="card" id="card-reportes"><div class="card-h"><h3>Reportes</h3></div>
      <p class="small"><b>Reporte semanal por sector (tipo Anexo 3):</b> para cada sector y semana, la referencia (100 % ETc con su Kc), lo optimizado que propone la plataforma y lo ajustado por ti, con horas, riegos y duración. Incluye el <b>resumen estadístico por método de Kc y sector</b> (media, DE, mínimo, máximo y CV de la ETc y de la demanda bruta, y semanas críticas de déficit).</p>
      <div class="row wrap"><button class="btn primary" id="rep-xls" type="button">${ico('bajar')} Descargar Excel</button><button class="btn" id="rep-pdf" type="button">${ico('bajar')} Versión imprimible (PDF)</button><button class="btn ghost" id="rep-ver" type="button">Ver resumen estadístico aquí</button></div>
      <div id="rep-out" class="mt"></div></section>`;
  }
  function enlazar(el) {
    const P = () => A.P, R = () => A.R;
    const calc = () => { if (!R()) { toast('Aún no hay resultados para reportar', 'error'); return null; } if (!P().sectores.length) { toast('Agrega sectores para generar el reporte', 'error'); return null; } return construir(P(), R()); };
    $('#rep-xls', el).onclick = async () => { const d = calc(); if (!d) return; await IO.exportXLSX(`Reporte_semanal_${(P().finca.nombre || 'finca').replace(/\W+/g, '_')}_${P().finca.inicio.slice(0, 4)}.xlsx`, hojas(P(), R(), d)); };
    $('#rep-pdf', el).onclick = () => { const d = calc(); if (!d) return; const w = window.open('', '_blank'); if (!w) return toast('El navegador bloqueó la ventana. Permite ventanas emergentes para imprimir el reporte.', 'error'); w.document.open(); w.document.write(htmlImpresion(P(), R(), d)); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) { /* el usuario puede usar el botón de la página */ } }, 500); };
    $('#rep-ver', el).onclick = () => {
      const d = calc(); if (!d) return; const n = (v, k) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: k == null ? 0 : k, minimumFractionDigits: k || 0 });
      $('#rep-out', el).innerHTML = `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th rowspan="2">Sector</th><th rowspan="2">Método</th><th colspan="5">ETc semanal (mm)</th><th colspan="5">Demanda bruta semanal (m³)</th><th rowspan="2">Semanas críticas</th></tr><tr><th>Media</th><th>DE</th><th>Mín</th><th>Máx</th><th>CV %</th><th>Media</th><th>DE</th><th>Mín</th><th>Máx</th><th>CV %</th></tr></thead><tbody>${d.metodos.map(m => !m.disponible ? `<tr><td>${esc(m.sector)}</td><td>${esc(m.metodo)}</td><td colspan="11" class="muted">sin datos suficientes</td></tr>` : `<tr><td>${esc(m.sector)}</td><td>${esc(m.metodo)}</td><td>${n(m.etc.media, 2)}</td><td>${n(m.etc.de, 2)}</td><td>${n(m.etc.min, 2)}</td><td>${n(m.etc.max, 2)}</td><td>${n(m.etc.cv, 0)}</td><td>${n(m.dem.media)}</td><td>${n(m.dem.de)}</td><td>${n(m.dem.min)}</td><td>${n(m.dem.max)}</td><td>${n(m.dem.cv, 0)}</td><td>${m.criticas.length ? esc(m.criticas.join(', ')) : '–'}</td></tr>`).join('')}</tbody></table></div>`;
    };
  }
  A.reportes = { cardReportes, enlazar };
  const v = A.vistas.balance;
  if (v && !v._rep222) {
    v._rep222 = true; const r0 = v.render;
    v.render = function (el) { const out = r0.apply(this, arguments); try { if (A.P.sectores.length) { el.insertAdjacentHTML('beforeend', cardReportes()); enlazar(el); } } catch (e) { console.error('reportes', e); } return out; };
  }
})(typeof window !== 'undefined' ? window : globalThis);
