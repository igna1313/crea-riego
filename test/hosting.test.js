// S3 (v2.28): firebase.json → hosting con cabeceras de seguridad. La CSP de las cabeceras debe equivaler a la meta de index.html (más frame-ancestors 'none').
const assert = require('assert'), fs = require('fs'), path = require('path'), raiz = path.join(__dirname, '..');
const fj = JSON.parse(fs.readFileSync(path.join(raiz, 'firebase.json'), 'utf8')), html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
assert(fj.firestore && fj.emulators, 'se conservan firestore y emulators'); assert(fj.hosting && fj.hosting.public === '.', 'hosting.public');
['test/**', 'servidor/**', 'scripts/**', '**/node_modules/**', '.github/**'].forEach(i => assert(fj.hosting.ignore.includes(i), 'ignora ' + i));
const H = src => Object.fromEntries((fj.hosting.headers.find(h => h.source === src) || { headers: [] }).headers.map(x => [x.key, x.value]));
const g = H('**');
const dirs = t => Object.fromEntries(t.split(';').map(x => x.trim()).filter(Boolean).map(x => { const [k, ...v] = x.split(/\s+/); return [k, v.sort().join(' ')]; }));
const meta = dirs(/Content-Security-Policy" content="([^"]+)"/.exec(html)[1]), hd = dirs(g['Content-Security-Policy']);
assert.strictEqual(hd['frame-ancestors'], "'none'"); delete hd['frame-ancestors'];
assert.deepStrictEqual(hd, meta, 'la CSP de la cabecera equivale a la meta');
assert.strictEqual(g['X-Frame-Options'], 'DENY'); assert.strictEqual(g['X-Content-Type-Options'], 'nosniff');
assert.strictEqual(g['Referrer-Policy'], 'strict-origin-when-cross-origin');
assert(/geolocation=\(self\)/.test(g['Permissions-Policy']) && /camera=\(self\)/.test(g['Permissions-Policy']));
assert(/max-age=\d{7,}/.test(g['Strict-Transport-Security']));
assert(/no-store|no-cache/.test(H('/sw.js')['Cache-Control']) && /no-store|no-cache/.test(H('/version.json')['Cache-Control']), 'sw.js y version.json sin caché');
console.log('hosting ok');
