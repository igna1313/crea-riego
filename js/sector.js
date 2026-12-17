/* Water Budget · Panel del sector (clic en el polígono): mapa de zonas del índice, silueta por k, Kc←NDVI y fechas Sentinel-2 disponibles.
 * También: gráfico de silueta por k (SVG), calificación y selector de k manual por sector. */
(function (root) {
  const A = root.APP, E = root.Engine, Geo = root.Geo, C = root.Charts;
  const { $, $$, esc, n0, ico, toast } = A;

  /* ---------- Silueta: calificación y mini gráfico de barras ---------- */
  /** Calificación de la silueta media (Kaufman y Rousseeuw) */
  A.califSil = s => s == null || !isFinite(s) ? { txt: 'Sin dato', cls: '' } : s >= 0.70 ? { txt: 'Estructura fuerte', cls: 'verde' } : s >= 0.50 ? { txt: 'Estructura razonable', cls: 'verde' } : s >= 0.25 ? { txt: 'Estructura débil', cls: 'sol' } : { txt: 'Sin estructura clara', cls: 'coral' };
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
    return `<svg class="sil-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Silueta por número de zonas; elegido k=${g.k}" preserveAspectRatio="xMidYMid meet">${lineas}<line x1="${x0}" x2="${W - 4}" y1="${y0 + hh}" y2="${y0 + hh}" stroke="#6B8479"/>${barras}<text x="${W / 2}" y="${H - 2}" text-anchor="middle" font-size="8.5" fill="#6B8479">Número de zonas (k) · barras grises: descartadas por superficie mínima</text></svg>`;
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
  A.spS = () => S;
  const hoyIso = () => new Date().toISOString().slice(0, 10);
  const secCubre = (m, sid) => { const si = m.sids.indexOf(sid); return si >= 0 && m.pix.some(p => p[4] === si); };
  const fechasCalc = sid => Object.keys(A.P.ndvi.mapas || {}).filter(f => secCubre(A.P.ndvi.mapas[f], sid)).sort().reverse();
  const nubesSector = (sid, f) => { const e = A.entradaSerie(sid, f); return e && e.nubesPct != null ? e.nubesPct : null; };
  const claveSCL = (sid, esc) => { const o = A.opcionesCalc(); return `${sid}|${esc.id}|${o.dilatar}${o.sin7 ? 'a' : ''}${o.sin2 ? 'b' : ''}`; };
  const sclDe = (sid, esc) => ((A.temp.nubesSec || {})[claveSCL(sid, esc)]);
  /** % de nubes dentro del sector de una fila de la lista: el de la imagen calculada o, si no, el de la lectura de SCL; null = aún no se sabe */
  const pctFila = r => r.calc && r.nubesSec != null ? r.nubesSec : (r.scl != null ? r.scl : null);
  /** Fecha sugerida: la más reciente con < 10 % de nubes EN EL SECTOR; si ninguna, la de menos nubes entre las 5 más recientes con dato (cae a las nubes de la escena si aún no se lee el SCL) */
  function sugerida(lista) {
    const v = lista.filter(x => x.nubes != null); if (!v.length) return null;
    return v.find(x => x.nubes < 10) || v.slice(0, 5).reduce((a, b) => b.nubes < a.nubes ? b : a);
  }
  A.spSugerida = sugerida;

  A.abrirSector = async function (sid, opts) {
    if (!A.P) return;
    if (S) { if (S.sid === sid && opts && opts.seccion === 'muestreo') { S.irMuestreo = true; A.sp2.irAMuestreo(); } return; }
    const s = A.P.sectores.find(x => x.id === sid); if (!s) return;
    const cal = fechasCalc(sid), conNubes = cal.map(f => ({ fecha: f, nubes: nubesSector(sid, f) }));
    const f0 = A.fechaMejorCobertura ? (A.fechaMejorCobertura([sid]) || (sugerida(conNubes) || {}).fecha || cal[0] || null) : (sugerida(conNubes) || {}).fecha || cal[0] || null;   // v2.36.1: la más reciente con cobertura ≥ 95 % (tras el compuesto)
    S = { sid, fecha: f0, indice: A.temp.indiceMapa || 'ndvi', modo: 'zonas', zmodo: 'fecha', dias: 120, solo: true, soloDesp: false, orden: 'fecha', escenas: null, buscando: false, calculando: null, cambio: false, mapa: null, lyr: null, lyrP: null, tsel: null, irMuestreo: !!(opts && opts.seccion === 'muestreo'), puntosOn: false, difA: null, difB: null };
    const bg = document.createElement('div'); bg.className = 'sp-bg'; bg.id = 'sp-bg';
    bg.innerHTML = `<aside class="sp" role="dialog" aria-label="Sector ${esc(s.nombre)}"><div class="sp-h"><div class="grow"><b>${esc(s.nombre)}</b><small class="muted"> ${esc(s.variedad || '')} · ${n0(s.areaHa || Geo.areaHa(s.geom), 2)} ha<span id="sp-hkc"></span></small></div><button class="icon-btn" data-sp-ed title="Editar datos del sector" aria-label="Editar datos del sector">${ico('editar')}</button><button class="icon-btn" data-sp-eg title="Editar polígono (vértices)" aria-label="Editar polígono">${ico('campo')}</button><button class="icon-btn" data-sp-del title="Eliminar sector" aria-label="Eliminar sector">${ico('basura')}</button><button class="icon-btn" data-sp-x title="Cerrar" aria-label="Cerrar">${ico('x')}</button></div><div class="sp-b"><div class="sp-mapa" id="sp-mapa"></div><div id="sp-ctrl" class="sp-ctrl"></div><div id="sp-ley" class="sp-ley"></div><div id="sp-res"></div><div id="sp-extra"></div><h4 class="mt">Fechas disponibles</h4><div id="sp-fechas"></div></div></aside>`;
    document.body.appendChild(bg);
    bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-sp-x]')) cerrar(); });
    bg.addEventListener('click', e => { const b = e.target.closest('[data-sp-ed],[data-sp-eg],[data-sp-del]'); if (!b) return; const id = sid; if (b.hasAttribute('data-sp-ed')) A.editarSectorDatos(id).then(() => { const q = A.P.sectores.find(x => x.id === id), h = bg.querySelector('.sp-h b'); if (q && h) h.textContent = q.nombre; }); else if (b.hasAttribute('data-sp-eg')) A.editarSectorGeom(id); else { cerrar(); A.borrarSector(id); } });
    S.tecla = e => { if (e.key === 'Escape' && !document.querySelector('.modal-bg')) cerrar(); }; document.addEventListener('keydown', S.tecla);
    try {
      await Geo.ensureLeaflet(); await Geo.ensureProj4();
      const g = Geo.bboxGeoms([s.geom]);
      S.mapa = L.map($('#sp-mapa'), { zoomControl: true, attributionControl: true, maxZoom: 20 });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, crossOrigin: 'anonymous', attribution: 'Imágenes © Esri' }).addTo(S.mapa);
      S.mapa.fitBounds([[g[1], g[0]], [g[3], g[2]]], { padding: [12, 12], animate: false });
      L.geoJSON({ type: 'Feature', geometry: s.geom }, { style: { color: '#FFD166', weight: 2.5, fill: false }, interactive: false }).addTo(S.mapa);
      S.lyr = L.layerGroup().addTo(S.mapa); S.lyrH = L.layerGroup().addTo(S.mapa); S.lyrP = L.layerGroup().addTo(S.mapa);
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
  A.spSector = sector; A.spFechasCalc = () => S ? fechasCalc(S.sid) : [];

  /** Dibuja zonas suaves (o valores, o la diferencia entre dos fechas) del sector en el mapa del panel y rellena controles, leyenda y resumen */
  async function pintar() {
    if (!S) return; const P = A.P, s = sector(); if (!s) return;
    const tk = S.tk = (S.tk || 0) + 1; // si llega otra pintura mientras se calcula, esta se descarta
    const m = S.fecha && P.ndvi.mapas[S.fecha], ok = m && secCubre(m, s.id);
    const cemCs = A.cemCapasSector(s.id);
    if (cemCs.length && (S.fuente === 'cem' || !ok)) { S.fuente = 'cem'; return pintarCEM(s, tk, cemCs, ok); }
    if (S.lyr) S.lyr.clearLayers(); if (S.lyrH) S.lyrH.clearLayers(); if (S.lyrP) S.lyrP.clearLayers(); S.cur = null; S.leyenda = null;
    const kcH = $('#sp-hkc'); if (kcH) kcH.textContent = '';
    if (!ok) { $('#sp-ctrl').innerHTML = ''; $('#sp-ley').innerHTML = ''; stubMuestreo(s, fechasCalc(s.id).length ? 'Elige una fecha calculada (en el selector o en la lista de fechas) para tener zonas.' : 'Este sector aún no tiene imágenes calculadas, así que no hay zonas donde ubicar los puntos.'); $('#sp-res').innerHTML = `<div class="aviso agua small">${ fechasCalc(s.id).length ? 'Elige una fecha calculada abajo para ver el mapa de zonas.' : 'Este sector aún no tiene mapas. Elige una fecha de la lista y toca <b>Calcular</b>: se descargan las bandas Sentinel-2 del sector y se agrupan por silueta.'}</div>`; return; }
    const idx = ['ndvi'].concat(E.INDICES_CLAVES.filter(k => k !== 'ndvi' && m.ind && m.ind[k]));
    if (!idx.includes(S.indice)) S.indice = 'ndvi';
    const cap = A.capaActual({ fecha: S.fecha, indice: S.indice }), D = cap.D, x = cap.sector(s.id), btn = (id, t, on) => `<button class="btn sm ${on ? 'on' : ''}" data-sp="${id}">${t}</button>`;
    const nCal = fechasCalc(s.id).length, hayTemp = (P.ndvi.zonasTemporada || {})[s.id];
    $('#sp-ctrl').innerHTML = `<div class="row wrap pc-fila"><label class="fld inline"><span>Fecha</span><select data-sp-f>${fechasCalc(s.id).map(f => `<option value="${f}" ${f === S.fecha ? 'selected' : ''}>${f}</option>`).join('')}</select></label><div class="chips">${idx.map(k => btn('i:' + k, E.INDICES[k].nombre, k === S.indice)).join('')}${cemCs.map(c => btn('c:' + c.id, 'CEM · ' + esc(c.nombre), false)).join('')}</div><div class="seg" role="group" aria-label="Qué mostrar">${btn('m:zonas', 'Zonas', S.modo === 'zonas')}${btn('m:valores', 'Valores', S.modo === 'valores')}${nCal >= 2 ? btn('m:dif', 'Diferencia', S.modo === 'dif') : ''}</div></div>
      ${S.modo === 'zonas' ? `<div class="row wrap pc-fila"><span class="muted small">Zonas:</span><div class="seg" role="group" aria-label="Origen de las zonas">${btn('z:fecha', 'esta fecha', S.zmodo === 'fecha')}${btn('z:temporada', 'temporada (varias fechas)', S.zmodo === 'temporada')}</div>${S.zmodo === 'temporada' && !hayTemp ? '<span class="muted small">Calcúlalas abajo</span>' : ''}</div>` : ''}${S.modo === 'dif' ? A.sp2.controlDif(s, fechasCalc(s.id)) : ''}`;
    $$('[data-sp]', $('#sp-ctrl')).forEach(b => b.onclick = () => { const [t, v] = b.dataset.sp.split(':'); if (t === 'c') { S.fuente = 'cem'; S.cemId = v; } else if (t === 'i') S.indice = v; else if (t === 'z') S.zmodo = v; else S.modo = v; pintar(); });
    $('[data-sp-f]', $('#sp-ctrl')).onchange = e => { S.fecha = e.target.value; pintar(); pintarFechas(); };
    A.sp2.enlazarDif($('#sp-ctrl'));
    let ley = '', filas = '', g = x && x.grupos, zc = null;
    if (S.modo === 'zonas') {
      zc = await A.sp2.zonasActuales(); if (!S || tk !== S.tk) return;
      if (zc && zc.zs) {
        const { cap: capZ, zs, si: siZ } = zc; g = zc.g;
        zs.imgs.filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 0.88, interactive: false }).addTo(S.lyr));
        zs.contornos.filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 1, interactive: false }).addTo(S.lyr));
        const zz = zs.zonas[siZ] || [], tot = E.sum(zz.map(z => z.areaHa)) || 1, k = g ? g.k : zz.length, pr = Geo.projector(capZ.epsg);
        zz.forEach(z => { if (z.x == null) return; const [lo, la] = pr.inv(z.x, z.y); L.marker([la, lo], { interactive: false, icon: L.divIcon({ className: 'etq-sector etq-zona', html: `<div class="etq-in">Z${z.c + 1} · ${n0(z.media, 2)}</div>`, iconSize: [0, 0] }) }).addTo(S.lyr); });
        ley = `<b>Zonas ${esc(D.nombre)}${S.zmodo === 'temporada' ? ' de temporada' : ''}</b> <span class="muted small">(suavizadas; medias con los píxeles Sentinel-2 originales)</span>`;
        S.leyenda = { titulo: `Zonas ${D.nombre}${S.zmodo === 'temporada' ? ' de temporada' : ' · ' + S.fecha}`, items: zz.map(z => ({ color: A.colorCluster(z.c, k), texto: `Z${z.c + 1} · ${n0(z.media, 2)} · ${n0(z.areaHa, 2)} ha` })) };
        filas = zz.length ? A.sp2.tablaZonas({ s, zz, tot, k, g, D, cap: capZ }) : '';
      } else if (S.zmodo === 'temporada') ley = `<span class="aviso sol small">${zc && zc.error ? esc(zc.error) : 'Aún no hay zonas de temporada para este sector e índice. Márcalas y calcúlalas abajo.'}</span>`;
      else ley = '<span class="aviso sol small">Este mapa no tiene grupos para el índice elegido (vuelve a calcular la imagen).</span>';
    } else if (S.modo === 'dif') {
      const r = await A.sp2.pintarDif(s); if (!S || tk !== S.tk) return; ley = r.ley; filas = r.resumen;
    } else {
      const si = cap.sids.indexOf(s.id), vs = cap.pix.map((p, i) => p[2] === si ? cap.vals[i] : null).filter(v => v != null && isFinite(v));
      let lo = E.quantile(vs, 0.02), hi = E.quantile(vs, 0.98); if (!(hi - lo > 1e-6)) { const c = (hi + lo) / 2 || 0.5; lo = c - 0.01; hi = c + 0.01; }
      A.imagenesValores(cap, lo, hi).filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 0.9, interactive: false }).addTo(S.lyr));
      const gr = Array.from({ length: 11 }, (_, i) => C.rampa(i / 10, A.rampaDe(D))); const gs = gr.join(',');
      ley = `<b>${esc(D.nombre)}</b><span>${n0(lo, 2)}</span><i style="background:linear-gradient(90deg,${gs})"></i><span>${n0(hi, 2)}</span>`;
      S.leyenda = { titulo: `${D.nombre} · ${S.fecha}`, grad: gr, lo, hi };
    }
    // v2.36: zonas sin dato (rayado gris) y cobertura del sector en esta fecha
    let hu = null; if (S.lyrH && S.modo !== 'dif') { try { hu = Geo.dibujarSinDato(S.lyrH, m, [s]); } catch (er) { console.warn('sin dato', er); } }
    if (hu && hu.sin) ley += ` <span class="pc-g leyenda-sindato"><i class="rayado"></i>Sin dato: nube/borde de escena</span>`;
    $('#sp-ley').innerHTML = ley;
    const cb = m.cob && m.cob[s.id], cobPct = hu && hu.total ? (hu.total - hu.sin) / hu.total * 100 : null;
    const avisoCob = cobPct == null ? '' : `<span class="cob-sector"><span class="chip ${cobPct >= 90 ? 'verde' : cobPct >= 60 ? 'sol' : 'coral'} sm" title="Parte del sector (sin el margen interior) que tiene dato del índice en esta fecha">Cobertura del sector: ${n0(cobPct, 0)} %</span>${cb && cb.r ? `<span class="muted small">relleno con fecha ${esc((cb.f || []).join(', '))} (${n0(cb.r, 0)} píxeles)</span>` : ''}${(() => { const t = A.compuestoTxt(m, s.id, S.fecha); return t ? `<span class="muted small compuesto-sector" title="Las series y el Kc usan la fecha principal; las estadísticas del sector usan este compuesto">${esc(t)}</span>` : ''; })()}${m.mos ? `<span class="muted small">mosaico de ${m.mos} escenas</span>` : ''}</span>`;
    const e = A.entradaSerie(s.id, S.fecha), dom = e && e.ndviDom != null ? e : null, kcDom = dom ? A.kcDeNDVI(dom.ndviDom) : null;
    if (kcH && kcDom != null) kcH.innerHTML = ` · Kc←NDVI <b>${n0(kcDom, 2)}</b>`;
    const gm = S.modo === 'zonas' && g && S.zmodo === 'fecha' ? g : (S.modo === 'zonas' ? g : (x && x.grupos));
    const mg = m.margen && m.margen[s.id], mp = m.margenPedido;
    const avisoMargen = mp > 0 ? (mg > 0 ? `<span class="muted small">Margen interior: ${n0(mg, 0)} m del borde excluidos.</span>` : `<span class="aviso sol small">Con margen de ${n0(mp, 0)} m quedaban menos de 10 píxeles: se usó el sector completo, sin margen.</span>`) : '';
    $('#sp-res').innerHTML = `${filas}<div class="sp-sil"><div class="row wrap">${A.selectorK(s)}${e && e.nubesPct != null ? `<span class="muted small">Nubes en el sector: ${n0(e.nubesPct, 0)} %${e.nubosa ? ' · imagen nublada' : ''}${m.dilat != null ? ` · nubes dilatadas ${m.dilat} px` : ''}</span>` : ''}${avisoMargen}${avisoCob}</div>
      ${gm && S.modo === 'zonas' ? `<p class="small">${A.textoSil(gm)}</p><div class="sil-wrap">${A.silSvg(gm)}</div>` : (x && x.grupos && S.modo !== 'dif' ? `<p class="small">${A.textoSil(x.grupos)}</p><div class="sil-wrap">${A.silSvg(x.grupos)}</div>` : '')}
      ${dom ? `<div class="sp-kc"><b>Kc ← NDVI</b>: grupo dominante (Z${dom.dominante + 1}, ${n0(dom.clusters[dom.dominante].areaHa, 2)} ha) con NDVI ${n0(dom.ndviDom, 3)} ⇒ Kc <b>${n0(kcDom, 2)}</b> <span class="muted small">(${s.metodoKc === 'ndvi' ? 'método de Kc de este sector' : 'método de Kc del sector: ' + esc(s.metodoKc || 'tabla') + '; el NDVI no entra al cálculo'})</span></div>` : ''}</div>`;
    A.enlazarK($('#sp-res'), () => { S.cambio = true; pintar(); pintarFechas(); });
    await A.sp2.render(zc); if (!S || tk !== S.tk) return;
  }

  /** Capas de CEM con datos en el sector */
  A.cemCapasSector = sid => ((A.P.cem && A.P.cem.capas) || []).filter(c => A.P.cem.grilla && A.P.cem.grilla.vals[c.id] && A.P.cem.porSector[sid] && A.P.cem.porSector[sid][c.id]);
  /** Panel del sector con una capa de CEM: zonas por silueta (suavizadas, color de la paleta según la media), valores, tabla de zonas y curva de silueta */
  async function pintarCEM(s, tk, cs, hayMapa) {
    const P = A.P; if (S.lyr) S.lyr.clearLayers(); if (S.lyrH) S.lyrH.clearLayers(); if (S.lyrP) S.lyrP.clearLayers(); S.cur = null; S.leyenda = null;
    const kcH = $('#sp-hkc'); if (kcH) kcH.textContent = '';
    if (!cs.some(c => c.id === S.cemId)) S.cemId = cs[0].id;
    if (S.modo === 'dif') S.modo = 'zonas';
    const c = cs.find(q => q.id === S.cemId), prev = A.temp.cemSel; A.temp.cemSel = c.id; const cap = A.cemDescriptor({ escala: 'sector' }); A.temp.cemSel = prev;
    const btn = (id, t, on) => `<button class="btn sm ${on ? 'on' : ''}" data-spc="${id}">${t}</button>`, D = cap.D;
    $('#sp-ctrl').innerHTML = `<div class="row wrap pc-fila"><div class="chips">${cs.map(q => btn('c:' + q.id, 'CEM · ' + esc(q.nombre), q.id === c.id)).join('')}${hayMapa ? btn('sat', 'Satélite · índices', false) : ''}</div><div class="seg" role="group" aria-label="Qué mostrar">${btn('m:zonas', 'Zonas por silueta', S.modo !== 'valores')}${btn('m:valores', 'Valores', S.modo === 'valores')}</div></div>`;
    $$('[data-spc]', $('#sp-ctrl')).forEach(b => b.onclick = () => { const v = b.dataset.spc; if (v === 'sat') S.fuente = 'sat'; else if (v.startsWith('c:')) S.cemId = v.slice(2); else S.modo = v.slice(2); pintar(); });
    const si = cap.sids.indexOf(s.id), x = cap.sector(s.id), g = x && x.grupos; let ley = '', filas = '';
    if (S.modo === 'valores') {
      const vs = cap.pix.map((p, i) => p[2] === si ? cap.vals[i] : null).filter(v => v != null && isFinite(v));
      let lo = E.quantile(vs, 0.02), hi = E.quantile(vs, 0.98); if (!(hi - lo > 1e-6)) { const m0 = (hi + lo) / 2 || 0.5; lo = m0 - 0.01; hi = m0 + 0.01; }
      A.imagenesValores(cap, lo, hi).filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 0.9, interactive: false }).addTo(S.lyr));
      const gr = Array.from({ length: 11 }, (_, i) => C.rampa(i / 10, A.rampaDe(D)));
      ley = `<b>${esc(D.nombre)}</b><span>${n0(lo, 1)}</span><i style="background:linear-gradient(90deg,${gr.join(',')})"></i><span>${n0(hi, 1)} ${esc(D.unidad || '')}</span>`; S.leyenda = { titulo: `${D.nombre}`, grad: gr, lo, hi };
    } else {
      const zs = A.zonasSuaves(cap, 'grupos'), zz = (zs && zs.zonas[si]) || [];
      if (zs && zz.length) {
        zs.imgs.filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 0.88, interactive: false }).addTo(S.lyr));
        zs.contornos.filter(im => im.sid === s.id).forEach(im => L.imageOverlay(im.url, im.bounds, { opacity: 1, interactive: false }).addTo(S.lyr));
        const tot = E.sum(zz.map(z => z.areaHa)) || 1, k = g ? g.k : zz.length, pr = Geo.projector(cap.epsg), col = z => A.colorZona(cap, 'grupos', si, z.c, k);
        zz.forEach(z => { if (z.x == null) return; const [lo, la] = pr.inv(z.x, z.y); L.marker([la, lo], { interactive: false, icon: L.divIcon({ className: 'etq-sector etq-zona', html: `<div class="etq-in">Z${z.c + 1} · ${n0(z.media, 1)}</div>`, iconSize: [0, 0] }) }).addTo(S.lyr); });
        ley = `<b>Zonas ${esc(D.nombre)}</b> <span class="muted small">(suavizadas; escala propia del sector; medias con los valores reales de la capa)</span>`;
        S.leyenda = { titulo: `Zonas ${D.nombre}`, items: zz.map(z => ({ color: col(z), texto: `Z${z.c + 1} · ${n0(z.media, 1)} · ${n0(z.areaHa, 2)} ha` })) };
        filas = `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Zona</th><th>${esc(D.nombre)} medio</th><th>Rango</th><th>ha</th><th>%</th></tr></thead><tbody>${zz.map(z => `<tr><td><i class="sw" style="background:${col(z)}"></i>Z${z.c + 1}${g && z.c === g.dominante ? ' <small class="muted">dom.</small>' : ''}</td><td><b>${n0(z.media, 1)}</b> <small class="muted">${esc(D.unidad || '')}</small></td><td class="muted">${n0(z.min, 1)} – ${n0(z.max, 1)}</td><td>${n0(z.areaHa, 2)}</td><td>${n0(z.areaHa / tot * 100, 0)} %</td></tr>`).join('')}</tbody></table></div>`;
      } else ley = '<span class="aviso sol small">Este sector no tiene zonas para esta capa (muy pocos píxeles). Recalcula el CEM en Suelo.</span>';
    }
    $('#sp-ley').innerHTML = ley; const ex = $('#sp-extra');
    if (ex) { const zsC = A.zonasSuaves(cap, 'grupos'), zzC = (zsC && zsC.zonas[si]) || []; if (zzC.length) { ex.innerHTML = '<details class="sp-sec" id="sp-sec-pm" open><summary>Puntos de muestreo</summary><div id="sp-pm-box"></div></details>'; A.muestreoUI($('#sp-pm-box', ex), { sid: s.id, nombre: s.nombre, cap, zs: zsC, si, tipo: 'cem', etiqueta: `${D.nombre} · zonas del sector`, fecha: new Date().toISOString().slice(0, 10), onPintar: A.pm2Pintar }, s); A.sp2.irAMuestreo(); } else stubMuestreo(s, 'Este sector no tiene zonas para esta capa (muy pocos píxeles). Recalcula el CEM en Suelo.'); }
    const nota = g && g.nClases != null ? `<p class="muted small">Capa por clases: ${g.nClases} clase(s) presente(s) en el sector, k máximo ${g.kMaxUsado}.</p>` : '';
    $('#sp-res').innerHTML = `${filas}<div class="sp-sil">${g ? `<p class="small">${A.textoSil(g)}</p><div class="sil-wrap">${A.silSvg(g)}</div>${nota}` : '<p class="muted small">Sin zonas calculadas para esta capa en el sector.</p>'}<p class="muted small">Media de la capa en el sector: <b>${x ? n0(x.media, 1) : '–'}</b> ${esc(D.unidad || '')}. Se agrupa sobre los valores suavizados (σ 12 m); el número de zonas lo decide la silueta.</p></div>`;
    if (!S || tk !== S.tk) return;
  }
  /** Sección «Puntos de muestreo» cuando el sector no tiene zonas en pantalla: dice por qué y deja calcular la imagen sugerida */
  function stubMuestreo(s, motivo) {
    const ex = $('#sp-extra'); if (!ex || !S) return;
    ex.innerHTML = `<details class="sp-sec" id="sp-sec-pm" open><summary>Puntos de muestreo</summary><div class="aviso sol small">${esc(motivo)}</div><p class="muted small">Los puntos se calculan sobre las zonas del sector (en la mancha más grande de cada zona). Calcula una imagen para generarlas.</p><div class="row wrap"><button class="btn sm primary" data-sp-pmcalc>Calcular una imagen del sector</button></div></details>`;
    $('[data-sp-pmcalc]', ex).onclick = () => {
      const todas = filasFechas(), sug = sugerida(todas.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)).map(r => ({ fecha: r.fecha, nubes: pctFila(r) ?? r.nubes }))), r = sug && todas.find(x => x.fecha === sug.fecha);
      if (r && r.esc && !r.calc) return calcular(r.fecha);
      toast(S.buscando ? 'Aún se buscan imágenes Sentinel-2; espera unos segundos.' : 'Elige una fecha de la lista y toca Calcular.', 'error');
      const f = $('#sp-fechas'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    A.sp2.irAMuestreo();
  }
  A.spPintar = pintar;
  async function clicMini(ev) {
    if (!S || S.fuente === 'cem') return; const s = sector(), m = S.fecha && A.P.ndvi.mapas[S.fecha]; if (!m || !secCubre(m, s.id)) return;
    const cap = A.capaActual({ fecha: S.fecha, indice: S.indice }), [x, y] = Geo.projector(cap.epsg).fwd(ev.latlng.lng, ev.latlng.lat), h = cap.res / 2 + 0.01, si = cap.sids.indexOf(s.id);
    const i = cap.pix.findIndex(p => p[2] === si && Math.abs(p[0] - x) <= h && Math.abs(p[1] - y) <= h); if (i < 0) return;
    const zs = S.modo === 'zonas' && S.zmodo === 'fecha' ? A.zonasSuaves(cap, 'grupos') : null, lz = zs && zs.lab[i];
    L.popup({ maxWidth: 220 }).setLatLng(ev.latlng).setContent(`<b>${esc(cap.D.nombre)} ${cap.vals[i] == null ? '–' : n0(cap.vals[i], 3)}</b>${lz != null ? `<br>Zona Z${lz + 1}` : ''}`).openOn(S.mapa);
  }

  /* ---------- Fechas: calculadas y escenas Sentinel-2 del catálogo ---------- */
  async function buscarEscenas() {
    if (!S) return; const s = sector(), clave = S.sid + ':' + S.dias + ':' + Cdse.proveedorEfectivo(A.P.ndvi); A.temp.escSec = A.temp.escSec || {};
    if (A.temp.escSec[clave]) { S.escenas = A.temp.escSec[clave]; pintarFechas(); escanearNubes(); return; }
    S.buscando = true; S.error = null; pintarFechas();
    try {
      const hasta = hoyIso(), desde = E.addDays(hasta, -S.dias);
      const es = await Geo.buscarEscenas([s], desde, hasta, 100, Cdse.proveedorEfectivo(A.P.ndvi), { incluirNoVerificadas: A.P.ndvi.incluirNoVerificadas === true });
      A.temp.escSec[clave] = es; if (S && S.sid === s.id) S.escenas = es;
    } catch (e) { console.error(e); if (S) S.error = e.message; }
    if (S) { S.buscando = false; pintarFechas(); escanearNubes(); }
  }
  /** Lee en segundo plano SOLO la banda SCL (20 m, ventana del sector) de cada escena y guarda el % de nubes dentro del polígono (3 lecturas a la vez; caché por escena + sector + dilatación en A.temp) */
  async function escanearNubes() {
    if (!S) return; const s = sector(), dil = A.opcionesCalc(), cache = A.temp.nubesSec = A.temp.nubesSec || {}, curso = A.temp.nubesCurso = A.temp.nubesCurso || new Set();
    const cola = (S.escenas || []).filter(e => e.assets && e.assets.SCL && cache[claveSCL(s.id, e)] === undefined && !curso.has(claveSCL(s.id, e)));
    if (!cola.length) return;
    S.escaneo = { hechas: 0, total: cola.length }; let tPend = null;
    const refrescar = () => { if (tPend || !S) return; tPend = setTimeout(() => { tPend = null; if (S) pintarFechas(); }, 250); };
    const obrero = async () => {
      while (cola.length && S && S.sid === s.id) {
        const e = cola.shift(), k = claveSCL(s.id, e); curso.add(k);
        try { const r = await Geo.nubesSectorEscena(e, s, dil); cache[k] = r ? +r.pct.toFixed(1) : null; } catch (er) { cache[k] = null; }
        curso.delete(k); if (S && S.escaneo) S.escaneo.hechas++; refrescar();
      }
    };
    await Promise.all([obrero(), obrero(), obrero()]);
    if (S) { S.escaneo = null; pintarFechas(); }
  }
  function filasFechas() {
    const s = sector(), cal = new Set(fechasCalc(s.id)), mapa = new Map();
    (S.escenas || []).forEach(e => mapa.set(e.fecha, { fecha: e.fecha, esc: e, nubes: e.nubes, cubre: e.cubre, scl: sclDe(s.id, e) }));
    cal.forEach(f => { const r = mapa.get(f) || { fecha: f, esc: null, nubes: (A.P.ndvi.mapas[f].escena || {}).nubes, cubre: true }; r.calc = true; r.nubesSec = nubesSector(s.id, f); mapa.set(f, r); });
    const v = [...mapa.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
    if (S.orden === 'nubes') v.sort((a, b) => (pctFila(a) ?? 1e3) - (pctFila(b) ?? 1e3) || b.fecha.localeCompare(a.fecha));
    return v;
  }
  const chipNubes = p => p == null ? '' : `<span class="chip ${p < 10 ? 'verde' : p < 40 ? 'sol' : 'coral'} sm">${n0(p, 0)} %</span>`;
  function pintarFechas() {
    const box = $('#sp-fechas'); if (!box || !S) return; const s = sector(), todas = filasFechas();
    const sug = sugerida(todas.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)).map(r => ({ fecha: r.fecha, nubes: pctFila(r) ?? (r.esc && r.esc.assets && r.esc.assets.SCL && r.scl === undefined ? null : r.nubes) }))), hayCalc = todas.some(r => r.calc);
    const filas = S.soloDesp ? todas.filter(r => { const p = pctFila(r); return p == null || p < 10; }) : todas;
    const esc_ = S.escaneo ? `<small class="muted"> · leyendo nubes del sector ${S.escaneo.hechas}/${S.escaneo.total}…</small>` : '';
    const ctl = `<div class="row wrap pc-fila"><label class="fld inline"><span>Período</span><select data-sp-d>${[[60, 'últimos 60 días'], [120, 'últimos 120 días'], [240, 'últimos 240 días'], [365, 'último año']].map(([d, t]) => `<option value="${d}" ${S.dias === d ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="fld inline"><span>Orden</span><select data-sp-o><option value="fecha" ${S.orden === 'fecha' ? 'selected' : ''}>Más recientes primero</option><option value="nubes" ${S.orden === 'nubes' ? 'selected' : ''}>Menos nubes primero</option></select></label><label class="chk sm"><input type="checkbox" data-sp-desp ${S.soloDesp ? 'checked' : ''}><span>Solo despejadas (&lt; 10 % en el sector)</span></label><label class="chk sm"><input type="checkbox" data-sp-todos ${S.solo ? '' : 'checked'}><span>Calcular todos los sectores de la finca (más lento)</span></label></div>`;
    let cuerpo;
    if (S.buscando && !todas.length) cuerpo = '<p class="muted small">Buscando imágenes Sentinel-2 L2A del catálogo…</p>';
    else if (!todas.length) cuerpo = `<p class="muted small">${S.error ? 'No se pudo consultar el catálogo: ' + esc(S.error) + '. ' : 'No hay imágenes Sentinel-2 en el período. '}Prueba otro período.</p>`;
    else cuerpo = `${sug && !hayCalc ? `<div class="aviso agua small">Este sector aún no tiene mapas. Sugerida: <b>${sug.fecha}</b> (${n0(sug.nubes, 0)} % de nubes ${S.escaneo || sclDeAlguna(todas) ? 'en el sector' : 'en la escena'}).</div>` : ''}${esc_}<div class="tabla-wrap alto"><table class="tbl compacta sp-tbl"><thead><tr><th>Fecha</th><th>Nubes escena</th><th>Nubes sector</th><th></th></tr></thead><tbody>${filas.map(r => {
      const calc = S.calculando === r.fecha, ver = S.fecha === r.fecha, p = pctFila(r), pendiente = !r.calc && r.esc && r.esc.assets && r.esc.assets.SCL && r.scl === undefined;
      return `<tr class="${ver ? 'sel' : ''}"><td>${r.fecha}${sug && sug.fecha === r.fecha ? ' <span class="chip verde sm" title="Más reciente con menos de 10 % de nubes dentro del sector">sugerida</span>' : ''}${r.cubre === false ? ' <span title="La escena no cubre todo el sector">⚠</span>' : ''}</td><td>${r.nubes != null ? n0(r.nubes, 0) + ' %' : '–'}</td><td>${p != null ? chipNubes(p) : pendiente ? '<span class="muted">…</span>' : S.nublada && S.nublada[r.fecha] != null ? n0(S.nublada[r.fecha], 0) + ' %' : '<span class="muted">–</span>'}</td><td>${S.nublada && S.nublada[r.fecha] != null && !r.calc ? '<span class="chip coral sm">Sin píxeles</span>' : r.calc ? `<span class="chip verde sm">Calculada</span> ${ver ? '' : `<button class="btn sm" data-sp-ver="${r.fecha}">Ver</button>`}` : r.esc ? `<button class="btn sm ${sug && sug.fecha === r.fecha ? 'primary' : ''}" data-sp-calc="${r.fecha}" ${S.calculando ? 'disabled' : ''}>${calc ? '…' : 'Calcular'}</button>` : ''}</td></tr>`;
    }).join('')}</tbody></table></div>${S.soloDesp && !filas.length ? '<p class="muted small">Ninguna fecha despejada en el período; desmarca el filtro o amplía el período.</p>' : ''}`;
    box.innerHTML = ctl + cuerpo + `<div id="sp-prog"></div>`;
    $('[data-sp-d]', box).onchange = e => { S.dias = +e.target.value; S.escenas = null; buscarEscenas(); };
    $('[data-sp-o]', box).onchange = e => { S.orden = e.target.value; pintarFechas(); };
    $('[data-sp-desp]', box).onchange = e => { S.soloDesp = e.target.checked; pintarFechas(); };
    $('[data-sp-todos]', box).onchange = e => { S.solo = !e.target.checked; };
    $$('[data-sp-ver]', box).forEach(b => b.onclick = () => { S.fecha = b.dataset.spVer; pintar(); pintarFechas(); });
    $$('[data-sp-calc]', box).forEach(b => b.onclick = () => calcular(b.dataset.spCalc));
  }
  const sclDeAlguna = filas => filas.some(r => r.scl != null);
  async function calcular(fecha) {
    if (!S || S.calculando) return; const s = sector(), r = filasFechas().find(x => x.fecha === fecha); if (!r || !r.esc) return;
    S.calculando = fecha; pintarFechas();
    const prog = (pct, t) => { const b = $('#sp-prog'); if (b && S) b.innerHTML = `<div class="bar"><i style="width:${pct.toFixed(0)}%"></i></div><small>${fecha}: ${esc(t)}</small>`; };
    prog(3, 'conectando con la imagen…'); const t0 = performance.now();
    try {
      const sectores = S.solo ? [s] : A.P.sectores;
      const res = await Geo.indicesEscena(r.esc, sectores, A.P.ndvi.indicesSel || ['ndvi'], t => { const mm = /(\d+) de (\d+)/.exec(t); prog(mm ? 8 + +mm[1] / +mm[2] * 72 : 6, t); }, A.opcionesCalcFecha(fecha, S.escenas));
      prog(88, 'agrupando por silueta (k-medias óptimo)…'); await new Promise(r_ => setTimeout(r_, 15));
      const d = res.porSector[s.id];
      if (!d || d.vals.length < 3) { S.nublada = S.nublada || {}; S.nublada[fecha] = d && d.total ? d.nubes / d.total * 100 : 100; toast(`${fecha}: el sector no tiene píxeles sin nubes (${n0(S.nublada[fecha], 0)} % cubierto). Prueba otra fecha.`, 'error'); }
      else {
        A.registrarNDVI(res, 'Sentinel-2'); const mp = A.P.ndvi.mapas[res.fecha]; if (mp) mp.escena = Object.assign({ id: r.esc.id, tile: r.esc.tile, nubes: r.esc.nubes }, res.proc ? { fuente: res.proc.src, producto: res.proc.prod, baseline: res.proc.bl, verificado: res.proc.ver } : {});
        if (d.margen && d.margen.sinMargen) toast(`${fecha}: con margen de ${n0(d.margen.pedido, 0)} m quedaban menos de 10 píxeles; se usó el sector completo sin margen.`, 'error');
      }
      A.cambio(); if (!S) return; if (d && d.vals.length >= 3) { S.cambio = true; S.fecha = res.fecha; } prog(100, `listo en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) { console.error(e); toast(`${fecha}: ${e.message}`, 'error'); }
    if (!S) return; S.calculando = null; await pintar(); pintarFechas();
  }
})(window);
