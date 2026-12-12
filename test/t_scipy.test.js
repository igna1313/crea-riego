// P16 (v2.22): verifica que la t pareada, el p y el d de Cohen de la plataforma (JS) coinciden con scipy.stats.ttest_rel.
// Genera los pares semanales (Hist4.pares) de las 3 temporadas sintéticas y los pasa a Python/scipy. Se omite si no hay python3 con scipy.
const assert = require('assert'), fs = require('fs'), { spawnSync } = require('child_process'), os = require('os'), path = require('path');
const E = require('../js/engine.js'), S = require('../js/state.js'), H4 = require('../js/hist4.js');
// 1) pruebas básicas con un caso conocido (a mano): d = {1,2,3,4,5} → media 3, DE 1,5811; t = 3/(1,5811/√5) = 4,2426; gl 4; p = 0,01324
const a = [2, 4, 6, 8, 10], b = [1, 2, 3, 4, 5]; const r = E.tPareada(a, b);
assert(Math.abs(r.t - 4.242641) < 1e-5 && r.gl === 4 && Math.abs(r.p - 0.013243) < 1e-5 && Math.abs(r.d - 1.897367) < 1e-5, JSON.stringify(r));
// 2) 3 temporadas sintéticas
const P = S.demo(); P.hist4 = { regs: H4.sintetico(P).map(x => Object.assign({ id: Math.random().toString(36).slice(2, 8) }, x)), cfg: { metodo: 'tabla', ref: 'completo', propuesta: 'plataforma' } };
const temps = H4.temporadasConDatos(P, P.hist4.regs).map(y => H4.correrTemporada(P, y, { metodo: 'tabla', ref: 'completo', propuesta: 'plataforma' }));
const est = H4.estadistica(temps), pares = H4.pares(temps);
const casos = [];
est.porSector.forEach(s => casos.push({ sector: s.nombre, js: s.t }));
casos.push({ sector: 'Finca', js: est.finca.t });
casos.push({ sector: '__todos', js: est.sectoresSemanas.t });
const filas = pares.filter(x => x.sector !== 'Finca');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tscipy-')); const csv = path.join(dir, 'pares.csv'); fs.writeFileSync(csv, H4.paresCSV(temps));
fs.writeFileSync(path.join(dir, 'js.json'), JSON.stringify(casos));
const py = `
import json,sys,csv,math
try:
    import numpy as np; from scipy import stats
except Exception as e:
    print('SIN_SCIPY'); sys.exit(0)
js=json.load(open(sys.argv[2])); rows=list(csv.DictReader(open(sys.argv[1],encoding='utf-8')))
def prueba(sel):
    a=np.array([float(r['deficit_historico_mm']) for r in rows if sel(r)]); b=np.array([float(r['deficit_propuesto_mm']) for r in rows if sel(r)])
    r=stats.ttest_rel(a,b); d=a-b; return len(a),float(r.statistic),float(r.pvalue),float(d.mean()/d.std(ddof=1))
peor=0
for c in js:
    sel=(lambda r: r['sector']!='Finca') if c['sector']=='__todos' else (lambda r,s=c['sector']: r['sector']==s)
    n,t,p,d=prueba(sel); j=c['js']
    dt=abs(t-j['t']); dp=abs(p-j['p']); dd=abs(d-j['d'])
    print('%-14s n=%3d  scipy t=%9.5f p=%.6g d=%.4f | JS t=%9.5f p=%.6g d=%.4f | |dt|=%.1e |dp|=%.1e |dd|=%.1e'%(c['sector'],n,t,p,d,j['t'],j['p'],j['d'],dt,dp,dd))
    peor=max(peor,dt,dp,dd)
print('MAX_DIF %.3e'%peor)
`;
fs.writeFileSync(path.join(dir, 'v.py'), py);
const res = spawnSync('python3', ['-I', path.join(dir, 'v.py'), csv, path.join(dir, 'js.json')], { encoding: 'utf8' });
if (res.status !== 0 || /SIN_SCIPY/.test(res.stdout)) { console.log('scipy no disponible: se omite la comparación (' + (res.stderr || '').slice(0, 100) + ')'); }
else { console.log(res.stdout.trim()); const m = res.stdout.match(/MAX_DIF ([\d.e+-]+)/); assert(m && +m[1] < 1e-6, 'JS y scipy difieren: ' + (m && m[1])); }
console.log('t_scipy.test OK · pares:', pares.length);
