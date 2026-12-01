// Genera los KMZ de prueba (test/datos/*.kmz) sobre la finca de ejemplo (12 sectores). Uso: node test/datos/generar_kmz.js
const fs = require('fs'), path = require('path'), zlib = require('zlib'), S = require('../../js/state.js');
const crc32 = (() => { const t = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
/** ZIP con entradas {name, data: Buffer, metodo: 0|8} */
function zip(files) {
  const loc = [], cen = []; let off = 0;
  for (const f of files) {
    const nom = Buffer.from(f.name), crc = crc32(f.data), comp = f.metodo === 0 ? f.data : zlib.deflateRawSync(f.data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(f.metodo, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(f.data.length, 22); lh.writeUInt16LE(nom.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(f.metodo, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(f.data.length, 24); ch.writeUInt16LE(nom.length, 28); ch.writeUInt32LE(off, 42);
    loc.push(lh, nom, comp); cen.push(ch, nom); off += 30 + nom.length + comp.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
}
/** PNG RGBA mínimo */
function png(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const c = px(x, y); raw.set(c, y * (w * 4 + 1) + 1 + x * 4); } }
  const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
function crear(dir) {
  const P = S.demo(), todos = P.sectores.flatMap(s => s.geom.coordinates[0]);
  const lo0 = Math.min(...todos.map(c => c[0])), lo1 = Math.max(...todos.map(c => c[0])), la0 = Math.min(...todos.map(c => c[1])), la1 = Math.max(...todos.map(c => c[1]));
  let sd = 7; const R = () => (sd = (sd * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const cab = (x, extra) => `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><name>${x}</name>${extra || ''}`;
  const f = (v) => String(v);
  // 1) Puntos con ExtendedData (dos profundidades + un ID) y algunos fuera del predio
  let pk = cab('CEM puntos EM38');
  const mk = (lo, la, i) => { const g = (lo - lo0) / (lo1 - lo0), v30 = 14 + 26 * g + (R() - 0.5) * 4, v90 = 20 + 18 * (1 - g) + (R() - 0.5) * 4; return `<Placemark><name>P${i}</name><ExtendedData><Data name="ID"><value>${i}</value></Data><Data name="CEa_30"><value>${v30.toFixed(1)}</value></Data><Data name="CEa_90"><value>${v90.toFixed(1)}</value></Data></ExtendedData><Point><coordinates>${lo.toFixed(7)},${la.toFixed(7)},0</coordinates></Point></Placemark>`; };
  for (let i = 1; i <= 320; i++) pk += mk(lo0 + R() * (lo1 - lo0), la0 + R() * (la1 - la0), i);
  for (let i = 321; i <= 340; i++) pk += mk(lo1 + 0.002 + R() * 0.001, la0 + R() * (la1 - la0), i);   // fuera
  pk += '</Document></kml>';
  // 2) Polígonos por zonas: valor en el nombre (rango, coma decimal) y un hueco; estilos por color
  const franja = (a, b) => [[lo0 - 0.0002 + (lo1 - lo0 + 0.0004) * a, la0 - 0.0002], [lo0 - 0.0002 + (lo1 - lo0 + 0.0004) * b, la0 - 0.0002], [lo0 - 0.0002 + (lo1 - lo0 + 0.0004) * b, la1 + 0.0002], [lo0 - 0.0002 + (lo1 - lo0 + 0.0004) * a, la1 + 0.0002], [lo0 - 0.0002 + (lo1 - lo0 + 0.0004) * a, la0 - 0.0002]];
  const cs = r => r.map(c => c.join(',') + ',0').join(' ');
  const hueco = (() => { const cx = lo0 + (lo1 - lo0) * 0.5, cy = la0 + (la1 - la0) * 0.5, d = 0.0006; return [[cx - d, cy - d], [cx + d, cy - d], [cx + d, cy + d], [cx - d, cy + d], [cx - d, cy - d]]; })();
  const pol = (nom, a, b, col, inner) => `<Placemark><name>${nom}</name><Style><PolyStyle><color>${col}</color></PolyStyle></Style><Polygon><outerBoundaryIs><LinearRing><coordinates>${cs(franja(a, b))}</coordinates></LinearRing></outerBoundaryIs>${inner ? `<innerBoundaryIs><LinearRing><coordinates>${cs(inner)}</coordinates></LinearRing></innerBoundaryIs>` : ''}</Polygon></Placemark>`;
  const pg = cab('Zonas CEa Veris') + '<Folder><name>Zonas</name>' + pol('10-15', 0, 0.34, '9900ff00') + '<Folder><name>Medias</name>' + pol('CEa 21,5', 0.34, 0.67, '9900ffff', hueco) + '</Folder>' + pol('30-40 mS/m', 0.67, 1, '990000ff') + '</Folder></Document></kml>';
  // 3) GroundOverlay + PNG (bandas de color) con LatLonBox
  const cols = [[220, 30, 30], [250, 220, 40], [40, 170, 60], [40, 90, 210]], img = png(120, 90, (x) => [...cols[Math.min(3, Math.floor(x / 30))], 255]);
  const go = cab('Mapa CEa imagen') + `<GroundOverlay><name>CEa 0-75 cm</name><Icon><href>files/cem.png</href></Icon><LatLonBox><north>${la1}</north><south>${la0}</south><east>${lo1}</east><west>${lo0}</west><rotation>0</rotation></LatLonBox></GroundOverlay></Document></kml>`;
  fs.mkdirSync(dir, { recursive: true });
  const out = {
    'cem_puntos.kmz': zip([{ name: 'doc.kml', data: Buffer.from(pk), metodo: 8 }]),
    'cem_poligonos.kmz': zip([{ name: 'doc.kml', data: Buffer.from(pg), metodo: 8 }]),
    'cem_overlay.kmz': zip([{ name: 'doc.kml', data: Buffer.from(go), metodo: 8 }, { name: 'files/cem.png', data: img, metodo: 0 }])
  };
  Object.entries(out).forEach(([n, b]) => fs.writeFileSync(path.join(dir, n), b));
  return { out, P, caja: [lo0, la0, lo1, la1] };
}
module.exports = { zip, png, crear, crc32 };
if (require.main === module) { const r = crear(__dirname); console.log(Object.entries(r.out).map(([n, b]) => n + ' ' + b.length + ' B').join('\n')); }
