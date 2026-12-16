#!/usr/bin/env node
// Water Budget · precálculo de índices Sentinel-2 en GitHub Actions (v2.32, C3).
// Para cada finca con «Calcular en la nube (precalcular)» activado busca escenas nuevas, calcula los índices por sector con EL MISMO código
// del navegador (js/geo.js, js/engine.js, js/auto.js) y guarda el resultado en fincas/{id}/precalculo/*. La app lo incorpora al abrir la finca.
// Uso: GOOGLE_APPLICATION_CREDENTIALS=cuenta.json node scripts/precalcular.js <proyecto>   (MAX_ESCENAS=6 por finca y corrida, MAX_FINCAS=40)
'use strict';
const { cargar, precalcularFinca } = require('./precalcular_lib.js');
(async () => {
  const proyecto = process.argv[2];
  if (!proyecto) { console.error('Uso: node scripts/precalcular.js <proyecto>'); process.exit(2); }
  const admin = require('firebase-admin'); admin.initializeApp({ projectId: proyecto }); const db = admin.firestore();
  const L = cargar(), hoy = new Date().toISOString().slice(0, 10), maxE = +process.env.MAX_ESCENAS || 6, maxF = +process.env.MAX_FINCAS || 40;
  let fincas = 0, escenas = 0, errores = 0;
  for (const f of (await db.collection('fincas').get()).docs) {
    if (fincas >= maxF) break;
    const x = f.data(); if (x.borrando) continue;
    try {
      let texto = ''; for (let i = 0; i < (x.partes || 1); i++) { const p = await f.ref.collection('partes').doc(String(i)).get(); if (p.exists) texto += p.data().d; }
      let P; try { P = JSON.parse(texto); } catch (e) { continue; }
      if (!P || !P.ndvi || !P.ndvi.auto || !P.ndvi.auto.precalcular) continue;
      fincas++;
      const col = f.ref.collection('precalculo'), existentes = await col.listDocuments(), ya = new Set(), au = P.ndvi.auto, rev = au.revisadas || {};
      // limpieza: resultados ya incorporados por la app (escena revisada) o de más de 45 días
      const lim = Date.now() - 45 * 864e5;
      for (const d of existentes) { const m = /^(.+)\.([0-9a-f]{16})\.(\d+)$/.exec(d.id); if (!m) continue; ya.add(m[1]); }
      const h = L.Almacen.hash;
      const nuevos = await precalcularFinca(L, P, hoy, { max: maxE, omitir: [...ya] });
      for (const r of nuevos) {
        const enc = await L.Almacen.codificar(r.json), hh = h(r.json), id = L.Almacen.idSeguro(r.id), b = db.batch();
        enc.trozos.forEach((d, i) => b.set(col.doc(L.Almacen.idDoc(id, hh, i)), { i, n: enc.trozos.length, z: enc.z, h: hh, d }));
        await b.commit(); escenas++; console.log(`${f.id}: ${r.fecha} ${r.estado}`);
      }
      // las escenas de este lote que la app ya marcó como revisadas se borran (la app también las borra al usarlas)
      for (const d of existentes) { const m = /^(.+)\.([0-9a-f]{16})\.(\d+)$/.exec(d.id); if (!m) continue; const sid = Object.keys(rev).find(k => L.Almacen.idSeguro(k) === m[1]); if (sid && rev[sid] === 'ok' || (f.updateTime && f.updateTime.toMillis() < lim && !sid)) await d.delete().catch(() => { }); }
    } catch (e) { errores++; console.error(`${f.id}: ${e.message}`); }
  }
  console.log(`Precálculo: ${fincas} fincas con la opción activa, ${escenas} escenas nuevas, ${errores} errores`);
})().catch(e => { console.error('Error:', e.message); process.exit(1); });
