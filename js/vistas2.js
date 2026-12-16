/* Water Budget · Vistas: Clima, Sondas, Agua disponible (oferta), Demanda y Kc */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, C = root.Charts;
  const { $, $$, esc, n0, hm, ico, fld, toast, modal, confirmar, pedirArchivo, card, cab, COL, ESTR, mesesTemp } = A;

  /* ================= CLIMA ================= */
  A.vistas.clima = {
    render(el) {
      const P = A.P;
      el.innerHTML = cab('Clima y evapotranspiración', 'La ETo (FAO-56 Penman-Monteith) y los grados-día (base 10 °C) mueven toda la demanda. Para los días futuros se usa el promedio histórico de los datos cargados.') +
        `<div id="est-actual"></div>${A.ahoraCard()}${P.finca.ubicada === false && A.cardUbicar ? A.cardUbicar() : ''}<div class="grid2">
        ${card(`${ico('clima')} Estaciones INIA y CEAZA (conexión automática)`, `<p class="small">La plataforma descarga cada día los datos de estaciones meteorológicas (red INIA de Agrometeorología y CEAZA-Met). Se muestran las que están a menos de 150 km de tu campo; elige la más cercana y se cargará sola. Cada vez que abras la plataforma se agregan los días nuevos.</p>
          <div id="est-lista" class="est-lista"><p class="muted small">Buscando estaciones…</p></div>
          <label class="chk"><input type="checkbox" id="est-reemplazar"><span>Reemplazar el clima que ya tengo cargado</span></label>
          <p class="muted small">Fuente: <a href="https://www.ceazamet.cl" target="_blank" rel="noopener">CEAZA-Met</a> · red <a href="https://agrometeorologia.cl" target="_blank" rel="noopener">Agrometeorología INIA</a>. Radiación diaria desde W/m² promedio; viento a 2 m; ETo calculada por la estación.</p>
          <details class="mt"><summary class="link">¿Tienes un archivo descargado de agrometeorologia.cl?</summary><p class="small">También puedes importarlo (Excel o CSV, datos diarios u horarios).</p><button class="btn sm" id="b-agro">${ico('subir')} Importar archivo de Agromet</button></details>`)}
        ${card('Otras fuentes', `<p class="muted small"><b>Tu estación del predio</b> (Davis Vantage Pro2 / WeatherLink), CEAZA-Met o DMC: CSV o Excel, diario u horario.</p><button class="btn" id="b-est">${ico('subir')} Importar archivo de estación</button>
          <p class="muted small mt"><b>Respaldo:</b> estación virtual Open-Meteo (modelo, no estación) para completar vacíos o pronosticar 16 días en (${n0(P.finca.lat, 4)}, ${n0(P.finca.lon, 4)}).</p><button class="btn ghost" id="b-om">${ico('bajar')} Descargar estación virtual</button><div id="om-prog" class="small muted"></div>`)}
        </div>
        <div data-out="resumen"></div>
        ${card('Lluvias y eventos atípicos', `<p class="muted small">Agrega lluvias fuera de temporada u otros aportes para afinar el balance (se suman a la precipitación del día).</p><div id="eventos"></div><button class="btn sm" id="b-ev">${ico('mas')} Agregar evento</button>`)}`;
      if (A.enlazarUbicar) A.enlazarUbicar(el);
      $('#b-om').onclick = () => this.openMeteo();
      $('#b-est').onclick = () => this.importar();
      $('#b-agro').onclick = () => this.importar('Agromet INIA');
      this.estaciones(); A.pintarEstacionActual(); A.llenarAhora(el);
      $('#b-ev').onclick = () => { P.oferta.lluviasAtipicas.push({ fecha: P.finca.inicio, mm: 10, nota: '' }); this.eventos(); A.cambio(); };
      this.eventos(); this.salidas(el);
    },
    async estaciones() {
      const P = A.P, box = $('#est-lista'); if (!box) return;
      if (P.finca.ubicada === false && A.asegurarUbicacion) A.asegurarUbicacion();
      if (P.finca.ubicada === false) { box.innerHTML = '<p class="aviso sol small">Primero ubica tu predio (tarjeta de arriba): con eso se muestran las estaciones cercanas.</p>'; return; }
      let idx;
      try { idx = await cargarIndiceEstaciones(); }
      catch (e) { box.innerHTML = `<p class="aviso sol small">No se pudo leer la lista de estaciones (${esc(e.message)}). Si abriste la plataforma como archivo en tu computador, usa la dirección web.</p>`; return; }
      const lat = +P.finca.lat, lon = +P.finca.lon;
      const est = idx.estaciones.filter(e => e.n > 30).map(e => Object.assign({}, e, { km: distKm(lat, lon, e.lat, e.lon), inactiva: !e.hasta || (Date.now() - Date.parse(e.hasta)) > 45 * 864e5 })).filter(e => e.km <= 150).sort((a, b) => (a.inactiva - b.inactiva) || (a.km - b.km));
      if (!est.length) { box.innerHTML = `<p class="aviso sol small">Todavía no hay estaciones conectadas a menos de 150 km de tu campo (${n0(lat, 3)}, ${n0(lon, 3)}). Mientras sumamos la red nacional de INIA, usa la <b>estación virtual</b> o importa el archivo de tu estación (cuadro de la derecha).</p>`; return; }
      const actual = P.clima.estacionAuto;
      box.innerHTML = `<div class="tabla-wrap alto"><table class="tbl compacta clickable"><thead><tr><th></th><th>Estación</th><th>Distancia</th><th>Datos</th><th>ETo</th></tr></thead><tbody>${est.map((e, i) => `<tr data-est="${esc(e.cod)}" class="${e.cod === actual ? 'sel' : ''}"><td><input type="radio" name="est" value="${esc(e.cod)}" ${e.cod === actual || (!actual && i === 0) ? 'checked' : ''}></td><td><b>${esc(e.nombre)}</b><br><small class="muted">${esc(e.cod)} · ${n0(e.alt)} m s.n.m. · ${esc(e.red || 'CEAZA-Met')}</small></td><td>${n0(e.km, 1)} km</td><td><small>${esc(e.desde || '')} →<br>${esc(e.hasta || '')}</small>${e.inactiva ? '<br><span class="chip sol sm">Sin datos recientes</span>' : ''}</td><td>${e.conEto ? '<span class="chip verde sm">Sí</span>' : '<span class="chip sol sm">Se calcula</span>'}</td></tr>`).join('')}</tbody></table></div>
        <div class="row wrap"><button class="btn primary" id="b-est-usar">${ico('bajar')} Usar estación seleccionada</button>${actual ? `<span class="chip verde">Conectada: ${esc((est.find(e => e.cod === actual) || {}).nombre || actual)}</span>` : ''}</div><p class="muted small">Lista actualizada: ${esc((idx.actualizado || '').replace('T', ' ').replace('Z', ' UTC'))}</p>`;
      $$('[data-est]', box).forEach(tr => tr.onclick = ev => { if (ev.target.type !== 'radio') tr.querySelector('input').checked = true; });
      $('#b-est-usar').onclick = async () => {
        const cod = (box.querySelector('input[name=est]:checked') || {}).value; if (!cod) return;
        const b = $('#b-est-usar'); b.disabled = true; b.textContent = 'Descargando…';
        try { const n = await A.usarEstacion(cod, { reemplazar: $('#est-reemplazar').checked, manual: true }); toast(`Estación conectada: ${n} días de clima cargados`); this.render($('#view')); A.enlazar($('#view')); }
        catch (e) { toast('No se pudo cargar la estación: ' + e.message, 'error'); b.disabled = false; b.textContent = 'Usar estación seleccionada'; }
      };
    },
    eventos() {
      const P = A.P, box = $('#eventos'); if (!box) return;
      box.innerHTML = P.oferta.lluviasAtipicas.length ? `<table class="tbl compacta"><thead><tr><th>Fecha</th><th>mm</th><th>Nota</th><th></th></tr></thead><tbody>${P.oferta.lluviasAtipicas.map((e, i) => `<tr><td><input type="date" data-b="oferta.lluviasAtipicas.${i}.fecha" value="${e.fecha}"></td><td><input type="number" data-b="oferta.lluviasAtipicas.${i}.mm" value="${e.mm}"></td><td><input type="text" data-b="oferta.lluviasAtipicas.${i}.nota" value="${esc(e.nota)}"></td><td><button class="icon-btn" data-evdel="${i}">${ico('basura')}</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Sin eventos.</p>';
      A.enlazar(box);
      $$('[data-evdel]', box).forEach(b => b.onclick = () => { P.oferta.lluviasAtipicas.splice(+b.dataset.evdel, 1); this.eventos(); A.cambio(); });
    },
    async openMeteo() {
      const P = A.P, pg = $('#om-prog'), b = $('#b-om');
      if (P.finca.ubicada === false && A.asegurarUbicacion) A.asegurarUbicacion();
      if (P.finca.ubicada === false) return toast('Primero ubica tu predio: la estación virtual se calcula para esas coordenadas.', 'error');
      b.disabled = true;
      const hoy = new Date().toISOString().slice(0, 10);
      const ini = (+P.finca.inicio.slice(0, 4) - 3) + '-07-01';
      const fin = E.addDays(hoy, -3) < P.finca.fin ? E.addDays(hoy, -3) : P.finca.fin;
      const vars = ['temperature_2m_max', 'temperature_2m_min', 'temperature_2m_mean', 'relative_humidity_2m_mean', 'shortwave_radiation_sum', 'wind_speed_10m_mean', 'precipitation_sum', 'et0_fao_evapotranspiration'];
      const q = (base, extra, vs) => `${base}?latitude=${P.finca.lat}&longitude=${P.finca.lon}&daily=${vs.join(',')}&timezone=America%2FSantiago&wind_speed_unit=ms${extra}`;
      const pedir = async (base, extra) => { let r = await fetch(q(base, extra, vars)); if (r.status === 400) r = await fetch(q(base, extra, vars.filter(v => !/relative_humidity_2m_mean|wind_speed_10m_mean/.test(v)).concat(['wind_speed_10m_max']))); if (!r.ok) throw new Error('Open-Meteo respondió ' + r.status); return r.json(); };
      const conv = (js, pron) => { const d = js.daily, out = []; d.time.forEach((f, i) => { const g = k => d[k] ? d[k][i] : null; const x = { fecha: f, tmax: g('temperature_2m_max'), tmin: g('temperature_2m_min'), tmed: g('temperature_2m_mean'), hr: g('relative_humidity_2m_mean'), rs: g('shortwave_radiation_sum'), u2: g('wind_speed_10m_mean') != null ? +E.u2From(g('wind_speed_10m_mean'), 10).toFixed(2) : (g('wind_speed_10m_max') != null ? +E.u2From(g('wind_speed_10m_max') * 0.55, 10).toFixed(2) : null), pp: g('precipitation_sum'), eto: g('et0_fao_evapotranspiration') }; Object.keys(x).forEach(k => { if (x[k] === null || x[k] === undefined) delete x[k]; }); if (x.eto != null || x.tmax != null) { if (pron) x.pron = true; out.push(x); } }); return out; };
      try {
        pg.textContent = 'Descargando historia…';
        const h = await pedir('https://archive-api.open-meteo.com/v1/archive', `&start_date=${ini}&end_date=${fin}`);
        if (h.elevation != null && (!P.finca.elev || P.finca._elevAuto !== false)) { P.finca.elev = Math.round(h.elevation); }
        let dias = conv(h, false);
        pg.textContent = 'Descargando pronóstico…';
        try { const f = await pedir('https://api.open-meteo.com/v1/forecast', '&past_days=5&forecast_days=16'); const pron = conv(f, true); const ult = dias.length ? dias[dias.length - 1].fecha : ''; dias = dias.concat(pron.filter(d => d.fecha > ult)); } catch (e) { console.warn(e); }
        fusionarClima(dias, 'Open-Meteo (estación virtual)');
        pg.textContent = `Listo: ${dias.length} días (${dias[0].fecha} a ${dias[dias.length - 1].fecha}).`;
        A.procesarSondas(); A.cambio(); this.salidas($('#view'));
      } catch (e) { console.error(e); pg.textContent = ''; toast('No se pudo descargar: ' + e.message, 'error'); }
      b.disabled = false;
    },
    async importar(fuente) {
      const f = await pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
      let t; try { t = await IO.readTable(f); } catch (e) { return toast(e.message, 'error'); }
      const m = await A.mapearColumnas(t, [
        { k: 'fecha', label: 'Fecha (o fecha y hora)', req: true, regs: [/^fecha|^date|^dia|^day|timestamp|^tiempo|utc/] },
        { k: 'hora', label: 'Hora (si viene aparte)', regs: [/^hora|^time$/] },
        { k: 'temp', label: 'Temperatura (datos horarios)', regs: [/temp out|^temp(eratura)?( del aire)?( media| promedio)?$|^t ?aire$/] },
        { k: 'tmax', label: 'Temperatura máxima', regs: [/temp.*max|max.*temp|hi temp|tmax|tem_max|t\.? ?max/] },
        { k: 'tmin', label: 'Temperatura mínima', regs: [/temp.*min|min.*temp|low temp|tmin|tem_min|t\.? ?min/] },
        { k: 'tmed', label: 'Temperatura media diaria', regs: [/temp.*(prom|media|mean|avg)|tmed|t´|^t'$/] },
        { k: 'hr', label: 'Humedad relativa (%)', regs: [/hum.*(prom|media|mean)|out hum|humedad|^hr|rh/] },
        { k: 'rs', label: 'Radiación solar', regs: [/radiacion solar|solar rad|radiacion|^rs$|^rs |solar/] },
        { k: 'u', label: 'Velocidad del viento', regs: [/vel.*viento|viento.*(prom|vel)|wind speed|viento|wind|u2/] },
        { k: 'pp', label: 'Precipitación (mm)', regs: [/precip|lluvia|rain|^pp|pluv/] },
        { k: 'eto', label: 'ETo (mm)', regs: [/evapotransp|^eto|^et0|^et$|et \(mm\)/] }
      ], 'Importar datos de ' + (fuente || 'estación'), `<div class="fgrid"><label class="fld"><span>Unidad de radiación</span><select data-x="urad"><option value="auto">Detectar automáticamente</option><option value="MJ">MJ/m²·día (diario)</option><option value="W">W/m² promedio (horario o diario)</option></select></label><label class="fld"><span>Unidad de viento</span><select data-x="uv"><option value="ms">m/s</option><option value="kmh" ${t.headers.some(h => /km|kph/i.test(h)) || /weatherlink|davis/i.test(f.name) ? 'selected' : ''}>km/h</option></select><small>WeatherLink suele exportar km/h.</small></label><label class="fld"><span>Altura del anemómetro (m)</span><input data-x="zv" value="2"></label></div>`);
      if (!m) return;
      const X = m.extra, g = (r, k) => m[k] >= 0 ? E.num(r[m[k]]) : NaN;
      const por = new Map();
      t.rows.forEach(r => {
        let ts = E.parseFecha(m.hora >= 0 ? `${r[m.fecha]} ${r[m.hora]}` : r[m.fecha]); if (!ts) return;
        const f0 = E.iso(ts); if (!por.has(f0)) por.set(f0, []); por.get(f0).push(r);
      });
      const dias = [];
      por.forEach((rs, f0) => {
        const col = k => rs.map(r => g(r, k)).filter(isFinite);
        const horario = rs.length > 2;
        const tAll = col('temp');
        let rad = col('rs'), rsv = NaN;
        if (rad.length) {
          const usaW = X.urad === 'W' || (X.urad === 'auto' && (horario ? E.mean(rad) > 5 : rad[0] > 45));
          rsv = usaW ? E.mean(rad) * 0.0864 : (horario ? E.sum(rad) : rad[0]);
        }
        let u = col('u'); let uv = u.length ? E.mean(u) : NaN; if (X.uv === 'kmh') uv /= 3.6; const zv = E.num(X.zv) || 2; if (isFinite(uv) && zv !== 2) uv = E.u2From(uv, zv);
        const d = { fecha: f0 };
        const tmx = col('tmax'), tmn = col('tmin'), tmd = col('tmed');
        d.tmax = tmx.length ? Math.max(...tmx) : (tAll.length ? Math.max(...tAll) : NaN);
        d.tmin = tmn.length ? Math.min(...tmn) : (tAll.length ? Math.min(...tAll) : NaN);
        d.tmed = tAll.length ? E.mean(tAll) : (tmd.length ? E.mean(tmd) : NaN);
        d.hr = col('hr').length ? E.mean(col('hr')) : NaN; d.rs = rsv; d.u2 = uv;
        d.pp = col('pp').length ? (horario ? E.sum(col('pp')) : col('pp')[0]) : NaN;
        d.eto = col('eto').length ? (horario ? E.sum(col('eto')) : col('eto')[0]) : NaN;
        if (horario && rs.length < 18) { d.eto = NaN; } // día incompleto: recalcula
        Object.keys(d).forEach(k => { if (typeof d[k] === 'number') { if (!isFinite(d[k])) delete d[k]; else d[k] = +d[k].toFixed(2); } });
        if (d.tmax != null || d.eto != null) dias.push(d);
      });
      if (!dias.length) return toast('No se reconocieron fechas válidas en el archivo', 'error');
      dias.sort((a, b) => a.fecha.localeCompare(b.fecha));
      fusionarClima(dias, (fuente ? fuente + ': ' : 'Estación: ') + f.name);
      A.procesarSondas(); A.cambio(); this.salidas($('#view'));
      toast(`${dias.length} días importados (${dias[0].fecha} a ${dias[dias.length - 1].fecha})`);
    },
    salidas(el) {
      const o = $('[data-out="resumen"]', el); if (!o) return;
      const P = A.P, R = A.R, dias = P.clima.dias || [];
      const cl = R.clima, real = cl.filter(d => d.origen.startsWith('real')).length;
      // v2.16: la misma fecha de brotación que usan todas las vistas (observada, frío + forzamiento o 80 GDD); ya no una fecha fija
      const fU = A.fenoPrincipal ? A.fenoPrincipal() : null, gU = A.gddDesdeBrotUnificada ? A.gddDesdeBrotUnificada(cl) : null;
      const gddAc = gU ? gU.acum : cl.map(() => 0), gdd = gddAc.length ? gddAc[gddAc.length - 1] : 0;
      const meses = mesesTemp();
      o.innerHTML = `<div class="kpis">
        <div class="kpi eto">${ico('clima')}<div><small>ETo de la temporada</small><b>${n0(E.sum(cl.map(d => d.eto)))} mm</b><span>${real} días con datos reales · ${cl.length - real} proyectados</span></div></div>
        <div class="kpi sol">${ico('demanda')}<div><small>Grados-día acumulados (base 10)</small><b>${n0(gdd)} °C·d</b><span>Desde brotación${fU && fU.fecha ? ': ' + fU.fecha.slice(8, 10) + '-' + fU.fecha.slice(5, 7) + '-' + fU.fecha.slice(0, 4) + ' (' + esc(fU.nombre) + ', ' + ({ manual: 'observada', frio: 'frío + forzamiento', gdd80: '80 GDD' }[fU.metodo] || '') + ')' : ''}</span></div></div>
        <div class="kpi agua">${ico('agua')}<div><small>Precipitación temporada</small><b>${n0(E.sum(cl.map(d => d.pp || 0)))} mm</b><span>Incluye eventos atípicos</span></div></div>
        <div class="kpi">${ico('historico')}<div><small>Datos cargados</small><b>${n0(dias.length)} días</b><span>${dias.length ? dias[0].fecha + ' → ' + dias[dias.length - 1].fecha : 'sin datos'}${P.clima.fuente ? ' · ' + esc(P.clima.fuente) : ''}</span></div></div></div>
        ${dias.length ? '' : '<div class="aviso sol">Aún no hay datos de clima: la demanda se está calculando con una curva típica del Limarí. Descarga la estación virtual o importa tu estación.</div>'}
        ${card('ETo diaria y grados-día de la temporada', '<div id="ch-eto"></div>')}
        ${card('Resumen mensual', `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Mes</th><th>ETo (mm)</th><th>ETo media (mm/d)</th><th>Evap. tranque (mm)</th><th>Precip. (mm)</th><th>T media (°C)</th><th>GDD</th><th>Días reales</th></tr></thead><tbody>${meses.map(m => { const ds = cl.filter(d => E.month(d.fecha) === m); return `<tr><td>${E.MESES[m]}</td><td>${n0(E.sum(ds.map(d => d.eto)))}</td><td>${n0(E.mean(ds.map(d => d.eto)), 2)}</td><td>${n0(E.sum(ds.map(d => d.evap)))}</td><td>${n0(E.sum(ds.map(d => d.pp || 0)), 1)}</td><td>${n0(E.mean(ds.map(d => d.tmed)), 1)}</td><td>${n0(E.sum(ds.map(d => d.gdd || 0)))}</td><td>${ds.filter(d => d.origen.startsWith('real')).length}</td></tr>`; }).join('')}</tbody></table></div>`)}
        <div id="clima-gestion"></div>
        <div class="row"><button class="btn sm" id="b-climcsv">${ico('bajar')} Descargar clima (CSV)</button>${dias.length ? `<button class="btn sm ghost" id="b-climdel">${ico('basura')} Borrar datos de clima</button>` : ''}</div>`;
      C.chart($('#ch-eto'), { x: cl.map(d => E.fmtCorta(d.fecha)), xFull: cl.map(d => d.fecha + ' · ' + (d.pron ? 'pronóstico' : d.origen)), height: 280, yLabel: 'mm/día', y2Label: 'GDD acumulados',
        series: [{ name: 'ETo real', type: 'bar', color: COL.eto, values: cl.map(d => d.origen.startsWith('real') ? d.eto : NaN) }, { name: 'ETo proyectada (promedio)', type: 'bar', color: COL.etoProy, values: cl.map(d => d.origen.startsWith('real') ? NaN : d.eto) }, { name: 'Lluvia (mm, hacia abajo)', type: 'bar', color: COL.agua, values: cl.map(d => d.pp ? -d.pp : NaN) }, { name: 'GDD acumulados', type: 'line', axis: 'y2', color: COL.riego, values: gddAc }] });
      $('#b-climcsv').onclick = () => IO.download('clima_' + (P.finca.nombre || 'finca') + '.csv', '﻿' + IO.toCSV([['fecha', 'tmax', 'tmin', 'tmed', 'hr', 'rs_MJ', 'u2_ms', 'pp_mm', 'eto_mm', 'origen']].concat(cl.map(d => [d.fecha, d.tmax ?? '', d.tmin ?? '', n0(d.tmed, 1), d.hr ?? '', n0(d.rs, 1), d.u2 ?? '', d.pp ?? '', n0(d.eto, 2), d.pron ? 'pronóstico' : d.origen]))), 'text/csv');
      const bd = $('#b-climdel'); if (bd) bd.onclick = () => A.eliminar220({ texto: '¿Borrar todos los datos de clima cargados?', txt: 'Borrar', msg: 'Datos de clima borrados', bit: 'Borró todos los datos de clima', zona: 'clima', hacer: () => { P.clima = { fuente: '', dias: [] }; }, render: () => this.salidas(el) });
      const gc = document.getElementById('clima-gestion'); if (gc) { gc.innerHTML = A.cardClimaGestion(); A.enlazarClimaGestion(gc, () => this.salidas(el)); }
    }
  };
  /* ---- Estaciones automáticas (archivos data/clima generados a diario por GitHub Actions) ---- */
  let indiceEst = null;
  // Índices de estaciones: CEAZA-Met (siempre) y red nacional INIA (cuando el servidor con clave esté activo)
  const INDICES = [{ url: 'data/clima/estaciones.json', base: '', red: 'CEAZA-Met' }, { url: 'data/clima/inia/estaciones.json', base: 'inia/', red: 'INIA', opcional: true }];
  async function cargarIndiceEstaciones() {
    if (indiceEst) return indiceEst;
    const todas = []; let actualizado = ''; let hayInia = root.CREA_INIA === true; // el índice INIA solo se pide cuando existe (el índice principal trae «inia: true» o la página define CREA_INIA)
    for (const ix of INDICES) {
      if (ix.opcional && !hayInia) continue;
      let r; try { r = await fetch(ix.url, { cache: 'no-cache' }); } catch (e) { if (ix.opcional) continue; throw e; }
      if (!r.ok) { if (ix.opcional) continue; throw new Error('respuesta ' + r.status); }
      const j = await r.json(); if (!j || !Array.isArray(j.estaciones)) { if (ix.opcional) continue; throw new Error('formato inesperado'); }
      if (j.actualizado > actualizado) actualizado = j.actualizado;
      if (j.inia === true) hayInia = true;
      j.estaciones.forEach(e => todas.push(Object.assign({}, e, { red: e.red || ix.red, archivo: ix.base + (e.archivo || e.cod + '.json') })));
    }
    // Si una misma estación viene de dos redes (p. ej. INIA publicada también por CEAZA), se deja la de INIA
    const fuera = new Set();
    todas.forEach((a, i) => todas.forEach((b, k) => { if (i !== k && a.red === 'INIA' && b.red !== 'INIA' && distKm(a.lat, a.lon, b.lat, b.lon) < 0.5) fuera.add(k); }));
    indiceEst = { actualizado, estaciones: todas.filter((e, i) => !fuera.has(i)) };
    return indiceEst;
  }
  function distKm(a, b, c, d) { const R = 6371, t = Math.PI / 180, x = Math.sin((c - a) * t / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
  async function descargarEstacion(cod) {
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(cod)) throw new Error('código de estación no válido');
    let archivo = cod + '.json';
    try { const ix = await cargarIndiceEstaciones(); const e = ix.estaciones.find(x => x.cod === cod); if (e && e.archivo) archivo = e.archivo; } catch (e) { /* usa el nombre por defecto */ }
    if (!/^(inia\/)?[A-Za-z0-9_-]{1,20}\.json$/.test(archivo)) throw new Error('archivo de estación no válido');
    const r = await fetch(`data/clima/${archivo}`, { cache: 'no-cache' });
    if (!r.ok) throw new Error('respuesta ' + r.status);
    const j = await r.json(); const col = j.columnas || ['fecha', 'tmin', 'tmax', 'tmed', 'hr', 'rs', 'u2', 'pp', 'eto'];
    const dias = (j.dias || []).filter(f => Array.isArray(f) && /^\d{4}-\d{2}-\d{2}$/.test(f[0])).map(f => { const d = { fecha: f[0] }; col.forEach((k, i) => { if (i > 0 && typeof f[i] === 'number' && isFinite(f[i])) d[k] = f[i]; }); return d; });
    return { meta: j, dias };
  }
  /** Conecta la finca a una estación: carga sus datos y la recuerda para actualizar sola */
  A.usarEstacion = async function (cod, op) {
    op = op || {}; const P = A.P;
    const { meta, dias } = await descargarEstacion(cod);
    const sintetico = /sint[eé]tico/i.test(P.clima.fuente || '');
    if (op.reemplazar || (op.auto && sintetico)) P.clima = { fuente: '', dias: [] };
    const fuente = `Estación ${meta.nombre} (${meta.cod}) · CEAZA-Met/INIA`;
    // asignación automática: no pisa días que el usuario ya cargó (solo completa los que faltan)
    const ya = new Set((P.clima.dias || []).filter(d => !d.pron).map(d => d.fecha));
    fusionarClima(op.auto ? dias.filter(d => !ya.has(d.fecha)) : dias, fuente);
    P.clima.estacionManual = !!op.manual; if (op.manual) P.clima.estacionConfirmada = cod; A.temp.horaCache = {};
    P.clima.estacionAuto = cod; P.clima.estacionNombre = meta.nombre; P.clima.estacionActualizada = meta.actualizado;
    if (isFinite(+meta.alt) && meta.alt > 0 && !P.finca._elevManual) P.finca.elev = Math.round(meta.alt);
    A.procesarSondas(); A.cambio();
    return dias.length;
  };
  /* ---- Estación automática: la más cercana (activa) al centroide de los sectores ---- */
  const DIAS_SIN_DATOS = 3;
  function puntoFinca() {
    const P = A.P, G = root.Geo, pts = [];
    (P.sectores || []).forEach(s => { const c = s.geom && G && G.centroide(s.geom); if (c && isFinite(c[0]) && isFinite(c[1])) pts.push(c); });
    if (pts.length) return { lat: pts.reduce((a, c) => a + c[1], 0) / pts.length, lon: pts.reduce((a, c) => a + c[0], 0) / pts.length };
    return { lat: +P.finca.lat, lon: +P.finca.lon };
  }
  const diasDesde = f => f ? (Date.now() - Date.parse(String(f).slice(0, 10) + 'T12:00:00Z')) / 864e5 : 1e9;
  const activa = e => e.n > 30 && diasDesde(e.hasta) <= DIAS_SIN_DATOS;
  /** Estación activa más cercana al punto; null si no hay a < 150 km */
  A.estacionCercana = async function (pt) {
    const idx = await cargarIndiceEstaciones(); pt = pt || puntoFinca();
    if (!isFinite(pt.lat) || !isFinite(pt.lon)) return null;
    let mejor = null;
    idx.estaciones.forEach(e => { if (!activa(e)) return; const km = distKm(pt.lat, pt.lon, e.lat, e.lon); if (km <= 150 && (!mejor || km < mejor.km)) mejor = Object.assign({}, e, { km }); });
    return mejor;
  };
  /** Asigna sola la estación si no hay, si la actual lleva > 3 días sin datos o si dejó de ser la más cercana (y no es manual) */
  A.asignarEstacion = async function () {
    const P = A.P; if (!P || !P.clima) return false;
    if (A.asegurarUbicacion) A.asegurarUbicacion();
    if (P.finca.ubicada === false) return false; // sin ubicar el predio no se asigna estación (v2.22)
    const pt = puntoFinca(); A.temp.refEst = pt;
    let cand, idx; try { idx = await cargarIndiceEstaciones(); cand = await A.estacionCercana(pt); } catch (e) { return false; }
    if (!cand) return false;
    const cur = P.clima.estacionAuto, info = cur && idx.estaciones.find(e => e.cod === cur);
    const caida = !!cur && (!info || diasDesde(info.hasta) > DIAS_SIN_DATOS);
    if (cur && !caida && (P.clima.estacionManual || cur === cand.cod)) return false;
    await A.usarEstacion(cand.cod, { auto: true });
    if (cur && caida) toast(`La estación anterior lleva más de ${DIAS_SIN_DATOS} días sin datos: ahora se usa ${cand.nombre}.`);
    return true;
  };
  /** Si se dibujan o mueven sectores, revisa si la estación automática sigue siendo la más cercana */
  let tRev = null;
  A.revisarEstacion = function () {
    const P = A.P; if (!P || !P.clima || P.clima.estacionManual || !A.temp.estacionRevisada) return;
    clearTimeout(tRev);
    tRev = setTimeout(() => {
      const pt = puntoFinca(), r = A.temp.refEst;
      if (!r || distKm(pt.lat, pt.lon, r.lat, r.lon) < 0.3) return;
      A.asignarEstacion().then(c => { if (c) { A.pintarEstacionActual(); A.llenarAhora($('#view')); } });
    }, 1500);
  };
  /** Al abrir la plataforma: asigna la estación y agrega los días nuevos (una vez por sesión) */
  A.actualizarEstacionAuto = async function () {
    const P = A.P; if (!P || !P.clima || A.temp.estacionRevisada === P.id) return;
    A.temp.estacionRevisada = P.id;
    try { await A.asignarEstacion(); } catch (e) { console.warn('Asignar estación', e); }
    if (!P.clima.estacionAuto) return;
    try {
      const ult = (P.clima.dias || []).reduce((m, d) => d.fecha > m ? d.fecha : m, '');
      const { meta, dias } = await descargarEstacion(P.clima.estacionAuto);
      const nuevos = dias.filter(d => d.fecha > E.addDays(ult || '1900-01-01', -5));
      if (nuevos.length) { fusionarClima(nuevos, `Estación ${meta.nombre} (${meta.cod}) · CEAZA-Met/INIA`); P.clima.estacionActualizada = meta.actualizado; A.procesarSondas(); A.cambio(); }
    } catch (e) { console.warn('Actualización de estación', e); }
    const v = $('#view'); if (v) { A.pintarEstacionActual(); A.llenarAhora(v); }
  };

  /* ---- Datos horarios (data/clima/hora/<cod>.json, se regeneran cada hora) ---- */
  A.temp.horaCache = A.temp.horaCache || {};
  async function cargarHora(cod, fresco) {
    const c = A.temp.horaCache[cod];
    if (c && !fresco && Date.now() - c.t < 5 * 60000) return c.j;
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(cod)) return null;
    let base = '';
    try { const ix = await cargarIndiceEstaciones(); const e = ix.estaciones.find(x => x.cod === cod); if (e && /^inia\//.test(e.archivo || '')) base = 'inia/'; } catch (e) { /* sin índice */ }
    let j = null;
    try { const r = await fetch(`data/clima/${base}hora/${cod}.json?t=${Math.floor(Date.now() / 6e5)}`, { cache: 'no-store' }); if (r.ok) j = await r.json(); } catch (e) { /* sin red */ }
    if (j && (!Array.isArray(j.h) || !Array.isArray(j.cols))) j = null;
    A.temp.horaCache[cod] = { j, t: Date.now() };
    return j;
  }
  const tsHora = t => Date.parse(t + ':00-04:00'); // CEAZA-Met entrega UTC-4 fijo
  function haceTxt(ms) { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h ${m % 60} min`; }
  const fmtHora = t => t.slice(8, 10) + '-' + t.slice(5, 7) + '-' + t.slice(0, 4) + ' ' + t.slice(11, 16);
  /** Resumen "ahora" de un archivo horario: últimos valores, lluvia y ETo acumulada del día */
  A.resumenAhora = function (j) {
    const col = j.cols, filas = j.h.map(f => { const o = {}; col.forEach((k, i) => { o[k] = f[i]; }); return o; }).filter(f => f.t);
    if (!filas.length) return null;
    const ult = filas[filas.length - 1], dia = ult.t.slice(0, 10);
    const val = k => { for (let i = filas.length - 1; i >= Math.max(0, filas.length - 4); i--) if (typeof filas[i][k] === 'number') return filas[i][k]; return null; };
    const hoy = filas.filter(f => f.t.slice(0, 10) === dia);
    const pp = hoy.some(f => typeof f.pp === 'number') ? hoy.reduce((a, f) => a + (f.pp || 0), 0) : null;
    let eto = null;
    if (E.etoHoraria) {
      const r = E.etoHoraria(filas.map(f => Object.assign({ fecha: f.t }, f)), +j.lat, +j.lon, +j.alt || 0, 60), ok = r.map((x, i) => x != null && filas[i].t.slice(0, 10) === dia ? x : null).filter(x => x != null);
      if (ok.length >= Math.max(1, hoy.length * 0.7)) eto = ok.reduce((a, b) => a + b, 0);
    }
    return { ta: val('ta'), hr: val('hr'), u2: val('u2'), rs: val('rs'), pp, eto, t: ult.t, ms: tsHora(ult.t), nombre: j.nombre };
  };
  /** Tarjeta "Ahora en <estación>" (se rellena con A.llenarAhora) */
  A.ahoraCard = () => `<div data-ahora></div>`;
  A.llenarAhora = async function (root_) {
    const P = A.P, box = root_ && root_.querySelector('[data-ahora]'); if (!box || !P || !P.clima) return;
    const cod = P.clima.estacionAuto; if (!cod) { box.innerHTML = ''; return; }
    const j = await cargarHora(cod, box.dataset.fresco === '1');
    if (!document.body.contains(box)) return;
    let r = null; try { r = j && A.resumenAhora(j); } catch (e) { console.warn('Ahora', e); }
    if (!r) { box.innerHTML = card(`${ico('clima')} Ahora en ${esc(P.clima.estacionNombre || cod)}`, '<p class="muted small">Esta estación no tiene datos horarios recientes. Se muestran solo los datos diarios.</p>'); return; }
    const f = (v, d, u) => v == null ? '<span class="muted">–</span>' : `${n0(v, d)} <small>${u}</small>`;
    const viejo = Date.now() - r.ms > 6 * 36e5;
    box.innerHTML = card(`${ico('clima')} Ahora en ${esc(r.nombre || P.clima.estacionNombre || cod)}`, `<div class="kpis ahora">
      <div class="kpi"><div><small>Temperatura</small><b>${f(r.ta, 1, '°C')}</b></div></div>
      <div class="kpi"><div><small>Humedad</small><b>${f(r.hr, 0, '%')}</b></div></div>
      <div class="kpi"><div><small>Viento (2 m)</small><b>${f(r.u2, 1, 'm/s')}</b></div></div>
      <div class="kpi"><div><small>Radiación</small><b>${f(r.rs, 0, 'W/m²')}</b></div></div>
      <div class="kpi"><div><small>Lluvia del día</small><b>${f(r.pp, 1, 'mm')}</b></div></div>
      <div class="kpi"><div><small>ETo acumulada hoy</small><b>${f(r.eto, 1, 'mm')}</b></div></div></div>
      <p class="small ${viejo ? 'aviso sol' : 'muted'}" data-ahora-hora>Último dato ${esc(fmtHora(r.t))} (${haceTxt(r.ms)})${viejo ? ' · la estación no está reportando' : ''}. Se actualiza cada hora.</p>`, { cls: 'ahora-card' });
  };
  /** Línea "Estación: X (red) a N km · último dato …" con botón Cambiar */
  A.pintarEstacionActual = async function () {
    const P = A.P, box = $('#est-actual'); if (!box || !P || !P.clima) return;
    const cod = P.clima.estacionAuto;
    if (!cod) { box.innerHTML = `<p class="aviso small" data-est-linea>Buscando la estación más cercana a tu campo…</p>`; return; }
    let ix, e = null, j = null;
    try { ix = await cargarIndiceEstaciones(); e = ix.estaciones.find(x => x.cod === cod); j = await cargarHora(cod); } catch (er) { /* sin red */ }
    if (!document.body.contains(box)) return;
    const pt = puntoFinca(), km = e ? distKm(pt.lat, pt.lon, e.lat, e.lon) : null;
    let r = null; try { r = j && A.resumenAhora(j); } catch (e) { /* solo se omite la hora */ }
    const ult = r ? fmtHora(r.t) : (e && e.hasta ? e.hasta + ' (diario)' : '–'), pend = A.estacionPendiente && A.estacionPendiente(P);
    box.innerHTML = `<div class="aviso verde row wrap" data-est-linea style="align-items:center;gap:.6rem"><span><b>Estación:</b> ${esc((e && e.nombre) || P.clima.estacionNombre || cod)} (${esc((e && e.red) || 'CEAZA-Met')})${km != null ? ` a ${n0(km, 1)} km` : ''} · último dato ${esc(ult)}${P.clima.estacionManual ? ' · elegida por ti' : ' · asignada automáticamente'}</span>${pend ? '<button class="btn sm primary" id="b-est-confirmar" type="button">Confirmar esta estación</button>' : ''}<button class="btn sm" id="b-est-cambiar">Cambiar</button></div>${pend ? '<p class="aviso sol small">La estación se asignó sola por cercanía a tu predio. Confírmala con un clic (o cámbiala) para dar por listo el paso «Carga el clima».</p>' : ''}`;
    const bc = $('#b-est-confirmar'); if (bc) bc.onclick = () => A.confirmarEstacion();
    $('#b-est-cambiar').onclick = () => { const l = $('#est-lista'); if (l) { l.scrollIntoView({ behavior: 'smooth', block: 'center' }); l.classList.add('resaltar'); setTimeout(() => l.classList.remove('resaltar'), 2500); } };
  };
  // la tarjeta vuelve a leer el archivo cada 30 min mientras la plataforma está abierta
  function refrescarAhora() {
    const v = $('#view'); if (!v || document.visibilityState === 'hidden' || !A.P) return;
    const b = v.querySelector('[data-ahora]'); if (!b) return;
    b.dataset.fresco = '1'; A.llenarAhora(v).then(() => { b.dataset.fresco = ''; if (A.vista === 'clima') A.pintarEstacionActual(); });
  }
  setInterval(refrescarAhora, 30 * 60000);
  document.addEventListener('visibilitychange', () => { const c = A.temp.horaCache; if (document.visibilityState === 'visible' && A.P && A.P.clima && c && c[A.P.clima.estacionAuto] && Date.now() - c[A.P.clima.estacionAuto].t > 30 * 60000) refrescarAhora(); });

  function fusionarClima(dias, fuente) {
    const P = A.P, map = new Map((P.clima.dias || []).map(d => [d.fecha, d]));
    dias.forEach(d => { const prev = map.get(d.fecha); if (prev && prev.pron === undefined && d.pron) return; map.set(d.fecha, Object.assign({}, d.pron ? {} : prev, d)); });
    P.clima.dias = [...map.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
    P.clima.fuente = P.clima.fuente && !P.clima.fuente.includes(fuente) ? P.clima.fuente + ' + ' + fuente : fuente;
  }

  /* ================= SONDAS ================= */
  A.vistas.sondas = {
    render(el) {
      const P = A.P;
      el.innerHTML = cab('Sondas de humedad (capacitancia)', 'Carga el histórico de tus sondas (DropControl, Wiseconn, Sentek, etc.). La plataforma calcula el consumo diario fuera de riegos, las líneas de gestión (NLL, CCS, PR) y el factor de irrigación FI = ETc sonda / ETo.', `<button class="btn primary" id="b-son">${ico('subir')} Agregar sonda (CSV / Excel)</button>`) +
        (P.sondas.length ? P.sondas.map((s, i) => `<div data-son="${i}"></div>`).join('') : card('', `<div class="vacio">${ico('sondas', 'xl')}<h3>Sin sondas cargadas</h3><p>Exporta el histórico desde tu plataforma de sondas como CSV o Excel. Debe tener fecha/hora y la humedad de cada profundidad (o la suma del perfil en mm).</p></div>`));
      $('#b-son').onclick = () => this.importar();
      this.salidas(el);
    },
    async importar() {
      const P = A.P, f = await pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
      let t; try { t = await IO.readTable(f); } catch (e) { return toast(e.message, 'error'); }
      const m = await A.mapearColumnas(t, [
        { k: 'fecha', label: 'Fecha (o fecha y hora)', req: true, regs: [/fecha|date|timestamp|tiempo|time/] },
        { k: 'hora', label: 'Hora (si viene aparte)', regs: [/^hora$|^time$/] },
        { k: 'cols', label: 'Columnas de humedad (selecciona varias con Ctrl)', req: true, multi: true, regs: [/hum|vwc|sens|\d+ ?cm|%|suma|sum|total|perfil|swc|moist/] }
      ], 'Importar sonda', `<div class="fgrid"><label class="fld"><span>Nombre</span><input data-x="nombre" value="${esc(f.name.replace(/\.\w+$/, ''))}"></label><label class="fld"><span>Sector</span><select data-x="sector">${P.sectores.map(s => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')}<option value="">— sin asignar —</option></select></label><label class="fld"><span>Unidad de las columnas</span><select data-x="unidad"><option value="pct">% volumétrico por sensor</option><option value="mm">mm (ya es suma del perfil)</option></select></label><label class="fld"><span>Espesor que representa cada sensor (cm)</span><input data-x="esp" value="10"><small>Ej.: sensores cada 10 cm → 10. Solo para %.</small></label></div>`);
      if (!m) return;
      const esp = (E.num(m.extra.esp) || 10) * 10;
      const lect = [];
      t.rows.forEach(r => { const ts = E.parseFecha(m.hora >= 0 ? `${r[m.fecha]} ${r[m.hora]}` : r[m.fecha]); if (!ts) return; const vs = m.cols.map(c => E.num(r[c])); if (vs.some(v => !isFinite(v))) return; const mm = m.extra.unidad === 'mm' ? E.sum(vs) : E.sum(vs.map(v => v / 100 * esp)); lect.push({ t: ts, mm: +mm.toFixed(2), p: vs.map(v => +(m.extra.unidad === 'mm' ? v : v / 100 * esp).toFixed(2)) }); });
      if (lect.length < 48) return toast('Muy pocas lecturas válidas (' + lect.length + '). Revisa las columnas.', 'error');
      P.sondas.push({ id: S.uid(), nombre: m.extra.nombre || 'Sonda', sectorId: m.extra.sector, archivo: f.name, unidad: 'mm', lecturas: lect.sort((a, b) => a.t - b.t), columnas: m.cols.map(c => t.headers[c]), esp, unidadOrigen: m.extra.unidad });
      A.procesarSondas(); A.cambio(); this.render($('#view')); A.enlazar($('#view'));
      toast(`${lect.length.toLocaleString('es-CL')} lecturas importadas`);
    },
    salidas(el) {
      const P = A.P, R = A.R, i0 = A.semanaHoy();
      P.sondas.forEach((s, i) => {
        const box = $(`[data-son="${i}"]`, el); if (!box) return;
        const sec = P.sectores.find(x => x.id === s.sectorId);
        const dsec = R.dem.sectores.find(x => x.id === s.sectorId);
        const etcDia = dsec ? dsec.semanas[i0].etcAj / 7 : NaN;
        const fr = s.lineas ? E.frecuenciaSonda(s.lineas, etcDia, sec ? E.ppSistema(sec) : 2.27) : null;
        const M = mesesTemp();
        box.innerHTML = card(`${ico('sondas')} ${esc(s.nombre)}`, `
          <div class="fgrid">${fld('Nombre', 'nombre', { type: 'text', obj: s })}${fld('Sector', 'sectorId', { obj: s, options: [['', '— sin asignar —']].concat(P.sectores.map(x => [x.id, x.nombre])) })}
          ${fld('Nivel de lleno NLL', 'lineas.nll', { obj: s, unit: 'mm', help: 'Agua máxima sin percolación. Define el tiempo de riego.' })}${fld('Capacidad de campo sonda CCS', 'lineas.ccs', { obj: s, unit: 'mm', help: 'Valor estable tras el drenaje post riego. Agua máxima disponible para la planta.' })}${fld('Punto de recarga PR', 'lineas.pr', { obj: s, unit: 'mm', help: 'Inicio de estrés hídrico. Define la frecuencia de riego.' })}</div>
          <p class="muted small">${n0(s.nLecturas)} lecturas · ${s.desde} → ${s.hasta}.${s.etoRespaldo ? ` <span class="chip sol sm">${s.etoRespaldo} días sin clima real: FI calculado con ETo promedio</span>` : ''} Sugeridas: NLL ${n0(s.lineasSugeridas && s.lineasSugeridas.nll, 1)} · CCS ${n0(s.lineasSugeridas && s.lineasSugeridas.ccs, 1)} · PR ${n0(s.lineasSugeridas && s.lineasSugeridas.pr, 1)} mm <button class="btn sm ghost" data-sug="${i}">Usar sugeridas</button></p>
          <details class="plegable222"><summary>Ver el gráfico simple del perfil (es el mismo total que «Sumado», en la vista tipo DropControl de abajo)</summary><div id="ch-son-${i}"></div></details>
          <div class="grid2"><div><h4>Consumo diario (ETc sonda) vs ETo</h4><div id="ch-cons-${i}"></div></div>
          <div><h4>Factor de irrigación mensual (Ec. 11)</h4><table class="tbl compacta"><thead><tr><th>Mes</th><th>FI calculado</th><th>Ajuste manual</th></tr></thead><tbody>${M.map(m => `<tr><td>${E.MESES[m]}</td><td>${s.fiCalculado && s.fiCalculado[m] != null ? n0(s.fiCalculado[m], 3) : '<span class="muted">Sin datos</span>'}</td><td><input type="number" step="0.01" data-fia="${i}" data-m="${m}" value="${s.fiAjuste && s.fiAjuste[m] != null ? s.fiAjuste[m] : ''}" placeholder="–"></td></tr>`).join('')}</tbody></table>
          ${fr ? `<div class="aviso agua small"><b>Con las líneas de gestión, esta semana:</b> lámina NLL−PR = ${n0(fr.lamina, 1)} mm → riegos de ${hm(fr.horasRiego)} h, cada ${n0(fr.diasEntreRiegos, 1)} días (ETc ${n0(etcDia, 2)} mm/d).</div>` : ''}
          ${sec ? `<p class="small">Para usar el FI en <b>${esc(sec.nombre)}</b>, elige el método "Factor irrigación (sonda)" en Sectores.</p>` : ''}</div></div>
          <div class="row wrap pc-fila"><label class="fld inline"><span>Quitar lecturas desde</span><input type="date" data-sqd="${i}" value="${esc(s.desde || '')}"></label><label class="fld inline"><span>hasta</span><input type="date" data-sqh="${i}" value="${esc(s.desde || '')}"></label><button class="btn sm" data-sq="${i}">${ico('basura')} Quitar lecturas</button><button class="btn sm ghost" data-sdel="${i}">${ico('basura')} Eliminar sonda</button></div>`);
        A.enlazar(box, s, () => { A.procesarSondas(); A.cambio(); });
        // gráfico perfil (submuestreado)
        const L = s.lecturas || [], paso = Math.max(1, Math.ceil(L.length / 1200));
        const pts = []; for (let k = 0; k < L.length; k += paso) { const sl = L.slice(k, k + paso); pts.push({ t: sl[0].t, mm: E.mean(sl.map(r => r.mm)) }); }
        C.chart($(`#ch-son-${i}`), { x: pts.map(p => E.fmtCorta(E.iso(p.t))), xFull: pts.map(p => new Date(p.t).toISOString().slice(0, 16).replace('T', ' ')), height: 260, yLabel: 'mm en el perfil', noZero: true, legend: true, fmtDec: 1,
          series: [{ name: 'Humedad del perfil', type: 'line', color: COL.agua, width: 1.6, values: pts.map(p => p.mm) }],
          hlines: s.lineas ? [{ y: s.lineas.nll, label: 'NLL', color: COL.nll }, { y: s.lineas.ccs, label: 'CCS', color: COL.riego }, { y: s.lineas.pr, label: 'PR', color: COL.deficit }] : [] });
        const dd = (s.fiFilas || []).filter(f => isFinite(f.etc));
        C.chart($(`#ch-cons-${i}`), { x: dd.map(f => E.fmtCorta(f.fecha)), xFull: dd.map(f => f.fecha), height: 220, yLabel: 'mm/día', y2Label: 'FI', fmtDec: 2,
          series: [{ name: 'Consumo sonda', type: 'bar', color: COL.agua, values: dd.map(f => f.etc) }, { name: 'ETo', type: 'line', color: COL.eto, values: dd.map(f => f.eto) }, { name: 'FI', type: 'line', axis: 'y2', color: COL.riego, dash: '4 3', values: dd.map(f => f.fi) }] });
      });
      $$('[data-sug]', el).forEach(b => b.onclick = () => { const s = P.sondas[+b.dataset.sug], l = s.lineasSugeridas; s.lineas = { nll: +l.nll.toFixed(1), ccs: +l.ccs.toFixed(1), pr: +l.pr.toFixed(1) }; A.procesarSondas(); A.cambio(); });
      $$('[data-fia]', el).forEach(inp => inp.onchange = () => { const s = P.sondas[+inp.dataset.fia]; s.fiAjuste = s.fiAjuste || {}; if (inp.value === '') delete s.fiAjuste[inp.dataset.m]; else s.fiAjuste[inp.dataset.m] = E.num(inp.value); A.procesarSondas(); A.cambio(); });
      $$('[data-sq]', el).forEach(b => b.onclick = () => A.quitarLecturasSonda(+b.dataset.sq, $(`[data-sqd="${b.dataset.sq}"]`, el).value, $(`[data-sqh="${b.dataset.sq}"]`, el).value, () => { this.render(el); A.enlazar(el); }));
      $$('[data-sdel]', el).forEach(b => b.onclick = () => { const k = +b.dataset.sdel, s = P.sondas[k]; if (!s) return; A.eliminar220({ texto: `¿Eliminar la sonda <b>${esc(s.nombre)}</b> y sus ${n0(s.nLecturas || (s.lecturas || []).length)} lecturas?`, msg: `Sonda «${s.nombre}» eliminada`, bit: `Eliminó la sonda «${s.nombre}»`, zona: 'sondas', hacer: () => { P.sondas.splice(k, 1); A.procesarSondas && A.procesarSondas(); }, alDeshacer: () => A.procesarSondas && A.procesarSondas(), render: () => { this.render(el); A.enlazar(el); } }); });
    }
  };

  /* ================= AGUA DISPONIBLE (OFERTA) ================= */
  /** Aviso de la vista Agua: valores de ejemplo (tesis) o datos que faltan */
  function avisoOferta(o) {
    if (o.ejemplo) return `<div class="aviso sol" id="aviso-ejemplo"><b>Valores de ejemplo.</b> Estas acciones, desmarque, pozo y tranque son los del predio de la tesis (Ovalle), no los tuyos. Reemplázalos por los de tu predio o <button type="button" class="btn sm" id="b-of-blanco">Empezar en blanco</button> <button type="button" class="btn sm ghost" id="b-of-mios">Ya son los míos</button></div>`;
    const falta = [];
    const vac = x => x === '' || x == null || !isFinite(+x);
    if (vac(o.acciones) || !(+o.acciones > 0)) falta.push('acciones de agua');
    if ((o.modoCanal || 'turnos') === 'turnos' && (vac(o.desmarque) || vac(o.horasTurno))) falta.push('desmarque y horas de turno');
    if (vac(o.efConduccion)) falta.push('eficiencia de conducción');
    return falta.length ? `<div class="aviso sol" id="aviso-oferta-vacia"><b>Falta ingresar tu agua:</b> ${falta.join(', ')}. Mientras tanto la oferta del canal vale 0 y no se calcula si el agua alcanza. Pozo y tranque son opcionales.</div>` : '';
  }
  A.vistas.agua = {
    render(el) {
      const P = A.P, o = P.oferta, M = mesesTemp();
      P._aguaRevisada = true;
      el.innerHTML = cab('Agua disponible (oferta)', 'Oferta neta = canal (acciones × l/s × desmarque × eficiencia de conducción × horas de turno) + pozo − evaporación del tranque. Usa los botones + / − o los valores rápidos; todo se recalcula al instante.') +
        `<div data-aviso-oferta>${avisoOferta(o)}</div><div data-out="kpis" class="kpis"></div>
        <div class="grid2">
        ${card(`${ico('agua')} Canal · acciones de agua`, `
          <div class="seg">${[['turnos', 'Desmarque y turnos'], ['ls', 'Caudal continuo + prorrata'], ['m3', 'Volumen por acción (m³)']].map(([k, t]) => `<label class="${(o.modoCanal || 'turnos') === k ? 'on' : ''}"><input type="radio" name="modo" value="${k}" ${(o.modoCanal || 'turnos') === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
          <div class="fgrid">${fld('Acciones de agua', 'oferta.acciones', { stepper: true, ph: 'Ej. 34', step: 1, min: 0, presets: [10, 20, 34, 50, 70, 100], unitPre: '', help: 'Acciones inscritas en el Registro Público de la DGA o en la comunidad de aguas. Si cambian en algún mes (arriendos), edítalo en la tabla de abajo.' })}
          ${(o.modoCanal || 'turnos') !== 'm3' ? fld('Caudal por acción', 'oferta.lsPorAccion', { stepper: true, step: 0.1, min: 0, unit: 'l/s', presets: [0.5, 1, 1.5, 2], unitPre: '', help: 'En la zona la acción equivale a 1 l/s (0,001 m³/s).' }) : fld('Volumen por acción en la temporada', 'oferta.m3PorAccion', { stepper: true, step: 100, min: 0, unit: 'm³', help: 'Volumen asignado por acción para la temporada (acta de la Junta de Vigilancia).' })}
          ${(o.modoCanal || 'turnos') === 'turnos' ? fld('Desmarque', 'oferta.desmarque', { stepper: true, ph: 'Ej. 12,5', step: 0.5, min: 0, max: 100, unit: '%', presets: [5, 10, 12.5, 15, 20, 25, 50, 100], help: 'Porcentaje del derecho que entrega la Junta de Vigilancia (en la planilla 12,5%).' }) + fld('Horas de cada turno', 'oferta.horasTurno', { stepper: true, ph: 'Ej. 10', step: 1, min: 0, max: 24, unit: 'h', presets: [6, 8, 10, 12, 24], unitPre: ' h' }) + fld('Turnos por mes', 'oferta.turnosMes', { stepper: true, step: 1, min: 0, max: 31, ph: 'Todos los días', presets: [4, 8, 15, 30], unitPre: '', help: 'Cuántas veces al mes llega el turno. Vacío = todos los días.' }) : ''}
          ${fld('Eficiencia de conducción', 'oferta.efConduccion', { stepper: true, ph: 'Ej. 60', step: 5, min: 1, max: 100, unit: '%', presets: [45, 55, 60, 75, 89], help: 'Fracción del agua de bocatoma que llega al predio. Canales sin revestir en Chile: 55–60%.' })}</div>
          ${(o.modoCanal || 'turnos') === 'turnos' ? `<div class="formula-box"><code>Q (m³/h) = acciones × l/s por acción × desmarque × Ef. conducción × 3,6</code><br><code>Volumen del mes = Q × horas de turno × turnos del mes</code> <span data-out="qturno"></span></div>` : ''}
          <h4>${(o.modoCanal || 'turnos') === 'turnos' ? 'Ajustes por mes (vacío = valor general)' : o.modoCanal === 'ls' ? 'Prorrata y turnos por mes' : 'Distribución mensual del volumen'}</h4>
          <div class="tabla-wrap"><table class="tbl compacta meses"><thead><tr><th></th>${M.map(m => `<th>${E.MESES[m]}</th>`).join('')}</tr></thead><tbody>
          ${(o.modoCanal || 'turnos') === 'turnos' ? [['acciones', 'Acciones', 1, o.acciones], ['desmarque', 'Desmarque %', 0.5, o.desmarque], ['horas', 'Horas turno', 1, o.horasTurno], ['turnos', 'Turnos/mes', 1, o.turnosMes === '' || o.turnosMes == null ? 'todos' : o.turnosMes]].map(([k, t, st, ph]) => `<tr><td>${t}</td>${M.map(m => `<td>${A.miniSt(`oferta.turnos.${m}.${k}`, ((o.turnos || {})[m] || {})[k], st, ph)}</td>`).join('')}</tr>`).join('') + `<tr class="tot"><td>m³ al predio</td>${M.map(m => `<td data-mes-m3="${m}"></td>`).join('')}</tr>`
          : o.modoCanal === 'ls' ? `<tr><td>Prorrata %</td>${M.map(m => `<td>${A.miniSt(`oferta.prorrataMensual.${m}`, o.prorrataMensual[m] ?? 100, 5, 100)}</td>`).join('')}</tr>
          <tr><td>Días con turno</td>${M.map(m => `<td>${A.miniSt(`oferta.diasTurnoMes.${m}`, o.diasTurnoMes[m] ?? '', 1, 'todos')}</td>`).join('')}</tr><tr class="tot"><td>m³ al predio</td>${M.map(m => `<td data-mes-m3="${m}"></td>`).join('')}</tr>`
          : `<tr><td>% del volumen</td>${M.map(m => `<td>${A.miniSt(`oferta.distribMensual.${m}`, o.distribMensual[m] ?? 0, 1, 0)}</td>`).join('')}</tr><tr class="tot"><td>m³ al predio</td>${M.map(m => `<td data-mes-m3="${m}"></td>`).join('')}</tr>`}
          </tbody></table></div>${o.modoCanal === 'm3' ? '<p class="small">Suma de la distribución: <span data-out="sumdist"></span></p>' : ''}
          <div class="row wrap"><button class="btn sm" data-todos="1">Aplicar el valor general a todos los meses</button></div>
          <h4>Compras, arriendos o entregas extra</h4><div id="extras"></div><button class="btn sm" id="b-extra">${ico('mas')} Agregar entrega</button>`, { cls: 'span2' })}
        ${A.calTurnosCardHtml ? A.calTurnosCardHtml(o) : ''}
        ${card(`${ico('sondas')} Pozo profundo`, `<div class="fgrid">${fld('Usar pozo', 'oferta.pozo.activo', { type: 'checkbox' })}${fld('Caudal', 'oferta.pozo.ls', { unit: 'l/s', ph: 'Ej. 8' })}${fld('Horas de bombeo por día', 'oferta.pozo.horasDia', { unit: 'h', ph: 'Horas' })}${fld('Días por semana', 'oferta.pozo.diasSemana', { unit: 'd', ph: 'Días' })}
          ${fld('Cuándo usarlo', 'oferta.pozo.uso', { options: [['necesidad', 'Solo cuando falta agua'], ['siempre', 'Siempre (a plena capacidad)']] })}${fld('Máximo de la temporada', 'oferta.pozo.maxTemporada', { unit: 'm³', help: 'Derecho inscrito o límite para no sobreexplotar el acuífero. Vacío = sin límite.' })}${fld('Energía', 'oferta.pozo.kwhM3', { unit: 'kWh/m³', ph: 'Ej. 0,6' })}${fld('Costo energía', 'oferta.pozo.costoKwh', { unit: '$/kWh', ph: 'Ej. 160' })}</div>`)}
        ${card(`${ico('agua')} Tranque intrapredial`, `<div class="fgrid">${fld('Hay tranque', 'oferta.tranque.activo', { type: 'checkbox' })}${fld('Área del espejo de agua', 'oferta.tranque.area', { unit: 'm²', ph: 'Ej. 1500', help: 'A en la Ec. 1. Se usa para la evaporación.' })}${fld('Volumen máximo', 'oferta.tranque.volMax', { unit: 'm³', ph: 'Ej. 6000' })}${fld('Volumen al inicio de temporada', 'oferta.tranque.volIni', { unit: 'm³', ph: 'Ej. 3000' })}</div>
          <p class="muted small">Evaporación (Ec. 1): V = A · E · D / 1000, con E de Penman simplificada de Valiantzas (2006) usando T, HR y radiación del clima cargado.</p>`)}
        </div>
        ${card('Oferta semanal y nivel del tranque', '<div data-out="ch"></div>')}`;
      const bv = $('#b-of-blanco', el); if (bv) bv.onclick = async () => { if (!await confirmar('Se borrarán los valores de ejemplo de la oferta (acciones, desmarque, pozo y tranque) y quedarán en blanco para que ingreses los tuyos.', 'Dejar en blanco')) return; P.oferta = S.ofertaVacia(); A.cambio(); this.render(el); A.enlazar(el); toast('Oferta en blanco: ingresa tus valores'); };
      const bm = $('#b-of-mios', el); if (bm) bm.onclick = () => { delete o.ejemplo; A.cambio(); const a = $('#aviso-ejemplo', el); if (a) a.remove(); };
      $$('input[name=modo]', el).forEach(r => r.onchange = () => { o.modoCanal = r.value; A.cambio(); this.render(el); A.enlazar(el); });
      const bt = $('[data-todos]', el); if (bt) bt.onclick = () => { if ((o.modoCanal || 'turnos') === 'turnos') o.turnos = {}; else if (o.modoCanal === 'ls') { M.forEach(m => { o.prorrataMensual[m] = o.prorrataMensual[M[0]] ?? 100; o.diasTurnoMes[m] = ''; }); } A.cambio(); this.render(el); A.enlazar(el); toast('Meses igualados al valor general'); };
      $('#b-extra').onclick = () => { o.entregasExtra.push({ fecha: P.finca.inicio, m3: 1000, nota: 'Arriendo' }); this.extras(); A.cambio(); };
      if (A.enlazarCalTurnos) A.enlazarCalTurnos(el);
      this.extras(); this.salidas(el);
    },
    extras() {
      const o = A.P.oferta, box = $('#extras'); if (!box) return;
      box.innerHTML = o.entregasExtra.length ? `<table class="tbl compacta"><thead><tr><th>Fecha</th><th>m³ en bocatoma</th><th>Nota</th><th></th></tr></thead><tbody>${o.entregasExtra.map((e, i) => `<tr><td><input type="date" data-b="oferta.entregasExtra.${i}.fecha" value="${e.fecha}"></td><td><input type="number" data-b="oferta.entregasExtra.${i}.m3" value="${e.m3}"></td><td><input data-b="oferta.entregasExtra.${i}.nota" value="${esc(e.nota)}"></td><td><button class="icon-btn" data-xdel="${i}">${ico('basura')}</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Ninguna.</p>';
      A.enlazar(box); $$('[data-xdel]', box).forEach(b => b.onclick = () => { o.entregasExtra.splice(+b.dataset.xdel, 1); this.extras(); A.cambio(); });
    },
    salidas(el) {
      const P = A.P, R = A.R, o = P.oferta, sim = R.sim;
      const canal = E.sum(R.of.map(w => w.canal)), pozoPot = E.sum(R.of.map(w => w.pozo));
      const ef = (o.efConduccion ?? 60) / 100;
      const av = $('[data-aviso-oferta]', el); if (av && !o.ejemplo) av.innerHTML = avisoOferta(o);
      const k = $('[data-out="kpis"]', el);
      if (k) k.innerHTML = `
        <div class="kpi agua">${ico('agua')}<div><small>Entregado en bocatoma</small><b>${n0(canal / ef)} m³</b><span>${n0(o.acciones)} acciones${(o.modoCanal || 'turnos') === 'turnos' ? ' · desmarque ' + n0(o.desmarque, 1) + '%' : ''}</span></div></div>
        <div class="kpi agua">${ico('agua')}<div><small>Llega al predio (canal)</small><b>${n0(canal)} m³</b><span>Pierde ${n0(canal / ef - canal)} m³ en conducción</span></div></div>
        <div class="kpi lila">${ico('sondas')}<div><small>Pozo usado / potencial</small><b>${n0(sim.pozo)} m³</b><span>De ${n0(Math.min(pozoPot, +o.pozo.maxTemporada || Infinity))} m³ posibles${o.pozo.kwhM3 && o.pozo.costoKwh ? ' · $' + n0(sim.pozo * o.pozo.kwhM3 * o.pozo.costoKwh) : ''}</span></div></div>
        <div class="kpi coral">${ico('clima')}<div><small>Evaporación del tranque</small><b>${n0(sim.evap)} m³</b><span>${canal ? n0(sim.evap / canal * 100, 1) : 0}% del agua de canal</span></div></div>`;
      const porMes = {}; R.clima.forEach(d => { const m = E.month(d.fecha); porMes[m] = (porMes[m] || 0) + E.ofertaCanalDia(d.fecha, o); });
      $$('[data-mes-m3]', el).forEach(td => td.innerHTML = `<b>${n0(porMes[td.dataset.mesM3] || 0)}</b>`);
      const qt = $('[data-out="qturno"]', el); if (qt) { const q = (+o.acciones || 0) * (+o.lsPorAccion || 1) * (+o.desmarque || 0) / 100 * ef * 3.6; qt.innerHTML = `<br>Con los valores generales: <b>Q = ${n0(q, 2)} m³/h</b> → <b>${n0(q * (+o.horasTurno || 0))} m³ por turno</b>`; }
      if (A.calTurnosSalida) A.calTurnosSalida(el);
      const sd = $('[data-out="sumdist"]', el); if (sd) { const t = E.sum(mesesTemp().map(m => +o.distribMensual[m] || 0)); sd.innerHTML = `<b class="${Math.abs(t - 100) < 0.5 ? 'ok-t' : 'mal-t'}">${n0(t, 1)}%</b>`; }
      const ch = $('[data-out="ch"]', el);
      if (ch) C.chart(ch, { x: R.semanas.map(w => w.corta), xFull: R.semanas.map(w => `${w.label} · ${w.inicio}`), height: 280, yLabel: 'm³/semana', y2Label: 'm³ en tranque', stacked: true, unit: 'm³',
        series: [{ name: 'Canal (llega al predio)', type: 'bar', color: COL.agua, values: sim.rows.map(r => r.canal) }, { name: 'Pozo usado', type: 'bar', color: COL.pozo, values: sim.rows.map(r => r.pozo) }, { name: 'Evaporación', type: 'bar', color: COL.demanda, opacity: 0.6, values: sim.rows.map(r => -r.evap) }, { name: 'Demanda', type: 'line', color: COL.deficit, dash: '5 4', values: sim.rows.map(r => r.demanda) }, ...(o.tranque.activo ? [{ name: 'Agua en tranque', type: 'area', axis: 'y2', color: COL.tranque, values: sim.rows.map(r => r.almacen) }] : [])] });
    }
  };

  /* ================= DEMANDA Y KC ================= */
  A.vistas.demanda = {
    render(el) {
      const P = A.P, d = P.demanda;
      const vars = [...new Set(P.sectores.map(s => s.variedad).filter(Boolean))];
      d.reglas.personalizada = d.reglas.personalizada || { '_todas': { S1: 100, S2: 90, S3: 70, S4: 50 } };
      el.innerHTML = cab('Demanda y coeficientes de cultivo', 'Cuánta agua necesita el viñedo según cada método de Kc (tabulado, IAF, NDVI y factor de irrigación), comparada con el agua que tienes y con lo que realmente regaste. ETc = Kc · ETo (FAO-56); demanda bruta = (ETc − lluvia efectiva) / eficiencia del riego.') +
        dmHtml(P) +
        `<h3 class="dm-par" style="margin:26px 2px 12px">Parámetros del cálculo</h3>` +
        card('Estrategia de riego', `<div class="estr" data-out="estr"></div>`) +
        `<div class="grid2">
        ${card('Tiempo térmico (grados-día)', `<div class="fgrid">${fld('Método de cálculo', 'demanda.gdd.metodo', { options: Object.entries(E.GDD_METODOS) })}${fld('Temperatura base Tb', 'demanda.gdd.tb', { stepper: true, step: 0.5, unit: '°C', presets: [7, 10], unitPre: '°' })}${fld('Umbral superior Tsup', 'demanda.gdd.tsup', { stepper: true, step: 1, unit: '°C', presets: [30, 35], unitPre: '°', help: 'Solo para los métodos modificado, seno y triángulo (corte horizontal).' })}</div>
          <div class="formula-box" data-out="gddform"></div>
          <div class="fgrid">${fld('Etapas fenológicas según', 'demanda.fenoModo', { options: [['gdd', 'Grados-día acumulados (planilla)'], ['fechas', 'Fechas por variedad']] })}${fld('Considerar postcosecha (fecha de cosecha)', 'demanda.usarCosecha', { type: 'checkbox' })}</div>
          ${(d.fenoModo || 'gdd') === 'gdd' ? `<h4>Umbrales de GDD acumulados desde el inicio de temporada (${S.fechaEnTemporada('08-01', P.finca.inicio) === P.finca.inicio ? '1 de agosto' : E.fmtCorta(P.finca.inicio)})</h4><div class="mes-grid">${['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'].map(k => `<label><span>${k}</span>${A.miniSt('demanda.umbralesGDD.' + k, (d.umbralesGDD || {})[k] ?? E.UMBRALES_GDD[k], 10, E.UMBRALES_GDD[k])}</label>`).join('')}</div>` : ''}
          <div data-out="ch-gdd"></div>`)}
        ${card('Kc tabulado y factor de irrigación por etapa', `<div class="fgrid">${fld('Kc tabulado', 'demanda.kcModo', { options: [['curva', 'Curva vs grados-día (Anexo 2, Fidelibus 2022)'], ['etapa', 'Valor por etapa fenológica (planilla)']] })}${fld('NDVI entre fechas', 'demanda.ndviEscalon', { options: [['true', 'Último valor disponible (planilla)'], ['false', 'Interpolar entre fechas']] })}</div>
          <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Etapa</th>${E.FENO.map(f => `<th>${f}</th>`).join('')}</tr></thead><tbody>
          <tr><td>Kc por etapa</td>${E.FENO.map(f => `<td>${A.miniSt('demanda.kcEtapa.' + f, (d.kcEtapa || {})[f], 0.05, '')}</td>`).join('')}</tr>
          <tr><td>FI por etapa</td>${E.FENO.map(f => `<td>${A.miniSt('demanda.fiEtapa.' + f, (d.fiEtapa || {})[f], 0.05, '')}</td>`).join('')}</tr></tbody></table></div>
          <p class="muted small">El FI por etapa se usa en los sectores con método "factor de irrigación" que no tienen sonda asignada. Los valores de la planilla (0,15 · 0,3 · 0,6 · 0,8 · 1,0 · 0,85) parecen provisorios: reemplázalos por los FI que obtengas de las sondas.</p>`)}
        </div>
        <div class="grid2">
        ${card('Fenología por variedad (fechas)', `<p class="muted small">${(d.fenoModo || 'gdd') === 'gdd' ? 'Ahora las etapas se calculan por grados-día. Estas fechas se usan solo si eliges "Fechas por variedad" o para la postcosecha.' : 'Define las etapas para el riego deficitario y el inicio de los grados-día (brotación).'}</p><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Variedad</th><th>Brotación</th><th>Cuaja</th><th>Envero</th><th>Cosecha</th></tr></thead><tbody>${vars.concat(['_todas']).map(v => { const f = d.fenologia[v] = d.fenologia[v] || Object.assign({}, d.fenologia._todas); return `<tr><td>${v === '_todas' ? 'Otras variedades' : esc(v)}</td>${['brotacion', 'cuaja', 'envero', 'cosecha'].map(k => `<td><input type="date" data-fen="${esc(v)}" data-k="${k}" value="${S.fechaEnTemporada(f[k], P.finca.inicio) || ''}"></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`)}
        ${card('Riego deficitario: % de la ETc por etapa', `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Estrategia · variedad</th>${Object.values(E.ETAPAS).map(t => `<th>${t}</th>`).join('')}</tr></thead><tbody>
          ${vars.filter(v => d.reglas.rdc[v]).concat(['_otra']).map(v => `<tr><td>RDC · ${v === '_otra' ? 'otras' : esc(v)}</td>${['S1', 'S2', 'S3', 'S4'].map(s => `<td><input type="number" data-b="demanda.reglas.rdc.${v}.${s}" value="${(d.reglas.rdc[v] || {})[s] ?? 100}"></td>`).join('')}</tr>`).join('')}
          ${(d.reglas.rdc.Chardonnay) ? `<tr><td colspan="5"><label class="fld inline"><span>RDC · Chardonnay: la etapa «Cuaje → envero» se extiende hasta el (% del envero)</span><input type="number" min="0" max="100" data-b="demanda.reglas.rdc.Chardonnay.enveroHasta" value="${d.reglas.rdc.Chardonnay.enveroHasta ?? ''}" placeholder="Vacío = no extender"></label> <small class="muted">Tesis: 50 % de la ETc desde cuaje completo hasta el 60 % del envero; el resto 100 %. El avance del envero se mide en grados-día.</small></td></tr>` : ''}
          <tr><td>RDS · todas</td>${['S1', 'S2', 'S3', 'S4'].map(s => `<td><input type="number" data-b="demanda.reglas.rds._todas.${s}" value="${d.reglas.rds._todas[s]}"></td>`).join('')}</tr>
          <tr><td>Personalizada · todas</td>${['S1', 'S2', 'S3', 'S4'].map(s => `<td><input type="number" data-b="demanda.reglas.personalizada._todas.${s}" value="${d.reglas.personalizada._todas[s]}"></td>`).join('')}</tr>
          </tbody></table></div><p class="muted small">Proyecto: Malbec 100% pre / 70% post-envero (Shellie, 2019); Pinot Noir 100% / 75% (Kar et al., 2025); Chardonnay 50% desde cuaje completo hasta el 60% del envero y 100% el resto (Basile et al., 2012); RDS 70% pre / 35% post-envero.</p>`)}
        </div>
        <div class="grid2">
        ${card('Curva Kc vs grados-día (Anexo 2)', `<p class="muted small">Kc estacional vs GDD acumulados desde brotación, espaldera 2,13 m (Fidelibus et al., 2022). Valores leídos del gráfico del Anexo 2; ajústalos si tienes la tabla original.</p><div class="kc-tab"><table class="tbl compacta"><thead><tr><th>GDD</th><th>Kc</th><th></th></tr></thead><tbody>${d.kcTabla.map((p, i) => `<tr><td><input type="number" data-b="demanda.kcTabla.${i}.0" value="${p[0]}"></td><td><input type="number" step="0.01" data-b="demanda.kcTabla.${i}.1" value="${p[1]}"></td><td><button class="icon-btn" data-kcdel="${i}">${ico('basura')}</button></td></tr>`).join('')}</tbody></table><button class="btn sm" id="b-kcadd">${ico('mas')} Fila</button></div><div id="ch-kc"></div>`)}
        ${card('Coeficientes de las ecuaciones', `<div class="fgrid">
          ${fld('Ec. 3 Costanza: a', 'demanda.costanza.a', { help: 'AF por brote (cm²) = a · LBP (cm) + b; luego × brotes por planta.' })}${fld('Ec. 3 Costanza: b', 'demanda.costanza.b')}
          ${fld('Ec. 5 Munitz: a', 'demanda.munitz.a')}${fld('Ec. 5 Munitz: b', 'demanda.munitz.b')}
          ${fld('Ec. 6 Al-Bakri: a', 'demanda.ndviKc.a')}${fld('Ec. 6 Al-Bakri: b', 'demanda.ndviKc.b')}${fld('Kc máximo permitido', 'demanda.kcMax', { help: 'Tope de seguridad para valores de Kc calculados por IAF o NDVI.' })}
          ${fld('Kc en reposo (antes de brotación)', 'demanda.kcReposo')}</div>
          <p class="muted small">Valores por defecto (editables): Costanza et al. (2004) AF = 17,184·LBP − 325,03; Munitz et al. (2019) Kc = 0,54·IAF + 0,16; Al-Bakri et al. (2022) Kc = 1,048·NDVI − 0,080; curva Kc vs GDD de Fidelibus et al. (2022), Anexo 2, tabla de la izquierda.</p>
          <div class="formula-box"><code>Ec. 5 · Kc = ${n0(d.munitz.a, 3)}·IAF + ${n0(d.munitz.b, 3)}</code> (Munitz et al., 2019)<br><code>Ec. 6 · Kc = ${n0(d.ndviKc.a, 3)}·NDVI ${d.ndviKc.b < 0 ? '−' : '+'} ${n0(Math.abs(d.ndviKc.b), 3)}</code> (Al-Bakri et al., 2022)</div>
          <h4>Eficiencias y precipitación efectiva</h4><div class="fgrid">${fld('Eficiencia de aplicación Ea (general)', 'demanda.ea', { help: 'Se usa en los sectores sin método de riego ni Ea propia. Prioridad de la Ea de cada sector: (1) la Ea escrita en el sector, (2) la Ea de su método de riego, (3) esta Ea general. CU y Es: del sector o generales.' })}${fld('Coeficiente de uniformidad CU (general)', 'demanda.cu', { help: 'Óptimo 0,80–0,90; deficiente bajo 0,70. Se usa en los sectores sin método de riego ni CU propio; el CU escrito en un sector nunca se reemplaza.' })}${fld('Eficiencia de almacenamiento Es', 'demanda.es', { help: 'Normalmente 1. Bájala si hay islas secas entre goteros o líneas.' })}${Object.entries(E.METODOS_RIEGO).map(([k, m]) => fld('CU · ' + m.n, 'demanda.metodosCu.' + k, { min: 0.3, max: 1, step: 0.01, ph: m.cu, help: 'CU por defecto del método de riego (supuesto editable). Clases: bajo 0,70 deficiente, 0,80–0,90 óptimo.' })).join('')}${Object.entries(E.METODOS_RIEGO).map(([k, m]) => fld('Ea · ' + m.n, 'demanda.metodosEa.' + k, { min: 0.3, max: 1, step: 0.01, ph: m.ea, help: 'Eficiencia de aplicación por defecto del método de riego del sector. Fuente: ' + m.fuente + '. Editable.' })).join('')}<div class="formula-box" style="grid-column:1/-1"><code>Demanda bruta = Demanda neta / (Ea × CU × Es)</code> · Ea y CU: del sector, si no del método de riego del sector, si no los generales de arriba; Es: del sector o general.</div>${fld('Lluvia efectiva: umbral', 'demanda.pef.umbral', { unit: 'mm' })}${fld('Lluvia efectiva: fracción', 'demanda.pef.factor')}</div>`)}
        </div>
        ${card('Distribución de la demanda en la temporada', `<div class="row wrap"><div class="seg sm">${[['sem', 'Por semana'], ['gdd', 'Por grados-día'], ['mm', 'mm por sector']].map(([k, t]) => `<label class="${(A.temp.ejeDem || 'sem') === k ? 'on' : ''}"><input type="radio" name="eje" value="${k}" ${(A.temp.ejeDem || 'sem') === k ? 'checked' : ''}>${t}</label>`).join('')}</div></div><div data-out="ch-dem"></div><div data-out="tab-dem"></div>`)}
        ${card('Kc de cada sector durante la temporada', '<div data-out="ch-kcs"></div>')}
`;
      $$('[data-fen]', el).forEach(i => i.onchange = () => { d.fenologia[i.dataset.fen][i.dataset.k] = i.value ? i.value.slice(5) : ''; A.cambio(); });
      $$('[data-kcdel]', el).forEach(b => b.onclick = () => { d.kcTabla.splice(+b.dataset.kcdel, 1); A.cambio(); this.render(el); A.enlazar(el); });
      $('#b-kcadd').onclick = () => { const l = d.kcTabla[d.kcTabla.length - 1] || [0, 0.3]; d.kcTabla.push([l[0] + 200, l[1]]); A.cambio(); this.render(el); A.enlazar(el); };
      const dsel = $('#dm-sec', el); if (dsel) dsel.onchange = () => { A.temp.demSel = dsel.value; this.salidas(el); };
      ['dm-unid', 'dm-eje'].forEach(nm => $$(`input[name=${nm}]`, el).forEach(r => r.onchange = () => { A.temp[nm === 'dm-unid' ? 'demUnidad' : 'demEje'] = r.value; $$(`input[name=${nm}]`, el).forEach(x => x.parentElement.classList.toggle('on', x.checked)); this.salidas(el); }));
      const dx = $('#b-dm-xls', el); if (dx) dx.onclick = () => dmExcel();
      $$('[data-kcprog]', el).forEach(x => x.onchange = () => { const sc = P.sectores.find(q => q.id === x.dataset.kcprog); if (!sc) return; sc.kcPrograma = x.value; A.cambio(); });
      $$('input[name=eje]', el).forEach(r => r.onchange = () => { A.temp.ejeDem = r.value; $$('input[name=eje]').forEach(x => x.parentElement.classList.toggle('on', x.checked)); this.salidas(el); });
      A.enlazar(el, null, i => { d.kcTabla.sort((a, b) => a[0] - b[0]); if (i.dataset.b === 'demanda.ndviEscalon') d.ndviEscalon = i.value === 'true'; A.cambio(); if (['demanda.fenoModo', 'demanda.kcModo'].includes(i.dataset.b)) setTimeout(() => { this.render(el); A.enlazar(el); }, 150); });
      this.salidas(el);
    },
    salidas(el) {
      const P = A.P, R = A.R, est = R.estrategias, act = P.demanda.estrategia;
      const e = $('[data-out="estr"]', el);
      if (e) {
        const pers = act === 'personalizada' ? R.dem : null;
        e.innerHTML = ['completo', 'rdc', 'rds', 'personalizada'].map(k => { const x = k === 'personalizada' ? (pers ? { dem: pers, sim: R.sim } : null) : est[k]; const desc = { completo: 'Reponer toda la ETc.', rdc: 'Recortes por variedad en etapas no críticas.', rds: 'Fracción fija: 70% pre y 35% post-envero.', personalizada: 'Tus propios % por etapa.' }[k]; return `<button class="estr-op ${act === k ? 'on' : ''}" data-estr="${k}"><b>${ESTR[k]}</b><small>${desc}</small>${x ? `<div class="estr-n"><span>${n0(x.dem.total)} m³</span><span class="${x.sim.cobertura >= 0.995 ? 'ok-t' : 'mal-t'}">Cubre ${Math.round(x.sim.cobertura * 100)}%</span></div>` : '<div class="estr-n"><span class="muted">Elige para calcular</span></div>'}</button>`; }).join('');
        $$('[data-estr]', e).forEach(b => b.onclick = () => { P.demanda.estrategia = b.dataset.estr; A.recalc(); this.salidas(el); A.guardarLuego(); });
      }
      const gf = $('[data-out="gddform"]', el);
      if (gf) { const g = P.demanda.gdd || {}; const F = { promedio: 'GDD = máx(0, (Tmáx + Tmín)/2 − Tb)', modificado: 'GDD = máx(0, (mín(Tmáx, Tsup) + máx(Tmín, Tb))/2 − Tb)', seno: 'Curva seno entre Tmín y Tmáx; área sobre Tb menos área sobre Tsup', triangulo: 'Triángulo entre Tmín y Tmáx; GDD = (Tmáx − Tb)²/(2(Tmáx − Tmín)) si Tmín < Tb, con corte en Tsup' }; gf.innerHTML = `<code>${F[g.metodo || 'promedio']}</code><br><small>Ejemplo con Tmáx 28 °C y Tmín 9 °C: promedio ${n0(E.gddDia(28, 9, Object.assign({}, g, { metodo: 'promedio' })), 2)} · modificado ${n0(E.gddDia(28, 9, Object.assign({}, g, { metodo: 'modificado' })), 2)} · seno ${n0(E.gddDia(28, 9, Object.assign({}, g, { metodo: 'seno' })), 2)} · triángulo ${n0(E.gddDia(28, 9, Object.assign({}, g, { metodo: 'triangulo' })), 2)} °C·día</small>`; }
      const cg = $('[data-out="ch-gdd"]', el);
      if (cg && R.dem.sectores[0]) { const ds = R.dem.sectores[0].dias; const cols = COL.banda; const bands = []; ds.forEach((d, i) => { const l = bands[bands.length - 1]; if (l && l.label === d.etapaFeno) l.to = i; else bands.push({ from: i, to: i, label: d.etapaFeno, color: cols[d.etapaFeno] }); }); C.chart(cg, { x: ds.map(d => E.fmtCorta(d.fecha)), xFull: ds.map(d => `${d.fecha} · ${d.etapaFeno}`), height: 220, yLabel: 'GDD acumulados', legend: true, fmtDec: 0, vbands: bands, series: [{ name: 'GDD acumulados (' + (R.dem.sectores[0].variedad || '') + ')', type: 'line', color: COL.riego, values: ds.map(d => d.gdd) }] }); }
      dmSalidas(el);
      const kc = $('#ch-kc', el); if (kc) C.chart(kc, { x: P.demanda.kcTabla.map(p => String(p[0])), height: 200, legend: false, yLabel: 'Kc', fmtDec: 2, series: [{ name: 'Kc', type: 'line', dots: true, color: COL.riego, values: P.demanda.kcTabla.map(p => p[1]) }] });
      const eje = A.temp.ejeDem || 'sem', D = R.dem;
      const cd = $('[data-out="ch-dem"]', el);
      if (cd) {
        if (eje === 'mm') C.chart(cd, { x: D.sectores.map(s => s.nombre), height: 280, yLabel: 'mm brutos temporada', legend: false, series: [{ name: 'Demanda bruta', type: 'bar', color: COL.demanda, values: D.sectores.map(s => s.totalMm) }] });
        else { const x = eje === 'gdd' ? D.semanas.map((w, i) => n0(D.sectores[0] ? D.sectores[0].semanas[i].gdd : 0)) : D.semanas.map(w => w.corta); C.chart(cd, { x, xFull: D.semanas.map((w, i) => `${w.label} · ${w.inicio} · ${n0(D.sectores[0] ? D.sectores[0].semanas[i].gdd : 0)} GDD`), height: 300, stacked: true, yLabel: 'm³/semana', unit: 'm³', series: D.sectores.map((s, i) => ({ name: s.nombre, type: 'bar', color: shade(Geo.colorVariedad(s.variedad), i), values: s.semanas.map(w => w.m3) })) }); }
      }
      const td = $('[data-out="tab-dem"]', el);
      if (td) td.innerHTML = `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Variedad</th><th>Método Kc</th><th>Kc máx.</th><th>ETc (mm)</th><th>ETc con estrategia</th><th>Lámina bruta (mm)</th><th>Volumen (m³)</th><th>m³/ha</th></tr></thead><tbody>${D.sectores.map(s => `<tr><td>${esc(s.nombre)}</td><td>${esc(s.variedad)}</td><td>${esc(({ tabla: 'Tabla', iaf: 'IAF', ndvi: 'NDVI', fi: 'FI' }[(s.semanas.find(w => w.kcFuente && w.kcFuente !== 'reposo')?.kcFuente || 'tabla')] || (s.semanas.find(w => w.kcFuente && w.kcFuente !== 'reposo')?.kcFuente || 'tabla')))}</td><td>${n0(Math.max(...s.semanas.map(w => w.kc)), 2)}</td><td>${n0(E.sum(s.semanas.map(w => w.etc)))}</td><td>${n0(E.sum(s.semanas.map(w => w.etcAj)))}</td><td>${n0(s.totalMm)}</td><td>${n0(s.totalM3)}</td><td>${n0(s.area ? s.totalM3 / s.area : 0)}</td></tr>`).join('')}<tr class="tot"><td colspan="7">Total</td><td>${n0(D.total)}</td><td>${n0(D.total / Math.max(1e-9, E.sum(D.sectores.map(s => s.area))))}</td></tr></tbody></table></div><p class="muted small">Lámina bruta = (ETc ajustada − lluvia efectiva) / (Ea · CU · Es) = ÷ ${n0(D.efTotal, 3)}.</p>`;
      const ck = $('[data-out="ch-kcs"]', el);
      if (ck) C.chart(ck, { x: D.semanas.map(w => w.corta), height: 260, yLabel: 'Kc', fmtDec: 2, series: D.sectores.map((s, i) => ({ name: s.nombre, type: 'line', color: shade(Geo.colorVariedad(s.variedad), i), dash: ['', '6 3', '2 3', '8 3 2 3'][Math.floor(i / 3) % 4], values: s.semanas.map(w => w.kc) })) });
    }
  };

  /* ---- v2.11: bloque de demanda por método (la vista se centra en la demanda; la fenología queda de contexto) ---- */
  const DM_MET = { get tabla() { return COL.demanda; }, get iaf() { return COL.riego; }, get ndvi() { return COL.ndvi; }, get fi() { return COL.fi; } };
  
  const DM_BANDA = COL.banda;
  const DM_BANDA_T = { 'Dormancia': 'Reposo', 'Madurez': 'Madurez / cosecha' };
  const dmSeg = (nm, cur, ops) => `<div class="seg sm" style="margin-bottom:0">${ops.map(([k, t]) => `<label class="${cur === k ? 'on' : ''}"><input type="radio" name="${nm}" value="${k}" ${cur === k ? 'checked' : ''}>${t}</label>`).join('')}</div>`;
  function dmHtml(P) {
    const sid = A.temp.demSel && P.sectores.find(x => x.id === A.temp.demSel) ? A.temp.demSel : 'todos';
    A.temp.demSel = sid;
    const op = [['todos', 'Toda la finca']].concat(P.sectores.map(x => [x.id, x.nombre]));
    const met = { tabla: 'Tabulado', iaf: 'IAF', ndvi: 'NDVI', fi: 'FI' };
    return card('Demanda de agua por método de Kc', `<div class="row wrap" style="gap:14px"><label class="fld inline"><span>Sector</span><select id="dm-sec">${op.map(([k, t]) => `<option value="${esc(k)}" ${k === sid ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>${dmSeg('dm-unid', A.temp.demUnidad || 'm3', [['m3', 'm³'], ['mm', 'mm']])}<button class="btn" id="b-dm-xls">${ico('bajar')} Descargar Excel</button></div><div data-out="dm-info"></div><div data-out="dm-tabla"></div>`) +
      card('Fenología y Kc de los 4 métodos', `<div class="row wrap">${dmSeg('dm-eje', A.temp.demEje || 'fecha', [['fecha', 'Por fecha'], ['gdd', 'Por grados-día']])}<span class="muted small">Las bandas de color muestran la etapa fenológica como contexto.</span></div><div data-out="dm-ch-kc"></div>`) +
      card('Demanda bruta semanal y oferta de agua', `<div data-out="dm-ch-sem"></div><p class="muted small">Cuando la línea de un método pasa sobre el área de la oferta, esa semana falta agua; si queda bajo el área, sobra.</p>`) +
      card('Acumulado de la temporada: demanda, oferta y lo realmente aplicado', `<div data-out="dm-ch-acum"></div><div data-out="dm-nota-acum"></div>`) +
      card('Estrategia recomendada según el agua disponible', `<div data-out="dm-reco"></div>`) +
      card('Kc que usa el programa de riego', `<p class="muted small">"Automático" mantiene el método de cada sector (Sectores → Método Kc), como hasta ahora. Si eliges otro método, el Programa de riego y el balance usan ese Kc en ese sector.</p><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Método actual del sector</th><th>Kc para el programa</th><th></th></tr></thead><tbody>${P.sectores.map(x => `<tr><td>${esc(x.nombre)}</td><td>${met[x.metodoKc] || (x.metodoKc === 'manual' ? 'Kc manual' : 'Tabulado')}</td><td><select data-kcprog="${x.id}"><option value="auto" ${!E.KC_PROGRAMA.includes(x.kcPrograma) ? 'selected' : ''}>Automático (actual)</option>${[['tabla', 'Tabulado'], ['iaf', 'IAF'], ['ndvi', 'NDVI'], ['fi', 'FI']].map(([k, t]) => `<option value="${k}" ${x.kcPrograma === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td><td class="small" data-kcw="${x.id}"></td></tr>`).join('')}</tbody></table></div>`);
  }
  function dmExcel() {
    const u = A.temp.dmUlt; if (!u) return toast('Aún no hay datos para exportar', 'error');
    const P = A.P, h = E.filasExportDemanda(u.sel, u.nombre);
    if (u.reco) h['Estrategia ' + u.recoNombre.slice(0, 18)] = [['Etapa', 'Semanas', 'Demanda bruta (mm)', 'Regar (% de la demanda)', 'Reducción (%)', 'Lámina semanal (mm)', 'Horas por semana', 'Riegos por semana', 'Horas por riego']].concat(u.reco.etapas.map(x => [x.nombre, x.semanas, +x.demandaMm.toFixed(1), x.pct, x.reduccionPct, +x.laminaSemMm.toFixed(2), isFinite(x.horasSem) ? +x.horasSem.toFixed(2) : '', x.riegosSem, isFinite(x.horasRiego) ? +x.horasRiego.toFixed(2) : '']));
    IO.exportXLSX(`Demanda_Kc_${(P.finca.nombre || 'finca').replace(/\W+/g, '_')}_${P.finca.inicio.slice(0, 4)}.xlsx`, h);
  }
  function dmSalidas(el) {
    const P = A.P, R = A.R; if (!R || !P.sectores.length) return;
    const Q = S.paraMotor(P), sid = A.temp.demSel || 'todos';
    const an = E.demandaMetodos(Q, R.clima, 'completo'), sel = E.seleccionDemanda(Q, R.of, an, sid);
    const mm = (A.temp.demUnidad || 'm3') === 'mm', u = mm ? 'mm' : 'm³';
    const nombre = sid === 'todos' ? 'Toda la finca' : (P.sectores.find(x => x.id === sid) || {}).nombre;
    const ref = E.metodoReferencia(Q, sel.ids);
    const ok = sel.metodos.filter(x => x.disponible), sems = sel.semanas;
    // --- información de base
    const efs = sel.ids.map(id => E.eficienciaSector(P.sectores.find(x => x.id === id), P.demanda)), efMin = Math.min(...efs.map(x => x.ef)), efMax = Math.max(...efs.map(x => x.ef)), nProp = efs.filter(x => x.propia).length;
    const ppM = ok.length ? ok[0].pp : NaN, nR = sel.aplicado.n, of = sel.oferta, t = P.oferta.tranque || {};
    const info = $('[data-out="dm-info"]', el);
    if (info) info.innerHTML = `<div class="kpis" style="margin-top:10px">
      <div class="kpi coral">${ico('demanda')}<div><small>Eficiencia del riego (Ea·CU·Es)</small><b>${n0(efMin, 2)}${efMax - efMin > 0.005 ? '–' + n0(efMax, 2) : ''}</b><span>${(() => { const sup = 'Ea ' + n0(P.demanda.ea ?? 0.9, 2) + ' · CU ' + n0(P.demanda.cu ?? 0.9, 2) + ' · Es ' + n0(P.demanda.es ?? 1, 2); const fal = sel.ids.filter(id => { const x = P.sectores.find(q => q.id === id) || {}; return !(+x.ea > 0 && +x.cu > 0 && +x.es > 0); }); return fal.length ? '<b class="din-falta" data-faltan-campo>Faltan datos de campo: ingresa Ea, CU y Es medidos</b>' + (fal.length < efs.length ? ' (' + fal.length + ' de ' + efs.length + ' sectores)' : '') + ' · el cálculo usa un valor por defecto como <b>supuesto</b> (' + sup + ')' : 'valores medidos en el campo, propios de cada sector'; })()}${efs.some(x => x.origenEa === 'metodo') ? ' · Ea según método de riego en ' + efs.filter(x => x.origenEa === 'metodo').length + ' sector(es)' : ''}</span></div></div>
      <div class="kpi agua">${ico('agua')}<div><small>Oferta de la temporada</small><b>${n0(mm ? of.acumMm[of.acumMm.length - 1] : of.total)} ${u}</b><span>Canal ${n0(E.sum(of.canal))} m³ · pozo ${n0(E.sum(of.pozo))} m³${of.volIni ? ' · tranque inicial ' + n0(of.volIni) + ' m³' : ''}</span></div></div>
      <div class="kpi">${ico('sectores')}<div><small>${esc(nombre)}</small><b>${n0(sel.areaSel, 2)} ha</b><span>Tiempo de riego con ${n0(ppM, 2)} mm/h del sistema</span></div></div>
      <div class="kpi verde">${ico('cuaderno')}<div><small>Riego aplicado (cuaderno)</small><b>${nR ? n0(mm ? sel.aplicado.acumMm[sel.aplicado.acumMm.length - 1] : sel.aplicado.total) + ' ' + u : 'Sin registros'}</b><span>${nR ? nR + ' registros de riego hasta el ' + esc(sel.aplicado.ultima) : 'anota tus riegos en Registro para comparar'}</span></div></div></div>
      <p class="muted small">Demanda al 100 % de la ETc, sin recorte por estrategia. ${nProp === 0 ? 'Los sectores no tienen eficiencias propias: se usa la eficiencia por defecto del motor (la plataforma modela riego por goteo y no distingue otros tipos de riego por sector).' : 'Eficiencia del sistema de riego de cada sector.'}</p>`;
    // --- tabla resumen
    const f = (v, d) => n0(v, d);
    const filas = sel.metodos.map(x => {
      const esRef = x.m === ref.m, nom = `<i class="dot" style="background:${DM_MET[x.m]}"></i><b>${x.nombre}</b>${esRef ? ' <span class="chip verde sm">Referencia</span>' : ''}<br><span class="muted small">${esc(x.disponible ? x.origen : '')}${x.disponible && x.parcial ? ` · ${x.nSec} de ${x.nTot} sectores` : ''}</span>`;
      if (!x.disponible) return `<tr class="tenue"><td>${nom}</td><td>–</td><td>–</td><td>–</td><td>–</td><td>–</td><td>–</td><td>–</td><td>–</td><td>–</td><td class="small muted">Sin datos: falta ${esc(x.falta)}</td></tr>`;
      const dif = x.difAplicado == null ? '–' : `<span class="${x.difAplicado > 0 ? 'mal-t' : 'ok-t'}">${x.difAplicado > 0 ? '+' : ''}${f(x.difAplicado)} m³ (${x.difAplicadoPct > 0 ? '+' : ''}${f(x.difAplicadoPct)} %)</span>`;
      return `<tr class="${esRef ? 'sel' : ''}"><td>${nom}</td><td>${f(x.kcMedio, 2)}</td><td>${f(x.kcMax, 2)}</td><td>${f(x.etcMm)}</td><td>${f(x.netaMm)} mm<br><span class="muted small">${f(x.netaM3)} m³</span></td><td><b>${f(x.brutaMm)} mm</b><br><span class="muted small">${f(x.brutaM3)} m³</span></td><td><span class="chip ${x.estado.clase === 'completo' ? 'verde' : x.estado.clase === 'controlado' ? 'sol' : 'coral'} sm">${f(x.cobertura * 100)} %</span></td><td>${x.deficit > 1 ? f(x.deficit) + ' m³' : '0'}</td><td>${x.aplicadoM3 == null ? '–' : f(x.aplicadoM3) + ' m³'}</td><td>${dif}</td><td class="small">${x.estado.etiqueta}</td></tr>`;
    }).join('');
    const tb = $('[data-out="dm-tabla"]', el);
    if (tb) tb.innerHTML = `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Método</th><th>Kc medio</th><th>Kc máx.</th><th>ETc (mm)</th><th>Demanda neta</th><th>Demanda bruta</th><th>Cubierto por la oferta</th><th>Déficit</th><th>Aplicado real</th><th>Aplicado − demanda a la fecha</th><th>Situación</th></tr></thead><tbody>${filas}</tbody></table></div><p class="muted small">Neta = ETc − lluvia efectiva; bruta = neta / eficiencia. El % cubierto considera cuándo llega el agua, el tranque, el pozo y la evaporación (igual que Agua disponible), por eso puede ser menor que el cociente entre oferta y demanda totales. Con "toda la finca" la oferta se reparte por superficie. Kc medio: semanas con la vid activa. "–" = faltan datos para ese método.</p>`;
    // --- gráficos
    const cx = (A.temp.demEje || 'fecha') === 'gdd' ? 'gdd' : 'fecha';
    const f0 = ok[0];
    const xs = cx === 'gdd' && f0 ? f0.serie.gdd.map(v => n0(v)) : sems.map(w => w.corta);
    const xFull = sems.map((w, i) => `${w.label} · ${w.inicio}${f0 ? ' · ' + f0.serie.etapaFeno[i] + ' · ' + n0(f0.serie.gdd[i]) + ' GDD' : ''}`);
    const bands = []; if (f0) f0.serie.etapaFeno.forEach((e, i) => { const l = bands[bands.length - 1]; if (l && l.k === e) l.to = i; else bands.push({ from: i, to: i, k: e, label: DM_BANDA_T[e] || e, color: DM_BANDA[e] }); });
    const ck = $('[data-out="dm-ch-kc"]', el);
    if (ck) C.chart(ck, { x: xs, xFull, height: 280, yLabel: 'Kc', fmtDec: 2, vbands: bands, series: ok.map(x => ({ name: 'Kc ' + x.nombre, type: 'line', color: DM_MET[x.m], values: x.serie.kc })) });
    const cs = $('[data-out="dm-ch-sem"]', el);
    if (cs) C.chart(cs, { x: sems.map(w => w.corta), xFull: sems.map(w => `${w.label} · ${w.inicio}`), height: 300, yLabel: mm ? 'mm/semana' : 'm³/semana', unit: u, fmtDec: mm ? 1 : 0,
      series: [{ name: 'Oferta (canal + pozo)', type: 'area', color: COL.oferta, fillOpacity: 0.14, width: 2, values: mm ? of.semanalMm : of.semanal }].concat(ok.map(x => ({ name: 'Demanda bruta ' + x.nombre, type: 'line', color: DM_MET[x.m], values: mm ? x.serie.bruta : x.serie.m3 }))) });
    const ca = $('[data-out="dm-ch-acum"]', el);
    const aplS = sel.aplicado.n ? sems.map((w, i) => i <= sel.aplicado.ultimaSem ? (mm ? sel.aplicado.acumMm[i] : sel.aplicado.acum[i]) : NaN) : null;
    if (ca) C.chart(ca, { x: sems.map(w => w.corta), xFull: sems.map(w => `${w.label} · ${w.inicio}`), height: 320, yLabel: mm ? 'mm acumulados' : 'm³ acumulados', unit: u, fmtDec: mm ? 0 : 0,
      series: [{ name: 'Oferta acumulada (con tranque inicial)', type: 'area', color: COL.oferta, fillOpacity: 0.12, width: 2, values: mm ? of.acumMm : of.acum }].concat(ok.map(x => ({ name: 'Demanda bruta ' + x.nombre, type: 'line', color: DM_MET[x.m], values: mm ? x.serie.mmAcum : x.serie.m3Acum })), aplS ? [{ name: 'Aplicado real (cuaderno)', type: 'line', color: COL.apl, dash: '6 3', width: 3, dots: true, values: aplS }] : []) });
    const na = $('[data-out="dm-nota-acum"]', el);
    if (na) na.innerHTML = nR ? `<p class="muted small">Aplicado real: ${nR} registros de riego en el cuaderno hasta el ${esc(sel.aplicado.ultima)}; la línea se detiene en la última semana con registro.</p>` : `<div class="aviso agua small">No hay registros de riego del cuaderno para ${esc(nombre)} en esta temporada: agrégalos en <a href="#registro">Registro</a> para ver cuánto se gasta en realidad.</div>`;
    // --- recomendación
    const rc = $('[data-out="dm-reco"]', el);
    const refSel = A.temp.demRef && sel.metodos.find(x => x.m === A.temp.demRef) ? A.temp.demRef : ref.m;
    const Mr = sel.metodos.find(x => x.m === refSel);
    const lamMax = (() => { const w = ids => R.prog.filter(q => ids.includes(q.id)); const ps = w(sel.ids); const a = E.sum(ps.map(q => q.area)); return a > 0 ? E.sum(ps.map(q => q.lamMax * q.area)) / a : (ps.length ? E.mean(ps.map(q => q.lamMax)) : 8); })();
    const reco = Mr && Mr.disponible ? E.recomendarEstrategia(Mr, { lamMax }) : null;
    A.temp.dmUlt = { sel, nombre, reco, recoNombre: Mr ? Mr.nombre : '' };
    if (rc) {
      const chips = sel.metodos.map(x => `<button type="button" class="btn sm ${x.m === refSel ? 'primary' : ''}" data-dmref="${x.m}">${x.nombre}${x.m === ref.m ? ' ★' : ''}</button>`).join(' ');
      const resumen = sel.metodos.map(x => x.disponible ? `<tr><td><i class="dot" style="background:${DM_MET[x.m]}"></i>${x.nombre}</td><td>${f(x.cobertura * 100)} %</td><td><span class="chip ${x.estado.clase === 'completo' ? 'verde' : x.estado.clase === 'controlado' ? 'sol' : 'coral'} sm">${x.estado.etiqueta}</span></td><td>${x.deficit > 1 ? f(x.deficit) + ' m³ de déficit' : 'sobran ' + f(x.sobrante) + ' m³'}</td></tr>` : `<tr class="tenue"><td><i class="dot" style="background:${DM_MET[x.m]}"></i>${x.nombre}</td><td>–</td><td>–</td><td class="small muted">falta ${esc(x.falta)}</td></tr>`).join('');
      let det = '';
      if (!Mr || !Mr.disponible) det = `<div class="aviso sol">El método ${esc(Mr ? Mr.nombre : '')} no tiene datos para ${esc(nombre)}: falta ${esc(Mr ? Mr.falta : '')}.</div>`;
      else {
        const r = reco, prio = P.sectores.filter(x => sel.ids.includes(x.id) && +x.prioridad === 1).map(x => x.nombre);
        const pc = r.cobertura * 100;
        const txt = r.clase === 'completo' ? `La oferta cubre toda la demanda (${f(pc)} %). Riega al 100 % de lo que necesita la vid cada semana${Mr.sobrante > 1 ? `; sobran cerca de ${f(Mr.sobrante)} m³: guárdalos en el tranque, úsalos en postcosecha o cédelos` : ''}.`
          : r.clase === 'controlado' ? `La oferta cubre ${f(pc)} % de la demanda: conviene un riego deficitario controlado. Recorta ${f(r.reduccionTotalPct, 1)} % del agua en total, empezando por donde la vid es menos sensible (postcosecha, luego envero–cosecha y cuaje–envero) y mantén el 100 % desde brotación hasta cuaje.`
            : `La oferta cubre solo ${f(pc)} % de la demanda: déficit severo. Prioriza${sid === 'todos' && prio.length ? ' los sectores de mayor prioridad (' + esc(prio.slice(0, 4).join(', ')) + (prio.length > 4 ? '…' : '') + ')' : ' los sectores de mayor vigor y valor'}, aplica los % de la tabla (recorte total ${f(r.reduccionTotalPct, 1)} %) y evalúa sumar pozo, compra o arriendo de agua.`;
        det = `<div class="aviso ${r.clase === 'completo' ? 'agua' : 'sol'}"><b>${r.etiqueta}</b> · método ${Mr.nombre}. ${txt}${r.recorteGeneral && r.clase !== 'completo' ? ' Aun recortando todo lo no crítico no alcanza: se agrega un recorte general en todas las etapas.' : ''}</div>
          <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Etapa</th><th>Semanas</th><th>Demanda bruta (mm)</th><th>Regar (% de la demanda)</th><th>Reducción</th><th>Lámina semanal (mm)</th><th>Horas por semana</th><th>Riegos por semana</th><th>Horas por riego</th></tr></thead><tbody>${r.etapas.map(x => `<tr><td>${x.nombre}</td><td>${x.semanas || '–'}</td><td>${x.semanas ? f(x.demandaMm) : '–'}</td><td><b>${x.semanas ? f(x.pct, 0) + ' %' : '–'}</b></td><td>${x.semanas ? (x.reduccionPct > 0 ? '−' + f(x.reduccionPct, 0) + ' %' : '–') : '–'}</td><td>${x.semanas ? f(x.laminaSemMm, 1) : '–'}</td><td>${x.semanas ? f(x.horasSem, 1) : '–'}</td><td>${x.semanas ? x.riegosSem : '–'}</td><td>${x.semanas ? f(x.horasRiego, 1) + ' h' : '–'}</td></tr>`).join('')}</tbody></table></div>
          <p class="muted small">Semana de mayor demanda (${r.semanaPunta >= 0 ? sems[r.semanaPunta].label + ' · ' + sems[r.semanaPunta].corta : '–'}): lámina recomendada ${f(r.laminaPuntaMm, 1)} mm = ${f(r.horasPunta, 1)} h de riego en la semana. Horas con la precipitación del sistema (${f(Mr.pp, 2)} mm/h); la lámina por riego máxima es ${f(lamMax, 1)} mm. Para aplicarla, elige RDC, RDS o Personalizada en "Estrategia de riego" más abajo.</p>`;
      }
      rc.innerHTML = `<div class="aviso agua"><b>Método de referencia recomendado: ${ref.nombre}</b> (★). Se recomienda porque ${esc(ref.motivo)}</div>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Método</th><th>Oferta cubre</th><th>Situación</th><th>Balance de la temporada</th></tr></thead><tbody>${resumen}</tbody></table></div>
        <div class="row wrap" style="margin-top:12px"><b>Ver la estrategia con:</b> ${chips}</div>${det}`;
      $$('[data-dmref]', rc).forEach(b => b.onclick = () => { A.temp.demRef = b.dataset.dmref; dmSalidas(el); });
    }
    // advertencias del selector de Kc del programa
    P.sectores.forEach(sc => { const c = $(`[data-kcw="${sc.id}"]`, el); if (!c) return; const m = E.KC_PROGRAMA.includes(sc.kcPrograma) ? an.find(x => x.m === sc.kcPrograma) : null; const d = m && m.sectores[sc.id]; c.innerHTML = m ? (d && d.ok ? '<span class="ok-t">Con datos</span>' : '<span class="mal-t">Sin datos: usa el Tabulado</span>') : ''; });
  }
  function shade(hex, i) { const k = [0, -22, 22, -40, 40][i % 5]; const n = parseInt(hex.slice(1), 16); const f = c => Math.max(0, Math.min(255, c + k)); return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join(''); }
  A.shade = shade;
})(window);
