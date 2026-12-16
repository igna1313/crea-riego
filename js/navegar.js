/* Water Budget · «Ir al punto» (v2.9): navegación a pie hacia un punto de muestreo en terreno.
 * Pantalla completa con mapa, ubicación del usuario (watchPosition de alta precisión: punto azul y círculo de precisión),
 * el pin de destino, una flecha hacia el punto (con brújula del teléfono si existe), la distancia y «Llegaste».
 * Funciones puras (rumbo, distancia, llegada) expuestas en window.Nav para pruebas. */
(function (root) {
  'use strict';
  const A = root.APP, Geo = root.Geo, { $, esc, n0, toast, ico } = A;
  const R = 6371008.8, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  /** Distancia en metros (haversine) */
  function distancia(a, b) { const f1 = rad(a.lat), f2 = rad(b.lat), df = f2 - f1, dl = rad(b.lon - a.lon), h = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); }
  /** Rumbo inicial (0–360°, desde el norte hacia el este) de a hacia b */
  function rumbo(a, b) { const f1 = rad(a.lat), f2 = rad(b.lat), dl = rad(b.lon - a.lon); return (deg(Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl))) + 360) % 360; }
  /** Radio de llegada: el mayor entre 5 m y la precisión del GPS */
  const umbral = prec => Math.max(5, prec || 0);
  const llego = (d, prec) => d < umbral(prec);
  const fmtD = d => d >= 1000 ? n0(d / 1000, 2) + ' km' : n0(d, 0) + ' m';
  const gmaps = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
  root.Nav = { distancia, rumbo, umbral, llego, gmaps };

  let N = null;
  function cerrar() {
    if (!N) return; const n = N; N = null;
    if (n.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(n.watch);
    ['deviceorientationabsolute', 'deviceorientation'].forEach(t => root.removeEventListener(t, n.onOri, true));
    document.removeEventListener('keydown', n.tecla);
    try { n.mapa && n.mapa.remove(); } catch (e) { /* mapa ya liberado */ }
    n.bg.remove();
  }
  A.cerrarNav = cerrar;

  /** Abre la navegación hacia el punto n del conjunto `setId` del sector `sid` */
  A.irAlPunto = async function (sid, setId, n) {
    const s = A.P.sectores.find(x => x.id === sid), set = A.muestreoSets(sid).find(x => x.id === setId); if (!s || !set || !set.puntos.length) return;
    if (N) cerrar();
    const pts = set.puntos, idx0 = Math.max(0, pts.findIndex(p => p.n === n));
    const bg = document.createElement('div'); bg.className = 'nav-bg'; bg.id = 'nav-bg';
    bg.innerHTML = `<div class="nav" role="dialog" aria-label="Ir al punto">
      <div class="nav-h"><div class="grow"><b id="nav-tit"></b><small class="muted" id="nav-sub"></small></div><button class="icon-btn" data-nav="x" title="Cerrar" aria-label="Cerrar">${ico('x')}</button></div>
      <div class="nav-mapa" id="nav-mapa"></div>
      <div class="nav-pan">
        <div class="nav-brujula"><svg id="nav-flecha" viewBox="-50 -50 100 100" width="104" height="104" aria-label="Flecha hacia el punto"><circle r="46" fill="#F1F7F4" stroke="#CFE0D8" stroke-width="2"/><text y="-33" text-anchor="middle" font-size="11" font-weight="700" fill="#6B8479">N</text><path d="M0 -30 L20 14 L0 6 L-20 14 Z" fill="#1D3B33" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>
          <div class="nav-dist"><span id="nav-d">–</span><small id="nav-est" class="muted"></small></div></div>
        <div id="nav-llego" class="nav-llego" hidden>¡Llegaste al punto!</div>
        <div id="nav-msg" class="aviso agua small"></div>
        <div class="row wrap nav-bt"><button class="btn" data-nav="ant">‹ Anterior</button><button class="btn primary" data-nav="sig">Siguiente ›</button></div>
        <div class="row wrap nav-bt"><button class="btn sm" data-nav="br" hidden>Activar brújula</button><a class="btn sm" id="nav-gm" target="_blank" rel="noopener">Abrir en Google Maps</a><button class="btn sm" data-nav="gps" hidden>Reintentar GPS</button></div>
      </div></div>`;
    document.body.appendChild(bg);
    N = { bg, sid, set, pts, idx: idx0, pos: null, head: null, headSrc: null, tecla: e => { if (e.key === 'Escape') cerrar(); } };
    const n_ = N, q = sel => bg.querySelector(sel), msg = (t, cls) => { const m = q('#nav-msg'); m.className = 'aviso small ' + (cls || 'agua'); m.innerHTML = t; m.hidden = !t; };
    document.addEventListener('keydown', N.tecla);
    bg.addEventListener('click', e => {
      const b = e.target.closest('[data-nav]'); if (!b || N !== n_) return; const a = b.dataset.nav;
      if (a === 'x') cerrar(); else if (a === 'ant') { N.idx = (N.idx - 1 + pts.length) % pts.length; destino(true); } else if (a === 'sig') { N.idx = (N.idx + 1) % pts.length; destino(true); }
      else if (a === 'br') pedirBrujula(); else if (a === 'gps') iniciarGPS();
    });
    const colorP = p => (set.colores && set.colores[p.zona]) || (A.colorCluster ? A.colorCluster(p.zona, Math.max(2, set.k || 2)) : '#c0392b');
    const L = () => root.L;

    /* ---------- Mapa ---------- */
    try {
      await Geo.ensureLeaflet(); if (N !== n_) return;
      const g = Geo.bboxGeoms([s.geom]), m = L().map(q('#nav-mapa'), { zoomControl: true, attributionControl: false, maxZoom: 20 }); N.mapa = m;
      L().tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, crossOrigin: 'anonymous' }).addTo(m);
      m.fitBounds([[g[1], g[0]], [g[3], g[2]]], { padding: [10, 10], animate: false });
      L().geoJSON({ type: 'Feature', geometry: s.geom }, { style: { color: '#FFD166', weight: 2.5, fill: false }, interactive: false }).addTo(m);
      N.capaP = L().layerGroup().addTo(m);
      setTimeout(() => N && N.mapa && N.mapa.invalidateSize(), 120);
    } catch (e) { console.error(e); q('#nav-mapa').innerHTML = '<div class="map-load error">No se pudo cargar el mapa; la flecha y la distancia siguen funcionando.</div>'; }

    function pintarPines() {
      if (!N || !N.capaP) return; N.capaP.clearLayers();
      pts.forEach((p, i) => { const sel = i === N.idx; L().marker([p.lat, p.lon], { icon: A.pinIcon(p.n, colorP(p)), opacity: sel ? 1 : 0.55, zIndexOffset: sel ? 1000 : 0, interactive: false }).addTo(N.capaP); });
      if (N.pos) { const ll = [N.pos.lat, N.pos.lon]; L().circle(ll, { radius: Math.max(N.pos.prec || 5, 3), color: '#2F6FEB', weight: 1, fillColor: '#2F6FEB', fillOpacity: 0.15, interactive: false }).addTo(N.capaP); L().circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2F6FEB', fillOpacity: 1, interactive: false }).addTo(N.capaP); }
    }
    function encuadrar() {
      if (!N || !N.mapa) return; const p = pts[N.idx], b = [[p.lat, p.lon]]; if (N.pos) b.push([N.pos.lat, N.pos.lon]);
      try { if (b.length > 1) N.mapa.fitBounds(b, { padding: [50, 50], maxZoom: 19, animate: false }); else N.mapa.setView(b[0], Math.max(N.mapa.getZoom(), 18), { animate: false }); } catch (e) { /* mapa sin tamaño aún */ }
    }
    function destino(enc) {
      const p = pts[N.idx]; q('#nav-tit').textContent = `${s.nombre} · punto ${p.n}`; q('#nav-sub').textContent = ` ${N.idx + 1} de ${pts.length} · Z${p.zona + 1}`;
      q('#nav-gm').href = gmaps(p); q('[data-nav="ant"]').disabled = q('[data-nav="sig"]').disabled = pts.length < 2;
      pintarPines(); actualizar(); if (enc) encuadrar();
    }

    /* ---------- Flecha y distancia ---------- */
    function actualizar() {
      if (!N) return; const p = pts[N.idx], fl = q('#nav-flecha'), dEl = q('#nav-d'), est = q('#nav-est'), ll = q('#nav-llego');
      if (!N.pos) { dEl.textContent = '–'; est.textContent = ''; ll.hidden = true; fl.style.opacity = 0.35; fl.style.transform = 'rotate(0deg)'; return; }
      const d = distancia(N.pos, p), b = rumbo(N.pos, p), rot = N.head != null ? (b - N.head + 360) % 360 : b;
      fl.style.opacity = 1; fl.style.transform = `rotate(${rot.toFixed(1)}deg)`;
      dEl.textContent = fmtD(d); est.textContent = N.pos.prec != null ? ` ±${n0(N.pos.prec, 0)} m de precisión GPS` : '';
      ll.hidden = !llego(d, N.pos.prec);
      msgBrujula();
    }
    function msgBrujula() {
      if (N.headSrc === 'brujula') msg('La flecha apunta al punto según hacia dónde mira tu teléfono (sostenlo horizontal).', 'agua');
      else if (N.headSrc === 'gps') msg('Sin brújula: la flecha usa tu dirección de marcha. Camina unos pasos para que se oriente.', 'agua');
      else msg(`Sin brújula en este dispositivo: la flecha se mide desde el norte del mapa (arriba). Gira hasta que el norte del mapa coincida con el norte real y camina hacia donde apunta.${N.needPerm ? ' O toca «Activar brújula».' : ''}`, 'sol');
    }

    /* ---------- GPS ---------- */
    function iniciarGPS() {
      q('[data-nav="gps"]').hidden = true;
      if (N.watch != null && navigator.geolocation) { navigator.geolocation.clearWatch(N.watch); N.watch = null; }
      if (!('geolocation' in navigator)) { msg('Este dispositivo o navegador no tiene GPS. Puedes ver el punto en el mapa o abrirlo en Google Maps.', 'sol'); return; }
      if (root.isSecureContext === false) { msg('El GPS solo funciona en una conexión segura (https).', 'sol'); return; }
      msg('Buscando tu ubicación… permite el acceso al GPS cuando el navegador lo pida.', 'agua');
      N.watch = navigator.geolocation.watchPosition(pos => {
        if (!N) return; const c = pos.coords; N.pos = { lat: c.latitude, lon: c.longitude, prec: c.accuracy };
        if (N.headSrc !== 'brujula' && c.heading != null && isFinite(c.heading) && (c.speed || 0) > 0.8) { N.head = c.heading; N.headSrc = 'gps'; }
        const prim = !N.fix; N.fix = true; pintarPines(); actualizar(); if (prim) encuadrar();
      }, err => {
        if (!N) return;
        if (err.code === 1) { msg('<b>Permiso de ubicación denegado.</b> Actívalo en los ajustes del navegador (candado junto a la dirección → Ubicación → Permitir) y toca «Reintentar GPS». Mientras tanto puedes abrir el punto en Google Maps.', 'sol'); q('[data-nav="gps"]').hidden = false; }
        else if (err.code === 2) { msg('No se pudo determinar tu ubicación (sin señal de GPS). Sal a cielo abierto y espera unos segundos.', 'sol'); q('[data-nav="gps"]').hidden = false; }
        else msg('El GPS tarda en responder. Sigo intentando…', 'agua');
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    }

    /* ---------- Brújula ---------- */
    N.onOri = e => {
      if (!N) return; let h = null;
      if (typeof e.webkitCompassHeading === 'number' && isFinite(e.webkitCompassHeading)) h = e.webkitCompassHeading;
      else if (e.alpha != null && (e.absolute || e.type === 'deviceorientationabsolute')) h = (360 - e.alpha) % 360;
      if (h == null) return; const ang = (root.screen && root.screen.orientation && root.screen.orientation.angle) || 0;
      N.head = (h + ang) % 360; N.headSrc = 'brujula'; actualizar();
    };
    function escucharBrujula() { root.addEventListener('deviceorientationabsolute', N.onOri, true); root.addEventListener('deviceorientation', N.onOri, true); }
    async function pedirBrujula() {
      try { const r = await root.DeviceOrientationEvent.requestPermission(); if (r === 'granted') { escucharBrujula(); q('[data-nav="br"]').hidden = true; toast('Brújula activada'); } else toast('Sin permiso de brújula: la flecha irá respecto al norte del mapa.', 'error'); }
      catch (e) { toast('No se pudo activar la brújula.', 'error'); }
    }
    if (root.DeviceOrientationEvent) {
      if (typeof root.DeviceOrientationEvent.requestPermission === 'function') { N.needPerm = true; q('[data-nav="br"]').hidden = false; } else escucharBrujula();
    }
    destino(true); iniciarGPS();
  };
})(window);
