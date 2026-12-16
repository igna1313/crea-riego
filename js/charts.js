/* Water Budget · Gráficos SVG livianos (sin dependencias) */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const fmtN = (v, d) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: d ?? (Math.abs(v) < 10 ? 2 : 0) });
  function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function niceStep(range, n) { const raw = range / Math.max(n, 1), p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }
  function niceRange(min, max, n) { if (min === max) { max = min + 1; } const st = niceStep(max - min, n); return { lo: Math.floor(min / st) * st, hi: Math.ceil(max / st) * st, st }; }

  /**
   * chart(container, cfg)
   * cfg: { x:[labels], series:[{name, values, color, type:'line'|'bar'|'area', dash, axis:'y2', width, stack}],
   *        height, yLabel, y2Label, stacked, yMin, hlines:[{y,label,color}], vbands:[{from,to,color,label}], fmt, legend:true, xEvery }
   */
  function chart(container, cfg) {
    if (!container) return;
    const draw = () => {
      container.innerHTML = '';
      container.classList.add('chart');
      const W = Math.max(280, container.clientWidth || 600), H = cfg.height || 280;
      const hasY2 = cfg.series.some(s => s.axis === 'y2');
      const m = { l: 56, r: hasY2 ? 56 : 16, t: 14, b: 40 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img' }, container);
      const n = cfg.x.length; if (!n) { container.innerHTML = '<div class="chart-empty">Sin datos todavía</div>'; return; }
      // rango Y
      const left = cfg.series.filter(s => s.axis !== 'y2'), right = cfg.series.filter(s => s.axis === 'y2');
      const rng = (ss, stacked) => {
        let lo = Infinity, hi = -Infinity;
        if (stacked) { for (let i = 0; i < n; i++) { let p = 0, q = 0; ss.forEach(s => { const v = s.values[i]; if (!isFinite(v)) return; if (s.type === 'bar' && s.stack !== false) { if (v >= 0) p += v; else q += v; } else { hi = Math.max(hi, v); lo = Math.min(lo, v); } }); hi = Math.max(hi, p); lo = Math.min(lo, q); } }
        else ss.forEach(s => s.values.forEach(v => { if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
        (cfg.hlines || []).forEach(h => { if (!ss.length || ss === left) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); } });
        if (!isFinite(lo)) { lo = 0; hi = 1; }
        if (cfg.yMin != null && ss === left) lo = Math.min(lo, cfg.yMin); else if (lo > 0 && !cfg.noZero) lo = 0;
        return niceRange(lo, hi, 5);
      };
      const Y1 = rng(left, cfg.stacked), Y2 = right.length ? rng(right, false) : null;
      const sx = i => m.l + (n === 1 ? iw / 2 : (cfg.series.some(s => s.type === 'bar') ? (i + 0.5) * iw / n : i * iw / (n - 1)));
      const sy = (v, ax) => { const Y = ax === 'y2' ? Y2 : Y1; return m.t + ih - (v - Y.lo) / (Y.hi - Y.lo) * ih; };
      // bandas verticales
      (cfg.vbands || []).forEach(b => { const x0 = sx(b.from) - iw / n / 2, x1 = sx(b.to) + iw / n / 2; el('rect', { x: x0, y: m.t, width: Math.max(1, x1 - x0), height: ih, fill: b.color || 'rgba(0,0,0,.04)' }, svg); if (b.label) { const t = el('text', { x: x0 + 4, y: m.t + 12, class: 'ch-band' }, svg); t.textContent = b.label; } });
      // grilla
      for (let v = Y1.lo; v <= Y1.hi + 1e-9; v += Y1.st) { const y = sy(v); el('line', { x1: m.l, x2: m.l + iw, y1: y, y2: y, class: 'ch-grid' }, svg); const t = el('text', { x: m.l - 6, y: y + 4, class: 'ch-tick', 'text-anchor': 'end' }, svg); t.textContent = fmtN(v, Y1.st < 1 ? 2 : 0); }
      if (Y2) for (let v = Y2.lo; v <= Y2.hi + 1e-9; v += Y2.st) { const t = el('text', { x: m.l + iw + 6, y: sy(v, 'y2') + 4, class: 'ch-tick' }, svg); t.textContent = fmtN(v, Y2.st < 1 ? 2 : 0); }
      const every = cfg.xEvery || Math.max(1, Math.ceil(n / Math.floor(iw / 62)));
      for (let i = 0; i < n; i += every) { const t = el('text', { x: sx(i), y: m.t + ih + 18, class: 'ch-tick', 'text-anchor': 'middle' }, svg); t.textContent = cfg.x[i]; }
      if (cfg.yLabel) { const t = el('text', { x: 12, y: m.t + ih / 2, class: 'ch-label', transform: `rotate(-90 12 ${m.t + ih / 2})`, 'text-anchor': 'middle' }, svg); t.textContent = cfg.yLabel; }
      if (cfg.y2Label) { const t = el('text', { x: W - 10, y: m.t + ih / 2, class: 'ch-label', transform: `rotate(90 ${W - 10} ${m.t + ih / 2})`, 'text-anchor': 'middle' }, svg); t.textContent = cfg.y2Label; }
      el('line', { x1: m.l, x2: m.l + iw, y1: sy(Math.max(Y1.lo, 0)), y2: sy(Math.max(Y1.lo, 0)), class: 'ch-axis' }, svg);
      // barras
      const bars = cfg.series.filter(s => s.type === 'bar');
      const groups = cfg.stacked ? 1 : bars.length;
      const bw = Math.max(1, iw / n * 0.72 / Math.max(groups, 1));
      const base = new Array(n).fill(0), baseN = new Array(n).fill(0);
      bars.forEach((s, gi) => {
        s.values.forEach((v, i) => {
          if (!isFinite(v) || v === 0) return;
          let y0, y1, x;
          if (cfg.stacked) { x = sx(i) - bw / 2; if (v >= 0) { y0 = base[i]; base[i] += v; y1 = base[i]; } else { y0 = baseN[i]; baseN[i] += v; y1 = baseN[i]; } }
          else { x = sx(i) - bw * groups / 2 + gi * bw; y0 = 0; y1 = v; }
          const ya = sy(Math.max(y0, y1), s.axis), yb = sy(Math.min(y0, y1), s.axis);
          el('rect', { x, y: ya, width: Math.max(1, bw - 1), height: Math.max(0.5, yb - ya), fill: s.color, rx: Math.min(3, bw / 4), opacity: s.opacity ?? 0.9 }, svg);
        });
      });
      // líneas y áreas
      cfg.series.filter(s => s.type !== 'bar').forEach(s => {
        let d = '', started = false; const pts = [];
        s.values.forEach((v, i) => { if (!isFinite(v)) { started = false; return; } const X = sx(i), Yv = sy(v, s.axis); d += (started ? 'L' : 'M') + X.toFixed(1) + ',' + Yv.toFixed(1); started = true; pts.push([X, Yv]); });
        if (s.type === 'area' && pts.length) { const y0 = sy(Math.max(s.axis === 'y2' ? Y2.lo : Y1.lo, 0), s.axis); el('path', { d: `M${pts[0][0]},${y0}` + pts.map(p => `L${p[0]},${p[1]}`).join('') + `L${pts[pts.length - 1][0]},${y0}Z`, fill: s.color, opacity: s.fillOpacity ?? 0.18 }, svg); }
        el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': s.width || 2.4, 'stroke-dasharray': s.dash || '', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
        if (s.dots && pts.length < 80) pts.forEach(p => el('circle', { cx: p[0], cy: p[1], r: 3.2, fill: '#fff', stroke: s.color, 'stroke-width': 2 }, svg));
      });
      // líneas horizontales
      (cfg.hlines || []).forEach(h => { const y = sy(h.y); el('line', { x1: m.l, x2: m.l + iw, y1: y, y2: y, stroke: h.color, 'stroke-width': 1.6, 'stroke-dasharray': '6 4' }, svg); const t = el('text', { x: m.l + iw - 4, y: y - 5, class: 'ch-hl', fill: h.color, 'text-anchor': 'end' }, svg); t.textContent = h.label; });
      // leyenda
      if (cfg.legend !== false) {
        const lg = document.createElement('div'); lg.className = 'ch-legend';
        cfg.series.filter(s => s.name && !s.noLegend).forEach(s => { const it = document.createElement('span'); it.innerHTML = `<i style="background:${s.color};${s.type !== 'bar' ? 'height:3px;border-radius:2px;' : ''}${s.dash ? 'background:repeating-linear-gradient(90deg,' + s.color + ' 0 5px,transparent 5px 8px);' : ''}"></i>${s.name}`; lg.appendChild(it); });
        (cfg.hlines || []).forEach(h => { const it = document.createElement('span'); it.innerHTML = `<i style="background:${h.color};height:2px"></i>${h.label}`; lg.appendChild(it); });
        container.appendChild(lg);
      }
      // tooltip
      const tip = document.createElement('div'); tip.className = 'ch-tip'; container.appendChild(tip);
      const guide = el('line', { y1: m.t, y2: m.t + ih, class: 'ch-guide', visibility: 'hidden' }, svg);
      const ov = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }, svg);
      const move = ev => {
        const r = svg.getBoundingClientRect(), px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
        let i = bars.length ? Math.floor((px - m.l) / (iw / n)) : Math.round((px - m.l) / (iw / Math.max(n - 1, 1)));
        i = Math.max(0, Math.min(n - 1, i));
        guide.setAttribute('x1', sx(i)); guide.setAttribute('x2', sx(i)); guide.setAttribute('visibility', 'visible');
        tip.innerHTML = `<b>${cfg.xFull ? cfg.xFull[i] : cfg.x[i]}</b>` + cfg.series.filter(s => s.name).map(s => `<div><i style="background:${s.color}"></i>${s.name}: <b>${fmtN(s.values[i], cfg.fmtDec)}</b>${s.unit ? ' ' + s.unit : (cfg.unit ? ' ' + cfg.unit : '')}</div>`).join('');
        tip.style.display = 'block';
        const tx = sx(i) + 14, tw = tip.offsetWidth;
        tip.style.left = (tx + tw > W ? sx(i) - tw - 14 : tx) + 'px'; tip.style.top = (m.t + 6) + 'px';
        if (cfg.onHover) cfg.onHover(i);
      };
      ov.addEventListener('mousemove', move); ov.addEventListener('touchstart', move, { passive: true }); ov.addEventListener('touchmove', move, { passive: true });
      ov.addEventListener('mouseleave', () => { tip.style.display = 'none'; guide.setAttribute('visibility', 'hidden'); });
      if (cfg.onClick) { ov.style.cursor = 'pointer'; ov.addEventListener('click', ev => { const r = svg.getBoundingClientRect(), px = ev.clientX - r.left; let i = bars.length ? Math.floor((px - m.l) / (iw / n)) : Math.round((px - m.l) / (iw / Math.max(n - 1, 1))); cfg.onClick(Math.max(0, Math.min(n - 1, i))); }); }
    };
    draw();
    if (root.ResizeObserver) { if (container._ro) container._ro.disconnect(); let w = container.clientWidth; container._ro = new ResizeObserver(() => { if (Math.abs(container.clientWidth - w) > 8) { w = container.clientWidth; draw(); } }); container._ro.observe(container); }
  }

  /** Anillo de progreso (cobertura) */
  function ring(pct, color, size) {
    size = size || 120; const r = size / 2 - 10, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--line)" stroke-width="12" fill="none"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="12" fill="none" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" class="ring-t">${Math.round(pct * 100)}%</text></svg>`;
  }
  /** Escala de color NDVI / CEM */
  function rampa(t, nombre) {
    t = Math.max(0, Math.min(1, t));
    if (nombre && root.Engine && root.Engine.PALETAS && root.Engine.PALETAS[nombre]) return `rgb(${root.Engine.colorPaleta(t, nombre).join(',')})`;
    const stops = nombre === 'suelo' ? [[0, [255, 226, 140]], [0.35, [245, 160, 70]], [0.7, [200, 90, 40]], [1, [105, 38, 22]]] : nombre === 'agua' ? [[0, [140, 81, 10]], [0.3, [216, 179, 101]], [0.55, [199, 234, 229]], [0.8, [53, 151, 143]], [1, [1, 102, 94]]] : [[0, [215, 48, 39]], [0.25, [252, 141, 89]], [0.5, [254, 224, 139]], [0.75, [145, 207, 96]], [1, [26, 152, 80]]];
    for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (t - a) / (b - a); return `rgb(${ca.map((v, k) => Math.round(v + (cb[k] - v) * f)).join(',')})`; }
    return 'rgb(26,152,80)';
  }
  const CLUSTER_COLORS = ['#E76F51', '#F4A261', '#E9C46A', '#8AB17D', '#2A9D8F', '#264653', '#9B5DE5'];
  root.Charts = { chart, ring, rampa, fmtN, CLUSTER_COLORS };
})(window);
