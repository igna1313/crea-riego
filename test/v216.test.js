// v2.16: frío invernal (horas frío / Utah), brotación unificada y fases por variedad; muestreo en la zona de mayor área (migración de conjuntos antiguos)
const assert = require('assert'), fs = require('fs'), path = require('path'), E = require('../js/engine.js'), S = require('../js/state.js');
const leer = cod => { const j = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/clima', cod + '.json'), 'utf8')); return j.dias.map(f => { const d = { fecha: f[0] }; j.columnas.forEach((k, i) => { if (i && f[i] != null) d[k] = f[i]; }); return d; }); };
const proyecto = (dias, inicio, vars, extra) => { const P = S.proyectoVacio(); P.finca.inicio = inicio; P.finca.fin = (+inicio.slice(0, 4) + 1) + '-07-31'; P.finca.lat = -30.7; P.finca.elev = 500; P.clima = { fuente: 't', dias };
  P.sectores = vars.map((v, i) => Object.assign(S.sectorNuevo({ nombre: 'S' + i, variedad: v, areaHa: 2 + i }), {})); if (extra) extra(P); return S.paraMotor(P); };
const clima = P => E.serieTemporada(P.clima.dias, P.finca.inicio, P.finca.fin, P.finca.lat, P.finca.elev, [], P.demanda.gdd);

// 1) acumulado de frío: horas frío suma; Utah con piso en 0
{ const dias = [{ fecha: '2026-05-01', hf7: 5, utah: -3 }, { fecha: '2026-05-02', hf7: 10, utah: 4 }, { fecha: '2026-05-03', hf7: 0, utah: -9 }, { fecha: '2026-05-04', hf7: 8, utah: 6 }];
  const a = E.frioAcumulado(dias, 2026, { ini: '05-01', fin: '05-06' });
  assert.deepStrictEqual(a.filas.map(x => x.hfAc), [5, 15, 15, 23, 23, 23]); assert.deepStrictEqual(a.filas.map(x => x.utahAc), [0, 4, 0, 6, 6, 6]); assert.strictEqual(a.faltan, 2, 'la cola sin dato no se inventa'); assert.strictEqual(a.estimados, 0);
  const b = E.frioAcumulado(dias.filter(d => d.fecha !== '2026-05-03'), 2026, { ini: '05-01', fin: '05-04' }); assert.deepStrictEqual(b.filas.map(x => x.hf), [5, 10, 9, 8]); assert.strictEqual(b.filas[2].estimado, true); assert.strictEqual(b.faltan, 0);
  const c = E.frioAcumulado([dias[3]], 2026, { ini: '05-01', fin: '05-04' }); assert.strictEqual(c.faltan, 3, 'sin dato al inicio no se inventa'); }

// 2) con datos reales de El Palqui y Ovalle 2026: la brotación por frío es coherente con el requerimiento de cada variedad
const tabla = [];
['INIA66', 'TLH'].forEach(cod => {
  const dias = leer(cod), P = proyecto(dias, '2026-08-01', ['Chardonnay', 'Merlot', 'Cabernet Sauvignon', 'Malbec']), cl = clima(P), F = E.fenologiaPorVariedad(P, cl);
  assert.strictEqual(F.Chardonnay.metodo, 'frio', F.Chardonnay.nota);
  ['Chardonnay', 'Merlot', 'Cabernet Sauvignon', 'Malbec'].forEach(v => { const x = F[v];
    if (x.metodo === 'frio') { assert(x.frioInsuf || (x.frioCumplido >= '2026-05-01' && x.frioCumplido <= '2026-08-31' && x.fecha > x.frioCumplido), 'brotación después del frío'); assert(x.fecha >= '2026-06-01' && x.fecha <= '2026-10-31', cod + v + x.fecha); }
    else assert.fail(v + ': ' + x.nota);
    if (x.frioInsuf) { assert(/no alcanza el requerimiento|brotación dispareja probable/.test(x.nota) && x.fecha > '2026-08-31', x.nota); } // invierno suave: el frío del año no cumple el requerimiento → dormancia liberada al cierre del período, se dice
    FASES(x); tabla.push([cod, v, x.req, x.frioCumplido || 'no alcanza', x.fecha, x.metodo, x.fases['Floración'], x.fases['Cuaje'], x.fases['Envero'], x.fases['Madurez']]); });
  const solo = ['Chardonnay', 'Merlot', 'Cabernet Sauvignon'].filter(v => F[v].metodo === 'frio').map(v => F[v].fecha); assert.deepStrictEqual(solo, solo.slice().sort(), 'más requerimiento de frío → brotación igual o más tarde');
  // utah con requerimiento propio
  const Pu = proyecto(dias, '2026-08-01', ['Chardonnay'], q => { q.demanda.frio.metodo = 'utah'; q.demanda.frio.req.utah.Chardonnay = 150; }), Fu = E.fenologiaPorVariedad(Pu, clima(Pu));
  assert.strictEqual(Fu.Chardonnay.metodo, 'frio'); assert.strictEqual(Fu.Chardonnay.criterio, 'utah'); assert(Fu.Chardonnay.frioAcum >= 150);
  // Utah sin requerimiento: usa horas frío y lo dice
  const Pn = proyecto(dias, '2026-08-01', ['Chardonnay'], q => { q.demanda.frio.metodo = 'utah'; }), Fn = E.fenologiaPorVariedad(Pn, clima(Pn));
  assert.strictEqual(Fn.Chardonnay.criterio, 'hf7'); assert(/Utah/.test(Fn.Chardonnay.nota));
});
function FASES(x) { const f = x.fases; assert(f['Brotación'] === x.fecha && f['Brotación'] < f['Floración'] && f['Floración'] < f['Cuaje'] && f['Cuaje'] < f['Envero'], JSON.stringify(f)); }

// 3) prioridad de la fecha observada: manda sobre frío y GDD, y todas las vistas (etapas del motor) la usan
{ const P = proyecto(leer('TLH'), '2026-08-01', ['Chardonnay', 'Pinot Noir'], q => { q.demanda.fenologia.Chardonnay = { brotObs: '2026-09-10' }; }), cl = clima(P), F = E.fenologiaPorVariedad(P, cl);
  assert.strictEqual(F.Chardonnay.metodo, 'manual'); assert.strictEqual(F.Chardonnay.fecha, '2026-09-10'); assert.strictEqual(F['Pinot Noir'].metodo, 'frio');
  const D = E.demanda(P, cl, 'completo'), s0 = D.sectores.find(s => s.variedad === 'Chardonnay');
  assert.strictEqual(s0.dias.find(d => d.etapaFeno !== 'Dormancia').fecha, '2026-09-10'); assert(s0.dias.filter(d => d.fecha < '2026-09-10').every(d => d.etapaFeno === 'Dormancia'));
  const gb = s0.dias.find(d => d.fecha === '2026-09-10').gddBrot; assert(gb > 0 && gb < 15, 'GDD desde brotación parte en el día de brotación: ' + gb);
  const R = E.calcular(P); assert(R.feno.Chardonnay.fecha === '2026-09-10' && R.dem.sectores[0].feno.fecha === R.feno[R.dem.sectores[0].variedad].fecha, 'una sola fecha para todas las vistas'); }

// 4) sin datos de frío (clima propio / sintético): método anterior, 80 GDD desde el inicio, y lo dice; resultado idéntico al motor anterior
{ const dias = []; for (let k = 0; k < 400; k++) { const f = E.addDays('2026-01-01', k); dias.push({ fecha: f, tmin: 4 + 10 * Math.sin((k - 100) / 58), tmax: 16 + 12 * Math.sin((k - 100) / 58), eto: 3 }); }
  const P = proyecto(dias, '2026-08-01', ['Malbec'], q => { q.demanda.frio = Object.assign({}, q.demanda.frio, { ventana: { ini: '01-01', fin: '12-31' } }); }), cl = clima(P), F = E.fenologiaPorVariedad(P, cl); // sin la ventana regional de v2.17.1, para comparar con el motor anterior
  assert.strictEqual(F.Malbec.metodo, 'gdd80'); assert(/80 GDD/.test(F.Malbec.nota) && /datos de/.test(F.Malbec.nota), F.Malbec.nota);
  let acc = 0; const legacy = cl.find(d => (acc += d.gdd) >= 80).fecha; assert.strictEqual(F.Malbec.fecha, legacy);
  const D = E.demanda(P, cl, 'completo'), dias2 = D.sectores[0].dias; let a2 = 0;
  dias2.forEach(d => { a2 += cl.find(c => c.fecha === d.fecha).gdd; assert.strictEqual(d.etapaFeno, E.fenologiaDia(d.fecha, a2, {}, P.demanda), d.fecha); assert(Math.abs(d.gddBrot - Math.max(0, a2 - 80)) < 1e-9); });
  // desactivar el frío con datos de frío presentes también usa el método anterior
  const P2 = proyecto(leer('INIA66'), '2026-08-01', ['Malbec'], q => { q.demanda.frio.usar = false; }); assert.strictEqual(E.fenologiaPorVariedad(P2, clima(P2)).Malbec.metodo, 'gdd80'); }

// 5) temporada futura: el frío de ese año aún no ocurrió → método anterior con explicación
{ const P = proyecto(leer('INIA66'), '2027-08-01', ['Malbec']), x = E.fenologiaPorVariedad(P, clima(P)).Malbec; assert.strictEqual(x.metodo, 'gdd80'); assert(/No hay datos de horas frío/.test(x.nota), x.nota); }

// 6) migración de conjuntos de muestreo: el estado conserva gen/usr
{ const P = S.proyectoVacio(); P.muestreo = { a1: [{ id: 'x', puntos: [{ lat: -30, lon: -71 }], modo: 'total' }, { id: 'y', puntos: [{ lat: -30, lon: -71 }], modo: 'mayor' }, { id: 'z', puntos: [{ lat: -30, lon: -71 }], modo: 'total', gen: 216, usr: true }] };
  const V = S.validarProyecto(JSON.parse(JSON.stringify(P))); const m = V.muestreo.a1; assert.strictEqual(m[0].gen, 0); assert.strictEqual(m[0].usr, false); assert.strictEqual(m[2].gen, 216); assert.strictEqual(m[2].usr, true); }

console.log('El Palqui y Ovalle 2026: variedad · req h · frío cumplido · brotación · floración · cuaje · envero · madurez'); tabla.forEach(r => console.log(r.join(' · ')));
console.log('v216.test.js ok');
