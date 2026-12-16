/* Water Budget · v2.25 · F2 · Pronóstico de 7 días en el Programa de riego.
 * Descarga el pronóstico diario de Open-Meteo (modelo; el mismo servicio de la estación virtual): precipitación, ETo FAO, temperaturas.
 * Muestra la ETo pronosticada frente a la ETo promedio de esas fechas, la lluvia pronosticada y la lluvia efectiva (misma regla del plan: P > umbral → P × factor),
 * avisa «viene lluvia de X mm el día Y: considera postergar o reducir el riego del Sector N» y ofrece «Ajustar plan con el pronóstico»:
 * recalcula SOLO la semana en curso y la siguiente con la ETo y la lluvia pronosticadas y las escribe como ajustes del productor (P.programa.ajustes).
 * El plan original queda guardado (P.programa.pron) y se puede volver a él. Los sectores con un ajuste propio del productor no se tocan.
 * El pronóstico descargado NO se guarda en el proyecto (solo en este equipo): así no ensucia la nube; solo se guarda el ajuste cuando el usuario lo aplica. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine;
  const S = isNode ? require('./state.js') : root.Estado;
  const Plan = isNode ? require('./plan.js') : root.Plan;
  const n = (v, d) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: 0 });
  const hm = h => { if (!isFinite(h) || h <= 0) return '0:00'; const t = Math.round(h * 60); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const FUENTE = 'Open-Meteo (modelo de pronóstico, no estación)';
  const VARS = ['temperature_2m_max', 'temperature_2m_min', 'temperature_2m_mean', 'relative_humidity_2m_mean', 'shortwave_radiation_sum', 'wind_speed_10m_mean', 'precipitation_sum', 'et0_fao_evapotranspiration'];
  const hoyISO = () => new Date().toISOString().slice(0, 10);
  const nombreDia = f => DIAS[new Date(f + 'T12:00:00Z').getUTCDay()];

  /** Dirección de la consulta (7 días a partir de hoy más el día siguiente, para cubrir el cambio de fecha) */
  function url(lat, lon, vars) {
    return `https://api.open-meteo.com/v1/forecast?latitude=${+lat}&longitude=${+lon}&daily=${(vars || VARS).join(',')}&timezone=America%2FSantiago&wind_speed_unit=ms&forecast_days=8`;
  }
  /** Respuesta de Open-Meteo → días con el mismo formato del clima del proyecto */
  function convertir(js) {
    const d = js && js.daily; if (!d || !Array.isArray(d.time)) return [];
    const out = [];
    d.time.forEach((f, i) => {
      const g = k => d[k] ? d[k][i] : null;
      const u10 = g('wind_speed_10m_mean');
      const x = { fecha: f, tmax: g('temperature_2m_max'), tmin: g('temperature_2m_min'), tmed: g('temperature_2m_mean'), hr: g('relative_humidity_2m_mean'), rs: g('shortwave_radiation_sum'), u2: u10 != null ? +E.u2From(u10, 10).toFixed(2) : null, pp: g('precipitation_sum'), eto: g('et0_fao_evapotranspiration'), pron: true };
      Object.keys(x).forEach(k => { if (x[k] === null || x[k] === undefined) delete x[k]; });
      if (x.eto != null || x.tmax != null) out.push(x);
    });
    return out;
  }
  /** Pronóstico listo para guardar en este equipo */
  function crear(js, lat, lon, ahora) { return { fuente: FUENTE, obtenido: ahora || new Date().toISOString(), lat: +lat, lon: +lon, dias: convertir(js) }; }

  /** Clima del proyecto con los días pronosticados encima (los reemplaza si ya existían) */
  function climaConPron(dias, pron, desde) {
    const m = new Map((dias || []).map(d => [d.fecha, d]));
    (pron.dias || []).forEach(d => { if (!desde || d.fecha >= desde) m.set(d.fecha, d); });
    return [...m.values()].sort((a, b) => a.fecha < b.fecha ? -1 : 1);
  }
  const cfgPef = P => (P.demanda && P.demanda.pef) || {};
  /** Días del pronóstico que se usan: desde hoy, hasta 7 días */
  const ventana = (pron, hoy) => (pron.dias || []).filter(d => d.fecha >= hoy).slice(0, 7);

  /** ETo promedio de las fechas (la serie del proyecto sin los días pronosticados: promedio histórico del mismo día del año) */
  function etoPromedio(P, fechas) {
    const f = P.finca, set = new Set(fechas);
    const sin = ((P.clima && P.clima.dias) || []).filter(d => !set.has(d.fecha));
    const ini = fechas.reduce((a, x) => x < a ? x : a, fechas[0]), fin = fechas.reduce((a, x) => x > a ? x : a, fechas[0]);
    const serie = E.serieTemporada(sin, ini, fin, +f.lat || -30.71, +f.elev || 200, [], P.demanda && P.demanda.gdd);
    const o = {}; serie.forEach(d => { o[d.fecha] = d.eto; }); return o;
  }

  /** Resumen de los próximos 7 días: ETo pronosticada vs promedio, lluvia y lluvia efectiva */
  function resumen(P, pron, hoy) {
    hoy = hoy || hoyISO();
    const v = ventana(pron, hoy); if (!v.length) return null;
    const prom = etoPromedio(P, v.map(d => d.fecha)), cp = cfgPef(P);
    const dias = v.map(d => { const pp = +d.pp || 0; return { fecha: d.fecha, dia: nombreDia(d.fecha), pp, pef: E.pef(pp, cp), eto: +d.eto, etoProm: prom[d.fecha], tmax: d.tmax, tmin: d.tmin }; });
    const sum = k => dias.reduce((a, d) => a + (isFinite(d[k]) ? d[k] : 0), 0);
    const etoPron = sum('eto'), etoProm = sum('etoProm');
    let max = null; dias.forEach(d => { if (!max || d.pp > max.pp) max = d; });
    return { desde: dias[0].fecha, hasta: dias[dias.length - 1].fecha, dias, etoPron, etoProm, difEtoPct: etoProm > 0 ? (etoPron - etoProm) / etoProm * 100 : null, pp: sum('pp'), pef: sum('pef'), maxLluvia: max && max.pp > 0 ? { fecha: max.fecha, mm: max.pp } : null, umbral: cp.umbral ?? 5, factor: cp.factor ?? 0.8, obtenido: pron.obtenido, fuente: pron.fuente || FUENTE };
  }

  /** Semanas del programa que toca el pronóstico: la del día de hoy y la siguiente (solo esas se ajustan) */
  function semanasAfectadas(R, hoy) {
    const i = Plan.semHoy(R, hoy), out = [];
    if (i < 0 || hoy > R.semanas[R.semanas.length - 1].fin) return out;
    out.push(i); if (i + 1 < R.semanas.length) out.push(i + 1);
    return out;
  }
  /** Avisos de lluvia: por cada día con lluvia sobre el umbral, los sectores que según el plan riegan esa semana */
  function alertas(P, R, pron, hoy) {
    hoy = hoy || hoyISO();
    const v = ventana(pron, hoy), cp = cfgPef(P), u = cp.umbral ?? 5, out = [];
    v.forEach(d => {
      const pp = +d.pp || 0; if (!(pp > u)) return;
      const i = R.semanas.findIndex(w => d.fecha >= w.inicio && d.fecha <= w.fin); if (i < 0) return;
      const secs = R.prog.map(s => ({ s, v: Plan.valorPlan(P, R, s.id, i) })).filter(x => x.v && x.v.riegos > 0).map(x => ({ id: x.s.id, nombre: x.s.nombre }));
      const pe = E.pef(pp, cp);
      const base = `Viene lluvia de ${n(pp, 1)} mm el ${nombreDia(d.fecha)} ${E.fmtCorta(d.fecha)} (${n(pe, 1)} mm efectivos)`;
      const texto = secs.length ? `${base}: considera postergar o reducir el riego ${secs.length === 1 ? 'del' : 'de los'} ${secs.length > 5 ? secs.slice(0, 5).map(x => x.nombre).join(', ') + ' y ' + (secs.length - 5) + ' más' : secs.map(x => x.nombre).join(', ')}.` : `${base}. Según el plan no hay riegos esa semana.`;
      out.push({ fecha: d.fecha, dia: nombreDia(d.fecha), mm: pp, pef: pe, sectores: secs, texto });
    });
    return out;
  }

  /** Calcula el plan de las dos semanas con la ETo y la lluvia pronosticadas (sin tocar el proyecto). Devuelve los cambios por sector y semana. */
  function calcularAjuste(P, R, pron, hoy) {
    hoy = hoy || hoyISO();
    const sems = semanasAfectadas(R, hoy), v = ventana(pron, hoy);
    if (!sems.length || !v.length) return { cambios: [], sinCambio: [], propios: [], semanas: sems };
    const Q = Object.assign({}, P, { clima: Object.assign({}, P.clima, { dias: climaConPron(P.clima && P.clima.dias, { dias: v }, hoy) }) });
    const R2 = E.calcular(S.paraMotor(Q));
    // El plan queda acotado por el agua disponible (optimización). Para no re-repartir toda la oferta, se conserva la fracción de la demanda que el plan cubría
    // en cada semana y sector, y se aplica a la demanda nueva (con la ETo y la lluvia pronosticadas). El total semanal nunca supera lo que el plan ya usaba,
    // salvo que sobre agua esa semana (oferta de canal y pozo) para cubrir la demanda mayor.
    // La lluvia efectiva de la semana se descuenta de la ETc de TODA la semana (el suelo guarda lo que llueve un día para los siguientes);
    // el motor diario solo la descuenta el mismo día. Se usa el menor de los dos valores, así nunca sube la demanda por esta corrección.
    sems.forEach(i => R2.dem.sectores.forEach(sd => {
      const w = sd.semanas[i]; if (!w) return;
      const dn = Math.min(w.dn, Math.max(0, w.etcAj - w.pef)); w.dn = dn; w.db = sd.efTotal > 0 ? dn / sd.efTotal : 0; w.m3 = w.db * sd.area * 10;
    }));
    const opt = P.programa && P.programa.aplicarOptimizacion !== false;
    const fs = R.dem.sectores.map((_, k) => R.dem.semanas.map((__, i) => opt && R.optim.factoresSem ? R.optim.factoresSem[k][i] : (opt && R.optim.factores ? R.optim.factores[k] : 1)));
    let prog2 = E.programa(S.paraMotor(Q), R2.dem, null, fs);
    sems.forEach(i => {
      const tot1 = R.prog.reduce((a, s) => a + s.semanas[i].m3, 0), tot2 = prog2.reduce((a, s) => a + s.semanas[i].m3, 0), of = R.of[i] || {};
      const dem2 = R2.dem.sectores.reduce((a, s) => a + s.semanas[i].m3, 0), cap = Math.max(tot1, Math.min((of.canal || 0) + (of.pozo || 0), dem2));
      if (tot2 > cap && tot2 > 0) fs.forEach(f => { f[i] *= cap / tot2; });
    });
    prog2 = E.programa(S.paraMotor(Q), R2.dem, null, fs);
    const aj = (P.programa && P.programa.ajustes) || {}, prevPron = (P.programa && P.programa.pron && P.programa.pron.claves) || {};
    const cambios = [], sinCambio = [], propios = [];
    sems.forEach(i => R.prog.forEach((s, k) => {
      const key = s.id + '|' + i, a = aj[key];
      if (a && !prevPron[key]) { propios.push({ sid: s.id, nombre: s.nombre, i }); return; } // ajuste propio del productor: no se toca
      const x0 = s.semanas[i], x1 = (prog2[k] || {}).semanas ? prog2[k].semanas[i] : null; if (!x1) return;
      const r = { sid: s.id, nombre: s.nombre, i, semana: R.semanas[i].label, key, antes: { riegos: x0.riegos, tRiego: x0.tRiego, horas: x0.horas, m3: x0.m3 }, despues: { riegos: x1.riegos, tRiego: x1.tRiego, horas: x1.horas, m3: x1.m3 } };
      if (x1.riegos !== x0.riegos || Math.abs(x1.horas - x0.horas) > 0.01) cambios.push(r); else sinCambio.push(r);
    }));
    return { cambios, sinCambio, propios, semanas: sems, R2 };
  }
  /** Aplica el ajuste al proyecto: escribe los ajustes del productor y guarda lo necesario para volver al plan original */
  function aplicar(P, aj, pron, hoy) {
    P.programa = P.programa || {}; const ajustes = P.programa.ajustes = P.programa.ajustes || {};
    const claves = Object.assign({}, (P.programa.pron && P.programa.pron.claves) || {});
    aj.cambios.forEach(c => { ajustes[c.key] = { riegos: c.despues.riegos, tRiego: c.despues.tRiego }; claves[c.key] = { riegos: c.antes.riegos, tRiego: c.antes.tRiego, nombre: c.nombre, semana: c.semana }; });
    P.programa.pron = { fecha: hoy || hoyISO(), obtenido: pron.obtenido, fuente: pron.fuente || FUENTE, claves };
    return Object.keys(claves).length;
  }
  /** Vuelve al plan original: quita los ajustes que puso el pronóstico (no toca los del productor) */
  function restaurar(P) {
    const p = P.programa && P.programa.pron; if (!p) return 0;
    const aj = P.programa.ajustes || {}; let k = 0;
    Object.keys(p.claves || {}).forEach(key => { if (aj[key]) { delete aj[key]; k++; } });
    delete P.programa.pron; return k;
  }
  const API = { url, convertir, crear, climaConPron, resumen, alertas, calcularAjuste, aplicar, restaurar, semanasAfectadas, etoPromedio, nombreDia, FUENTE, VARS };
  if (isNode) { module.exports = API; return; }
  root.Pronostico = API;

  /* ======================= Interfaz ======================= */
  const A = root.APP; if (!A) return;
  const { $, $$, esc, ico, toast, card } = A;
  const LS = 'crea_pron_v1_';
  const leer = id => { try { const o = JSON.parse(localStorage.getItem(LS + id)); return o && Array.isArray(o.dias) ? o : null; } catch (e) { return null; } };
  const guardarLocal = (id, p) => { try { localStorage.setItem(LS + id, JSON.stringify(p)); } catch (e) { /* sin almacenamiento */ } };
  const cuando = iso => { try { return new Date(iso).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return iso || ''; } };
  const actual = () => { const P = A.P; if (!P) return null; const m = A.temp.pron && A.temp.pron.id === P.id ? A.temp.pron.v : leer(P.id); return m; };

  async function descargar() {
    const P = A.P;
    if (P.finca.ubicada === false) throw new Error('Primero ubica tu predio: el pronóstico se pide para esas coordenadas.');
    let r = await fetch(url(P.finca.lat, P.finca.lon));
    if (r.status === 400) r = await fetch(url(P.finca.lat, P.finca.lon, VARS.filter(v => !/relative_humidity_2m_mean|wind_speed_10m_mean/.test(v))));
    if (!r.ok) throw new Error('Open-Meteo respondió ' + r.status);
    const p = crear(await r.json(), P.finca.lat, P.finca.lon);
    if (!p.dias.length) throw new Error('El pronóstico llegó vacío');
    A.temp.pron = { id: P.id, v: p }; guardarLocal(P.id, p); return p;
  }

  function cardHtml(p) {
    const P = A.P, R = A.R, hoy = hoyISO(), ed = A.puedeEditar ? A.puedeEditar() : true;
    const aplicado = P.programa && P.programa.pron, nAplic = aplicado ? Object.keys(aplicado.claves || {}).length : 0;
    let cuerpo;
    if (!p) cuerpo = `<p class="small muted" data-pr-vacio>Aún no hay un pronóstico en este equipo. Toca «Actualizar pronóstico» (necesita conexión a internet).</p>`;
    else {
      const rs = resumen(P, p, hoy);
      if (!rs) cuerpo = `<p class="small muted">El pronóstico guardado (${esc(cuando(p.obtenido))}) ya no cubre los próximos días. Actualízalo.</p>`;
      else {
        const al = alertas(P, R, p, hoy), dif = rs.difEtoPct;
        const kp = `<div class="kpis pr-kpis"><div class="kpi">${ico('clima')}<div><small>ETo próximos 7 días</small><b>${n(rs.etoPron, 1)} mm</b><span>Promedio de esas fechas: ${n(rs.etoProm, 1)} mm${dif != null ? ` (${dif > 0 ? '+' : ''}${n(dif)} %)` : ''}</span></div></div>
          <div class="kpi ${rs.pp > 0 ? '' : 'verde'}">${ico('agua')}<div><small>Lluvia pronosticada</small><b>${n(rs.pp, 1)} mm</b><span>Efectiva (&gt; ${n(rs.umbral)} mm/día × ${n(rs.factor, 2)}): ${n(rs.pef, 1)} mm</span></div></div></div>`;
        const avisos = al.length ? al.map(a => `<div class="aviso sol small" data-pr-aviso>${ico('agua')} <b>Lluvia a la vista:</b> ${esc(a.texto)}</div>`).join('') : `<p class="small muted" data-pr-sinlluvia>No se espera lluvia efectiva (más de ${n(rs.umbral)} mm en un día) en los próximos 7 días.</p>`;
        const tab = `<details class="av-det"><summary>Detalle por día</summary><div class="tabla-wrap"><table class="tbl compacta pr-tab"><thead><tr><th>Día</th><th>Lluvia (mm)</th><th>Lluvia efectiva (mm)</th><th>ETo pron. (mm)</th><th>ETo prom. (mm)</th><th>Tmín / Tmáx (°C)</th></tr></thead><tbody>${rs.dias.map(d => `<tr class="${d.pp > rs.umbral ? 'sel' : ''}"><td>${esc(d.dia.charAt(0).toUpperCase() + d.dia.slice(1))} ${esc(E.fmtCorta(d.fecha))}</td><td>${n(d.pp, 1)}</td><td>${n(d.pef, 1)}</td><td>${n(d.eto, 1)}</td><td>${n(d.etoProm, 1)}</td><td>${n(d.tmin, 0)} / ${n(d.tmax, 0)}</td></tr>`).join('')}</tbody></table></div></details>`;
        cuerpo = kp + avisos + tab;
      }
    }
    const ajusteHtml = nAplic ? `<div class="aviso bien small" data-pr-aplicado><b>Plan ajustado con el pronóstico del ${esc(E.fmtCorta(aplicado.fecha))}</b> (${nAplic} cambio${nAplic === 1 ? '' : 's'}; solo semana en curso y siguiente): ${Object.entries(aplicado.claves).slice(0, 6).map(([k, c]) => `${esc(c.nombre)} ${esc(c.semana)}: ${c.riegos}×${hm(c.tRiego)} h → ${(P.programa.ajustes[k] ? P.programa.ajustes[k].riegos + '×' + hm(P.programa.ajustes[k].tRiego) : '–')} h`).join('; ')}${nAplic > 6 ? '…' : ''}. El plan original está guardado.</div>` : '';
    const botones = `<div class="row wrap"><button class="btn sm" type="button" data-pr-act>${ico('bajar')} Actualizar pronóstico</button>${ed && p ? `<button class="btn sm primary" type="button" data-pr-aj>Ajustar plan con el pronóstico</button>` : ''}${ed && nAplic ? `<button class="btn sm" type="button" data-pr-vol>Volver al plan original</button>` : ''}<span class="muted small" data-pr-est></span></div>`;
    const fuente = p ? `<p class="muted small" data-pr-fuente>Fuente: ${esc(p.fuente || FUENTE)} · descargado el ${esc(cuando(p.obtenido))} · para (${n(p.lat, 3)}, ${n(p.lon, 3)}). Es un pronóstico de modelo: puede cambiar. «Ajustar plan» recalcula solo la semana en curso y la siguiente con la ETo y la lluvia pronosticadas; los sectores con ajuste propio no se tocan.</p>` : '';
    return `<section class="card" id="card-pronostico"><div class="card-h"><h3>Pronóstico de 7 días</h3></div>${cuerpo}${ajusteHtml}${botones}${fuente}</section>`;
  }
  function pintar(el) {
    if (!el || !A.R || !A.P.sectores.length) return;
    const viejo = el.querySelector('#card-pronostico'), h = cardHtml(actual());
    if (viejo) viejo.outerHTML = h; else { const o = el.querySelector('[data-out="semana"]'); if (o) o.insertAdjacentHTML('beforebegin', h); }
    enlazar(el);
  }
  function enlazar(el) {
    const c = el.querySelector('#card-pronostico'); if (!c) return;
    const est = t => { const e = $('[data-pr-est]', c); if (e) e.textContent = t || ''; };
    const refrescar = async (silencioso) => {
      est('Descargando pronóstico…');
      try { await descargar(); if (!silencioso) toast('Pronóstico actualizado'); pintar(el); }
      catch (e) { est(''); if (!silencioso) toast('No se pudo descargar el pronóstico: ' + (e.message || e), 'error'); else console.warn('pronóstico', e); }
    };
    const b = $('[data-pr-act]', c); if (b) b.onclick = () => refrescar(false);
    const ba = $('[data-pr-aj]', c);
    if (ba) ba.onclick = () => {
      const p = actual(); if (!p) return;
      const aj = calcularAjuste(A.P, A.R, p, hoyISO());
      if (!aj.cambios.length) return toast(aj.propios.length ? 'Los sectores con cambios tienen un ajuste tuyo: no se tocaron.' : 'El pronóstico no cambia el plan de estas dos semanas.');
      aplicar(A.P, aj, p, hoyISO());
      A.cambio(); toast(`Plan ajustado con el pronóstico: ${aj.cambios.length} cambio${aj.cambios.length === 1 ? '' : 's'}${aj.propios.length ? ` (${aj.propios.length} con ajuste propio sin tocar)` : ''}`);
    };
    const bv = $('[data-pr-vol]', c);
    if (bv) bv.onclick = () => { const k = restaurar(A.P); A.cambio(); toast(`Plan original restablecido (${k} ajuste${k === 1 ? '' : 's'} del pronóstico quitado${k === 1 ? '' : 's'})`); };
    // primera vez en esta sesión (o pronóstico de hace más de 3 h): se descarga solo
    const p = actual(), viejo = !p || (Date.now() - new Date(p.obtenido).getTime()) > 3 * 3600e3;
    if (viejo && A.temp.pronAuto !== A.P.id && navigator.onLine !== false && A.P.finca.ubicada !== false) { A.temp.pronAuto = A.P.id; refrescar(true); }
  }

  const vp = A.vistas.programa;
  if (vp && !vp._pr225) {
    vp._pr225 = true; const s0 = vp.salidas;
    vp.salidas = function (el) {
      const out = s0.apply(this, arguments);
      try { pintar(el); } catch (e) { console.error('pronóstico', e); }
      return out;
    };
  }
  A.pronostico = { actual, descargar, pintar };
})(typeof window !== 'undefined' ? window : globalThis);
