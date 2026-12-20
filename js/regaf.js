/* Water Budget · v2.45 · «Regresión largo de brote – área foliar (CI-203)» en Métodos y parámetros.
 * El usuario ingresa brotes medidos (largo en cm y área foliar del escáner CI-203 en cm²) por variedad; el motor ajusta AF = a·largo + b
 * (misma forma que Costanza) y, con ≥ 5 brotes de la variedad, la usa en vez de Costanza en todo cálculo de IAF de esa variedad
 * (método IAF del sector, medición por zona de vigor, relación NDVI–IAF). Es un AGREGADO: sin datos todo sigue con Costanza. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine; if (!A || !E || !E.ajustesAF) return;
  const { $, $$, esc, card } = A;
  const f2 = (v, d = 2) => (typeof v === 'number' && isFinite(v)) ? v.toFixed(d).replace('.', ',') : '–';
  /** Número escrito a la chilena o con punto: «52,5», «1.234,5», «52.5» */
  function num(t) {
    t = String(t == null ? '' : t).trim().replace(/\s/g, ''); if (!t) return NaN;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(',', '.');
    return parseFloat(t);
  }
  /** Texto pegado desde Excel/CI-203: por línea «largo área» o «variedad largo área» (tabulador, punto y coma o espacios) */
  function leerPegado(txt, variedad) {
    const out = [];
    String(txt || '').split(/\r?\n/).forEach(l => {
      const c = l.split(/\t|;|\s{2,}|\s(?=[-\d])/).map(s => s.trim()).filter(Boolean); if (c.length < 2) return;
      const nums = c.filter(s => isFinite(num(s))), txtv = c.find(s => !isFinite(num(s)));
      if (nums.length < 2) return; const largo = num(nums[0]), af = num(nums[1]); if (!(largo > 0) || !(af >= 0)) return;
      out.push({ variedad: txtv || variedad || '', largo, af });
    });
    return out;
  }
  const reg = () => { const d = A.P.demanda; if (!d.regAF) d.regAF = { usar: true, sinPropia: 'costanza', pares: [] }; if (!Array.isArray(d.regAF.pares)) d.regAF.pares = []; return d.regAF; };
  const variedades = () => [...new Set(A.P.sectores.map(s => s.variedad).filter(Boolean))];
  const T = () => (A.temp.regaf = A.temp.regaf || {});

  function svg(pares, aj, cz) {
    const W = 560, H = 290, m = { l: 54, r: 14, t: 12, b: 40 }; if (!pares.length) return '';
    const xs = pares.map(p => p.largo), ys = pares.map(p => p.af), x1 = Math.ceil(Math.max(...xs, 20) / 20) * 20, y1 = Math.ceil(Math.max(...ys, 200) / 200) * 200;
    const sx = v => m.l + v / x1 * (W - m.l - m.r), sy = v => H - m.b - Math.max(0, v) / y1 * (H - m.t - m.b);
    const linea = (a, b, col, dash) => { const xa = Math.max(0, b < 0 ? -b / a : 0); return `<line x1="${sx(xa)}" y1="${sy(a * xa + b)}" x2="${sx(x1)}" y2="${sy(a * x1 + b)}" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="6 4"' : ''}/>`; };
    const tx = []; for (let v = 0; v <= x1; v += x1 > 100 ? 40 : 20) tx.push(v); const ty = []; for (let v = 0; v <= y1; v += y1 > 1000 ? 500 : 200) ty.push(v);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:640px" role="img" aria-label="Largo de brote contra área foliar">
      ${tx.map(v => `<line x1="${sx(v)}" y1="${m.t}" x2="${sx(v)}" y2="${H - m.b}" stroke="#e3e6e1"/><text x="${sx(v)}" y="${H - m.b + 15}" font-size="10" text-anchor="middle" fill="#5b625e">${v}</text>`).join('')}
      ${ty.map(v => `<line x1="${m.l}" y1="${sy(v)}" x2="${W - m.r}" y2="${sy(v)}" stroke="#e3e6e1"/><text x="${m.l - 6}" y="${sy(v) + 3}" font-size="10" text-anchor="end" fill="#5b625e">${v}</text>`).join('')}
      <text x="${(W + m.l) / 2}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#2b332e">Largo de brote (cm)</text>
      <text transform="translate(13 ${(H - m.b + m.t) / 2}) rotate(-90)" font-size="11" text-anchor="middle" fill="#2b332e">Área foliar del brote (cm²)</text>
      ${cz ? linea(cz.a, cz.b, '#9aa39d', true) : ''}${aj ? linea(aj.a, aj.b, '#D2343A', false) : ''}
      ${pares.map(p => `<circle cx="${sx(p.largo)}" cy="${sy(p.af)}" r="4.5" fill="#2F6FD0" stroke="#fff" stroke-width="1.2"><title>${f2(p.largo, 1)} cm · ${f2(p.af, 0)} cm²</title></circle>`).join('')}
    </svg><p class="muted small">Puntos: tus brotes. Línea roja: tu regresión. Línea gris punteada: Costanza (2004), para comparar.</p>`;
  }

  A.regAFHtml = () => card('Regresión largo de brote – área foliar (CI-203)', '<div data-ra-root></div>', { id: 'card-regaf' });

  function pintar(root0) {
    const box = $('[data-ra-root]', root0); if (!box) return;
    const r = reg(), vars = variedades(), t = T(), aj = E.ajustesAF(A.P.demanda), base = A.P.demanda.costanza || { a: 17.184, b: -325.03 };
    if (t.var == null || (t.var && !vars.includes(t.var) && !r.pares.some(p => p.variedad === t.var))) t.var = vars[0] || '';
    const todasV = [...new Set(vars.concat(r.pares.map(p => p.variedad).filter(Boolean)))];
    const filas = todasV.concat(['']).map(v => {
      const a = aj[v], n = r.pares.filter(p => !v || p.variedad === v).length, cz = E.costanzaDe(A.P.demanda, v || null);
      const estado = !v ? (r.sinPropia === 'todas' && a && a.n >= E.REGAF_MIN ? '<span class="chip sm ok">Se usa en variedades sin regresión propia</span>' : '<span class="muted small">Solo referencia</span>')
        : (a && a.n >= E.REGAF_MIN && r.usar !== false ? '<span class="chip sm ok">En uso</span>' : `<span class="muted small">${r.usar === false ? 'Desactivada: ' : ''}usa ${esc(cz.fuente)}${n < E.REGAF_MIN ? ` · faltan ${E.REGAF_MIN - n} brotes` : ''}</span>`);
      return `<tr><td>${v ? esc(v) : '<i>Todas las variedades</i>'}</td><td>${n}</td><td>${a ? f2(a.a, 3) : '–'}</td><td>${a ? f2(a.b, 1) : '–'}</td><td>${a ? f2(a.r2, 3) : '–'}${a && a.r2 < 0.7 ? ' <span class="muted small">(bajo)</span>' : ''}</td><td>${a ? f2(a.rmse, 0) : '–'}</td><td>${a ? `${f2(a.minL, 0)}–${f2(a.maxL, 0)}` : '–'}</td><td>${estado}</td></tr>`;
    }).join('');
    const sel = t.var, pv = r.pares.map((p, i) => Object.assign({ i }, p)).filter(p => !sel || p.variedad === sel);
    box.innerHTML = `<p class="muted small">Corta brotes de distintos largos (cortos, medianos y largos), mide el <b>largo</b> con huincha y el <b>área foliar</b> de todas sus hojas con el CI-203. Con al menos ${E.REGAF_MIN} brotes por variedad (ideal 20 a 30) la plataforma ajusta <b>AF (cm²) = a · largo (cm) + b</b>, la misma forma que Costanza, y la usa para calcular el IAF de esa variedad: en el método IAF del sector, en la medición por zona de vigor y en la relación NDVI–IAF. Sin datos, todo sigue con Costanza (a = ${f2(base.a, 3)}, b = ${f2(base.b, 2)}).</p>
      <div class="row wrap">
        <label class="chk"><input type="checkbox" data-ra-usar ${r.usar !== false ? 'checked' : ''}><span>Usar mis regresiones en lugar de Costanza</span></label>
        <label class="fld inline"><span>Variedades sin regresión propia</span><select data-ra-sin><option value="costanza" ${r.sinPropia !== 'todas' ? 'selected' : ''}>Usan Costanza</option><option value="todas" ${r.sinPropia === 'todas' ? 'selected' : ''}>Usan la regresión de todas las variedades</option></select></label>
      </div>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Variedad</th><th>Brotes</th><th>a</th><th>b</th><th>R²</th><th>Error típico (cm²)</th><th>Rango de largos (cm)</th><th>Estado</th></tr></thead><tbody>${filas}</tbody></table></div>
      <h4 class="mt">Agregar brotes</h4>
      <div class="row wrap">
        <label class="fld inline"><span>Variedad</span><select data-ra-var>${todasV.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('')}<option value="__nueva">Otra…</option></select></label>
        <label class="fld inline"><span>Largo (cm)</span><input data-ra-l inputmode="decimal" placeholder="Ej.: 54,5" style="width:7em"></label>
        <label class="fld inline"><span>Área foliar (cm²)</span><input data-ra-af inputmode="decimal" placeholder="Ej.: 612" style="width:7em"></label>
        <button class="btn sm" type="button" data-ra-add>${A.ico('mas')} Agregar</button>
      </div>
      <details class="mt"><summary>Pegar varios brotes desde Excel o desde el CI-203</summary>
        <p class="muted small">Una fila por brote: <b>largo</b> y <b>área foliar</b> (opcional: la variedad al inicio). Separados por tabulador, punto y coma o espacios. Se agregan a la variedad elegida arriba si la fila no la trae.</p>
        <textarea data-ra-txt rows="5" style="width:100%" placeholder="54,5	612&#10;32	210&#10;Malbec	78	985"></textarea>
        <button class="btn sm" type="button" data-ra-pegar>Agregar lo pegado</button></details>
      ${sel ? `<h4 class="mt">${esc(sel)}</h4>${svg(pv, aj[sel], E.costanzaDe({ costanza: base }, null))}` : ''}
      ${pv.length ? `<details><summary>Brotes de ${esc(sel || 'todas las variedades')} (${pv.length})</summary><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>#</th><th>Largo (cm)</th><th>Área foliar (cm²)</th><th>Predicho (cm²)</th><th></th></tr></thead><tbody>
        ${pv.map((p, j) => { const a = aj[p.variedad]; return `<tr><td>${j + 1}</td><td>${f2(p.largo, 1)}</td><td>${f2(p.af, 0)}</td><td>${a ? f2(Math.max(0, a.a * p.largo + a.b), 0) : '–'}</td><td><button class="btn sm ghost" type="button" data-ra-del="${p.i}" title="Quitar">${A.ico('basura')}</button></td></tr>`; }).join('')}
      </tbody></table></div></details>` : ''}
      <div class="row wrap mt"><button class="btn sm" type="button" data-ra-xls ${r.pares.length ? '' : 'disabled'}>${A.ico('bajar')} Descargar Excel</button></div>`;
    const cambio = () => { A.cambio(); pintar(root0); if (A.zonas242) { try { A.zonas242.pintarMedZonas(root0); A.zonas242.pintarNdviIaf(root0); } catch (e) { /* tarjetas opcionales */ } } };
    const u = $('[data-ra-usar]', box); if (u) u.onchange = () => { r.usar = u.checked; cambio(); };
    const sp = $('[data-ra-sin]', box); if (sp) sp.onchange = () => { r.sinPropia = sp.value; cambio(); };
    const vs = $('[data-ra-var]', box); if (vs) vs.onchange = () => { if (vs.value === '__nueva') { const n = (root.prompt ? root.prompt('Nombre de la variedad') : '') || ''; if (n.trim()) t.var = n.trim(); } else t.var = vs.value; pintar(root0); };
    const add = $('[data-ra-add]', box); if (add) add.onclick = () => {
      const l = num($('[data-ra-l]', box).value), af = num($('[data-ra-af]', box).value);
      if (!(l > 0) || !(af >= 0)) { A.toast('Escribe el largo (cm) y el área foliar (cm²) del brote.', 'error'); return; }
      r.pares.push({ variedad: t.var || '', largo: l, af, fecha: new Date().toISOString().slice(0, 10) }); cambio();
      const li = $('[data-ra-l]', box); if (li) li.focus();
    };
    const pg = $('[data-ra-pegar]', box); if (pg) pg.onclick = () => {
      const nuevos = leerPegado($('[data-ra-txt]', box).value, t.var); if (!nuevos.length) { A.toast('No encontré filas con largo y área foliar.', 'error'); return; }
      const hoy = new Date().toISOString().slice(0, 10); nuevos.forEach(p => r.pares.push(Object.assign(p, { fecha: hoy }))); A.toast(`Se agregaron ${nuevos.length} brotes.`); cambio();
    };
    $$('[data-ra-del]', box).forEach(b => b.onclick = () => { r.pares.splice(+b.dataset.raDel, 1); cambio(); });
    const x = $('[data-ra-xls]', box); if (x) x.onclick = () => {
      const r1 = v => Math.round(v * 1000) / 1000;
      const hoja1 = [['Variedad', 'Largo de brote (cm)', 'Área foliar (cm²)', 'Fecha']].concat(r.pares.map(p => [p.variedad, p.largo, p.af, p.fecha || '']));
      const hoja2 = [['Variedad', 'n', 'a', 'b', 'R²', 'Error típico (cm²)', 'Largo mín (cm)', 'Largo máx (cm)']].concat(Object.entries(aj).map(([v, a]) => [v || 'Todas', a.n, r1(a.a), r1(a.b), r1(a.r2), r1(a.rmse), a.minL, a.maxL]));
      IO.exportXLSX('Regresion_largo_brote_area_foliar.xlsx', { 'Brotes': hoja1, 'Regresiones': hoja2 });
    };
  }

  // Enganche en Métodos y parámetros, después de «Relación NDVI–IAF» (o al final si esa tarjeta no está)
  const dm = A.vistas && A.vistas.demanda;
  if (dm) {
    const r0 = dm.render;
    dm.render = function (el) {
      const r = r0.apply(this, arguments);
      try {
        if (A.vista === 'metodos' && el && !el.querySelector('#card-regaf') && el.querySelector('.card')) {
          const ref = el.querySelector('#card-ndviiaf');
          if (ref) ref.insertAdjacentHTML('afterend', A.regAFHtml()); else el.insertAdjacentHTML('beforeend', A.regAFHtml());
          pintar(el);
        }
      } catch (e) { console.error('regaf v2.45', e); }
      return r;
    };
  }
  A.regaf245 = { pintar, leerPegado, num };
})(typeof window !== 'undefined' ? window : globalThis);
