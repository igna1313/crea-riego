// Mide bytes iniciales y tiempos con red 3G lenta simulada. Uso: node medir_carga.js <url> <etiqueta>
const { chromium } = require('playwright');
(async()=>{
 const url=process.argv[2], et=process.argv[3]||'';
 const b=await chromium.launch(); const res=[];
 for (let i=0;i<3;i++){
  const ctx=await b.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'}); const p=await ctx.newPage();
  await ctx.route(/fonts\.g|arcgisonline|openstreetmap|open-meteo|nominatim|gstatic|earth-search/, r=>r.abort());
  const cdp=await ctx.newCDPSession(p); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:400,downloadThroughput:400*1024/8*1.0,uploadThroughput:400*1024/8});  // "Slow 3G" de Chrome: 400 kbps, 400 ms
  let bytes=0,n=0,js=0; cdp.on('Network.loadingFinished',e=>{bytes+=e.encodedDataLength;n++;});
  cdp.on('Network.responseReceived',e=>{});
  const t0=Date.now(); await p.goto(url,{waitUntil:'commit'});
  await p.waitForSelector('#lg-nombre, #lg-local, #btn-demo, #hdr-finca',{timeout:240000}); const tLogin=Date.now()-t0; const bLogin=bytes,nLogin=n;
  if (await p.$('#lg-local')) { await p.click('#lg-local'); await p.fill('#lg2-n','Medición'); await p.click('.modal-bg button.primary'); }
  else if (await p.$('#lg-nombre')) { await p.fill('#lg-nombre','Medición'); await p.click('#lg-localform button'); }
  await p.waitForSelector('#hdr-finca',{timeout:240000}); const tApp=Date.now()-t0;
  await p.waitForSelector('#btn-demo',{timeout:60000});
  res.push({tLogin,tApp,bLogin,nLogin,bytes,n}); await ctx.close();
 }
 await b.close(); const med=k=>res.map(r=>r[k]).sort((a,b)=>a-b)[1];
 console.log(JSON.stringify({et,tLogin_s:+(med('tLogin')/1000).toFixed(1),tApp_s:+(med('tApp')/1000).toFixed(1),KB_hasta_login:Math.round(med('bLogin')/1024),KB_hasta_app:Math.round(med('bytes')/1024),peticiones_hasta_app:med('n')}));
})();
