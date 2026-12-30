// Prueba de navegador v2.48: calculadora de área foliar, IAF y Kc por variedad (Métodos y parámetros, Sectores) y «Descargar cartografía» (CEM e índices)
// Uso: python3 -m http.server 8769 & node test/e2e_v248.js
const assert = require('assert'), fs = require('fs');
const { abrir } = require('./lib_e2e224.js');
global.Worker = global.Worker || class { }; const G = require('../vendor/geotiff.js');
(async () => {
  const o = await abrir({ ctx: { acceptDownloads: true } }), { p } = o;
  try {
    await o.demo();
    assert.deepStrictEqual(await p.evaluate(() => APP.P.demanda.afVariedad), { usar: true }, 'activada al abrir la finca');

    // 1) Métodos y parámetros: se escribe el largo y salen AF, IAF y Kc (sin ecuaciones)
    await p.evaluate(() => APP.ir('metodos')); await p.waitForSelector('#card-afvariedad [data-afv="largo"]', { timeout: 20000 });
    await p.selectOption('#card-afvariedad [data-afv="variedad"]', 'Malbec');
    await p.fill('#card-afvariedad [data-afv="largo"]', '120'); await p.fill('#card-afvariedad [data-afv="ndvi"]', '0,5');
    await p.waitForTimeout(200);
    const txt = await p.textContent('#card-afvariedad [data-afv-out]');
    const esp = await p.evaluate(() => Engine.calculoVariedad({ variedad: 'Malbec', largo: 120, ndvi: 0.5, brotes: 14, entreHilera: 2.2, sobreHilera: 0.8 }, APP.P.demanda));
    const fmt = (v, d) => (+v).toLocaleString('es-CL', { maximumFractionDigits: d, minimumFractionDigits: d && d > 0 ? Math.min(d, 1) : 0 });
    [fmt(esp.afBrote, 0), fmt(esp.iaf, 2), fmt(esp.kc, 2), fmt(esp.afPlantaNDVI, 2), fmt(esp.kcNDVI, 2)].forEach(v => assert.ok(txt.includes(v), `valor ${v} en «${txt.slice(0, 300)}»`));
    const card = await p.textContent('#card-afvariedad');
    assert.ok(!/0,0464|26,36|48,93|−0,04|x²|L²/.test(card), 'no muestra ecuaciones');
    // tabla rápida
    await p.click('#card-afvariedad details summary'); assert.ok(/200/.test(await p.textContent('#card-afvariedad [data-afv-tabla]')));

    // 2) Sectores: elegir el sector Malbec con método IAF, guardar el largo como medición → el Kc del programa la usa
    await p.evaluate(() => APP.ir('sectores')); await p.waitForSelector('#card-afvariedad [data-afv="sid"]', { timeout: 20000 });
    const sid = await p.evaluate(() => APP.P.sectores.find(s => s.metodoKc === 'iaf' && s.variedad === 'Malbec').id);
    await p.selectOption('#card-afvariedad [data-afv="sid"]', sid); await p.waitForSelector('#card-afvariedad [data-afv-guardar]');
    await p.fill('#card-afvariedad [data-afv="largo"]', '150');
    const n0 = await p.evaluate(id => APP.P.sectores.find(s => s.id === id).iafMediciones.length, sid);
    await p.click('#card-afvariedad [data-afv-guardar]'); await p.waitForTimeout(600);
    const med = await p.evaluate(id => APP.P.sectores.find(s => s.id === id).iafMediciones.slice(-1)[0], sid);
    assert.strictEqual(await p.evaluate(id => APP.P.sectores.find(s => s.id === id).iafMediciones.length, sid), n0 + 1); assert.deepStrictEqual(med.lbp, [150]);
    const kcHoy = await p.evaluate(id => { const d = APP.R.dem.sectores.find(x => x.id === id), f = APP.P.sectores.find(s => s.id === id).iafMediciones.slice(-1)[0].fecha, x = d.dias.find(q => q.fecha === f); return x ? { kc: x.kc, fuente: x.kcFuente } : null; }, sid);
    if (kcHoy) { const kcE = await p.evaluate(() => Engine.calculoVariedad({ variedad: 'Malbec', largo: 150, brotes: 14, entreHilera: 2.2, sobreHilera: 0.8 }, APP.P.demanda).kc); if (kcHoy.fuente === 'IAF') assert.ok(Math.abs(kcHoy.kc - kcE) < 1e-6, `Kc del programa ${kcHoy.kc} = ${kcE}`); }
    // la casilla vuelve a Costanza
    await p.uncheck('#card-afvariedad [data-afv-usar]'); assert.strictEqual(await p.evaluate(() => APP.P.demanda.afVariedad.usar), false);
    await p.check('#card-afvariedad [data-afv-usar]');

    // 3) Cartografía: CEM (Suelo) + un índice sintético en una fecha; descarga ZIP con GeoTIFF, PNG, KMZ y CSV
    await p.evaluate(() => APP.ir('suelo')); await p.waitForFunction(() => APP.P.cem && APP.P.cem.grilla, null, { timeout: 30000 });
    await p.evaluate(() => { const g = APP.P.cem.grilla; APP.P.ndvi.mapas = APP.P.ndvi.mapas || {}; APP.P.ndvi.mapas['2026-12-20'] = { epsg: g.epsg, res: 10, sids: g.sids, fuente: 'Sentinel-2 (prueba)', pix: g.pix.map((q, i) => [q[0], q[1], 0.4 + 0.2 * Math.sin(i / 50), 0, q[2]]), ind: { ndre: g.pix.map((q, i) => 0.2 + 0.1 * Math.cos(i / 40)) } }; APP.ir('satelite'); });
    await p.waitForSelector('#card-cartografia [data-carto-ir]', { timeout: 30000 });
    const capas = await p.$$eval('#card-cartografia [data-carto-capa]', l => l.map(i => i.dataset.cartoCapa)); assert.ok(capas.includes('i:ndvi') && capas.includes('i:ndre') && capas.some(c => c.startsWith('c:')), 'capas ' + capas);
    for (const c of capas) await p.check(`#card-cartografia [data-carto-capa="${c}"]`);
    for (const f of ['tif', 'png', 'kmz', 'csv']) await p.check(`#card-cartografia [data-carto-fmt="${f}"]`);
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#card-cartografia [data-carto-ir]')]);
    const ruta = await dl.path(), nombre = dl.suggestedFilename(); assert.ok(/\.zip$/.test(nombre), nombre);
    const zipb = fs.readFileSync(ruta), nombres = []; for (let i = 0; i + 30 < zipb.length;) { if (zipb.readUInt32LE(i) !== 0x04034b50) break; const nl = zipb.readUInt16LE(i + 26), el = zipb.readUInt16LE(i + 28), sz = zipb.readUInt32LE(i + 18); nombres.push({ n: zipb.slice(i + 30, i + 30 + nl).toString(), off: i + 30 + nl + el, sz }); i += 30 + nl + el + sz; }
    const ext = e => nombres.filter(x => x.n.endsWith(e)); ['.tif', '.png', '.kmz', '.csv'].forEach(e => assert.strictEqual(ext(e).length, 3, `3 capas en ${e}: ${nombres.map(x => x.n)}`));
    const tif = ext('.tif').find(x => /CEM/.test(x.n)), u8 = new Uint8Array(zipb.slice(tif.off, tif.off + tif.sz)), im = await (await G.fromArrayBuffer(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength))).getImage();
    const epsg = await p.evaluate(() => APP.P.cem.grilla.epsg); assert.strictEqual(im.getGeoKeys().ProjectedCSTypeGeoKey, +epsg); assert.deepStrictEqual(im.getResolution().slice(0, 2), [10, -10]);
    const ras = (await im.readRasters())[0], val = Array.from(ras).filter(v => v !== -9999); assert.ok(val.length > 100, 'píxeles con dato ' + val.length);
    const png = ext('.png')[0]; assert.strictEqual(zipb.slice(png.off, png.off + 4).toString('hex'), '89504e47', 'PNG válido');
    // 4) solo un sector y un formato → archivo suelto
    await p.selectOption('#card-cartografia [data-carto-amb]', sid);
    for (const f of ['png', 'kmz', 'csv']) await p.uncheck(`#card-cartografia [data-carto-fmt="${f}"]`);
    for (const c of capas) await p.uncheck(`#card-cartografia [data-carto-capa="${c}"]`); await p.check('#card-cartografia [data-carto-capa="i:ndvi"]');
    const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#card-cartografia [data-carto-ir]')]);
    assert.ok(/NDVI_2026-12-20_Sector_12\.tif$/.test(dl2.suggestedFilename()), dl2.suggestedFilename());
    // también en Suelo
    await p.evaluate(() => APP.ir('suelo')); await p.waitForSelector('#card-cartografia [data-carto-ir]', { timeout: 30000 });
    assert.deepStrictEqual(o.errs, [], 'sin errores de página');
    console.log('e2e_v248 OK ·', nombres.length, 'archivos en el ZIP');
  } catch (e) { await p.screenshot({ path: '/tmp/e2e_v248_error.png', fullPage: true }).catch(() => { }); throw e; }
  finally { await o.cerrar(); }
})().catch(e => { console.error(e); process.exit(1); });
