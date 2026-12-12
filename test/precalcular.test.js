// C3 · el precálculo en la nube (Node) debe dar lo mismo que el navegador para una escena real (tolerancia).
// Necesita red (catálogo Earth Search + imágenes públicas); sin red o sin Playwright se omite. Navegador: servidor estático en :8766 (python3 -m http.server 8766).
const assert = require('assert'), path = require('path');
const { cargar, calcularEscena, precalcularFinca } = require('../scripts/precalcular_lib.js');
const PUERTO = process.env.PORT || 8766;
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('  ✓', m); };
const sector = (id, x, y, d) => ({ id, nombre: id, geom: { type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
(async () => {
  const L = cargar(), hoy = new Date().toISOString().slice(0, 10);
  // finca de prueba: dos sectores de ~150 m en el valle de Maipo
  const P = { ndvi: { porSector: {}, mapas: {}, auto: { precalcular: true, umbral: 100 } }, sectores: [sector('s1', -70.7500, -33.7200, 0.0014), sector('s2', -70.7470, -33.7200, 0.0014)] };
  let escenas;
  try { escenas = await L.Geo.buscarEscenas(P.sectores, new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10), hoy, 100, 'earth-search'); }
  catch (e) { console.log('SIN RED (' + e.message + '): se omite la prueba'); return; }
  const cubre = escenas.filter(e => e.cubre !== false && e.nubes < 20);
  if (!cubre.length) { console.log('Sin escenas despejadas recientes: se omite'); return; }
  const esc = cubre[0]; console.log('escena', esc.id, esc.fecha, 'nubes', esc.nubes);
  const cfg = L.Auto.config(P.ndvi.auto, hoy);
  const nodo = await calcularEscena(L, P, esc, { ...cfg, umbral: 100 }, 1, 5);
  ok(nodo.estado === 'ok' && nodo.res && Object.keys(nodo.res.porSector).length >= 1, 'Node calcula la escena (' + Object.keys(nodo.res.porSector).length + ' sectores, ' + nodo.res.pix.length + ' píxeles)');
  ok(nodo.firmas && Object.keys(nodo.firmas).length === Object.keys(nodo.res.porSector).length, 'guarda la firma de la geometría de cada sector');
  const json = JSON.stringify({ k: esc.id, v: nodo });
  const enc = await L.Almacen.codificar(json), de = await L.Almacen.decodificar(enc.z, enc.trozos);
  ok(de === json && enc.trozos.every(t => t.length < 900000), 'el resultado cabe en documentos < 900 KB y se recupera idéntico (' + enc.trozos.length + ' doc.)');
  const lote = await precalcularFinca(L, P, hoy, { escenas: [esc], max: 1 });
  ok(lote.length === 1 && lote[0].id === esc.id && JSON.parse(lote[0].json).v.res.pix.length === nodo.res.pix.length, 'precalcularFinca devuelve la escena lista para guardar');
  P.ndvi.auto.precalcular = false; ok((await precalcularFinca(L, P, hoy, { escenas: [esc] })).length === 0, 'sin la opción activada no calcula nada'); P.ndvi.auto.precalcular = true;
  const media = r => Object.fromEntries(Object.entries(r.porSector).map(([k, v]) => [k, v.vals ? v.vals.reduce((a, b) => a + b, 0) / v.vals.length : null]));
  // navegador
  let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.log('Sin Playwright: se omite la comparación con el navegador'); console.log(n, 'correctas'); return; }
  const b = await chromium.launch(), pg = await b.newPage();
  try {
    await pg.goto(`http://localhost:${PUERTO}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await pg.waitForFunction(() => window.Geo && window.Auto, null, { timeout: 30000 });
    const nav = await pg.evaluate(async ({ esc, P }) => {
      const faltan = P.sectores, nub = await Geo.nubesSectoresEscena(esc, faltan, 1);
      const ev = Auto.evaluarNubes(nub.porSector, 100, Auto.MIN_PIX);
      const res = await Geo.indicesEscena(esc, faltan.filter(s => ev.sids.includes(s.id)), Engine.INDICES_CLAVES, null, { margenM: 5, dilatar: 1 });
      return { pct: ev.pct, res };
    }, { esc, P });
    const mn = media(nodo.res), mb = media(nav.res);
    Object.keys(mb).forEach(k => ok(Math.abs(mn[k] - mb[k]) < 0.005, `sector ${k}: media del primer índice Node ${mn[k].toFixed(4)} vs navegador ${mb[k].toFixed(4)} (tolerancia 0,005)`));
    ok(Math.abs(nodo.pct - nav.pct) < 0.5, `% de nubes en sectores: Node ${nodo.pct.toFixed(1)} vs navegador ${nav.pct.toFixed(1)}`);
    ok(Math.abs(nodo.res.pix.length - nav.res.pix.length) <= Math.max(2, 0.01 * nav.res.pix.length), `píxeles dentro de los sectores: ${nodo.res.pix.length} vs ${nav.res.pix.length}`);
  } finally { await b.close(); }
  console.log(n, 'correctas');
})().catch(e => { console.error('✗', e.message); process.exit(1); });
