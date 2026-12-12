/* CREA RIEGO · v2.22 · Reorganización de la interfaz (solo ordena, pliega y reúne: no se elimina ningún control).
 * Cada bloque «post-procesa» el DOM que ya dibujan las vistas, así los controles conservan sus identificadores y sus manejadores. */
(function (root) {
  'use strict';
  const A = root.APP, { $, $$, esc } = A;
  const U = A.ui222 = {};

  /** Envuelve un método de una vista: corre el original y después `post(el)`; la vista sigue siendo la misma. */
  U.envolver = (vista, metodo, post) => {
    const V = A.vistas[vista]; if (!V || !V[metodo] || V['_w222_' + metodo]) return; const orig = V[metodo]; V['_w222_' + metodo] = true;
    V[metodo] = function () { const r = orig.apply(this, arguments); try { post.call(this, arguments[0], r); } catch (e) { console.error(e); } return r; };
  };
  /** Pliega un grupo de nodos hermanos dentro de un <details> (los nodos se mueven, no se copian) */
  U.plegable = (titulo, nodos, abierto, cls) => {
    nodos = nodos.filter(Boolean); if (!nodos.length) return null;
    const d = document.createElement('details'); d.className = 'plegable222 ' + (cls || ''); if (abierto) d.open = true;
    const s = document.createElement('summary'); s.textContent = titulo; d.appendChild(s);
    nodos[0].parentNode.insertBefore(d, nodos[0]); nodos.forEach(n => d.appendChild(n)); return d;
  };
  /** Tabla → tarjetas en celular (CSS ≤ 600 px): etiqueta cada celda con el título de su columna */
  U.tarjetas = (tabla, resumen) => {
    if (!tabla || tabla.dataset.tc) return; tabla.dataset.tc = '1'; tabla.classList.add('t-cards');
    const ths = $$('thead tr:last-child th', tabla).map(t => (t.textContent || '').replace(/\s+/g, ' ').trim());
    $$('tbody tr', tabla).forEach(tr => {
      let c = 0; [...tr.children].forEach(td => { const l = ths[c] || ''; if (l && !td.hasAttribute('data-l')) td.setAttribute('data-l', l); c += td.colSpan || 1; });
      if (resumen && tr.firstElementChild && !tr.classList.contains('tot')) { const h = resumen(tr); if (h) { const s = document.createElement('span'); s.className = 'tc-res'; s.innerHTML = h; tr.firstElementChild.appendChild(s); } }
    });
  };

  /* ===== P5 · Programa en celular: una tarjeta por sector ===== */
  U.envolver('programa', 'salidas', function (el) {
    const t = $('table.tbl.prog', el); if (!t) return; delete t.dataset.tc;
    U.tarjetas(t, tr => { const c = tr.children, g = i => (c[i] ? c[i].textContent.trim() : ''); const r = g(7); return `${esc(g(6))} h · ${r === '–' || !r ? 'sin riego' : r + (r === '1' ? ' riego' : ' riegos')} · ${esc(g(5))}`; });
    $$('tbody tr:not(.tot)', t).forEach(tr => [5, 6, 7].forEach(i => tr.children[i] && tr.children[i].classList.add('tc-dup'))); // ya van en el resumen de la tarjeta
  });

  /* ===== P14b · Sectores: una tarjeta por sector en celular ===== */
  U.envolver('sectores', 'render', function (el) { U.tarjetas($('table.tbl.edit', el)); });
  /* ===== P12 · «Demanda y Kc» se separa en «Demanda» (resultados) y «Métodos y parámetros» ===== */
  const demBase = A.vistas.demanda;
  const hijos = (el, sel) => [...el.children].filter(n => n.matches(sel));
  function reorganizarDemanda(el) {
    const modo = A.vista === 'metodos' ? 'metodos' : 'demanda';
    if (!A.P.sectores.length || !el.querySelector('.card')) return;
    const vh = el.querySelector(':scope > .vh'), m213 = el.querySelector(':scope > #m213'), apagar = el.querySelector(':scope > #v213-apagar'), par = el.querySelector(':scope > .dm-par'), frio = el.querySelector(':scope > #v216-demanda'), grids = hijos(el, '.grid2');
    const params = [m213, par, frio].concat(grids).filter(Boolean), todos = [...el.children];
    const resultados = todos.filter(n => n !== vh && n !== apagar && !params.includes(n));
    const rend = apagar && [...apagar.querySelectorAll(':scope > details.mt')].find(d => /Rendimiento y precio/.test(d.textContent.slice(0, 80)));
    if (modo === 'demanda') {
      params.forEach(n => n.remove()); if (apagar) apagar.remove();
      kcVigente(el, vh); unirGraficosDemanda(el);
      if (vh) { const h = vh.querySelector('h2'); if (h) h.textContent = 'Demanda de agua'; }
      if (vh) { const a = document.createElement('p'); a.className = 'muted small'; a.innerHTML = 'Las fichas de cada método, las tablas editables (Kc‑GDD, IAF, FI, frío y brotación, eficiencias, rendimiento y precios) y las fórmulas están en <a href="#metodos">Métodos y parámetros</a>. «Si el agua no alcanza» está en <a href="#balance">Balance</a>.'; vh.after(a); }
    } else {
      resultados.forEach(n => n.remove());
      if (rend) { rend.open = true; const c = document.createElement('section'); c.className = 'card'; c.id = 'rend222'; c.innerHTML = '<div class="card-h"><h3>Rendimiento, precio y Ky de la vid</h3></div><p class="muted small">Estos datos alimentan «Si el agua no alcanza» (en Balance) y la pérdida estimada de rendimiento.</p>'; c.appendChild(rend); (par || el.lastChild).before(c); }
      if (apagar) apagar.remove();
      if (vh) { const h = vh.querySelector('h2'), p = vh.querySelector('p'); if (h) h.textContent = 'Métodos y parámetros'; if (p) p.innerHTML = 'De dónde sale cada Kc y todos los valores editables del cálculo: fichas de cada método, tablas Kc‑GDD, IAF, FI, frío y brotación, eficiencias, rendimiento y precios. Los resultados están en <a href="#demanda">Demanda</a>.'; }
      // el orden de «parámetros» se mantiene: fichas de métodos, rendimiento/precios, parámetros del cálculo
    }
  }
  /** «Kc vigente por sector»: el Kc de esta semana de cada sector, con su método */
  function kcVigente(el, vh) {
    const R = A.R; if (!R || !R.dem || !R.dem.sectores.length || el.querySelector('#kcv222')) return;
    const i = Math.min(A.semanaHoy ? A.semanaHoy() : 0, R.semanas.length - 1), w = R.semanas[i], MK = { tabla: 'Kc tabla', iaf: 'IAF', ndvi: 'NDVI', fi: 'FI', manual: 'manual' };
    const filas = R.dem.sectores.map(s => { const x = s.semanas[i], sc = A.P.sectores.find(q => q.id === s.id) || {}; return `<tr><td><b>${esc(s.nombre)}</b> <small class="muted">${esc(s.variedad)}</small></td><td>${esc(MK[sc.metodoKc] || sc.metodoKc || '')}</td><td class="num"><b>${A.n0(x.kc, 2)}</b></td><td class="num">${A.n0(x.eto, 1)} mm</td></tr>`; }).join('');
    const c = document.createElement('section'); c.className = 'card'; c.id = 'kcv222';
    c.innerHTML = `<div class="card-h"><h3>Kc vigente por sector</h3><div class="card-acc"><small class="muted">${esc(w.label)} · ${esc(root.Engine.fmtCorta(w.inicio))} al ${esc(root.Engine.fmtCorta(w.fin))}</small></div></div><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Método</th><th>Kc de la semana</th><th>ETo semana</th></tr></thead><tbody>${filas}</tbody></table></div>`;
    const prim = [...el.children].find(n => n.matches('section.card')); (prim || el.lastChild).before(c);
  }
  /** P13: un solo gráfico «demanda vs oferta» con selector Semanal / Acumulado (el otro queda a un clic, nada se borra) */
  function unirGraficosDemanda(el) {
    const a = el.querySelector('[data-out="dm-ch-sem"]'), b = el.querySelector('[data-out="dm-ch-acum"]'); if (!a || !b || el.querySelector('#dmsa222')) return;
    const ca = a.closest('section.card'), cb = b.closest('section.card'); if (!ca || !cb || ca === cb) return;
    const modo = A.temp.dmSA || 'semanal', ha = ca.querySelector('.card-h h3'), hb = cb.querySelector('.card-h h3');
    const wa = document.createElement('div'), wb = document.createElement('div'); wa.id = 'dmsa222-s'; wb.id = 'dmsa222-a';
    [...ca.children].filter(n => !n.classList.contains('card-h')).forEach(n => wa.appendChild(n)); [...cb.children].filter(n => !n.classList.contains('card-h')).forEach(n => wb.appendChild(n));
    const seg = `<div class="seg sm" id="dmsa222" role="radiogroup" aria-label="Tipo de gráfico">${[['semanal', 'Semanal'], ['acumulado', 'Acumulado']].map(([k, t]) => `<label class="${modo === k ? 'on' : ''}"><input type="radio" name="dm-sa" value="${k}" ${modo === k ? 'checked' : ''}>${t}</label>`).join('')}</div>`;
    ca.querySelector('.card-h h3').textContent = 'Demanda y oferta de la temporada';
    ca.querySelector('.card-h').insertAdjacentHTML('afterend', `<div class="row wrap">${seg}<span class="muted small">Semanal: ${esc(ha ? ha.textContent : '')} · Acumulado: ${esc(hb ? hb.textContent : '')}</span></div>`);
    ca.appendChild(wa); ca.appendChild(wb); cb.remove();
    const mostrar = k => { A.temp.dmSA = k; wa.hidden = k !== 'semanal'; wb.hidden = k !== 'acumulado'; ca.querySelectorAll('#dmsa222 label').forEach(l => l.classList.toggle('on', l.firstChild.checked)); };
    ca.querySelectorAll('#dmsa222 input').forEach(r => r.onchange = () => mostrar(r.value)); mostrar(modo);
  }
  const demRender = demBase.render, demSal = demBase.salidas;
  demBase.render = function (el) { const r = demRender.apply(this, arguments); try { reorganizarDemanda(el); } catch (e) { console.error(e); } return r; };
  A.vistas.metodos = { render(el) { return demBase.render.call(demBase, el); }, salidas(el) { return demBase.salidas.call(demBase, el); } };

  /* «Si el agua no alcanza» (prioridad y programación lineal) vive ahora en Balance */
  U.envolver('balance', 'render', function (el) {
    const ap = A.ui213 && A.ui213.apagar; if (!ap || !A.R || !A.P.sectores.length) return;
    el.insertAdjacentHTML('beforeend', ap.html()); ap.enlazar(el); ap.pintar(el);
    const caja = $('#v213-ap-out', el); if (caja && A.lpUI) { caja.insertAdjacentHTML('afterend', '<div id="v219-lp"></div>'); A.lpUI.pintar(el); }
  });
  U.envolver('balance', 'salidas', function (el) {
    const ap = A.ui213 && A.ui213.apagar; if (!ap || !$('#v213-apagar', el)) return; ap.pintar(el); if ($('#v219-lp', el) && A.lpUI) A.lpUI.pintar(el);
  });
  /* ===== P13 · Silueta por k: una frase («3 zonas · silueta 0,46 · estructura débil») y la curva en un plegable ===== */
  const C0 = root.Charts, chart0 = C0 && C0.chart;
  if (chart0) C0.chart = function (cont, cfg) {
    const r = chart0.apply(this, arguments);
    try { if (cont && cfg && cfg.silInfo && cfg.series && cfg.series[0] && cfg.series[0].name === 'Silueta') silFrase(cont, cfg); } catch (e) { console.error(e); }
    return r;
  };
  function silFrase(cont, cfg) {
    let det = cont.closest('details.sil-plg');
    if (!det) {
      det = document.createElement('details'); det.className = 'plegable222 sil-plg'; const sm = document.createElement('summary'); sm.textContent = 'Ver curva de silueta'; det.appendChild(sm);
      const fr = document.createElement('p'); fr.className = 'sil-frase'; cont.parentNode.insertBefore(fr, cont); cont.parentNode.insertBefore(det, cont); det.appendChild(cont);
    }
    const g = cfg.silInfo, fr = det.previousElementSibling, c = A.califSil ? A.califSil(g.s) : { txt: '', cls: '' };
    if (fr && fr.classList.contains('sil-frase')) fr.innerHTML = g.k > 1 ? `<b>${g.k} zonas</b> · silueta <b>${A.n0(g.s, 2)}</b> · <span class="chip ${c.cls} sm">${esc(c.txt)}</span>` : '<b>1 zona</b> · sector homogéneo (ninguna partición cumple la superficie mínima)';
  }
  /* ===== P11 · «Zonas y grupos»: una sola sección (la pestaña Vigor + CEM) con tres sub-pestañas ===== */
  const ZG = A.zonasGrupos = { tab: 'dentro', seg: 'agrupar' };
  const ZTABS = [['dentro', 'Dentro del sector', 'Grupos por silueta dentro de cada sector: por índice, por CEM o por vigor + CEM, píxel a píxel'], ['campo', 'Todo el campo', 'Zonas comunes a todo el campo (segmentos)'], ['entre', 'Entre sectores', 'Agrupar sectores parecidos en grupos de riego']];
  const VZ = A.vistas.vigorcem;
  function barraZG(el) {
    let b = el.querySelector('#zg-tabs'); const vh = el.querySelector(':scope > .vh'); if (!vh) return;
    if (!b) { b = document.createElement('div'); b.id = 'zg-tabs'; vh.after(b); }
    b.className = 'zg-tabs'; b.setAttribute('role', 'tablist');
    b.innerHTML = ZTABS.map(([k, t, d]) => `<button type="button" role="tab" class="zg-tab ${ZG.tab === k ? 'on' : ''}" data-zgtab="${k}" aria-selected="${ZG.tab === k}" title="${esc(d)}">${t}</button>`).join('') +
      (ZG.tab === 'entre' ? `<span class="zg-seg seg sm" role="radiogroup" aria-label="Cómo agrupar sectores">${[['agrupar', 'Agrupar sectores'], ['sim', 'Sectores parecidos (vigor + CEM)']].map(([k, t]) => `<label class="${ZG.seg === k ? 'on' : ''}"><input type="radio" name="zg-seg" value="${k}" ${ZG.seg === k ? 'checked' : ''}>${t}</label>`).join('')}</span>` : '');
    b.querySelectorAll('[data-zgtab]').forEach(x => x.onclick = () => { ZG.tab = x.dataset.zgtab; aplicarZG(el); if (A.renderNav) A.renderNav(); });
    b.querySelectorAll('[name=zg-seg]').forEach(x => x.onchange = () => { ZG.seg = x.value; aplicarZG(el); });
  }
  function aplicarZG(el) {
    if (A.vista !== 'vigorcem') return;
    barraZG(el);
    const q = s => el.querySelector(`[data-out="${s}"]`), dentro = ZG.tab !== 'entre';
    ['vc-estado', 'vc-ctrl', 'vc-zonas', 'vc-pm'].forEach(k => { const n = q(k); if (n) n.hidden = !dentro; });
    // ámbito: «Dentro del sector» = por sector, «Todo el campo» = zonas comunes
    const amb = el.querySelector('[data-vc="ambito"]');
    if (dentro && amb) { const quiere = ZG.tab === 'campo' ? 'campo' : 'sector'; if (amb.value !== quiere) { amb.value = quiere; amb.dispatchEvent(new Event('change', { bubbles: true })); } }
    // sectores parecidos / agrupar
    const sim = q('vc-sim'), cont = el.querySelector('#zg-agr');
    if (sim) sim.hidden = !(ZG.tab === 'entre' && ZG.seg === 'sim');
    if (cont) {
      cont.hidden = !(ZG.tab === 'entre' && ZG.seg === 'agrupar');
      if (ZG.tab === 'entre' && ZG.seg === 'agrupar') { if (sim) sim.innerHTML = ''; if (!cont.dataset.listo) { cont.dataset.listo = '1'; A.vistas.agrupar.render(cont); } }
      else if (cont.dataset.listo) { cont.innerHTML = ''; delete cont.dataset.listo; }
      if (ZG.tab === 'entre' && ZG.seg === 'sim' && sim && !sim.innerHTML.trim()) VZ.similares(el);
    }
    if (dentro && root.Geo && root.Geo.map) setTimeout(() => { try { root.Geo.map.invalidateSize(); } catch (e) { /* mapa aún sin montar */ } }, 80);
  }
  A.zonasGrupos.aplicar = aplicarZG;
  const vcRender = VZ.render, vcSimilares = VZ.similares, vcControles = VZ.controles;
  VZ.render = function (el) {
    const r = vcRender.apply(this, arguments);
    try {
      const vh = el.querySelector(':scope > .vh'); if (vh) { const h = vh.querySelector('h2'), p = vh.querySelector('p'); if (h) h.textContent = 'Zonas y grupos'; if (p) p.innerHTML = 'Un solo lugar para agrupar: <b>dentro de cada sector</b> (por índice, por CEM o con vigor + CEM píxel a píxel), en <b>todo el campo</b> (zonas comunes) y <b>entre sectores</b> (grupos de riego). Satélite y Suelo calculan las capas y muestran sus grupos; aquí se combinan y se usan.'; }
      if (!el.querySelector('#zg-agr')) { const pm = el.querySelector('[data-out="vc-pm"]'); if (pm) pm.insertAdjacentHTML('afterend', '<div id="zg-agr"></div>'); }
      if (!el._zg222) { el._zg222 = true; el.addEventListener('change', e => { const t = e.target; if (t && t.matches && t.matches('[data-vc="ambito"]') && A.vista === 'vigorcem') { const n = t.value === 'campo' ? 'campo' : 'dentro'; if (ZG.tab !== n) { ZG.tab = n; barraZG(el); if (A.renderNav) A.renderNav(); } } }); }
      aplicarZG(el);
    } catch (e) { console.error(e); }
    return r;
  };
  // mientras se ve «Entre sectores → Agrupar sectores» el bloque de sectores parecidos no se dibuja (comparten el identificador del mapa)
  VZ.similares = function (el) { if (ZG.tab === 'entre' && ZG.seg === 'agrupar' && el.querySelector('#zg-agr') && !el.querySelector('#zg-agr').hidden) return; const r = vcSimilares.apply(this, arguments); const s = el.querySelector('[data-out="vc-sim"]'); if (s) s.hidden = !(ZG.tab === 'entre' && ZG.seg === 'sim'); return r; };
  VZ.controles = function (el) {
    const r = vcControles.apply(this, arguments);
    try {
      const b5 = el.querySelector('#b-vc-5050'); if (b5 && !el.querySelector('[data-vcpeso]')) {
        const mk = (t, v, tt) => `<button class="btn sm" type="button" data-vcpeso="${v}" title="${tt}">${t}</button>`;
        b5.insertAdjacentHTML('beforebegin', `<span class="muted small">Agrupar por:</span> ${mk('Solo vigor', 0, 'Zonas solo con el índice de vigor (CEM 0 %)')}${mk('Solo CEM', 100, 'Zonas solo con el CEM (suelo), CEM 100 %')} `);
        el.querySelectorAll('[data-vcpeso]').forEach(x => x.onclick = () => { const r_ = el.querySelector('[data-vc="peso"]'); if (r_) { r_.value = x.dataset.vcpeso; r_.dispatchEvent(new Event('change', { bubbles: true })); } });
      }
    } catch (e) { console.error(e); }
    return r;
  };

  /* Satélite y Suelo siguen calculando y mostrando sus grupos; cada bloque lleva un enlace claro a «Zonas y grupos» */
  const ENL = [[/Grupos por silueta|Zonas de manejo por píxel/i, 'dentro'], [/Puntos de muestreo/i, 'dentro'], [/Agrupar sectores de riego/i, 'entre']];
  function enlazarZG() {
    if (!['satelite', 'suelo', 'campo', 'sectores'].includes(A.vista)) return;
    document.querySelectorAll('#view .card-h h3').forEach(h => {
      const ch = h.closest('.card-h'); if (!ch || ch.querySelector('a[data-zg]')) return; const m = ENL.find(([re]) => re.test(h.textContent)); if (!m) return;
      if (A.vista === 'sectores') return; // la tarjeta de Sectores ya lleva su botón «Agrupar sectores» (alias de «Entre sectores»)
      let acc = ch.querySelector('.card-acc'); if (!acc) { acc = document.createElement('div'); acc.className = 'card-acc'; ch.appendChild(acc); }
      acc.insertAdjacentHTML('beforeend', `<a class="btn sm" href="#vigorcem" data-zg="${m[1]}">Ver en Zonas y grupos →</a>`);
    });
  }
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[data-zg]'); if (a) ZG.tab = a.dataset.zg; }, true);
  let tz = 0; new MutationObserver(() => { clearTimeout(tz); tz = setTimeout(enlazarZG, 120); }).observe(document.getElementById('view') || document.body, { childList: true, subtree: true });
  /* ===== P14 · zoom automático a lo importado: espera a que el mapa de la vista esté montado y encuadra los sectores ===== */
  A.zoomASectores = () => {
    let n = 0; const t = setInterval(() => {
      const G = root.Geo, h = document.getElementById('map-holder'), g = G && G.capa && G.capa('sectores');
      if (++n > 40 || !h) return clearInterval(t);
      if (G.map && h.contains(G.map.getContainer()) && !h.querySelector('.map-load') && g && g.getLayers && g.getLayers().length) { clearInterval(t); setTimeout(() => { try { G.map.invalidateSize(); G.encuadrar(); } catch (e) { /* mapa liberado */ } }, 250); }
    }, 250);
  };
  /* ===== P14c · coma o punto decimal en los campos numéricos, según el idioma del navegador ===== */
  const SEP = (1.5).toLocaleString(root.navigator && navigator.language || 'es-CL').includes(',') ? ',' : '.';
  document.addEventListener('keydown', e => {
    if ((e.key !== ',' && e.key !== '.') || e.key === SEP || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target; if (!t || t.tagName !== 'INPUT' || t.type !== 'number') return;
    e.preventDefault(); try { document.execCommand('insertText', false, SEP); } catch (x) { /* sin soporte: queda el separador del navegador */ }
  }, true);
  A.sepDecimal = SEP;
})(window);
