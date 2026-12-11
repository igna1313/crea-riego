// v2.14: un día real con ETo pero sin temperaturas no pierde su GDD (usa el promedio histórico del día)
const assert = require('assert'), E = require('../js/engine.js');
const dias = []; for (let k = 0; k < 20; k++) { const f = '2026-08-' + String(k + 1).padStart(2, '0'); dias.push({ fecha: f, tmin: 5, tmax: 25, eto: 2, pp: 0 }); }
dias[9] = { fecha: '2026-08-10', tmin: null, tmax: null, eto: 2, pp: 0 };
const s = E.serieTemporada(dias, '2026-08-01', '2026-08-20', -30.7, 300, [], { metodo: 'promedio', tb: 10, tsup: 30 });
assert(s.every(d => isFinite(d.gdd)), 'sin NaN en GDD'); assert.strictEqual(s[0].gdd, 5); assert(Math.abs(s[9].gdd - 5) < 1e-9, 'día sin temperatura: GDD histórico');
console.log('v214.test.js ok');
