// Servidor estático con gzip (como GitHub Pages / Firebase Hosting) para medir: node serve.js <carpeta> <puerto>
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const root=path.resolve(process.argv[2]),port=+process.argv[3];
const T={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u.endsWith('/'))u+='index.html';const f=path.join(root,u);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('no');}
 const ext=path.extname(f),b=fs.readFileSync(f),h={'Content-Type':T[ext]||'application/octet-stream','Cache-Control':'no-cache'};
 if(/\.(js|css|html|json|svg|webmanifest)$/.test(ext)&&/gzip/.test(q.headers['accept-encoding']||'')){const z=zlib.gzipSync(b,{level:6});h['Content-Encoding']='gzip';r.writeHead(200,h);return r.end(z);}
 r.writeHead(200,h);r.end(b);}).listen(port,'127.0.0.1');
