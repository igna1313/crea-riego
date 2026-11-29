// La versión debe coincidir en la aplicación, el service worker y version.json (si no, el aviso de actualización falla)
const fs = require('fs'), path = require('path'), raiz = path.join(__dirname, '..');
const app = /A\.VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(raiz, 'js/app.js'), 'utf8'))[1];
const sw = /const VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'))[1];
const vj = JSON.parse(fs.readFileSync(path.join(raiz, 'version.json'), 'utf8')).version;
if (app !== sw || app !== vj) { console.error(`Versiones distintas: app ${app}, sw ${sw}, version.json ${vj}`); process.exit(1); }
// Todo archivo que carga index.html debe estar en la lista del service worker (para funcionar sin conexión)
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), swTxt = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
const faltan = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(f => !swTxt.includes(`'${f}'`));
if (faltan.length) { console.error('Faltan en sw.js: ' + faltan.join(', ')); process.exit(1); }
console.log('versión', app, 'ok · archivos sin conexión ok');
