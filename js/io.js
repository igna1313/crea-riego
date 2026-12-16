/* Water Budget · Lectura de CSV / Excel, mapeo de columnas, descargas */
(function (root) {
  'use strict';
  const CDN = {
    // Librerías alojadas en el mismo sitio (vendor/): no dependen de servidores externos
    xlsx: 'vendor/xlsx.full.min.js',
    geotiff: 'vendor/geotiff.js',
    proj4: 'vendor/proj4.js'
  };
  const loaded = {};
  function loadScript(url) {
    if (loaded[url]) return loaded[url];
    loaded[url] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.async = true; s.onload = () => res(); s.onerror = () => { delete loaded[url]; rej(new Error('No se pudo cargar ' + url + ' (¿sin internet?)')); }; document.head.appendChild(s); });
    return loaded[url];
  }
  function loadCSS(url) { if (document.querySelector(`link[href="${url}"]`)) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = url; document.head.appendChild(l); }

  function detectDelim(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 30);
    const cands = [';', ',', '\t', '|'];
    let best = ',', bestScore = -1;
    for (const d of cands) {
      const counts = lines.map(l => splitLine(l, d).length);
      const mode = modeOf(counts); const consist = counts.filter(c => c === mode).length;
      const score = mode > 1 ? consist * mode : 0;
      if (score > bestScore) { bestScore = score; best = d; }
    }
    return best;
  }
  function modeOf(a) { const m = new Map(); a.forEach(x => m.set(x, (m.get(x) || 0) + 1)); let b = a[0], c = 0; m.forEach((v, k) => { if (v > c || (v === c && k > b)) { c = v; b = k; } }); return b; }
  function splitLine(line, d) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === d) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out.map(s => s.trim());
  }
  /** Devuelve {headers, rows} detectando la fila de encabezado (se saltan líneas de metadatos) */
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const d = detectDelim(text);
    const all = text.split(/\r?\n/).filter(l => l.trim()).map(l => splitLine(l, d));
    return tabular(all);
  }
  function tabular(all) {
    const counts = all.slice(0, 200).map(r => r.filter(c => c !== '' && c != null).length);
    const mode = modeOf(counts.filter(c => c > 1));
    let h = all.findIndex((r, i) => counts[i] >= mode && r.some(c => isNaN(parseFloat(String(c).replace(',', '.')))));
    if (h < 0) h = 0;
    // encabezados de dos filas (p.ej. WeatherLink): combinar si la siguiente fila también es texto
    let headers = all[h].map(c => String(c ?? '').trim());
    const next = all[h + 1];
    if (next && next.filter(c => c !== '' && c != null && isNaN(parseFloat(String(c).replace(',', '.')))).length >= Math.max(2, headers.length * 0.6) && !Engine.parseFecha(next[0])) {
      headers = headers.map((x, i) => (x + ' ' + (next[i] ?? '')).trim()); h++;
    }
    headers = headers.map((x, i) => x || 'col' + (i + 1));
    const rows = all.slice(h + 1).filter(r => r.some(c => c !== '' && c != null));
    return { headers, rows };
  }
  const MAX_MB = 60;
  function revisarTamano(file, maxMb) { if (file && file.size > (maxMb || MAX_MB) * 1048576) throw new Error(`El archivo pesa ${(file.size / 1048576).toFixed(0)} MB; el máximo es ${maxMb || MAX_MB} MB. Divide el archivo o exporta menos columnas.`); }
  async function readText(file) {
    revisarTamano(file);
    const buf = await file.arrayBuffer();
    let t = new TextDecoder('utf-8').decode(buf);
    if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf);
    return t;
  }
  /** Lee CSV, TXT o Excel → {headers, rows, nombre} */
  async function readTable(file) {
    revisarTamano(file);
    const n = file.name.toLowerCase();
    if (/\.(xlsx|xlsm|xls|ods)$/.test(n)) {
      await loadScript(CDN.xlsx);
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const all = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }).map(r => r.map(c => c instanceof Date ? c.toISOString().slice(0, 19).replace('T', ' ') : c));
      const t = tabular(all); t.nombre = file.name; t.hojas = wb.SheetNames; return t;
    }
    const t = parseCSV(await readText(file)); t.nombre = file.name; return t;
  }
  /** Adivina la columna para cada campo según expresiones regulares */
  function guess(headers, regs) {
    const H = headers.map(h => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
    for (const r of regs) { const i = H.findIndex(h => r.test(h)); if (i >= 0) return i; }
    return -1;
  }
  function download(nombre, contenido, mime) {
    const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function toCSV(rows) { return rows.map(r => r.map(c => { const s = c == null ? '' : String(c); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\n'); }
  /** Exporta a Excel (si hay internet para SheetJS) o CSV */
  async function exportXLSX(nombre, hojas) {
    try {
      await loadScript(CDN.xlsx);
      const wb = XLSX.utils.book_new();
      Object.entries(hojas).forEach(([n, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n.slice(0, 31)));
      XLSX.writeFile(wb, nombre);
    } catch (e) {
      const [n, rows] = Object.entries(hojas)[0];
      download(nombre.replace(/\.xlsx$/, '.csv'), '﻿' + toCSV(rows), 'text/csv;charset=utf-8');
    }
  }
  root.IO = { revisarTamano, CDN, loadScript, loadCSS, parseCSV, readTable, readText, guess, download, toCSV, exportXLSX };
})(window);
