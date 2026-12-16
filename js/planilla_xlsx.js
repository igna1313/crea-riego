/* Water Budget · v2.25 · Importar la planilla TESIS_EXCEL (.xlsx) en el navegador (o en Node, para las pruebas).
 * Convierte el libro en dos cosas:
 *   · PROTOTIPO: entradas del proyecto (clima 2022–2025, sectores, NDVI, oferta) que usa Estado.prototipo()
 *   · REF: valores calculados por Excel (hoja TABULADO, OFERTA_2) con que valida.js compara el motor
 * Los datos reales del predio ya no viajan en el repositorio: cada usuario carga su propio archivo, que se lee solo en su navegador. */
(function (root) {
  'use strict';
  const r6 = x => typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x;
  const titulo = s => String(s || '').trim().toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());
  const ETAPAS = ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'];

  /** Serie de Excel (días desde 1899-12-30) → 'AAAA-MM-DD' */
  function iso(v) {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    if (typeof v !== 'number' || !isFinite(v)) return null;
    return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  }

  /**
   * @param {object} XLSX  librería SheetJS (vendor/xlsx.full.min.js)
   * @param {ArrayBuffer|Uint8Array|Buffer} datos  contenido del .xlsx
   * @returns {{PROTOTIPO: object, REF: object}}
   */
  function convertir(XLSX, datos) {
    const wb = XLSX.read(datos, { type: datos && datos.byteLength != null && !(typeof Buffer !== 'undefined' && Buffer.isBuffer(datos)) ? 'array' : 'buffer', cellDates: false });
    const need = n => { const w = wb.Sheets[n]; if (!w) throw new Error('El archivo no parece la planilla TESIS_EXCEL: falta la hoja «' + n + '».'); return w; };
    const cell = (w, a) => { const c = w[a]; return c ? c.v : undefined; };
    const num = (w, a) => { const v = cell(w, a); return typeof v === 'number' ? v : (v != null && v !== '' && isFinite(+v) ? +v : undefined); };

    // ---- OFERTA_2: clima diario (B fecha, C Tmín, D Tmáx, F HR, G Rs, H Ra, I Eo) ----
    const wo = need('OFERTA_2'), wt = need('TABULADO');
    const mapaT = new Map();
    for (let r = 47; r < 3000; r++) {
      const f = iso(cell(wt, 'Q' + r)); if (!f) { if (r > 60 && cell(wt, 'Q' + r) == null) break; continue; }
      mapaT.set(f, { pp: num(wt, 'R' + r), s: num(wt, 'S' + r), t: num(wt, 'T' + r), eto: num(wt, 'Y' + r), fila: r });
    }
    const dias = [], eo = [];
    for (let r = 5; r < 6000; r++) {
      const f = iso(cell(wo, 'B' + r)); if (!f) { if (cell(wo, 'B' + r) == null) break; continue; }
      const d = { fecha: f, tmin: num(wo, 'C' + r), tmax: num(wo, 'D' + r), hr: num(wo, 'F' + r), rs: num(wo, 'G' + r) };
      const t = mapaT.get(f);
      if (t) { d.tmin = t.s; d.tmax = t.t; d.pp = t.pp || 0; if (t.eto != null) d.eto = t.eto; }   // en la hoja TABULADO la temperatura mínima y la máxima están en S y T
      dias.push(d);
      eo.push([f, num(wo, 'H' + r), num(wo, 'I' + r)]);
    }
    if (dias.length < 365) throw new Error('La hoja OFERTA_2 no tiene la serie diaria de clima esperada.');

    // ---- oferta (OFERTA_2, columnas O–AC, una fila por mes desde la 6) ----
    const acciones = {}, oferta_mes = [];
    for (let m = 1; m <= 12; m++) {
      const r = 5 + m, a = num(wo, 'T' + r); acciones[m] = a;
      oferta_mes.push({ mes: m, acciones: a, ef: num(wo, 'V' + r), desmarque: num(wo, 'W' + r), m3h: num(wo, 'Y' + r), horas: num(wo, 'AA' + r), m3turno: num(wo, 'AB' + r), evapM3dia: num(wo, 'S' + r), e0medioMmDia: num(wo, 'P' + r) });
    }
    const oferta = { acciones, desmarque: r6(num(wo, 'W6') * 100), horas: num(wo, 'AA6'), ef: r6(num(wo, 'V6') * 100), area: num(wo, 'R6') };

    // ---- NDVI-DATOS: n.º de clusters y % del área mayor, por sector ----
    const wn = wb.Sheets['NDVI-DATOS'], clus = new Map();
    if (wn) for (let r = 3; r < 200; r++) { const k = cell(wn, 'B' + r); if (k == null) break; clus.set(String(k).trim().replace(/\.0$/, ''), { k: num(wn, 'C' + r), pctMayor: num(wn, 'D' + r) }); }
    const mad = num(wt, 'R7');

    // ---- una hoja por sector: se reconocen porque tienen «VARIEDAD» en K3 ----
    const sectores = [];
    wb.SheetNames.forEach(nom => {
      const w = wb.Sheets[nom]; if (!w || String(cell(w, 'K3') || '').trim().toUpperCase() !== 'VARIEDAD') return;
      const cod = nom.trim().replace(/\.$/, ''), area = num(w, 'L4'), entre = num(w, 'L7'), marco = num(w, 'L5'), dg = num(w, 'L6');
      const lbp = {}; ETAPAS.forEach((e, i) => { lbp[e] = num(w, 'P' + (5 + i)); });
      const ndvi = [];
      for (let r = 28; r < 3000; r++) { const f = iso(cell(w, 'G' + r)), v = num(w, 'H' + r); if (!f || v == null) { if (cell(w, 'G' + r) == null) break; continue; } ndvi.push([f, v]); }
      const s = { nombre: 'Sector ' + cod, variedad: titulo(cell(w, 'L3')), areaHa: r6(area / 10000), distGotero: dg, entreHilera: entre, sobreHilera: r6(marco / entre), caudalGotero: num(w, 'L15'), lineasPorHilera: num(w, 'L16'), ea: num(w, 'L18'), cu: num(w, 'L19'), es: num(w, 'L20'), suelo: { cc: num(w, 'L8'), pmp: num(w, 'L9'), da: num(w, 'L10'), prof: num(w, 'L11'), mad }, lbpEtapa: lbp, brotesTotal: num(w, 'O5'), ndvi };
      const c = clus.get(cod); if (c) s.clusters = c;
      sectores.push(s);
    });
    if (!sectores.length) throw new Error('No se encontraron las hojas de sectores en el archivo.');

    // ---- valores calculados por Excel (referencia de la validación) ----
    const filas = [...mapaT.entries()].map(([f, t]) => { const r = t.fila; return [f, t.pp, t.s, t.t, num(wt, 'U' + r), cell(wt, 'V' + r), num(wt, 'W' + r), cell(wt, 'X' + r), t.eto, num(wt, 'Z' + r), num(wt, 'AA' + r)].map(x => x === undefined ? null : x); });
    const REF = {
      fuente: 'TESIS_EXCEL.xlsx (valores calculados por Excel)',
      tabulado: { cols: ['fecha', 'pp', 's_col', 't_col', 'gdd_dia', 'temporada', 'gdd_acum', 'feno', 'eto', 'kc', 'etc'], filas },
      oferta_mes, eo_diario: { cols: ['fecha', 'ra', 'eo'], filas: eo }
    };
    return { PROTOTIPO: { dias, sectores, oferta }, REF };
  }

  const API = { convertir, iso };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.PlanillaXlsx = API;
})(typeof window !== 'undefined' ? window : globalThis);
