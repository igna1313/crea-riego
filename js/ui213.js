/* Water Budget · v2.13 · Secciones nuevas (se AGREGAN a las vistas existentes; no se quita nada)
   · Clima y ETo: origen exacto de cada dato y hora de medición
   · Demanda y Kc: métodos de demanda hídrica (un detalle por método) y «Si el agua no alcanza»
   · Agua disponible: balance de la oferta neta según la tesis */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, C = root.Charts;
  const { $, $$, esc, n0, hm, ico, toast, card, COL } = A;
  const fd = f => f ? f.slice(8, 10) + '-' + f.slice(5, 7) + '-' + f.slice(0, 4) : '–';
  const num = v => E.num(v);
  const hoyIso = () => new Date().toISOString().slice(0, 10);
  const info = (queMuestra, extra) => `<p class="que-muestra"><b>Qué muestra:</b> ${queMuestra}${extra ? ' ' + extra : ''}</p>`;
  const tabs = (nombre, actual, lista) => `<div class="seg sm" data-tabs="${nombre}">${lista.map(([k, t]) => `<label class="${k === actual ? 'on' : ''}"><input type="radio" name="${nombre}" value="${k}" ${k === actual ? 'checked' : ''}>${t}</label>`).join('')}</div>`;
  const motor = () => S.paraMotor(A.P);
  const metodosCache = () => { const R = A.R; if (!R) return null; if (!R._m213) R._m213 = E.demandaMetodos(motor(), R.clima, 'completo'); return R._m213; };
  const refrescar = nombre => { const v = A.vistas[A.vista]; if (v && v.salidas) v.salidas($('#view')); };

  /* ====================================================================
     1) CLIMA · origen exacto de cada dato
     ==================================================================== */
  const FICHA = cod => `https://www.ceazamet.cl/index.php?pag=mod_estacion&e_cod=${encodeURIComponent(cod)}&p_cod=ceazamet`;
  const VARS = [
    ['ta', 'Temperatura del aire', 'tmin · tmed · tmax', 'Mín, promedio y máx. de las lecturas del día (se descarta el día con < 70 % de datos)'],
    ['hr', 'Humedad relativa', 'hr', 'Promedio del día (≥ 70 % de datos)'],
    ['vv', 'Velocidad del viento', 'u2', 'Promedio del día; si el sensor no está a 2 m se lleva a 2 m con el perfil logarítmico (FAO-56)'],
    ['rs', 'Radiación solar', 'rs', 'W/m² promedio del día × 0,0864 = MJ/m²·día'],
    ['pp', 'Precipitación', 'pp', 'TOTAL del día: CEAZA-Met entrega la lluvia como acumulado por intervalo (min = prom = max = total); se verificó contra la suma de las 24 horas'],
    ['eto', 'Evapotranspiración (ETo)', 'eto', 'ETo diaria calculada por la estación (Penman-Monteith); la plataforma la usa tal cual cuando existe']
  ];
  function origenClima(el) {
    const P = A.P, box = $('#v213-clima', el); if (!box) return;
    const cod = P.clima.estacionAuto;
    const nota = `<details class="mt"><summary class="link">Hora local de Chile y el «día» de cada dato</summary>
      <p class="small">CEAZA-Met entrega las fechas en <b>UTC-4 fijo</b> (gmt-4) y el «día» de cada dato va de 00:00 a 23:59 en ese huso. Chile continental usa UTC-4 en invierno (abril–septiembre) y UTC-3 en verano (septiembre–abril): en invierno el día de la API coincide con el día local; en verano el día de la API equivale a 01:00–00:59 hora local, es decir <b>corrido 1 hora</b>.
      Efecto: una lluvia que cae entre 00:00 y 01:00 de verano se asigna al día anterior; el desfase máximo es la lluvia de esa hora (en la práctica, nulo para la ETo y los grados-día, que son totales de 24 h). Las lluvias de invierno, que son las que importan, no se ven afectadas. No se corrigió para no mezclar días con las fichas de CEAZA-Met, que usan el mismo huso, y así tus datos se pueden contrastar uno a uno.</p></details>`;
    if (!cod) { box.innerHTML = card(`${ico('clima')} Fuente exacta de los datos`, `${info('de dónde viene cada dato de clima que usa la plataforma, para que puedas contrastarlo con la fuente.')}<p class="small">Clima cargado desde: <b>${esc(P.clima.fuente || 'sin fuente declarada')}</b>. No hay una estación de CEAZA-Met conectada; si conectas una (cuadro de arriba), aquí verás el código de estación, el código de cada sensor y el enlace a su ficha.</p>${nota}`); return; }
    box.innerHTML = card(`${ico('clima')} Fuente exacta de los datos`, `${info('red, estación y sensor de donde sale cada dato de clima, con el enlace a la ficha para contrastarlo.')}<p class="muted small">Cargando…</p>`);
    Promise.all([fetch('data/clima/' + encodeURIComponent(cod) + '.json').then(r => r.ok ? r.json() : null).catch(() => null), fetch('data/clima/estaciones.json').then(r => r.ok ? r.json() : null).catch(() => null)]).then(([doc, idx]) => {
      const est = idx && (idx.estaciones || []).find(e => e.cod === cod), sens = (doc && doc.sensores) || {};
      const red = /^INIA/i.test(cod) ? 'red INIA de Agrometeorología, publicada por CEAZA-Met' : 'CEAZA-Met';
      box.innerHTML = card(`${ico('clima')} Fuente exacta de los datos`, `${info('red, estación y sensor de donde sale cada dato de clima, con el enlace a la ficha para contrastarlo.')}
        <div class="tabla-wrap"><table class="tbl compacta"><tbody>
          <tr><td>Red</td><td><b>${esc(red)}</b></td></tr>
          <tr><td>Estación</td><td><b>${esc((est && est.nombre) || (doc && doc.nombre) || cod)}</b> · código <code>${esc(cod)}</code>${est && est.alt != null ? ` · ${n0(est.alt)} m s. n. m.` : ''}</td></tr>
          <tr><td>Ficha de la estación</td><td><a href="${FICHA(cod)}" target="_blank" rel="noopener">${FICHA(cod).replace('https://', '')}</a></td></tr>
          <tr><td>Archivo en la plataforma</td><td><a href="data/clima/${encodeURIComponent(cod)}.json" target="_blank" rel="noopener">data/clima/${esc(cod)}.json</a> · actualizado ${esc(((doc && doc.actualizado) || (idx && idx.actualizado) || '').replace('T', ' ').replace('Z', ' UTC'))}</td></tr>
          <tr><td>Servicio consultado</td><td><code>www.ceazamet.cl/ws/pop_ws.php</code> (GetSerieSensor, intervalo «dia», huso UTC-4)</td></tr></tbody></table></div>
        <div class="tabla-wrap mt"><table class="tbl compacta"><thead><tr><th>Dato en la plataforma</th><th>Sensor CEAZA-Met</th><th>Código de sensor</th><th>Unidad · altura</th><th>Cómo se llega al valor diario</th></tr></thead><tbody>
        ${VARS.map(([k, nom, col, como]) => { const s = sens[k]; return `<tr><td><b>${col}</b></td><td>${nom}</td><td>${s ? `<code>${esc(s.s_cod)}</code>` : '<span class="muted">Se registra en la próxima actualización diaria</span>'}</td><td>${s ? esc((s.unidad || '') + ' · ' + (s.altura != null ? s.altura + ' m' : '')) : '–'}</td><td class="small">${como}</td></tr>`; }).join('')}
        </tbody></table></div>${nota}`);
    });
  }

  /* ====================================================================
     2) DEMANDA · Métodos de demanda hídrica
     ==================================================================== */
  const M = () => (A.temp.m213 = A.temp.m213 || { tab: 'tabla' });
  function secActual() { const P = A.P, m = M(); let s = P.sectores.find(x => x.id === m.sec) || P.sectores.find(x => x.id === A.temp.demSel) || P.sectores[0]; m.sec = s && s.id; return s; }
  const filaDem = (D, s) => D.sectores.find(x => x.id === s.id);
  const etapaDeFecha = (ds, f) => { const d = ds.dias.find(x => x.fecha === f); return d ? d.etapaFeno : ''; };

  function tabTabulado(s, ctx) {
    const P = A.P, d = P.demanda, ds = filaDem(ctx.Dm.find(m => m.m === 'tabla').D, s), hoy = hoyIso();
    const dia = ds.dias.filter(x => x.fecha <= hoy).pop() || ds.dias[0], bro = ds.dias.find(x => x.etapaFeno !== 'Dormancia');
    const fen = d.fenologia[s.variedad] || d.fenologia._todas || {}, modoGdd = (d.fenoModo || 'gdd') === 'gdd';
    const pts = d.kcTabla.slice().sort((a, b) => a[0] - b[0]);
    const kcV = dia.kcTab;
    return `${info('de dónde sale el Kc del método Tabulado: se lee de la curva Kc vs grados-día acumulados desde la brotación (Fidelibus et al., 2022, Anexo 2) según los GDD que lleva el sector hoy.')}
      <div class="formula-box"><b>Ecuación:</b> <code>ETc = ETo × Kc</code> con <code>Kc = f(GDD desde brotación)</code> (interpolación lineal de la tabla). GDD base ${n0(d.gdd.tb, 1)} °C, método «${esc(E.GDD_METODOS[d.gdd.metodo] || d.gdd.metodo)}».</div>
      <div class="grid2"><div>
        <h4>Datos de entrada</h4>
        <table class="tbl compacta"><tbody>
          <tr><td>Variedad del sector</td><td><b>${esc(s.variedad)}</b></td></tr>
          <tr><td>Fecha de brotación observada (${esc(s.variedad)})</td><td><input type="date" id="m213-obs" value="${esc(fen.brotObs || '')}"> <small class="muted">Si la ingresas, manda sobre el cálculo en todas las vistas</small></td></tr>
          <tr><td>Fecha de brotación prevista (${esc(s.variedad)})</td><td><input type="date" id="m213-bro" value="${fen.brotacion ? S.fechaEnTemporada(fen.brotacion, P.finca.inicio) : ''}" ${!fen.brotacion ? '' : ''}> <small class="muted">Solo se usa en «Fechas por variedad»</small></td></tr>
          <tr><td>Brotación efectiva en el cálculo</td><td><b>${bro ? fd(bro.fecha) : 'aún no ocurre'}</b> <small class="muted">${modoGdd ? (ds.feno ? esc(ds.feno.nota) : '') : 'por la fecha de la variedad'}</small></td></tr>
          <tr><td>Hoy (${fd(dia.fecha)})</td><td>GDD desde brotación: <b>${n0(dia.gddBrot)}</b> · etapa: <b>${esc(dia.etapaFeno)}</b></td></tr>
          <tr><td>Kc vigente</td><td><b>${n0(kcV, 2)}</b> → ETc = ${n0(dia.eto, 2)} × ${n0(kcV, 2)} = <b>${n0(dia.eto * kcV, 2)} mm/día</b></td></tr></tbody></table>
        ${modoGdd ? `<p class="muted small">Las etapas se calculan por grados-día desde la brotación (observada, o frío + forzamiento, o 80 GDD desde el inicio). La fecha «prevista» solo cuenta si pasas a fechas por variedad. <button class="btn sm" id="m213-usar-fechas">Usar fechas por variedad</button></p>` : `<p class="muted small">Etapas por «Fechas por variedad»: los GDD parten de la fecha de brotación de la variedad.</p>`}
        <h4>Tabla Kc vs GDD (editable en «Curva Kc vs grados-día», abajo)</h4>
        <div class="tabla-wrap alto-s"><table class="tbl compacta"><thead><tr><th>GDD desde brotación</th><th>Kc</th></tr></thead><tbody>${pts.map((p, i) => { const sig = pts[i + 1], act = dia.gddBrot >= p[0] && (!sig || dia.gddBrot < sig[0]); return `<tr class="${act ? 'sel' : ''}"><td>${n0(p[0])}</td><td>${n0(p[1], 2)}${act ? ' ◀ tramo actual' : ''}</td></tr>`; }).join('')}</tbody></table></div>
      </div><div><h4>Resultado en la temporada</h4><div id="m213-ch-tab"></div></div></div>
      <p class="muted small"><b>Qué falta:</b> nada, este método siempre tiene datos (usa solo clima y la curva). ${ctx.climaReal ? '' : 'Ojo: hay días sin clima real y se usa el promedio histórico.'}</p>`;
  }
  function tabIAF(s, ctx) {
    const P = A.P, d = P.demanda, dem = filaDem(ctx.Dm.find(m => m.m === 'iaf').D, s), hist = E.iafHistorial(s, d), fuente = ctx.Dm.find(m => m.m === 'iaf').sectores[s.id];
    const marco = E.marcoSector(s), hoy = hoyIso(), uso = E.iafEnFecha(s, d, hoy, (dem.dias.filter(x => x.fecha <= hoy).pop() || dem.dias[0]).etapaFeno);
    const etapas = ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'].map(et => { const ds = dem.dias.filter(x => x.etapaFeno === et); const m = hist.filter(h => ds.length && h.fecha >= ds[0].fecha && h.fecha <= ds[ds.length - 1].fecha); return `<tr><td>${et}</td><td>${ds.length ? fd(ds[0].fecha) + ' → ' + fd(ds[ds.length - 1].fecha) : '–'}</td><td>${m.length ? m.map(x => fd(x.fecha)).join(', ') : '<span class="muted">Sin medición</span>'}</td><td>${n0((s.lbpEtapa || {})[et])}</td></tr>`; });
    const celdas = Array.from({ length: 4 }, (_, p) => `<div class="iaf-pl"><b>Planta ${p + 1}</b>${Array.from({ length: 5 }, (_, b) => `<input type="number" step="any" min="0" data-pl="${p}" data-br="${b}" placeholder="Brote ${b + 1}">`).join('')}</div>`).join('');
    return `${info('cómo se llega al Kc por IAF: tú mides el largo de brote primario en terreno, y de ahí salen el área foliar (Costanza), el IAF y el Kc (Munitz).')}
      <div class="formula-box"><b>Ecuaciones:</b> ${E.costanzaDe && E.costanzaDe(d, s.variedad).propia ? `<code>AF brote (cm²)</code> según el largo de brote con la ecuación propia de ${esc(s.variedad)} (Viñedos Emiliana Limarí)` : `<code>AF brote (cm²) = ${n0(d.costanza.a, 3)}·LBP ${d.costanza.b < 0 ? '−' : '+'} ${n0(Math.abs(d.costanza.b), 2)}</code> (Costanza et al., 2004)`} → <code>AF planta = AF brote × brotes por planta</code> → <code>IAF = AF planta / ${n0(marco, 2)} m²</code> (marco ${n0(+s.entreHilera || 2.2, 1)} × ${n0(+s.sobreHilera || 0.8, 1)} m) → <code>Kc = ${n0(d.munitz.a, 3)}·IAF + ${n0(d.munitz.b, 3)}</code> (Munitz et al., 2019).</div>
      <div class="grid2"><div>
        <h4>¿En qué etapas se mide?</h4><p class="small">Una vez por etapa fenológica, desde que hay brotes (brotación) hasta madurez. 4 plantas representativas del cluster de mayor superficie × 5 brotes primarios cada una.</p>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Etapa</th><th>Fechas en este sector</th><th>Medición cargada</th><th>LBP de planilla (cm)</th></tr></thead><tbody>${etapas.join('')}</tbody></table></div>
        <h4>Ingresar una medición</h4>
        <div class="row wrap"><label class="fld inline"><span>Fecha</span><input type="date" id="m213-iaf-f" value="${hoy}"></label><label class="fld inline"><span>Brotes por planta</span><input type="number" id="m213-iaf-b" step="1" min="1" value="${+s.brotesPlanta || 14}"></label><label class="fld inline"><span>Marco (m²)</span><input value="${n0(marco, 2)}" disabled></label></div>
        <p class="muted small">Largo del brote primario en cm (usa coma o punto decimal).</p>
        <div class="iaf-pls">${celdas}</div>
        <div id="m213-iaf-prev" class="aviso agua small"></div>
        <div class="row"><button class="btn primary" id="m213-iaf-ok">${ico('mas')} Guardar medición</button></div>
      </div><div>
        <h4>Historial de mediciones y cálculo</h4>
        ${hist.length ? `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Fecha</th><th>Etapa</th><th>Brotes</th><th>LBP medio (cm)</th><th>AF brote (cm²)</th><th>AF planta (m²)</th><th>IAF</th><th>Kc</th><th></th></tr></thead><tbody>${hist.map(h => `<tr><td>${fd(h.fecha)}</td><td>${esc(etapaDeFecha(dem, h.fecha) || '–')}</td><td>${h.n}</td><td>${n0(h.lbp, 1)}</td><td>${n0(h.afBrote)}</td><td>${n0(h.afPlanta, 2)}</td><td><b>${n0(h.iaf, 2)}</b></td><td><b>${n0(h.kc, 2)}</b></td><td><span class="ed-acc"><button class="icon-btn" data-m213-ed="${h.i}" title="Editar esta medición" aria-label="Editar la medición del ${fd(h.fecha)}">${ico('editar')}</button><button class="icon-btn" data-m213-del="${h.i}" title="Quitar" aria-label="Quitar la medición del ${fd(h.fecha)}">${ico('basura')}</button></span></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Todavía no hay mediciones con fecha para este sector.</p>'}
        <h4>Entre fechas y fuera de ellas</h4>
        <ul class="small"><li><b>Entre dos mediciones:</b> el IAF se interpola linealmente día a día.</li><li><b>Después de la última:</b> se mantiene el IAF de la última medición.</li><li><b>Antes de la primera:</b> se usa el largo de brote de la etapa (planilla, tabla de la izquierda) y, si no existe, el Kc tabulado.</li></ul>
        <p class="small">Hoy (${fd(hoy)}): <b>${esc(uso.fuente)}</b>${esc('') }${esLaFinita(uso.kc) ? ` → IAF ${n0(uso.iaf, 2)}, Kc ${n0(uso.kc, 2)}` : ''}.</p>
        <div id="m213-ch-iaf"></div>
      </div></div>
      <p class="${fuente && fuente.ok ? 'muted' : 'aviso sol'} small"><b>Qué falta:</b> ${hist.length ? 'nada: hay ' + hist.length + ' medición(es). Mide una vez por etapa para que el Kc siga al cultivo.' : 'sin mediciones el sector usa el largo de brote de la planilla por etapa (' + esc(fuente ? fuente.origen : '') + '); ingresa tus mediciones arriba.'}</p>`;
  }
  const esLaFinita = v => typeof v === 'number' && isFinite(v);
  function tabNDVI(s, ctx) {
    const P = A.P, d = P.demanda, esc_ = !!d.ndviEscalon, reg = (P.ndvi.porSector || {})[s.id], imgs = E.ndviImagenes(reg), usadas = imgs.filter(i => i.usada);
    const meth = ctx.Dm.find(m => m.m === 'ndvi'), dem = filaDem(meth.D, s), sem = E.ndviSemanal(imgs, ctx.R.semanas, esc_, d), inter = E.ndviIntervalos(imgs, esc_, P.finca.inicio, P.finca.fin);
    return `${info('qué imágenes Sentinel-2 se usan, qué período de tiempo representa cada valor de NDVI y cómo se pasa a Kc semana a semana (Al-Bakri et al., 2022).')}
      <div class="formula-box"><b>Ecuación:</b> <code>Kc = ${n0(d.ndviKc.a, 3)}·NDVI ${d.ndviKc.b < 0 ? '−' : '+'} ${n0(Math.abs(d.ndviKc.b), 3)}</code>, con el NDVI del grupo de mayor superficie del sector (cluster dominante) en cada imagen sin nubes. Entre imágenes: <b>${esc_ ? 'se mantiene el último valor disponible (como la planilla)' : 'se interpola linealmente día a día'}</b> (se cambia en «Parámetros del cálculo → NDVI entre fechas»). Antes de la primera imagen y después de la última se mantiene ese valor.</div>
      <h4>Imágenes Sentinel-2 del sector (${usadas.length} usadas de ${imgs.length})</h4>
      ${imgs.length ? `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Fecha de la imagen</th><th>Nubes en el sector</th><th>NDVI dominante</th><th>Kc (Al-Bakri)</th><th>Se usa</th><th>Intervalo que representa</th></tr></thead><tbody>${inter.map(x => `<tr class="${x.usada ? '' : 'apagada'}"><td>${fd(x.fecha)}</td><td>${x.nubesPct == null ? '–' : n0(x.nubesPct, 0) + ' %'}</td><td>${x.ndvi == null ? '–' : n0(x.ndvi, 3)}</td><td>${x.ndvi == null ? '–' : n0(E.kcNDVI(x.ndvi, d.ndviKc), 2)}</td><td>${x.usada ? '<span class="chip verde sm">Sí</span>' : '<span class="chip coral sm">No</span>'}</td><td class="small">${x.usada ? `${fd(x.desde)} → ${fd(x.hasta)} <span class="muted">(${x.dias} días; ${esc_ ? 'valor constante' : 'vértice de la recta'})</span>` : esc(x.texto)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="grid2"><div><h4>Valor semanal</h4><div class="tabla-wrap alto-s"><table class="tbl compacta"><thead><tr><th>Semana</th><th>NDVI</th><th>Kc</th><th>Origen</th></tr></thead><tbody>${sem.map(w => `<tr><td>${ctx.R.semanas[w.i].label} · ${E.fmtCorta(w.inicio)}</td><td>${esLaFinita(w.ndvi) ? n0(w.ndvi, 3) : '–'}</td><td><b>${esLaFinita(w.kc) ? n0(w.kc, 2) : '–'}</b></td><td class="small">${esc(w.origen)}</td></tr>`).join('')}</tbody></table></div></div>
      <div><h4>Kc semanal del sector: NDVI frente a tabulado</h4><div id="m213-ch-ndvi"></div></div></div>
      <p class="${usadas.length ? 'muted' : 'aviso sol'} small"><b>Qué falta:</b> ${usadas.length ? (usadas.length < 3 ? 'solo ' + usadas.length + ' imagen(es) usable(s): con pocas fechas el Kc casi no sigue al cultivo; baja el límite de nubes en Satélite o espera nuevas imágenes.' : 'nada. Más imágenes sin nubes mejoran el seguimiento semanal.') : 'no hay imágenes Sentinel-2 usables en este sector: el motor usa el Kc tabulado. Descárgalas en Mapa del campo → Satélite e índices.'}</p>`;
  }
  function tabFI(s, ctx) {
    const P = A.P, d = P.demanda, meth = ctx.Dm.find(m => m.m === 'fi'), dem = filaDem(meth.D, s), son = (P.sondas || []).find(x => x.sectorId === s.id);
    const meses = A.mesesTemp(), fiEt = ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'];
    const an = son && A.sonda213 ? A.sonda213.analisis(son) : null;
    const fuenteSem = ctx.R.semanas.map((w, i) => ({ w, s: dem.semanas[i] }));
    return `${info('de qué sonda y de qué período sale el factor de irrigación (Kcs) del sector, y qué valor se usa cada semana.')}
      <div class="formula-box"><b>Ecuaciones:</b> balance <code>ETc = R + Pef − Pprof − ΔS</code> (Ec. 9; Ac = 0 y Es = 0) → <code>Kcs = FI = ETc / ETo</code> (Ec. 11). Con la sonda: R = riego, Pef = lluvia efectiva, Pprof = percolación (agua sobre el NLL), ΔS = cambio del agua del perfil en la semana. Para el motor se usa el FI <b>mensual</b> (mediana de los días válidos); el detalle semanal sirve para revisarlo.</div>
      <div class="grid2"><div>
        <h4>Dónde aplica</h4><p class="small">En todas las etapas con la planta activa (de brotación a madurez; en dormancia se usa el Kc de reposo). Mes a mes se usa el FI de la sonda; si un mes no tiene FI, se usa el <b>FI por etapa</b> de la planilla (provisorio).</p>
        <table class="tbl compacta"><tbody><tr><td>Sonda y sector</td><td>${son ? `<b>${esc(son.nombre)}</b> en ${esc(s.nombre)}` : '<span class="muted">El sector no tiene sonda asignada</span>'}</td></tr>
        <tr><td>Período del balance</td><td>${son && son.desde ? fd(son.desde) + ' → ' + fd(son.hasta) + ' · ' + n0(son.nLecturas) + ' lecturas' : '–'}</td></tr>
        <tr><td>Origen del FI</td><td>${esc(meth.sectores[s.id].origen)}${s.fiMensualManual ? ' (ingresado a mano)' : ''}</td></tr></tbody></table>
        <h4>FI por mes</h4><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Mes</th>${meses.map(m => `<th>${E.MESES[m]}</th>`).join('')}</tr></thead><tbody>
          <tr><td>FI de la sonda (secado)</td>${meses.map(m => `<td>${son && son.fiCalculado && son.fiCalculado[m] != null ? n0(son.fiCalculado[m], 2) : '–'}</td>`).join('')}</tr>
          <tr><td>FI por balance semanal (mediana)</td>${meses.map(m => `<td>${an && an.kcsMes[m] != null ? n0(an.kcsMes[m], 2) : '–'}</td>`).join('')}</tr>
          <tr><td>FI usado por el motor</td>${meses.map(m => `<td><b>${s.fiMensual && +s.fiMensual[m] > 0 ? n0(s.fiMensual[m], 2) : '–'}</b></td>`).join('')}</tr>
          <tr><td>FI por etapa (respaldo)</td>${meses.map(() => '<td></td>').join('')}</tr></tbody></table></div>
        <p class="small muted">FI por etapa (respaldo): ${fiEt.map(f => f + ' ' + n0((d.fiEtapa || {})[f], 2)).join(' · ')}.</p>
        ${an && an.kcsMes && Object.keys(an.kcsMes).length ? `<button class="btn sm" id="m213-fi-aplicar">Usar el FI por balance semanal como FI del sector</button> <small class="muted">Escribe la mediana mensual en «ajuste manual» de la sonda</small>` : ''}
      </div><div><h4>Valor de cada semana en la temporada</h4><div class="tabla-wrap alto-s"><table class="tbl compacta"><thead><tr><th>Semana</th><th>Kc usado</th><th>Fuente</th></tr></thead><tbody>${fuenteSem.map(({ w, s: x }) => `<tr><td>${w.label} · ${E.fmtCorta(w.inicio)}</td><td><b>${n0(x.kc, 2)}</b></td><td class="small">${esc({ tabla: 'Tabla', iaf: 'IAF', ndvi: 'NDVI', fi: 'FI', reposo: 'Reposo' }[x.kcFuente] || x.kcFuente || '')}</td></tr>`).join('')}</tbody></table></div></div></div>
      ${an && an.kcs.some(k => k.ok) ? `<h4>Balance semanal de la sonda (período de la sonda)</h4><div class="tabla-wrap alto-s"><table class="tbl compacta"><thead><tr><th>Semana</th><th>R</th><th>Pef</th><th>Pprof</th><th>ΔS</th><th>ETc</th><th>ETo</th><th>Kcs</th></tr></thead><tbody>${an.kcs.filter(k => k.ok).map(k => `<tr><td>${fd(k.inicio)}</td><td>${n0(k.R, 1)}</td><td>${n0(k.Pef, 1)}</td><td>${n0(k.Pprof, 1)}</td><td>${n0(k.dS, 1)}</td><td>${n0(k.etc, 1)}</td><td>${n0(k.eto, 1)}</td><td><b>${n0(k.kcs, 2)}</b></td></tr>`).join('')}</tbody></table></div><p class="muted small">mm por semana. El detalle de eventos y las líneas de gestión están en Datos → Sondas de humedad.</p>` : ''}
      <p class="${son ? 'muted' : 'aviso sol'} small"><b>Qué falta:</b> ${son ? (an && an.kcs.some(k => k.ok) ? 'nada.' : 'la sonda no tiene semanas completas con ETo para calcular el balance; revisa las lecturas o el clima.') : 'asignar una sonda a este sector (Datos → Sondas de humedad) o ingresar el FI a mano en el detalle del sector; mientras tanto se usa el FI por etapa de la planilla.'}</p>`;
  }

  function seccionMetodos() {
    const P = A.P, m = M(); if (!P.sectores.length) return '';
    const s = secActual();
    return `<section class="card" id="m213">${`<div class="card-h"><h3>Métodos de demanda hídrica: de dónde sale cada Kc</h3></div>`}
      <p class="muted small">Un detalle por método. Cada ficha muestra la ecuación, los datos de entrada con su fecha, el resultado y lo que falta. Elige el sector:</p>
      <div class="row wrap" style="gap:14px"><label class="fld inline"><span>Sector</span><select id="m213-sec">${P.sectores.map(x => `<option value="${esc(x.id)}" ${x.id === s.id ? 'selected' : ''}>${esc(x.nombre)} · ${esc(x.variedad)}</option>`).join('')}</select></label>
      ${tabs('m213-tab', m.tab, [['tabla', 'Tabulado (GDD)'], ['iaf', 'IAF (largo de brote)'], ['ndvi', 'NDVI Sentinel-2'], ['fi', 'Factor de irrigación']])}</div>
      <div id="m213-body"></div></section>`;
  }
  function pintarMetodos(el) {
    const box = $('#m213-body', el); if (!box) return;
    const P = A.P, R = A.R, s = secActual(); if (!s || !R) return;
    const Dm = metodosCache(), m = M(), ctx = { Dm, R, climaReal: !R.clima.some(x => !String(x.origen || '').startsWith('real')) };
    box.innerHTML = { tabla: tabTabulado, iaf: tabIAF, ndvi: tabNDVI, fi: tabFI }[m.tab](s, ctx);
    const pts = (arr, f) => arr.map(f);
    // gráficos
    const dm = Dm.find(q => q.m === m.tab).D, ds = filaDem(dm, s);
    const x = R.semanas.map(w => w.corta);
    if (m.tab === 'tabla' && $('#m213-ch-tab', box)) {
      const d = P.demanda, curva = d.kcTabla.slice().sort((a, b) => a[0] - b[0]);
      C.chart($('#m213-ch-tab', box), { x: ds.dias.filter((_, i) => i % 7 === 0).map(q => E.fmtCorta(q.fecha)), xFull: ds.dias.filter((_, i) => i % 7 === 0).map(q => q.fecha + ' · ' + q.etapaFeno), height: 250, yLabel: 'Kc', y2Label: 'GDD', fmtDec: 2,
        series: [{ name: 'Kc tabulado', type: 'line', color: COL.riego, values: ds.dias.filter((_, i) => i % 7 === 0).map(q => q.kcTab) }, { name: 'GDD desde brotación', type: 'line', axis: 'y2', color: COL.eto, dash: '4 3', values: ds.dias.filter((_, i) => i % 7 === 0).map(q => q.gddBrot) }] });
    }
    if (m.tab === 'iaf' && $('#m213-ch-iaf', box)) {
      const dem = ds, sem = R.semanas.map((w, i) => dem.semanas[i].kc);
      C.chart($('#m213-ch-iaf', box), { x, xFull: R.semanas.map(w => w.label + ' · ' + w.inicio), height: 220, yLabel: 'Kc', fmtDec: 2,
        series: [{ name: 'Kc por IAF (semanal)', type: 'line', color: COL.riego, values: sem }, { name: 'Kc tabulado', type: 'line', color: COL.gris, dash: '4 3', values: Dm.find(q => q.m === 'tabla').D.sectores.find(q => q.id === s.id).semanas.map(q => q.kc) }] });
    }
    if (m.tab === 'ndvi' && $('#m213-ch-ndvi', box)) {
      C.chart($('#m213-ch-ndvi', box), { x, xFull: R.semanas.map(w => w.label + ' · ' + w.inicio), height: 240, yLabel: 'Kc', fmtDec: 2,
        series: [{ name: 'Kc por NDVI (semanal)', type: 'line', color: COL.riego, values: ds.semanas.map(q => q.kc) }, { name: 'Kc tabulado', type: 'line', color: COL.gris, dash: '4 3', values: Dm.find(q => q.m === 'tabla').D.sectores.find(q => q.id === s.id).semanas.map(q => q.kc) }] });
    }
    enlazarMetodos(box, s);
  }
  function enlazarMetodos(box, s) {
    const P = A.P, d = P.demanda;
    const bro = $('#m213-bro', box); if (bro) bro.onchange = () => { const v = s.variedad; d.fenologia[v] = d.fenologia[v] || Object.assign({}, d.fenologia._todas); d.fenologia[v].brotacion = bro.value ? bro.value.slice(5) : ''; A.cambio(); toast('Fecha de brotación de ' + v + ' guardada'); };
    const obs = $('#m213-obs', box); if (obs) obs.onchange = () => { const v = s.variedad; d.fenologia[v] = d.fenologia[v] || Object.assign({}, d.fenologia._todas, { brotObs: undefined }); d.fenologia[v].brotObs = obs.value || ''; A.cambio(); toast(obs.value ? 'Brotación observada de ' + v + ' guardada: tiene prioridad' : 'Brotación de ' + v + ': se calcula por frío y GDD'); };
    const uf = $('#m213-usar-fechas', box); if (uf) uf.onclick = () => { d.fenoModo = 'fechas'; A.cambio(); toast('Etapas por fechas de cada variedad'); setTimeout(() => { A.vistas.demanda.render($('#view')); A.enlazar($('#view')); }, 200); };
    // IAF: vista previa y guardado
    const leer = () => { const pl = [0, 1, 2, 3].map(p => $$(`[data-pl="${p}"]`, box).map(i => num(i.value)).filter(v => isFinite(v) && v > 0)); return pl; };
    const prev = () => { const pb = $('#m213-iaf-prev', box); if (!pb) return; const pl = leer(), flat = pl.flat(); if (!flat.length) { pb.innerHTML = 'Escribe los largos de brote para ver el cálculo.'; return; } const r = E.iafMedicion({ plantas: pl, brotes: num($('#m213-iaf-b', box).value) }, s, P.demanda); pb.innerHTML = `<b>${flat.length}</b> brotes → LBP medio <b>${n0(r.lbp, 1)} cm</b> → AF brote ${n0(r.afBrote)} cm² → AF planta ${n0(r.afPlanta, 2)} m² (× ${r.brotes} brotes) → IAF <b>${n0(r.iaf, 2)}</b> (÷ ${n0(r.marco, 2)} m²) → Kc <b>${n0(r.kc, 2)}</b>${flat.length < 20 ? ` <span class="muted">(el protocolo pide 20: 4 plantas × 5 brotes)</span>` : ''}`; };
    $$('[data-pl],#m213-iaf-b', box).forEach(i => i.oninput = prev); prev();
    const ok = $('#m213-iaf-ok', box); let editando = null; // v2.20: índice de la medición que se está editando (null = nueva)
    if (ok) ok.onclick = () => { const pl = leer(), f = $('#m213-iaf-f', box).value; if (!pl.flat().length) return toast('Escribe al menos un largo de brote', 'error'); if (!f) return toast('Falta la fecha', 'error'); s.iafMediciones = s.iafMediciones || []; const m = { fecha: f, lbp: pl.flat(), plantas: pl, brotes: num($('#m213-iaf-b', box).value) || s.brotesPlanta }; if (editando != null && s.iafMediciones[editando]) { s.iafMediciones[editando] = m; if (A.bitacora) A.bitacora('demanda', `Editó la medición de largo de brote del ${f} en «${s.nombre}»`); A.cambio(); toast('Medición actualizada'); A.rerender220(); } else { s.iafMediciones.push(m); A.cambio(); toast('Medición guardada'); } };
    $$('[data-m213-ed]', box).forEach(b => b.onclick = () => { const i = +b.dataset.m213Ed, m = (s.iafMediciones || [])[i]; if (!m) return; editando = i; $('#m213-iaf-f', box).value = m.fecha; $('#m213-iaf-b', box).value = m.brotes || s.brotesPlanta || 14; const pl = m.plantas && m.plantas.length ? m.plantas : [m.lbp || []]; $$('[data-pl]', box).forEach(inp => { const p = +inp.dataset.pl, br = +inp.dataset.br, v = (pl[p] || [])[br]; inp.value = v != null && isFinite(v) ? v : ''; }); if (ok) { ok.innerHTML = 'Guardar cambios de la medición'; let c = $('#m213-iaf-cancel', box); if (!c) { ok.insertAdjacentHTML('afterend', ' <button class="btn ghost" id="m213-iaf-cancel" type="button">Cancelar edición</button>'); $('#m213-iaf-cancel', box).onclick = () => A.rerender220(); } } prev(); toast(`Editando la medición del ${m.fecha}: cambia los datos y guarda`); });
    $$('[data-m213-del]', box).forEach(b => b.onclick = () => { const i = +b.dataset.m213Del, m = s.iafMediciones[i]; if (!m) return; A.eliminar220({ texto: `¿Quitar la medición de largo de brote del <b>${esc(m.fecha)}</b> de ${esc(s.nombre)}?`, txt: 'Quitar', msg: 'Medición quitada', bit: `Quitó la medición de largo de brote del ${m.fecha} en «${s.nombre}»`, zona: 'demanda', hacer: () => { s.iafMediciones.splice(i, 1); } }); });
    const fa = $('#m213-fi-aplicar', box); if (fa) fa.onclick = () => { const son = P.sondas.find(x => x.sectorId === s.id), an = A.sonda213.analisis(son); son.fiAjuste = son.fiAjuste || {}; Object.entries(an.kcsMes).forEach(([m, v]) => { if (v != null) son.fiAjuste[m] = +v.toFixed(3); }); A.procesarSondas(); A.cambio(); toast('FI mensual del sector actualizado con el balance semanal'); };
  }

  /* ====================================================================
     3) Si el agua no alcanza
     ==================================================================== */
  const AP_DEF = () => ({ periodo: 'semana', semana: null, mes: null, metodo: 'tabla', piso: 35, ofertaManual: '', pesos: { rend: 4, valorM3: 4, etapa: 3, valor: 2, vigor: 1, edad: 1, eficiencia: 1 }, valor: {}, precio: {}, ky: {} });
  function cfgApagar() { const d = A.P.demanda, def = AP_DEF(); const c = d.apagar213 = d.apagar213 || def; Object.keys(def).forEach(k => { if (c[k] === undefined) c[k] = def[k]; }); c.pesos = Object.assign({}, def.pesos, c.pesos); c.valor = c.valor || {}; c.precio = c.precio || {}; c.ky = c.ky || {}; if (c.semana == null) c.semana = A.semanaHoy(); return c; }
  function rangoApagar(c) {
    const sem = A.R.semanas;
    if (c.periodo === 'temporada') return [0, sem.length - 1, 'toda la temporada'];
    if (c.periodo === 'mes') { const m = c.mes || +sem[Math.min(c.semana, sem.length - 1)].inicio.slice(5, 7); const idx = sem.map((w, i) => i).filter(i => +sem[i].inicio.slice(5, 7) === m); return idx.length ? [idx[0], idx[idx.length - 1], E.MESES[m]] : [0, 0, '']; }
    const i = Math.max(0, Math.min(sem.length - 1, +c.semana || 0)); return [i, i, sem[i].label + ' (' + E.fmtCorta(sem[i].inicio) + ')'];
  }
  function mapaSectores(filas) {
    const P = A.P, secs = filas.map(f => ({ f, s: P.sectores.find(x => x.id === f.id) })).filter(x => x.s && x.s.geom && x.s.geom.coordinates);
    if (!secs.length) return '<p class="muted small">Dibuja los sectores en el mapa del campo para ver este mapa.</p>';
    const anillos = x => x.s.geom.type === 'MultiPolygon' ? x.s.geom.coordinates.map(p => p[0]) : [x.s.geom.coordinates[0]];
    const pts = secs.flatMap(x => anillos(x).flat()), lat0 = E.mean(pts.map(p => p[1])), k = Math.cos(lat0 * Math.PI / 180);
    const xs = pts.map(p => p[0] * k), ys = pts.map(p => -p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), W = 560, sc = (W - 20) / Math.max(1e-9, x1 - x0), H = Math.max(120, (y1 - y0) * sc + 20);
    const pt = p => [(p[0] * k - x0) * sc + 10, (-p[1] - y0) * sc + 10];
    return `<svg class="mapa-sec" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa de sectores por estado de riego">${secs.map(({ f, s }) => { const rs = anillos({ s }); const c = rs.flat().map(pt), cx = E.mean(c.map(p => p[0])), cy = E.mean(c.map(p => p[1])); return `<path d="${rs.map(r => 'M' + r.map(q => pt(q).map(v => v.toFixed(1)).join(',')).join('L') + 'Z').join('')}" fill="${f.color}" fill-opacity=".78" stroke="#fff" stroke-width="2"><title>${esc(f.nombre)}: ${esc(f.estado)} (${Math.round(f.frac * 100)} %)</title></path><text x="${cx.toFixed(1)}" y="${(cy - 2).toFixed(1)}" class="mapa-sec-t">${esc(f.nombre.replace('Sector ', 'S'))}</text><text x="${cx.toFixed(1)}" y="${(cy + 12).toFixed(1)}" class="mapa-sec-t s">${Math.round(f.frac * 100)} %</text>`; }).join('')}</svg>
      <div class="leyenda-sec"><span><i style="background:#2e9d5b"></i>Riego completo</span><span><i style="background:#e6b422"></i>Deficitario (RDC/RDS/recorte)</span><span><i style="background:#d1453b"></i>Apagado temporalmente</span></div>`;
  }
  function seccionApagar() {
    const P = A.P, c = cfgApagar();
    return `<section class="card" id="v213-apagar"><div class="card-h"><h3>Si el agua no alcanza: ¿qué sector regar, reducir o apagar?</h3></div>
      ${info('con el agua disponible en el período y la demanda bruta de cada sector, en qué orden se protege cada sector y cuánta agua se ahorra primero con riego deficitario (RDC/RDS de la tesis) y luego reduciendo o apagando sectores.')}
      <div class="row wrap" style="gap:14px"><label class="fld inline"><span>Período</span><select data-ap="periodo">${[['semana', 'Una semana'], ['mes', 'Un mes'], ['temporada', 'Toda la temporada']].map(([k, t]) => `<option value="${k}" ${c.periodo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="fld inline"><span>${c.periodo === 'mes' ? 'Mes' : 'Semana'}</span>${c.periodo === 'temporada' ? '<input disabled value="–">' : `<select data-ap="${c.periodo === 'mes' ? 'mes' : 'semana'}">${c.periodo === 'mes' ? A.mesesTemp().map(m => `<option value="${m}" ${(c.mes || +A.R.semanas[c.semana].inicio.slice(5, 7)) === m ? 'selected' : ''}>${E.MESES[m]}</option>`).join('') : A.R.semanas.map((w, i) => `<option value="${i}" ${i === c.semana ? 'selected' : ''}>${w.label} · ${E.fmtCorta(w.inicio)}</option>`).join('')}</select>`}</label>
        <label class="fld inline"><span>Método de demanda</span><select data-ap="metodo">${[['tabla', 'Tabulado'], ['iaf', 'IAF'], ['ndvi', 'NDVI'], ['fi', 'Factor de irrigación']].map(([k, t]) => `<option value="${k}" ${c.metodo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="fld inline"><span>Oferta del período (m³) <small class="muted">Vacío = la calculada</small></span><input type="number" min="0" step="any" data-ap="ofertaManual" value="${esc(c.ofertaManual)}" placeholder="Calculada"></label></div>
      <details class="mt"><summary class="link">Criterio de prioridad (configurable) y cómo se calcula</summary>
        <p class="small">Prioridad de un sector = promedio ponderado de 7 puntajes entre 0 y 1. Más prioridad = se protege más (se recorta al final). Por defecto el rendimiento y el valor por m³ pesan más que los demás. Cambia los pesos (0 = no se usa). Si a un sector le faltan datos de rendimiento o de precio, esos dos criterios no cuentan para él.</p>
        <div class="fgrid">${[['rend', 'Rendimiento (kg/ha)', 'Rendimiento esperado del sector respecto del mayor del campo (0–1). Más rendimiento = más fruta que proteger. Requiere el rendimiento del sector (abajo).'], ['valorM3', 'Valor (CLP por m³ de agua)', 'Ingreso esperado (kg/ha × ha × precio por kg) dividido por los m³ de agua de la temporada, respecto del mayor del campo (0–1). Requiere rendimiento y precio.'], ['etapa', 'Sensibilidad de la etapa', 'Fracción de la ETc que el RDC de la tesis repone en la etapa del sector: 100 % = etapa crítica (no se recorta), 50–75 % = etapa donde la literatura permite recortar.'], ['valor', 'Valor de la variedad', 'Valor relativo que tú asignas a cada variedad (abajo). Más valor, más prioridad.'], ['vigor', 'Vigor (NDVI)', 'NDVI dominante más reciente del sector, de 0 (el menor del campo) a 1 (el mayor). Más vigor = más fruta que proteger.'], ['edad', 'Edad de las plantas', 'Plantas jóvenes (raíces someras) sufren más: 1 a los 3 años o menos, baja hasta 0,3 a los 13 años. Sin año de plantación: 0,65.'], ['eficiencia', 'Eficiencia del riego del sector', 'Ea·CU·Es del sector: con mayor eficiencia cada m³ llega más a la planta.']].map(([k, t, h]) => `<label class="fld"><span>${t}<i class="q" tabindex="0" data-tip="${esc(h)}">?</i></span><input type="number" min="0" max="10" step="0.5" data-ap="peso.${k}" value="${c.pesos[k]}"></label>`).join('')}
        <label class="fld"><span>Mínimo antes de apagar (% de la demanda)<i class="q" tabindex="0" data-tip="Antes de apagar un sector se le reduce hasta este porcentaje de su demanda completa. 35 % = el RDS de post-envero de la tesis.">?</i></span><input type="number" min="0" max="100" step="5" data-ap="piso" value="${c.piso}"></label></div>
        <h4>Valor relativo por variedad</h4><div class="fgrid">${[...new Set(P.sectores.map(s => s.variedad).filter(Boolean))].map(v => `<label class="fld"><span>${esc(v)}</span><input type="number" min="0" step="0.1" data-ap="valor.${esc(v)}" value="${c.valor[v] ?? 1}"></label>`).join('')}</div></details>
      <details class="mt" ${P.sectores.some(s => s.rend213 && (s.rend213.kgHa || (s.rend213.hist || []).length)) ? '' : 'open'}><summary class="link">Rendimiento y precio por sector, y Ky de la vid</summary>
        <p class="small">El rendimiento esperado y el precio permiten estimar cuánta fruta y cuánto dinero se pierde si un sector recibe menos agua. Se guardan en cada sector. Si dejas el rendimiento esperado vacío, se usa el promedio de las temporadas históricas (hasta 3).</p>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Variedad</th><th>Rend. esperado kg/ha</th><th>Temp. −1 kg/ha</th><th>Temp. −2 kg/ha</th><th>Temp. −3 kg/ha</th></tr></thead><tbody>${P.sectores.map(s => { const r = s.rend213 || {}, h = r.hist || []; return `<tr><td><b>${esc(s.nombre)}</b></td><td class="small">${esc(s.variedad)}</td><td><input type="number" min="0" step="any" data-ap="rend.${s.id}.kgHa" value="${esc(r.kgHa ?? '')}" style="width:96px"></td>${[0, 1, 2].map(j => `<td><input type="number" min="0" step="any" data-ap="rend.${s.id}.h${j}" value="${esc(h[j] ?? '')}" style="width:96px"></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
        <h4>Precio por variedad (CLP/kg)</h4><div class="fgrid">${[...new Set(P.sectores.map(s => s.variedad).filter(Boolean))].map(v => `<label class="fld"><span>${esc(v)}</span><input type="number" min="0" step="any" data-ap="precio.${esc(v)}" value="${esc(c.precio[v] ?? '')}" placeholder="CLP/kg"></label>`).join('')}</div>
        <h4>Ky de la vid por etapa (FAO-33)</h4><p class="small">Pérdida de rendimiento: <code>1 − Ya/Ym = Ky · (1 − ETa/ETc)</code> (Doorenbos y Kassam, FAO-33), ponderada por la ETc de cada etapa. Valores de la literatura (FAO-33: vid, Ky total 0,85; etapas de la ficha «Grape» de FAO Tierras y Aguas, derivada de FAO-33/FAO-66: inicial 0,20 · desarrollo 0,70 · mediados 0,85 · final 0,40). Editables.</p>
        <div class="fgrid">${[['S1', 'Brotación → cuaje', 'Promedio de inicial (0,20) y desarrollo (0,70).'], ['S2', 'Cuaje → envero', 'Mediados de temporada: la etapa más sensible (0,85).'], ['S3', 'Envero → cosecha', 'Final de temporada (0,40).'], ['S4', 'Postcosecha', 'No afecta el rendimiento de la temporada (0).'], ['total', 'Ky total (sin etapa)', 'FAO-33, vid: 0,85. Se usa si una etapa no tiene Ky.']].map(([k, t, h]) => `<label class="fld"><span>${t}<i class="q" tabindex="0" data-tip="${esc(h)}">?</i></span><input type="number" min="0" max="2" step="0.05" data-ap="ky.${k}" value="${c.ky[k] ?? E.KY_DEF[k]}"></label>`).join('')}</div></details>
      <div id="v213-ap-out"></div></section>`;
  }
  function pintarApagar(el) {
    const box = $('#v213-ap-out', el); if (!box || !A.R) return;
    const P = A.P, R = A.R, c = cfgApagar(), Q = motor(), [i0, i1, nombre] = rangoApagar(c);
    const Dm = metodosCache(), D = Dm.find(m => m.m === c.metodo).D;
    const ofd = E.ofertaDisponible(Q, R.of), calc = E.sum(ofd.semanal.slice(i0, i1 + 1)) + (i0 === 0 ? ofd.volIni : 0), man = num(c.ofertaManual), oferta = isFinite(man) && c.ofertaManual !== '' ? man : calc;
    const plan = E.planAguaEscasa(Q, D, i0, i1, oferta, { pesos: c.pesos, valorVariedad: c.valor, precio: c.precio, ky: c.ky, piso: c.piso / 100 });
    const r = plan.resumen, ben = { completo: 'Todo el riego completo', rdc: 'RDC por variedad', rds: 'RDS/RDC', recorte: 'RDC/RDS + recorte por prioridad' }[r.modo];
    const nom = { rend: 'Rendimiento', valorM3: 'Valor/m³', etapa: 'Etapa', valor: 'Valor variedad', vigor: 'Vigor', edad: 'Edad', eficiencia: 'Eficiencia' }, f0 = (v, d) => isFinite(v) ? n0(v, d) : '–';
    box.innerHTML = `<div class="kpis">
        <div class="kpi agua">${ico('agua')}<div><small>Oferta (${esc(nombre)})</small><b>${n0(oferta)} m³</b><span>${isFinite(man) && c.ofertaManual !== '' ? 'ingresada a mano' : 'canal + pozo' + (i0 === 0 && ofd.volIni ? ' + tranque inicial' : '')}</span></div></div>
        <div class="kpi demanda">${ico('demanda')}<div><small>Demanda bruta completa</small><b>${n0(r.completo)} m³</b><span>Método ${esc({ tabla: 'tabulado', iaf: 'IAF', ndvi: 'NDVI', fi: 'factor de irrigación' }[c.metodo])}</span></div></div>
        <div class="kpi ${r.faltante > 1 ? 'coral' : 'verde'}">${ico('programa')}<div><small>${esc(ben)}</small><b>${n0(r.final)} m³</b><span>Ahorra ${n0(r.ahorro)} m³ (${n0(r.completo > 0 ? r.ahorro / r.completo * 100 : 0, 0)} %)${r.faltante > 1 ? ' · aún faltan ' + n0(r.faltante) + ' m³' : ''}</span></div></div>
        ${r.conRend ? `<div class="kpi ${r.perdidaClp > 0 || r.perdidaKg > 0 ? 'coral' : 'verde'}">${ico('balance')}<div><small>Pérdida estimada de la finca (FAO-33)</small><b>${r.perdidaClp > 0 || r.ingresoEsp > 0 ? '$' + n0(r.perdidaClp) : n0(r.perdidaKg) + ' kg'}</b><span>${n0(r.perdidaKg)} kg de ${n0(r.prodT * 1000)} kg esperados${r.ingresoEsp > 0 ? ' (' + n0(r.perdidaClp / r.ingresoEsp * 100, 1) + ' % de $' + n0(r.ingresoEsp) + ')' : ''}</span></div></div>` : ''}
        <div class="kpi lila">${ico('sectores')}<div><small>Sectores apagados</small><b>${r.nApagados} de ${plan.filas.length}</b><span>${plan.filas.length - r.nApagados - r.nDef} completos · ${r.nDef} deficitarios</span></div></div></div>
      ${plan.avisos.map(a => `<p class="aviso small" role="alert"><b>Aviso:</b> ${esc(a)}</p>`).join('')}
      <h4>Pasos, en orden</h4><ol class="small">${plan.pasos.map(p => `<li>${esc(p.txt)}</li>`).join('')}</ol>
      <div class="grid2"><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>#</th><th>Sector</th><th>Variedad · etapa</th><th title="Rendimiento esperado en kg/ha y producción esperada en toneladas">Rend. kg/ha (t)</th><th title="Ingreso esperado dividido por los m³ de agua de la temporada">Valor CLP/m³ · kg/m³</th><th title="Puntajes 0–1: ${Object.values(nom).join(' · ')}">Prioridad</th><th>Demanda completa m³</th><th>RDC/RDS m³</th><th>Se riega m³</th><th>%</th><th>Ahorro m³</th><th title="Pérdida de rendimiento estimada con la función FAO-33 por la estrategia propuesta">Pérdida % · kg</th><th>Pérdida CLP</th><th title="Valor perdido por cada m³ de agua que se libera">CLP/m³ liberado</th><th>Estado</th></tr></thead><tbody>
        ${plan.filas.map((f, k) => `<tr><td>${k + 1}</td><td><b>${esc(f.nombre)}</b></td><td class="small">${esc(f.variedad)} · ${esc(f.etapas.join('/') || '–')} (RDC ${n0(f.pctEtapa, 0)} %)</td><td>${f0(f.rend.kgHa, 0)}${isFinite(f.rend.prodT) ? ' (' + n0(f.rend.prodT, 1) + ' t)' : ''}</td><td>${f0(f.rend.clpM3, 0)} · ${f0(f.rend.kgM3, 2)}</td><td title="${Object.keys(nom).map(q => nom[q] + ' ' + f0(f.scores[q], 2)).join(' · ')}"><b>${n0(f.prioridad, 2)}</b></td><td>${n0(f.m3Completo)}</td><td>${n0(Math.min(f.m3Rdc, f.m3Rds))}</td><td><b>${n0(f.m3Final)}</b></td><td>${n0(f.frac * 100, 0)}</td><td>${n0(f.ahorro)}</td><td>${n0(f.perdida.pct * 100, 1)} %${isFinite(f.perdida.kg) ? ' · ' + n0(f.perdida.kg) + ' kg' : ''}</td><td>${isFinite(f.perdida.clp) ? '$' + n0(f.perdida.clp) : '–'}</td><td>${isFinite(f.perdida.clpM3) ? '$' + n0(f.perdida.clpM3) : '–'}</td><td><span class="chip sm est-${f.estado}">${f.estado}</span></td></tr>`).join('')}<tr class="tot"><td></td><td><b>Finca</b></td><td></td><td>${r.conRend ? n0(r.prodT, 1) + ' t' : '–'}</td><td></td><td></td><td>${n0(r.completo)}</td><td></td><td><b>${n0(r.final)}</b></td><td></td><td>${n0(r.ahorro)}</td><td>${r.conRend ? n0(r.perdidaKg) + ' kg' : '–'}</td><td>${r.conRend ? '$' + n0(r.perdidaClp) : '–'}</td><td>${r.conRend && r.ahorro > 0 ? '$' + n0(r.perdidaClp / r.ahorro) : '–'}</td><td></td></tr></tbody></table>
        <details class="mt"><summary class="link">Por qué cada sector</summary><ul class="small">${plan.filas.map(f => `<li><b>${esc(f.nombre)}:</b> ${esc(f.porque)} <span class="muted">(${Object.keys(nom).map(q => nom[q] + ' ' + f0(f.scores[q], 2)).join(' · ')})</span></li>`).join('')}</ul></details></div>
        <div>${mapaSectores(plan.filas)}</div></div>
      <p class="muted small">Es una propuesta explicable, no una orden: el riego efectivo se decide en el Programa de riego. El agua del período no se traspasa entre semanas (el tranque se considera solo en su volumen inicial).</p>`;
    A.temp.plan213 = plan;
  }
  function enlazarApagar(el) {
    const c = cfgApagar();
    $$('[data-ap]', el).forEach(i => { i.onchange = () => { const k = i.dataset.ap, v = i.tagName === 'SELECT' ? i.value : i.value; if (k.startsWith('peso.')) c.pesos[k.slice(5)] = Math.max(0, num(v) || 0); else if (k.startsWith('rend.')) { const [, id, f] = k.split('.'), sec = A.P.sectores.find(x => x.id === id); if (sec) { const r = sec.rend213 = sec.rend213 || { kgHa: '', hist: [] }; r.hist = r.hist || []; const val = v === '' ? '' : Math.max(0, num(v) || 0); if (f === 'kgHa') r.kgHa = val; else r.hist[+f.slice(1)] = val; r.hist = [0, 1, 2].map(j => r.hist[j] ?? ''); } } else if (k.startsWith('precio.')) c.precio[k.slice(7)] = v === '' ? '' : Math.max(0, num(v) || 0); else if (k.startsWith('ky.')) { if (v === '') delete c.ky[k.slice(3)]; else c.ky[k.slice(3)] = Math.max(0, num(v) || 0); } else if (k.startsWith('valor.')) c.valor[k.slice(6)] = Math.max(0, num(v) || 0); else if (k === 'piso') c.piso = Math.max(0, Math.min(100, num(v) || 0)); else if (k === 'semana' || k === 'mes') c[k] = +v; else c[k] = v; if (k === 'periodo' && v === 'mes') c.mes = +A.R.semanas[c.semana].inicio.slice(5, 7); A.guardarLuego(); if (k === 'periodo') { const sec = $('#v213-apagar', el); sec.outerHTML = seccionApagar(); enlazarApagar(el); } pintarApagar(el); }; });
  }

  /* ====================================================================
     5) AGUA · balance de la oferta neta
     ==================================================================== */
  const T = () => { const o = A.P.oferta; o.t213 = Object.assign({ comunicados: [], pozoDerechoLs: '', pozoCaudalMedido: '', incluirPozo: true, facturas: [], registros: [], atipicos: [], fuente: 'derechos', usarReales: false }, o.t213 || {}); return o.t213; };
  const lista = (id, arr, cols, nuevo, vacio) => `<div id="${id}">${arr.length ? `<div class="tabla-wrap"><table class="tbl compacta t213"><thead><tr>${cols.map(c => `<th>${c.t}</th>`).join('')}<th></th></tr></thead><tbody>${arr.map((r, i) => `<tr>${cols.map(c => `<td>${c.tipo === 'chk' ? `<input type="checkbox" data-t213="${id}.${i}.${c.k}" ${r[c.k] ? 'checked' : ''}>` : `<input type="${c.tipo || 'number'}" ${c.tipo ? '' : 'step="any"'} ${c.tipo === 'text' ? '' : ''} data-t213="${id}.${i}.${c.k}" value="${esc(r[c.k] ?? '')}" ${c.w ? `style="width:${c.w}"` : ''}>`}</td>`).join('')}<td><button class="icon-btn" data-t213-del="${id}.${i}">${ico('basura')}</button></td></tr>`).join('')}</tbody></table></div>` : `<p class="muted small">${vacio}</p>`}<button class="btn sm" data-t213-add="${id}">${ico('mas')} Agregar</button></div>`;
  function seccionOferta() {
    const P = A.P, t = T(), o = P.oferta;
    return `<section class="card" id="v213-oferta"><div class="card-h"><h3>Balance de la oferta neta (Objetivo 1 de la tesis)</h3></div>
      ${info('cuánta agua entra al predio (canal y pozo), cuánta se pierde por evaporación del tranque y cuánta queda para regar, por semana y en el año. Complementa las tarjetas de arriba sin cambiarlas.')}
      <div class="formula-box"><code>Canal = derechos DGA (acciones) × caudal por acción × prorrata de la Junta de Vigilancia × eficiencia de conducción</code><br><code>Pozo = mín(caudal medido, derecho inscrito) × horas de bombeo × días</code> · costo de energía por m³<br><code>Evaporación del tranque (Ec. 1) = A × E × D / 1000</code> con E de Penman simplificada de Valiantzas (Ec. 2) y el clima de tu estación<br><code>Oferta neta = canal + pozo − evaporación</code></div>
      <div class="grid2"><div>
        <h4>Comunicados de la Junta de Vigilancia (prorrata)</h4><p class="muted small">Cada fila vale desde su fecha hasta el siguiente comunicado. Sin comunicado se usa el cálculo de arriba (desmarque / prorrata mensual). Con comunicado: acciones × l/s × prorrata × 86,4 × eficiencia, en flujo continuo.</p>
        ${lista('comunicados', t.comunicados, [{ k: 'desde', t: 'Desde', tipo: 'date' }, { k: 'prorrata', t: 'Prorrata %' }, { k: 'nota', t: 'Comunicado / nota', tipo: 'text', w: '150px' }], null, 'Sin comunicados cargados.')}
        <h4>Pozo profundo</h4><div class="fgrid"><label class="fld"><span>Derecho inscrito (l/s)</span><input type="number" min="0" step="any" data-t213="pozoDerechoLs" value="${esc(t.pozoDerechoLs)}" placeholder="Sin tope"></label><label class="fld"><span>Caudal medido (l/s)</span><input type="number" min="0" step="any" data-t213="pozoCaudalMedido" value="${esc(t.pozoCaudalMedido)}" placeholder="${esc(o.pozo.ls)}"></label><label class="chk"><input type="checkbox" data-t213="incluirPozo" ${t.incluirPozo ? 'checked' : ''}><span>Contar el pozo en la oferta</span></label></div>
        <p class="muted small">Horas de bombeo, días por semana y kWh/m³ están en la tarjeta «Pozo profundo» de arriba${o.pozo.activo ? '' : ' (el pozo está desactivado ahí)'}.</p>
        <h4>Facturación eléctrica del pozo (opcional)</h4>${lista('facturas', t.facturas, [{ k: 'mes', t: 'Mes', tipo: 'month' }, { k: 'kwh', t: 'kWh' }, { k: 'monto', t: 'Monto $' }, { k: 'm3', t: 'm³ extraídos' }], null, 'Sin facturas: el costo sale de kWh/m³ × $/kWh.')}
      </div><div>
        <h4>Datos históricos del predio (3 últimas temporadas) y datos reales</h4><p class="muted small">Ingresa el volumen mensual que realmente recibiste por canal y extrajiste del pozo. Los meses de temporadas anteriores forman el promedio de proyección (marca «atípico» para excluir uno). Los meses de la temporada actual son datos reales.</p>
        ${lista('registros', t.registros, [{ k: 'mes', t: 'Mes', tipo: 'month' }, { k: 'canal', t: 'Canal m³' }, { k: 'pozo', t: 'Pozo m³' }, { k: 'atipico', t: 'Atípico', tipo: 'chk' }], null, 'Sin datos históricos: la proyección usa derechos × prorrata.')}
        <div class="seg sm">${[['derechos', 'Proyectar con derechos × prorrata'], ['historico', 'Proyectar con el promedio histórico']].map(([k, tx]) => `<label class="${t.fuente === k ? 'on' : ''}"><input type="radio" name="t213fuente" value="${k}" ${t.fuente === k ? 'checked' : ''}>${tx}</label>`).join('')}</div>
        <label class="chk"><input type="checkbox" data-t213="usarReales" ${t.usarReales ? 'checked' : ''}><span>Actualizar con los datos reales de la temporada actual</span></label>
        <h4>Datos atípicos</h4><p class="muted small">Aportes o pérdidas fuera de lo normal en m³ (positivo = entra agua; negativo = se pierde, p. ej. rotura de canal). Las lluvias fuera de temporada se ingresan en Clima → «Lluvias y eventos atípicos».</p>
        ${lista('atipicos', t.atipicos, [{ k: 'fecha', t: 'Fecha', tipo: 'date' }, { k: 'm3', t: 'm³ (±)' }, { k: 'nota', t: 'Nota', tipo: 'text', w: '130px' }], null, 'Ninguno.')}
      </div></div>
      <div id="v213-of-out"></div></section>`;
  }
  function pintarOferta(el) {
    const box = $('#v213-of-out', el); if (!box || !A.R) return;
    const P = A.R && A.P, R = A.R, t = T(), Q = motor(), b = E.balanceOferta(Q, R.clima, R.semanas, t);
    const meses = {}; b.filas.forEach(f => { const k = f.inicio.slice(0, 7); const m = meses[k] = meses[k] || { canal: 0, pozo: 0, atip: 0, evap: 0 }; m.canal += f.canal; m.pozo += f.pozo; m.atip += f.atip; });
    b.evapMes.forEach(e => { if (meses[e.mes]) meses[e.mes].evap = e.V; });
    const A_ = (+P.oferta.tranque.area || 0) * (P.oferta.tranque.activo ? 1 : 0);
    box.innerHTML = `<div class="kpis">
      <div class="kpi agua">${ico('agua')}<div><small>Entradas (canal + pozo)</small><b>${n0(b.entradas)} m³</b><span>Canal ${n0(b.canal)} · pozo ${n0(b.pozo)}${b.atip ? ' · atípicos ' + n0(b.atip) : ''}</span></div></div>
      <div class="kpi coral">${ico('clima')}<div><small>Salidas (evaporación del tranque)</small><b>${n0(b.salidas)} m³</b><span>${A_ ? 'espejo de ' + n0(A_) + ' m²' : 'Sin tranque configurado'}</span></div></div>
      <div class="kpi verde">${ico('balance')}<div><small>Oferta neta de la temporada</small><b>${n0(b.neto)} m³</b><span>${esc(b.fuente)}</span></div></div>
      <div class="kpi lila">${ico('sondas')}<div><small>Costo de energía del pozo</small><b>${b.pozo > 0 && b.costoPozoM3 > 0 ? '$' + n0(b.costoPozo) : '–'}</b><span>${b.costoPozoM3 > 0 ? '$' + n0(b.costoPozoM3, 0) + '/m³ · ' + esc(b.costoFuente) + ' · si se bombea todo el pozo' : 'sin datos de energía'}</span></div></div></div>
      <h4>Entradas, salidas y neto por semana</h4><div id="v213-of-ch"></div>
      <div class="grid2"><div><h4>Balance por mes</h4><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Mes</th><th>Canal m³</th><th>Pozo m³</th><th>Atípicos m³</th><th>Evaporación m³</th><th>Neto m³</th></tr></thead><tbody>${Object.keys(meses).sort().map(k => { const m = meses[k]; return `<tr><td>${E.MESES[+k.slice(5, 7)]} ${k.slice(0, 4)}</td><td>${n0(m.canal)}</td><td>${n0(m.pozo)}</td><td>${n0(m.atip)}</td><td>${n0(-m.evap)}</td><td><b>${n0(m.canal + m.pozo + m.atip - m.evap)}</b></td></tr>`; }).join('')}<tr class="tot"><td>Temporada</td><td>${n0(b.canal)}</td><td>${n0(b.pozo)}</td><td>${n0(b.atip)}</td><td>${n0(-b.evap)}</td><td><b>${n0(b.neto)}</b></td></tr></tbody></table></div></div>
      <div><h4>Evaporación del tranque (Ec. 1 y 2)</h4><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Mes</th><th>E (mm/día)</th><th>D (días)</th><th>V = A·E·D/1000 (m³)</th></tr></thead><tbody>${b.evapMes.map(e => `<tr><td>${E.MESES[+e.mes.slice(5, 7)]} ${e.mes.slice(0, 4)}</td><td>${n0(e.E, 2)}</td><td>${e.D}</td><td>${n0(e.V)}</td></tr>`).join('')}</tbody></table></div><p class="muted small">Con el espejo a su área completa (potencial). La simulación de arriba lo reduce cuando el tranque baja.</p></div></div>
      <details><summary class="link">Tabla semanal</summary><div class="tabla-wrap alto-s"><table class="tbl compacta"><thead><tr><th>Semana</th><th>Canal</th><th>Pozo</th><th>Atípicos</th><th>Evaporación</th><th>Neto</th><th>Neto acumulado</th></tr></thead><tbody>${b.filas.map(f => `<tr><td>${f.label} · ${E.fmtCorta(f.inicio)}${f.real ? ' <span class="chip verde sm">Real</span>' : ''}</td><td>${n0(f.canal)}</td><td>${n0(f.pozo)}</td><td>${n0(f.atip)}</td><td>${n0(-f.evap)}</td><td><b>${n0(f.neto)}</b></td><td>${n0(f.acum)}</td></tr>`).join('')}</tbody></table></div></details>`;
    C.chart($('#v213-of-ch', box), { x: b.filas.map(f => f.corta), xFull: b.filas.map(f => f.label + ' · ' + f.inicio), height: 280, yLabel: 'm³ por semana', stacked: true, unit: 'm³',
      series: [{ name: 'Canal', type: 'bar', color: COL.agua, values: b.filas.map(f => f.canal) }, { name: 'Pozo', type: 'bar', color: COL.pozo, values: b.filas.map(f => f.pozo) }, { name: 'Evaporación', type: 'bar', color: COL.demanda, opacity: 0.7, values: b.filas.map(f => -f.evap) }, { name: 'Neto', type: 'line', color: COL.riego, width: 2.6, values: b.filas.map(f => f.neto) }] });
  }
  function enlazarOferta(el) {
    const t = T(), raiz = $('#v213-oferta', el); if (!raiz) return;
    const rerender = () => { raiz.outerHTML = seccionOferta(); enlazarOferta(el); pintarOferta(el); };
    $$('[data-t213]', raiz).forEach(i => i.onchange = () => {
      const p = i.dataset.t213.split('.'), v = i.type === 'checkbox' ? i.checked : (i.type === 'number' ? (i.value === '' ? '' : Math.max(0, num(i.value) || 0)) : i.value);
      if (['comunicados', 'facturas', 'registros', 'atipicos'].includes(p[0])) { let val = v; if (p[2] === 'm3' && p[0] === 'atipicos') val = i.value === '' ? '' : num(i.value); t[p[0]][+p[1]][p[2]] = val; } else t[p[0]] = v;
      A.cambio(); if (p.length === 1 && p[0] !== 'incluirPozo' && p[0] !== 'usarReales') return; pintarOferta(el);
    });
    $$('[name=t213fuente]', raiz).forEach(r => r.onchange = () => { t.fuente = r.value; A.cambio(); rerender(); });
    const nuevo = { comunicados: () => ({ desde: A.P.finca.inicio, prorrata: 100, nota: '' }), facturas: () => ({ mes: hoyIso().slice(0, 7), kwh: '', monto: '', m3: '' }), registros: () => ({ mes: hoyIso().slice(0, 7), canal: '', pozo: '', atipico: false }), atipicos: () => ({ fecha: hoyIso(), m3: 0, nota: '' }) };
    $$('[data-t213-add]', raiz).forEach(b => b.onclick = () => { t[b.dataset.t213Add].push(nuevo[b.dataset.t213Add]()); A.cambio(); rerender(); });
    $$('[data-t213-del]', raiz).forEach(b => b.onclick = () => { const [k, i] = b.dataset.t213Del.split('.'); t[k].splice(+i, 1); A.cambio(); rerender(); });
    if (t.usarReales === undefined) t.usarReales = false;
  }

  /* ====================================================================
     Enganche a las vistas existentes (render y salidas)
     ==================================================================== */
  function envolver(nombre, extra) {
    const v = A.vistas[nombre]; if (!v || v._v213) return; v._v213 = true;
    const r0 = v.render, s0 = v.salidas;
    v.render = function (el) { r0.apply(this, arguments); try { extra.render(el); } catch (e) { console.error('v213 ' + nombre, e); } };
    if (s0 || extra.salidas) v.salidas = function (el) { if (s0) s0.apply(this, arguments); try { extra.salidas && extra.salidas(el || $('#view')); } catch (e) { console.error('v213 ' + nombre, e); } };
  }
  function iniciar() {
    envolver('clima', { render(el) { el.insertAdjacentHTML('beforeend', '<div id="v213-clima"></div>'); origenClima(el); } });
    envolver('demanda', {
      render(el) {
        if (!A.P.sectores.length || !A.R) return;
        const ancla = $('.dm-par', el), html = seccionMetodos() + seccionApagar();
        if (ancla) ancla.insertAdjacentHTML('beforebegin', html); else el.insertAdjacentHTML('beforeend', html);
        const sec = $('#m213-sec', el); sec.onchange = () => { M().sec = sec.value; pintarMetodos(el); };
        $$('[name=m213-tab]', el).forEach(r => r.onchange = () => { M().tab = r.value; $$('[data-tabs="m213-tab"] label', el).forEach(l => l.classList.toggle('on', l.firstChild.checked)); pintarMetodos(el); });
        pintarMetodos(el); enlazarApagar(el); pintarApagar(el);
      },
      salidas(el) { if (!$('#m213', el)) return; pintarMetodos(el); pintarApagar(el); }
    });
    envolver('agua', {
      render(el) { if (!A.R) return; el.insertAdjacentHTML('beforeend', seccionOferta()); enlazarOferta(el); pintarOferta(el); },
      salidas(el) { if ($('#v213-oferta', el)) pintarOferta(el); }
    });
  }
  A.ui213 = { iniciar, FICHA, apagar: { html: seccionApagar, enlazar: enlazarApagar, pintar: pintarApagar } }; // v2.22: «Si el agua no alcanza» también se dibuja en Balance
  iniciar();
})(window);
