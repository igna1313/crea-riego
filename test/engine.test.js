const E = require('../js/engine.js'), S = require('../js/state.js');
const assert = require('assert');
// FAO-56 ejemplo 18 (Bruselas 6 jul): Tmax 21.5 Tmin 12.3 RH ~ (ea=1.409 → RHmean ≈ 70%?) u2 2.078 Rs 22.07 lat 50.8 z 100 → ETo 3.9
const eto = E.etoPM({tmax:21.5,tmin:12.3,hr:null,u2:2.078,rs:22.07}, 50.8, 100, 187);
console.log('ETo FAO ej.18 (esperado ~3.9 con ea de Tmin):', eto.toFixed(2));
console.log('Ra lat -20 sep 3 (FAO ej.8 esperado 32.2):', E.Ra(-20, 246).toFixed(1));
console.log('Valiantzas T25 RH50 Rs25 Ra40:', E.evapValiantzas(25,50,25,40).toFixed(2));
// kmeans + silhouette
const X=[]; for(let i=0;i<100;i++) X.push([0.4+Math.random()*0.03]); for(let i=0;i<60;i++) X.push([0.7+Math.random()*0.03]);
const c = E.clusterAuto(X,{kMax:5}); console.log('k elegido', c.k, 'sil', c.silScores.map(s=>s.k+':'+s.s.toFixed(2)).join(' '), 'dominante', c.dominante, c.clusters.map(x=>x.n+'px '+x.media.toFixed(2)));
assert.equal(c.k,2); assert.equal(c.clusters[c.dominante].n,100);
// proyecto demo
const P = S.demo(); const Q = S.paraMotor(P);
// procesar sonda
const son = P.sondas[0]; const pr = E.procesarSonda(son.lecturas); 
const clim = new Map(P.clima.dias.map(d=>[d.fecha,E.completarDia(d,P.finca.lat,P.finca.elev)]));
const fi = E.factorIrrigacion(pr.dias, clim); console.log('lineas', pr.lineas, 'FI mensual', fi.mensual);
Q.sectores[8].fiMensual = fi.mensual;
const t0=Date.now(); const R = E.calcular(Q); console.log('calc ms', Date.now()-t0);
console.log('semanas', R.semanas.length, 'demanda total m3', Math.round(R.dem.total), 'canal', Math.round(R.sim.canal), 'cobertura', R.sim.cobertura.toFixed(2));
['completo','rdc','rds'].forEach(k=>console.log(k, Math.round(R.estrategias[k].dem.total), 'cob', R.estrategias[k].sim.cobertura.toFixed(3)));
console.log('optim x', R.optim.x.toFixed(3), R.optim.factores.map(f=>f.toFixed(2)).join(','), 'deficit opt', Math.round(R.optim.sim.deficit));
R.dem.sectores.forEach(s=>console.log(s.nombre, s.variedad, s.area.toFixed(2), Math.round(s.totalMm)+' mm', 'kc pico', Math.max(...s.semanas.map(w=>w.kc)).toFixed(2), s.semanas[18].kcFuente));
const p=R.prog[0]; console.log('pp', p.pp.toFixed(2), 'sem 18', JSON.stringify(p.semanas[18]));
console.log(R.recomendaciones.map(r=>r.tipo+': '+r.titulo).join('\n'));
const z=E.zonasSectores(Q.sectores.map(s=>({id:s.id,variedad:s.variedad,ndviDom:P.ndvi.porSector[s.id].serie[3].ndviDom,cemMedia:20+Math.random()*20})));
console.log('zonas', z.k, z.criterios, z.asignacion.map(a=>a.zona).join(''));
console.log('ttest', E.tPareada([5,6,7,8,9,10],[4,5,5,6,8,7]));
console.log(E.parseFecha('15/01/2026 13:30'), E.iso(E.parseFecha('15/01/2026 13:30')), E.iso(E.parseFecha(46037)), E.num('1.234,5'), E.num('3,2'));

// ---- Índices espectrales Sentinel-2 ----
{
  const b = { B02: 0.04, B03: 0.07, B04: 0.05, B05: 0.11, B07: 0.30, B08: 0.35, B8A: 0.36, B11: 0.22 };
  const r = E.calcIndices(b);
  const cerca = (a, x, t = 1e-9) => Math.abs(a - x) < t;
  if (!cerca(r.ndvi, 0.75) || !cerca(r.evi, 0.75 / 1.35) || !cerca(r.savi, 0.5) || !cerca(r.msavi, 0.5) || !cerca(r.ndmi, 0.14 / 0.58) || !cerca(r.ndwi, -r.gndvi)) throw new Error('índices espectrales incorrectos ' + JSON.stringify(r));
  if (!isNaN(E.calcIndices(Object.assign({}, b, { B02: -0.01 }), ['evi']).evi)) throw new Error('EVI debe ser NaN con azul negativo');
  const st = E.statsIndice([0.1, 0.2, 0.3, 0.4, NaN]);
  if (st.n !== 4 || !cerca(st.media, 0.25) || !cerca(st.p10, 0.13)) throw new Error('estadística de índice incorrecta');
  console.log('índices', Object.keys(r).length, 'ok');
}

// ---- Interpolación IDW de CEM ----
{
  const pts = []; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) pts.push({ x, y, v: x < 50 ? 10 : 30 });
  const r = E.interpolarIDW(pts, [[0, 0], [5, 5], [95, 95], [1000, 1000]]);
  if (r[0] !== 10 || !(Math.abs(r[1] - 10) < 1e-9) || !(Math.abs(r[2] - 30) < 1e-9) || !isNaN(r[3])) throw new Error('IDW incorrecto ' + r);
  const mid = E.interpolarIDW(pts, [[50, 50]])[0]; if (mid !== 30) throw new Error('IDW en punto exacto');
  const m2 = E.interpolarIDW(pts, [[45, 52]])[0]; if (!(m2 > 10 && m2 < 30)) throw new Error('IDW intermedio ' + m2);
  console.log('idw ok', r.map(v => isNaN(v) ? 'NaN' : v.toFixed(1)).join(' '), m2.toFixed(1));
}
