// v2.8: ETo horaria FAO-56 (motor) y archivos horarios publicados (si existen)
const E = require('../js/engine.js'), assert = require('assert'), fs = require('fs'), path = require('path');
const dia = (f, mod) => Array.from({ length: 24 }, (_, h) => { const s = Math.max(0, Math.sin(Math.PI * (h - 5.5) / 14)); return Object.assign({ fecha: f + 'T' + String(h).padStart(2, '0') + ':00', ta: 14 + 9 * s, hr: 60 - 20 * s, u2: 2 + s, rs: s > 0 ? 1000 * s : 0 }, mod); });
const r = E.etoHoraria(dia('2026-12-07'), -30.6, -71.2, 200, 60), tot = r.reduce((a, b) => a + b, 0);
assert(r.length === 24 && r.every(x => x >= 0 && isFinite(x)));
assert(tot > 4 && tot < 8, 'ETo diaria verano ' + tot);
const mx = r.indexOf(Math.max(...r)); assert(mx >= 11 && mx <= 14, 'máximo al mediodía solar: ' + mx);
assert(r[2] < 0.1, 'de noche casi cero');
assert.strictEqual(E.etoHoraria([{ fecha: '2026-12-07T12:00', ta: 20, hr: null, u2: 1, rs: 500 }], -30, -71, 0, 60)[0], null);
const inv = E.etoHoraria(dia('2026-07-01'), -30.6, -71.2, 200, 60).reduce((a, b) => a + b, 0); assert(inv < tot, 'invierno < verano');
// archivos horarios publicados: formato y recorte a 48 h
const dir = path.join(__dirname, '..', 'data', 'clima', 'hora');
if (fs.existsSync(dir)) fs.readdirSync(dir).filter(f => f.endsWith('.json')).forEach(f => {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  assert(Array.isArray(j.cols) && j.cols[0] === 't' && j.h.length > 0 && j.h.length <= 49, f);
  assert(j.h.every(x => x.length === j.cols.length && /^\d{4}-\d\d-\d\dT\d\d:00$/.test(x[0])), f);
});
console.log('v28 OK');
