/* Water Budget · v2.13 · Sondas de capacitancia estilo DropControl
   Se agrega, debajo de cada sonda, una vista con el gráfico «Sumado» (con las Líneas de Gestión NLL, CCS y PR),
   el gráfico «Apilado» por profundidad, eventos de riego y lluvia, rango de tiempo, el Kcs por balance semanal
   y la frecuencia de riego. No se quita nada de la vista de sondas anterior. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine;
  const { $, $$, esc, n0, ico, toast, card } = A;
  const num = v => E.num(v);
  const DIA = 86400000;
  const fdh = t => { const d = new Date(t); return d.toISOString().slice(8, 10) + '-' + d.toISOString().slice(5, 7) + '-' + d.toISOString().slice(0, 4) + ' ' + d.toISOString().slice(11, 16); };
  const COLORES = ['#9AD1E8', '#5FB4D6', '#2E93C0', '#1F77A8', '#2D5F94', '#3D4A86', '#4B3A74', '#5A2C62'];
  const COL_SON = A.COL.son; // se renueva en el mismo arreglo al cambiar de tema
  const memo = new Map();

  /** Análisis completo de una sonda: eventos, líneas sugeridas, Kcs semanal y frecuencia */
  function analisis(s) {
    const P = A.P, L = s.lecturas || [];
    const key = [s.id, L.length, L.length ? L[L.length - 1].t : 0, (P.clima.dias || []).length, (P.registros || []).length].join('|');
    const c = memo.get(s.id); if (c && c.key === key) return c.val;
    const desde = L.length ? E.iso(L[0].t) : P.finca.inicio, hasta = L.length ? E.iso(L[L.length - 1].t) : P.finca.fin;
    const clim = new Map(E.serieTemporada(P.clima.dias, desde, hasta, +P.finca.lat, +P.finca.elev).map(d => [d.fecha, d]));
    const diasRiego = []; (P.registros || []).forEach(r => { if (r && r.tipo === 'riego' && (r.sectores || []).includes(s.sectorId)) diasRiego.push(r.fecha); });
    const ppPorFecha = new Map([...clim.entries()].map(([f, d]) => [f, d.pp || 0]));
    const evs = E.eventosSonda(L, { diasRiego, ppPorFecha });
    const sug = E.lineasGestion(L, evs);
    const lineas = s.lineas && s.lineas.nll != null ? s.lineas : sug;
    const sem = E.semanas(desde, hasta), kcs = E.kcsSemanal(L, evs, lineas, sem, clim);
    const kcsMes = {}; for (let m = 1; m <= 12; m++) { const v = kcs.filter(k => k.ok && +k.inicio.slice(5, 7) === m).map(k => k.kcs); if (v.length >= 2) kcsMes[m] = E.quantile(v, 0.5); }
    const ult = L.length ? L[L.length - 1] : null;
    const last = kcs.filter(k => k.ok).slice(-1)[0], etcDia = last ? last.etc / (E.diffDays(last.inicio, last.fin) + 1) : NaN;
    const val = { evs, sug, lineas, kcs, kcsMes, desde, hasta, freq: E.frecuenciaRiego(lineas, etcDia, ult ? ult.mm : NaN), nivel: ult ? ult.mm : NaN, etcDia, climaSinReal: [...clim.values()].filter(d => !String(d.origen).startsWith('real')).length };
    memo.set(s.id, { key, val }); return val;
  }

  /* ---------- gráfico de tiempo (SVG propio) ---------- */
  const ticksNice = (lo, hi, n) => { const span = hi - lo || 1, raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p, st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p, out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(6)); return out; };
  function decimar(pts, t0, t1, max) { const v = pts.filter(p => p.t >= t0 && p.t <= t1); if (v.length <= max) return v; const k = Math.ceil(v.length / max), out = []; for (let i = 0; i < v.length; i += k) { const sl = v.slice(i, i + k); out.push({ t: sl[Math.floor(sl.length / 2)].t, v: E.mean(sl.map(x => x.v)) }); } return out; }
  /**
   * cfg: {el, h, t0, t1, series:[{name,color,pts:[{t,v}]}], capas:{nombres,colores,datos:[[v]],t:[]}, hlines:[{y,label,color}], eventos:[{t,tipo,mm}], yLabel}
   */
  function graficoTiempo(cfg) {
    const el = cfg.el; if (!el) return;
    const W = Math.max(320, el.clientWidth || 800), H = cfg.h || 260, m = { l: 52, r: 14, t: 24, b: 30 }, iw = W - m.l - m.r, ih = H - m.t - m.b, t0 = cfg.t0, t1 = cfg.t1 > cfg.t0 ? cfg.t1 : cfg.t0 + 1;
    const X = t => m.l + (t - t0) / (t1 - t0) * iw;
    let lo = Infinity, hi = -Infinity, cap = null, series = [];
    if (cfg.capas) {
      const c = cfg.capas, idx = []; for (let i = 0; i < c.t.length; i++) if (c.t[i] >= t0 && c.t[i] <= t1) idx.push(i);
      const k = Math.max(1, Math.ceil(idx.length / 700)), sel = []; for (let i = 0; i < idx.length; i += k) sel.push(idx[Math.floor(Math.min(idx.length - 1, i + k / 2))]);
      cap = { t: sel.map(i => c.t[i]), cum: [], nombres: c.nombres, colores: c.colores };
      const n = c.datos.length; for (let j = 0; j < n; j++) cap.cum.push(sel.map(i => { let s = 0; for (let q = 0; q <= j; q++) s += c.datos[q][i] || 0; return s; }));
      if (sel.length) { hi = Math.max(...cap.cum[n - 1]); lo = 0; }
    } else {
      series = cfg.series.map(s => Object.assign({}, s, { d: decimar(s.pts, t0, t1, 700) }));
      series.forEach(s => s.d.forEach(p => { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }));
    }
    (cfg.hlines || []).forEach(h => { if (isFinite(h.y)) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); } });
    if (!isFinite(lo)) { el.innerHTML = '<div class="chart-empty">Sin datos en este rango</div>'; return; }
    if (!cfg.capas) { const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad; } else hi *= 1.05;
    const Y = v => m.t + ih - (v - lo) / (hi - lo || 1) * ih;
    let g = '';
    ticksNice(lo, hi, 5).forEach(v => { g += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="ch-grid"/><text x="${m.l - 6}" y="${(Y(v) + 4).toFixed(1)}" class="ch-tick" text-anchor="end">${n0(v, v % 1 ? 1 : 0)}</text>`; });
    const span = (t1 - t0) / DIA, fmt = span <= 2.2 ? (t => new Date(t).toISOString().slice(11, 16)) : span <= 70 ? (t => new Date(t).toISOString().slice(8, 10) + '-' + new Date(t).toISOString().slice(5, 7)) : (t => new Date(t).toISOString().slice(5, 7) + '/' + new Date(t).toISOString().slice(2, 4));
    const paso = span <= 2.2 ? 4 * 3600000 : span <= 10 ? DIA : span <= 40 ? 5 * DIA : span <= 120 ? 15 * DIA : 30 * DIA, nt = Math.floor(iw / 70);
    let tk = Math.ceil(t0 / paso) * paso; const ks = []; for (; tk <= t1; tk += paso) ks.push(tk); const each = Math.max(1, Math.ceil(ks.length / nt));
    ks.forEach((t, i) => { if (i % each === 0) g += `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${m.t}" y2="${m.t + ih}" class="ch-grid v"/><text x="${X(t).toFixed(1)}" y="${m.t + ih + 18}" class="ch-tick" text-anchor="middle">${fmt(t)}</text>`; });
    if (cap) {
      const n = cap.cum.length;
      for (let j = n - 1; j >= 0; j--) { const top = cap.cum[j], bot = j ? cap.cum[j - 1] : top.map(() => 0); if (!cap.t.length) break; g += `<path d="M${cap.t.map((t, i) => X(t).toFixed(1) + ',' + Y(top[i]).toFixed(1)).join('L')}L${cap.t.slice().reverse().map((t, i) => X(t).toFixed(1) + ',' + Y(bot[cap.t.length - 1 - i]).toFixed(1)).join('L')}Z" fill="${cap.colores[j % cap.colores.length]}" opacity=".92"><title>${esc(cap.nombres[j] || '')}</title></path>`; }
    } else series.forEach(s => { if (!s.d.length) return; g += `<path d="M${s.d.map(p => X(p.t).toFixed(1) + ',' + Y(p.v).toFixed(1)).join('L')}" fill="none" stroke="${s.color}" stroke-width="${s.w || 1.8}" stroke-linejoin="round"/>`; });
    (cfg.hlines || []).forEach(h => { if (isFinite(h.y)) g += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(h.y).toFixed(1)}" y2="${Y(h.y).toFixed(1)}" stroke="${h.color}" stroke-width="1.8" stroke-dasharray="7 4"/><text x="${m.l + iw - 4}" y="${(Y(h.y) - 4).toFixed(1)}" text-anchor="end" class="ch-hl" fill="${h.color}">${esc(h.label)} ${n0(h.y, 1)}</text>`; });
    (cfg.eventos || []).forEach(e => { if (e.t < t0 || e.t > t1) return; const x = X(e.t).toFixed(1), c = e.tipo === 'lluvia' ? A.COL.lluvia : A.COL.nll; g += `<line x1="${x}" x2="${x}" y1="${m.t - 2}" y2="${m.t + ih}" stroke="${c}" stroke-width="1" opacity=".35"/><path d="M${x},${m.t + 8}l-4.5,-9h9z" fill="${c}"><title>${esc(e.tipo)} · ${fdh(e.t)} · +${n0(e.subida, 1)} mm</title></path>`; });
    if (cfg.yLabel) g += `<text x="12" y="${m.t + ih / 2}" class="ch-label" transform="rotate(-90 12 ${m.t + ih / 2})" text-anchor="middle">${esc(cfg.yLabel)}</text>`;
    const leyenda = (cap ? cap.nombres.map((n, j) => ({ name: n, color: cap.colores[j % cap.colores.length], bar: true })) : series.map(s => ({ name: s.name, color: s.color }))).concat((cfg.hlines || []).map(h => ({ name: h.label, color: h.color, line: true })));
    el.innerHTML = `<div class="dc-wrap"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${g}<line class="dc-guide" y1="${m.t}" y2="${m.t + ih}" visibility="hidden"/><rect class="dc-ov" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent"/></svg><div class="ch-tip"></div></div><div class="ch-legend">${leyenda.map(l => `<span><i style="background:${l.color};${l.bar ? '' : 'height:3px;border-radius:2px;'}"></i>${esc(l.name)}</span>`).join('')}${(cfg.eventos || []).length ? '<span><i style="background:#1F78B4;height:0;border:5px solid transparent;border-bottom:9px solid #1F78B4;border-top:0;background:none"></i>riego</span><span><i style="background:none;height:0;border:5px solid transparent;border-bottom:9px solid #2AA6B5;border-top:0"></i>lluvia</span>' : ''}</div>`;
    // tooltip
    const svg = $('svg', el), tip = $('.ch-tip', el), guide = $('.dc-guide', el), ov = $('.dc-ov', el), ref = cap ? { t: cap.t } : { t: (series[0] || { d: [] }).d.map(p => p.t) };
    ov.addEventListener('mousemove', ev => {
      const r = svg.getBoundingClientRect(), t = t0 + (ev.clientX - r.left - m.l) / iw * (t1 - t0); let bi = 0, bd = Infinity; ref.t.forEach((x, i) => { const d = Math.abs(x - t); if (d < bd) { bd = d; bi = i; } }); if (!ref.t.length) return;
      guide.setAttribute('x1', X(ref.t[bi])); guide.setAttribute('x2', X(ref.t[bi])); guide.setAttribute('visibility', 'visible');
      const filas = cap ? cap.nombres.map((n, j) => `<div><i style="background:${cap.colores[j % cap.colores.length]}"></i>${esc(n)}: <b>${n0((cap.cum[j][bi] - (j ? cap.cum[j - 1][bi] : 0)), 1)}</b></div>`).join('') + `<div>Total: <b>${n0(cap.cum[cap.cum.length - 1][bi], 1)}</b></div>` : series.map(s => { const p = s.d.reduce((b, q) => Math.abs(q.t - ref.t[bi]) < Math.abs(b.t - ref.t[bi]) ? q : b, s.d[0] || { t: 0, v: NaN }); return `<div><i style="background:${s.color}"></i>${esc(s.name)}: <b>${n0(p.v, 1)}</b></div>`; }).join('');
      tip.innerHTML = `<b>${fdh(ref.t[bi])}</b>${filas}`; tip.style.display = 'block'; const tx = X(ref.t[bi]) + 14; tip.style.left = (tx + tip.offsetWidth > W ? X(ref.t[bi]) - tip.offsetWidth - 14 : tx) + 'px'; tip.style.top = (m.t + 6) + 'px';
    });
    ov.addEventListener('mouseleave', () => { tip.style.display = 'none'; guide.setAttribute('visibility', 'hidden'); });
  }

  /* ---------- vista por sonda ---------- */
  const est = s => (A.temp.dc = A.temp.dc || {})[s.id] = (A.temp.dc[s.id] || { unidad: 'mm', rango: 'todo', desde: '', hasta: '' });
  function rangoT(s, e) {
    const L = s.lecturas, a = L[0].t, b = L[L.length - 1].t;
    if (e.rango === 'dia') return [b - DIA, b]; if (e.rango === 'semana') return [b - 7 * DIA, b]; if (e.rango === 'mes') return [b - 30 * DIA, b];
    if (e.rango === 'temp') { const P = A.P, i = Date.parse(P.finca.inicio + 'T00:00:00Z'), f = Date.parse(P.finca.fin + 'T23:59:59Z'); if (b >= i && a <= f) return [Math.max(a, i), Math.min(b, f)]; return [Math.max(a, b - 365 * DIA), b]; }
    if (e.rango === 'fechas' && e.desde && e.hasta) return [Date.parse(e.desde + 'T00:00:00Z'), Date.parse(e.hasta + 'T23:59:59Z')];
    return [a, b];
  }
  const nombreProf = (s, j) => String((s.columnas || [])[j] || 'Prof. ' + (j + 1)).replace(/\s*\((%|mm)\)\s*/i, '').replace(/^Sensor\s*/i, '');
  function cuerpo(s, i) {
    const P = A.P, e = est(s), an = analisis(s), L = s.lecturas || [];
    if (!L.length) return '';
    const nProf = (L[0].p || []).length, esp = s.esp || 100, k = e.unidad === 'pct' ? 100 / (Math.max(1, nProf || (s.columnas || []).length || 1) * esp) : 1, u = e.unidad === 'pct' ? '%' : 'mm';
    const sec = P.sectores.find(x => x.id === s.sectorId), li = s.lineas || an.sug || {}, fr = an.freq;
    const rg = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['temp', 'Temporada'], ['todo', 'Todo']];
    return card(`${ico('sondas')} Vista tipo DropControl · ${esc(s.nombre)}${sec ? ' · ' + esc(sec.nombre) : ''}`, `
      <div class="row wrap" style="gap:12px">
        <div class="seg sm" data-dc-u="${i}">${[['mm', 'mm'], ['pct', '%']].map(([v, t]) => `<label class="${e.unidad === v ? 'on' : ''}"><input type="radio" name="dcu${i}" value="${v}" ${e.unidad === v ? 'checked' : ''}>${t}</label>`).join('')}</div>
        <div class="seg sm" data-dc-r="${i}">${rg.map(([v, t]) => `<label class="${e.rango === v ? 'on' : ''}"><input type="radio" name="dcr${i}" value="${v}" ${e.rango === v ? 'checked' : ''}>${t}</label>`).join('')}</div>
        <label class="fld inline"><span>Desde</span><input type="date" data-dc-f="${i}" data-w="desde" value="${esc(e.desde)}"></label><label class="fld inline"><span>Hasta</span><input type="date" data-dc-f="${i}" data-w="hasta" value="${esc(e.hasta)}"></label></div>
      <h4>¿Hay agua suficiente en el perfil y cuándo toca regar?</h4>
      <p class="que-muestra"><b>Qué muestra:</b> la suma del agua de todas las profundidades (${u}) en el tiempo. Sube con cada riego o lluvia (▲) y baja con el consumo. Las líneas son las Líneas de Gestión: sobre NLL el agua se pierde por percolación; CCS es lo máximo que la planta aprovecha; bajo PR empieza el estrés y hay que regar.</p>
      <div id="dc-sum-${i}"></div>
      <div class="fgrid dc-lineas"><label class="fld"><span>NLL · Nivel de lleno (mm)</span><input type="number" step="any" data-dc-l="${i}" data-k="nll" value="${li.nll ?? ''}"></label><label class="fld"><span>CCS · Capacidad de campo sonda (mm)</span><input type="number" step="any" data-dc-l="${i}" data-k="ccs" value="${li.ccs ?? ''}"></label><label class="fld"><span>PR · Punto de recarga (mm)</span><input type="number" step="any" data-dc-l="${i}" data-k="pr" value="${li.pr ?? ''}"></label>
        <div class="fld"><span>Sugerencia automática</span><button class="btn sm" data-dc-sug="${i}">Usar sugeridas: NLL ${n0(an.sug && an.sug.nll, 1)} · CCS ${n0(an.sug && an.sug.ccs, 1)} · PR ${n0(an.sug && an.sug.pr, 1)}</button></div></div>
      <p class="muted small">${esc(an.sug ? an.sug.metodo : '')} ${an.evs.length} eventos de aporte detectados (${an.evs.filter(x => /^riego/.test(x.tipo)).length} riegos, ${an.evs.filter(x => x.tipo === 'lluvia').length} con lluvia).${s.lineas ? '' : ' Valores sin editar: son los sugeridos.'}</p>
      <details class="plegable222"><summary>Ver el apilado por profundidad (¿en qué profundidades está el agua?)</summary><h4>¿En qué profundidades está el agua?</h4>
      <p class="que-muestra"><b>Qué muestra:</b> el mismo total, apilado por profundidad (la banda más clara es la más superficial). Si una banda profunda casi no cambia, el riego no la está alcanzando; si se llena tras cada riego, el agua baja hasta ahí (posible percolación).</p>
      <div id="dc-apl-${i}">${nProf ? '' : '<p class="aviso sol small">Esta sonda se cargó solo con la suma del perfil. Para ver las profundidades, vuelve a importar el CSV con una columna por profundidad.</p>'}</div></details>
      <div class="grid2"><div><h4>¿Cuánto consume el viñedo y cuánto vale su Kcs cada semana?</h4>
        <p class="que-muestra"><b>Qué muestra:</b> balance de la sonda por semana, <code>ETc = R + Pef − Pprof − ΔS</code> y <code>Kcs = ETc / ETo</code> (mm por semana). R: riegos y Pef: lluvias que la sonda vio entrar; Pprof: lo que sube sobre el NLL (percolación); ΔS: cambio del agua en el perfil.${an.climaSinReal ? ` <b>${an.climaSinReal} días sin clima real</b> usan ETo promedio.` : ''}</p>
        <div class="tabla-wrap alto-s"><table class="tbl compacta"><thead><tr><th>Semana</th><th>R</th><th>Pef</th><th>Pprof</th><th>ΔS</th><th>ETc</th><th>ETo</th><th>Kcs</th></tr></thead><tbody>${an.kcs.map(q => q.ok ? `<tr><td>${q.inicio.slice(8, 10)}-${q.inicio.slice(5, 7)}-${q.inicio.slice(0, 4)}</td><td>${n0(q.R, 1)}</td><td>${n0(q.Pef, 1)}</td><td>${n0(q.Pprof, 1)}</td><td>${n0(q.dS, 1)}</td><td>${n0(q.etc, 1)}</td><td>${n0(q.eto, 1)}</td><td><b>${n0(q.kcs, 2)}</b></td></tr>` : `<tr class="apagada"><td>${q.inicio.slice(8, 10)}-${q.inicio.slice(5, 7)}-${q.inicio.slice(0, 4)}</td><td colspan="7" class="small">${esc(q.motivo)}</td></tr>`).join('')}</tbody></table></div></div>
      <div><h4>¿Cada cuántos días regar?</h4>
        <p class="que-muestra"><b>Qué muestra:</b> con el consumo de la última semana calculada, cuántos días tarda el perfil en bajar de la CCS al PR (frecuencia) y cuántos faltan hoy para llegar al PR.</p>
        ${fr ? `<table class="tbl compacta"><tbody><tr><td>Consumo reciente (ETc)</td><td><b>${n0(fr.etcDia, 2)} mm/día</b></td></tr><tr><td>Lámina a reponer (NLL − PR)</td><td>${n0(fr.lamina, 1)} mm</td></tr><tr><td>Agua útil (CCS − PR)</td><td>${n0(fr.util, 1)} mm</td></tr><tr><td><b>Frecuencia sugerida</b></td><td><b>cada ${n0(fr.diasEntreRiegos, 1)} días</b></td></tr><tr><td>Nivel al final de los datos (${fdh(L[L.length - 1].t)})</td><td>${n0(an.nivel, 1)} mm</td></tr><tr><td>Días hasta el PR desde ese nivel</td><td><b>${n0(fr.diasHastaPR, 1)} días</b></td></tr></tbody></table>` : '<p class="muted small">Faltan semanas completas con ETo para calcular el consumo.</p>'}
        ${Object.keys(an.kcsMes).length ? `<p class="small">Kcs mensual (mediana de las semanas): ${Object.entries(an.kcsMes).map(([m, v]) => E.MESES[m] + ' ' + n0(v, 2)).join(' · ')}.</p>` : ''}
        ${sec ? `<p class="muted small">Para usar este Kcs en la demanda: Métodos y parámetros → Métodos de demanda hídrica → Factor de irrigación.</p>` : ''}</div></div>`);
  }
  function dibujar(s, i, box) {
    const e = est(s), an = analisis(s), L = s.lecturas || []; if (!L.length) return;
    const [t0, t1] = rangoT(s, e), nProf = (L[0].p || []).length, esp = s.esp || 100, k = e.unidad === 'pct' ? 100 / (Math.max(1, nProf || (s.columnas || []).length || 1) * esp) : 1, u = e.unidad === 'pct' ? '%' : 'mm';
    const li = s.lineas || an.sug || {}, hl = [['NLL', li.nll, A.COL.nll], ['CCS', li.ccs, A.COL.ccs], ['PR', li.pr, A.COL.pr]].filter(x => isFinite(+x[1]) && x[1] !== '').map(([l, y, c]) => ({ label: l, y: +y * k, color: c }));
    graficoTiempo({ el: $(`#dc-sum-${i}`, box), h: 280, t0, t1, yLabel: 'Sumado (' + u + ')', hlines: hl, eventos: an.evs, series: [{ name: 'Sumado: ' + (nProf || '') + (nProf ? ' profundidades' : 'perfil'), color: COL_SON[0], pts: L.map(r => ({ t: r.t, v: r.mm * k })) }] });
    if (nProf) graficoTiempo({ el: $(`#dc-apl-${i}`, box), h: 260, t0, t1, yLabel: 'Apilado (' + u + ')', hlines: hl, eventos: an.evs, capas: { t: L.map(r => r.t), datos: Array.from({ length: nProf }, (_, j) => L.map(r => (r.p && r.p[j] || 0) * k)), nombres: Array.from({ length: nProf }, (_, j) => nombreProf(s, j)), colores: COLORES } });
  }
  function enlazar(s, i, box) {
    const e = est(s), rep = () => { box.innerHTML = cuerpo(s, i); dibujar(s, i, box); enlazar(s, i, box); };
    $$(`[name=dcu${i}]`, box).forEach(r => r.onchange = () => { e.unidad = r.value; rep(); });
    $$(`[name=dcr${i}]`, box).forEach(r => r.onchange = () => { e.rango = r.value; if (r.value !== 'fechas') { e.desde = ''; e.hasta = ''; } rep(); });
    $$(`[data-dc-f="${i}"]`, box).forEach(x => x.onchange = () => { e[x.dataset.w] = x.value; if (e.desde && e.hasta) { e.rango = 'fechas'; rep(); } });
    $$(`[data-dc-l="${i}"]`, box).forEach(x => x.onchange = () => { s.lineas = s.lineas || Object.assign({}, analisis(s).sug); s.lineas[x.dataset.k] = x.value === '' ? '' : num(x.value); A.procesarSondas(); A.cambio(); });
    const sg = $(`[data-dc-sug="${i}"]`, box); if (sg) sg.onclick = () => { const q = analisis(s).sug; s.lineas = { nll: q.nll, ccs: q.ccs, pr: q.pr }; A.procesarSondas(); A.cambio(); toast('Líneas de gestión sugeridas aplicadas'); };
  }
  function pintar(el) {
    const P = A.P; if (!P.sondas || !P.sondas.length) return;
    P.sondas.forEach((s, i) => {
      let box = $(`[data-dc="${i}"]`, el);
      if (!box) { const base = $(`[data-son="${i}"]`, el); if (!base) return; base.insertAdjacentHTML('afterend', `<div data-dc="${i}"></div>`); box = $(`[data-dc="${i}"]`, el); }
      if (!(s.lecturas || []).length) return;
      box.innerHTML = cuerpo(s, i); dibujar(s, i, box); enlazar(s, i, box);
    });
    // varias sondas: comparación
    let cmp = $('#dc-cmp', el);
    if (P.sondas.filter(s => (s.lecturas || []).length).length >= 2) {
      const ult = $$('[data-dc]', el).pop();
      if (!cmp && ult) { ult.insertAdjacentHTML('afterend', '<div id="dc-cmp"></div>'); cmp = $('#dc-cmp', el); }
      const sel = A.temp.dcSel = A.temp.dcSel || P.sondas.map(s => s.id);
      cmp.innerHTML = card(`${ico('sondas')} Varias sondas y sectores a la vez`, `<p class="que-muestra"><b>Qué muestra:</b> el agua del perfil de cada sonda como % de su capacidad de medida, para comparar sectores aunque las sondas tengan distinto número de profundidades.</p><div class="row wrap">${P.sondas.map((s, i) => `<label class="chk"><input type="checkbox" data-dc-c="${s.id}" ${sel.includes(s.id) ? 'checked' : ''}><span style="color:${COL_SON[i % 6]}">${esc(s.nombre)}</span></label>`).join('')}</div><div id="dc-cmp-ch"></div>`);
      const dib = () => { const ss = P.sondas.filter(s => A.temp.dcSel.includes(s.id) && (s.lecturas || []).length); if (!ss.length) { $('#dc-cmp-ch', cmp).innerHTML = '<div class="chart-empty">Elige al menos una sonda</div>'; return; } const t0 = Math.min(...ss.map(s => s.lecturas[0].t)), t1 = Math.max(...ss.map(s => s.lecturas[s.lecturas.length - 1].t));
        graficoTiempo({ el: $('#dc-cmp-ch', cmp), h: 260, t0, t1, yLabel: 'Perfil (%)', series: ss.map(s => { const n = (s.lecturas[0].p || []).length || (s.columnas || []).length || 1, k = 100 / (n * (s.esp || 100)); return { name: s.nombre, color: COL_SON[P.sondas.indexOf(s) % 6], pts: s.lecturas.map(r => ({ t: r.t, v: r.mm * k })) }; }) }); };
      $$('[data-dc-c]', cmp).forEach(c => c.onchange = () => { const id = c.dataset.dcC; A.temp.dcSel = A.temp.dcSel.filter(x => x !== id).concat(c.checked ? [id] : []); dib(); }); dib();
    }
  }
  function iniciar() {
    const v = A.vistas.sondas; if (!v || v._v213) return; v._v213 = true;
    const r0 = v.render, s0 = v.salidas;
    v.render = function (el) { r0.apply(this, arguments); try { pintar(el); } catch (e) { console.error('v213 sondas', e); } };
    v.salidas = function (el) { s0.apply(this, arguments); try { pintar(el || $('#view')); } catch (e) { console.error('v213 sondas', e); } };
  }
  A.sonda213 = { analisis, graficoTiempo };
  iniciar();
})(window);
