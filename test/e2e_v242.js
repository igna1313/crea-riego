// Prueba de navegador v2.42 · Evaluación por zona de vigor (demo con mapas sintéticos de NDVI por píxel)
// Uso: python3 -m http.server 8769 (en la raíz del repo) y luego node test/e2e_v242.js ; capturas en /tmp/e2e/v242_*.png
const { abrir } = require('./lib_e2e224.js'), fs = require('fs'), assert = require('assert');
(async () => {
  fs.mkdirSync('/tmp/e2e', { recursive: true });
  const t = await abrir({ viewport: { width: 1280, height: 1000 } }), p = t.p;
  try {
    await t.demo();
    // 1) mapas sintéticos: 12 sectores, 2 o 3 zonas de vigor (bandas), 10 m de resolución
    const info = await p.evaluate(async () => {
      const A = APP, P = A.P; await Geo.ensureProj4(); P.ndvi.porSector = {}; P.ndvi.mapas = {};
      const lon = P.sectores[0].geom.coordinates[0][0][0], lat = P.sectores[0].geom.coordinates[0][0][1], epsg = Geo.epsgUTM(lon, lat), pr = Geo.projector(epsg);
      let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const out = [];
      ['2026-11-25', '2026-12-12'].forEach((fecha, fi) => {
        const pix = [], porSector = {};
        P.sectores.forEach((s, n) => {
          const ring = s.geom.coordinates[0].map(q => pr.fwd(q[0], q[1])), xs = ring.map(q => q[0]), ys = ring.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          const k = n % 3 === 2 ? 3 : 2; s.kManual = k; const cortes = k === 3 ? [0.3, 0.72] : (n % 2 ? [0.6] : [0.35]), base = [0.45, 0.62, 0.76].map(v => v + 0.03 * Math.sin(n) + (fi ? 0.04 : 0)), vals = [];
          for (let x = x0 + 5; x < x1; x += 10) for (let y = y0 + 5; y < y1; y += 10) {
            const f = (x - x0) / (x1 - x0), z = cortes.filter(c => f > c).length, v = Math.min(0.92, (k === 2 && z === 1 && cortes[0] > 0.5 ? base[1] : k === 2 ? [base[0], base[2]][z] : base[z]) + (rnd() - 0.5) * 0.03);
            pix.push({ x, y, v, sid: s.id }); vals.push(v);
          }
          porSector[s.id] = { total: vals.length, vals, nubes: 0, sinDato: 0 };
        });
        A.registrarNDVI({ fecha, epsg, res: 10, pix, porSector, claves: ['ndvi'] }, 'Sentinel-2'); out.push(fecha);
      });
      A.cambio();
      return { fechas: out, ks: P.sectores.map(s => P.ndvi.porSector[s.id].serie.slice(-1)[0].k), ultima: P.ndvi.ultimaFecha };
    });
    console.log('mapas sintéticos', JSON.stringify(info)); assert.ok(info.ks.every(k => k >= 2), 'todos los sectores con ≥ 2 zonas');

    // 2) puntos: «Dónde muestrear» en el panel del sector → Cada zona de vigor → generar
    const s0 = await p.evaluate(() => APP.P.sectores[2].id); // sector con 3 zonas
    await p.evaluate(id => APP.abrirSector(id, { seccion: 'muestreo' }), s0);
    await p.waitForSelector('[data-pm="donde"]', { timeout: 30000 });
    const pre = await p.evaluate(() => ({ donde: document.querySelector('[data-pm="donde"]').value, modo: document.querySelector('[data-pm="modo"]').value }));
    assert.strictEqual(pre.donde, 'mayor', 'por defecto: zona de mayor área'); assert.strictEqual(pre.modo, 'mayor');
    await p.selectOption('[data-pm="donde"]', 'vigor'); await p.waitForSelector('[data-pm="nv"]');
    assert.strictEqual(await p.inputValue('[data-pm="nv"]'), '5', 'Plantas por zona = 5 por defecto');
    await p.click('[data-pm="gen"]'); await p.waitForSelector('[data-zvigor]', { timeout: 30000 });
    const sets = await p.evaluate(id => APP.P.muestreo[id].map(x => ({ modo: x.modo, n: x.puntos.length, zonas: x.zonas.map(z => z.colocados), et: x.puntos.slice(0, 2).map(q => q.etiqueta) })), s0);
    console.log('puntos', JSON.stringify(sets)); assert.strictEqual(sets[0].modo, 'vigor'); assert.strictEqual(sets[0].n, 15); assert.deepStrictEqual(sets[0].zonas, [5, 5, 5]);
    // el modo por defecto sigue disponible: volver a «zona de mayor área» y generar → otro conjunto (no reemplaza el de vigor)
    await p.evaluate(() => document.querySelector('[data-pm="donde"]').scrollIntoView({ block: 'start' })); await p.waitForTimeout(6500); await p.screenshot({ path: '/tmp/e2e/v242_puntos.png' });
    await p.selectOption('[data-pm="donde"]', 'mayor'); await p.click('[data-pm="gen"]'); await p.waitForTimeout(1500);
    const modos = await p.evaluate(id => APP.P.muestreo[id].map(x => x.modo), s0); console.log('conjuntos', modos); assert.ok(modos.includes('vigor') && modos.includes('mayor'));
    // KMZ de este sector con «Cada zona»
    await p.selectOption('[data-pm="donde"]', 'vigor'); await p.waitForTimeout(300);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-kmz="sec"]')]); const kp = '/tmp/e2e/v242_sector.kmz'; await dl.saveAs(kp);
    const kml = require('child_process').execFileSync('unzip', ['-p', kp, 'doc.kml']).toString();
    assert.strictEqual(kml.split('<Folder>').length - 1, 4, 'sector + 3 zonas'); assert.ok(/S3-Z1-P1/.test(kml)); console.log('KMZ sector ok');
    // KMZ de todos los sectores en modo por zona
    await p.evaluate(() => { APP.cerrarSector(); location.hash = 'satelite'; }); await p.waitForSelector('[data-pmt="donde"]', { timeout: 30000 }); await p.waitForTimeout(500);
    await p.selectOption('[data-pmt="donde"]', 'vigor'); await p.waitForSelector('[data-pmt="nv"]');
    const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }).catch(async e => { console.log('toasts:', await p.evaluate(() => document.querySelector('#toasts') && document.querySelector('#toasts').textContent), await p.evaluate(() => (APP.temp.pmt || {}).res && JSON.stringify(APP.temp.pmt.res.omitidos))); throw e; }), p.click('[data-pmt="go"]')]); const kp2 = '/tmp/e2e/v242_todos.kmz'; await dl2.saveAs(kp2);
    const kml2 = require('child_process').execFileSync('unzip', ['-p', kp2, 'doc.kml']).toString();
    const nz = await p.evaluate(() => APP.P.sectores.map(s => APP.P.ndvi.porSector[s.id].serie.slice(-1)[0].k).reduce((a, b) => a + b, 0));
    assert.strictEqual(kml2.split('<Folder>').length - 1, 12 + nz, 'una carpeta por sector y por zona'); console.log('KMZ todos ok · carpetas', 12 + nz);
    await p.selectOption('[data-pmt="donde"]', 'mayor');

    // 3) mediciones: sector 1 por la interfaz; sectores 2, 3, 5 y 6 por APP.P
    await p.evaluate(() => { location.hash = 'metodos'; }); await p.waitForSelector('#card-medzonas [data-mz-new]', { timeout: 30000 });
    const sid1 = await p.evaluate(() => APP.P.sectores[0].id);
    await p.selectOption('[data-mz-sec]', sid1); await p.click('[data-mz-new]'); await p.waitForSelector('[data-mz-largos="0:0"]');
    const L = iaf => { const a = (iaf * 1257 + 325.03) / 17.184; return Array.from({ length: 12 }, (_, i) => +(a * (0.92 + 0.016 * i)).toFixed(0)); };
    for (let pi = 0; pi < 3; pi++) await p.fill(`[data-mz-largos="0:${pi}"]`, L(0.9 + 0.05 * pi).join(' ')); // solo 3 plantas con datos → aviso
    await p.selectOption('[data-mz-mitad="0:2"]', '1');
    const aviso = await p.textContent('[data-mz-res="0"]'); assert.ok(/Mide al menos 4 plantas por zona/.test(aviso), aviso);
    await p.fill('[data-mz-largos="0:3"]', L(0.95).join(' ')); await p.fill('[data-mz-largos="0:4"]', L(1.0).join(' ')); await p.dispatchEvent('[data-mz-largos="0:4"]', 'change');
    assert.ok(!/Mide al menos 4/.test(await p.textContent('[data-mz-res="0"]')), 'con 5 plantas no hay aviso');
    // resto por datos
    await p.evaluate(() => {
      const A = APP, P = A.P, E = Engine; let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const plan = [[1, '2026-12-10'], [2, '2026-12-10'], [4, '2026-12-11'], [5, '2026-12-11']];
      plan.forEach(([si, f]) => {
        const s = P.sectores[si], zs = E.zonasSector(P.ndvi.porSector[s.id], f); s.medZonas = [];
        zs.zonas.forEach(z => {
          const iaf = Math.max(0.2, 4.3 * z.ndvi - 1.05 + (rnd() - 0.5) * 0.15), a = (iaf * 1257 + 325.03) / 17.184, n = rnd() < 0.5 ? 5 : 4, r = E.ndviZonaCercano(P.ndvi.porSector[s.id], z.id, f, 15);
          s.medZonas.push({ id: 'mz' + si + z.id, fecha: f, zona: z.id, ndvi: +r.ndvi.toFixed(4), ndviFecha: r.fecha, plantas: Array.from({ length: n }, () => ({ mitad: rnd() < 0.3, largos: Array.from({ length: 12 }, () => +(a * (0.9 + 0.2 * rnd())).toFixed(0)) })) });
        });
        // la mitad de planta debe ser media de brotes: mitad = 6 brotes
        s.medZonas.forEach(m => m.plantas.forEach(pl => { if (pl.mitad) pl.largos = pl.largos.slice(0, 6); }));
      });
      A.P.demanda.ndviIaf = E.ajustarNDVIIAF(P); A.cambio();
    });
    await p.evaluate(() => { location.hash = 'agua'; }); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = 'metodos'; }); await p.waitForSelector('#card-ndviiaf svg', { timeout: 30000 });
    const reg = await p.evaluate(() => { const r = APP.P.demanda.ndviIaf; return r && { a: +r.a.toFixed(2), b: +r.b.toFixed(2), r2: +r.r2.toFixed(2), n: r.n }; }); console.log('relación NDVI–IAF', JSON.stringify(reg)); assert.ok(reg && reg.n >= 3 && reg.r2 > 0.6);
    await p.evaluate(() => document.querySelector('#card-medzonas').scrollIntoView()); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/e2e/v242_medicion.png' });
    await p.evaluate(() => document.querySelector('#card-ndviiaf').scrollIntoView()); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/e2e/v242_relacion.png' });
    // botón «Usar la zona dominante…» (solo al presionarlo)
    const sid2 = await p.evaluate(() => APP.P.sectores[1].id);
    const antes = await p.evaluate(() => APP.P.sectores[1].iafMediciones.length + '|' + APP.P.sectores[1].metodoKc);
    await p.evaluate(sid => { APP.temp.mzSec = sid; }, sid2); await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForTimeout(200); await p.evaluate(() => { location.hash = 'metodos'; }); await p.waitForSelector('[data-mz-usar]');
    await p.selectOption('[data-mz-sec]', sid2);
    // el sector 1 aún no tiene la medición guardada en la zona dominante con 4+ plantas? (la hecha por interfaz tiene 5)
    const hab = await p.evaluate(() => !document.querySelector('[data-mz-usar]').disabled); console.log('botón dominante habilitado:', hab); assert.ok(hab, 'sector 2 tiene medición en la zona dominante');
    if (hab) { await p.click('[data-mz-usar]'); await p.waitForTimeout(400); }
    const desp = await p.evaluate(() => APP.P.sectores[1].iafMediciones.length + '|' + APP.P.sectores[1].metodoKc); console.log('iafMediciones antes/después', antes, desp);
    assert.strictEqual(antes.split('|')[1], desp.split('|')[1], 'el método de Kc no cambia'); if (hab) assert.strictEqual(+desp.split('|')[0], +antes.split('|')[0] + 1);

    // 4) Agua por zona
    await p.evaluate(() => { location.hash = 'demanda'; }); await p.waitForSelector('#card-aguazona table', { timeout: 30000 });
    const filas = [];
    for (const idx of [0, 1, 2, 4, 5]) {
      await p.selectOption('[data-az-sec]', await p.evaluate(i => APP.P.sectores[i].id, idx)); await p.waitForSelector('#card-aguazona table');
      filas.push(await p.evaluate(() => [...document.querySelectorAll('#card-aguazona tbody tr')].map(r => [...r.children].map(c => c.textContent.trim().replace(/\s+/g, ' ')).join(' | ')).concat([document.querySelector('[data-az-frase]') ? document.querySelector('[data-az-frase]').textContent.trim() : ''])));
    }
    filas.forEach(f => console.log(f.join('\n'), '\n'));
    await p.selectOption('[data-az-sec]', await p.evaluate(() => APP.P.sectores[2].id)); await p.waitForSelector('#card-aguazona table');
    await p.evaluate(() => document.querySelector('#card-aguazona').scrollIntoView()); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/e2e/v242_agua.png' });
    const [dx] = await Promise.all([p.waitForEvent('download'), p.click('[data-az-xls]')]); await dx.saveAs('/tmp/e2e/v242_agua.xlsx'); assert.ok(fs.statSync('/tmp/e2e/v242_agua.xlsx').size > 1000);
    // período mes y «lo que necesita la dominante»
    await p.selectOption('[data-az-rec]', 'dominante'); await p.waitForTimeout(200);
    const dom0 = await p.evaluate(() => [...document.querySelectorAll('#card-aguazona tbody tr')].map(r => r.children[7].textContent.trim()));
    console.log('con «recibe lo que necesita la dominante»:', dom0.join(' / '));
    // vistas que ya existían siguen abriendo
    for (const v of ['balance', 'programa', 'agua', 'satelite']) { await p.evaluate(h => { location.hash = h; }, v); await p.waitForTimeout(500); }
    // 5) el glosario
    await p.evaluate(() => { location.hash = 'ayuda'; }); await p.waitForTimeout(500); const glos = await p.textContent('dl.glos'); ['Zona de vigor', 'IAF por zona', 'Relación NDVI–IAF'].forEach(x => assert.ok(glos.includes(x), 'glosario: ' + x));
    console.log('errores de consola:', JSON.stringify(t.errs)); assert.strictEqual(t.errs.length, 0, 'sin errores en consola');
    console.log('e2e v2.42 ok');
  } catch (e) { console.error(e); try { await p.screenshot({ path: '/tmp/e2e/v242_fallo.png' }); } catch (_) { } console.log('errores de consola:', JSON.stringify(t.errs)); process.exitCode = 1; }
  finally { await t.cerrar(); }
})();
