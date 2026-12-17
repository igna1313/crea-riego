/* Water Budget · v2.43 · Validación para la tesis: ¿el NDVI leído directamente de Copernicus (API Process) es el mismo que el de la copia en AWS?
 *
 * Calcula el NDVI por píxel de 10 m de un polígono ficticio de ~3 ha (centro −71,235 / −30,585) en la escena del 13-dic-2026 (tesela 19JBG) con los dos
 * proveedores, usando el propio indicesEscena de la aplicación (misma máscara SCL, misma rejilla), y compara: n.º de píxeles comunes, diferencia absoluta
 * media y máxima, correlación y concordancia de la SCL (píxeles válidos / nube / sin dato).
 *
 * Uso (las credenciales NUNCA se escriben en el repositorio; solo en variables de entorno de tu shell):
 *   CDSE_ID=sh-... CDSE_SECRET=... node scripts/comparar_cdse_aws.mjs [AAAA-MM-DD] [salida.txt]
 * Requiere Node, Playwright (npm i playwright) y red. Levanta su propio `python3 -m http.server` sobre el repositorio y lo detiene al terminar.
 * Salida por defecto: /tmp/e2e/comparacion_cdse_aws.txt. Código de salida 0 = comparado; 2 = faltan credenciales (solo se midió el lado AWS); 1 = error. */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/npm-tools/node_modules/playwright')); }

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FECHA = process.argv[2] || '2026-12-13', SALIDA = process.argv[3] || '/tmp/e2e/comparacion_cdse_aws.txt', TESELA = '19JBG', PUERTO = +process.env.PUERTO || 8770;
const LON = -71.235, LAT = -30.585, LADO_M = 173;            // 173 m × 173 m ≈ 3,0 ha
const ID = process.env.CDSE_ID || '', SECRET = process.env.CDSE_SECRET || '';

const srv = spawn('python3', ['-m', 'http.server', String(PUERTO), '--bind', '127.0.0.1'], { cwd: raiz, stdio: 'ignore' });
const fin = async cod => { try { srv.kill(); } catch (e) { } process.exit(cod); };
const esperar = ms => new Promise(r => setTimeout(r, ms));

