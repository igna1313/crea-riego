/* Water Budget · v2.24 · P22 · Potencial hídrico xilemático (cámara de presión) como control del riego deficitario.
 * Las mediciones se anotan en el Cuaderno de campo (tipo «Lectura / medición», variable «Potencial hídrico xilemático»). Para cada sector y etapa
 * se compara con una banda buscada (editable por variedad y etapa; valores de literatura como punto de partida) y se muestra un semáforo,
 * un gráfico y un aviso de «déficit más fuerte / más débil de lo buscado» junto a la estrategia vigente.
 * NO cambia ningún cálculo del programa ni del balance: es solo información de control. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine;
  const VARIABLE = 'Potencial hídrico xilemático';
  const TOL = 0.1; // MPa: hasta 0,1 MPa fuera de la banda es «cerca» (amarillo); más allá es «fuera» (rojo)
  /** Bandas de partida (MPa, medición de mediodía con cámara de presión). min = más negativo; max = menos negativo. */
  const BANDAS_DEF = {
    pleno: { min: -0.8, max: -0.4, nombre: 'Riego completo (sin déficit)' },
    deficit: { min: -1.2, max: -0.8, nombre: 'Déficit controlado (RDC moderado)' }
  };
  const FUENTES = [
    { id: 'andrews2025', txt: 'Andrews, E. (2025). Stem water potential (hoja de orientación). UC Cooperative Extension, Specialty Crops. Uva de vino: bien regada −4 a −8 bar (−0,4 a −0,8 MPa); estrés leve a moderado −9 a −12 bar (−0,9 a −1,2 MPa); severo bajo −12 bar (bajo −1,2 MPa). La conversión a MPa es 1 MPa = 10 bar.' },
    { id: 'williams2002', txt: 'Williams, L. E. y Araujo, F. J. (2002). Correlations among predawn leaf, midday leaf, and midday stem water potential and their correlations with other measures of soil and plant water status in Vitis vinifera. J. Amer. Soc. Hort. Sci. 127(3): 448–454. En Napa (1999) el potencial de tallo al mediodía varió entre −0,55 y −1,65 MPa a lo largo de la temporada.' },
    { id: 'chone2001', txt: 'Choné, X., van Leeuwen, C., Dubourdieu, D. y Gaudillère, J. P. (2001). Stem water potential is a sensitive indicator of grapevine water status. Annals of Botany 87: 477–483. Respalda el uso del potencial de tallo como indicador del estado hídrico de la vid.' }
  ];
  const NOTA = 'Los valores son una referencia general para uva de vino y NO son del proyecto de tesis: la banda buscada depende de la variedad, el sitio y el objetivo enológico, por eso es editable. Las mediciones se interpretan como potencial de tallo (xilema) al mediodía solar.';
  const r2 = v => Math.round(v * 100) / 100;

  /** Valor de una medición → MPa negativo. Acepta MPa (por defecto), bar o kPa; el signo se ignora (se escribe −1,1 o 1,1). */
  function aMPa(valor, unidad) {
    let v = typeof valor === 'number' ? valor : E.num(String(valor ?? '').replace(/[−–]/g, '-')); if (!isFinite(v)) return NaN;
    const u = String(unidad || '').toLowerCase().replace(/\s/g, '');
    if (u === 'bar' || u === 'bares' || u === 'bars') v = v / 10; else if (u === 'kpa') v = v / 1000; else if (u === 'atm') v = v * 0.101325;
    v = -Math.abs(v); return v < -6 ? NaN : r2(v); // más allá de −6 MPa no es una medición de vid
  }
  const esXilema = r => !!r && r.tipo === 'lectura' && /xilem|xylem|tallo|stem/i.test(String(r.variable || ''));
  /** Mediciones de xilema del cuaderno: [{id, fecha, sectores, psi, nota}] ordenadas por fecha */
  function lecturas(P) {
    return (P.registros || []).filter(esXilema).map(r => ({ id: r.id, fecha: r.fecha, sectores: r.sectores || [], psi: aMPa(r.valor, r.unidad), nota: r.nota || '' })).filter(x => isFinite(x.psi)).sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  /** % de la ETc de la estrategia vigente para variedad y etapa (sin la extensión del envero del Chardonnay) */
  function pctRegla(P, variedad, et) { const d = P.demanda || {}; return E.pctEstrategia(d.estrategia || 'completo', variedad, et, d.reglas); }
  /** Banda buscada para variedad y etapa: la editada por el usuario o la de partida según la estrategia vigente */
  function banda(P, variedad, et, pctDia) {
    const o = ((((P.xilema || {}).umbrales || {})[variedad] || {})[et]) || null;
    if (o && isFinite(+o.min) && isFinite(+o.max) && o.min !== '' && o.max !== '') return { min: Math.min(+o.min, +o.max), max: Math.max(+o.min, +o.max), origen: 'editada', pct: pctDia };
    const pct = pctDia != null ? pctDia : pctRegla(P, variedad, et), b = pct < 100 ? BANDAS_DEF.deficit : BANDAS_DEF.pleno;
    return { min: b.min, max: b.max, origen: 'literatura', pct, nombre: b.nombre };
  }
  /** Compara una medición con la banda */
  function evaluar(psi, b) {
    if (!isFinite(psi) || !b) return null;
    if (psi >= b.min && psi <= b.max) return { donde: 'dentro', nivel: 'ok', dif: 0, texto: 'dentro de lo buscado' };
    if (psi < b.min) { const d = b.min - psi; return { donde: 'fuerte', nivel: d <= TOL + 1e-9 ? 'cerca' : 'fuera', dif: r2(d), texto: 'déficit más fuerte de lo buscado' }; }
    const d = psi - b.max; return { donde: 'debil', nivel: d <= TOL + 1e-9 ? 'cerca' : 'fuera', dif: r2(d), texto: 'déficit más débil de lo buscado' };
  }
  /** Etapa y % de ETc de un sector en una fecha (del cálculo diario); null si la fecha está fuera de la temporada */
  function etapaEn(R, k, fecha) { const s = R && R.dem && R.dem.sectores[k]; const d = s && s.dias.find(x => x.fecha === fecha); return d ? { etapa: d.etapa === 'S0' ? 'S1' : d.etapa, pct: d.pct } : null; }
  /** Análisis por sector: mediciones con su etapa, banda y evaluación; la última es la que da el semáforo */
  function analizar(P, R) {
    const L = lecturas(P), est = (P.demanda || {}).estrategia || 'completo';
    const sectores = P.sectores.map((s, k) => {
      const mias = L.filter(l => l.sectores.includes(s.id)).map(l => { const e = etapaEn(R, k, l.fecha), b = e ? banda(P, s.variedad, e.etapa, e.pct) : null; return Object.assign({}, l, { etapa: e ? e.etapa : null, pct: e ? e.pct : null, banda: b, eval: b ? evaluar(l.psi, b) : null }); });
      const ult = mias.length ? mias[mias.length - 1] : null;
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, lecturas: mias, ultima: ult, estado: ult && ult.eval ? ult.eval : null };
    });
    const avisos = sectores.filter(x => x.ultima && x.estado && x.estado.donde !== 'dentro').map(x => ({ sector: x.nombre, id: x.id, fecha: x.ultima.fecha, psi: x.ultima.psi, banda: x.ultima.banda, etapa: x.ultima.etapa, donde: x.estado.donde, nivel: x.estado.nivel, dif: x.estado.dif, texto: x.estado.texto }));
    return { estrategia: est, sectores, avisos, n: L.length };
  }
  const API = { VARIABLE, BANDAS_DEF, FUENTES, NOTA, TOL, aMPa, esXilema, lecturas, pctRegla, banda, evaluar, etapaEn, analizar };
  if (isNode) { module.exports = API; return; }
  root.Xilema = API;

  const A = root.APP; if (!A) return;
  const { $, $$, esc, n0, ico, toast, card, modal } = A;
  const ESTR = A.ESTR || {};
  const f2 = v => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const NIV = { ok: ['verde', 'Dentro de lo buscado'], cerca: ['sol', 'Cerca del límite'], fuera: ['coral', 'Fuera de lo buscado'] };
  const hoyISO = () => new Date().toISOString().slice(0, 10);

  function avisoTexto(a, est) { return `<b>${esc(a.sector)}</b> · ${esc(a.fecha)}: Ψ xilema <b>${f2(a.psi)} MPa</b> (buscado ${f2(a.banda.min)} a ${f2(a.banda.max)} MPa${a.etapa ? ' en «' + esc(E.ETAPAS[a.etapa]) + '»' : ''}): <b>${esc(a.texto)}</b>${a.nivel === 'cerca' ? ' (por poco)' : ''}.`; }
  A.xilemaAvisoHtml = function () {
    if (!A.P || !A.R || !A.P.sectores.length) return '';
    const an = analizar(A.P, A.R); if (!an.n) return '';
    const est = ESTR[an.estrategia] || an.estrategia;
    if (!an.avisos.length) return `<div class="aviso agua small" data-xil-aviso>Estrategia vigente: <b>${esc(est)}</b>. Mediciones de Ψ xilema: todas las últimas están dentro de lo buscado.</div>`;
    return `<div class="aviso ${an.avisos.some(a => a.nivel === 'fuera') ? 'coral' : 'sol'} small" data-xil-aviso><b>Control con cámara de presión · estrategia vigente: ${esc(est)}</b><ul>${an.avisos.map(a => `<li>${avisoTexto(a, est)}</li>`).join('')}</ul><span class="muted">Es solo información de control: no cambia los cálculos del programa.</span></div>`;
  };

  /* ---------- gráfico: mediciones de un sector contra la banda buscada de cada semana ---------- */
  function svgSector(x, R) {
    const W = 640, H = 230, m = { l: 46, r: 12, t: 12, b: 30 }, sem = R.semanas, k = A.P.sectores.findIndex(s => s.id === x.id), iw = W - m.l - m.r, ih = H - m.t - m.b;
    const t0 = new Date(sem[0].inicio + 'T00:00:00Z').getTime(), t1 = new Date(sem[sem.length - 1].fin + 'T23:59:59Z').getTime();
    const px = f => m.l + (new Date(f + 'T12:00:00Z').getTime() - t0) / (t1 - t0) * iw;
    const bandas = sem.map(w => { const e = etapaEn(R, k, w.inicio); return e ? { w, b: banda(A.P, x.variedad, e.etapa, e.pct) } : null; }).filter(Boolean);
    const vals = x.lecturas.map(l => l.psi).concat(bandas.flatMap(q => [q.b.min, q.b.max]));
    const lo = Math.min(-0.2, Math.floor((Math.min(...vals) - 0.1) * 5) / 5), hi = 0;
    const py = v => m.t + (hi - v) / (hi - lo) * ih;
    const ticks = []; for (let v = hi; v >= lo - 1e-9; v -= 0.2) ticks.push(r2(v));
    const col = { ok: 'var(--ok)', cerca: 'var(--sol)', fuera: 'var(--coral)' };
    const rects = bandas.map(q => { const xa = px(q.w.inicio), xb = Math.min(m.l + iw, px(q.w.fin) + iw / sem.length * 0.15); return `<rect x="${xa.toFixed(1)}" y="${py(q.b.max).toFixed(1)}" width="${Math.max(1, xb - xa).toFixed(1)}" height="${Math.max(1, py(q.b.min) - py(q.b.max)).toFixed(1)}" fill="var(--ok-s)" stroke="none"/>`; }).join('');
    const meses = []; sem.forEach(w => { const d = w.inicio.slice(5, 7); if (!meses.length || meses[meses.length - 1].d !== d) meses.push({ d, x: px(w.inicio), t: E.MESES[+d] }); });
    const pts = x.lecturas.map(l => ({ l, x: px(l.fecha), y: py(l.psi) }));
    return `<svg viewBox="0 0 ${W} ${H}" class="xil-svg" role="img" aria-label="Potencial hídrico xilemático de ${esc(x.nombre)} frente a la banda buscada">
      ${ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${py(v).toFixed(1)}" y2="${py(v).toFixed(1)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${(py(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--muted)">${f2(v)}</text>`).join('')}
      ${rects}${meses.map(q => `<text x="${q.x.toFixed(1)}" y="${H - 10}" font-size="11" fill="var(--muted)">${esc(q.t)}</text>`).join('')}
      <polyline points="${pts.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ')}" fill="none" stroke="var(--ink2)" stroke-width="1.4"/>
      ${pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5.5" fill="${col[(p.l.eval || { nivel: 'ok' }).nivel]}" stroke="var(--card)" stroke-width="1.5"><title>${esc(p.l.fecha)} · ${f2(p.l.psi)} MPa${p.l.eval ? ' · ' + esc(p.l.eval.texto) : ''}</title></circle>`).join('')}
      <text x="${m.l}" y="9" font-size="10" fill="var(--muted)">MPa (franja verde = banda buscada)</text></svg>`;
  }

  /* ---------- tarjeta en el Cuaderno de campo ---------- */
  function filaUmbral(v, et) { const P = A.P, b = banda(P, v, et), ed = b.origen === 'editada'; return `<td><div class="xil-ed ${ed ? 'ed' : ''}"><input type="text" inputmode="decimal" data-xl="${esc(v)}|${et}|min" value="${f2(b.min).replace('.', ',')}" aria-label="${esc(v)} ${et} mínimo"><span>a</span><input type="text" inputmode="decimal" data-xl="${esc(v)}|${et}|max" value="${f2(b.max).replace('.', ',')}" aria-label="${esc(v)} ${et} máximo"></div><small class="muted">${pctRegla(P, v, et)} % ETc${ed ? ' · editada' : ''}</small></td>`; }
  function cardXilema() {
    const P = A.P, R = A.R, an = A.R ? analizar(P, R) : { sectores: [], avisos: [], n: 0, estrategia: P.demanda.estrategia };
    const vars = [...new Set(P.sectores.map(s => s.variedad).filter(Boolean))], sel = A.temp.xilSel && an.sectores.some(s => s.id === A.temp.xilSel) ? A.temp.xilSel : ((an.sectores.find(s => s.lecturas.length) || an.sectores[0] || {}).id);
    A.temp.xilSel = sel;
    const hayEd = Object.keys((P.xilema || {}).umbrales || {}).length > 0, ed = A.puedeEditar ? A.puedeEditar() : true;
    const sem = an.sectores.map(s => { const u = s.ultima, st = s.estado; const [cl, tx] = st ? NIV[st.nivel] : ['', u ? 'Sin banda para esa fecha' : 'Sin mediciones']; return `<tr><td><b>${esc(s.nombre)}</b><br><small class="muted">${esc(s.variedad)}</small></td><td>${u ? esc(u.fecha) : '–'}</td><td>${u ? '<b>' + f2(u.psi) + '</b> MPa' : '–'}</td><td>${u && u.banda ? f2(u.banda.min) + ' a ' + f2(u.banda.max) : '–'}<br><small class="muted">${u && u.etapa ? esc(E.ETAPAS[u.etapa]) : ''}</small></td><td><span class="chip sm ${cl}">${esc(tx)}</span>${st && st.donde !== 'dentro' ? `<br><small>${esc(st.texto)}</small>` : ''}</td><td>${s.lecturas.length}</td></tr>`; }).join('');
    const x = an.sectores.find(s => s.id === sel);
    return `<section class="card" id="card-xilema"><div class="card-h"><h3>Potencial hídrico xilemático (cámara de presión)</h3><div class="card-acc">${ed ? `<button class="btn primary sm" id="xl-nuevo" type="button">${ico('mas')} Anotar medición</button>` : ''}</div></div>
      <p class="small">Control del riego deficitario con la cámara de presión: el potencial de tallo (Ψ xilema) al mediodía se compara con la banda buscada de cada variedad y etapa. Estrategia vigente: <b>${esc(ESTR[an.estrategia] || an.estrategia)}</b>. <b>No cambia los cálculos</b> del programa ni del balance.</p>
      ${A.xilemaAvisoHtml()}
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Última medición</th><th>Ψ xilema</th><th>Buscado (MPa)</th><th>Semáforo</th><th>N.º</th></tr></thead><tbody>${sem}</tbody></table></div>
      ${an.n ? `<div class="row wrap" style="margin-top:10px"><label class="fld inline"><span>Gráfico del sector</span><select data-xl-sel>${an.sectores.map(s => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.nombre)}${s.lecturas.length ? ' (' + s.lecturas.length + ')' : ''}</option>`).join('')}</select></label></div>${x && x.lecturas.length ? svgSector(x, R) : '<p class="muted small">Este sector aún no tiene mediciones de Ψ xilema.</p>'}` : '<p class="muted small">Aún no hay mediciones de Ψ xilema en el cuaderno. Usa «Anotar medición» (o el tipo «Lectura / medición» con la variable «Potencial hídrico xilemático»).</p>'}
      <details class="xil-det"><summary>Banda buscada por variedad y etapa (editable)</summary>
        <p class="muted small">Valores de partida (MPa, mediodía): <b>${f2(BANDAS_DEF.pleno.min)} a ${f2(BANDAS_DEF.pleno.max)}</b> donde la estrategia vigente riega el 100 % de la ETc y <b>${f2(BANDAS_DEF.deficit.min)} a ${f2(BANDAS_DEF.deficit.max)}</b> donde la reduce (déficit controlado moderado). Escribe otro rango para cambiarlo; los valores editados quedan marcados.</p>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Variedad</th>${['S1', 'S2', 'S3', 'S4'].map(e => `<th>${esc(E.ETAPAS[e])}</th>`).join('')}</tr></thead><tbody>${vars.map(v => `<tr><td><b>${esc(v)}</b></td>${['S1', 'S2', 'S3', 'S4'].map(e => filaUmbral(v, e)).join('')}</tr>`).join('')}</tbody></table></div>
        ${ed ? `<div class="row"><button class="btn sm" id="xl-reset" type="button" ${hayEd ? '' : 'disabled'}>Volver a los valores de partida</button></div>` : ''}
        <h4>Fuentes</h4><ul class="small">${FUENTES.map(f => `<li>${esc(f.txt)}</li>`).join('')}</ul><p class="muted small">${esc(NOTA)}</p></details></section>`;
  }
  async function nueva() {
    const P = A.P, sel = A.temp.xilSel || (P.sectores[0] || {}).id; if (!P.sectores.length) return toast('Agrega sectores primero', 'error');
    let out = null;
    const html = `<div class="fgrid"><label class="fld"><span>Sector</span><select data-xn="sector">${P.sectores.map(s => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label><label class="fld"><span>Fecha</span><div class="inp"><input type="date" data-xn="fecha" max="${hoyISO()}" value="${hoyISO()}"></div></label>
      <label class="fld"><span>Ψ xilema (mediodía)</span><div class="inp"><input type="text" inputmode="decimal" data-xn="valor" placeholder="-1,1"><em>MPa</em></div></label></div>
      <label class="fld"><span>Nota (opcional)</span><textarea data-xn="nota" maxlength="300" rows="2" placeholder="Hojas medidas, hora, condición del día…"></textarea></label><p class="muted small">Puedes escribirlo con o sin signo (−1,1 o 1,1). Si lo mediste en bar, divide por 10.</p><div class="aviso coral small" data-xn-err style="display:none"></div>`;
    const ok = await modal({ titulo: 'Anotar potencial hídrico xilemático', html, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Guardar', v: 'ok', cls: 'primary' }], validar: (v, w) => { const g = k => $(`[data-xn=${k}]`, w).value; const psi = aMPa(g('valor'), 'MPa'); if (!isFinite(psi) || psi === 0) { const e = $('[data-xn-err]', w); e.style.display = ''; e.textContent = 'Escribe un valor entre 0 y 6 MPa (por ejemplo −1,1).'; return false; } out = { sector: g('sector'), fecha: g('fecha'), valor: psi, nota: g('nota') }; } });
    if (ok !== 'ok' || !out) return;
    try { A.agregarRegistro({ tipo: 'lectura', fecha: out.fecha, sectores: [out.sector], variable: VARIABLE, valor: out.valor, unidad: 'MPa', nota: out.nota }); A.temp.xilSel = out.sector; toast('Medición anotada'); const v = $('#view'); if (v && A.vista === 'cuaderno') { A.vistas.cuaderno.render(v); } }
    catch (e) { toast('No se pudo anotar: ' + e.message, 'error'); }
  }
  A.xilemaAnotar = nueva;
  function enlazar(el) {
    const c = el.querySelector('#card-xilema'); if (!c) return;
    const nb = $('#xl-nuevo', c); if (nb) nb.onclick = nueva;
    const sel = $('[data-xl-sel]', c); if (sel) sel.onchange = () => { A.temp.xilSel = sel.value; repintar(el); };
    $$('[data-xl]', c).forEach(i => i.onchange = () => {
      const [v, et, lado] = i.dataset.xl.split('|'), P = A.P, x = E.num(i.value);
      if (!isFinite(x)) return repintar(el);
      const o = ((P.xilema = P.xilema || { umbrales: {} }).umbrales[v] = P.xilema.umbrales[v] || {});
      const b = banda(P, v, et), n = o[et] = Object.assign({ min: b.min, max: b.max }, o[et] || {});
      n[lado] = -Math.abs(x); A.guardarLuego(); repintar(el, true);
    });
    const rs = $('#xl-reset', c); if (rs) rs.onclick = () => { if (A.P.xilema) A.P.xilema.umbrales = {}; A.guardarLuego(); repintar(el, true); };
  }
  let repintando = false;
  function repintar(el, abierto) {
    if (repintando) return; const c = el.querySelector('#card-xilema'); if (!c || !c.isConnected) return;
    repintando = true;
    setTimeout(() => {
      try { const c2 = el.querySelector('#card-xilema'); if (!c2) return; const open = abierto || (c2.querySelector('details') || {}).open, t = document.createElement('template'); t.innerHTML = cardXilema().trim(); c2.replaceWith(t.content.firstElementChild); if (open) { const d = el.querySelector('#card-xilema details'); if (d) d.open = true; } enlazar(el); }
      catch (e) { console.warn('xilema', e); } finally { repintando = false; }
    }, 0);
  }
  const vc = A.vistas.cuaderno;
  if (vc && !vc._xl224) {
    vc._xl224 = true; const r0 = vc.render;
    vc.render = function (el) { const out = r0.apply(this, arguments); try { if (A.P.sectores.length) { const o = el.querySelector('[data-out="resreg"]'); const h = cardXilema(); if (o) o.insertAdjacentHTML('afterend', h); else el.insertAdjacentHTML('beforeend', h); enlazar(el); } } catch (e) { console.error('xilema', e); } return out; };
  }
  /* aviso junto a la estrategia en Demanda */
  const vd = A.vistas.demanda;
  if (vd && !vd._xl224) {
    vd._xl224 = true; const s0 = vd.salidas;
    vd.salidas = function (el) {
      const out = s0.apply(this, arguments);
      try { const e = el && el.querySelector('[data-out="estr"]'); if (e) { const h = A.xilemaAvisoHtml(); const ya = e.parentElement.querySelector('[data-xil-aviso]'); if (ya) ya.remove(); if (h) e.insertAdjacentHTML('afterend', h); } } catch (er) { console.error('xilema en demanda', er); }
      return out;
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
