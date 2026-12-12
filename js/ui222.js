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
})(window);
