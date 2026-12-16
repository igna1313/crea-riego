/* Water Budget · v2.19 · Interfaz del Objetivo 4 de la tesis dentro de «Comparar con histórico» (se AGREGA debajo de lo que ya había).
   Importar / ingresar riegos históricos de hasta 3 temporadas por sector, reconstruir la distribución semanal, ejecutar la plataforma con la oferta y el clima
   de cada temporada y cuantificar la reducción del déficit acumulado (mm, m³, %). Cálculo en js/hist4.js. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, C = root.Charts, H4 = root.Hist4;
  if (!A || !H4) return;
  const { $, $$, esc, n0, ico, toast, COL } = A;
  const f1 = v => n0(v, 1), fd = f => f ? f.slice(8, 10) + '-' + f.slice(5, 7) + '-' + f.slice(0, 4) : '–';
  const pTxt = t => !t ? '–' : t.p < 0.001 ? '< 0,001' : n0(t.p, 3);
  const dTxt = t => !t || !isFinite(t.d) ? '–' : n0(t.d, 2);
  const dEtiq = t => { if (!t || !isFinite(t.d)) return ''; const a = Math.abs(t.d); return a < 0.2 ? 'efecto trivial' : a < 0.5 ? 'efecto pequeño' : a < 0.8 ? 'efecto mediano' : 'efecto grande'; };

  const h4 = () => { const P = A.P; P.hist4 = P.hist4 || {}; if (!Array.isArray(P.hist4.regs)) P.hist4.regs = []; P.hist4.cfg = P.hist4.cfg || {}; Object.entries({ metodo: 'tabla', ref: 'completo', propuesta: 'lp' }).forEach(([k, v]) => { if (P.hist4.cfg[k] === undefined) P.hist4.cfg[k] = v; }); return P.hist4; };
  /** v2.21: salvo que la persona haya elegido un método, se usa «auto» (NDVI de la temporada si existe, si no el tabulado) */
  const metodoEf = H => H.cfg.metodoElegido || (H.cfg.metodo && H.cfg.metodo !== 'tabla') ? H.cfg.metodo : 'auto';
  const est = () => (A.temp.h4 = A.temp.h4 || { anio: 'todas', sector: 'finca', unidad: 'mm' });
  const ap = () => A.P.demanda.apagar213 || {};
  const lpCfg = () => Object.assign({ piso: 'min', minApagado: 1, modo: 'valor', usarPozo: true, usarHoras: true }, A.P.demanda.lp219 || {});

  /* ---------------- plantilla y registros ---------------- */
  function plantilla() {
    const P = A.P, y = +P.finca.inicio.slice(0, 4) - 1, ss = P.sectores.slice(0, 2), ej = [];
    ss.forEach((s, k) => [0, 1, 2].forEach(i => ej.push([y, s.nombre, E.addDays(desde(y), 7 * (8 + i) + 2), '', '', 3, 4.5 + k, 'ejemplo: 3 riegos de 4,5 h (frecuencia × tiempo); borra estas filas'])));
    ss.forEach(s => ej.push([y, s.nombre, E.addDays(desde(y), 7 * 12 + 2), '', 320, '', '', 'ejemplo: volumen en m³']));
    const filas = [['temporada', 'sector', 'fecha', 'semana', 'volumen_m3', 'riegos', 'horas_por_riego', 'nota']].concat(ej);
    const instr = [['Cómo llenar la hoja «Riegos»'], ['temporada: año en que parte la temporada (agosto de ese año). Ej.: 2025 = agosto 2025 a mayo 2026. Hasta 3 temporadas.'], ['sector: nombre exacto del sector (hoja «Sectores»). Si lo dejas vacío, el volumen se reparte entre todos los sectores por superficie.'], ['fecha: cualquier día de la semana en que se regó (aaaa-mm-dd o dd-mm-aaaa). Si no tienes la fecha, indica «temporada» y «semana» (1 = primera semana desde el 1 de agosto).'], ['volumen_m3: agua aplicada en m³ (si lo tienes, manda).'], ['riegos y horas_por_riego: frecuencia y tiempo. Si no hay volumen, se calcula: riegos × horas × tasa de aplicación del sector (mm/h) × superficie × 10.'], ['Una fila puede ser un riego o el resumen de una semana. Varias filas de la misma semana y sector se suman.']];
    const secs = [['Sector', 'Variedad', 'Superficie (ha)', 'Aplicación (mm/h)']].concat(A.P.sectores.map(s => [s.nombre, s.variedad, +(+s.areaHa).toFixed(2), +E.ppSistema(s).toFixed(2)]));
    IO.exportXLSX('plantilla_riegos_historicos_3_temporadas.xlsx', { 'Riegos': filas, 'Instrucciones': instr, 'Sectores': secs });
  }
  const desde = y => H4.fechasTemporada(A.P.finca, y).inicio;
  async function importar() {
    const f = await A.pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
    let t; try { t = await IO.readTable(f); } catch (e) { return toast('No se pudo leer el archivo: ' + e.message, 'error'); }
    const m = await A.mapearColumnas(t, [
      { k: 'sector', label: 'Sector (vacío = toda la finca)', regs: [/^sector|cuartel|lote|nombre/] }, { k: 'fecha', label: 'Fecha', regs: [/^fecha|date|dia/] }, { k: 'temporada', label: 'Temporada (año de inicio)', regs: [/temporada|ano|anio|year/] },
      { k: 'semana', label: 'Semana (si no hay fecha)', regs: [/^semana|week/] }, { k: 'm3', label: 'Volumen (m³)', regs: [/volumen|m3|m³|agua/] }, { k: 'riegos', label: 'Riegos (frecuencia)', regs: [/riegos|frecuencia|veces/] }, { k: 'horas', label: 'Horas por riego (tiempo)', regs: [/horas|tiempo/] }
    ], 'Importar riegos históricos (hasta 3 temporadas)', `<label class="chk"><input type="checkbox" data-x="reemplazar" checked><span>Reemplazar los riegos históricos cargados antes</span></label>`);
    if (!m) return;
    aplicarTabla(t, m, m.extra.reemplazar);
  }
  function aplicarTabla(t, m, reemplazar) {
    const r = H4.importar(t.rows, m, A.P);
    if (!r.regs.length) return toast('No se reconocieron registros (revisa fechas, sectores y volumen o frecuencia × tiempo)', 'error');
    const H = h4(), nuevos = r.regs.map(x => Object.assign({ id: Math.random().toString(36).slice(2, 9) }, x));
    H.regs = reemplazar ? nuevos : H.regs.concat(nuevos);
    const ts = H4.temporadasConDatos(A.P, H.regs); H.regs = H.regs.filter(x => ts.includes(x.temp));
    A.cambio(); A.vistas.historico.salidas($('#view')); toast(`${r.regs.length} registros importados en ${ts.length} temporada${ts.length > 1 ? 's' : ''}` + (r.descartados ? ` · ${r.descartados} filas descartadas (${Object.entries(r.motivos).map(([k, v]) => v + ' ' + k).join(', ')})` : ''));
  }

  /* ---------------- cálculo ---------------- */
  const clave = () => { const H = h4(); return JSON.stringify([H.cfg, H.regs.length, E.sum(H.regs.map(r => (r.m3 || 0) + (r.horas || 0) * (r.riegos || 1))), A.P.finca, A.P.sectores.map(s => [s.id, s.rend213, s.prioridad, s.areaHa, s.metodoKc]), ap().precio, ap().ky, ap().piso, lpCfg(), A.P.oferta, A.P.demanda.estrategia, A.P.clima.dias.length, Object.values((A.P.ndvi || {}).porSector || {}).reduce((n, r) => n + ((r.serie || []).length), 0)]); };
  function calcularTodo() {
    const H = h4(), a = ap(), anios = H4.temporadasConDatos(A.P, H.regs), cfg = { precio: a.precio, ky: a.ky, pesos: a.pesos, valor: a.valor, piso: a.piso };
    const temps = anios.map(y => H4.correrTemporada(A.P, y, { metodo: metodoEf(H), ref: H.cfg.ref, propuesta: H.cfg.propuesta, cfg, lp: lpCfg() }));
    return { temps, est: H4.estadistica(temps) };
  }
  const NOM = { auto: 'Automático (NDVI si hay imágenes de esa temporada, si no tabulado)', tabla: 'Tabulado', iaf: 'IAF', ndvi: 'NDVI', fi: 'Factor de irrigación' }, REF = { completo: '100 % ETc', rdc: 'RDC por variedad', rds: 'RDS', actual: 'estrategia seleccionada' };

  /* ---------------- salidas ---------------- */
  function tablaTemporada(r, filas) {
    const fila = s => `<tr class="${s.nombre === 'Finca' ? 'sel' : ''}"><td><b>${esc(s.nombre)}</b></td><td class="num">${n0(s.dem)}</td><td class="num">${n0(s.hist)}</td><td class="num">${n0(s.prop)}</td><td class="num">${f1(s.defHmm)} · ${n0(s.defH)}</td><td class="num">${f1(s.defPmm)} · ${n0(s.defP)}</td><td class="num"><b>${f1(s.redMm)}</b> · ${n0(s.red)}</td><td class="num"><b class="${s.redPct > 0 ? 'verde-t' : 'mal-t'}">${isFinite(s.redPct) ? f1(s.redPct) + ' %' : '–'}</b></td><td class="num">${s.t ? n0(s.t.t, 2) : '–'}</td><td class="num">${pTxt(s.t)}</td><td class="num">${dTxt(s.t)}</td></tr>`;
    return `<div class="tabla-wrap"><table class="tbl compacta h4-tabla"><thead><tr><th>Sector</th><th>Demanda m³</th><th>Regado (hist.) m³</th><th>Propuesto m³</th><th>Déficit histórico mm · m³</th><th>Déficit propuesto mm · m³</th><th>Reducción mm · m³</th><th>Reducción %</th><th>t pareada</th><th>p</th><th>d de Cohen</th></tr></thead><tbody>${r.resumen.sectores.map(fila).join('')}${fila(r.resumen.finca)}</tbody></table></div>`;
  }
  function bloqueGraficos(r, e, idx) {
    const ver = e.sector === 'finca' ? null : r.sectores.findIndex(s => s.id === e.sector), mm = e.unidad === 'mm', u = mm ? 'mm' : 'm³';
    const area = ver == null || ver < 0 ? r.areaTot : r.sectores[ver].area, k = v => mm ? v / area / 10 : v, ss = ver == null || ver < 0 ? r.finca : r.sectores[ver];
    const of = ver == null || ver < 0 ? r.finca.oferta : r.finca.ofertaSector[ver];
    return `<h4>Temporada ${r.anio}–${r.anio + 1} · ${ver == null || ver < 0 ? 'toda la finca' : esc(r.sectores[ver].nombre)}</h4>
      <p class="muted small">Oferta ${r.mesesReales ? 'con ' + r.mesesReales + ' mes(es) reales de «Agua disponible» y el resto proyectada' : 'proyectada con los derechos configurados (derechos × prorrata)'} · clima de esa temporada · Kc ${esc(NOM[r.metodo])}${r.metodoPedido === 'auto' ? ' (automático: ' + (r.metodo === 'ndvi' ? 'hay NDVI Sentinel-2 en esa temporada' : 'sin NDVI en esa temporada') + ')' : ''}${r.metodo !== 'tabla' && r.metodoFraccion < 0.5 ? ` (sin datos de ${esc(NOM[r.metodo])} esa temporada: ${n0((1 - r.metodoFraccion) * 100)} % de los días usa el Kc tabulado)` : ''} · ${r.nRegs} registros${r.fuera ? ` (${r.fuera} fuera de la temporada)` : ''}.</p>
      <div class="grid2"><div><div id="h4-c1-${idx}"></div></div><div><div id="h4-c2-${idx}"></div></div></div>`;
  }
  function pintarGraficos(box, temps, e) {
    const mmU = e.unidad === 'mm';
    temps.forEach((r, i) => {
      const ver = e.sector === 'finca' ? -1 : r.sectores.findIndex(s => s.id === e.sector), area = ver < 0 ? r.areaTot : r.sectores[ver].area, k = v => mmU ? v / area / 10 : v;
      const ss = ver < 0 ? r.finca : r.sectores[ver], of = ver < 0 ? r.finca.oferta : r.finca.ofertaSector[ver], x = r.semanas.map(w => w.corta), xf = r.semanas.map(w => w.label + ' · ' + w.inicio);
      const c1 = $('#h4-c1-' + i, box); if (c1) C.chart(c1, { x, xFull: xf, height: 270, yLabel: (mmU ? 'mm' : 'm³') + ' por semana', unit: mmU ? 'mm' : 'm³', fmtDec: mmU ? 1 : 0, series: [
        { name: 'Regado (histórico)', type: 'bar', color: COL.hist, values: ss.hist.map(k) }, { name: 'Oferta de la temporada', type: 'line', color: COL.agua, dash: '5 3', values: of.map(k) },
        { name: 'Demanda', type: 'line', color: COL.demanda, values: ss.dem.map(k) }, { name: 'Propuesto (' + { plataforma: 'plataforma', prioridad: 'Prioridad', lp: 'prog. lineal' }[r.propuesta] + ')', type: 'line', color: COL.riego, width: 3, values: ss.prop.map(k) }] });
      const sr = ver < 0 ? r.resumen.finca : r.resumen.sectores[ver], c2 = $('#h4-c2-' + i, box);
      if (c2) C.chart(c2, { x, xFull: xf, height: 270, yLabel: 'déficit acumulado (mm)', unit: 'mm', fmtDec: 1, series: [{ name: 'Histórico: déficit acumulado', type: 'area', color: COL.deficit, values: sr.acH }, { name: 'Plataforma: déficit acumulado', type: 'area', color: COL.riego, values: sr.acP }] });
    });
  }
  function exportar(res) {
    const H = h4(), { temps, est: es } = res, nombre = (A.P.finca.nombre || 'finca').replace(/\W+/g, '_');
    const rs = [['Temporada', 'Sector', 'Variedad', 'Área ha', 'Demanda m3', 'Regado histórico m3', 'Propuesto m3', 'Déficit histórico mm', 'Déficit histórico m3', 'Déficit propuesto mm', 'Déficit propuesto m3', 'Reducción mm', 'Reducción m3', 'Reducción %', 't pareada', 'gl', 'p']];
    temps.forEach(r => r.resumen.sectores.concat([r.resumen.finca]).forEach(s => rs.push([r.anio + '-' + (r.anio + 1), s.nombre, s.variedad || '', +s.area.toFixed(2), Math.round(s.dem), Math.round(s.hist), Math.round(s.prop), +s.defHmm.toFixed(2), Math.round(s.defH), +s.defPmm.toFixed(2), Math.round(s.defP), +s.redMm.toFixed(2), Math.round(s.red), isFinite(s.redPct) ? +s.redPct.toFixed(2) : '', s.t ? +s.t.t.toFixed(3) : '', s.t ? s.t.gl : '', s.t ? +s.t.p.toFixed(6) : ''])));
    const sem = [['Temporada', 'Semana', 'Inicio', 'Sector', 'Oferta m3 (repartida por superficie)', 'Demanda m3', 'Regado histórico m3', 'Propuesto m3', 'Déficit histórico m3', 'Déficit propuesto m3', 'Déficit histórico acumulado mm', 'Déficit propuesto acumulado mm']];
    temps.forEach(r => r.sectores.concat([{ nombre: 'Finca', area: r.areaTot, dem: r.finca.dem, hist: r.finca.hist, prop: r.finca.prop, defH: r.finca.defH, defP: r.finca.defP, _f: true }]).forEach((s, k) => { const sr = s._f ? r.resumen.finca : r.resumen.sectores[k], of = s._f ? r.finca.oferta : r.finca.ofertaSector[k]; r.semanas.forEach((w, i) => sem.push([r.anio + '-' + (r.anio + 1), w.label, w.inicio, s.nombre, Math.round(of[i]), Math.round(s.dem[i]), Math.round(s.hist[i]), Math.round(s.prop[i]), Math.round(s.defH[i]), Math.round(s.defP[i]), +sr.acH[i].toFixed(3), +sr.acP[i].toFixed(3)])); }));
    const st = [['Estadística (todas las temporadas, semana a semana)', '', '', '', '', '', '', ''], ['Sector', 'n semanas', 'Déficit semanal histórico medio mm', 'DE', 'Déficit semanal propuesto medio mm', 'DE', 't pareada', 'p', 'Reducción media % (entre temporadas)', 'DE', 'd de Cohen']];
    es.porSector.concat([Object.assign({ nombre: 'Finca' }, es.finca)]).forEach(s => st.push([s.nombre, s.n, +s.mediaH.toFixed(3), +s.sdH.toFixed(3), +s.mediaP.toFixed(3), +s.sdP.toFixed(3), s.t ? +s.t.t.toFixed(3) : '', s.t ? +s.t.p.toFixed(6) : '', isFinite(s.redPctMedia) ? +s.redPctMedia.toFixed(2) : '', isFinite(s.redPctSd) ? +s.redPctSd.toFixed(2) : '', s.t && isFinite(s.t.d) ? +s.t.d.toFixed(3) : '']));
    const sup = [['Supuestos'], ['Método de Kc', NOM[metodoEf(H)]], ['Demanda de referencia del déficit', REF[H.cfg.ref]], ['Distribución propuesta', H4.PROPUESTAS[H.cfg.propuesta]], ['Déficit semanal', 'Máx(0, demanda − agua aplicada) por sector'], ['Prueba', 'T de Student pareada sobre el déficit semanal histórico vs propuesto (p < 0,05)'], ['Oferta', 'Registros reales de «Agua disponible» donde existen; si no, derechos × prorrata configurados'], ['Registros históricos', H.regs.length + ' (' + (H.regs.some(r => r.sintetico) ? 'incluye ejemplo sintético' : 'cargados por el usuario') + ')']];
    IO.exportXLSX(`objetivo4_${nombre}.xlsx`, { 'Resumen': rs, 'Semanal': sem, 'Estadistica': st, 'Supuestos': sup });
  }

  function pintar(el) {
    const raiz = $('#h4-sec', el); if (!raiz || !A.R) return;
    const H = h4(), e = est(), P = A.P, regs = H.regs, anios = H4.temporadasConDatos(P, regs);
    const opt = (k, t, sel) => `<option value="${k}" ${String(sel) === String(k) ? 'selected' : ''}>${t}</option>`;
    const tabla = anios.map(y => { const rr = regs.filter(r => r.temp === y), ss = new Set(rr.map(r => r.sectorId || '*')); return `<tr><td><b>${y}–${y + 1}</b></td><td class="num">${rr.length}</td><td class="num">${ss.has('*') ? 'toda la finca + ' : ''}${[...ss].filter(s => s !== '*').length} sectores</td><td class="num">${n0(E.sum(rr.map(r => { const s = P.sectores.find(x => x.id === r.sectorId); const v = H4.volumenRegistro(r, s || P.sectores[0]); return isFinite(v) ? v : 0; })))} m³</td><td><button class="icon-btn" data-h4-quitar="${y}" title="Quitar esta temporada">${ico('basura')}</button></td></tr>`; }).join('');
    raiz.innerHTML = `<div class="card-h"><h3>Objetivo 4 de la tesis: distribución histórica frente a la propuesta de la plataforma (hasta 3 temporadas)</h3></div>
      <p class="que-muestra"><b>Qué muestra:</b> con los riegos reales de hasta 3 temporadas (volumen, frecuencia y tiempos por sector) se reconstruye cómo se distribuyó el agua semana a semana. Luego la plataforma se ejecuta con la misma oferta y el mismo clima de cada temporada y se compara el déficit hídrico acumulado de ambas distribuciones, sector por sector y para toda la finca, con la prueba t de Student pareada de la tesis.</p>
      <h4>1. Riegos históricos</h4>
      <div class="row wrap" style="gap:8px"><button class="btn" id="h4-plantilla">${ico('bajar')} Descargar plantilla Excel</button><button class="btn" id="h4-ejemplo" title="Genera 3 temporadas de riegos sintéticos (casi uniformes en el tiempo) para probar la vista">Cargar ejemplo sintético de 3 temporadas</button>${regs.length ? `<button class="btn ghost" id="h4-borrar">Quitar todos</button>` : ''}</div>
      ${anios.length ? `<div class="tabla-wrap mt"><table class="tbl compacta h4-tabla"><thead><tr><th>Temporada</th><th>Registros</th><th>Sectores</th><th>Agua regada</th><th></th></tr></thead><tbody>${tabla}</tbody></table></div><details class="mt" id="h4-lista"><summary class="link">Ver, editar o eliminar los riegos (${regs.length})</summary><div class="tabla-wrap alto mt"><table class="tbl compacta"><thead><tr><th>Fecha</th><th>Sector</th><th>m³</th><th>Riegos (nº)</th><th>Horas por riego</th><th></th></tr></thead><tbody>${regs.slice().sort((a, b) => a.fecha < b.fecha ? -1 : 1).slice(0, 400).map(r => `<tr><td><input type="date" data-h4r="fecha" data-id="${esc(r.id)}" value="${esc(r.fecha)}"></td><td><select data-h4r="sectorId" data-id="${esc(r.id)}"><option value="">Toda la finca</option>${P.sectores.map(s => `<option value="${esc(s.id)}" ${s.id === r.sectorId ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></td><td><input type="number" min="0" step="any" data-h4r="m3" data-id="${esc(r.id)}" value="${isFinite(r.m3) ? +(+r.m3).toFixed(2) : ''}"></td><td><input type="number" min="0" step="1" data-h4r="riegos" data-id="${esc(r.id)}" value="${isFinite(r.riegos) ? r.riegos : ''}"></td><td><input type="number" min="0" step="any" data-h4r="horas" data-id="${esc(r.id)}" value="${isFinite(r.horas) ? r.horas : ''}"></td><td><button class="icon-btn" data-h4rdel="${esc(r.id)}" title="Eliminar este riego" aria-label="Eliminar el riego del ${esc(r.fecha)}">${ico('basura')}</button></td></tr>`).join('')}</tbody></table></div>${regs.length > 400 ? '<p class="muted small">Se muestran los primeros 400 (por fecha).</p>' : ''}</details>${regs.some(r => r.sintetico) ? '<p class="aviso small" role="note"><b>Ojo:</b> los registros cargados son un <b>ejemplo sintético</b> para probar la vista; no son datos reales de la finca.</p>' : ''}` : '<p class="muted small">Todavía no hay riegos históricos. Descarga la plantilla, llénala (volumen en m³, o riegos × horas por riego) y súbela; o ingresa los datos a mano.</p>'}
      <details class="mt"><summary class="link">Ingresar un riego a mano</summary><div class="h4-filtros">
        <label class="fld inline"><span>Sector</span><select id="h4-m-sec"><option value="">Toda la finca (por superficie)</option>${P.sectores.map(s => `<option value="${esc(s.id)}">${esc(s.nombre)}</option>`).join('')}</select></label>
        <label class="fld inline"><span>Fecha</span><input type="date" id="h4-m-f"></label><label class="fld inline"><span>Volumen (m³)</span><input type="number" min="0" step="any" id="h4-m-v" placeholder="O frecuencia × tiempo"></label>
        <label class="fld inline"><span>Riegos (nº)</span><input type="number" min="1" step="1" id="h4-m-n" placeholder="1"></label><label class="fld inline"><span>Horas por riego</span><input type="number" min="0" step="any" id="h4-m-h"></label><button class="btn" id="h4-m-ok">${ico('mas')} Agregar</button></div></details>
      <div id="h4-res" class="mt"></div>`;
    const salir = () => { A.cambio(); A.vistas.historico.salidas($('#view')); };
    $('#h4-plantilla', raiz).onclick = plantilla;
    $('#h4-ejemplo', raiz).onclick = () => { H.regs = H4.sintetico(P).map(r => Object.assign({ id: Math.random().toString(36).slice(2, 9), sintetico: true }, r)); salir(); toast('Cargadas 3 temporadas de riegos sintéticos (ejemplo)'); };
    const draw = () => A.vistas.historico.salidas($('#view'));
    const b = $('#h4-borrar', raiz); if (b) b.onclick = () => A.eliminar220({ texto: '¿Quitar todos los riegos históricos de las temporadas?', txt: 'Quitar', msg: 'Riegos históricos quitados', bit: 'Quitó todos los riegos históricos (Objetivo 4)', zona: 'historico', hacer: () => { H.regs = []; }, render: draw });
    $$('[data-h4-quitar]', raiz).forEach(x => x.onclick = () => { const y = +x.dataset.h4Quitar; A.eliminar220({ texto: `¿Quitar los riegos históricos de la temporada <b>${y}–${y + 1}</b>?`, txt: 'Quitar', msg: `Temporada ${y}–${y + 1} quitada`, bit: `Quitó los riegos históricos de la temporada ${y}–${y + 1}`, zona: 'historico', hacer: () => { H.regs = H.regs.filter(r => r.temp !== y); }, render: draw }); });
    $$('[data-h4r]', raiz).forEach(i => i.onchange = () => { const r = H.regs.find(q => q.id === i.dataset.id); if (!r) return; const k = i.dataset.h4r; if (k === 'fecha') { if (!i.value) { i.value = r.fecha; return; } r.fecha = i.value; r.temp = H4.temporadaDeFecha(r.fecha, P.finca.inicio); } else if (k === 'sectorId') r.sectorId = i.value || null; else { const v = E.num(i.value); r[k] = i.value === '' ? NaN : v; if (i.value !== '' && !(v >= 0)) { i.value = ''; r[k] = NaN; return toast('Escribe un número ≥ 0', 'error'); } } if (!H4.temporadasConDatos(P, H.regs).includes(r.temp)) { toast('Esa fecha cae fuera de las 3 temporadas más recientes: el riego no se usará', 'error'); } salir(); });
    $$('[data-h4rdel]', raiz).forEach(x => x.onclick = () => { const r = H.regs.find(q => q.id === x.dataset.h4rdel); if (!r) return; A.eliminar220({ texto: `¿Eliminar el riego histórico del <b>${esc(r.fecha)}</b>?`, msg: 'Riego histórico eliminado', bit: `Eliminó un riego histórico del ${r.fecha} (Objetivo 4)`, zona: 'historico', hacer: () => { H.regs = H.regs.filter(q => q !== r); }, render: draw }); });
    $('#h4-m-ok', raiz).onclick = () => {
      const sid = $('#h4-m-sec', raiz).value, f = $('#h4-m-f', raiz).value, v = E.num($('#h4-m-v', raiz).value), n = E.num($('#h4-m-n', raiz).value), h = E.num($('#h4-m-h', raiz).value);
      if (!f) return toast('Falta la fecha', 'error');
      const reg = { id: Math.random().toString(36).slice(2, 9), temp: H4.temporadaDeFecha(f, P.finca.inicio), fecha: f, sectorId: sid || null, m3: isFinite(v) ? v : NaN, riegos: isFinite(n) ? n : NaN, horas: isFinite(h) ? h : NaN };
      if (!isFinite(H4.volumenRegistro(reg, P.sectores.find(s => s.id === sid) || (isFinite(v) ? P.sectores[0] : null)))) return toast('Indica el volumen, o los riegos y las horas por riego de un sector', 'error');
      H.regs.push(reg); const ts = H4.temporadasConDatos(P, H.regs); if (!ts.includes(reg.temp)) { H.regs.pop(); return toast('Solo se admiten las 3 temporadas más recientes', 'error'); } salir(); toast('Riego agregado');
    };
    const res = $('#h4-res', raiz);
    if (!anios.length) { res.innerHTML = ''; return; }
    if (e.anio !== 'todas' && !anios.includes(+e.anio)) e.anio = 'todas';
    res.innerHTML = `<h4>2. Comparación</h4><div class="h4-filtros">
      <label class="fld inline"><span>Método de Kc</span><select id="h4-metodo">${Object.entries(NOM).map(([k, t]) => opt(k, t, metodoEf(H))).join('')}</select></label>
      <label class="fld inline"><span>Demanda de referencia del déficit</span><select id="h4-ref">${Object.entries(REF).map(([k, t]) => opt(k, t, H.cfg.ref)).join('')}</select></label>
      <label class="fld inline"><span>Distribución propuesta</span><select id="h4-prop">${Object.entries(H4.PROPUESTAS).map(([k, t]) => opt(k, t, H.cfg.propuesta)).join('')}</select></label>
      <label class="fld inline"><span>Temporada</span><select id="h4-anio">${opt('todas', 'Todas', e.anio)}${anios.map(y => opt(y, y + '–' + (y + 1), e.anio)).join('')}</select></label>
      <label class="fld inline"><span>Sector</span><select id="h4-sector">${opt('finca', 'Toda la finca', e.sector)}${P.sectores.map(s => opt(s.id, esc(s.nombre) + ' · ' + esc(s.variedad), e.sector)).join('')}</select></label>
      <label class="fld inline"><span>Unidad de los gráficos</span><select id="h4-unidad">${opt('mm', 'mm (lámina)', e.unidad)}${opt('m3', 'm³', e.unidad)}</select></label></div>
      <div id="h4-out"><p class="muted small">Calculando las temporadas…</p></div>`;
    const cambioCfg = (k, v) => { H.cfg[k] = v; if (k === 'metodo') H.cfg.metodoElegido = true; A.cambio(); pintar(el); };
    $('#h4-metodo', raiz).onchange = ev => cambioCfg('metodo', ev.target.value); $('#h4-ref', raiz).onchange = ev => cambioCfg('ref', ev.target.value); $('#h4-prop', raiz).onchange = ev => cambioCfg('propuesta', ev.target.value);
    $('#h4-anio', raiz).onchange = ev => { e.anio = ev.target.value; pintar(el); }; $('#h4-sector', raiz).onchange = ev => { e.sector = ev.target.value; pintar(el); }; $('#h4-unidad', raiz).onchange = ev => { e.unidad = ev.target.value; pintar(el); };
    const out = $('#h4-out', raiz), k = clave();
    const mostrar = c => {
      const temps = e.anio === 'todas' ? c.temps : c.temps.filter(r => r.anio === +e.anio), s = c.est;
      const prom = (f) => E.mean(temps.map(f)), sel = e.sector === 'finca' ? r => r.resumen.finca : r => r.resumen.sectores.find(q => q.id === e.sector);
      const nombre = e.sector === 'finca' ? 'toda la finca' : (P.sectores.find(x => x.id === e.sector) || {}).nombre;
      out.innerHTML = `<div class="kpis">
        <div class="kpi coral">${ico('demanda')}<div><small>Déficit acumulado histórico${temps.length > 1 ? ' (promedio)' : ''}</small><b>${f1(prom(r => sel(r).defHmm))} mm</b><span>${n0(prom(r => sel(r).defH))} m³ · ${esc(nombre || '')}</span></div></div>
        <div class="kpi verde">${ico('ok')}<div><small>Déficit con la plataforma${temps.length > 1 ? ' (promedio)' : ''}</small><b>${f1(prom(r => sel(r).defPmm))} mm</b><span>${n0(prom(r => sel(r).defP))} m³ · ${esc(H4.PROPUESTAS[H.cfg.propuesta])}</span></div></div>
        <div class="kpi agua">${ico('balance')}<div><small>Reducción del déficit al final de la temporada</small><b>${f1(prom(r => sel(r).redPct))} %</b><span>${f1(prom(r => sel(r).redMm))} mm · ${n0(prom(r => sel(r).red))} m³</span></div></div>
        <div class="kpi lila">${ico('sectores')}<div><small>Prueba t pareada (semanas)${temps.length === 1 ? '' : ', todas las temporadas'}</small><b>p ${pTxt(e.sector === 'finca' ? s.finca.t : (s.porSector.find(q => q.id === e.sector) || {}).t)}</b><span>${(e.sector === 'finca' ? s.finca.t : (s.porSector.find(q => q.id === e.sector) || {}).t || {}).p < 0.05 ? 'diferencia significativa (p < 0,05)' : 'sin diferencia significativa'} · n = ${e.sector === 'finca' ? s.finca.n : (s.porSector.find(q => q.id === e.sector) || {}).n}</span></div></div></div>
        ${c.temps.some(r => r.extra && r.extra.heuristica) ? '<p class="aviso small" role="note"><b>Aviso:</b> en alguna temporada el solver de programación lineal devolvió la mejor solución encontrada (heurística).</p>' : ''}
        <h4>Resumen por temporada (toda la finca)</h4><div class="tabla-wrap"><table class="tbl compacta h4-tabla"><thead><tr><th>Temporada</th><th>Demanda m³</th><th>Regado hist. m³</th><th>Propuesto m³</th><th>Déficit hist. mm</th><th>Déficit propuesto mm</th><th>Reducción mm</th><th>Reducción m³</th><th>Reducción %</th><th>t</th><th>p</th><th>d</th></tr></thead><tbody>
          ${c.temps.map(r => { const f = r.resumen.finca; return `<tr class="${temps.includes(r) ? 'sel' : ''}"><td><b>${r.anio}–${r.anio + 1}</b></td><td class="num">${n0(f.dem)}</td><td class="num">${n0(f.hist)}</td><td class="num">${n0(f.prop)}</td><td class="num">${f1(f.defHmm)}</td><td class="num">${f1(f.defPmm)}</td><td class="num"><b>${f1(f.redMm)}</b></td><td class="num">${n0(f.red)}</td><td class="num"><b class="${f.redPct > 0 ? 'verde-t' : 'mal-t'}">${f1(f.redPct)} %</b></td><td class="num">${f.t ? n0(f.t.t, 2) : '–'}</td><td class="num">${pTxt(f.t)}</td><td class="num">${dTxt(f.t)}</td></tr>`; }).join('')}
          <tr><td><b>Promedio</b></td><td class="num">${n0(E.mean(c.temps.map(r => r.resumen.finca.dem)))}</td><td class="num">${n0(E.mean(c.temps.map(r => r.resumen.finca.hist)))}</td><td class="num">${n0(E.mean(c.temps.map(r => r.resumen.finca.prop)))}</td><td class="num">${f1(E.mean(c.temps.map(r => r.resumen.finca.defHmm)))}</td><td class="num">${f1(E.mean(c.temps.map(r => r.resumen.finca.defPmm)))}</td><td class="num"><b>${f1(E.mean(c.temps.map(r => r.resumen.finca.redMm)))}</b></td><td class="num">${n0(E.mean(c.temps.map(r => r.resumen.finca.red)))}</td><td class="num"><b>${f1(s.finca.redPctMedia)} %</b> ± ${f1(s.finca.redPctSd)}</td><td class="num">${s.finca.t ? n0(s.finca.t.t, 2) : '–'}</td><td class="num">${pTxt(s.finca.t)}</td><td class="num">${dTxt(s.finca.t)}</td></tr></tbody></table></div>
        <h4>Pérdida estimada de rendimiento (FAO-33, informativa)</h4>
        <div class="tabla-wrap"><table class="tbl compacta h4-tabla"><thead><tr><th>Temporada</th><th>Con lo regado: % · kg · CLP</th><th>Con lo propuesto: % · kg · CLP</th><th>Diferencia %</th></tr></thead><tbody>
          ${c.temps.map(r => { const a = r.extra.perdidaH, b = r.extra.perdidaP, m = q => `${n0(q.pct, 1)} % · ${isFinite(q.kg) ? n0(q.kg) + ' kg' : '–'} · ${isFinite(q.clp) ? '$' + n0(q.clp) : '–'}`; return `<tr><td><b>${r.anio}–${r.anio + 1}</b></td><td class="num">${m(a)}</td><td class="num">${m(b)}</td><td class="num"><b class="${a.pct - b.pct > 0 ? 'verde-t' : 'mal-t'}">${a.pct - b.pct > 0 ? '−' : '+'}${n0(Math.abs(a.pct - b.pct), 1)} puntos</b></td></tr>`; }).join('')}</tbody></table></div>
        <p class="muted small">Pérdida de rendimiento por estrés hídrico según FAO-33 por etapas (Ky), respecto de regar al 100 % de la ETc; % ponderado por superficie. La programación lineal minimiza esta pérdida (el déficit en mm es el indicador de la tesis y puede subir donde el agua rinde menos).</p>
        <div class="row wrap"><button class="btn" id="h4-xls">${ico('bajar')} Exportar tabla resumen y series a Excel</button><button class="btn" id="h4-r" title="CSV con temporada, sector, semana, déficit histórico y déficit propuesto (mm) para repetir la prueba t pareada en R">${ico('bajar')} Exportar pares para R</button></div>
        <h4>Curvas semanales: oferta, demanda, histórico y propuesto</h4>${temps.map((r, i) => bloqueGraficos(r, e, i)).join('')}
        <h4>Déficit y reducción por sector y temporada</h4>${temps.map(r => `<details ${temps.length === 1 ? 'open' : ''}><summary class="link">Temporada ${r.anio}–${r.anio + 1}</summary>${tablaTemporada(r)}</details>`).join('')}
        <h4>Estadística de la tesis (semana a semana, todas las temporadas)</h4>
        <p class="small">Prueba t de Student pareada sobre el déficit semanal (mm) histórico frente al propuesto, con la misma oferta y clima; se rechaza la hipótesis nula si p &lt; 0,05. Finca: n = ${s.finca.n} semanas, <b>t = ${s.finca.t ? n0(s.finca.t.t, 2) : '–'}</b>, gl = ${s.finca.t ? s.finca.t.gl : '–'}, <b>p = ${pTxt(s.finca.t)}</b>${s.finca.t && s.finca.t.p < 0.05 ? ' (diferencia significativa)' : ''}. Todas las semanas de todos los sectores juntas: n = ${s.sectoresSemanas.n}, p = ${pTxt(s.sectoresSemanas.t)}. <b>Tamaño del efecto (d de Cohen para datos pareados) en la finca: d = ${dTxt(s.finca.t)}</b>${dEtiq(s.finca.t) ? ' (' + dEtiq(s.finca.t) + ')' : ''}; por sector, en la tabla.</p>
        <p class="aviso small" role="note"><b>Ojo:</b> las semanas consecutivas de un sector no son independientes (el déficit se arrastra de una semana a otra), por eso los p muy pequeños son optimistas; el tamaño del efecto y la prueba sector por sector ayudan a juzgar si la diferencia es relevante. Para repetir la prueba en R, descarga los pares y usa <a href="plantillas/prueba_t_pareada.R" download>plantillas/prueba_t_pareada.R</a>.</p>
        <div class="tabla-wrap"><table class="tbl compacta h4-tabla"><thead><tr><th>Sector</th><th>n</th><th>Déficit semanal histórico mm (media ± DE)</th><th>Déficit semanal propuesto mm (media ± DE)</th><th>Reducción % (media ± DE entre temporadas)</th><th>t</th><th>p</th><th>d de Cohen</th></tr></thead><tbody>
          ${s.porSector.concat([Object.assign({ nombre: 'Finca' }, s.finca)]).map(q => `<tr class="${q.nombre === 'Finca' ? 'sel' : ''}"><td><b>${esc(q.nombre)}</b></td><td class="num">${q.n}</td><td class="num">${n0(q.mediaH, 2)} ± ${n0(q.sdH, 2)}</td><td class="num">${n0(q.mediaP, 2)} ± ${n0(q.sdP, 2)}</td><td class="num">${f1(q.redPctMedia)} ± ${f1(q.redPctSd)}</td><td class="num">${q.t ? n0(q.t.t, 2) : '–'}</td><td class="num">${pTxt(q.t)}</td><td class="num">${dTxt(q.t)}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted small">El déficit de cada semana es máx(0, demanda − agua aplicada); la oferta de cada temporada usa los registros reales de «Agua disponible» donde existen y, si no, los derechos × prorrata configurados. La oferta por sector es la del predio repartida por superficie.</p>`;
      pintarGraficos(out, temps, e); const x = $('#h4-xls', out); if (x) x.onclick = () => exportar(c); const xr = $('#h4-r', out); if (xr) xr.onclick = () => IO.download('pares_prueba_t_' + (A.P.finca.nombre || 'finca').replace(/\W+/g, '_') + '.csv', H4.paresCSV(c.temps), 'text/csv;charset=utf-8');
    };
    if (A.temp.h4cache && A.temp.h4cache.k === k) { mostrar(A.temp.h4cache.c); return; }
    setTimeout(() => { if (!document.body.contains(out)) return; try { const c = calcularTodo(); A.temp.h4cache = { k, c }; mostrar(c); } catch (err) { console.error('h4', err); out.innerHTML = `<p class="aviso small" role="alert"><b>Aviso:</b> no se pudo calcular la comparación (${esc(err.message)}).</p>`; } }, 30);
  }

  const v = A.vistas.historico;
  if (v && !v._v219) {
    v._v219 = true; const r0 = v.render, s0 = v.salidas;
    v.render = function (el) { r0.apply(this, arguments); try { el.insertAdjacentHTML('beforeend', '<section class="card" id="h4-sec"></section>'); pintar(el); } catch (e) { console.error('v219 historico', e); } };
    v.salidas = function (el) { s0.apply(this, arguments); try { if ($('#h4-sec', el || $('#view'))) pintar(el || $('#view')); } catch (e) { console.error('v219 historico', e); } };
  }
  A.hist4UI = { pintar, aplicarTabla, calcularTodo, plantilla, importar };
})(window);
