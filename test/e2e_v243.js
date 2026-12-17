// Prueba de navegador v2.43 · Imágenes directas de Copernicus: tarjeta en Mi cuenta, procedencia en Satélite, sin errores de consola.
// Uso: python3 -m http.server 8769 (en la raíz del repo) y luego node test/e2e_v243.js ; capturas en /tmp/e2e/v243_*.png
// Credenciales de prueba (opcionales, SOLO por entorno): CDSE_ID / CDSE_SECRET → se escriben en la tarjeta como lo haría una persona.
const { abrir } = require('./lib_e2e224.js'), fs = require('fs'), assert = require('assert');
(async () => {
  fs.mkdirSync('/tmp/e2e', { recursive: true });
  const t = await abrir({ viewport: { width: 1280, height: 1000 } }), p = t.p; let fallo = null;
  try {
    await t.demo();
    // 1) Mi cuenta: la tarjeta existe, el secret es de tipo password y los pasos traen los enlaces oficiales
    await p.evaluate(() => APP.ir('perfil')); await p.waitForSelector('#cd-id');
    assert.strictEqual(await p.getAttribute('#cd-sec', 'type'), 'password', 'el secret debe ser password');
    const txt = await p.innerText('[data-out="cdse"]');
    assert.ok(/Imágenes Copernicus \(Sentinel-2 oficial\)/.test(txt) && /dataspace\.copernicus\.eu/.test(await p.innerHTML('[data-out="cdse"]')) && /10 000 solicitudes/.test(txt), 'texto de la tarjeta');
    assert.ok((await p.innerHTML('[data-out="cdse"]')).includes('shapps.dataspace.copernicus.eu/dashboard/#/account/settings'), 'enlace a OAuth clients');
    // 2) Credenciales de prueba por la interfaz (si hay en el entorno): «Guardar y probar conexión»
    let conexion = 'sin credenciales de prueba en el entorno';
    if (process.env.CDSE_ID && process.env.CDSE_SECRET) {
      await p.fill('#cd-id', process.env.CDSE_ID); await p.fill('#cd-sec', process.env.CDSE_SECRET); await p.click('#cd-guardar');
      await p.waitForFunction(() => { const e = document.querySelector('#cd-estado'); return e && !/Probando/.test(e.textContent) && !/^Sin credenciales/.test(e.textContent); }, null, { timeout: 90000 });
      conexion = (await p.innerText('#cd-estado')).trim();
      const guardado = await p.evaluate(() => !!localStorage.getItem('crea_cdse_cred'));
      console.log('Probar conexión →', conexion, '· guardado en el dispositivo:', guardado);
    }
    await p.screenshot({ path: '/tmp/e2e/v243_cuenta.png', fullPage: true });
    // 3) Satélite sin credenciales vigentes: aviso, selector, búsqueda con la copia AWS verificada y columna «Fuente»
    await p.evaluate(() => { Cdse.olvidarCredenciales(); delete APP.P.ndvi.provElegido; APP.P.ndvi.proveedor = 'earth-search'; APP.temp.sat = null; APP.ir('satelite'); });
    await p.waitForSelector('#b-esc');
    assert.ok(await p.$('#aviso-cdse'), 'aviso de conectar la cuenta'); assert.ok((await p.innerText('#aviso-cdse')).includes('Para leer los píxeles directamente desde Copernicus, conecta tu cuenta gratuita'), 'texto del aviso');
    const opts = await p.$$eval('select[data-b="prov"] option, [data-b="prov"] option', o => o.map(x => x.textContent));
    console.log('Opciones de catálogo:', JSON.stringify(opts)); assert.ok(opts.some(x => /Copernicus \(oficial, directo\).*requiere credenciales/.test(x)) && opts.some(x => /Copia AWS verificada/.test(x)) && opts.some(x => /Planetary/.test(x)), 'lista de catálogos');
    await p.evaluate(() => { APP.P.sectores.forEach(s => { }); const T = APP.temp.sat; T.desde = '2026-11-15'; T.hasta = '2026-12-16'; T.nubes = 100; T.prov = 'earth-search'; });
    await p.click('#b-esc');
    await p.waitForFunction(() => document.querySelector('#escenas table') || /No hay imágenes/.test(document.body.innerText), null, { timeout: 120000 });
    const filas = await p.$$eval('#escenas tbody tr', r => r.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    console.log('Escenas:', filas.length, filas.slice(0, 3));
    assert.ok(filas.length > 0 && filas.every(f => /Copia AWS · (verificada|sin verificar)/.test(f)), 'cada escena indica su fuente y verificación');
    await p.screenshot({ path: '/tmp/e2e/v243_satelite.png', fullPage: true });
    // 4) Con credenciales guardadas (falsas: no se envía ninguna solicitud con ellas) Copernicus pasa a ser el predeterminado y la búsqueda usa el catálogo oficial
    await p.evaluate(() => { Cdse.guardarCredenciales('sh-prueba', 'secreto-falso'); delete APP.P.ndvi.provElegido; APP.temp.sat = null; APP.ir('inicio'); APP.ir('satelite'); });
    await p.waitForSelector('#b-esc');
    assert.strictEqual(await p.$('#aviso-cdse'), null, 'sin aviso cuando hay credenciales'); assert.strictEqual(await p.evaluate(() => APP.temp.sat.prov), 'cdse', 'proveedor por defecto');
    await p.evaluate(() => { const T = APP.temp.sat; T.desde = '2026-11-15'; T.hasta = '2026-12-16'; T.nubes = 100; });
    await p.click('#b-esc'); await p.waitForFunction(() => document.querySelector('#escenas table') || /No hay imágenes/.test(document.body.innerText), null, { timeout: 120000 });
    const f2 = await p.$$eval('#escenas tbody tr', r => r.map(x => x.innerText.replace(/\s+/g, ' ').trim())); console.log('Escenas Copernicus:', f2.length, f2.slice(0, 2));
    assert.ok(f2.length > 0 && f2.every(f => /Copernicus \(oficial\)/.test(f)), 'fuente Copernicus (oficial)');
    const titulo = await p.$eval('#escenas tbody tr td[title]', e => e.title); assert.ok(/S2[AB]_MSIL2A_\d{8}T\d{6}_N\d{4}_R\d{3}_T\w{5}_/.test(titulo) && /línea base/.test(titulo), 'el nombre oficial del producto y la línea base están a la vista: ' + titulo);
    await p.evaluate(() => Cdse.olvidarCredenciales());
    // 5) Procedencia en la leyenda del mapa y etiqueta de fechas antiguas
    const leyenda = await p.evaluate(() => Cdse.etiquetaFuente(APP.procDeFecha('1999-01-01'))); assert.strictEqual(leyenda, 'fuente: copia AWS (anterior a v2.43)');
    assert.deepStrictEqual(t.errs, [], 'errores de consola: ' + JSON.stringify(t.errs));
    console.log('e2e v2.43 ok');
  } catch (e) { fallo = e; console.error('FALLO:', e.message); try { await p.screenshot({ path: '/tmp/e2e/v243_fallo.png', fullPage: true }); } catch (x) { } console.error(t.errs); }
  await t.cerrar(); process.exit(fallo ? 1 : 0);
})();
