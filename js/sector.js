/* CREA RIEGO · Panel del sector (clic en el polígono): mapa de zonas del índice, silueta por k, Kc←NDVI y fechas Sentinel-2 disponibles.
 * También: gráfico de silueta por k (SVG), calificación y selector de k manual por sector. */
(function (root) {
  const A = root.APP, E = root.Engine, Geo = root.Geo, C = root.Charts;
  const { $, $$, esc, n0, ico, toast } = A;

  /* ---------- Silueta: calificación y mini gráfico de barras ---------- */
  /** Calificación de la silueta media (Kaufman y Rousseeuw) */
  A.califSil = s => s == null || !isFinite(s) ? { txt: 'sin dato', cls: '' } : s >= 0.70 ? { txt: 'estructura fuerte', cls: 'verde' } : s >= 0.50 ? { txt: 'estructura razonable', cls: 'verde' } : s >= 0.25 ? { txt: 'estructura débil', cls: 'sol' } : { txt: 'sin estructura clara', cls: 'coral' };
  /** Barras de silueta por número de zonas (k = 2…kMax). Marca el k elegido; los k descartados por superficie mínima van en gris */
  A.silSvg = function (g) {
    const sc = ((g && g.silScores) || []).filter(q => q.s != null && isFinite(q.s)); if (!sc.length) return '';
    const W = 300, H = 118, x0 = 26, y0 = 14, hh = 78, bw = Math.min(26, (W - x0 - 6) / sc.length - 6), paso = (W - x0 - 6) / sc.length, yv = v => y0 + hh * (1 - Math.max(0, Math.min(1, v)));
    const lineas = [[0.25, 'débil'], [0.5, 'razonable'], [0.7, 'fuerte']].map(([v, t]) => `<line x1="${x0}" x2="${W - 4}" y1="${yv(v)}" y2="${yv(v)}" stroke="#B9CFC5" stroke-dasharray="3 3"/><text x="${x0 - 3}" y="${yv(v) + 3}" text-anchor="end" font-size="8" fill="#6B8479">${String(v).replace('.', ',')}</text>`).join('');
    const barras = sc.map((q, i) => {
      const x = x0 + i * paso + (paso - bw) / 2, y = yv(q.s), h = Math.max(1.5, y0 + hh - y), elegido = q.k === g.k, ok = q.ok !== false;
      return `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="3" fill="${elegido ? '#1B8A4B' : ok ? '#8FC4AD' : '#D3DCD8'}" ${elegido ? 'stroke="#12302A" stroke-width="1.5"' : ''}><title>k=${q.k}: silueta ${n0(q.s, 2)}${ok ? '' : ' (descartado: una zona < 5 % de la superficie o < 0,05 ha)'}</title></rect>`
        + `<text x="${x + bw / 2}" y="${y - 2}" text-anchor="middle" font-size="8.5" font-weight="${elegido ? 800 : 500}" fill="#1D3B33">${n0(q.s, 2)}</text><text x="${x + bw / 2}" y="${y0 + hh + 11}" text-anchor="middle" font-size="9.5" font-weight="${elegido ? 800 : 500}" fill="#1D3B33">${q.k}</text>`;
    }).join('');
    return `<svg class="sil-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Silueta por número de zonas; elegido k=${g.k}" preserveAspectRatio="xMidYMid meet">${lineas}<line x1="${x0}" x2="${W - 4}" y1="${y0 + hh}" y2="${y0 + hh}" stroke="#6B8479"/>${barras}<text x="${W / 2}" y="${H - 2}" text-anchor="middle" font-size="8.5" fill="#6B8479">número de zonas (k) · barras grises: descartadas por superficie mínima</text></svg>`;
  };
  /** Texto de resultado del agrupamiento de un sector (k, silueta y calificación; si es manual, también el automático para comparar) */
  A.textoSil = function (g) {
    if (!g) return '';
    const cal = s => { const c = A.califSil(s); return `<span class="chip ${c.cls} sm">${c.txt}</span>`; };
    const sk = k => { const q = (g.silScores || []).find(x => x.k === k); return q ? q.s : null; };
    if (g.k === 1 && g.homogeneo) return `<b>Sector homogéneo (1 zona)</b>: ninguna partición en 2 a ${Math.max(2, ...(g.silScores || []).map(q => q.k))} zonas deja todas sus zonas con al menos 5 % de la superficie y 0,05 ha, así que se trata como una sola zona.`;
    if (g.manual) {
      const sm = g.k === 1 ? null : sk(g.k);
      return `<b>Manual: k=${g.k}</b>${sm != null ? ` · silueta ${n0(sm, 2)} ${cal(sm)}` : ''}<br><span class="muted">Automático (silueta): ${g.kAuto === 1 ? '1 zona (homogéneo)' : `k=${g.kAuto} · silueta ${n0(g.silAuto, 2)}`} ${g.kAuto > 1 ? cal(g.silAuto) : ''}</span>`;
    }
    return `<b>${g.k} zona${g.k > 1 ? 's' : ''}</b> (automático por silueta) · silueta <b>${n0(g.silueta, 2)}</b> ${cal(g.silueta)}`;
  };
  /** Selector de zonas por sector: Automático (silueta) o k fijo 2…kMax. Guardado en el sector (kManual; null = automático) */
  A.selectorK = function (s) {
    const kMax = A.cfgAgrupar().kMax;
    return `<label class="fld inline"><span>Zonas</span><select data-kman="${s.id}"><option value="">Automático (silueta)</option>${Array.from({ length: kMax - 1 }, (_, i) => i + 2).map(k => `<option value="${k}" ${s.kManual === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>`;
  };
  A.enlazarK = function (root_, despues) {
    $$('[data-kman]', root_).forEach(sel => { if (sel._k) return; sel._k = true; sel.onchange = () => {
      const s = A.P.sectores.find(x => x.id === sel.dataset.kman); if (!s) return;
      s.kManual = sel.value ? +sel.value : null; A.reagrupar(s.id); A.cambio(); if (despues) despues(s);
    }; });
  };
  const ultimaEntrada = sid => { const r = (A.P.ndvi.porSector || {})[sid]; const v = r && (r.serie || []).filter(x => x.clusters); return v && v.length ? v[v.length - 1] : null; };
  /** Bloque del detalle del sector (vista Sectores de riego): selector de k, resultado y curva de silueta de la última imagen */
  A.bloqueZonas = function (s) {
    const e = ultimaEntrada(s.id), g = e && A.grupoDe(e, 'ndvi');
    return `<div class="det-zonas" data-sid="${s.id}"><h4>Zonas de vigor del sector (silueta + k-medias) ${e ? `<small class="muted">· imagen del ${e.fecha}</small>` : ''}</h4>
      <div class="row wrap">${A.selectorK(s)}<span class="muted small">El número de zonas lo decide la silueta; fíjalo a mano solo si lo necesitas.</span></div>
      ${g ? `<p class="small">${A.textoSil(g)}</p><div class="sil-wrap">${A.silSvg(g)}</div>` : '<p class="muted small">Aún no hay imágenes calculadas para este sector. Toca el sector en el mapa para ver las fechas disponibles y calcular una.</p>'}</div>`;
  };

  /* ---------- Panel del sector ---------- */
  let S = null; // estado del panel abierto
  const hoyIso = () => new Date().toISOString().slice(0, 10);
  const secCubre = (m, sid) => { const si = m.sids.indexOf(sid); return si >= 0 && m.pix.some(p => p[4] === si); };
  const fechasCalc = sid => Object.keys(A.P.ndvi.mapas || {}).filter(f => secCubre(A.P.ndvi.mapas[f], sid)).sort().reverse();
  const nubesSector = (sid, f) => { const e = A.entradaSerie(sid, f); return e && e.nubesPct != null ? e.nubesPct : null; };
  /** Fecha por defecto: la más reciente con pocas nubes (≤ 10 %); si ninguna, la de menos nubes entre las 5 más recientes */
  function sugerida(lista) {
    const v = lista.filter(x => x.nubes != null); if (!v.length) return null;
    return v.find(x => x.nubes <= 10) || v.slice(0, 5).reduce((a, b) => b.nubes < a.nubes ? b : a);
  }

  A.abrirSector = async function (sid) {
    if (!A.P || S) return;
    const s = A.P.sectores.find(x => x.id === sid); if (!s) return;
    const cal = fechasCalc(sid), conNubes = cal.map(f => ({ fecha: f, nubes: nubesSector(sid, f) }));
    const f0 = (sugerida(conNubes) || {}).fecha || cal[0] || null;
    S = { sid, fecha: f0, indice: A.temp.indiceMapa || 'ndvi', modo: 'zonas', dias: 120, solo: true, escenas: null, buscando: false, calculando: null, cambio: false, mapa: null, lyr: null };
    const bg = document.createElement('div'); bg.className = 'sp-bg'; bg.id = 'sp-bg';
    bg.innerHTML = `<aside class="sp" role="dialog" aria-label="Sector ${esc(s.nombre)}"><div class="sp-h"><div class="grow"><b>${esc(s.nombre)}</b><small class="muted"> ${esc(s.variedad || '')} · ${n0(s.areaHa, 2)} ha</small></div><button class="icon-btn" data-sp-x title="Cerrar" aria-label="Cerrar">${ico('x')}</button></div><div class="sp-b"><div class="sp-mapa" id="sp-mapa"></div><div id="sp-ctrl" class="sp-ctrl"></div><div id="sp-ley" class="sp-ley"></div><div id="sp-res"></div><h4 class="mt">Fechas disponibles</h4><div id="sp-fechas"></div></div></aside>`;
    document.body.appendChild(bg);
    bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-sp-x]')) cerrar(); });
    S.tecla = e => { if (e.key === 'Escape' && !document.querySelector('.modal-bg')) cerrar(); }; document.addEventListener('keydown', S.tecla);
    try {
      await Geo.ensureLeaflet(); await Geo.ensureProj4();
      const g = Geo.bboxGeoms([s.geom]);
      S.mapa = L.map($('#sp-mapa'), { zoomControl: true, attributionControl: true, maxZoom: 20 });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, attribution: 'Imágenes © Esri' }).addTo(S.mapa);
      S.mapa.fitBounds([[g[1], g[0]], [g[3], g[2]]], { padding: [12, 12], animate: false });
      L.geoJSON({ type: 'Feature', geometry: s.geom }, { style: { color: '#FFD166', weight: 2.5, fill: false }, interactive: false }).addTo(S.mapa);
      S.lyr = L.layerGroup().addTo(S.mapa);
      S.mapa.on('click', clicMini);
      setTimeout(() => S.mapa && S.mapa.invalidateSize(), 120);
    } catch (e) { console.error(e); $('#sp-mapa').innerHTML = '<div class="map-load error">No se pudo cargar el mapa. Revisa tu conexión.</div>'; }
    await pintar(); pintarFechas();
    buscarEscenas();
  };
  function cerrar() {
    if (!S) return; document.removeEventListener('keydown', S.tecla);
    try { S.mapa && S.mapa.remove(); } catch (e) { }
    const cambio = S.cambio; S = null; const bg = $('#sp-bg'); if (bg) bg.remove();
    if (cambio) { if (A.vista === 'campo' || A.vista === 'satelite' || A.vista === 'sectores') A.ir(A.vista); }
  }
  A.cerrarSector = cerrar;
  const sector = () => S && A.P.sectores.find(x => x.id === S.sid);

  /** Dibuja zonas suaves (o valores) del sector en el mapa del panel y rellena controles, leyenda y resumen */
  async function pintar() {
    if (!S) return; const P = A.P, s = sector(); if (!s) return;
    const m = S.fecha && P.ndvi.mapas[S.fecha], ok = m && secCubre(m, s.id);
    if (S.lyr) S.lyr.clearLayers();
    if (!ok) { $('#sp-ctrl').innerHTML = ''; $('#sp-ley').innerHTML = ''; $('#sp-res').innerHTML = `<div class="aviso agua small">${ fechasCalc(s.id).length ? 'Elige una fecha calculada abajo para ver el mapa de zonas.' : 'Este sector aún no tiene mapas. Elige una fecha de la lista y toca <b>Calcular</b>: se descargan las bandas Sentinel-2 del sector y se agrupan por silueta.'}</div>`; return; }
    const idx = ['ndvi'].concat(E.INDICES_CLAVES.filter(k => k !== 'ndvi' && m.ind && m.ind[k]));
    if (!idx.includes(S.indice)) S.indice = 'ndvi';
    const cap = A.capaActual({ fecha: S.fecha, indice: S.indice }), si = cap.sids.indexOf(s.id), D = cap.D, x = cap.sector(s.id), g = x && x.grupos, btn = (id, t, on) => `<button class="btn sm ${on ? 'on' : ''}" data-sp="${id}">${t}</button>`;
    $('#sp-ctrl').innerHTML = `<div class="row wrap pc-fila"><label class="fld inline"><span>Fecha</span><select data-sp-f>${fechasCalc(s.id).map(f => `<option value="${f}" ${f === S.fecha ? 'selected' : ''}>${f}</option>`).join('')}</select></label><div class="chips">${idx.map(k => btn('i:' + k, E.INDICES[k].nombre, k === S.indice)).join('')}</div><div class="seg" role="group" aria-label="Qué mostrar">${btn('m:zonas', 'Zonas', S.modo === 'zonas')}${btn('m:valores', 'Valores', S.modo === 'valores')}</div></div>`;
    $$('[data-sp]', $('#sp-ctrl')).forEach(b => b.onclick = () => { const [t, v] = b.dataset.sp.split(':'); if (t === 'i') S.indice = v; else S.modo = v; pintar(); });
    $('[data-sp-f]', $('#sp-ctrl')).onchange = e => { S.fecha = e.target.value; pintar(); pintarFechas(); };
    let ley = '', filas = '';
    if (S.modo === 'zonas') {
      const zs = A.zonasSuaves(cap, 'grupos');
      if (zs) {
        zs.imgs.filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 0.88, interactive: false }).addTo(S.lyr));
        zs.contornos.filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 1, interactive: false }).addTo(S.lyr));
        const zz = zs.zonas[si] || [], tot = E.sum(zz.map(z => z.areaHa)) || 1, k = g ? g.k : zz.length, pr = Geo.projector(cap.epsg);
        zz.forEach(z => { if (z.x == null) return; const [lo, la] = pr.inv(z.x, z.y); L.marker([la, lo], { interactive: false, icon: L.divIcon({ className: 'etq-sector etq-zona', html: `<div class="etq-in">Z${z.c + 1} · ${n0(z.media, 2)}</div>`, iconSize: [0, 0] }) }).addTo(S.lyr); });
        ley = `<b>Zonas ${esc(D.nombre)}</b> <span class="muted small">(suavizadas; medias con los píxeles Sentinel-2 originales)</span>`;
        filas = zz.length ? `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Zona</th><th>${esc(D.nombre)} medio</th><th>Rango</th><th>ha</th><th>%</th></tr></thead><tbody>${zz.map(z => `<tr><td><i class="sw" style="background:${A.colorCluster(z.c, k)}"></i>Z${z.c + 1}${g && z.c === g.dominante ? ' <small class="muted">dom.</small>' : ''}</td><td><b>${n0(z.media, 3)}</b></td><td class="muted">${n0(z.min, 2)} – ${n0(z.max, 2)}</td><td>${n0(z.areaHa, 2)}</td><td>${n0(z.areaHa / tot * 100, 0)} %</td></tr>`).join('')}</tbody></table></div>` : '';
      } else ley = '<span class="aviso sol small">Este mapa no tiene grupos para el índice elegido (vuelve a calcular la imagen).</span>';
    } else {
      const vs = cap.pix.map((p, i) => p[2] === si ? cap.vals[i] : null).filter(v => v != null && isFinite(v));
      let lo = E.quantile(vs, 0.02), hi = E.quantile(vs, 0.98); if (!(hi - lo > 1e-6)) { const c = (hi + lo) / 2 || 0.5; lo = c - 0.01; hi = c + 0.01; }
      A.imagenesValores(cap, lo, hi).filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 0.9, interactive: false }).addTo(S.lyr));
      const gr = Array.from({ length: 11 }, (_, i) => C.rampa(i / 10, D.rampa === 'agua' || D.rampa === 'suelo' ? D.rampa : undefined)).join(',');
      ley = `<b>${esc(D.nombre)}</b><span>${n0(lo, 2)}</span><i style="background:linear-gradient(90deg,${gr})"></i><span>${n0(hi, 2)}</span>`;
    }
    $('#sp-ley').innerHTML = ley;
    const e = A.entradaSerie(s.id, S.fecha);
    const dom = e && e.ndviDom != null ? e : null;
    $('#sp-res').innerHTML = `${filas}<div class="sp-sil"><div class="row wrap">${A.selectorK(s)}${e && e.nubesPct != null ? `<span class="muted small">Nubes en el sector: ${n0(e.nubesPct, 0)} %${e.nubosa ? ' · imagen nublada' : ''}</span>` : ''}</div>
      ${g ? `<p class="small">${A.textoSil(g)}</p><div class="sil-wrap">${A.silSvg(g)}</div>` : ''}
      ${dom ? `<div class="sp-kc"><b>Kc ← NDVI</b>: grupo dominante (Z${dom.dominante + 1}, ${n0(dom.clusters[dom.dominante].areaHa, 2)} ha) con NDVI ${n0(dom.ndviDom, 3)} ⇒ Kc <b>${n0(E.kcNDVI(dom.ndviDom, P.demanda.ndviKc), 2)}</b> <span class="muted small">(${s.metodoKc === 'ndvi' ? 'método de Kc de este sector' : 'método de Kc del sector: ' + esc(s.metodoKc || 'tabla') + '; el NDVI no entra al cálculo'})</span></div>` : ''}</div>`;
    A.enlazarK($('#sp-res'), () => { S.cambio = true; pintar(); pintarFechas(); });
  }
  async function clicMini(ev) {
    if (!S) return; const s = sector(), m = S.fecha && A.P.ndvi.mapas[S.fecha]; if (!m || !secCubre(m, s.id)) return;
    const cap = A.capaActual({ fecha: S.fecha, indice: S.indice }), [x, y] = Geo.projector(cap.epsg).fwd(ev.latlng.lng, ev.latlng.lat), h = cap.res / 2 + 0.01, si = cap.sids.indexOf(s.id);
    const i = cap.pix.findIndex(p => p[2] === si && Math.abs(p[0] - x) <= h && Math.abs(p[1] - y) <= h); if (i < 0) return;
    const zs = S.modo === 'zonas' ? A.zonasSuaves(cap, 'grupos') : null, lz = zs && zs.lab[i];
    L.popup({ maxWidth: 220 }).setLatLng(ev.latlng).setContent(`<b>${esc(cap.D.nombre)} ${cap.vals[i] == null ? '–' : n0(cap.vals[i], 3)}</b>${lz != null ? `<br>Zona Z${lz + 1}` : ''}`).openOn(S.mapa);
  }

  /* ---------- Fechas: calculadas y escenas Sentinel-2 del catálogo ---------- */
  async function buscarEscenas() {
    if (!S) return; const s = sector(), clave = S.sid + ':' + S.dias; A.temp.escSec = A.temp.escSec || {};
    if (A.temp.escSec[clave]) { S.escenas = A.temp.escSec[clave]; pintarFechas(); return; }
    S.buscando = true; S.error = null; pintarFechas();
    try {
      const hasta = hoyIso(), desde = E.addDays(hasta, -S.dias);
      const es = await Geo.buscarEscenas([s], desde, hasta, 100, A.P.ndvi.proveedor || 'earth-search');
      A.temp.escSec[clave] = es; if (S && S.sid === s.id) S.escenas = es;
    } catch (e) { console.error(e); if (S) S.error = e.message; }
    if (S) { S.buscando = false; pintarFechas(); }
  }
  function filasFechas() {
    const s = sector(), cal = new Set(fechasCalc(s.id)), mapa = new Map();
    (S.escenas || []).forEach(e => mapa.set(e.fecha, { fecha: e.fecha, esc: e, nubes: e.nubes, cubre: e.cubre }));
    cal.forEach(f => { const r = mapa.get(f) || { fecha: f, esc: null, nubes: (A.P.ndvi.mapas[f].escena || {}).nubes, cubre: true }; r.calc = true; r.nubesSec = nubesSector(s.id, f); mapa.set(f, r); });
    return [...mapa.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }
  function pintarFechas() {
    const box = $('#sp-fechas'); if (!box || !S) return; const s = sector(), filas = filasFechas();
    const sug = sugerida(filas.map(r => ({ fecha: r.fecha, nubes: r.calc && r.nubesSec != null ? r.nubesSec : r.nubes }))), hayCalc = filas.some(r => r.calc);
    const ctl = `<div class="row wrap pc-fila"><label class="fld inline"><span>Período</span><select data-sp-d>${[[60, 'últimos 60 días'], [120, 'últimos 120 días'], [240, 'últimos 240 días'], [365, 'último año']].map(([d, t]) => `<option value="${d}" ${S.dias === d ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="chk sm"><input type="checkbox" data-sp-todos ${S.solo ? '' : 'checked'}><span>Calcular todos los sectores de la finca (más lento)</span></label></div>`;
    let cuerpo;
    if (S.buscando && !filas.length) cuerpo = '<p class="muted small">Buscando imágenes Sentinel-2 L2A del catálogo…</p>';
    else if (!filas.length) cuerpo = `<p class="muted small">${S.error ? 'No se pudo consultar el catálogo: ' + esc(S.error) + '. ' : 'No hay imágenes Sentinel-2 en el período. '}Prueba otro período.</p>`;
    else cuerpo = `${sug && !hayCalc ? `<div class="aviso agua small">Este sector aún no tiene mapas. Sugerida: <b>${sug.fecha}</b> (${n0(sug.nubes, 0)} % de nubes en la escena).</div>` : ''}<div class="tabla-wrap alto"><table class="tbl compacta sp-tbl"><thead><tr><th>Fecha</th><th>Nubes escena</th><th>Nubes sector</th><th></th></tr></thead><tbody>${filas.map(r => {
      const calc = S.calculando === r.fecha, ver = S.fecha === r.fecha;
      return `<tr class="${ver ? 'sel' : ''}"><td>${r.fecha}${sug && sug.fecha === r.fecha ? ' <span class="chip verde sm" title="Más reciente con pocas nubes">sugerida</span>' : ''}${r.cubre === false ? ' <span title="La escena no cubre todo el sector">⚠</span>' : ''}</td><td>${r.nubes != null ? n0(r.nubes, 0) + ' %' : '–'}</td><td>${r.calc && r.nubesSec != null ? n0(r.nubesSec, 0) + ' %' : S.nublada && S.nublada[r.fecha] != null ? n0(S.nublada[r.fecha], 0) + ' %' : '<span class="muted">al calcular</span>'}</td><td>${S.nublada && S.nublada[r.fecha] != null && !r.calc ? '<span class="chip coral sm">sin píxeles</span>' : r.calc ? `<span class="chip verde sm">calculada</span> ${ver ? '' : `<button class="btn sm" data-sp-ver="${r.fecha}">Ver</button>`}` : r.esc ? `<button class="btn sm ${sug && sug.fecha === r.fecha ? 'primary' : ''}" data-sp-calc="${r.fecha}" ${S.calculando ? 'disabled' : ''}>${calc ? '…' : 'Calcular'}</button>` : ''}</td></tr>`;
    }).join('')}</tbody></table></div>`;
    box.innerHTML = ctl + cuerpo + `<div id="sp-prog"></div>`;
    $('[data-sp-d]', box).onchange = e => { S.dias = +e.target.value; S.escenas = null; buscarEscenas(); };
    $('[data-sp-todos]', box).onchange = e => { S.solo = !e.target.checked; };
    $$('[data-sp-ver]', box).forEach(b => b.onclick = () => { S.fecha = b.dataset.spVer; pintar(); pintarFechas(); });
    $$('[data-sp-calc]', box).forEach(b => b.onclick = () => calcular(b.dataset.spCalc));
  }
  async function calcular(fecha) {
    if (!S || S.calculando) return; const s = sector(), r = filasFechas().find(x => x.fecha === fecha); if (!r || !r.esc) return;
    S.calculando = fecha; pintarFechas();
    const prog = (pct, t) => { const b = $('#sp-prog'); if (b && S) b.innerHTML = `<div class="bar"><i style="width:${pct.toFixed(0)}%"></i></div><small>${fecha}: ${esc(t)}</small>`; };
    prog(3, 'conectando con la imagen…'); const t0 = performance.now();
    try {
      const sectores = S.solo ? [s] : A.P.sectores;
      const res = await Geo.indicesEscena(r.esc, sectores, A.P.ndvi.indicesSel || ['ndvi'], t => { const mm = /(\d+) de (\d+)/.exec(t); prog(mm ? 8 + +mm[1] / +mm[2] * 72 : 6, t); });
      prog(88, 'agrupando por silueta (k-medias óptimo)…'); await new Promise(r_ => setTimeout(r_, 15));
      const d = res.porSector[s.id];
      if (!d || d.vals.length < 3) { S.nublada = S.nublada || {}; S.nublada[fecha] = d && d.total ? d.nubes / d.total * 100 : 100; toast(`${fecha}: el sector no tiene píxeles sin nubes (${n0(S.nublada[fecha], 0)} % cubierto). Prueba otra fecha.`, 'error'); }
      else { A.registrarNDVI(res, 'Sentinel-2'); const mp = A.P.ndvi.mapas[res.fecha]; if (mp) mp.escena = { id: r.esc.id, tile: r.esc.tile, nubes: r.esc.nubes }; }
      A.cambio(); if (!S) return; if (d && d.vals.length >= 3) { S.cambio = true; S.fecha = res.fecha; } prog(100, `listo en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) { console.error(e); toast(`${fecha}: ${e.message}`, 'error'); }
    if (!S) return; S.calculando = null; await pintar(); pintarFechas();
  }
})(window);
