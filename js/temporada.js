/* Water Budget · v2.24 · P23 · Reporte de temporada imprimible / PDF.
 * Una página para el dueño o la profesora, con CSS de impresión: finca, sectores, oferta de agua, demanda por método de Kc, plan vs aplicado,
 * déficit, comparación con el histórico (si existe) y zonas. Reutiliza js/reportes.js (misma ventana imprimible) y los cálculos del motor.
 * `construir` y `html` no dependen de la interfaz (se prueban en Node). */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine, S = isNode ? require('./state.js') : root.Estado;
  const PL = isNode ? require('./plan.js') : root.Plan, XL = isNode ? require('./xilema.js') : root.Xilema;
  const H4 = isNode ? require('./hist4.js') : root.Hist4;
  const sum = a => a.reduce((x, y) => x + (isFinite(y) ? y : 0), 0);
  const ESTR = { completo: '100 % ETc', rdc: 'RDC por variedad', rds: 'RDS', personalizada: 'Personalizada' };
  const KCN = { tabla: 'Kc tabulado (GDD)', iaf: 'IAF (largo de brote)', ndvi: 'NDVI Sentinel-2', fi: 'Factor de irrigación', manual: 'Kc mensual manual' };

  function mensual(P, R, filas) { // agrupa semanas por mes de inicio
    const m = new Map(); R.semanas.forEach((w, i) => { const k = w.inicio.slice(0, 7); if (!m.has(k)) m.set(k, filas.map(() => 0)); filas.forEach((f, j) => { m.get(k)[j] += f[i] || 0; }); });
    return [...m.entries()].map(([mes, v]) => ({ mes, v }));
  }
  function comparacion(P, R) {
    const out = { hist4: null, simple: null };
    try {
      const regs = (P.hist4 && P.hist4.regs) || [], anios = H4.temporadasConDatos(P, regs);
      if (anios.length) {
        const cfg0 = (P.hist4 && P.hist4.cfg) || {}, a = (P.demanda && P.demanda.apagar213) || {}, lp = Object.assign({ piso: 'min', minApagado: 1, modo: 'valor', usarPozo: true, usarHoras: true }, (P.demanda && P.demanda.lp219) || {});
        const metodo = cfg0.metodoElegido || (cfg0.metodo && cfg0.metodo !== 'tabla') ? cfg0.metodo : 'auto';
        const temps = anios.map(y => H4.correrTemporada(P, y, { metodo, ref: cfg0.ref || 'completo', propuesta: cfg0.propuesta || 'plataforma', cfg: { precio: a.precio, ky: a.ky, pesos: a.pesos, valor: a.valor, piso: a.piso }, lp }));
        out.hist4 = temps.map((r, i) => { const f = H4.resumirTemporada(r).finca; return { anio: anios[i], metodo: r.metodo, dem: f.dem, hist: f.hist, prop: f.prop, defHmm: f.defHmm, defPmm: f.defPmm, redPct: f.redPct, p: f.t ? f.t.p : null }; });
      }
    } catch (e) { out.error = String(e && e.message || e); }
    try {
      if ((P.historico || []).length && R) {
        const ini = P.finca.inicio, fin = P.finca.fin, hist = R.semanas.map(() => 0);
        P.historico.forEach(h => { if (h.fecha >= ini && h.fecha <= fin) { const i = R.semanas.findIndex(w => h.fecha >= w.inicio && h.fecha <= w.fin); if (i >= 0) hist[i] += h.m3; } });
        const c = E.compararHistorico(R.dem.totalSem, hist, R.optim.sim.rows.map(r => r.riego)), area = sum(P.sectores.map(s => +s.areaHa || 0)) || 1;
        out.simple = { registros: P.historico.length, totalM3: sum(hist), defHistMm: c.deficitHist / area / 10, defPropMm: c.deficitProp / area / 10, redPct: c.reduccionPct };
      }
    } catch (e) { out.error = String(e && e.message || e); }
    return out;
  }
  function zonas(P) {
    const sectores = P.sectores.map(s => {
      const ser = ((P.ndvi.porSector || {})[s.id] || {}).serie || [], u = ser.slice().reverse().find(x => !x.nubosa && x.clusters && x.clusters.length);
      return u ? { nombre: s.nombre, fecha: u.fecha, k: u.k || u.clusters.length, dominante: u.dominante, clusters: u.clusters.map(c => ({ id: c.id, areaHa: c.areaHa, media: c.media })) } : null;
    }).filter(Boolean);
    const z = P.zonasPix && P.zonasPix.clusters ? { k: P.zonasPix.k, silueta: P.zonasPix.silueta, fecha: P.zonasPix.fecha, vars: P.zonasPix.vars || [], clusters: P.zonasPix.clusters.map(c => ({ id: c.id, areaHa: c.areaHa, medias: c.medias })) } : null;
    return { sectores, campo: z };
  }
  /** Todos los datos del reporte (sin HTML) */
  function construir(P, R, hoy) {
    hoy = hoy || new Date().toISOString().slice(0, 10);
    const Q = S.paraMotor(P), area = sum(P.sectores.map(s => +s.areaHa || 0)), est = P.demanda.estrategia || 'completo';
    const an = E.demandaMetodos(Q, R.clima, 'completo'), sel = E.seleccionDemanda(Q, R.of, an, 'todos');
    const t = PL.tabla(P, R, hoy), o = P.oferta || {}, tq = o.tranque || {};
    const canal = sum(R.of.map(w => w.canal)), pozoPot = sum(R.of.map(w => w.pozo));
    const apl = (P.registros || []).filter(r => r.tipo === 'riego').length;
    return {
      hoy, estrategia: est, estrategiaNombre: ESTR[est] || est,
      finca: { nombre: P.finca.nombre, ubicacion: P.finca.ubicacion || '', lat: P.finca.lat, lon: P.finca.lon, elev: P.finca.elev, inicio: P.finca.inicio, fin: P.finca.fin, usuario: (P.usuario || {}).nombre || '', empresa: (P.usuario || {}).empresa || '', estacion: (P.clima || {}).estacionNombre || (P.clima || {}).fuente || '', area, nSectores: P.sectores.length },
      sectores: P.sectores.map(s => ({ nombre: s.nombre, variedad: s.variedad, area: +s.areaHa || 0, metodoKc: KCN[s.metodoKc] || s.metodoKc, prioridad: { 1: 'Alta', 2: 'Media', 3: 'Baja' }[s.prioridad] || s.prioridad, metodoRiego: s.metodoRiego ? ((E.METODOS_RIEGO[s.metodoRiego] || {}).n || s.metodoRiego) : '', grupo: s.grupoRiego || '' })),
      oferta: { canal, pozoPotencial: pozoPot, pozoUsado: R.sim.pozo, evap: R.sim.evap, tranque: { activo: !!tq.activo, volIni: +tq.volIni || 0, volMax: +tq.volMax || 0 }, total: R.sim.canal + R.sim.pozo, ejemplo: !!o.ejemplo, mensual: mensual(P, R, [R.of.map(w => w.canal), R.optim.sim.rows.map(r => r.pozo)]).map(m => ({ mes: m.mes, canal: m.v[0], pozo: m.v[1] })) },
      demanda: { total: R.dem.total, mm: area ? R.dem.total / area / 10 : 0, metodos: sel.metodos.map(m => ({ nombre: m.nombre, disponible: !!m.disponible, falta: m.falta || '', kcMedio: m.kcMedio, etcMm: m.etcMm, brutaMm: m.brutaMm, brutaM3: m.brutaM3, cobertura: m.cobertura, deficit: m.deficit, parcial: !!m.parcial })), referencia: (E.metodoReferencia(Q, null) || {}).m || null },
      planApl: { hayRegistros: apl > 0, nRegistros: apl, finca: { planAFecha: t.finca.planAFecha, aplicadoAFecha: t.finca.aplicadoAFecha, difAFecha: t.finca.difAFecha, cumplimiento: t.finca.cumplimiento, totalPlan: t.finca.totalPlan }, sectores: t.sectores.map(s => ({ nombre: s.nombre, planAFecha: s.planAFecha, aplicadoAFecha: s.aplicadoAFecha, difAFecha: s.difAFecha, cumplimiento: s.cumplimiento, totalPlan: s.totalPlan })), mensual: mensual(P, R, [t.finca.plan, t.finca.aplicado.map((v, i) => i <= t.hasta ? v : 0)]).map(m => ({ mes: m.mes, plan: m.v[0], aplicado: m.v[1] })), hasta: t.hasta },
      deficit: { vigente: { demanda: R.sim.demanda, riego: R.sim.riego, deficit: R.sim.deficit, cobertura: R.sim.cobertura, mm: area ? R.sim.deficit / area / 10 : 0 }, estrategias: ['completo', 'rdc', 'rds'].map(k => ({ k, nombre: ESTR[k], demanda: R.estrategias[k].dem.total, riego: R.estrategias[k].sim.riego, deficit: R.estrategias[k].sim.deficit, cobertura: R.estrategias[k].sim.cobertura })), semanas: R.optim.sim.rows.map((r, i) => r.deficit > 1 ? R.semanas[i].label : null).filter(Boolean) },
      historico: comparacion(P, R),
      zonas: zonas(P),
      xilema: XL ? (() => { const a = XL.analizar(P, R); return { n: a.n, avisos: a.avisos.map(x => ({ sector: x.sector, fecha: x.fecha, psi: x.psi, texto: x.texto })) }; })() : { n: 0, avisos: [] }
    };
  }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = (v, k) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: k == null ? 0 : k, minimumFractionDigits: k || 0 });
  const mesN = ym => E.MESES[+ym.slice(5, 7)] + ' ' + ym.slice(2, 4);
  function svgSemanal(R) {
    const W = 700, H = 190, m = { l: 48, r: 8, t: 10, b: 22 }, N = R.semanas.length, iw = W - m.l - m.r, ih = H - m.t - m.b;
    const of = R.sim.rows.map(r => r.canal + r.pozo), dem = R.estrategias.completo.dem.totalSem, rp = R.optim.sim.rows.map(r => r.riego), mx = Math.max(1, ...of, ...dem, ...rp) * 1.05;
    const x = i => m.l + (i + 0.5) / N * iw, y = v => m.t + (1 - v / mx) * ih, bw = Math.max(2, iw / N * 0.7);
    const line = (a, d) => `<polyline fill="none" stroke="#222" stroke-width="1.4" ${d ? `stroke-dasharray="${d}"` : ''} points="${a.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}"/>`;
    const ticks = [0, 0.5, 1].map(f => mx * f);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Oferta y demanda semanal">${ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#ccc"/><text x="${m.l - 4}" y="${(y(v) + 3).toFixed(1)}" font-size="9" text-anchor="end">${n(v)}</text>`).join('')}${of.map((v, i) => `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(m.t + ih - y(v)).toFixed(1)}" fill="#bbb"/>`).join('')}${line(dem)}${line(rp, '5 3')}${R.semanas.map((w, i) => i % 4 === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 6}" font-size="9" text-anchor="middle">${esc(w.corta)}</text>` : '').join('')}<text x="${m.l}" y="8" font-size="9">m³ por semana · barras: agua disponible · línea continua: demanda 100 % ETc · línea punteada: riego propuesto</text></svg>`;
  }
  /** Página HTML imprimible (CSS de impresión: A4, sin barra de botones, saltos de página limpios) */
  function html(P, R, D, o) {
    D = D || construir(P, R); o = o || {};
    const acento = o.acento || '#444';
    const th = a => `<thead><tr>${a.map(x => `<th>${x}</th>`).join('')}</tr></thead>`;
    const F = D.finca, pa = D.planApl, dh = D.historico, z = D.zonas;
    const sec = (t, c) => `<section><h2>${t}</h2>${c}</section>`;
    const kv = a => `<table class="kv"><tbody>${a.filter(Boolean).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
    const cuerpo = [
      sec('1. Finca', kv([['Finca', esc(F.nombre)], ['Ubicación', esc(F.ubicacion) + (F.lat != null ? ` (${n(F.lat, 4)}, ${n(F.lon, 4)}) · ${n(F.elev)} m s. n. m.` : '')], ['Temporada', `${esc(F.inicio)} a ${esc(F.fin)}`], ['Superficie', `${n(F.area, 1)} ha en ${F.nSectores} sectores`], ['Estrategia de riego', esc(D.estrategiaNombre)], ['Estación de clima', esc(F.estacion)], F.usuario ? ['Responsable', esc(F.usuario) + (F.empresa ? ' · ' + esc(F.empresa) : '')] : null])),
      sec('2. Sectores', `<table>${th(['Sector', 'Variedad', 'Área (ha)', 'Método de Kc', 'Prioridad', 'Método de riego'])}<tbody>${D.sectores.map(s => `<tr><td>${esc(s.nombre)}</td><td>${esc(s.variedad)}</td><td>${n(s.area, 2)}</td><td>${esc(s.metodoKc)}</td><td>${esc(s.prioridad)}</td><td>${esc(s.metodoRiego) || '–'}</td></tr>`).join('')}</tbody></table>`),
      sec('3. Oferta de agua', `${D.oferta.ejemplo ? '<p class="n">Atención: la oferta corresponde a los valores de ejemplo.</p>' : ''}<table class="kv"><tbody><tr><th>Canal en la temporada</th><td>${n(D.oferta.canal)} m³</td></tr><tr><th>Pozo (usado / potencial)</th><td>${n(D.oferta.pozoUsado)} m³ / ${n(D.oferta.pozoPotencial)} m³</td></tr><tr><th>Tranque</th><td>${D.oferta.tranque.activo ? `volumen inicial ${n(D.oferta.tranque.volIni)} m³ de ${n(D.oferta.tranque.volMax)} m³; evaporación ${n(D.oferta.evap)} m³` : 'sin tranque'}</td></tr><tr><th>Agua disponible total (canal + pozo)</th><td><b>${n(D.oferta.total)} m³</b></td></tr></tbody></table>
        <table>${th(['Mes', 'Canal m³', 'Pozo (propuesta) m³'])}<tbody>${D.oferta.mensual.map(m => `<tr><td>${mesN(m.mes)}</td><td>${n(m.canal)}</td><td>${n(m.pozo)}</td></tr>`).join('')}</tbody></table>${o.sinGrafico ? '' : svgSemanal(R)}`),
      sec('4. Demanda por método de Kc (toda la finca, 100 % ETc)', `<table>${th(['Método', 'Kc medio', 'ETc (mm)', 'Demanda bruta (mm)', 'Demanda bruta (m³)', 'Cobertura con la oferta', 'Déficit (m³)'])}<tbody>${D.demanda.metodos.map(m => m.disponible ? `<tr><td>${esc(m.nombre)}${m.parcial ? ' <small>(parcial)</small>' : ''}</td><td>${n(m.kcMedio, 2)}</td><td>${n(m.etcMm)}</td><td>${n(m.brutaMm)}</td><td>${n(m.brutaM3)}</td><td>${n(m.cobertura * 100)} %</td><td>${n(m.deficit)}</td></tr>` : `<tr class="n"><td>${esc(m.nombre)}</td><td colspan="6">sin datos suficientes${m.falta ? ': ' + esc(m.falta) : ''}</td></tr>`).join('')}</tbody></table><p class="n">Con la estrategia vigente (${esc(D.estrategiaNombre)}) la demanda de la finca es ${n(D.demanda.total)} m³ (${n(D.demanda.mm)} mm).</p>`),
      sec('5. Plan vs aplicado', pa.hayRegistros ? `<p>Riego anotado en el Cuaderno de campo (${pa.nRegistros} registros) frente al plan, hasta la semana actual.</p><table>${th(['Sector', 'Plan a la fecha m³', 'Aplicado m³', 'Diferencia m³', '% del plan'])}<tbody>${pa.sectores.map(s => `<tr><td>${esc(s.nombre)}</td><td>${n(s.planAFecha)}</td><td>${n(s.aplicadoAFecha)}</td><td>${n(s.difAFecha)}</td><td>${s.cumplimiento == null ? '–' : n(s.cumplimiento)}</td></tr>`).join('')}<tr class="tot"><td>Toda la finca</td><td>${n(pa.finca.planAFecha)}</td><td>${n(pa.finca.aplicadoAFecha)}</td><td>${n(pa.finca.difAFecha)}</td><td>${pa.finca.cumplimiento == null ? '–' : n(pa.finca.cumplimiento)}</td></tr></tbody></table><table>${th(['Mes', 'Plan m³', 'Aplicado m³'])}<tbody>${pa.mensual.map(m => `<tr><td>${mesN(m.mes)}</td><td>${n(m.plan)}</td><td>${n(m.aplicado)}</td></tr>`).join('')}</tbody></table>` : '<p class="n">Aún no hay riegos anotados en el Cuaderno de campo en esta temporada.</p>'),
      sec('6. Déficit', `<table>${th(['Estrategia', 'Demanda m³', 'Riego posible m³', 'Déficit m³', 'Cobertura'])}<tbody>${D.deficit.estrategias.map(e => `<tr class="${e.k === D.estrategia ? 'tot' : ''}"><td>${esc(e.nombre)}${e.k === D.estrategia ? ' (vigente)' : ''}</td><td>${n(e.demanda)}</td><td>${n(e.riego)}</td><td>${n(e.deficit)}</td><td>${n(e.cobertura * 100)} %</td></tr>`).join('')}</tbody></table><p>Con la estrategia vigente el déficit de la temporada es <b>${n(D.deficit.vigente.deficit)} m³</b> (${n(D.deficit.vigente.mm)} mm sobre la superficie total). ${D.deficit.semanas.length ? 'Semanas con déficit: ' + D.deficit.semanas.map(esc).join(', ') + '.' : 'No hay semanas con déficit.'}</p>${D.xilema.n ? `<p>Control con cámara de presión: ${D.xilema.n} mediciones de Ψ xilema. ${D.xilema.avisos.length ? D.xilema.avisos.map(a => `${esc(a.sector)} (${esc(a.fecha)}, ${n(a.psi, 2)} MPa): ${esc(a.texto)}`).join('; ') + '.' : 'Las últimas mediciones están dentro de lo buscado.'}</p>` : ''}`),
      dh.hist4 || dh.simple ? sec('7. Comparación con el riego histórico', (dh.hist4 ? `<table>${th(['Temporada', 'Método de Kc', 'Demanda m³', 'Regado m³', 'Propuesto m³', 'Déficit histórico (mm)', 'Déficit propuesto (mm)', 'Reducción %', 'p (t pareada)'])}<tbody>${dh.hist4.map(h => `<tr><td>${h.anio}–${String(h.anio + 1).slice(2)}</td><td>${esc(h.metodo)}</td><td>${n(h.dem)}</td><td>${n(h.hist)}</td><td>${n(h.prop)}</td><td>${n(h.defHmm, 1)}</td><td>${n(h.defPmm, 1)}</td><td>${n(h.redPct, 1)}</td><td>${h.p == null ? '–' : (h.p < 0.001 ? '< 0,001' : n(h.p, 3))}</td></tr>`).join('')}</tbody></table>` : '') + (dh.simple ? `<p>Registros históricos simples: ${n(dh.simple.registros)} (${n(dh.simple.totalM3)} m³ en la temporada). Déficit con el riego histórico ${n(dh.simple.defHistMm, 1)} mm; con la propuesta de la plataforma ${n(dh.simple.defPropMm, 1)} mm (reducción ${n(dh.simple.redPct, 1)} %).</p>` : '')) : sec('7. Comparación con el riego histórico', '<p class="n">No hay riegos históricos cargados.</p>'),
      sec('8. Zonas', (z.sectores.length ? `<table>${th(['Sector', 'Imagen', 'Zonas', 'Zona de mayor área (ha · NDVI)'])}<tbody>${z.sectores.map(s => { const d = s.clusters.find(c => c.id === s.dominante) || s.clusters[0]; return `<tr><td>${esc(s.nombre)}</td><td>${esc(s.fecha)}</td><td>${s.k}</td><td>Z${d.id + 1}: ${n(d.areaHa, 2)} ha · ${n(d.media, 2)}</td></tr>`; }).join('')}</tbody></table>` : '<p class="n">Aún no hay imágenes satelitales calculadas por sector.</p>') + (z.campo ? `<p>Zonas de manejo del campo: ${z.campo.k} zonas${z.campo.silueta != null ? ` (silueta ${n(z.campo.silueta, 2)})` : ''}${z.campo.fecha ? ' · imagen ' + esc(z.campo.fecha) : ''}.</p><table>${th(['Zona', 'Área (ha)'].concat(z.campo.vars.map(esc)))}<tbody>${z.campo.clusters.map(c => `<tr><td>Z${c.id + 1}</td><td>${n(c.areaHa, 2)}</td>${(c.medias || []).map(v => `<td>${n(v, 2)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''))
    ].join('');
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reporte de temporada · ${esc(F.nombre)}</title><style>
      @page { size: A4; margin: 14mm; }
      body { font: 11px/1.4 "IBM Plex Sans", Arial, sans-serif; color: #222; margin: 14mm; max-width: 190mm; }
      h1 { font-size: 20px; margin: 0 0 2px; color: ${acento}; } h2 { font-size: 14px; margin: 0 0 6px; padding-bottom: 2px; border-bottom: 2px solid ${acento}; } h2 + * { margin-top: 4px; }
      section { margin: 0 0 16px; } table { border-collapse: collapse; width: 100%; margin: 4px 0 8px; } tr { page-break-inside: avoid; }
      th, td { border: 1px solid #bbb; padding: 2px 5px; text-align: right; } th { background: #eee; } td:first-child, th:first-child { text-align: left; }
      table.kv th { width: 34%; text-align: left; background: #f4f4f4; } table.kv td { text-align: left; } tr.tot td { font-weight: 700; background: #f3f3f3; }
      .n { color: #555; } .barra { margin: 0 0 12px; } .barra button { font: inherit; padding: 5px 12px; } .pie { margin-top: 14px; color: #666; font-size: 10px; border-top: 1px solid #ccc; padding-top: 4px; }
      @media print { .barra { display: none; } body { margin: 0; max-width: none; } h2 { break-after: avoid; page-break-after: avoid; } table.kv { break-inside: avoid; } }</style></head><body>
      <div class="barra"><button onclick="window.print()">Imprimir / guardar como PDF</button></div>
      <h1>Reporte de temporada</h1><p class="n">${esc(F.nombre)} · temporada ${esc(F.inicio)} a ${esc(F.fin)} · generado el ${esc(D.hoy)} · Water Budget</p>
      ${cuerpo}<p class="pie">Reporte generado por Water Budget (Universidad de Chile · Facultad de Ciencias Agronómicas). Los volúmenes se calculan con el clima, la oferta y los parámetros de esta finca; el riego «aplicado» es el anotado en el Cuaderno de campo.</p></body></html>`;
  }
  const API = { construir, html, comparacion, zonas, mensual };
  if (isNode) { module.exports = API; return; }
  root.Temporada = API;

  const A = root.APP; if (!A) return;
  const { $, toast, ico } = A;
  function abrir() {
    if (!A.R || !A.P.sectores.length) return toast('Agrega sectores para generar el reporte de temporada', 'error');
    const w = window.open('', '_blank'); if (!w) return toast('El navegador bloqueó la ventana. Permite ventanas emergentes para imprimir el reporte.', 'error');
    try {
      const acento = (getComputedStyle(document.documentElement).getPropertyValue('--verde') || '').trim() || '#444';
      w.document.open(); w.document.write(html(A.P, A.R, null, { acento })); w.document.close();
    } catch (e) { console.error(e); try { w.close(); } catch (e2) { /* ventana ya cerrada */ } toast('No se pudo armar el reporte: ' + e.message, 'error'); }
  }
  A.reporteTemporada = abrir;
  const vb = A.vistas.balance;
  if (vb && !vb._tp224) {
    vb._tp224 = true; const r0 = vb.render;
    vb.render = function (el) {
      const out = r0.apply(this, arguments);
      try {
        const c = el.querySelector('#card-reportes'); if (c && !c.querySelector('#rep-temp')) {
          const fila = c.querySelector('.row.wrap'); const b = document.createElement('button'); b.className = 'btn primary'; b.type = 'button'; b.id = 'rep-temp'; b.innerHTML = `${ico('bajar')} Reporte de temporada (PDF)`; b.onclick = abrir;
          if (fila) fila.appendChild(b); else c.appendChild(b);
          const p = document.createElement('p'); p.className = 'small'; p.innerHTML = '<b>Reporte de temporada (PDF):</b> una página para el dueño o la profesora con la finca, los sectores, la oferta de agua, la demanda por método de Kc, el plan vs lo aplicado, el déficit, la comparación con el histórico (si existe) y las zonas. Se abre lista para imprimir o guardar como PDF.'; c.querySelector('.card-h').after(p);
        }
      } catch (e) { console.error('reporte de temporada', e); }
      return out;
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
