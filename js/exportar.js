/* Water Budget · Escritores de formatos (funciones puras, sin DOM): GeoJSON, KML, GPX, validación de GeoJSON, ZIP sin compresión y Shapefile mínimo.
 * Se usan desde el panel del sector (js/sector2.js) y se prueban en Node (test/engine.test.js). */
(function (root) {
  'use strict';
  const xml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const aSigno = r => { let a = 0; for (let i = 0; i + 1 < r.length; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; };
  /** Cierra el anillo (repite el primer punto) y fija el sentido: ccw = true → antihorario (GeoJSON exterior), false → horario */
  function anillo(r, ccw) {
    let q = r.map(p => [p[0], p[1]]); if (q.length && (q[0][0] !== q[q.length - 1][0] || q[0][1] !== q[q.length - 1][1])) q.push([q[0][0], q[0][1]]);
    if ((aSigno(q) > 0) !== !!ccw) q = q.reverse(); return q;
  }
  /** Polígono {ext, holes} (lon/lat) → coordenadas GeoJSON RFC 7946 (exterior antihorario, huecos horarios, anillos cerrados) */
  const coordsPoli = p => [anillo(p.ext, true)].concat((p.holes || []).map(h => anillo(h, false)));
  const redondear = (v, d) => +v.toFixed(d ?? 7);
  const r7 = c => c.map(r => r.map(p => [redondear(p[0]), redondear(p[1])]));
  /** Colección GeoJSON: items = [{polis: [{ext, holes}], props}] (lon/lat) */
  function geojson(items) {
    return { type: 'FeatureCollection', features: items.filter(it => it.polis && it.polis.length).map(it => ({ type: 'Feature', properties: it.props || {}, geometry: it.polis.length === 1 ? { type: 'Polygon', coordinates: r7(coordsPoli(it.polis[0])) } : { type: 'MultiPolygon', coordinates: it.polis.map(p => r7(coordsPoli(p))) } })) };
  }
  /** Revisa estructura, anillos cerrados (≥ 4 puntos), sentido (exterior antihorario, huecos horarios) y rangos lon/lat. Devuelve {ok, errores:[…]} */
  function validarGeoJSON(gj) {
    const err = [];
    if (!gj || gj.type !== 'FeatureCollection' || !Array.isArray(gj.features)) return { ok: false, errores: ['no es FeatureCollection'] };
    gj.features.forEach((f, i) => {
      const g = f && f.geometry; if (!f || f.type !== 'Feature' || !g) { err.push(`#${i}: sin geometría`); return; }
      const polis = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null; if (!polis) { err.push(`#${i}: tipo ${g.type}`); return; }
      polis.forEach((p, j) => p.forEach((r, k) => {
        if (!Array.isArray(r) || r.length < 4) { err.push(`#${i}.${j}.${k}: anillo con < 4 puntos`); return; }
        const a = r[0], b = r[r.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) err.push(`#${i}.${j}.${k}: anillo abierto`);
        if (r.some(q => !isFinite(q[0]) || !isFinite(q[1]) || Math.abs(q[0]) > 180 || Math.abs(q[1]) > 90)) err.push(`#${i}.${j}.${k}: coordenadas fuera de rango`);
        const s = aSigno(r); if (k === 0 && !(s > 0)) err.push(`#${i}.${j}: exterior no antihorario`); if (k > 0 && !(s < 0)) err.push(`#${i}.${j}.${k}: hueco no horario`);
      }));
    });
    return { ok: !err.length, errores: err };
  }
  /** KML de zonas: items como en geojson(); props.color (#rrggbb) opcional para el relleno; descripción en tabla */
  function kml(items, nombre) {
    const col = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); return m ? 'a0' + m[1].slice(4, 6) + m[1].slice(2, 4) + m[1].slice(0, 2) : 'a0888888'; };
    const co = r => anillo(r, true).map(p => `${redondear(p[0])},${redondear(p[1])},0`).join(' ');
    const pm = items.filter(it => it.polis && it.polis.length).map(it => {
      const pr = it.props || {}, ed = Object.entries(pr).filter(([k]) => k !== 'color').map(([k, v]) => `<Data name="${xml(k)}"><value>${xml(v)}</value></Data>`).join('');
      const geo = it.polis.map(p => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${co(p.ext)}</coordinates></LinearRing></outerBoundaryIs>${(p.holes || []).map(h => `<innerBoundaryIs><LinearRing><coordinates>${anillo(h, false).map(q => `${redondear(q[0])},${redondear(q[1])},0`).join(' ')}</coordinates></LinearRing></innerBoundaryIs>`).join('')}</Polygon>`).join('');
      return `<Placemark><name>${xml(pr.sector ? pr.sector + ' · Z' + pr.zona : pr.nombre || '')}</name><Style><LineStyle><color>ff1d3b33</color><width>1.5</width></LineStyle><PolyStyle><color>${col(pr.color)}</color></PolyStyle></Style><ExtendedData>${ed}</ExtendedData>${it.polis.length > 1 ? `<MultiGeometry>${geo}</MultiGeometry>` : geo}</Placemark>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(nombre || 'Zonas')}</name>${pm}</Document></kml>`;
  }
  /** GPX 1.1 con puntos de muestreo: pts = [{lat, lon, nombre, desc}] */
  function gpx(pts, nombre) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Water Budget" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${xml(nombre || 'Puntos de muestreo')}</name></metadata>${pts.map(p => `<wpt lat="${redondear(p.lat)}" lon="${redondear(p.lon)}"><name>${xml(p.nombre)}</name><desc>${xml(p.desc || '')}</desc></wpt>`).join('')}</gpx>`;
  }

  /* ---------- ZIP (sin compresión) y Shapefile ---------- */
  let TABLA = null;
  function crc32(u8) {
    if (!TABLA) { TABLA = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TABLA[n] = c >>> 0; } }
    let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = TABLA[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const utf8 = s => new TextEncoder().encode(s);
  /** ZIP "store" (sin compresión): files = [{name, data: Uint8Array}] → Uint8Array */
  function zip(files) {
    const partes = [], central = []; let off = 0; const fecha = (0 << 9) | (1 << 5) | 1, hora = 0;
    files.forEach(f => {
      const nom = utf8(f.name), d = f.data, crc = crc32(d), lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, hora, true); lh.setUint16(12, fecha, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, d.length, true); lh.setUint32(22, d.length, true); lh.setUint16(26, nom.length, true); lh.setUint16(28, 0, true);
      partes.push(new Uint8Array(lh.buffer), nom, d);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, hora, true); ch.setUint16(14, fecha, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true); ch.setUint16(28, nom.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), nom); off += 30 + nom.length + d.length;
    });
    const tamC = central.reduce((a, b) => a + b.length, 0), fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, files.length, true); fin.setUint16(10, files.length, true); fin.setUint32(12, tamC, true); fin.setUint32(16, off, true);
    const todo = partes.concat(central, [new Uint8Array(fin.buffer)]), out = new Uint8Array(todo.reduce((a, b) => a + b.length, 0)); let o = 0; todo.forEach(b => { out.set(b, o); o += b.length; }); return out;
  }
  const PRJ_WGS84 = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
  /**
   * Shapefile de polígonos (WGS84). items = [{polis:[{ext, holes}], props}]; campos = [{nombre (≤10), tipo 'C'|'N', largo, dec}] con props[nombre].
   * Sentido de anillos del estándar ESRI: exterior horario, huecos antihorarios. Devuelve {shp, shx, dbf, prj, cpg} (Uint8Array) y el zip con todo.
   */
  function shapefile(items, campos, base) {
    items = items.filter(it => it.polis && it.polis.length);
    const recs = items.map(it => {
      const partes = []; it.polis.forEach(p => { partes.push(anillo(p.ext, false)); (p.holes || []).forEach(h => partes.push(anillo(h, true))); });
      const pts = [].concat(...partes); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; pts.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
      return { partes, pts, bb: [x0, y0, x1, y1], len: 44 + 4 * partes.length + 16 * pts.length };
    });
    const total = 100 + recs.reduce((a, r) => a + 8 + r.len, 0), shp = new DataView(new ArrayBuffer(total)), shx = new DataView(new ArrayBuffer(100 + 8 * recs.length));
    let bb = [Infinity, Infinity, -Infinity, -Infinity]; recs.forEach(r => { bb = [Math.min(bb[0], r.bb[0]), Math.min(bb[1], r.bb[1]), Math.max(bb[2], r.bb[2]), Math.max(bb[3], r.bb[3])]; }); if (!recs.length) bb = [0, 0, 0, 0];
    [[shp, total], [shx, 100 + 8 * recs.length]].forEach(([d, tam]) => { d.setInt32(0, 9994); d.setInt32(24, tam / 2); d.setInt32(28, 1000, true); d.setInt32(32, 5, true); bb.forEach((v, i) => d.setFloat64(36 + 8 * i, v, true)); });
    let o = 100;
    recs.forEach((r, i) => {
      shx.setInt32(100 + 8 * i, o / 2); shx.setInt32(104 + 8 * i, r.len / 2);
      shp.setInt32(o, i + 1); shp.setInt32(o + 4, r.len / 2); let q = o + 8;
      shp.setInt32(q, 5, true); r.bb.forEach((v, k) => shp.setFloat64(q + 4 + 8 * k, v, true)); shp.setInt32(q + 36, r.partes.length, true); shp.setInt32(q + 40, r.pts.length, true); q += 44;
      let ini = 0; r.partes.forEach(p => { shp.setInt32(q, ini, true); q += 4; ini += p.length; });
      r.pts.forEach(p => { shp.setFloat64(q, p[0], true); shp.setFloat64(q + 8, p[1], true); q += 16; });
      o += 8 + r.len;
    });
    // dBase III
    const tamReg = 1 + campos.reduce((a, c) => a + c.largo, 0), cab = 32 + 32 * campos.length + 1, dbf = new Uint8Array(cab + tamReg * items.length + 1), dv = new DataView(dbf.buffer);
    dbf[0] = 3; dbf[1] = 126; dbf[2] = 1; dbf[3] = 1; dv.setUint32(4, items.length, true); dv.setUint16(8, cab, true); dv.setUint16(10, tamReg, true);
    campos.forEach((c, i) => { const b = 32 + 32 * i; utf8(c.nombre.slice(0, 10)).forEach((v, k) => dbf[b + k] = v); dbf[b + 11] = c.tipo.charCodeAt(0); dbf[b + 16] = c.largo; dbf[b + 17] = c.dec || 0; });
    dbf[cab - 1] = 0x0D;
    items.forEach((it, r) => {
      let p = cab + r * tamReg; dbf[p++] = 0x20;
      campos.forEach(c => {
        const v = (it.props || {})[c.nombre]; let txt;
        if (c.tipo === 'N') txt = v == null || !isFinite(v) ? '' : (+v).toFixed(c.dec || 0).padStart(c.largo, ' '); else txt = String(v ?? '');
        let b = utf8(txt); if (b.length > c.largo) { let t = txt; while (utf8(t).length > c.largo) t = t.slice(0, -1); b = utf8(t); }
        const cel = new Uint8Array(c.largo).fill(0x20); if (c.tipo === 'N') cel.set(b.slice(0, c.largo), Math.max(0, c.largo - b.length)); else cel.set(b); dbf.set(cel, p); p += c.largo;
      });
    });
    dbf[dbf.length - 1] = 0x1A;
    const out = { shp: new Uint8Array(shp.buffer), shx: new Uint8Array(shx.buffer), dbf, prj: utf8(PRJ_WGS84), cpg: utf8('UTF-8') };
    base = base || 'zonas';
    out.zip = zip([['shp', out.shp], ['shx', out.shx], ['dbf', out.dbf], ['prj', out.prj], ['cpg', out.cpg]].map(([e, d]) => ({ name: `${base}.${e}`, data: d })));
    return out;
  }
  /* ---------- KMZ de puntos de muestreo (v2.36) ----------
   * Para usar en apps de campo (Map Marker, Google Earth, Avenza…). doc.kml dentro de un ZIP; una carpeta por sector con sus puntos «S<sector>-P<n>»
   * y, opcionalmente, el contorno del sector. Funciones puras (sin DOM). */
  const COLORES_SECTOR = ['#E63946', '#2A9D8F', '#F4A261', '#457B9D', '#9B5DE5', '#06D6A0', '#FFB703', '#EF476F', '#118AB2', '#8AC926', '#FF6D00', '#7209B7'];
  /** Número de sector para los nombres de punto: el primer número del nombre («Sector 3» → 3) si no se repite entre los sectores; si no, el orden (1, 2, 3…) */
  function numerosSector(nombres) {
    const n = nombres.map(t => { const m = /(\d+)/.exec(String(t || '')); return m ? +m[1] : null; });
    const unico = n.every(v => v != null) && new Set(n).size === n.length;
    return unico ? n : n.map((v, i) => i + 1);
  }
  /** Colores de ícono por zona (de menor a mayor vigor) en el KMZ de evaluación por zona (v2.42) */
  const COLORES_ZONA = ['#D7263D', '#F4A300', '#2E933C', '#1B6CA8', '#7B2CBF', '#00A6A6', '#8D5B4C', '#555555'];
  const kmlColor = (h, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const c = m ? m[1] : '888888'; return (a || 'ff') + c.slice(4, 6) + c.slice(2, 4) + c.slice(0, 2); };
  const num = (v, d) => v == null || !isFinite(v) ? '' : (+v).toFixed(d).replace('.', ',');
  /**
   * sectores = [{nombre, num?, color?, geom?, set: {puntos:[{n, zona, zonaHa, lat, lon, valor}], etiqueta, fecha}}]; opts = {nombre, contorno (true por defecto)}.
   * Devuelve el texto KML. Nombre de cada punto: S<sector>-P<n>.
   */
  function kmlMuestreo(sectores, opts) {
    opts = opts || {}; const conContorno = opts.contorno !== false, nums = numerosSector(sectores.map(s => s.nombre));
    const estilos = [], carpetas = sectores.map((s, i) => {
      const color = s.color || COLORES_SECTOR[i % COLORES_SECTOR.length], sn = s.num != null ? s.num : nums[i], id = 'sec' + (i + 1), set = s.set || { puntos: [] };
      estilos.push(`<Style id="${id}"><IconStyle><color>${kmlColor(color)}</color><scale>1.1</scale><Icon><href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle><LabelStyle><color>${kmlColor(color)}</color><scale>0.9</scale></LabelStyle></Style>`);
      estilos.push(`<Style id="${id}c"><LineStyle><color>${kmlColor(color)}</color><width>2.5</width></LineStyle><PolyStyle><color>${kmlColor(color, '33')}</color></PolyStyle></Style>`);
      const porZ = set.modo === 'vigor'; // v2.42: evaluación por zona de vigor → una subcarpeta por zona, cada una con su color de ícono
      const ptsL = (set.puntos || []).map(p => {
        const nom = porZ ? `S${sn}-Z${(p.zona || 0) + 1}-P${p.zn != null ? p.zn : p.n}` : `S${sn}-P${p.n}`, lat = redondear(p.lat), lon = redondear(p.lon), zona = p.zona != null ? 'Z' + (p.zona + 1) : '', val = num(p.valor, 3);
        const desc = [`Sector: ${s.nombre}`, p.etiqueta ? `Planta: ${p.etiqueta}` : '', zona ? `Zona: ${zona}` : '', p.zonaHa != null ? `Área de la zona: ${num(p.zonaHa, 2)} ha` : '', val ? `Valor (${set.etiqueta || 'índice'}): ${val}` : '', set.fecha ? `Fecha: ${set.fecha}` : '', `Lat/Lon: ${lat}, ${lon}`].filter(Boolean).join('\n');
        const ed = [['sector', s.nombre], ['punto', nom], ['zona', zona], ['area_zona_ha', p.zonaHa != null ? +(+p.zonaHa).toFixed(3) : ''], ['valor', p.valor != null && isFinite(p.valor) ? +(+p.valor).toFixed(4) : ''], ['indice', set.etiqueta || ''], ['fecha', set.fecha || ''], ['lat', lat], ['lon', lon]].map(([k, v]) => `<Data name="${k}"><value>${xml(v)}</value></Data>`).join('');
        return { z: p.zona, x: `<Placemark><name>${xml(nom)}</name><description>${xml(desc)}</description><styleUrl>#${porZ ? id + 'z' + p.zona : id}</styleUrl><ExtendedData>${ed}</ExtendedData><Point><coordinates>${lon},${lat},0</coordinates></Point></Placemark>` };
      });
      let pts = ptsL.map(q => q.x).join('');
      if (porZ) {
        const zs = (set.zonas || []).slice().sort((a, b) => (a.rank != null ? a.rank : a.zona) - (b.rank != null ? b.rank : b.zona)); pts = '';
        zs.forEach((z, j) => {
          const col = COLORES_ZONA[j % COLORES_ZONA.length], mias = ptsL.filter(q => q.z === z.zona); if (!mias.length) return;
          estilos.push(`<Style id="${id}z${z.zona}"><IconStyle><color>${kmlColor(col)}</color><scale>1.1</scale><Icon><href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle><LabelStyle><color>${kmlColor(col)}</color><scale>0.9</scale></LabelStyle></Style>`);
          pts += `<Folder><name>${xml(z.nombre || 'Z' + (z.zona + 1))}</name><description>${xml(`${mias.length} plantas · ${num(z.areaHa, 2)} ha`)}</description>${mias.map(q => q.x).join('')}</Folder>`;
        });
      }
      let cont = '';
      if (conContorno && s.geom) {
        const polis = s.geom.type === 'MultiPolygon' ? s.geom.coordinates : s.geom.type === 'Polygon' ? [s.geom.coordinates] : [];
        const co = r => anillo(r, true).map(q => `${redondear(q[0])},${redondear(q[1])},0`).join(' ');
        const geo = polis.map(pl => `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${co(pl[0])}</coordinates></LinearRing></outerBoundaryIs>${pl.slice(1).map(h => `<innerBoundaryIs><LinearRing><coordinates>${anillo(h, false).map(q => `${redondear(q[0])},${redondear(q[1])},0`).join(' ')}</coordinates></LinearRing></innerBoundaryIs>`).join('')}</Polygon>`).join('');
        if (polis.length) cont = `<Placemark><name>${xml(`Contorno ${s.nombre}`)}</name><styleUrl>#${id}c</styleUrl>${polis.length > 1 ? `<MultiGeometry>${geo}</MultiGeometry>` : geo}</Placemark>`;
      }
      return `<Folder><name>${xml(s.nombre)}</name><description>${xml(`${(set.puntos || []).length} puntos · ${set.etiqueta || ''} · ${set.fecha || ''}`)}</description>${cont}${pts}</Folder>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(opts.nombre || 'Puntos de muestreo')}</name><description>${xml('Puntos de muestreo generados con Water Budget')}</description>${estilos.join('')}${carpetas}</Document></kml>`;
  }
  /** KMZ (ZIP con doc.kml) de puntos de muestreo → Uint8Array */
  function kmzMuestreo(sectores, opts) { return zip([{ name: 'doc.kml', data: utf8(kmlMuestreo(sectores, opts)) }]); }
  const API = { anillo, geojson, validarGeoJSON, kml, gpx, crc32, zip, shapefile, PRJ_WGS84, kmlMuestreo, kmzMuestreo, numerosSector, COLORES_SECTOR, COLORES_ZONA };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Exportar = API;
})(typeof window !== 'undefined' ? window : globalThis);
