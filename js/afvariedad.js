/* Water Budget · v2.48 · «Área foliar, IAF y Kc por variedad» (Chardonnay, Malbec y Pinot Noir).
 * Se ingresa el largo de brote (y, si se quiere, el NDVI) y entrega el área foliar del brote y de la planta, el IAF (área foliar / marco de plantación)
 * y el Kc (Munitz, el mismo del método IAF). Usa las ecuaciones propias de cada variedad (Viñedos Emiliana Limarí) que están en Engine;
 * aquí NO se muestran las ecuaciones, solo los valores. Es un AGREGADO: se dibuja en «Métodos y parámetros» y en «Sectores de riego».
 * Con la casilla activada (por defecto), el Kc por IAF de los sectores de esas variedades usa estas ecuaciones en vez de Costanza. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine; if (!A || !E || !E.calculoVariedad) return;
  const { $, $$, esc, n0 } = A;
  const VARS = ['Chardonnay', 'Malbec', 'Pinot Noir'];
  /** Número escrito con coma o punto («52,5», «1.234,5», «0.48») */
  function num(t) {
    t = String(t == null ? '' : t).trim().replace(/\s/g, ''); if (!t) return NaN;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(',', '.');
    return parseFloat(t);
  }
  const T = () => (A.temp.afv = A.temp.afv || {});
  const cfgAF = () => { const d = A.P.demanda; if (!d.afVariedad) d.afVariedad = { usar: true }; return d.afVariedad; };
  const hoy = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const sectorDe = sid => (A.P.sectores || []).find(s => s.id === sid) || null;
  /** NDVI más reciente del sector (media del grupo de mayor superficie, imágenes no nubladas) */
  function ndviSector(s) {
    const r = s && A.P.ndvi && A.P.ndvi.porSector && A.P.ndvi.porSector[s.id], ser = r && Array.isArray(r.serie) ? r.serie.filter(x => !x.nubosa && isFinite(x.ndviDom)).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))) : [];
    return ser.length ? { v: ser[ser.length - 1].ndviDom, fecha: ser[ser.length - 1].fecha } : null;
  }
  /** Valores del formulario (lo escrito o, si no, los del sector elegido) */
  function entrada(box) {
    const v = k => { const i = $(`[data-afv="${k}"]`, box); return i ? i.value : ''; };
    return { variedad: v('variedad'), largo: num(v('largo')), ndvi: num(v('ndvi')), brotes: num(v('brotes')), entreHilera: num(v('eh')), sobreHilera: num(v('sh')) };
  }
  const kpi = (t, v, u, cls) => `<div class="afv-k ${cls || ''}"><small>${t}</small><b>${v}</b>${u ? `<span>${u}</span>` : ''}</div>`;

  function html() {
    return A.card('Área foliar, IAF y Kc según el largo de brote y el NDVI', '<div data-afv-root></div>', { id: 'card-afvariedad' });
  }
  function pintar(scope, opts) {
    const box = $('[data-afv-root]', scope); if (!box) return;
    opts = opts || {}; const t = T(), P = A.P, edita = !A.puedeEditar || A.puedeEditar(), cf = cfgAF();
    const secs = (P.sectores || []).filter(s => E.claveVariedad(s.variedad));
    const s = sectorDe(t.sid);
    if (s && !t.cargado) { t.variedad = VARS.find(v => E.claveVariedad(v) === E.claveVariedad(s.variedad)) || t.variedad; t.brotes = +s.brotesPlanta || 14; t.eh = +s.entreHilera || 2.2; t.sh = +s.sobreHilera || 0.8; const nd = ndviSector(s); if (nd && (t.ndvi == null || t.ndvi === '')) t.ndvi = String(+nd.v.toFixed(3)).replace('.', ','); t.cargado = true; }
    const val = (k, d) => t[k] != null && t[k] !== '' ? String(t[k]).replace('.', ',') : d;
    const nd = s ? ndviSector(s) : null;
    box.innerHTML = `<p class="muted small">Escribe el <b>largo de brote</b> y la plataforma entrega el área foliar del brote y de la planta, el <b>IAF</b> (área foliar por planta ÷ marco de plantación) y el <b>Kc</b>. Con el <b>NDVI</b> entrega el área foliar por planta, el IAF y el Kc. Usa las ecuaciones propias de cada variedad (Viñedos Emiliana Limarí).</p>
      <div class="row wrap afv-in">
        <label class="fld inline"><span>Sector (opcional)</span><select data-afv="sid"><option value="">— Sin sector —</option>${secs.map(x => `<option value="${esc(x.id)}" ${x.id === t.sid ? 'selected' : ''}>${esc(x.nombre)} · ${esc(x.variedad)}</option>`).join('')}</select></label>
        <label class="fld inline"><span>Variedad</span><select data-afv="variedad">${VARS.map(v => `<option ${v === (t.variedad || VARS[0]) ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="fld inline afv-main"><span>Largo de brote (cm)</span><input data-afv="largo" inputmode="decimal" placeholder="Ej.: 120" value="${esc(val('largo', ''))}"></label>
        <label class="fld inline"><span>NDVI</span><input data-afv="ndvi" inputmode="decimal" placeholder="Ej.: 0,50" value="${esc(val('ndvi', ''))}"></label>
      </div>
      <div class="row wrap afv-in">
        <label class="fld inline"><span>Brotes por planta</span><input data-afv="brotes" inputmode="decimal" value="${esc(val('brotes', '14'))}" style="width:6em"></label>
        <label class="fld inline"><span>Entre hileras (m)</span><input data-afv="eh" inputmode="decimal" value="${esc(val('eh', '2,2'))}" style="width:6em"></label>
        <label class="fld inline"><span>Sobre hilera (m)</span><input data-afv="sh" inputmode="decimal" value="${esc(val('sh', '0,8'))}" style="width:6em"></label>
        ${nd ? `<span class="muted small afv-nd">NDVI del sector: <b>${n0(nd.v, 3)}</b> (${esc(nd.fecha)})</span>` : ''}
      </div>
      <div data-afv-out aria-live="polite"></div>
      ${s && edita ? `<div class="row wrap mt"><button class="btn" type="button" data-afv-guardar>${A.ico('mas')} Guardar este largo como medición de ${esc(s.nombre)} (${esc(hoy())})</button></div>` : ''}
      <details class="mt"><summary class="link">Tabla rápida por largo de brote</summary><div data-afv-tabla></div></details>
      <label class="chk mt"><input type="checkbox" data-afv-usar ${cf.usar !== false ? 'checked' : ''} ${edita ? '' : 'disabled'}> Usar estas ecuaciones en el Kc por IAF de los sectores Chardonnay, Malbec y Pinot Noir (si no, se usa Costanza)</label>`;
    const calc = () => {
      const e = entrada(box), r = E.calculoVariedad(e, P.demanda), out = $('[data-afv-out]', box), tb = $('[data-afv-tabla]', box);
      Object.assign(t, { variedad: e.variedad, largo: isFinite(e.largo) ? e.largo : '', ndvi: isFinite(e.ndvi) ? e.ndvi : '', brotes: isFinite(e.brotes) ? e.brotes : '', eh: isFinite(e.entreHilera) ? e.entreHilera : '', sh: isFinite(e.sobreHilera) ? e.sobreHilera : '' });
      const avisos = [];
      if (r.fueraL) avisos.push(`El largo está fuera del rango con que se calibró ${esc(r.variedad)} (${n0(r.rangoL[0], 0)} a ${n0(r.rangoL[1], 0)} cm): el valor es una extrapolación.`);
      if (r.fueraNDVI) avisos.push(`El NDVI está fuera del rango con que se calibró ${esc(r.variedad)} (${n0(r.rangoNDVI[0], 2)} a ${n0(r.rangoNDVI[1], 2)}): el valor es una extrapolación.`);
      out.innerHTML = `<h4 class="mt">Según el largo de brote${isFinite(r.largo) ? ` (${n0(r.largo, 1)} cm)` : ''}</h4>
        ${isFinite(r.largo) ? `<div class="afv-kpis">${kpi('Área foliar del brote', n0(r.afBrote, 0), 'cm²')}${kpi('Área foliar por planta', n0(r.afPlanta, 2), `m² (× ${n0(r.brotes, 0)} brotes)`)}${kpi('IAF', n0(r.iaf, 2), `÷ ${n0(r.marco, 2)} m² de marco`)}${kpi('Kc', n0(r.kc, 2), '', 'kc')}</div>` : '<p class="muted small">Escribe el largo de brote.</p>'}
        <h4 class="mt">Según el NDVI${isFinite(r.ndvi) ? ` (${n0(r.ndvi, 3)})` : ''}</h4>
        ${isFinite(r.ndvi) ? `<div class="afv-kpis">${kpi('Área foliar por planta', n0(r.afPlantaNDVI, 2), 'm²')}${kpi('IAF', n0(r.iafNDVI, 2), `÷ ${n0(r.marco, 2)} m² de marco`)}${kpi('Kc', n0(r.kcNDVI, 2), '', 'kc')}</div>` : '<p class="muted small">Escribe el NDVI (o elige un sector con imágenes Sentinel-2).</p>'}
        ${avisos.length ? `<p class="aviso sol small">${avisos.join('<br>')}</p>` : ''}
        ${s && s.metodoKc !== 'iaf' && isFinite(r.largo) ? `<p class="muted small">${esc(s.nombre)} calcula su Kc con el método «${esc(s.metodoKc || 'tabla')}». Para que el programa de riego use el Kc según el largo de brote, elige el método IAF en el sector.</p>` : ''}`;
      if (tb) {
        const filas = [25, 50, 75, 100, 125, 150, 175, 200].map(L => ({ L, x: E.calculoVariedad(Object.assign({}, e, { largo: L, ndvi: '' }), P.demanda) }));
        tb.innerHTML = `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Largo de brote (cm)</th><th>Área foliar del brote (cm²)</th><th>Área foliar por planta (m²)</th><th>IAF</th><th>Kc</th></tr></thead><tbody>${filas.map(({ L, x }) => `<tr><td>${L}</td><td>${n0(x.afBrote, 0)}</td><td>${n0(x.afPlanta, 2)}</td><td>${n0(x.iaf, 2)}</td><td><b>${n0(x.kc, 2)}</b></td></tr>`).join('')}</tbody></table></div><p class="muted small">${esc(r.variedad || '')} · ${n0(r.brotes, 0)} brotes por planta · marco ${n0(r.marco, 2)} m².</p>`;
      }
    };
    $$('[data-afv]', box).forEach(i => {
      if (i.dataset.afv === 'sid') i.onchange = () => { t.sid = i.value; t.cargado = false; t.ndvi = ''; pintar(scope, opts); };
      else i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', calc);
    });
    const g = $('[data-afv-guardar]', box); if (g) g.onclick = () => {
      const e = entrada(box); if (!(e.largo > 0)) { A.toast('Escribe el largo de brote (cm).', 'error'); return; }
      const sec = sectorDe(t.sid); if (!sec) return; sec.iafMediciones = sec.iafMediciones || [];
      const br = e.brotes > 0 ? e.brotes : (+sec.brotesPlanta || 14); sec.iafMediciones.push({ fecha: hoy(), lbp: [e.largo], plantas: [[e.largo]], brotes: br, nota: 'Calculadora por variedad' });
      if (A.bitacora) A.bitacora('demanda', `Agregó una medición de largo de brote (${n0(e.largo, 1)} cm) en «${sec.nombre}» desde la calculadora por variedad`);
      A.cambio(); A.toast(`Medición guardada en ${sec.nombre}` + (sec.metodoKc === 'iaf' ? ': el Kc del programa ya la usa.' : '.'));
    };
    const u = $('[data-afv-usar]', box); if (u) u.onchange = () => { cfgAF().usar = u.checked; A.cambio(); calc(); };
    calc();
  }

  /* ---------- Enganches: Métodos y parámetros (después de la regresión CI-203) y Sectores de riego ---------- */
  const dm = A.vistas && A.vistas.demanda;
  if (dm) {
    const r0 = dm.render;
    dm.render = function (el) {
      const r = r0.apply(this, arguments);
      try {
        if (A.vista === 'metodos' && el && !el.querySelector('#card-afvariedad') && el.querySelector('.card')) {
          const ref = el.querySelector('#card-regaf') || el.querySelector('#card-ndviiaf');
          if (ref) ref.insertAdjacentHTML('afterend', html()); else el.insertAdjacentHTML('beforeend', html());
          pintar(el);
        }
      } catch (e) { console.error('afvariedad v2.48', e); }
      return r;
    };
  }
  const vs = A.vistas && A.vistas.sectores;
  if (vs) {
    const r0 = vs.render;
    vs.render = function (el) {
      const r = r0.apply(this, arguments);
      try {
        if (el && !el.querySelector('#card-afvariedad') && (A.P.sectores || []).length) {
          const ref = el.querySelector('#detalles');
          if (ref) ref.insertAdjacentHTML('beforebegin', html()); else el.insertAdjacentHTML('beforeend', html());
          pintar(el);
        }
      } catch (e) { console.error('afvariedad v2.48 sectores', e); }
      return r;
    };
  }
  A.afVariedad248 = { pintar, num, ndviSector };
})(typeof window !== 'undefined' ? window : globalThis);
