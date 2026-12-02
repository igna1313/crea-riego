/* =====================================================================
   CREA RIEGO · Puntos de muestreo v2.6 (funciones puras, sin DOM; navegador y Node)
   - repartir: número de puntos por zona en proporción a su superficie (método de restos mayores)
   - generar: en cada zona usa la mancha contigua de mayor superficie (componentes conexas de 8 vecinos en la grilla); el punto es la celda
     de la mancha con valor cercano a la mediana de la zona y lejos del borde de la mancha (transformada de distancia); varios puntos de una zona
     se reparten por las manchas grandes (≥ 15 % de la zona; divisores de Sainte-Laguë) y se separan al menos `sepM` metros.
   ===================================================================== */
(function (root) {
  'use strict';
  const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  function mediana(a) { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; }
  function desv(a, m) { return Math.sqrt(mean(a.map(v => (v - m) * (v - m)))); }

  /**
   * Reparte `total` puntos entre zonas en proporción a su superficie (restos mayores, desempate por mayor superficie).
   * Si total ≥ n.º de zonas, cada zona recibe al menos 1 (se quita al que más se pasa de su cuota); si total < n.º de zonas, 1 punto a cada una de las zonas de mayor superficie.
   * areas = superficies (cualquier unidad); devuelve un arreglo de enteros con suma = total.
   */
  function repartir(areas, total) {
    const k = areas.length, out = new Array(k).fill(0); total = Math.max(0, Math.floor(total));
    if (!k || !total) return out;
    const orden = areas.map((a, i) => i).sort((i, j) => areas[j] - areas[i] || i - j);
    if (total < k) { orden.slice(0, total).forEach(i => { out[i] = 1; }); return out; }
    const S = areas.reduce((s, a) => s + Math.max(0, a), 0), q = areas.map(a => S > 0 ? total * Math.max(0, a) / S : total / k);
    q.forEach((v, i) => { out[i] = Math.floor(v + 1e-9); });
    let resto = total - out.reduce((s, v) => s + v, 0);
    const porResto = areas.map((a, i) => i).sort((i, j) => (q[j] - out[j]) - (q[i] - out[i]) || areas[j] - areas[i] || i - j);
    for (let r = 0; resto > 0; r++, resto--) out[porResto[r % k]]++;
    for (const i of orden) { // mínimo 1 por zona
      if (out[i] > 0) continue;
      let don = -1; for (let j = 0; j < k; j++) if (out[j] > 1 && (don < 0 || (out[j] - q[j]) > (out[don] - q[don]) + 1e-12 || (Math.abs((out[j] - q[j]) - (out[don] - q[don])) <= 1e-12 && areas[j] < areas[don]))) don = j;
      if (don < 0) break; out[don]--; out[i] = 1;
    }
    return out;
  }

  const KEY = 1e8, kc = (cx, cy) => cx * KEY + cy;
  /** Componentes conexas (8 vecinos) de un conjunto de celdas [{cx, cy, i}]. Devuelve listas de índices dentro de `celdas`, de mayor a menor */
  function manchas(celdas) {
    const idx = new Map(); celdas.forEach((c, j) => idx.set(kc(c.cx, c.cy), j));
    const vis = new Uint8Array(celdas.length), out = [];
    for (let s = 0; s < celdas.length; s++) {
      if (vis[s]) continue; const comp = [s], pila = [s]; vis[s] = 1;
      while (pila.length) {
        const j = pila.pop(), c = celdas[j];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const q = idx.get(kc(c.cx + dx, c.cy + dy)); if (q != null && !vis[q]) { vis[q] = 1; comp.push(q); pila.push(q); } }
      }
      out.push(comp);
    }
    return out.sort((a, b) => b.length - a.length || a[0] - b[0]);
  }
  /** Distancia (en celdas, chamfer 3-4) de cada celda de la mancha al borde: 1 = celda en el borde (tiene un vecino que no es de la mancha). Devuelve Float32Array alineado con `comp` */
  function distBorde(celdas, comp) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; comp.forEach(j => { const c = celdas[j]; x0 = Math.min(x0, c.cx); x1 = Math.max(x1, c.cx); y0 = Math.min(y0, c.cy); y1 = Math.max(y1, c.cy); });
    const w = x1 - x0 + 3, h = y1 - y0 + 3, INF = 1e9, d = new Int32Array(w * h).fill(0), dentro = new Uint8Array(w * h);
    comp.forEach(j => { const c = celdas[j], q = (c.cy - y0 + 1) * w + c.cx - x0 + 1; dentro[q] = 1; d[q] = INF; });
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const q = y * w + x; if (!dentro[q]) continue; d[q] = Math.min(d[q], d[q - 1] + 3, d[q - w] + 3, d[q - w - 1] + 4, d[q - w + 1] + 4); }
    for (let y = h - 2; y >= 1; y--) for (let x = w - 2; x >= 1; x--) { const q = y * w + x; if (!dentro[q]) continue; d[q] = Math.min(d[q], d[q + 1] + 3, d[q + w] + 3, d[q + w + 1] + 4, d[q + w - 1] + 4); }
    return Float32Array.from(comp.map(j => { const c = celdas[j]; return d[(c.cy - y0 + 1) * w + c.cx - x0 + 1] / 3; }));
  }

  /**
   * Genera los puntos de muestreo de un sector.
   * G = {px, py, lab, vals, res}: coordenadas de los píxeles del sector (m), zona de cada uno (null = sin zona) y valor.
   * opts: {total} (1–20, se reparte entre zonas) o {porZona}; sepM (20); margenM (10: evita celdas a menos de esa distancia del borde de la mancha);
   *       pesoInterior (0,5: peso de la distancia al borde frente a la cercanía a la mediana); areaHa {zona: ha} (superficie de la zona si se conoce con más detalle que por píxeles).
   * Devuelve {puntos: [{n, zona, x, y, valor, mediana, areaHa, mancha, dBordeM}], zonas: [{zona, areaHa, cuota, colocados, nManchas, manchaHa}], faltan}
   */
  function generar(G, opts) {
    opts = opts || {}; const res = G.res, sepM = opts.sepM != null ? opts.sepM : 20, margenM = opts.margenM != null ? opts.margenM : 10, pw = opts.pesoInterior != null ? opts.pesoInterior : 0.5;
    const porZ = new Map();
    for (let i = 0; i < G.lab.length; i++) {
      const z = G.lab[i], v = G.vals[i]; if (z == null || z < 0 || v == null || !isFinite(v)) continue;
      if (!porZ.has(z)) porZ.set(z, []); porZ.get(z).push({ cx: Math.floor(G.px[i] / res + 1e-9), cy: Math.floor(G.py[i] / res + 1e-9), i });
    }
    const ids = [...porZ.keys()].sort((a, b) => a - b), pix = res * res / 10000;
    const Z = ids.map(z => {
      const cel = porZ.get(z), vs = cel.map(c => G.vals[c.i]), med = mediana(vs); let sd = desv(vs, med); if (!(sd > 1e-9)) sd = 1;
      const ms = manchas(cel).map(comp => { const dist = distBorde(cel, comp); let dmax = 0; for (const x of dist) if (x > dmax) dmax = x; return { comp, dist, dmax, area: comp.length }; });
      const ha = opts.areaHa && opts.areaHa[z] != null ? opts.areaHa[z] : cel.length * pix;
      return { z, cel, med, sd, ms, ha, haPix: cel.length * pix, cuota: 0, puestos: [], blobN: ms.map(() => 0) };
    });
    // cuotas
    let cuotas;
    if (opts.total != null) cuotas = repartir(Z.map(q => q.haPix), Math.max(1, Math.min(20, Math.floor(opts.total)))); else cuotas = Z.map(() => Math.max(1, Math.min(20, Math.floor(opts.porZona || 1))));
    Z.forEach((q, i) => { q.cuota = cuotas[i]; });
    const puestos = [], lejos = (x, y) => puestos.every(p => Math.hypot(p.x - x, p.y - y) >= sepM - 1e-6);
    /** Pone un punto en la zona; false si no cabe ninguno con la separación pedida */
    function poner(q) {
      const grandes = q.ms.map((m, b) => b).filter(b => b === 0 || q.ms[b].area >= 0.15 * q.cel.length);
      const orden = grandes.slice().sort((a, b) => q.ms[b].area / (2 * q.blobN[b] + 1) - q.ms[a].area / (2 * q.blobN[a] + 1) || a - b).concat(q.ms.map((m, b) => b).filter(b => !grandes.includes(b)));
      for (const b of orden) {
        const m = q.ms[b], propios = q.puestos.filter(p => p.mancha === b);
        for (const conMargen of [true, false]) {
          let mejor = null, ms = -Infinity;
          m.comp.forEach((j, t) => {
            const c = q.cel[j], dm = (m.dist[t] - 0.5) * res;
            if (conMargen && dm < margenM - 1e-9) return;
            const px = G.px[c.i], py = G.py[c.i]; if (!lejos(px, py)) return;
            const inte = m.dmax > 0 ? Math.min(1, m.dist[t] / m.dmax) : 1, v = G.vals[c.i], cer = Math.exp(-0.5 * Math.pow((v - q.med) / q.sd, 2));
            let sc = pw * inte + (1 - pw) * cer;
            if (propios.length) { const dm2 = Math.min(...propios.map(p => Math.hypot(p.x - px, p.y - py))); sc *= 0.5 + 0.5 * Math.min(1, dm2 / (3 * Math.max(sepM, res))); }
            if (sc > ms + 1e-12 || (Math.abs(sc - ms) <= 1e-12 && mejor && c.i < mejor.i)) { ms = sc; mejor = { i: c.i, x: px, y: py, v, dm: Math.max(0, dm) }; }
          });
          if (mejor) { const p = { zona: q.z, x: mejor.x, y: mejor.y, valor: mejor.v, mediana: q.med, areaHa: q.ha, mancha: b, dBordeM: mejor.dm, nManchas: q.ms.length, manchaHa: m.area * pix }; q.puestos.push(p); puestos.push(p); q.blobN[b]++; return true; }
        }
      }
      return false;
    }
    // ronda 1: un punto en cada zona (de mayor a menor superficie); luego las siguientes rondas
    const porSup = Z.slice().sort((a, b) => b.haPix - a.haPix || a.z - b.z);
    const maxC = Math.max(0, ...Z.map(q => q.cuota));
    let faltan = 0;
    for (let r = 1; r <= maxC; r++) porSup.forEach(q => { if (q.cuota >= r && !poner(q)) faltan++; });
    // lo que no cupo (zona pequeña o separación) se intenta en otras zonas, de mayor a menor superficie
    let pendientes = faltan, prog = true;
    while (pendientes > 0 && prog) { prog = false; for (const q of porSup) { if (!pendientes) break; if (q.puestos.length >= 20) continue; if (poner(q)) { pendientes--; prog = true; } } }
    const out = []; Z.forEach(q => q.puestos.forEach(p => out.push(p)));
    out.forEach((p, k) => { p.n = k + 1; });
    return { puntos: out, faltan: pendientes, zonas: Z.map(q => ({ zona: q.z, areaHa: q.ha, cuota: q.cuota, colocados: q.puestos.length, nManchas: q.ms.length, manchaHa: q.ms[0] ? q.ms[0].area * pix : 0 })) };
  }

  /**
   * Compara puntos de referencia (p. ej. calicatas) con los puntos sugeridos. refs = [{x, y}] (m, mismas coordenadas que la grilla);
   * G = {px, py, lab, res}. Por cada referencia: zona en que cae (null si está fuera de las celdas del sector), distancia al punto sugerido más cercano
   * (y su número) y distancia al más cercano de la misma zona.
   */
  function compararRefs(refs, G, puntos) {
    const res = G.res, cel = new Map(); for (let i = 0; i < G.lab.length; i++) if (G.lab[i] != null && G.lab[i] >= 0) cel.set(kc(Math.floor(G.px[i] / res + 1e-9), Math.floor(G.py[i] / res + 1e-9)), G.lab[i]);
    return refs.map(r => {
      const z = cel.has(kc(Math.floor(r.x / res + 1e-9), Math.floor(r.y / res + 1e-9))) ? cel.get(kc(Math.floor(r.x / res + 1e-9), Math.floor(r.y / res + 1e-9))) : null;
      let dMin = Infinity, nMin = null, dZona = Infinity, nZona = null;
      puntos.forEach(p => { const d = Math.hypot(p.x - r.x, p.y - r.y); if (d < dMin) { dMin = d; nMin = p.n; } if (z != null && p.zona === z && d < dZona) { dZona = d; nZona = p.n; } });
      return { zona: z, dMin: isFinite(dMin) ? dMin : null, nMin, dZona: isFinite(dZona) ? dZona : null, nZona };
    });
  }

  const API = { repartir, manchas, distBorde, generar, mediana, compararRefs };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Muestreo = API;
})(typeof window !== 'undefined' ? window : globalThis);