const px = process.env.HTTPS_PROXY || process.env.https_proxy;
const b = await chromium.launch(px ? { proxy: { server: px, bypass: 'localhost,127.0.0.1' } } : {});
try {
  await esperar(1500);
  const ctx = await b.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block' }), p = await ctx.newPage();
  p.on('pageerror', e => console.error('PAGEERR', e.message));
  await p.goto(`http://127.0.0.1:${PUERTO}/index.html`); await p.waitForFunction(() => window.Geo && window.Cdse && window.Engine, null, { timeout: 60000 });

  const r = await p.evaluate(async ({ FECHA, TESELA, LON, LAT, LADO_M, ID, SECRET }) => {
    const dLat = LADO_M / 2 / 111320, dLon = LADO_M / 2 / (111320 * Math.cos(LAT * Math.PI / 180));
    const sector = { id: 'ficticio', nombre: 'Ficticio 3 ha', geom: { type: 'Polygon', coordinates: [[[LON - dLon, LAT - dLat], [LON + dLon, LAT - dLat], [LON + dLon, LAT + dLat], [LON - dLon, LAT + dLat], [LON - dLon, LAT - dLat]]] } };
    const sectores = [sector], areaHa = Geo.areaHa(sector.geom), out = { areaHa, fecha: FECHA, escenas: {} };
    const opts = { margenM: 0, dilatar: 0, interpolar: false };           // sin compuesto, sin interpolación ni margen: lo que lee cada proveedor, tal cual
    const tomar = async prov => {
      const es = await Geo.buscarEscenas(sectores, FECHA, FECHA, 100, prov);
      const e = es.find(x => x.fecha === FECHA && (!x.tile || x.tile === TESELA)) || es.find(x => x.fecha === FECHA);
      if (!e) throw new Error('No hay escena del ' + FECHA + ' en ' + prov);
      e.mosaico = undefined;                                                // una sola escena (misma tesela) en ambos lados
      return e;
    };
    const medir = async (prov) => {
      const e = await tomar(prov); out.escenas[prov] = { id: e.id, tile: e.tile, epsg: e.epsg, baseline: e.baseline, nubes: e.nubes, oficial: e.oficial || null, procedencia: Cdse.procedencia(e) };
      const t0 = performance.now(), res = await Geo.indicesEscena(e, sectores, ['ndvi'], null, opts), nub = await Geo.nubesSectoresEscena(e, sectores, 0);
      const mapa = {}; res.pix.forEach(q => { mapa[q.x + ',' + q.y] = q.v; });
      return { prov, mapa, n: res.pix.length, por: res.porSector.ficticio, nub: nub && nub.porSector.ficticio, seg: (performance.now() - t0) / 1000 };
    };
    const aws = await medir('earth-search');
    let cdse = null, errCdse = null;
    if (ID && SECRET) { try { Cdse.guardarCredenciales(ID, SECRET); cdse = await medir('cdse'); out.uso = { solicitudes: Cdse.uso.solicitudes, pu: Cdse.uso.pu, ultimaPU: Cdse.uso.ultimaPU }; } catch (e) { errCdse = e.message; } }
    const quitar = o => o && { n: o.n, total: o.por.total, validos: o.por.vals.length, nubes: o.por.nubes, sinDato: o.por.sinDato, nubSCL: o.nub, seg: +o.seg.toFixed(1) };
    out.aws = quitar(aws); out.cdse = quitar(cdse); out.errCdse = errCdse;
    if (cdse) {
      const ks = Object.keys(aws.mapa).filter(k => k in cdse.mapa), a = ks.map(k => aws.mapa[k]), c = ks.map(k => cdse.mapa[k]), n = ks.length;
      const med = v => v.reduce((s, x) => s + x, 0) / (v.length || 1), d = a.map((x, i) => c[i] - x), ad = d.map(Math.abs);
      const ma = med(a), mc = med(c); let sab = 0, saa = 0, sbb = 0; a.forEach((x, i) => { sab += (x - ma) * (c[i] - mc); saa += (x - ma) ** 2; sbb += (c[i] - mc) ** 2; });
      const soloA = Object.keys(aws.mapa).filter(k => !(k in cdse.mapa)).length, soloC = Object.keys(cdse.mapa).filter(k => !(k in aws.mapa)).length;
      out.cmp = { comunes: n, soloAws: soloA, soloCdse: soloC, mediaAbs: med(ad), maxAbs: Math.max(0, ...ad), sesgo: med(d), rmse: Math.sqrt(med(d.map(x => x * x))), r: saa && sbb ? sab / Math.sqrt(saa * sbb) : NaN, mediaNdviAws: ma, mediaNdviCdse: mc,
        igualesA4: ad.filter(x => x < 5e-5).length };
      const tA = aws.por.total, tC = cdse.por.total;
      out.scl = { totalPixAws: tA, totalPixCdse: tC, nubesAws: aws.nub && aws.nub.nubes, nubesCdse: cdse.nub && cdse.nub.nubes, sinDatoAws: aws.nub && aws.nub.sinDato, sinDatoCdse: cdse.nub && cdse.nub.sinDato,
        concordancia: tA ? (n + 0) / Math.max(tA, tC) : NaN };
    }
    return out;
  }, { FECHA, TESELA, LON, LAT, LADO_M, ID, SECRET });

  const f = (v, d = 5) => v == null || !isFinite(v) ? '—' : (+v).toFixed(d);
  const L = [];
  L.push('Comparación Copernicus (API Process) vs copia AWS (Earth Search) · Water Budget v2.43');
  L.push(`Fecha ${r.fecha} · polígono ficticio centrado en lon ${LON}, lat ${LAT} · ${f(r.areaHa, 2)} ha · NDVI por píxel de 10 m con indicesEscena de la aplicación (sin margen, sin dilatación, sin compuesto ni interpolación)`);
  L.push(`Ejecutado: ${new Date().toISOString()}`); L.push('');
  Object.entries(r.escenas).forEach(([k, e]) => L.push(`Escena ${k}: ${e.id} · tesela ${e.tile} · EPSG ${e.epsg} · línea base ${e.baseline || (e.oficial && e.oficial.baseline) || '—'} · nubes de la tesela ${e.nubes} % · procedencia ${JSON.stringify(e.procedencia)}`));
  L.push(''); L.push(`AWS : ${JSON.stringify(r.aws)}`); if (r.cdse) L.push(`CDSE: ${JSON.stringify(r.cdse)}`);
  if (r.errCdse) L.push(`CDSE: no se pudo leer — ${r.errCdse}`);
  if (!ID || !SECRET) L.push('CDSE: sin credenciales (CDSE_ID / CDSE_SECRET): solo se midió el lado AWS. No hay comparación.');
  if (r.cmp) {
    const c = r.cmp, s = r.scl; L.push('');
    L.push('RESULTADO');
    L.push(`  Píxeles comunes (mismo centro de 10 m): ${c.comunes}  · solo en AWS: ${c.soloAws} · solo en CDSE: ${c.soloCdse}`);
    L.push(`  |ΔNDVI| medio: ${f(c.mediaAbs, 6)} · |ΔNDVI| máximo: ${f(c.maxAbs, 6)} · sesgo medio (CDSE − AWS): ${f(c.sesgo, 6)} · RMSE: ${f(c.rmse, 6)}`);
    L.push(`  Correlación de Pearson: ${f(c.r, 6)} · píxeles con |Δ| < 0,00005: ${c.igualesA4} de ${c.comunes}`);
    L.push(`  NDVI medio AWS ${f(c.mediaNdviAws, 4)} · CDSE ${f(c.mediaNdviCdse, 4)}`);
    L.push(`  SCL: píxeles del polígono AWS ${s.totalPixAws} / CDSE ${s.totalPixCdse}; nube o sombra AWS ${s.nubesAws} / CDSE ${s.nubesCdse}; sin dato AWS ${s.sinDatoAws} / CDSE ${s.sinDatoCdse}; píxeles válidos en ambos: ${c.comunes} (${f(100 * s.concordancia, 1)} % del polígono)`);
    if (r.uso) L.push(`  Cuota usada en la corrida: ${r.uso.solicitudes} solicitud(es), ${f(r.uso.pu, 3)} unidades de proceso (último encabezado x-processingunits-spent: ${r.uso.ultimaPU == null ? 'no disponible' : r.uso.ultimaPU})`);
  }
  mkdirSync(dirname(SALIDA), { recursive: true }); writeFileSync(SALIDA, L.join('\n') + '\n'); console.log(L.join('\n'));
  await b.close(); await fin(r.cmp ? 0 : (!ID || !SECRET ? 2 : 1));
} catch (e) { console.error('Error:', e.message); try { await b.close(); } catch (x) { } await fin(1); }
