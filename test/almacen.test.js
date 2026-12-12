// v2.26 · almacén por piezas: separar/unir sin pérdida, documentos < 900 KB, cambios mínimos y tipos no cargados (puro, sin navegador)
const assert = require('assert'), S = require('../js/state.js'), Alm = require('../js/almacen.js');
(async () => {
  const P = S.demo(), sid = P.sectores[0].id;
  // datos pesados sintéticos: 3 mapas (45 000 píxeles), series de 2 temporadas, lecturas de sonda, 30 fotos y CEM con grilla
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mapa = () => ({ epsg: 32719, res: 10, sids: [sid], pix: Array.from({ length: 15000 }, (_, i) => [300000 + i % 150 * 10, 6600000 + Math.floor(i / 150) * 10, +(0.3 + R() * 0.5).toFixed(4), 0, 0]), ind: { ndre: Array.from({ length: 15000 }, () => +(R() * 0.4).toFixed(4)) }, fuente: 'Sentinel-2' });
  P.ndvi.mapas = { '2026-11-02': mapa(), '2026-11-12': mapa(), '2026-11-22': mapa() };
  const ini = P.finca.inicio, ant = y => `${+ini.slice(0, 4) - y}-1${y}-05`; // fechas de temporadas anteriores
  P.ndvi.porSector[sid].serie = [{ fecha: ant(1), ndviDom: 0.5 }, { fecha: ant(2), ndviDom: 0.6 }].concat(P.ndvi.porSector[sid].serie || [], [{ fecha: '2026-11-02', ndviDom: 0.7 }]);
  P.sondas[0].lecturas = (P.sondas[0].lecturas || []).concat(Array.from({ length: 3000 }, (_, i) => ({ t: 1.7e12 + i * 36e5, mm: +(R() * 100).toFixed(2), p: [1, 2, 3, 4, 5, 6] })));
  P.fotos = {}; for (let i = 0; i < 30; i++) P.fotos['f' + i] = 'data:image/jpeg;base64,' + Buffer.from(Array.from({ length: 30000 }, () => (R() * 256) | 0)).toString('base64');
  P.cem.grilla = { pix: Array.from({ length: 20000 }, (_, i) => [i, i, +(R() * 50).toFixed(2)]), res: 10 };
  P.cem.capas = [{ id: 'c1', nombre: 'CEa', unidad: 'mS/m', origen: 'puntos', puntos: Array.from({ length: 5000 }, (_, i) => ({ lat: -30 + i * 1e-5, lon: -71, v: +(R() * 40).toFixed(2) })) }];
  P.cem.refs = [{ id: 'r1', nombre: 'img', bounds: [0, 0, 1, 1], url: 'data:image/png;base64,' + Buffer.from(Array.from({ length: 50000 }, () => (R() * 256) | 0)).toString('base64') }];
  const original = JSON.stringify(P), todos = new Set(Alm.TIPOS);

  // 1) separar: el documento principal queda liviano y ninguna pieza codificada pasa de 900 000 caracteres
  const { principal, piezas } = Alm.extraer(P, todos);
  assert.strictEqual(JSON.stringify(P), original, 'extraer no modifica la finca');
  assert(JSON.stringify(principal).length < original.length / 5, `principal ${JSON.stringify(principal).length} vs ${original.length}`);
  assert(!Object.keys(principal.ndvi.mapas).length && !Object.keys(principal.fotos).length && !principal.cem.grilla && !principal.sondas[0].lecturas);
  const tipos = new Set(piezas.map(p => p.tipo)); Alm.TIPOS.forEach(t => assert(tipos.has(t), 'pieza de ' + t));
  let maxDoc = 0, total = 0;
  for (const p of piezas) { const c = await Alm.codificar(p.json); c.trozos.forEach(t => { maxDoc = Math.max(maxDoc, t.length); total += t.length; assert(t.length <= 700000); }); assert.strictEqual(await Alm.decodificar(c.z, c.trozos), p.json, 'gzip ida y vuelta ' + p.tipo + '/' + p.id); }
  const sinGz = await Alm.codificar(piezas[0].json, { sinGzip: true }); assert.strictEqual(sinGz.z, 0); assert.strictEqual(await Alm.decodificar(0, sinGz.trozos), piezas[0].json);
  // un mapa muy grande se parte en varios documentos
  const grande = await Alm.codificar(JSON.stringify({ k: 'x', v: Array.from({ length: 400000 }, () => R()) })); assert(grande.trozos.length >= 2 && grande.trozos.every(t => t.length <= 700000), 'trozos ' + grande.trozos.length);

  // 2) unir: reponer todas las piezas devuelve la finca original (sin pérdida)
  const Q = JSON.parse(JSON.stringify(principal));
  for (const p of piezas) { const env = JSON.parse(p.json); Alm.instalar(Q, p.tipo, env.k, env.v); }
  const a = JSON.parse(original), q = JSON.parse(JSON.stringify(Q));
  a.ndvi.porSector[sid].serie.sort((x, y) => x.fecha.localeCompare(y.fecha)); q.ndvi.porSector[sid].serie.sort((x, y) => x.fecha.localeCompare(y.fecha));
  assert.deepStrictEqual(q, a, 'finca idéntica tras separar y unir');

  // 3) series: solo lo anterior a la temporada (menos 60 días) sale del documento principal
  const viejas = piezas.find(p => p.tipo === 'series'); assert.strictEqual(JSON.parse(viejas.json).v.length, 2);
  assert(principal.ndvi.porSector[sid].serie.every(x => x.fecha >= Alm.corteSerie(P)));

  // 4) hash estable: sin cambios no hay nada que escribir; un cambio mínimo cambia solo su pieza
  const otra = Alm.extraer(JSON.parse(original), todos).piezas; assert.deepStrictEqual(otra.map(p => p.h), piezas.map(p => p.h));
  const P2 = JSON.parse(original); P2.ndvi.mapas['2026-11-12'].pix[0][2] = 0.99; const cam = Alm.extraer(P2, todos).piezas.filter((p, i) => p.h !== piezas[i].h); assert.deepStrictEqual(cam.map(p => p.tipo + '/' + p.id), ['mapas/2026-11-12']);

  // 5) tipos no cargados: no se separan y se conserva su índice anterior
  const idx = Alm.indiceNuevo(null, piezas, todos); assert(idx.mapas['2026-11-02'] && idx.fotos.f0);
  const parcial = Alm.extraer(Q, new Set(['series'])); assert(parcial.piezas.every(p => p.tipo === 'series'));
  const idx2 = Alm.indiceNuevo(idx, parcial.piezas, new Set(['series'])); assert.deepStrictEqual(idx2.mapas, idx.mapas); assert.deepStrictEqual(Object.keys(idx2.fotos), Object.keys(idx.fotos));
  assert.strictEqual(Alm.hayEnMemoria(principal, 'mapas'), false); assert.strictEqual(Alm.hayEnMemoria(P, 'mapas'), true); assert.strictEqual(Alm.hayEnMemoria(P, 'fotos'), true);

  // 6) seguridad: el índice de la nube se sanea y los datos manipulados no entran
  const mal = Alm.sanearIndice({ mapas: { 'a/b': { h: '0123456789abcdef' }, ok: { h: 'zz' }, bueno: { h: '0123456789abcdef', n: 999, z: 1, b: 5 } }, otro: { x: 1 } });
  assert.deepStrictEqual(Object.keys(mal), ['mapas']); assert.deepStrictEqual(Object.keys(mal.mapas), ['bueno']); assert.strictEqual(mal.mapas.bueno.n, 60);
  const X = { fotos: {} }; Alm.instalar(X, 'fotos', 'a', 'data:image/jpeg;base64,AAAA'); Alm.instalar(X, 'fotos', 'b', '<script>'); Alm.instalar(X, 'fotos', 'c"', 'data:image/jpeg;base64,AAAA'); assert.deepStrictEqual(Object.keys(X.fotos), ['a']);
  assert(Alm.idSeguro('a/b<c').match(/^[A-Za-z0-9_-]+$/)); assert.strictEqual(Alm.idSeguro('2026-11-02'), '2026-11-02');
  // 7) vistas: lo liviano no carga nada pesado
  ['inicio', 'perfil', 'agua', 'programa', 'balance', 'clima'].forEach(v => assert.deepStrictEqual(Alm.tiposDeVista(v), []));
  assert(Alm.tiposDeVista('satelite').includes('mapas') && Alm.tiposDeVista('sondas').includes('sondas') && Alm.tiposDeVista('cuaderno').includes('fotos'));
  console.log(`almacén ok · finca ${(original.length / 1e6).toFixed(2)} MB → principal ${(JSON.stringify(principal).length / 1e3).toFixed(0)} KB + ${piezas.length} piezas (${(total / 1e6).toFixed(2)} MB comprimidas, doc máx ${(maxDoc / 1e3).toFixed(0)} KB)`);
})().catch(e => { console.error(e); process.exit(1); });
