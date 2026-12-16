/* Water Budget · v2.25 · F5 · Comparar fincas o temporadas lado a lado (tarjeta en «Balance y recomendaciones»).
 * Elige 2 fincas de tu cuenta (cada una en su temporada) o 2 temporadas de la misma finca y muestra, en tabla y en un gráfico:
 * oferta, demanda (total y por método de Kc), agua aplicada, déficit, NDVI medio, rendimiento y productividad del agua (kg/m³), con la diferencia en % y una frase de lectura.
 * `metricas` y `comparar` no dependen de la interfaz (se prueban en Node). Todo se calcula con el motor y los datos de cada finca; no modifica nada. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine, S = isNode ? require('./state.js') : root.Estado;
  const H4 = isNode ? require('./hist4.js') : root.Hist4;
  const esNum = v => typeof v === 'number' && isFinite(v);
  const sum = a => a.reduce((x, y) => x + (isFinite(y) ? y : 0), 0);
  const anioDe = P => +P.finca.inicio.slice(0, 4);
  const etiquetaTemp = (P, anio) => { const f = H4.fechasTemporada(P.finca, anio); return f.inicio.slice(0, 4) + '–' + f.fin.slice(2, 4); };

  /** Años de temporada que se pueden comparar en una finca: la actual y las anteriores con datos (clima, riegos del cuaderno o históricos cargados) */
  function temporadas(P) {
    const y0 = anioDe(P), out = new Set([y0]);
    for (let y = y0 - 5; y < y0; y++) {
      const f = H4.fechasTemporada(P.finca, y);
      const clima = ((P.clima && P.clima.dias) || []).filter(d => d.fecha >= f.inicio && d.fecha <= f.fin).length;
      const regs = (P.registros || []).filter(r => r && r.fecha >= f.inicio && r.fecha <= f.fin && (r.tipo === 'riego' || r.tipo === 'cosecha')).length + ((P.hist4 && P.hist4.regs) || []).filter(r => r.temp === y).length;
      if (clima >= 60 || regs > 0) out.add(y);
    }
    return [...out].sort((a, b) => b - a).map(y => ({ anio: y, etiqueta: etiquetaTemp(P, y), actual: y === y0 }));
  }

  /** NDVI medio de la temporada (promedio por superficie de los sectores con imágenes sin nubes dentro de las fechas) */
  function ndviMedio(P, f) {
    let num = 0, den = 0, n = 0;
    (P.sectores || []).forEach(s => {
      const v = (((P.ndvi || {}).porSector || {})[s.id] || {}).serie || [];
      const xs = v.filter(r => r && !r.nubosa && r.fecha >= f.inicio && r.fecha <= f.fin).map(r => esNum(r.ndviMedio) ? r.ndviMedio : r.ndviDom).filter(esNum);
      if (!xs.length) return;
      const a = +s.areaHa || 1; num += a * (sum(xs) / xs.length); den += a; n += xs.length;
    });
    return den > 0 ? { valor: num / den, n } : null;
  }

  /** Todas las cifras de una finca en una temporada (anio = año de inicio de la temporada; por defecto la de la finca) */
  function metricas(P, anio) {
    const y0 = anioDe(P); anio = anio == null ? y0 : +anio;
    const f = H4.fechasTemporada(P.finca, anio), Pk = Object.assign({}, P, { finca: Object.assign({}, P.finca, f) }), Qk = S.paraMotor(Pk);
    const area = sum((P.sectores || []).map(s => +s.areaHa || 0)), ids = (P.sectores || []).map(s => s.id);
    const clima = E.serieTemporada(Pk.clima && Pk.clima.dias, f.inicio, f.fin, +Pk.finca.lat || -30.71, +Pk.finca.elev || 200, Pk.oferta && Pk.oferta.lluviasAtipicas, Pk.demanda && Pk.demanda.gdd);
    const { of } = H4.ofertaTemporada(P, Qk, clima);
    const od = E.ofertaDisponible(Qk, of);
    const dem = E.demanda(Qk, clima, 'completo'), sim = E.simular(Qk, of, dem.totalSem);
    const an = E.demandaMetodos(Qk, clima, 'completo'), sel = E.seleccionDemanda(Qk, of, an, 'todos');
    // agua aplicada: riegos del cuaderno dentro de la temporada + riegos históricos cargados de esa temporada
    const sem = dem.semanas, ap = E.aplicadoRiego(Pk, ids, sem), apW = ap.m3.slice();
    const regsH = ((P.hist4 && P.hist4.regs) || []).filter(r => r.temp === anio);
    if (regsH.length && (P.sectores || []).length) { const h = H4.semanalHistorico(regsH, P.sectores, sem); h.H.forEach(row => row.forEach((v, i) => { apW[i] += v; })); }
    const aplicado = sum(apW), hayApl = ap.n > 0 || regsH.length > 0;
    const defApl = hayApl ? sum(dem.totalSem.map((d, i) => Math.max(0, d - apW[i]))) : null;
    // rendimiento: cosechas anotadas en el cuaderno en la temporada; si no hay, el esperado de la ficha de cada sector
    const cos = (P.registros || []).filter(r => r && r.tipo === 'cosecha' && r.fecha >= f.inicio && r.fecha <= f.fin && esNum(+r.kg));
    let kg = null, rendFuente = '';
    if (cos.length) { kg = sum(cos.map(r => +r.kg)); rendFuente = 'cosecha anotada'; }
    else { const e = (P.sectores || []).map(s => { const r = E.rendimientoSector(s, NaN); return esNum(r.kgHa) ? r.kgHa * (+s.areaHa || 0) : NaN; }); if (e.length && e.every(esNum)) { kg = sum(e); rendFuente = 'esperado'; } }
    const aguaRef = hayApl && aplicado > 0 ? aplicado : sim.riego, aguaFuente = hayApl && aplicado > 0 ? 'agua aplicada' : 'riego del plan';
    const nd = ndviMedio(P, f);
    return {
      finca: (P.finca && P.finca.nombre) || 'Finca', anio, temporada: etiquetaTemp(P, anio), inicio: f.inicio, fin: f.fin, area, nSectores: ids.length,
      oferta: od.total, demanda: dem.total, metodos: sel.metodos.map(m => ({ m: m.m, nombre: m.nombre, disponible: !!m.disponible, m3: m.disponible ? m.brutaM3 : null })),
      aplicado: hayApl ? aplicado : null, nRiegos: ap.n + regsH.length, deficit: sim.deficit, deficitAplicado: defApl,
      ndvi: nd ? nd.valor : null, ndviN: nd ? nd.n : 0,
      rendimiento: kg, rendFuente, rendKgHa: kg != null && area > 0 ? kg / area : null,
      prodAgua: kg != null && aguaRef > 0 ? kg / aguaRef : null, aguaFuente
    };
  }

  const pct = (a, b) => (esNum(a) && esNum(b) && Math.abs(a) > 1e-9) ? (b - a) / Math.abs(a) * 100 : null;
  /** Compara dos conjuntos de cifras (a = base, b = comparada). Cada fila lleva diferencia absoluta y en %. */
  function comparar(a, b) {
    const filas = [];
    const f = (k, etiqueta, unidad, va, vb, dec, mejor) => filas.push({ k, etiqueta, unidad, a: va, b: vb, dec: dec == null ? 0 : dec, dif: esNum(va) && esNum(vb) ? vb - va : null, pct: pct(va, vb), mejor: mejor || '' });
    f('oferta', 'Oferta de agua disponible', 'm³', a.oferta, b.oferta, 0, 'mas');
    f('demanda', 'Demanda (método de cada sector, 100 % ETc)', 'm³', a.demanda, b.demanda, 0);
    const nombres = []; [a, b].forEach(x => x.metodos.forEach(m => { if (!nombres.includes(m.m)) nombres.push(m.m); }));
    nombres.forEach(k => { const ma = a.metodos.find(m => m.m === k), mb = b.metodos.find(m => m.m === k); f('metodo_' + k, '· Demanda con el método ' + ((ma || mb).nombre), 'm³', ma ? ma.m3 : null, mb ? mb.m3 : null, 0); });
    f('aplicado', 'Agua aplicada (cuaderno y riegos cargados)', 'm³', a.aplicado, b.aplicado, 0);
    f('deficit', 'Déficit del plan (demanda − agua disponible)', 'm³', a.deficit, b.deficit, 0, 'menos');
    f('deficitAplicado', 'Déficit con lo aplicado', 'm³', a.deficitAplicado, b.deficitAplicado, 0, 'menos');
    f('ndvi', 'NDVI medio de la temporada', '', a.ndvi, b.ndvi, 2, 'mas');
    f('rendimiento', 'Rendimiento' + (a.rendFuente || b.rendFuente ? ` (${[...new Set([a.rendFuente, b.rendFuente].filter(Boolean))].join(' / ')})` : ''), 'kg', a.rendimiento, b.rendimiento, 0, 'mas');
    f('rendKgHa', 'Rendimiento por hectárea', 'kg/ha', a.rendKgHa, b.rendKgHa, 0, 'mas');
    f('prodAgua', 'Productividad del agua', 'kg/m³', a.prodAgua, b.prodAgua, 2, 'mas');
    return { a, b, filas, lectura: lectura(a, b, filas) };
  }
  const n = (v, d) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: 0 });
  const rotulo = x => x.finca + ' ' + x.temporada;
  /** Frase de lectura: lo más importante en lenguaje simple */
  function lectura(a, b, filas) {
    const g = k => filas.find(x => x.k === k);
    const cmp = (k, nombre, mas, menos) => { const r = g(k); if (!r || r.pct == null) return null; if (Math.abs(r.pct) < 1) return `${nombre} casi igual`; return `${nombre} ${r.pct > 0 ? mas : menos} (${r.pct > 0 ? '+' : '−'}${n(Math.abs(r.pct))} %)`; };
    const partes = [cmp('oferta', 'oferta de agua', 'mayor', 'menor'), cmp('demanda', 'demanda', 'mayor', 'menor'), cmp('deficit', 'déficit', 'mayor', 'menor'), cmp('prodAgua', 'productividad del agua', 'mayor', 'menor')].filter(Boolean);
    if (!partes.length) return `No hay datos suficientes para comparar ${rotulo(a)} con ${rotulo(b)}.`;
    let f = `${rotulo(b)} frente a ${rotulo(a)}: ${partes.join(', ')}.`;
    const d = g('deficit'), p = g('prodAgua');
    if (d && d.dif != null && Math.abs(d.pct || 0) >= 1) f += d.dif > 0 ? ' Pasó más estrés hídrico planificado: faltaron ' + n(d.dif) + ' m³ más.' : ' Estuvo más holgada de agua: faltaron ' + n(-d.dif) + ' m³ menos.';
    if (p && p.pct != null && Math.abs(p.pct) >= 1) f += p.pct > 0 ? ' Cada m³ rindió más kilos.' : ' Cada m³ rindió menos kilos.';
    return f;
  }

  const API = { temporadas, metricas, comparar, lectura, ndviMedio, etiquetaTemp };
  if (isNode) { module.exports = API; return; }
  root.Comparar = API;

  /* ======================= Interfaz ======================= */
  const A = root.APP; if (!A) return;
  const { $, $$, esc, ico, toast } = A;
  const C = root.Charts, COL = A.COL || {};
  const cache = new Map(); // finca id|año|rev → cifras (cada cálculo pesa ~0,3 s)

  async function datosFinca(id) {
    const P0 = A.P; if (P0 && P0.id === id) return P0;
    const P = await Auth.cargar(id, { soloLeer: true });
    if (!P) throw new Error('No se pudo abrir la finca');
    return A.normalizar(P);
  }
  const hoja = x => x.finca + ' · ' + x.temporada;
  function tabla(r) {
    const cel = (v, d, u) => v == null || !isFinite(v) ? '<span class="muted">–</span>' : `${n(v, d)}${u ? ' <small>' + esc(u) + '</small>' : ''}`;
    const dif = (x) => x.dif == null ? '<span class="muted">–</span>' : `${x.dif > 0 ? '+' : x.dif < 0 ? '−' : ''}${n(Math.abs(x.dif), x.dec)}`;
    const pc = x => x.pct == null ? '<span class="muted">–</span>' : `<span class="${x.mejor && Math.abs(x.pct) >= 1 ? ((x.pct > 0) === (x.mejor === 'mas') ? 'cmp-bien' : 'cmp-mal') : ''}">${x.pct > 0 ? '+' : x.pct < 0 ? '−' : ''}${n(Math.abs(x.pct), Math.abs(x.pct) < 10 ? 1 : 0)} %</span>`;
    return `<div class="tabla-wrap"><table class="tbl compacta cmp-tab"><thead><tr><th>Cifra</th><th>${esc(hoja(r.a))}</th><th>${esc(hoja(r.b))}</th><th>Diferencia</th><th>Diferencia %</th></tr></thead><tbody>${r.filas.map(x => `<tr data-cmp="${esc(x.k)}"><td>${esc(x.etiqueta)}${x.unidad ? ` <small class="muted">(${esc(x.unidad)})</small>` : ''}</td><td>${cel(x.a, x.dec)}</td><td>${cel(x.b, x.dec)}</td><td>${dif(x)}</td><td>${pc(x)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function grafico(el, r) {
    if (!C) return;
    const cat = [['oferta', 'Oferta'], ['demanda', 'Demanda'], ['aplicado', 'Aplicado'], ['deficit', 'Déficit']];
    const v = x => cat.map(([k]) => { const q = r.filas.find(f => f.k === k); return q && esNum(q[x]) ? q[x] : 0; });
    C.chart(el, { x: cat.map(c => c[1]), height: 260, yLabel: 'm³ de agua', unit: 'm³', series: [{ name: hoja(r.a), type: 'bar', color: COL.agua || '#2b6cb0', values: v('a') }, { name: hoja(r.b), type: 'bar', color: COL.riego || '#c2410c', values: v('b') }] });
  }
  function cardHtml() {
    return `<section class="card" id="card-comparar"><div class="card-h"><h3>Comparar fincas o temporadas</h3></div>
      <p class="small">Pon dos opciones lado a lado: <b>dos de tus fincas</b> (cada una en su temporada actual) o <b>dos temporadas de esta finca</b>. Verás la oferta, la demanda (total y por método de Kc), el agua aplicada, el déficit, el NDVI, el rendimiento y los kilos por m³, con las diferencias en %.</p>
      <div class="fgrid"><label class="fld"><span>Comparar</span><select data-cmp-modo><option value="temp">Dos temporadas de esta finca</option><option value="finca">Dos de mis fincas</option></select></label>
      <label class="fld"><span data-cmp-ea>Temporada A</span><select data-cmp-a></select></label><label class="fld"><span data-cmp-eb>Temporada B</span><select data-cmp-b></select></label></div>
      <div class="row wrap"><button class="btn primary" type="button" data-cmp-go>${ico('balance')} Comparar</button><span class="muted small" data-cmp-est></span></div>
      <div data-cmp-out class="mt"></div></section>`;
  }
  async function enlazar(el) {
    const c = el.querySelector('#card-comparar'); if (!c) return;
    const modo = $('[data-cmp-modo]', c), sa = $('[data-cmp-a]', c), sb = $('[data-cmp-b]', c), est = t => { $('[data-cmp-est]', c).textContent = t || ''; };
    let fincas = null;
    const llenar = async () => {
      const m = modo.value; let ops;
      if (m === 'temp') { ops = temporadas(A.P).map(t => [String(t.anio), t.etiqueta + (t.actual ? ' (actual)' : '')]); $('[data-cmp-ea]', c).textContent = 'Temporada A'; $('[data-cmp-eb]', c).textContent = 'Temporada B'; }
      else {
        if (!fincas) { try { fincas = await Auth.listar(); } catch (e) { fincas = []; } }
        const lst = fincas.length ? fincas : [{ id: A.P.id, nombre: A.P.finca.nombre }];
        if (!lst.some(f => f.id === A.P.id)) lst.unshift({ id: A.P.id, nombre: A.P.finca.nombre });
        ops = lst.map(f => [f.id, (f.nombre || 'Finca') + (f.id === A.P.id ? ' (esta)' : '')]); $('[data-cmp-ea]', c).textContent = 'Finca A'; $('[data-cmp-eb]', c).textContent = 'Finca B';
      }
      const h = ops.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(''); sa.innerHTML = h; sb.innerHTML = h;
      if (ops.length > 1) sb.selectedIndex = 1;
      $('[data-cmp-go]', c).disabled = ops.length < 2; est(ops.length < 2 ? (m === 'temp' ? 'Esta finca solo tiene una temporada con datos: carga clima o riegos de otra temporada para compararla.' : 'Necesitas al menos dos fincas en tu cuenta.') : '');
    };
    modo.onchange = llenar; await llenar();
    $('[data-cmp-go]', c).onclick = async () => {
      const m = modo.value, va = sa.value, vb = sb.value; if (va === vb) return toast('Elige dos opciones distintas.', 'error');
      est('Calculando…'); await new Promise(r => setTimeout(r, 30));
      try {
        let a, b;
        if (m === 'temp') { a = metricas(A.P, +va); b = metricas(A.P, +vb); }
        else { const [Pa, Pb] = [await datosFinca(va), await datosFinca(vb)]; a = metricas(Pa); b = metricas(Pb); }
        const r = comparar(a, b); est('');
        const out = $('[data-cmp-out]', c);
        out.innerHTML = `<div class="aviso verde small" data-cmp-lectura><b>Lectura:</b> ${esc(r.lectura)}</div><div data-cmp-ch class="mt"></div>${tabla(r)}<p class="muted small">Oferta = canal + pozo + volumen inicial del tranque de «Agua disponible». Demanda al 100 % de la ETc. Déficit del plan = demanda que el agua disponible no cubre. Rendimiento: cosecha anotada en el cuaderno o, si no hay, el esperado de cada sector. Productividad = kg ÷ agua aplicada (o riego del plan si no hay riegos anotados). Verde = mejor; rojo = peor.</p>`;
        grafico($('[data-cmp-ch]', out), r);
      } catch (e) { console.error(e); est(''); toast('No se pudo comparar: ' + (e.message || e), 'error'); }
    };
  }
  A.comparar = { enlazar, cardHtml };
  const v = A.vistas.balance;
  if (v && !v._cmp225) {
    v._cmp225 = true; const r0 = v.render;
    v.render = function (el) { const out = r0.apply(this, arguments); try { if (A.P.sectores.length) { el.insertAdjacentHTML('beforeend', cardHtml()); enlazar(el); } } catch (e) { console.error('comparar', e); } return out; };
  }
})(typeof window !== 'undefined' ? window : globalThis);
