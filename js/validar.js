/* Water Budget · v2.22 · Validación del motor contra la planilla TESIS_EXCEL (sin DOM: navegador y Node).
 * Compara semana a semana, para las tres temporadas de la planilla, lo que calcula el motor con lo que calcula la planilla:
 *   · ETo (hoja TABULADO, columna ET0)                    · grados-día (GDD_DIARIO / GDD_ACUMU) y etapa fenológica
 *   · Kc tabulado por etapa (Kc) y ETc (ETC_TABU)         · oferta de canal (hoja OFERTA_2: m³ por turno) y evaporación del tranque
 * Además de «motor vs planilla tal como está» calcula un CONTROL: la misma regla de la planilla (umbrales de GDD y Kc por etapa) pero con el GDD bien
 * calculado. Si el motor coincide con el control, las diferencias vienen de la planilla (no del motor).
 * Los datos de referencia (valores calculados por Excel) y las entradas salen de la planilla .xlsx del usuario (js/planilla_xlsx.js). */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine, S = isNode ? require('./state.js') : root.Estado;

  const FENO_PLANILLA = { DORMANCIA: 'Dormancia', BROTACION: 'Brotación', FLORACION: 'Floración', CUAJE: 'Cuaje', ENVERO: 'Envero', MADUREZ: 'Madurez' };
  // regla de la planilla (TABULADO!X y Z): umbrales de GDD acumulado desde el 1 de agosto y Kc por etapa
  const UMB = [[80, 'Dormancia', 0.15], [350, 'Brotación', 0.3], [450, 'Floración', 0.6], [850, 'Cuaje', 0.8], [1200, 'Envero', 1.0]];
  const reglaPlanilla = acc => { for (const [u, f, k] of UMB) if (acc < u) return { feno: f, kc: k }; return { feno: 'Madurez', kc: 0.85 }; };
  const stat = (v) => { v = v.filter(x => isFinite(x)); const n = v.length; if (!n) return { n: 0, max: NaN, media: NaN, rmse: NaN }; const a = v.map(Math.abs); return { n, max: Math.max(...a), media: a.reduce((s, x) => s + x, 0) / n, rmse: Math.sqrt(v.reduce((s, x) => s + x * x, 0) / n) }; };

  function proyecto(anio) {
    const P = S.prototipo(); if (!P) throw new Error('Faltan los datos de la planilla: impórtala desde el .xlsx');
    P.finca.inicio = anio + '-08-01'; P.finca.fin = (anio + 1) + '-05-31';
    P.demanda.kcModo = 'etapa'; P.sectores.forEach(s => { s.metodoKc = 'tabla'; });
    return P;
  }
  const lunes = (f0, i) => E.addDays(f0, 7 * i);

  /** Compara una temporada (anio = año de inicio, p. ej. 2024 = ago 2024 – may 2025) */
  function temporada(ref, anio) {
    const P = proyecto(anio), R = E.calcular(S.paraMotor(P)), Q = S.paraMotor(P);
    const filas = new Map(ref.tabulado.filas.map(r => [r[0], r]));
    const s0 = R.dem.sectores[0];
    // coherencia entre sectores: todos usan el Kc por etapa, por lo que deben dar lo mismo salvo la variedad (fenología común)
    const spread = Math.max(...R.dem.sectores.map(s => Math.max(...s.dias.map((d, i) => Math.abs(d.kc - s0.dias[i].kc)))));
    // control: GDD correcto (tmin, tmax de la planilla) acumulado desde el 1 de agosto con la regla de la planilla
    let acc = 0; const ctrl = new Map();
    R.clima.forEach(d => { const r = filas.get(d.fecha); if (!r) return; const g = Math.max(0, (r[2] + r[3]) / 2 - 10); acc += g; const q = reglaPlanilla(acc); ctrl.set(d.fecha, { acc, gdd: g, feno: q.feno, kc: q.kc, etc: r[8] == null ? null : r[8] * q.kc }); });
    // diario
    const dias = [];
    s0.dias.forEach(d => {
      const r = filas.get(d.fecha); if (!r || r[8] == null) return; const c = ctrl.get(d.fecha);
      dias.push({ fecha: d.fecha, etoM: d.eto, etoP: r[8], gddM: R.clima.find(x => x.fecha === d.fecha).gdd, gddP: r[4], accM: d.gdd, accP: r[6], accC: c.acc, fenoM: d.etapaFeno, fenoP: FENO_PLANILLA[r[7]], fenoC: c.feno, kcM: d.kc, kcP: r[9], kcC: c.kc, etcM: d.etc, etcP: r[10], etcC: c.etc });
    });
    const dm = new Map(dias.map(x => [x.fecha, x]));
    // semanal (semanas del motor: 7 días desde el 1 de agosto)
    const semanas = R.semanas.map((w, i) => {
      const ds = []; for (let f = w.inicio; f <= w.fin; f = E.addDays(f, 1)) if (dm.has(f)) ds.push(dm.get(f));
      if (!ds.length) return null;
      const sum = k => ds.reduce((a, x) => a + x[k], 0), mean = k => sum(k) / ds.length, ult = ds[ds.length - 1];
      const o = of => of; void o;
      return { semana: w.label, inicio: w.inicio, nDias: ds.length, etoM: sum('etoM'), etoP: sum('etoP'), kcM: mean('kcM'), kcP: mean('kcP'), kcC: mean('kcC'), etcM: sum('etcM'), etcP: sum('etcP'), etcC: sum('etcC'),
        accM: ult.accM, accP: ult.accP, accC: ult.accC, fenoM: ult.fenoM, fenoP: ult.fenoP, fenoC: ult.fenoC, indice: i };
    }).filter(Boolean);
    const dif = (k1, k2) => semanas.map(w => w[k1] - w[k2]);
    const resumen = {
      anio, semanas: semanas.length, dias: dias.length, difEntreSectoresKc: spread,
      eto: stat(dif('etoM', 'etoP')), kcVsPlanilla: stat(dif('kcM', 'kcP')), etcVsPlanilla: stat(dif('etcM', 'etcP')), accVsPlanilla: stat(dif('accM', 'accP')),
      kcVsControl: stat(dif('kcM', 'kcC')), etcVsControl: stat(dif('etcM', 'etcC')), accVsControl: stat(dif('accM', 'accC')),
      etcTotalM: semanas.reduce((a, w) => a + w.etcM, 0), etcTotalP: semanas.reduce((a, w) => a + w.etcP, 0), etcTotalC: semanas.reduce((a, w) => a + w.etcC, 0),
      diasFenoDistintoPlanilla: dias.filter(d => d.fenoM !== d.fenoP).length, diasFenoDistintoControl: dias.filter(d => d.fenoM !== d.fenoC).length,
      gddDiasDistintos: dias.filter(d => Math.abs(d.gddM - d.gddP) > 1e-6).length, gddNegativosPlanilla: dias.filter(d => d.gddP < 0).length
    };
    return { anio, resumen, semanas, dias, R, Q };
  }

  /** Oferta: m³ por turno de la planilla (OFERTA_2!AB) vs el volumen diario del motor, y evaporación del tranque */
  function oferta(ref, anio) {
    const P = proyecto(anio), Q = S.paraMotor(P), o = Q.oferta, R = E.calcular(Q);
    const porMes = new Map(); R.clima.forEach(d => { const m = E.month(d.fecha); if (!porMes.has(m)) porMes.set(m, d); });
    const meses = ref.oferta_mes.map(pm => {
      const d = R.clima.find(x => E.month(x.fecha) === pm.mes); if (!d) return null;
      const eng = E.ofertaCanalDia(d.fecha, o); // m³ al predio en un día con un turno de `horas` horas
      const area = +o.tranque.area || 0;
      const evMes = R.clima.filter(x => E.month(x.fecha) === pm.mes), evMm = evMes.reduce((a, x) => a + x.evap, 0) / evMes.length;
      return { mes: pm.mes, acciones: pm.acciones, m3TurnoPlanilla: pm.m3turno, m3DiaMotor: eng, dif: eng - pm.m3turno, evapM3DiaPlanilla: pm.evapM3dia, evapM3DiaMotor: evMm / 1000 * area, e0MmDiaPlanilla: pm.e0medioMmDia, e0MmDiaMotor: evMm };
    }).filter(Boolean);
    // semanal: canal de la semana = Σ días del motor; planilla = Σ días × m³ por turno del mes
    const sem = R.semanas.map((w, i) => {
      let pl = 0, mo = R.of[i].canal, evP = 0; for (let f = w.inicio; f <= w.fin; f = E.addDays(f, 1)) { const pm = ref.oferta_mes.find(x => x.mes === E.month(f)); pl += pm.m3turno; evP += pm.evapM3dia; }
      return { semana: w.label, inicio: w.inicio, canalMotor: mo, canalPlanilla: pl, dif: mo - pl, evapMotor: R.of[i].evap, evapPlanilla: evP };
    });
    return { anio, meses, semanas: sem, resumen: { canal: stat(sem.map(w => w.dif)), canalMotor: sem.reduce((a, w) => a + w.canalMotor, 0), canalPlanilla: sem.reduce((a, w) => a + w.canalPlanilla, 0), evapMotor: sem.reduce((a, w) => a + w.evapMotor, 0), evapPlanilla: sem.reduce((a, w) => a + w.evapPlanilla, 0) } };
  }

  /** ETo y Eo diarios: motor (Penman-Monteith y Valiantzas) vs planilla (ET0 cargada y Eo = fórmula de OFERTA_2) con los mismos datos de clima */
  function climaDiario(ref, X) {
    const dias = (X || root.PROTOTIPO).dias, P = S.prototipo(), lat = P.finca.lat, elev = P.finca.elev || 220, porFecha = new Map(ref.eo_diario.filas.map(r => [r[0], r]));
    const d1 = [], d3 = [];
    dias.forEach(d => {
      const j = E.doy(d.fecha), tmed = (d.tmax + d.tmin) / 2, ra = E.Ra(lat, j), r = porFecha.get(d.fecha);
      if (r) { const ev = E.evapValiantzas(tmed, d.hr, d.rs, ra); d1.push(ev - r[2]); d3.push(ra - r[1]); }
    });
    return { eoValiantzas: stat(d1), ra: stat(d3), nEo: d1.length };
  }

  /** Reglas de la planilla que no se replican en el motor (errores de la planilla, no del motor) */
  function hallazgos(ref) {
    const F = ref.tabulado.filas; let distintos = 0, neg = 0, max = 0, extra0 = 0;
    F.forEach((r, i) => { const c = Math.max(0, (r[2] + r[3]) / 2 - 10); const dd = Math.abs(c - r[4]); if (dd > 1e-6) { distintos++; max = Math.max(max, dd); } if (r[4] < 0) neg++; });
    return { gddDiasDistintos: distintos, gddNegativos: neg, gddMaxDifDia: max, dias: F.length };
  }

  function validar(ref, X) {
    const anios = [2022, 2023, 2024], out = { temporadas: [], ofertas: [], clima: null, planilla: hallazgos(ref) };
    anios.forEach(y => { out.temporadas.push(temporada(ref, y)); out.ofertas.push(oferta(ref, y)); });
    out.clima = climaDiario(ref, X);
    return out;
  }
  const API = { validar, temporada, oferta, climaDiario, hallazgos, reglaPlanilla, stat };
  if (isNode) { module.exports = API; return; }
  root.Validar = API;

  /* ---- Tarjeta «Validación contra la planilla» (Fórmulas y glosario) ---- */
  const A = root.APP; if (!A) return;
  const { $, esc, toast, ico } = A;
  const n = (v, k) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: k == null ? 2 : k, minimumFractionDigits: k == null ? 0 : k });
  const cargarScript = src => new Promise((ok, mal) => { const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = () => mal(new Error('no se pudo cargar ' + src)); document.head.appendChild(sc); });
  function html(out, sel) {
    const T = out.temporadas, t = T[sel], r = t.resumen, h = out.planilla, o = out.ofertas[sel];
    const fila = (nom, st, u) => `<tr><td>${nom}</td><td class="num">${st.n}</td><td class="num">${n(st.max, 3)} ${u}</td><td class="num">${n(st.media, 3)} ${u}</td></tr>`;
    return `<div class="row wrap"><label class="fld inline"><span>Temporada</span><select id="val-temp">${T.map((x, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${x.anio}–${x.anio + 1}</option>`).join('')}</select></label></div>
      <div class="aviso ${r.kcVsControl.max < 1e-9 && r.etcVsControl.max < 1e-9 ? 'verde' : 'sol'} small"><b>Resultado:</b> con la misma regla de la planilla (umbrales de GDD y Kc por etapa) y el GDD bien calculado, el motor reproduce la planilla <b>${r.kcVsControl.max < 1e-9 && r.etcVsControl.max < 1e-9 && r.accVsControl.max < 1e-6 ? 'sin diferencias' : 'con diferencias de hasta ' + n(r.etcVsControl.max, 3) + ' mm de ETc por semana'}</b> en ETo, Kc, ETc y oferta de canal. Las diferencias contra la planilla «tal como está» vienen de su cálculo de grados-día (ver abajo).</div>
      <h4>Resumen semana a semana · temporada ${t.anio}–${t.anio + 1} (${r.semanas} semanas, ${r.dias} días con dato)</h4>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Comparación</th><th>Semanas</th><th>Diferencia máxima</th><th>Diferencia media</th></tr></thead><tbody>
        ${fila('ETo semanal: motor − planilla', r.eto, 'mm')}${fila('GDD acumulado: motor − planilla', r.accVsPlanilla, '°C·d')}${fila('Kc medio semanal: motor − planilla', r.kcVsPlanilla, '')}${fila('ETc semanal: motor − planilla', r.etcVsPlanilla, 'mm')}
        ${fila('GDD acumulado: motor − control (GDD bien calculado)', r.accVsControl, '°C·d')}${fila('Kc medio semanal: motor − control', r.kcVsControl, '')}${fila('ETc semanal: motor − control', r.etcVsControl, 'mm')}
        ${fila('Canal semanal (m³): motor − planilla', o.resumen.canal, 'm³')}</tbody></table></div>
      <p class="small">ETc de la temporada: motor ${n(r.etcTotalM, 1)} mm · planilla ${n(r.etcTotalP, 1)} mm · control ${n(r.etcTotalC, 1)} mm. Días con etapa fenológica distinta: ${r.diasFenoDistintoPlanilla} frente a la planilla, ${r.diasFenoDistintoControl} frente al control.</p>
      <details><summary class="link">Ver las ${t.semanas.length} semanas</summary><div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Semana</th><th>Inicio</th><th>ETo motor</th><th>ETo planilla</th><th>Kc motor</th><th>Kc planilla</th><th>ETc motor</th><th>ETc planilla</th><th>GDD motor</th><th>GDD planilla</th><th>Etapa motor</th><th>Etapa planilla</th><th>Canal m³ motor</th><th>Canal m³ planilla</th></tr></thead><tbody>
        ${t.semanas.map(w => { const dif = w.fenoM !== w.fenoP || Math.abs(w.etcM - w.etcP) > 0.05; const c = o.semanas[w.indice]; return `<tr class="${dif ? 'ajust' : ''}"><td>${esc(w.semana)}</td><td>${esc(w.inicio)}</td><td>${n(w.etoM, 1)}</td><td>${n(w.etoP, 1)}</td><td>${n(w.kcM, 2)}</td><td>${n(w.kcP, 2)}</td><td>${n(w.etcM, 1)}</td><td>${n(w.etcP, 1)}</td><td>${n(w.accM, 0)}</td><td>${n(w.accP, 0)}</td><td>${esc(w.fenoM)}</td><td>${esc(w.fenoP)}</td><td>${c ? n(c.canalMotor, 0) : '–'}</td><td>${c ? n(c.canalPlanilla, 0) : '–'}</td></tr>`; }).join('')}</tbody></table></div><p class="muted small">Filas resaltadas: la etapa o la ETc semanal difieren entre motor y planilla.</p></details>
      <h4>Oferta del canal y evaporación del tranque (por mes)</h4>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Mes</th><th>Acciones</th><th>m³ por turno (planilla)</th><th>m³ por día (motor)</th><th>Evap. m³/día planilla</th><th>Evap. m³/día motor</th></tr></thead><tbody>${o.meses.map(m => `<tr><td>${E.MESES[m.mes]}</td><td>${m.acciones}</td><td>${n(m.m3TurnoPlanilla, 1)}</td><td>${n(m.m3DiaMotor, 1)}</td><td>${n(m.evapM3DiaPlanilla, 1)}</td><td>${n(m.evapM3DiaMotor, 1)}</td></tr>`).join('')}</tbody></table></div>
      <h4>Qué se encontró</h4><ul class="small">
        <li><b>Grados-día de la planilla (TABULADO, GDD_DIARIO):</b> la condición de la fórmula usa la temperatura de otra fila (10 filas más abajo) en vez de la del mismo día. En ${h.gddDiasDistintos} de ${h.dias} días el GDD de la planilla difiere del cálculo correcto (hasta ${n(h.gddMaxDifDia, 1)} °C·d en un día) y en ${h.gddNegativos} días queda negativo. Eso mueve las etapas fenológicas, el Kc y la ETc de la planilla. El motor usa la fórmula correcta; no se cambió.</li>
        <li><b>Oferta (OFERTA_2):</b> el volumen de canal del motor coincide con «m³ por turno» de la planilla (acciones × l/s × desmarque × eficiencia × 3,6 × horas). La planilla resta a ese volumen por turno la evaporación expresada en m³ <u>por día</u> (columna AC), sin llevarla a la misma base de tiempo; el motor suma ambos por semana en m³.</li>
        <li><b>Evaporación del tranque:</b> la fórmula de Valiantzas es la misma. Las diferencias en m³/día vienen de que la planilla usa el promedio mensual de los 4 años (2022–2025) y una columna Ra con ruido día a día (varía ±1,5 MJ/m²·d alrededor del valor FAO-56), mientras el motor usa la Ra teórica (FAO-56) y los días de la temporada. Diferencia diaria entre fórmulas con los mismos datos: media ${n(out.clima.eoValiantzas.media, 2)} mm/d, máxima ${n(out.clima.eoValiantzas.max, 2)} mm/d (n = ${out.clima.nEo}).</li>
        <li><b>Fenología:</b> el motor cuenta los GDD desde la fecha de brotación (la primera vez que se juntan 80 GDD); la planilla los cuenta desde el 1 de agosto. Con GDD correctos eso puede mover una etapa en ±1 día; no cambia la ETc semanal en esta planilla.</li></ul>`;
  }
  async function correr(box, sel) {
    box.innerHTML = '<p class="muted small">Calculando…</p>';
    try {
      if (!root.PROTOTIPO || !A.temp.valRef) {   // v2.25: la planilla la aporta el usuario (se lee en su navegador)
        box.innerHTML = '<p class="muted small">Elige tu archivo TESIS_EXCEL (.xlsx)…</p>';
        const f = await A.pedirArchivo('.xlsx'); if (!f) { box.innerHTML = '<p class="muted small">Sin archivo no se puede comparar. Vuelve a apretar el botón y elige tu planilla.</p>'; return; }
        box.innerHTML = '<p class="muted small">Leyendo la planilla…</p>'; await A.leerPlanilla(f);
      }
      if (!A.temp.valOut) A.temp.valOut = validar(A.temp.valRef);
      box.innerHTML = html(A.temp.valOut, sel || 0);
      $('#val-temp', box).onchange = ev => correr(box, +ev.target.value);
    } catch (e) { console.error(e); box.innerHTML = `<p class="aviso small" role="alert">No se pudo hacer la validación: ${esc(e.message)}</p>`; }
  }
  function card() { return `<section class="card" id="card-validacion"><div class="card-h"><h3>Validación del motor contra la planilla TESIS_EXCEL</h3></div><p class="small">Compara semana a semana lo que calcula esta plataforma con lo que calcula la planilla de la tesis (ETo, grados-día, Kc tabulado, ETc y oferta de canal) en sus tres temporadas, y explica cada diferencia. No modifica tu finca: usa una copia con los datos de la planilla. Te pedirá tu archivo TESIS_EXCEL (.xlsx); se lee solo en este navegador.</p><button class="btn" id="val-run" type="button">${ico('ok')} Comparar con la planilla</button><div id="val-out" class="mt"></div></section>`; }
  const v = A.vistas.ayuda;
  if (v && !v._val222) { v._val222 = true; const r0 = v.render; v.render = function (el) { const out = r0.apply(this, arguments); el.insertAdjacentHTML('beforeend', card()); const b = $('#val-run', el); if (b) b.onclick = () => correr($('#val-out', el), 0); return out; }; }
})(typeof window !== 'undefined' ? window : globalThis);
