/* Water Budget v2.35.1 · formato de tablas (solo forma; no cambia ningún texto, cálculo ni control).
 * Después de cada pintado, para cada tabla simple (una fila de encabezado, sin celdas combinadas):
 *   · columnas numéricas → clase «num» en encabezado y celdas (alineadas a la derecha, cifras tabulares por CSS);
 *   · la unidad que cierra un valor («193 m³») se envuelve en <span class="u"> para atenuarla (el texto es el mismo);
 *   · columnas clave del programa (frecuencia y tiempo de riego) → clase «clave»;
 *   · tablas largas (más de 14 filas) → el contenedor recibe «larga» (encabezado fijo con desplazamiento vertical).
 * Es idempotente y no toca columnas con campos editables. */
(function () {
  'use strict';
  const NUM = /^[−–\-+≈~<>≤≥]?\s*\d[\d.,:\s]*(?:\s*(?:%|[a-zA-Zµ°³²/·]{1,9}(?:\/[a-zA-Z³²]{1,4})?))?$/;
  const UNI = /^([−–\-+≈~]?\s*\d[\d.,:]*)\s+(m³\/ha|m³\/semana|m³|mm\/h|mm\/día|mm|ha|h|%|°C|MJ\/m²|l\/s|kWh\/m³|kWh|kg|cm|d|días|m)$/;
  const CLAVE = /^(frecuencia|duraci[oó]n c\/u|tiempo c\/u)/i;
  const texto = c => (c.textContent || '').replace(/\s+/g, ' ').trim();
  const esNum = c => { if (c.querySelector('input,select,textarea,button')) return false; const t = texto(c); return t.length > 0 && t.length <= 26 && (NUM.test(t) || /^[–-]$/.test(t)); };
  function tabla(t) {
        const th = t.tHead && t.tHead.rows.length === 1 ? [...t.tHead.rows[0].cells] : null;
    if (!th || th.some(c => c.colSpan > 1 || c.rowSpan > 1)) return;
    const filas = [...t.tBodies].flatMap(b => [...b.rows]).filter(r => r.cells.length === th.length && ![...r.cells].some(c => c.colSpan > 1));
    if (!filas.length || t.dataset.f351 === String(filas.length)) return;
    t.dataset.f351 = String(filas.length);
    th.forEach((h, i) => {
      if (CLAVE.test(texto(h))) { h.classList.add('clave'); filas.forEach(r => r.cells[i].classList.add('clave')); }
      if (t.classList.contains('matriz') || t.classList.contains('edit')) return;
      const celdas = filas.map(r => r.cells[i]).filter(c => texto(c) !== '' || c.querySelector('input,select'));
      if (!celdas.length || celdas.some(c => c.querySelector('input,select,textarea'))) return;
      const n = celdas.filter(esNum).length;
      if (n / celdas.length < 0.75) return;
      h.classList.add('num'); celdas.forEach(c => c.classList.add('num'));
      celdas.forEach(c => {
        if (c.childNodes.length !== 1 || c.firstChild.nodeType !== 3) return; /* ya envuelta: la celda tiene un span.v */
        const m = UNI.exec(c.firstChild.nodeValue.trim()); if (!m) return;
        const u = document.createElement('span'); u.className = 'u'; u.textContent = ' ' + m[2];
        const v = document.createElement('span'); v.className = 'v'; v.appendChild(document.createTextNode(m[1])); v.appendChild(u); c.replaceChild(v, c.firstChild);
      });
    });
    fijar(t);
    if (filas.length > 14) { const w = t.parentElement; if (w && w.classList.contains('tabla-wrap')) w.classList.add('larga'); }
  }
  /* Si la tabla se desplaza hacia el lado, las columnas clave quedan fijas al borde derecho (la última pegada al borde, las demás a su izquierda). */
  function fijar(t) {
    const w = t.parentElement, th = t.tHead && t.tHead.rows[0] ? [...t.tHead.rows[0].cells] : [];
    const idx = th.map((h, i) => (h.classList.contains('clave') ? i : -1)).filter(i => i >= 0);
    if (!idx.length || !w) return;
    const filas = [...t.tBodies].flatMap(b => [...b.rows]).filter(r => r.cells.length === th.length);
    const todas = idx.flatMap(i => [th[i]].concat(filas.map(r => r.cells[i])));
    const sobra = w.scrollWidth > w.clientWidth + 1;
    todas.forEach(c => { c.classList.toggle('fija', sobra); if (!sobra) c.style.right = ''; });
    if (!sobra) return;
    let der = 0;
    for (let k = idx.length - 1; k >= 0; k--) { const i = idx[k]; th[i].style.right = der + 'px'; filas.forEach(r => { r.cells[i].style.right = der + 'px'; }); der += th[i].offsetWidth; }
  }
  window.addEventListener('resize', () => { document.querySelectorAll('table.tbl').forEach(t => { if (t.querySelector('.clave')) fijar(t); }); });
  function pasar(raiz) { (raiz || document).querySelectorAll('table.tbl').forEach(tabla); }
  let programado = false;
  const mo = new MutationObserver(() => { if (programado) return; programado = true; requestAnimationFrame(() => { programado = false; pasar(); }); });
  function iniciar() { pasar(); mo.observe(document.body, { childList: true, subtree: true }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
