// Water Budget · build (C4): minifica y agrupa los archivos de la aplicación en /dist, sin cambiar su comportamiento.
//   · JS: cada archivo se minifica por separado (esbuild) y se concatenan en el MISMO orden de index.html → js/app.min.js
//   · Carga diferida por vista: los módulos de CARGA_DIFERIDA salen del paquete inicial y se piden al abrir su vista (ver APP.ir en js/app.js)
//   · CSS: una sola hoja minificada (css/app.min.css) con el orden original
//   · sw.js: la lista de archivos sin conexión apunta a lo generado; todo lo demás se copia igual (vendor, img, data, config.js, manifest…)
// Uso: npm i esbuild && node scripts/build.mjs [carpeta de salida = dist]
import { build, transform } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(raiz, process.argv[2] || 'dist');
// módulo → vista que lo necesita (se cargan solos al entrar a esa vista). Solo módulos que ninguna otra parte usa al iniciar.
const CARGA_DIFERIDA = { admin: ['js/admin.js'], historico: ['js/hist4ui.js'] };
const EXCLUIDOS = new Set(['config.js', 'js/tema.js']); // config.js lo edita el usuario; tema.js debe ejecutarse antes de pintar
const leer = f => readFileSync(join(raiz, f), 'utf8');
const html = leer('index.html');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]).filter(f => !/^https?:/.test(f));
const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]).filter(f => !/^https?:/.test(f));
const diferidos = new Set(Object.values(CARGA_DIFERIDA).flat());
for (const f of diferidos) if (!scripts.includes(f)) throw new Error('Módulo diferido que no está en index.html: ' + f);
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'js'), { recursive: true }); mkdirSync(join(out, 'css'), { recursive: true });
const min = async f => (await transform(leer(f), { minify: true, target: 'es2019', legalComments: 'none', charset: 'utf8' })).code.replace(/\n+$/, '') + ';\n';
const nucleo = scripts.filter(f => !EXCLUIDOS.has(f) && !diferidos.has(f));
let paquete = `window.CREA_LAZY=${JSON.stringify(Object.fromEntries(Object.entries(CARGA_DIFERIDA).map(([v, fs]) => [v, fs.map(f => f.replace(/\.js$/, '.min.js').replace('js/', 'js/d-'))])))};\n`;
for (const f of nucleo) paquete += await min(f);
writeFileSync(join(out, 'js/app.min.js'), paquete);
for (const [v, fs] of Object.entries(CARGA_DIFERIDA)) for (const f of fs) writeFileSync(join(out, f.replace(/\.js$/, '.min.js').replace('js/', 'js/d-')), await min(f));
let hoja = ''; for (const f of css) hoja += (await transform(leer(f), { loader: 'css', minify: true })).code;
writeFileSync(join(out, 'css/app.min.css'), hoja);
// index.html: un solo paquete de scripts y una sola hoja
let h = html; css.forEach((f, i) => { h = h.replace(new RegExp(`\\s*<link rel="stylesheet" href="${f.replace(/[.]/g, '\\.')}">`), i === 0 ? '\n  <link rel="stylesheet" href="css/app.min.css">' : ''); });
nucleo.forEach((f, i) => { h = h.replace(new RegExp(`\\s*<script src="${f.replace(/[.]/g, '\\.')}"></script>`), i === 0 ? '\n  <script src="js/app.min.js"></script>' : ''); });
diferidos.forEach(f => { h = h.replace(`  <script src="${f}"></script>\n`, ''); });
writeFileSync(join(out, 'index.html'), h);
// sw.js: precache de lo generado
let sw = leer('sw.js'); const base = /const BASE = \[([\s\S]*?)\];/.exec(sw)[1];
const lista = [...base.matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => !(/^js\//.test(f) && !EXCLUIDOS.has(f)) && !/^css\//.test(f));
lista.push('js/app.min.js', 'css/app.min.css', ...Object.values(CARGA_DIFERIDA).flat().map(f => f.replace(/\.js$/, '.min.js').replace('js/', 'js/d-')), 'js/tema.js');
sw = sw.replace(/const BASE = \[[\s\S]*?\];/, 'const BASE = [\n  ' + [...new Set(lista)].map(f => `'${f}'`).join(', ') + '\n];');
writeFileSync(join(out, 'sw.js'), sw);
// el resto se copia tal cual
for (const f of readdirSync(raiz)) {
  if (['dist', 'node_modules', 'test', 'scripts', 'servidor', 'plantillas', 'css', 'js', 'index.html', 'sw.js', 'package.json', 'package-lock.json'].includes(f) || f.startsWith('.') || /\.(md|rules|log)$/.test(f) || f === 'firebase.json') continue;
  cpSync(join(raiz, f), join(out, f), { recursive: true });
}
cpSync(join(raiz, 'js/tema.js'), join(out, 'js/tema.js'));
if (existsSync(join(raiz, 'plantillas'))) cpSync(join(raiz, 'plantillas'), join(out, 'plantillas'), { recursive: true });
// comprobación: todo script de index.html está en el precache y existe
const sw2 = readFileSync(join(out, 'sw.js'), 'utf8'), h2 = readFileSync(join(out, 'index.html'), 'utf8');
for (const m of h2.matchAll(/<script src="([^"]+)"/g)) { if (!sw2.includes(`'${m[1]}'`)) throw new Error('Falta en sw.js: ' + m[1]); if (!existsSync(join(out, m[1]))) throw new Error('No existe: ' + m[1]); }
const kb = f => (readFileSync(join(out, f)).length / 1024).toFixed(0) + ' KB';
console.log(`build ok → ${process.argv[2] || 'dist'}: app.min.js ${kb('js/app.min.js')}, app.min.css ${kb('css/app.min.css')}, diferidos ${Object.values(CARGA_DIFERIDA).flat().length}`);
