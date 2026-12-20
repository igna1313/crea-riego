/* Water Budget · Vistas: Inicio, Mapa, Sectores, Satélite NDVI, Suelo CEM */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, C = root.Charts;
  const { $, $$, esc, n0, hm, ico, fld, toast, modal, confirmar, pedirArchivo } = A;
  const COL = A.COL = Tema.pal; // paleta de series de los gráficos de la interfaz (v2.17: depende del tema elegido en Mi cuenta → Apariencia)
  const ESTR = A.ESTR = { completo: '100% ETc', rdc: 'RDC por variedad', rds: 'RDS', personalizada: 'Personalizada' };
  const mesesTemp = A.mesesTemp = () => { const out = []; let d = A.P.finca.inicio.slice(0, 7) + '-01'; while (d <= A.P.finca.fin) { out.push(+d.slice(5, 7)); d = E.addDays(d, E.daysInMonth(d)); } return out; };
  const semanaHoy = A.semanaHoy = () => { const R = A.R; if (!R) return 0; const hoy = new Date().toISOString().slice(0, 10); const i = R.semanas.findIndex(w => hoy >= w.inicio && hoy <= w.fin); return i < 0 ? (hoy < R.semanas[0].inicio ? 0 : R.semanas.length - 1) : i; };
  const card = (titulo, cuerpo, o) => `<section class="card ${o && o.cls || ''}" ${o && o.id ? `id="${o.id}"` : ''}>${titulo ? `<div class="card-h"><h3>${titulo}</h3>${o && o.acc ? `<div class="card-acc">${o.acc}</div>` : ''}</div>` : ''}${cuerpo}</section>`;
  A.card = card;
  const cab = (titulo, sub, acc) => `<div class="vh"><div><h2>${titulo}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${acc ? `<div class="vh-acc">${acc}</div>` : ''}</div>`;
  A.cab = cab;
  const sinSectores = () => `<div class="vacio">${ico('sectores', 'xl')}<h3>Aún no tienes sectores</h3><p>Dibuja tus sectores de riego en el mapa o agrégalos manualmente.</p><div class="row"><a class="btn primary" href="#campo">Ir al mapa</a><a class="btn" href="#sectores">Agregar manualmente</a></div></div>`;
  A.sinSectores = sinSectores;

  /* ================= INICIO ================= */
  A.vistas.inicio = {
    render(el) {
      const P = A.P, R = A.R, u = P.usuario || {};
      const hora = new Date().getHours(), saludo = hora < 12 ? 'Buenos días' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';
      if (!P.sectores.length) {
        el.innerHTML = `<div class="hero"><div><h2>${saludo}${u.nombre ? ', ' + esc(u.nombre.split(' ')[0]) : ''}</h2><p>Bienvenido a Water Budget. En unos pasos tendrás tu programa de riego de la temporada.</p></div></div>
        ${P.finca.ubicada === false && A.cardUbicar ? A.cardUbicar() : ''}
        <div class="pasos">${pasos().map((p, i) => `<a class="paso ${p.ok ? 'ok' : ''}" href="#${p.v}"><span class="num">${p.ok ? ico('ok') : i + 1}</span><div><b>${p.t}</b><small>${p.d}</small></div></a>`).join('')}</div>
        ${card('¿Quieres ver cómo funciona?', `<p>Carga un viñedo de ejemplo en el Valle del Limarí (12 sectores, 33 ha, Chardonnay, Pinot Noir y Malbec) con clima, NDVI, CEM y una sonda sintéticos. Luego puedes borrarlo y crear el tuyo.</p><div class="row wrap"><button class="btn primary" id="btn-proto">Importar mi planilla (TESIS_EXCEL .xlsx)</button><button class="btn" id="btn-demo">Ejemplo sintético con mapa, NDVI y sonda</button></div><p class="muted small">"Importar mi planilla" lee tu archivo TESIS_EXCEL (.xlsx) en este navegador y arma la finca con sus sectores, el clima, el NDVI y la oferta de la hoja OFERTA_2. El archivo no se sube a ningún servidor.</p>`, { cls: 'destacado' })}`;
        $('#btn-demo').onclick = cargarDemo; $('#btn-proto').onclick = cargarPrototipo; if (A.enlazarUbicar) A.enlazarUbicar(el); return;
      }
      el.innerHTML = `<div class="hero"><div><h2>${saludo}${u.nombre ? ', ' + esc(u.nombre.split(' ')[0]) : ''}</h2><p>${esc(P.finca.nombre)} · ${P.sectores.length} sectores · ${n0(E.sum(P.sectores.map(s => +s.areaHa || 0)), 1)} ha · estrategia <b>${ESTR[P.demanda.estrategia] || ''}</b></p></div><div class="hero-acc"><a class="btn" href="#programa">${ico('programa')} Ver programa</a></div></div>
      ${P.finca.ubicada === false && A.cardUbicar ? A.cardUbicar() : ''}${card('Esta semana', '<div data-out="semana"></div>', { acc: '<a href="#programa" class="link">Programa completo →</a>' })}
      ${A.ahoraCard ? A.ahoraCard() : ''}<div data-out="kpis" class="kpis"></div>
      <div class="grid2">
        ${card('Oferta y demanda de agua por semana', '<div data-out="ch-main"></div><p class="muted small">Barras: agua que llega al predio (canal y pozo). Líneas: demanda de las viñas según cada estrategia y el riego propuesto por la plataforma.</p>', { cls: 'span2' })}
        ${card('Recomendaciones', '<div data-out="recs"></div>')}
      </div>
      ${pasos().some(p => !p.ok) ? card('Completa tu información', `<div class="pasos mini">${pasos().map((p, i) => `<a class="paso ${p.ok ? 'ok' : ''}" href="#${p.v}"><span class="num">${p.ok ? ico('ok') : i + 1}</span><div><b>${p.t}</b><small>${p.d}</small></div></a>`).join('')}</div>`) : ''}`;
      if (A.enlazarUbicar) A.enlazarUbicar(el);
      this.salidas(el); if (A.llenarAhora) A.llenarAhora(el);
    },
    salidas(el) {
      const R = A.R; if (!R) return;
      const sim = R.sim, est = R.estrategias;
      const disponible = sim.canal + sim.pozo;
      const cob = sim.cobertura, colC = cob >= 0.995 ? COL.riego : cob >= 0.85 ? COL.eto : COL.deficit;
      const o = $('[data-out="kpis"]', el);
      if (o) o.innerHTML = `
        <div class="kpi agua">${ico('agua')}<div><small>Agua disponible en la temporada</small><b>${n0(disponible)} m³</b><span>${n0(sim.canal)} m³ canal${sim.pozo > 0 ? ` + ${n0(sim.pozo)} m³ pozo` : ''}</span></div></div>
        <div class="kpi coral">${ico('demanda')}<div><small>Demanda de las viñas</small><b>${n0(R.dem.total)} m³</b><span>${ESTR[A.P.demanda.estrategia]} · ${n0(R.dem.total / Math.max(1, E.sum(R.dem.sectores.map(s => s.area))) / 10)} mm</span></div></div>
        <div class="kpi ring-k">${C.ring(cob, colC, 96)}<div><small>Cobertura de la demanda</small><b style="color:${colC}">${cob >= 0.995 ? 'Alcanza' : cob >= 0.85 ? 'Ajustado' : 'Falta agua'}</b><span>${sim.deficit > 1 ? 'Déficit ' + n0(sim.deficit) + ' m³' : 'Sobran ' + n0(sim.sobrante) + ' m³'}</span></div></div>
        <div class="kpi verde">${ico('balance')}<div><small>Comparación de estrategias</small><div class="mini-est">${['completo', 'rdc', 'rds'].map(k => `<div><span>${ESTR[k]}</span><b>${Math.round(est[k].sim.cobertura * 100)}%</b></div>`).join('')}</div></div></div>`;
      const ch = $('[data-out="ch-main"]', el);
      if (ch) C.chart(ch, {
        x: R.semanas.map(w => w.corta), xFull: R.semanas.map(w => `${w.label} · ${E.fmtCorta(w.inicio)} a ${E.fmtCorta(w.fin)}`), height: 300, yLabel: 'm³ por semana', stacked: true, unit: 'm³',
        series: [
          { name: 'Canal', type: 'bar', color: COL.agua, values: sim.rows.map(r => r.canal) },
          { name: 'Pozo', type: 'bar', color: COL.pozo, values: sim.rows.map(r => r.pozo) },
          { name: 'Demanda 100% ETc', type: 'line', color: COL.demanda, values: est.completo.dem.totalSem },
          { name: 'Demanda RDC', type: 'line', color: COL.rdc, dash: '6 4', values: est.rdc.dem.totalSem },
          { name: 'Demanda RDS', type: 'line', color: COL.rds, dash: '2 4', values: est.rds.dem.totalSem },
          { name: 'Riego propuesto', type: 'line', color: COL.riego, width: 3.4, values: R.optim.sim.rows.map(r => r.riego) }
        ]
      });
      const rc = $('[data-out="recs"]', el);
      if (rc) rc.innerHTML = recsHTML(R.recomendaciones.slice(0, 4));
      const sm = $('[data-out="semana"]', el);
      // v2.41.1 · lo que se aplica esta semana: ajuste del productor > plan práctico (tiempo mínimo por riego) > plan de la tesis (misma agua)
      const planSemana = (s, i, w) => {
        const x = s.semanas[i], aj = ((A.P.programa || {}).ajustes || {})[s.id + '|' + i], a = aj && isFinite(+aj.riegos) && isFinite(+aj.tRiego) ? aj : null, pr = !a && x.practico ? x.practico : null;
        const riegos = a ? Math.round(+a.riegos) : pr ? pr.riegos : x.riegos, tRiego = a ? +a.tRiego : pr ? pr.tRiego : x.tRiego;
        const frec = pr ? E.frecuenciaEntera({ riegos: pr.riegos, dias: pr.frec.dias, offsets: pr.frec.offsets, inicio: w.inicio }) : E.frecuenciaPlan(x, w.inicio, a);
        return { riegos, tRiego, frec, pr, aj: !!a, m3: a ? riegos * tRiego * (s.pp || 0) * (s.area || 0) * 10 : x.m3 };
      };
      if (sm) { const i = semanaHoy(), w = R.semanas[i]; sm.innerHTML = `<p class="muted">${w.label} · ${E.fmtCorta(w.inicio)} al ${E.fmtCorta(w.fin)}</p><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Riegos esta semana</th><th>Frecuencia <i class="q" tabindex="0" data-tip="${esc(E.NOTA_FRECUENCIA)}">?</i></th><th>Tiempo c/u</th><th>m³ esta semana</th></tr></thead><tbody>${R.prog.map(s => { const x = s.semanas[i], v = planSemana(s, i, w); return `<tr><td><i class="dot" style="background:${Geo.colorVariedad(s.variedad)}"></i>${esc(s.nombre)}</td><td>${v.riegos || '–'}</td><td class="td-frec">${v.riegos ? E.frecuenciaHtml(v.frec, { sinN: true }) : '–'}</td><td>${hm(v.tRiego)} h${v.pr ? `<br><small class="muted">Tesis: ${x.riegos} × ${hm(x.tRiego)}</small>` : ''}${v.aj ? '<br><span class="chip sm sol">Ajustado</span>' : ''}${x.recorte && x.recorte < 0.995 ? `<br><small class="muted" title="El agua disponible no alcanza para la demanda completa: el plan optimizado acorta cada riego. Revisa Agua disponible y Balance.">Recortado al ${Math.round(x.recorte * 100)} %</small>` : ''}</td><td>${n0(v.m3)}</td></tr>`; }).join('')}</tbody></table></div><p class="muted small frec-nota" data-frec-nota><i class="q" tabindex="0" data-tip="${esc(E.NOTA_FRECUENCIA)}">?</i> La planilla calcula la frecuencia como promedio (días de la semana ÷ riegos), por eso puede dar 1,8 días. En el campo se riega en días enteros: ${(() => { const L = R.prog.filter(s => planSemana(s, i, w).riegos > 0).map(s => { const f = planSemana(s, i, w).frec; return `${esc(s.nombre)}: ${f.riegos} riego${f.riegos === 1 ? '' : 's'}, ${f.cada}, en estos días ${f.diasTxt}`; }); return L.length ? 'esta semana son ' + L.join(' · ') + '.' : 'esta semana no hay riegos.'; })()}</p>`; }
    }
  };
  function recsHTML(recs) { return recs.length ? `<div class="recs">${recs.map(r => `<div class="rec ${r.tipo}"><b>${esc(r.titulo)}</b><p>${esc(r.texto)}</p></div>`).join('')}</div>` : '<p class="muted">Sin recomendaciones por ahora.</p>'; }
  A.recsHTML = recsHTML;
  function pasos() {
    const P = A.P;
    return [
      { v: 'inicio', t: 'Ubica tu predio', d: 'Busca un lugar, usa tus coordenadas o márcalo en el mapa', ok: P.finca.ubicada !== false, ancla: 'card-ubicar' },
      { v: 'campo', t: 'Dibuja tu campo', d: 'Busca tu predio en el mapa satelital y dibuja los sectores', ok: P.sectores.length > 0 },
      { v: 'sectores', t: 'Completa los sectores', d: 'Variedad, marco de plantación, goteros', ok: P.sectores.length > 0 && P.sectores.every(s => s.variedad && s.areaHa > 0) },
      { v: 'clima', t: 'Carga el clima', d: A.estacionPendiente && A.estacionPendiente(P) ? 'Confirma la estación asignada a tu predio' : 'Estación del predio o estación virtual', ok: A.climaListo ? A.climaListo(P) : (P.clima.dias || []).length > 30 },
      { v: 'agua', t: 'Ingresa tu agua', d: 'Acciones, prorrata/desmarque, pozo y tranque', ok: !!P._aguaRevisada },
      { v: 'satelite', t: 'NDVI satelital', d: 'Vigor por sector con Sentinel-2', ok: Object.keys(P.ndvi.porSector || {}).length > 0 }
    ];
  }
  async function cargarDemo() {
    const P = S.demo(); P.usuario = A.P.usuario; P._aguaRevisada = true;
    await A.abrirProyecto(P, true); toast('Ejemplo cargado. Explora cada sección del menú.');
  }
  A.cargarDemo = cargarDemo;
  /** v2.25: la planilla ya no viaja con la aplicación. Se lee el .xlsx del usuario en su navegador (nada se sube a ningún servidor). */
  async function leerPlanilla(f) {
    if (!f) return null;
    if (!/\.xlsx?$/i.test(f.name)) throw new Error('Elige el archivo de la planilla en formato .xlsx (TESIS_EXCEL).');
    if (f.size > 25e6) throw new Error('El archivo es demasiado grande para ser la planilla.');
    toast('Leyendo la planilla…');
    await root.IO.loadScript('vendor/xlsx.full.min.js');
    const buf = await f.arrayBuffer(), r = root.PlanillaXlsx.convertir(root.XLSX, buf);
    root.PROTOTIPO = r.PROTOTIPO; A.temp.valRef = r.REF; A.temp.valOut = null;
    return r;
  }
  A.leerPlanilla = leerPlanilla;
  async function cargarPrototipo() {
    const f = await A.pedirArchivo('.xlsx'); if (!f) return;
    try { await leerPlanilla(f); } catch (e) { return toast('No se pudo leer la planilla: ' + e.message, 'error'); }
    const P = S.prototipo(); if (!P) return toast('No se encontraron los datos de la planilla', 'error');
    P.usuario = A.P.usuario; await A.abrirProyecto(P, true);
    toast(`Planilla importada: ${P.sectores.length} sectores, clima ${P.clima.dias[0].fecha.slice(0, 4)}–${P.clima.dias[P.clima.dias.length - 1].fecha.slice(0, 4)} y oferta. Dibuja los polígonos en "Mapa" cuando quieras.`);
  }
  A.cargarPrototipo = cargarPrototipo;

  /* ================= MAPA ================= */
  function sueloObsoleto() { const P = A.P; if (P.cem) P.cem.grilla = null; P.zonasPix = null; }
  A.sueloObsoleto = sueloObsoleto;
  function mapCallbacks() {
    return {
      onCreate: async gj => {
        const area = Geo.areaHa(gj);
        const nombre = 'Sector ' + (A.P.sectores.length + 1);
        A.temp.nuevo = { nombre, variedad: (A.P.sectores[A.P.sectores.length - 1] || {}).variedad || 'Chardonnay', prioridad: 2 };
        const v = await modal({
          titulo: 'Nuevo sector de riego', html: `<p class="muted">Superficie dibujada: <b>${n0(area, 2)} ha</b></p><div class="fgrid">${fld('Nombre del sector', 'nombre', { type: 'text', obj: A.temp.nuevo })}${fld('Variedad', 'variedad', { options: S.VARIEDADES, obj: A.temp.nuevo })}${fld('Prioridad de riego', 'prioridad', { options: [[1, 'Alta'], [2, 'Media'], [3, 'Baja']], numSel: true, obj: A.temp.nuevo, help: 'Si falta agua, los sectores de prioridad baja se recortan primero.' })}</div>`,
          botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Guardar sector', v: 'ok', cls: 'primary' }], onOpen: w => A.enlazar(w, A.temp.nuevo, () => { })
        });
        if (v !== 'ok') return;
        const s = S.sectorNuevo(Object.assign({}, A.temp.nuevo, { geom: gj, areaHa: +area.toFixed(3) }));
        A.P.sectores.push(s); sueloObsoleto(); if (A.alCambiarSectores) A.alCambiarSectores(); if (A.bitacora) A.bitacora('sectores', `Dibujó el sector «${s.nombre}» (${s.areaHa} ha)`); Geo.dibujarSectores(A.P.sectores); A.cambio(); refrescarLista(); toast('Sector agregado: ' + s.nombre);
      },
      onEdit: (id, gj) => { const s = A.P.sectores.find(x => x.id === id); if (!s) return; s.geom = gj; if (!s.areaManual) s.areaHa = +Geo.areaHa(gj).toFixed(3); sueloObsoleto(); if (A.bitacora) A.bitacora('sectores', `Editó el polígono de «${s.nombre}» (${s.areaHa} ha)`); A.cambio(); refrescarLista(); },
      onRemove: id => { A.borrarSector(id, { yaQuitadoDelMapa: true }); },
      onMenu: (id, e) => A.menuSector(id, e),
      onClick: (id, e) => { A.temp.secSel = id; const it = $(`.sec-item[data-id="${id}"]`); if (it) { $$('.sec-item').forEach(x => x.classList.remove('sel')); it.classList.add('sel'); it.scrollIntoView({ block: 'nearest' }); } if (!A.abrirSector) return; const mostrar = A.temp.clicPix && modoVer() !== 'ninguna' && e && e.latlng; if (!mostrar) { A.abrirSector(id); return; } Promise.resolve(A.temp.clicPix(e)).then(ok => { if (!ok) A.abrirSector(id); }); }
    };
  }
  async function montarMapa(holder) {
    try {
      holder.innerHTML = '<div class="map-load">Cargando mapa satelital…</div>';
      await Geo.ensureProj4();
      await Geo.initMap(holder, { lat: +A.P.finca.lat || -30.71, lon: +A.P.finca.lon || -71.35 }, mapCallbacks());
      const ld = holder.querySelector('.map-load'); if (ld) ld.remove();
      Geo.dibujarSectores(A.P.sectores);
      if (A.P.sectores.some(s => s.geom)) Geo.encuadrar(); else Geo.irA(+A.P.finca.lat, +A.P.finca.lon, 15);
      pintarCapas(false);
      if (A.pintarPuntosMapa) A.pintarPuntosMapa();
      if (A.activarClicUbicar) A.activarClicUbicar();
      return true;
    } catch (e) {
      console.error(e);
      holder.innerHTML = `<div class="map-load error">${ico('campo', 'xl')}<b>No se pudo cargar el mapa</b><span>Revisa tu conexión a internet. Mientras tanto puedes agregar sectores manualmente en "Sectores de riego".</span></div>`;
      return false;
    }
  }
  A.montarMapa = montarMapa;
  /** Color de un grupo de k-medias: rojo = menor vigor … verde = mayor (los grupos vienen ordenados por NDVI) */
  const RAMPA5 = ['#d7262b', '#f18a26', '#f7d83a', '#7cc243', '#1b8a4b'];
  /** Color de un grupo de k-medias (rojo = menor vigor … verde oscuro = mayor): rampa fija de 5 colores repartida según k (k=2: rojo/verde oscuro, k=3: rojo/amarillo/verde oscuro) */
  A.colorCluster = (c, k) => RAMPA5[k > 1 ? Math.max(0, Math.min(4, Math.round(c * 4 / (k - 1)))) : 3];
  /** Color de una zona: capas CEM → paleta según la media de la zona; índices de vegetación → rampa de vigor por orden */
  A.colorZona = (cap, ver, si, c, k) => { if (cap && cap.tipo === 'cem' && cap.colorMedia) { const m = cap.mediaZona(ver, si, c); if (m != null && isFinite(m)) return cap.colorMedia(m, ver === 'campo' ? null : si); } return A.colorCluster(c, k); };
  const rampaDe = D => D && (D.rampa === 'agua' || (E.PALETAS && E.PALETAS[D.rampa])) ? D.rampa : undefined;
  function entradaSerie(sid, f) { const r = (A.P.ndvi.porSector || {})[sid]; return r && r.serie ? r.serie.find(x => x.fecha === f) : null; }
  A.entradaSerie = entradaSerie;
  /** Modo de visualización normalizado: valores | grupos (silueta por sector) | campo (segmentos de todo el campo) | zonas | ninguna */
  function modoVer() { const v = A.temp.verCapa || 'valores'; return v === 'ndvi' ? 'valores' : v === 'clusters' ? 'grupos' : v === 'cem' ? 'valores' : v; }
  /**
   * Descriptor de la capa elegida (índice satelital de una fecha o capa de CEM): una sola forma de datos para pintar,
   * etiquetar y consultar. pix = [[x, y, iSector]]; vals; labels (grupos por sector); labelsCampo (segmentos del campo).
   */
  function capaActual(op) {
    const P = A.P; op = op || {};
    if (!op.fecha && A.temp.fuenteMapa === 'cem' && A.cemDescriptor) { const d = A.cemDescriptor(); if (d) return d; }
    const f = op.fecha || ultimaFechaMapa(), m = f && P.ndvi.mapas[f]; if (!m) return null;
    const ik = op.indice && (op.indice === 'ndvi' || (m.ind && m.ind[op.indice])) ? op.indice : A.indiceMapa(m), D = E.INDICES[ik], arr = ik !== 'ndvi' && m.ind && m.ind[ik];
    return {
      tipo: 'indice', clave: ik, D, fecha: f, epsg: m.epsg, res: m.res, sids: m.sids,
      pix: m.pix.map(p => [p[0], p[1], p[4]]), vals: m.pix.map((p, i) => arr ? arr[i] : p[2]),
      labels: A.gruposMapa(m, ik), labelsCampo: m.grCampo && m.grCampo[ik] ? m.grCampo[ik].labels : null, resumenCampo: m.grCampo && m.grCampo[ik],
      sector: sid => { const r = entradaSerie(sid, f); if (!r) return null; return { media: ik === 'ndvi' ? r.ndviMedio : (r.ind && r.ind[ik] ? r.ind[ik].media : null), grupos: A.grupoDe(r, ik), nubosa: r.nubosa, ndviDom: r.ndviDom }; },
      kcEtiqueta: ik === 'ndvi'
    };
  }
  A.capaActual = capaActual;
  /**
   * Zonas continuas de una capa: etiquetas de grupo (por sector) o de segmento (campo) suavizadas con E.suavizarZonas, más el resumen
   * de cada zona y sus contornos. La silueta original no se toca. Se guarda en m.grSuave (propiedad no enumerable: no se persiste
   * ni infla el proyecto; los mapas viejos se calculan al vuelo la primera vez).
   */
  const zonasCache = new WeakMap();
  function zonasDe(cap, ver) {
    if (estiloSuave()) { const z = zonasSuaves(cap, ver); if (z) return z; }
    const lab = ver === 'campo' ? cap.labelsCampo : cap.labels; if (!lab) return null;
    const m = cap.tipo === 'indice' && A.P.ndvi.mapas[cap.fecha], clave = (ver === 'campo' ? 'campo:' : 'grupos:') + cap.clave;
    if (m && !m.grSuave) Object.defineProperty(m, 'grSuave', { value: {}, writable: true, configurable: true, enumerable: false });
    const hit = m ? m.grSuave[clave] : (zonasCache.get(lab) || {})[ver];
    if (hit && hit.res === cap.res) return hit;
    const l2 = E.suavizarZonas(cap.pix, lab, cap.res, { pasadas: 2, minPx: 4 });
    const z = { res: cap.res, lab: l2, zonas: E.resumenZonas(cap.pix, l2, cap.vals, cap.res), segs: E.bordesZonas(cap.pix, l2, cap.res) };
    if (m) m.grSuave[clave] = z; else zonasCache.set(lab, Object.assign(zonasCache.get(lab) || {}, { [ver]: z }));
    return z;
  }
  /* ---------- Zonas suaves (cadena tipo QGIS en el navegador) ----------
   * Por sector: grilla de 10 m (píxeles Sentinel-2) → gaussiano normalizado (σ píxeles) → bilineal a ≤ ~250 mil celdas en el bbox
   * → umbrales de k-medias 1D (puntos medios entre medias) → mayoría + islas (sieve) → imagen recortada al polígono.
   * Los valores salen siempre de los píxeles leídos; lo interpolado solo se usa para dibujar. */
  const SUAVE = { maxCeldas: 250000, mayoriaM: 3 };
  const suaveCfg = () => ({ sigma: A.temp.sigma ?? 1, islaM2: A.temp.islaM2 ?? 300 });
  const estiloSuave = () => A.temp.estilo !== 'pix';
  const LUT = (() => { const t = new Uint8ClampedArray(256 * 3); for (let i = 0; i < 256; i++) { const m = /(\d+),(\d+),(\d+)/.exec(C.rampa(i / 255)); t[i * 3] = +m[1]; t[i * 3 + 1] = +m[2]; t[i * 3 + 2] = +m[3]; } return t; })();
  const lutDe = rp => { if (!rp) return LUT; const t = new Uint8ClampedArray(768); for (let i = 0; i < 256; i++) { const m = /(\d+),(\d+),(\d+)/.exec(C.rampa(i / 255, rp)); t[i * 3] = +m[1]; t[i * 3 + 1] = +m[2]; t[i * 3 + 2] = +m[3]; } return t; };
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
  function cacheDe(cap, tipoClave) {
    const m = cap.tipo === 'indice' && A.P.ndvi.mapas[cap.fecha];
    if (m) { if (!m.grSuave) Object.defineProperty(m, 'grSuave', { value: {}, writable: true, configurable: true, enumerable: false }); return { get: k => m.grSuave[k], set: (k, v) => { m.grSuave[k] = v; return v; } }; }
    const obj = cap.vals; if (!zonasCache.has(obj)) zonasCache.set(obj, {});
    const o = zonasCache.get(obj); return { get: k => o[k], set: (k, v) => { o[k] = v; return v; } };
  }
  /** Superficie fina de un sector (gauss normalizado + bilineal), con la geometría que la ubica en el mapa. null si el sector no tiene polígono o píxeles */
  function superficieSector(cap, si, idx, sec, sigma) {
    const pr = Geo.projector(cap.epsg), res = cap.res, rings = Geo.anillos(sec.geom);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    idx.forEach(i => { const p = cap.pix[i]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    const w = Math.round((x1 - x0) / res) + 1, h = Math.round((y1 - y0) / res) + 1, g = new Float32Array(w * h).fill(NaN);
    idx.forEach(i => { const p = cap.pix[i]; g[Math.round((p[1] - y0) / res) * w + Math.round((p[0] - x0) / res)] = cap.vals[i]; });
    const gs = E.gaussNorm(g, w, h, sigma);
    const bb = Geo.bboxGeoms([sec.geom]), [O, S, Eo, N] = [bb[0], bb[1], bb[2], bb[3]];
    const P00 = pr.fwd(O, N), P10 = pr.fwd(Eo, N), P01 = pr.fwd(O, S);
    const Wm = Math.hypot(P10[0] - P00[0], P10[1] - P00[1]), Hm = Math.hypot(P01[0] - P00[0], P01[1] - P00[1]);
    const f = Math.max(1, Math.sqrt(Wm * Hm / SUAVE.maxCeldas)), W = Math.max(2, Math.ceil(Wm / f)), H = Math.max(2, Math.ceil(Hm / f));
    const dXu = (P10[0] - P00[0]) / W, dYu = (P10[1] - P00[1]) / W, dXv = (P01[0] - P00[0]) / H, dYv = (P01[1] - P00[1]) / H;
    const cx = P00[0] + 0.5 * dXu + 0.5 * dXv, cy = P00[1] + 0.5 * dYu + 0.5 * dYv;
    const aff = [dXu / res, dXv / res, (cx - x0) / res, dYu / res, dYv / res, (cy - y0) / res];
    const field = E.remuestrearBilineal(gs, w, h, W, H, aff);
    // polígono en píxeles del lienzo (lon/lat lineal: sobre el bbox de un sector el error es despreciable)
    const path = rings.map(r => r.map(([lo, la]) => [(lo - O) / (Eo - O) * W, (N - la) / (N - S) * H]));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx2 = cv.getContext('2d', { willReadFrequently: true });
    cx2.beginPath(); path.forEach(r => { r.forEach(([u, v], j) => j ? cx2.lineTo(u, v) : cx2.moveTo(u, v)); cx2.closePath(); }); cx2.fillStyle = '#000'; cx2.fill();
    const al = cx2.getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H); for (let i = 0; i < mask.length; i++) { mask[i] = al[i * 4 + 3] > 0 ? 1 : 0; if (!mask[i]) field[i] = NaN; }
    // inversa de (u,v) → (X,Y) para ubicar píxeles originales y etiquetas
    const det = dXu * dYv - dXv * dYu;
    const aUV = (X, Y) => { const a = X - cx, b = Y - cy; return [(a * dYv - b * dXv) / det, (b * dXu - a * dYu) / det]; };
    const uvXY = (u, v) => [cx + u * dXu + v * dXv, cy + u * dYu + v * dYv];
    return { W, H, f, field, mask, path, aUV, uvXY, aff, g0: { x0, y0, w, h }, bounds: [[S, O], [N, Eo]] };
  }
  const aLienzo = (W, H) => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv; };
  /** Pinta rgba en un lienzo, lo recorta al polígono del sector y devuelve una URL de imagen */
  function recortarAUrl(sf, rgba) {
    const a = aLienzo(sf.W, sf.H); a.getContext('2d').putImageData(new ImageData(rgba, sf.W, sf.H), 0, 0);
    const b = aLienzo(sf.W, sf.H), c = b.getContext('2d'); c.imageSmoothingEnabled = true; c.beginPath();
    sf.path.forEach(r => { r.forEach(([u, v], j) => j ? c.lineTo(u, v) : c.moveTo(u, v)); c.closePath(); }); c.clip(); c.drawImage(a, 0, 0);
    return b.toDataURL('image/png');
  }
  function sectoresDe(cap) { const por = cap.sids.map(() => []); cap.pix.forEach((p, i) => { if (p[2] >= 0 && p[2] < por.length && cap.vals[i] != null && isFinite(cap.vals[i])) por[p[2]].push(i); }); return por; }
  /** Superficies finas de todos los sectores de la capa (en caché por fecha / índice / σ) */
  function superficiesDe(cap) {
    const cfg = suaveCfg(), ch = cacheDe(cap), clave = `fino:${cap.clave}:${cap.sigma ?? cfg.sigma}`, hit = ch.get(clave);
    if (hit && hit.res === cap.res && hit.n === cap.pix.length) return hit.sup;
    const por = sectoresDe(cap), sup = cap.sids.map((sid, si) => { const sec = A.P.sectores.find(s => s.id === sid); return sec && sec.geom && por[si].length >= 3 ? Object.assign(superficieSector(cap, si, por[si], sec, cap.sigma ?? cfg.sigma), { idx: por[si] }) : null; });
    ch.set(clave, { res: cap.res, n: cap.pix.length, sup }); return sup;
  }
  /**
   * Zonas suaves de una capa por grupos (silueta, por sector) o por segmentos del campo. Devuelve el mismo formato que zonasDe
   * ({lab por píxel original, zonas por sector con media/área/punto de etiqueta}) más imgs (relleno) y contornos (líneas finas).
   * La media de cada zona usa los píxeles Sentinel originales que caen en ella, no la superficie interpolada.
   */
  function zonasSuaves(cap, ver) {
    const lab = ver === 'campo' ? cap.labelsCampo : cap.labels; if (!lab) return null;
    const cfg = suaveCfg(), ch = cacheDe(cap), clave = `zs:${ver}:${cap.clave}:${cap.sigma ?? cfg.sigma}:${cfg.islaM2}:${cap.paleta || ''}:${cap.escala || ''}`, hit = ch.get(clave);
    if (hit && hit.res === cap.res && hit.n === cap.pix.length) return hit;
    const sup = superficiesDe(cap), kSec = cap.sids.map(sid => { const x = cap.sector(sid); return x && x.grupos ? x.grupos.k : 1; });
    const kCampo = cap.resumenCampo ? cap.resumenCampo.k : 1 + Math.max(0, ...lab.filter(x => x != null));
    const zlab = new Array(cap.pix.length).fill(null), zonas = [], imgs = [], contornos = [], fino = [];
    let umbCampo = null;
    if (ver === 'campo') umbCampo = umbralesGuardados(cap.resumenCampo, cap) || umbralesDeEtiquetas(cap, lab, cap.pix.map((p, i) => i));
    sup.forEach((sf, si) => {
      if (!sf) return;
      const gx = cap.sector(cap.sids[si]); let L, k;
      if (cap.suaveEtiquetas) { // zonas de temporada (multivariables): etiquetas alisadas, no umbrales de un solo valor
        k = (cap.kSec && cap.kSec[si]) || cap.k; const g0 = sf.g0, gl = new Int16Array(g0.w * g0.h).fill(-1); // v2.20: «Vigor + CEM» trae k propio por sector
        sf.idx.forEach(i => { const p = cap.pix[i]; if (lab[i] != null) gl[Math.round((p[1] - g0.y0) / cap.res) * g0.w + Math.round((p[0] - g0.x0) / cap.res)] = lab[i]; });
        L = E.etiquetasSuaves(gl, g0.w, g0.h, k, cfg.sigma, sf.W, sf.H, sf.aff, sf.mask);
      } else {
        const ub = ver === 'campo' ? umbCampo : (umbralesGuardados(gx && gx.grupos, cap) || umbralesDeEtiquetas(cap, lab, sf.idx)); if (!ub) return;
        k = ver === 'campo' ? kCampo : kSec[si];
        L = E.clasificarUmbrales(sf.field, ub.umbrales); if (ub.ids.some((c, j) => c !== j)) L = L.map(v => v < 0 ? -1 : ub.ids[v]);
      }
      L = E.sieve(L, sf.W, sf.H, { radio: Math.max(1, Math.round(SUAVE.mayoriaM / sf.f)), pasadas: 1, minCeldas: Math.round(cfg.islaM2 / (sf.f * sf.f)) });
      // imagen de relleno y contornos
      const rgba = new Uint8ClampedArray(sf.W * sf.H * 4), cols = []; for (let c = 0; c < Math.max(k, 8); c++) cols[c] = hexRgb(A.colorZona(cap, ver, si, c, k));
      for (let i = 0; i < L.length; i++) if (L[i] >= 0) { const c = cols[L[i]] || cols[0]; rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = 255; }
      const lin = new Uint8ClampedArray(sf.W * sf.H * 4), W = sf.W, H = sf.H;
      for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const q = j * W + i, c = L[q]; if (c < 0) continue; if ((L[q + 1] >= 0 && L[q + 1] !== c) || (L[q + W] >= 0 && L[q + W] !== c)) for (const z of [q, q + 1, q + W]) { lin[z * 4] = 18; lin[z * 4 + 1] = 48; lin[z * 4 + 2] = 42; lin[z * 4 + 3] = 215; } }
      imgs.push({ url: recortarAUrl(sf, rgba), bounds: sf.bounds, sid: cap.sids[si] }); contornos.push({ url: recortarAUrl(sf, lin), bounds: sf.bounds, sid: cap.sids[si] });
      // estadística con los píxeles originales
      const mp = new Map();
      (ver === 'campo' ? sf.idx : sf.idx).forEach(i => { const p = cap.pix[i], [u, v] = sf.aUV(p[0], p[1]), ii = Math.floor(u), jj = Math.floor(v); if (ii < 0 || jj < 0 || ii >= W || jj >= H || L[jj * W + ii] < 0) return; const c = L[jj * W + ii]; zlab[i] = c; let z = mp.get(c); if (!z) { z = { c, sector: si, n: 0, suma: 0, min: Infinity, max: -Infinity }; mp.set(c, z); } const x = cap.vals[i]; z.n++; z.suma += x; z.min = Math.min(z.min, x); z.max = Math.max(z.max, x); });
      const celdas = new Map(); for (let i = 0; i < L.length; i++) if (L[i] >= 0) celdas.set(L[i], (celdas.get(L[i]) || 0) + 1);
      const arr = []; mp.forEach(z => { z.media = z.suma / z.n; delete z.suma; z.areaHa = (celdas.get(z.c) || 0) * sf.f * sf.f / 10000; const pt = E.puntoInteriorGrilla(L, W, H, z.c); if (pt) { const [X, Y] = sf.uvXY(pt[0] + 0.5, pt[1] + 0.5); z.x = X; z.y = Y; } arr.push(z); });
      zonas[si] = arr.sort((a, b) => a.c - b.c); fino[si] = { L, sf };
    });
    return ch.set(clave, { res: cap.res, n: cap.pix.length, lab: zlab, zonas, segs: [], imgs, contornos, fino, suave: true });
  }
  /** Umbrales exactos del agrupamiento (en el espacio de los valores suavizados) cuando se agrupó con el mismo σ que usa el mapa: las zonas dibujadas coinciden con los clusters */
  function umbralesGuardados(g, cap) {
    if (!g || !g.umb || !(g.sig > 0) || Math.abs(g.sig - (cap.sigma ?? suaveCfg().sigma)) > 1e-9 || g.umb.length !== Math.max(0, g.k - 1)) return null;
    return { ids: Array.from({ length: g.k }, (_, j) => j), umbrales: g.umb };
  }
  /** Umbrales (puntos medios entre medias consecutivas de cada grupo, con los valores originales) y los ids de grupo presentes */
  function umbralesDeEtiquetas(cap, lab, idx) {
    const s = new Map();
    idx.forEach(i => { const c = lab[i], v = cap.vals[i]; if (c == null || v == null || !isFinite(v)) return; const a = s.get(c) || [0, 0]; a[0] += v; a[1]++; s.set(c, a); });
    const ids = [...s.keys()].sort((a, b) => s.get(a)[0] / s.get(a)[1] - s.get(b)[0] / s.get(b)[1]); if (!ids.length) return null;
    return { ids, umbrales: E.umbralesMedias(ids.map(c => s.get(c)[0] / s.get(c)[1])) };
  }
  /** Valores en rampa continua suavizada: una imagen por sector con la superficie fina (lo, hi = escala) */
  function imagenesValores(cap, lo, hi, norm) {
    const sup = superficiesDe(cap), lut = lutDe(rampaDe(cap.D)), imgs = [];
    sup.forEach((sf, si) => {
      if (!sf) return; const rgba = new Uint8ClampedArray(sf.W * sf.H * 4);
      for (let i = 0; i < sf.field.length; i++) { const v = sf.field[i]; if (!isFinite(v)) continue; const q = Math.round(Math.max(0, Math.min(1, norm ? norm(v, si) : (v - lo) / (hi - lo))) * 255); rgba[i * 4] = lut[q * 3]; rgba[i * 4 + 1] = lut[q * 3 + 1]; rgba[i * 4 + 2] = lut[q * 3 + 2]; rgba[i * 4 + 3] = 255; }
      imgs.push({ url: recortarAUrl(sf, rgba), bounds: sf.bounds, sid: cap.sids[si] });
    });
    return imgs;
  }
  /**
   * Pinta en el mapa la capa elegida. mostrar: texto = cambia el modo ('valores'|'grupos'|'campo'|'zonas'|'ninguna');
   * false = no muestra nada. Devuelve datos para la leyenda.
   */
  function pintarCapas(mostrar) {
    if (!Geo.map) return null;
    if (typeof mostrar === 'string') A.temp.verCapa = mostrar;
    const ver = mostrar === false ? 'ninguna' : modoVer();
    ['ndvi', 'clusters', 'zonas', 'cem', 'bordes'].forEach(k => { Geo.mostrarCapa(k, false); if (k === 'ndvi' || k === 'clusters' || k === 'bordes') Geo.capaImagenes(k, [], false); });
    Geo.capaSinDato(null);
    const cap = ver === 'zonas' || ver === 'ninguna' ? null : capaActual();
    let info = { ver, hay: false, cap };
    if (cap && ver === 'valores') {
      const pix = cap.pix.map((p, i) => ({ x: p[0], y: p[1], v: cap.vals[i] })).filter(p => p.v != null && isFinite(p.v));
      let [lo, hi] = cap.D.rango;
      if ((A.temp.escalaAjustada || cap.tipo === 'cem') && pix.length > 10) { const vs = pix.map(p => p.v); lo = E.quantile(vs, 0.02); hi = E.quantile(vs, 0.98); if (hi - lo < 1e-6) { const c = (hi + lo) / 2, d = Math.max(Math.abs(c) * 0.01, 0.01); lo = c - d; hi = c + d; } }
      const nf = cap.tipo === 'cem' && cap.norm ? cap.norm : null;
      if (estiloSuave()) Geo.capaImagenes('ndvi', imagenesValores(cap, lo, hi, nf), true, true);
      else Geo.capaPixeles('ndvi', cap.pix.map((p, i) => ({ x: p[0], y: p[1], v: cap.vals[i], s: p[2] })).filter(p => p.v != null && isFinite(p.v)), cap.epsg, cap.res, p => C.rampa(nf ? nf(p.v, p.s) : (p.v - lo) / (hi - lo), rampaDe(cap.D)), true);
      info = { ver, hay: true, cap, D: cap.D, lo, hi };
    } else if (cap && ver === 'grupos') {
      const zs = zonasDe(cap, 'grupos');
      if (zs) {
        const kSec = cap.sids.map(sid => { const x = cap.sector(sid); return x && x.grupos ? x.grupos.k : 1; });
        if (zs.suave) { Geo.capaImagenes('clusters', zs.imgs, true, true); Geo.capaImagenes('bordes', zs.contornos, A.temp.contornos !== false, false, -1); }
        else { Geo.capaPixeles('clusters', cap.pix.map((p, i) => ({ x: p[0], y: p[1], c: zs.lab[i], s: p[2] })).filter(p => p.c != null), cap.epsg, cap.res, p => A.colorZona(cap, 'grupos', p.s, p.c, kSec[p.s]), true); Geo.capaLineas('bordes', zs.segs, cap.epsg, A.temp.contornos !== false); }
        info = { ver, hay: true, cap, D: cap.D, zs };
      } else info = { ver, hay: false, cap, D: cap.D, sinGrupos: true };
    } else if (cap && ver === 'campo') {
      const zs = zonasDe(cap, 'campo');
      if (zs) {
        const k = cap.resumenCampo ? cap.resumenCampo.k : 1 + Math.max(0, ...cap.labelsCampo.filter(x => x != null));
        if (zs.suave) { Geo.capaImagenes('clusters', zs.imgs, true, true); Geo.capaImagenes('bordes', zs.contornos, A.temp.contornos !== false, false, -1); }
        else { Geo.capaPixeles('clusters', cap.pix.map((p, i) => ({ x: p[0], y: p[1], c: zs.lab[i] })).filter(p => p.c != null), cap.epsg, cap.res, p => A.colorZona(cap, 'campo', 0, p.c, k), true); Geo.capaLineas('bordes', zs.segs, cap.epsg, A.temp.contornos !== false); }
        info = { ver, hay: true, cap, D: cap.D, k, zs };
      } else info = { ver, hay: false, cap, D: cap.D, sinCampo: true };
    } else if (ver === 'zonas' && A.P.zonasPix && A.P.zonasPix.labels) {
      const z = A.P.zonasPix;
      Geo.capaPixeles('zonas', z.pix.map((p, i) => ({ x: p[0], y: p[1], z: z.labels[i] })).filter(p => p.z != null && p.z >= 0), z.epsg, z.res, p => C.CLUSTER_COLORS[(p.z + 2) % 7], true);
      info = { ver, hay: true, zonas: z };
    }
    info.huecos = info.hay && cap && cap.tipo === 'indice' && A.P.ndvi.mapas[cap.fecha] ? Geo.capaSinDato(A.P.ndvi.mapas[cap.fecha], A.P.sectores) : 0;   // v2.36: rayado gris donde no hay dato
    Geo.rellenoSectores(info.hay ? 0 : 0.12);
    pintarEtiquetas(info);
    return info;
  }
  A.pintarCapas = pintarCapas;
  Object.assign(A, { zonasSuaves, imagenesValores, zonasDe, superficiesDe, recortarAUrl, lutDe, hexRgb, rampaDe });
  /** Kc ← NDVI de un NDVI dominante, con el tope Kc máximo del proyecto */
  A.kcDeNDVI = v => v == null || !isFinite(v) ? null : E.clamp(E.kcNDVI(v, A.P.demanda.ndviKc), 0, A.P.demanda.kcMax ?? 1.6);
  /** Texto "Datos por sector": NDVI → NDVI medio, Kc←NDVI (del NDVI del grupo dominante) y ha en todos los modos; otros índices → valor del índice y ha. null = sin dato */
  A.etiquetaSector = function (s, x, cap, ver) {
    const ha = s.areaHa || Geo.areaHa(s.geom), haTxt = `${n0(ha, 2)} ha`, dec = cap.tipo === 'cem' ? 1 : 2;
    if (cap.clave === 'ndvi' && cap.tipo !== 'cem') {
      if (x.media == null && x.ndviDom == null) return null; const g = x.grupos, kc = A.kcDeNDVI(x.ndviDom);
      const l1 = `NDVI ${n0(x.media ?? x.ndviDom, 2)}${kc != null ? ` · Kc←NDVI ${n0(kc, 2)}` : ''}`, l2 = ver === 'grupos' && g ? `${g.k > 1 ? `k=${g.k} · S ${n0(g.silueta, 2)}` : '1 grupo'}${x.ndviDom != null ? ` · dom. ${n0(x.ndviDom, 2)}` : ''}<br>` : '';
      return `${l1}<br>${l2}${haTxt}`;
    }
    if (ver === 'grupos' && x.grupos) { const g = x.grupos; return `${g.k > 1 ? `k=${g.k} · S ${n0(g.silueta, 2)}<br>` : '1 grupo<br>'}${cap.D.nombre} ${n0(g.domMedia, dec)} · ${haTxt}`; }
    if (x.media == null) return null; return `${cap.D.nombre} ${n0(x.media, dec)}<br>${haTxt}`;
  };
  /** Datos de cada sector escritos sobre el mapa (valor medio, o k y silueta) y, en grupos, una etiqueta por zona ("Z1 · 0,62") */
  async function pintarEtiquetas(info) {
    const P = A.P, cap = info.cap;
    if (!info.hay || !cap || A.temp.etiquetas === false || !['valores', 'grupos', 'campo'].includes(info.ver)) { Geo.etiquetasSectores([], false); return; }
    const items = P.sectores.filter(s => s.geom).map(s => {
      const x = cap.sector(s.id), c = Geo.centroide(s.geom); if (!x || !c) return null;
      let det = A.etiquetaSector(s, x, cap, info.ver); if (det == null) return null;
      return { lat: c[1], lon: c[0], html: `<b>${esc(s.nombre)}</b><br>${det}${x.nubosa ? '<br><i>nublada</i>' : ''}` };
    }).filter(Boolean);
    if (info.ver === 'grupos' && info.zs) {
      await Geo.ensureProj4();
      const pr = Geo.projector(cap.epsg), dec = cap.tipo === 'cem' ? 1 : 2;
      info.zs.zonas.forEach(zs => (zs || []).forEach(z => { if (z.x == null || z.n < 2) return; const [lo, la] = pr.inv(z.x, z.y); items.push({ lat: la, lon: lo, clase: 'etq-zona', html: `Z${z.c + 1} · ${n0(z.media, dec)}` }); }));
    }
    Geo.etiquetasSectores(items, true);
  }
  /** Índice que se muestra en el mapa (si la fecha no lo tiene, NDVI) */
  A.indiceMapa = function (m) { const k = A.temp.indiceMapa || 'ndvi'; return k === 'ndvi' || (E.INDICES[k] && m && m.ind && m.ind[k]) ? k : 'ndvi'; };
  /* ---------- Cobertura y compuesto temporal (v2.36.1) ---------- */
  /** Cobertura (0–1) del sector sid en el mapa m: píxeles con dato (de la fecha, del compuesto o interpolados) sobre los píxeles del sector sin el margen interior. null = el mapa no registra cobertura (importado o antiguo) */
  function coberturaSector(m, sid) { const c = m && m.cob && m.cob[sid]; if (!c) return null; const den = c.t - (c.b || 0); return den > 0 ? Math.min(1, c.v / den) : null; }
  /** Fecha por defecto del mapa: la más reciente con cobertura ≥ 95 % en TODOS los sectores indicados (por defecto, todos los que tienen polígono); si ninguna llega, la de mayor cobertura mínima (a igualdad, la más reciente). null si ningún mapa registra cobertura */
  A.fechaMejorCobertura = function (sids) {
    const P = A.P, mp = (P && P.ndvi && P.ndvi.mapas) || {}, ids = sids || (P.sectores || []).filter(s => s.geom).map(s => s.id), ks = Object.keys(mp).sort().reverse();
    let mejor = null, mejorC = -1;
    for (const f of ks) {
      const m = mp[f]; if (!m || !m.cob || !Object.keys(m.cob).length) continue;
      const cs = ids.map(id => coberturaSector(m, id)), c = cs.some(x => x == null) ? 0 : Math.min(...cs);
      if (c >= 0.95) return f; if (c > mejorC + 1e-9) { mejorC = c; mejor = f; }
    }
    return mejor;
  };
  A.coberturaSector = coberturaSector;
  /** Resumen del compuesto de un mapa (todo el campo o un sector): {total, principal, fechas:[{fecha, n}], interp} según el código de fecha de cada píxel (p[5]) */
  A.compuestoResumen = function (m, sid) {
    if (!m || !m.pix || !m.pix.length) return null; const si = sid ? m.sids.indexOf(sid) : -1, fu = m.fu || [], cuenta = {}; let total = 0, prin = 0, interp = 0;
    m.pix.forEach(p => { if (sid && p[4] !== si) return; total++; const c = p[5] || 0; if (c < 0) interp++; else if (c > 0 && fu[c - 1]) cuenta[fu[c - 1]] = (cuenta[fu[c - 1]] || 0) + 1; else prin++; });
    return total ? { total, principal: prin, fechas: Object.keys(cuenta).sort().map(f => ({ fecha: f, n: cuenta[f] })), interp } : null;
  };
  /** Texto «Compuesto: 92 % fecha X, 8 % fecha Y» (vacío si todo salió de la fecha principal) */
  A.compuestoTxt = function (m, sid, fechaPrincipal) {
    const r = A.compuestoResumen(m, sid); if (!r || (!r.fechas.length && !r.interp)) return '';
    const pc = n => Math.max(n > 0 && n / r.total * 100 < 1 ? 1 : 0, Math.round(n / r.total * 100)) + ' %';
    const partes = [`${pc(r.principal)} fecha ${fechaPrincipal || ''}`.trim()].concat(r.fechas.map(q => `${pc(q.n)} fecha ${q.fecha}`)); if (r.interp) partes.push(`${pc(r.interp)} interpolado`);
    return 'Compuesto: ' + partes.join(', ');
  };
  function ultimaFechaMapa() { const ks = Object.keys(A.P.ndvi.mapas || {}).sort(); return A.temp.fechaMapa && A.P.ndvi.mapas[A.temp.fechaMapa] ? A.temp.fechaMapa : (A.fechaMejorCobertura() || ks[ks.length - 1]); }
  A.ultimaFechaMapa = ultimaFechaMapa;

  /** Resumen de zonas en la leyenda: por banda de vigor (menor / intermedio / mayor dentro de cada sector), media del índice y % de la superficie */
  function resumenZonasHtml(info) {
    const cap = info.cap, ks = cap.sids.map(sid => { const x = cap.sector(sid); return x && x.grupos ? x.grupos.k : 1; }), ag = [{ n: 0, s: 0 }, { n: 0, s: 0 }, { n: 0, s: 0 }];
    info.zs.zonas.forEach((zs, si) => (zs || []).forEach(z => { const k = ks[si] || 1, a = ag[k < 2 ? 1 : z.c === 0 ? 0 : z.c >= k - 1 ? 2 : 1]; a.n += z.n; a.s += z.n * z.media; }));
    const tot = ag[0].n + ag[1].n + ag[2].n; if (!tot) return '';
    const D = info.D, dec = cap.tipo === 'cem' ? 1 : 2, rp = rampaDe(D), col = [A.colorCluster(0, 2, rp), A.colorCluster(1, 3, rp), A.colorCluster(1, 2, rp)], nom = [D.bajo, 'intermedio', D.alto];
    return '<span class="muted">· zonas (media · superficie):</span>' + ag.map((a, j) => a.n ? `<span class="pc-g" title="Zonas de ${esc(nom[j])}: media y % de la superficie"><i style="background:${col[j]}"></i>${esc(nom[j])} ${n0(a.s / a.n, dec)} · ${n0(a.n / tot * 100, 0)} %</span>` : '').join('');
  }
  /**
   * Panel de capas (fecha, índices, capas de CEM, valores / grupos por silueta / segmentos del campo, zonas, escala, leyenda).
   * op.extras: ['zonas']; op.ninguna: permitir "sin capa"; op.soloCEM: mostrar solo capas de suelo.
   */
  function panelCapas(box, op) {
    op = op || {};
    if (!box) return;
    const P = A.P, ks = Object.keys(P.ndvi.mapas || {}).sort().reverse(), f = ultimaFechaMapa(), m = f && P.ndvi.mapas[f];
    const capasCEM = (P.cem && P.cem.capas || []).filter(c => P.cem.grilla && P.cem.grilla.vals && P.cem.grilla.vals[c.id]);
    if (op.soloCEM && capasCEM.length) A.temp.fuenteMapa = 'cem';
    if (A.temp.fuenteMapa === 'cem' && !capasCEM.length) A.temp.fuenteMapa = 'indice';
    if (A.temp.fuenteMapa !== 'cem' && !m && capasCEM.length) A.temp.fuenteMapa = 'cem';
    const fuente = A.temp.fuenteMapa === 'cem' ? 'cem' : 'indice', ver = modoVer();
    const idx = m && !op.soloCEM ? ['ndvi'].concat(E.INDICES_CLAVES.filter(k => k !== 'ndvi' && m.ind && m.ind[k])) : [];
    const cemSel = capasCEM.find(c => c.id === A.temp.cemSel) ? A.temp.cemSel : (capasCEM[0] || {}).id;
    const extras = (op.extras || []).filter(k => k !== 'zonas' || (P.zonasPix && P.zonasPix.labels));
    const btn = (id, txt, on, tt) => `<button class="btn sm ${on ? 'on' : ''}" data-pc="${id}" ${tt ? `title="${esc(tt)}"` : ''}>${txt}</button>`;
    const capaOn = ver !== 'zonas' && ver !== 'ninguna';
    const hayAlgo = idx.length || capasCEM.length;
    const cap = capaOn ? capaActual() : null;
    box.innerHTML = (hayAlgo ? `<div class="row wrap pc-fila">${ks.length && !op.soloCEM ? `<label class="fld inline"><span>Imagen</span><select data-pc-f>${ks.map(k => `<option value="${k}" ${k === f ? 'selected' : ''}>${k}${(P.ndvi.mapas[k].fuente || '').startsWith('Sentinel') ? ' · Sentinel-2' : ''}</option>`).join('')}</select></label>` : ''}
        <div class="chips">${idx.map(k => btn('i:' + k, E.INDICES[k].nombre, capaOn && fuente === 'indice' && A.indiceMapa(m) === k, E.INDICES[k].titulo)).join('')}${capasCEM.map(c => btn('c:' + c.id, 'CEM · ' + esc(c.nombre), capaOn && fuente === 'cem' && cemSel === c.id, 'Conductividad eléctrica aparente del suelo')).join('')}${extras.map(k => btn(k, 'Zonas de manejo', ver === k, 'Zonas que combinan CEM e índices (k por silueta)')).join('')}${op.ninguna ? btn('ninguna', 'Sin capa', ver === 'ninguna') : ''}</div>
        <div class="seg" role="group" aria-label="Qué mostrar">${btn('v:valores', 'Valores', ver === 'valores', 'Valor en cada píxel')}${btn('v:grupos', 'Grupos por sector', ver === 'grupos', 'k-medias dentro de cada sector; k elegido por coeficiente silueta')}${cap && cap.labelsCampo !== undefined ? btn('v:campo', 'Segmentos del campo', ver === 'campo', 'k-medias con todos los píxeles del campo; k elegido por coeficiente silueta') : ''}</div></div>`
      : `<div class="aviso agua small">Aún no hay capas para el mapa. Calcula índices en <a href="#satelite">Satélite · índices</a> o importa CEM en <a href="#suelo">Suelo · CEM</a>.</div>${op.ninguna ? `<div class="chips">${btn('ninguna', 'Sin capa', true)}</div>` : ''}`) +
      (hayAlgo ? `<div class="row wrap pc-fila"><div class="seg" role="group" aria-label="Estilo del mapa"><span class="muted small">Estilo:</span>${btn('s:suave', 'Zonas suaves', estiloSuave(), 'Superficie suavizada (gaussiano + bilineal), recortada al sector')}${btn('s:pix', 'Píxeles', !estiloSuave(), 'Píxeles Sentinel-2 de 10 m tal cual')}</div><label class="chk sm"><input type="checkbox" data-pc-cont ${A.temp.contornos === false ? '' : 'checked'}><span>Contornos</span></label></div>` : '') + `<div class="row wrap pc-fila"><div class="leyenda-ndvi" data-pc-ley></div>${hayAlgo ? `${hayAlgo && fuente === 'cem' && capasCEM.length ? `<label class="fld inline"><span>Paleta CEM</span><select data-pc-pal>${Object.entries(E.PALETAS).map(([k, q]) => `<option value="${k}" ${A.paletaCEM() === k ? 'selected' : ''}>${esc(q.nombre)}</option>`).join('')}</select></label>` : ''}${hayAlgo && fuente === 'cem' && capasCEM.length ? `<label class="fld inline"><span>Escala de color</span><select data-pc-escc>${[['sector', 'Por sector (recomendado)'], ['campo', 'Todo el campo'], ['cuantiles', 'Cuantiles del campo']].map(([k, t]) => `<option value="${k}" ${A.escalaCEM() === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}<label class="chk sm"><input type="checkbox" data-pc-esc ${A.temp.escalaAjustada ? 'checked' : ''}><span>Escala ajustada al campo</span></label><label class="chk sm"><input type="checkbox" data-pc-etq ${A.temp.etiquetas === false ? '' : 'checked'}><span>Datos por sector</span></label>` : ''}</div>`;
    const leyEscala = cap => !cap || cap.tipo !== 'cem' ? '' : cap.escala === 'sector' ? '<span class="muted">· cada sector tiene su propia escala (p2–p98 del sector); el valor real está en la etiqueta y el popup</span>' : cap.escala === 'cuantiles' ? '<span class="muted">· colores por cuantiles del campo (cada color = igual superficie)</span>' : '<span class="muted">· una sola escala para todo el campo</span>';
    const repintar = () => {
      const info = pintarCapas() || {}, lg = box.querySelector('[data-pc-ley]');
      if (!lg) return;
      const D = info.D, rp = D && D.rampa, uni = D && D.unidad ? ' ' + esc(D.unidad) : '';
      if (info.sinGrupos) lg.innerHTML = `<span class="aviso sol small">Esta capa no tiene grupos calculados. ${info.cap && info.cap.tipo === 'cem' ? 'Recalcula el CEM en Suelo.' : 'Vuelve a calcular la imagen en Satélite.'}</span>`;
      else if (info.sinCampo) lg.innerHTML = '<span class="aviso sol small">Sin segmentos del campo para esta capa.</span>';
      else if (!info.hay) lg.innerHTML = '';
      else if (info.ver === 'valores') { const gr = Array.from({ length: 11 }, (_, i) => C.rampa(i / 10, rampaDe(D))).join(','); lg.innerHTML = `<b>${esc(D.nombre)}</b><span>${n0(info.lo, 2)}</span><i style="background:linear-gradient(90deg,${gr})"></i><span>${n0(info.hi, 2)}${uni}</span>${leyEscala(info.cap)}`; }
      else if (info.cap && info.cap.tipo === 'cem' && (info.ver === 'grupos' || info.ver === 'campo')) { const gr = Array.from({ length: 11 }, (_, i) => C.rampa(i / 10, rampaDe(D))).join(','); lg.innerHTML = `<b>${info.ver === 'campo' ? `Segmentos ${esc(D.nombre)} · k=${info.k}` : 'Zonas ' + esc(D.nombre)}</b><span>${esc(D.bajo)} · ${n0(D.rango[0], 1)}</span><i style="background:linear-gradient(90deg,${gr})"></i><span>${n0(D.rango[1], 1)}${uni} · ${esc(D.alto)}</span><span class="muted">· cada zona se pinta con la paleta según su media · k por silueta</span>${leyEscala(info.cap)}<span class="muted">${info.ver === 'campo' && info.cap.resumenCampo ? ' (S ' + n0(info.cap.resumenCampo.silueta, 2) + ')' : ''}</span>`; }
      else if (info.ver === 'grupos' || info.ver === 'campo') lg.innerHTML = `<b>${info.ver === 'campo' ? `Segmentos ${esc(D.nombre)} · k=${info.k}` : 'Grupos ' + esc(D.nombre)}</b><span class="pc-g"><i style="background:${A.colorCluster(0, 2, rp)}"></i>${esc(D.bajo)}</span>${info.ver === 'campo' && info.k === 2 ? '' : `<span class="pc-g"><i style="background:${A.colorCluster(1, 3, rp)}"></i>intermedio</span>`}<span class="pc-g"><i style="background:${A.colorCluster(1, 2, rp)}"></i>${esc(D.alto)}</span><span class="muted">· k por silueta${info.ver === 'campo' && info.cap.resumenCampo ? ' (S ' + n0(info.cap.resumenCampo.silueta, 2) + ')' : ''}</span>${info.ver === 'grupos' ? resumenZonasHtml(info) : ''}`;
      else if (info.ver === 'zonas') lg.innerHTML = `<b>Zonas de manejo · k=${info.zonas.k}</b>${info.zonas.clusters.map((c, i) => `<span class="pc-g"><i style="background:${C.CLUSTER_COLORS[(i + 2) % 7]}"></i>Z${i + 1}</span>`).join('')}<span class="muted">· ${esc(info.zonas.vars.join(' + '))} · S ${n0(info.zonas.silueta, 2)}</span>`;
      const ct = info.hay && info.cap && info.cap.tipo === 'indice' ? A.compuestoTxt(P.ndvi.mapas[info.cap.fecha], null, info.cap.fecha) : '';
      if (ct) lg.insertAdjacentHTML('beforeend', `<span class="pc-g leyenda-compuesto" title="Cada píxel sin dato en la fecha elegida (nube, sombra, borde de escena) usa la observación válida más cercana en el tiempo; lo que aún falta se interpola entre los píxeles vecinos del sector. Las series y el Kc siguen usando la fecha principal."><i class="comp"></i>${esc(ct)}</span>`);   // v2.36.1
      if (info.hay && info.huecos) lg.insertAdjacentHTML('beforeend', `<span class="pc-g leyenda-sindato" title="Píxeles sin dato en la fecha: nube, sombra o fuera de la escena / del barrido de la órbita"><i class="rayado"></i>Sin dato: nube/borde de escena</span>`);   // v2.36
    };
    box.querySelectorAll('[data-pc]').forEach(b => b.onclick = () => {
      const v = b.dataset.pc, mv = modoVer(), capaModo = mv === 'zonas' || mv === 'ninguna' ? 'valores' : mv;
      if (v.startsWith('i:')) { A.temp.fuenteMapa = 'indice'; A.temp.indiceMapa = v.slice(2); A.temp.verCapa = capaModo; }
      else if (v.startsWith('c:')) { A.temp.fuenteMapa = 'cem'; A.temp.cemSel = v.slice(2); A.temp.verCapa = capaModo; }
      else if (v.startsWith('v:')) A.temp.verCapa = v.slice(2);
      else if (v.startsWith('s:')) A.temp.estilo = v.slice(2);
      else A.temp.verCapa = v;
      panelCapas(box, op); if (op.onCambio) op.onCambio();
    });
    const sf = box.querySelector('[data-pc-f]'); if (sf) sf.onchange = () => { A.temp.fechaMapa = sf.value; A.temp.fuenteMapa = 'indice'; panelCapas(box, op); if (op.onCambio) op.onCambio(); };
    const se = box.querySelector('[data-pc-esc]'); if (se) se.onchange = () => { A.temp.escalaAjustada = se.checked; repintar(); };
    const sec = box.querySelector('[data-pc-escc]'); if (sec) sec.onchange = () => { A.P.cem.escala = sec.value; A.cambio(); repintar(); if (op.onCambio) op.onCambio(); };
    const sp = box.querySelector('[data-pc-pal]'); if (sp) sp.onchange = () => { A.P.cem.paleta = sp.value; A.cambio(); repintar(); if (op.onCambio) op.onCambio(); };
    const sc = box.querySelector('[data-pc-cont]'); if (sc) sc.onchange = () => { A.temp.contornos = sc.checked; repintar(); };
    const st = box.querySelector('[data-pc-etq]'); if (st) st.onchange = () => { A.temp.etiquetas = st.checked; repintar(); };
    repintar();
    activarClicMapa();
  }
  A.panelCapas = panelCapas;
  /** Al tocar el mapa: valor del píxel, su grupo en el sector, su segmento del campo y la silueta */
  function activarClicMapa() {
    if (!Geo.map) return;
    if (A.temp.clicPix) Geo.map.off('click', A.temp.clicPix);
    A.temp.clicPix = async e => {
      const pm = Geo.map.pm;
      if (pm && ((pm.globalDrawModeEnabled && pm.globalDrawModeEnabled()) || (pm.globalEditModeEnabled && pm.globalEditModeEnabled()) || (pm.globalRemovalModeEnabled && pm.globalRemovalModeEnabled()))) return;
      const P = A.P, ver = modoVer();
      await Geo.ensureProj4();
      if (ver === 'zonas' && P.zonasPix && P.zonasPix.labels) {
        const z = P.zonasPix, [x, y] = Geo.projector(z.epsg).fwd(e.latlng.lng, e.latlng.lat), h = z.res / 2 + 0.01;
        const i = z.pix.findIndex(p => Math.abs(p[0] - x) <= h && Math.abs(p[1] - y) <= h); if (i < 0 || z.labels[i] == null || z.labels[i] < 0) return;
        const sec = P.sectores.find(s => s.id === z.sids[z.pix[i][2]]);
        L.popup({ maxWidth: 280 }).setLatLng(e.latlng).setContent(`<b>${esc(sec ? sec.nombre : 'Sector')}</b><br><small>Zona de manejo <b>Z${z.labels[i] + 1}</b> de ${z.k} · silueta ${n0(z.silueta, 2)}</small><table class="tbl compacta pop-ind"><tbody><tr><th>Variable</th><th>Valor</th></tr>${z.vars.map((v, j) => `<tr><td>${esc(v)}</td><td><b>${z.X[i] && z.X[i][j] != null ? n0(z.X[i][j], 3) : '–'}</b></td></tr>`).join('')}</tbody></table>${sec ? '<div class="pop-bt"><button type="button" class="btn sm" data-pp="sec">Abrir sector</button><button type="button" class="btn sm primary" data-pp="pm">Puntos de muestreo</button></div>' : ''}`).openOn(Geo.map);
        A.ligarPopupSector(sec);
        return true;
      }
      const cap = capaActual(); if (!cap) return;
      const [x, y] = Geo.projector(cap.epsg).fwd(e.latlng.lng, e.latlng.lat), h = cap.res / 2 + 0.01;
      const i = cap.pix.findIndex(p => Math.abs(p[0] - x) <= h && Math.abs(p[1] - y) <= h); if (i < 0) return;
      const sec = P.sectores.find(s => s.id === cap.sids[cap.pix[i][2]]), sx = sec && cap.sector(sec.id), g = sx && sx.grupos, c = cap.labels ? cap.labels[i] : null, D = cap.D;
      const esCEM = cap.tipo === 'cem', dec = esCEM ? 1 : 3, uni = D.unidad ? ' ' + esc(D.unidad) : '';
      const val = cap.vals[i] == null || !isFinite(cap.vals[i]) ? null : cap.vals[i];
      let zona = null, zver = ver === 'campo' ? 'campo' : 'grupos';
      try { const zs = zonasDe(cap, zver), lz = zs && zs.lab[i], zz = (zs && zs.zonas[cap.pix[i][2]]) || [], z = lz != null && zz.find(q => q.c === lz); if (z) zona = { lz, z, tot: E.sum(zz.map(q => q.areaHa)) || 0 }; } catch (er) { /* sin zonas */ }
      const fila = (t, v) => `<tr><th>${t}</th><td>${v}</td></tr>`, filas = [];
      filas.push(fila('Valor del píxel', val == null ? '–' : `<b>${n0(val, dec)}</b>${uni}`));
      { const mm = !esCEM && P.ndvi.mapas[cap.fecha], cd = mm && mm.pix[i] && mm.pix[i][5]; if (mm) filas.push(fila('Fecha del dato', cd < 0 ? '<b>interpolado</b> (promedio ponderado de los píxeles vecinos del sector)' : cd > 0 && mm.fu && mm.fu[cd - 1] ? `<b>${esc(mm.fu[cd - 1])}</b> (compuesto: observación válida más cercana)` : esc(cap.fecha))); }   // v2.36.1
      if (zona) {
        const z = zona.z, nom = zver === 'campo' ? `Segmento ${zona.lz + 1}` : `Z${zona.lz + 1}`;
        filas.push(fila('Zona', `<b>${nom}</b> · media ${n0(z.media, dec)}${uni} (${n0(z.min, 2)} a ${n0(z.max, 2)})`));
        filas.push(fila('Superficie', `${n0(z.areaHa, 2)} ha${zona.tot ? ` · ${n0(z.areaHa / zona.tot * 100, 0)} % del sector` : ''}`));
        if (cap.clave === 'ndvi' && !esCEM) { const kc = A.kcDeNDVI(z.media); if (kc != null) filas.push(fila('Kc ← NDVI de la zona', `<b>${n0(kc, 2)}</b>`)); }
      } else if (g && c != null && g.k > 1) filas.push(fila('Grupo', `${c + 1} de ${g.k} (${c === 0 ? esc(D.bajo) : c === g.k - 1 ? esc(D.alto) : 'intermedio'})`));
      if (g) filas.push(fila('Zonas del sector', g.k > 1 ? `k = ${g.k} · silueta ${n0(g.silueta, 2)}` : 'un solo grupo'));
      if (cap.labelsCampo && cap.labelsCampo[i] != null && ver === 'campo' && cap.resumenCampo) filas.push(fila('Campo', `k = ${cap.resumenCampo.k} · silueta ${n0(cap.resumenCampo.silueta, 2)}`));
      const tit = `${esc(sec ? sec.nombre : 'Sector')}${cap.fecha ? ' · ' + esc(cap.fecha) : ''} · ${esc(D.nombre)}`;
      A.temp.secSel = sec && sec.id;
      L.popup({ maxWidth: 300 }).setLatLng(e.latlng).setContent(`<div class="pop-pix"><b>${tit}</b><table class="pop-ind"><tbody>${filas.join('')}</tbody></table>${sec ? '<div class="pop-bt"><button type="button" class="btn sm" data-pp="sec">Abrir sector</button><button type="button" class="btn sm primary" data-pp="pm">Puntos de muestreo</button></div>' : ''}</div>`).openOn(Geo.map);
      A.ligarPopupSector(sec);
      return true;
    };
    Geo.map.on('click', A.temp.clicPix);
  }
  A.activarClicMapa = activarClicMapa;
  /** Botones del popup de píxel: abrir el panel del sector (opcionalmente en su sección de muestreo) */
  A.ligarPopupSector = function (sec) {
    const pop = Geo.map && Geo.map._popup, el = pop && pop.getElement(); if (!el || !sec) return; A.temp.secSel = sec.id;
    el.querySelectorAll('[data-pp]').forEach(b => b.onclick = ev => { ev.stopPropagation(); Geo.map.closePopup(); A.abrirSector(sec.id, b.dataset.pp === 'pm' ? { seccion: 'muestreo' } : undefined); });
  };
  /** Botón «Puntos de muestreo» de la barra del mapa: abre el panel del sector seleccionado en esa sección */
  A.enlazarBtnMuestreo = function (el) {
    const b = el.querySelector('#b-pmmapa'); if (!b) return;
    b.onclick = () => {
      const con = A.P.sectores.filter(s => s.geom); let id = A.temp.secSel;
      if (!id || !con.some(s => s.id === id)) id = con.length === 1 ? con[0].id : null;
      if (!id) return toast(con.length ? 'Toca un sector en el mapa y luego este botón.' : 'Aún no hay sectores dibujados.', 'error');
      A.abrirSector(id, { seccion: 'muestreo' });
    };
  };
  function refrescarLista() {
    const l = $('#sec-lista'); if (!l) return;
    const P = A.P;
    l.innerHTML = P.sectores.length ? P.sectores.map(s => `<div class="sec-item" data-id="${s.id}"><i class="dot" style="background:${Geo.colorVariedad(s.variedad)}"></i><div class="grow"><b>${esc(s.nombre)}</b><small>${esc(s.variedad || '—')} · ${n0(s.areaHa, 2)} ha${s.geom ? '' : ' · sin polígono'}</small></div>${s.geom ? `<button class="icon-btn" data-zoom="${s.id}" title="Acercar">${ico('foco')}</button>` : ''}<button class="icon-btn" data-pmu="${s.id}" title="Puntos de muestreo" aria-label="Puntos de muestreo de ${esc(s.nombre)}">${ico('pin')}</button><button class="icon-btn" data-edit="${s.id}" title="Editar datos" aria-label="Editar datos de ${esc(s.nombre)}">${ico('editar')}</button>${s.geom ? `<button class="icon-btn" data-edg="${s.id}" title="Editar polígono (vértices)" aria-label="Editar polígono de ${esc(s.nombre)}">${ico('campo')}</button>` : ''}<button class="icon-btn" data-del="${s.id}" title="Eliminar" aria-label="Eliminar ${esc(s.nombre)}">${ico('basura')}</button></div>`).join('') + `<div class="tot">Total: <b>${n0(E.sum(P.sectores.map(s => +s.areaHa || 0)), 2)} ha</b></div>` : '<p class="muted">Usa el botón de polígono ⬠ del mapa (arriba a la izquierda) para dibujar cada sector. Haz clic en cada esquina y vuelve al primer punto para cerrar.</p>';
    $$('[data-pmu]', l).forEach(b => b.onclick = () => { A.temp.secSel = b.dataset.pmu; A.abrirSector(b.dataset.pmu, { seccion: 'muestreo' }); });
    $$('[data-zoom]', l).forEach(b => b.onclick = () => { const s = P.sectores.find(x => x.id === b.dataset.zoom); const bb = Geo.bboxGeoms([s.geom]); Geo.map.fitBounds([[bb[1], bb[0]], [bb[3], bb[2]]], { padding: [40, 40] }); });
    $$('[data-edit]', l).forEach(b => b.onclick = () => A.editarSectorDatos(b.dataset.edit));
    $$('[data-edg]', l).forEach(b => b.onclick = () => A.editarSectorGeom(b.dataset.edg));
    $$('[data-del]', l).forEach(b => b.onclick = () => A.borrarSector(b.dataset.del));
  }
  A.refrescarListaSectores = refrescarLista;
  A.vistas.campo = {
    render(el) {
      el.innerHTML = cab('Mapa y polígonos', 'Busca tu predio sobre imagen satelital y dibuja cada sector de riego, como en Auravant.') + `
      <div class="map-layout">
        <div class="card map-card"><div class="map-tools"><div class="search"><input id="q-lugar" placeholder="Buscar lugar o pegar coordenadas: -30.7144, -71.3546">${''}<button class="btn" id="b-buscar">${ico('lupa')}</button></div><button class="btn sm" id="b-pmmapa" title="Abre el panel del sector seleccionado en sus puntos de muestreo">${ico('pin')} Puntos de muestreo</button></div><div id="lugares" class="lugares"></div><div id="panel-capas" class="pc-campo"></div><div id="map-holder" class="map-holder"></div><p class="muted small">Toca un punto dentro de un sector para ver el dato del índice elegido en ese píxel.</p></div>
        <div class="card side"><div class="card-h"><h3>Sectores</h3></div><div id="sec-lista" class="sec-lista"></div>
          <div class="row wrap"><button class="btn sm" id="b-kml">${ico('subir')} Importar KML / GeoJSON</button><button class="btn sm" id="b-gj">${ico('bajar')} Exportar GeoJSON</button></div>
          <div class="aviso agua small"><b>Cómo dibujar:</b> ⬠ polígono o ▭ rectángulo. Con ✎ editas vértices (el área se actualiza sola) y con 🗑 borras un sector.</div>
        </div>
      </div>`;
      refrescarLista(); A.enlazarBtnMuestreo(el);
      montarMapa($('#map-holder')).then(ok => { if (!ok) return; if (!A.temp.verCapa) A.temp.verCapa = Object.keys(A.P.ndvi.mapas || {}).length || (A.P.cem && A.P.cem.grilla) ? 'valores' : 'ninguna'; A.panelCapas($('#panel-capas'), { extras: ['zonas'], ninguna: true }); });
      const buscar = async () => {
        const q = $('#q-lugar').value.trim(); if (!q) return;
        try {
          const res = await Geo.buscarLugar(q);
          if (res.length === 1 && res[0].nombre === 'Coordenadas') { Geo.irA(res[0].lat, res[0].lon, 17); $('#lugares').innerHTML = ''; if (A.P.finca.ubicada === false && !A.P.sectores.length && A.ubicarFinca) A.ubicarFinca(res[0].lat, res[0].lon); return; }
          $('#lugares').innerHTML = res.length ? res.map((r, i) => `<button class="lugar" data-i="${i}">${esc(r.nombre)}</button>`).join('') : '<span class="muted">Sin resultados</span>';
          $$('#lugares .lugar').forEach(b => b.onclick = async () => { const r = res[+b.dataset.i]; Geo.irA(r.lat, r.lon, 16); $('#lugares').innerHTML = ''; if (!A.P.sectores.length || await confirmar('¿Usar este punto como ubicación de la finca? (se usa para el clima y la ETo)', 'Usar ubicación')) { A.P.finca.lat = +r.lat.toFixed(6); A.P.finca.lon = +r.lon.toFixed(6); A.P.finca.ubicada = true; A.temp.estacionRevisada = null; if (A.actualizarEstacionAuto) A.actualizarEstacionAuto(); if (!A.P.finca.ubicacion) A.P.finca.ubicacion = r.nombre.split(',').slice(0, 2).join(','); A.cambio(); } });
        } catch (e) { toast(e.message, 'error'); }
      };
      $('#b-buscar').onclick = buscar; $('#q-lugar').onkeydown = e => { if (e.key === 'Enter') buscar(); };
      $('#b-kml').onclick = async () => {
        const f = await pedirArchivo('.kml,.geojson,.json'); if (!f) return;
        try {
          const pols = Geo.leerPoligonos(await IO.readText(f), f.name);
          if (!pols.length) return toast('No se encontraron polígonos en el archivo', 'error');
          pols.forEach(p => A.P.sectores.push(S.sectorNuevo({ nombre: p.nombre, geom: p.geom, areaHa: +Geo.areaHa(p.geom).toFixed(3), variedad: (p.props && (p.props.variedad || p.props.Variedad)) || 'Chardonnay' })));
          if (A.alCambiarSectores) A.alCambiarSectores(); Geo.dibujarSectores(A.P.sectores); Geo.encuadrar(); A.cambio(); refrescarLista(); toast(pols.length + ' sectores importados');
        } catch (e) { toast('No se pudo leer el archivo: ' + e.message, 'error'); }
      };
      $('#b-gj').onclick = () => { const fc = { type: 'FeatureCollection', features: A.P.sectores.filter(s => s.geom).map(s => ({ type: 'Feature', properties: { nombre: s.nombre, variedad: s.variedad, area_ha: s.areaHa }, geometry: s.geom })) }; IO.download((A.P.finca.nombre || 'sectores') + '.geojson', JSON.stringify(fc, null, 1), 'application/geo+json'); };
    }
  };

  /* ================= SECTORES ================= */
  /* v2.22: la tabla muestra lo esencial (COLS); el resto de las columnas (COLS_EXTRA) vive en la ficha de cada sector y sigue siendo editable */
  const COLS_ALL = [
    ['nombre', 'Nombre', 'text'], ['variedad', 'Variedad', 'sel', S.VARIEDADES], ['areaHa', 'Área (ha)', 'num'],
    ['entreHilera', 'Entre hilera (m)', 'num'], ['sobreHilera', 'Sobre hilera (m)', 'num'], ['distGotero', 'Dist. goteros (m)', 'num'], ['caudalGotero', 'Caudal gotero (L/h)', 'num'], ['lineasPorHilera', 'Líneas/hilera', 'num'],
    ['metodoKc', 'Método Kc', 'sel', [['tabla', 'Kc tabla (GDD)'], ['iaf', 'Kc por IAF'], ['ndvi', 'Kc por NDVI'], ['fi', 'Factor irrigación (sonda)'], ['manual', 'Kc mensual manual']]],
    ['prioridad', 'Prioridad', 'sel', [[1, 'Alta'], [2, 'Media'], [3, 'Baja']]], ['lamMaxRiego', 'Lámina máx./riego (mm)', 'num']
  ];
  const ESENCIAL = ['nombre', 'variedad', 'areaHa', 'metodoKc', 'prioridad'];
  const COLS = COLS_ALL.filter(c => ESENCIAL.includes(c[0])), COLS_EXTRA = COLS_ALL.filter(c => !ESENCIAL.includes(c[0]));
  const metodoRiegoOpts = () => [['', 'Sin definir (Ea general)']].concat(Object.entries(E.METODOS_RIEGO).map(([k, m]) => [k, m.n]));
  const celdaS = (s, [k, , t, op]) => t === 'sel' ? `<select data-s="${k}" ${k === 'prioridad' ? 'data-num' : ''}>${op.map(o => { const [v, tx] = Array.isArray(o) ? o : [o, o]; return `<option value="${v}" ${String(s[k]) === String(v) ? 'selected' : ''}>${tx}</option>`; }).join('')}</select>` : `<input data-s="${k}" ${t === 'num' ? 'type="number" step="any" min="0"' : 'type="text" maxlength="60"'} value="${esc(k === 'areaHa' ? (+s[k] || 0).toFixed(3) : s[k])}" ${k === 'lamMaxRiego' ? `placeholder="${A.P.programa.lamMaxRiego}"` : ''} ${k === 'areaHa' && s.geom && !s.areaManual ? 'title="Calculada desde el polígono"' : ''}>`;
  const extraS = s => `<div class="det-extra" data-sid="${s.id}"><h4>Equipo de riego y datos del sector</h4><div class="fgrid">${COLS_EXTRA.map(c => `<label class="fld"><span>${c[1]}</span>${celdaS(s, c)}</label>`).join('')}<label class="fld"><span>Precip. sistema</span><b data-o="pp">${n0(E.ppSistema(s), 2)} mm/h</b></label><label class="fld"><span>Plantas/ha</span><b data-o="ph">${n0(10000 / ((+s.entreHilera || 2.2) * (+s.sobreHilera || 0.8)))}</b></label><div class="fld"><span>Grupo</span>${s.grupoRiego ? `<span class="chip sm" title="Grupo de riego (Agrupar sectores)">${esc(s.grupoRiego)}</span>` : '<b>–</b>'}</div><div class="fld"><span>Zona</span>${s.zonaManejo ? `<span class="cl dom" style="--c:${C.CLUSTER_COLORS[(s.zonaManejo + 1) % 7]}">Z${s.zonaManejo}</span>` : '<b>–</b>'}</div></div>${A.operacionSectorHtml ? A.operacionSectorHtml(s) : ''}</div>`;
  A.vistas.sectores = {
    render(el) {
      const P = A.P;
      el.innerHTML = cab('Sectores de riego', 'Cada sector es una unidad de riego independiente. Completa su variedad, marco de plantación y equipo de riego.', `<button class="btn primary" id="b-add">${ico('mas')} Agregar sector</button>`) +
        (P.sectores.length >= 3 ? card('Agrupar sectores de riego', `<p class="muted small">Junta sectores parecidos por variedad, vigor y suelo (CEM) para regarlos como grupo. ${P.sectores.some(s => s.grupoRiego) ? 'Grupos de riego actuales: ' + [...new Set(P.sectores.map(s => s.grupoRiego).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map(g => `<span class="chip sm">${esc(g)}: ${P.sectores.filter(s => s.grupoRiego === g).map(s => esc(s.nombre)).join(', ')}</span>`).join(' ') : 'Aún no usas grupos de riego.'}</p><a class="btn sm" href="#agrupar">${ico('sectores')} Agrupar sectores</a>`) : '') +
        (P.sectores.length ? card('', `<div class="tabla-wrap"><table class="tbl edit"><thead><tr>${COLS.map(c => `<th>${c[1]}</th>`).join('')}<th>Método de riego</th><th></th></tr></thead><tbody>${P.sectores.map(s => `<tr data-id="${s.id}">${COLS.map(c => `<td>${celdaS(s, c)}</td>`).join('')}<td><select data-s="metodoRiego">${metodoRiegoOpts().map(([v, tx]) => `<option value="${v}" ${String(s.metodoRiego || '') === String(v) ? 'selected' : ''}>${tx}</option>`).join('')}</select></td><td><button class="icon-btn" data-ficha="${s.id}" title="Más datos del sector (marco, goteros, grupo, zona…)" aria-label="Más datos de ${esc(s.nombre)}">${ico('sectores')}</button><button class="icon-btn" data-pmu="${s.id}" title="Puntos de muestreo" aria-label="Puntos de muestreo de ${esc(s.nombre)}">${ico('pin')}</button><button class="icon-btn" data-dup="${s.id}" title="Duplicar">${ico('mas')}</button>${s.geom ? `<button class="icon-btn" data-edg="${s.id}" title="Editar polígono (vértices)" aria-label="Editar polígono de ${esc(s.nombre)}">${ico('campo')}</button>` : ''}<button class="icon-btn" data-del="${s.id}" title="Eliminar" aria-label="Eliminar ${esc(s.nombre)}">${ico('basura')}</button></td></tr>`).join('')}</tbody></table></div><p class="muted small">Precipitación del sistema = caudal × líneas / (distancia entre goteros × entre hilera). La lámina máxima por riego se toma de la sonda (NLL − PR) si existe; si no, del valor general del programa.</p>`) : sinSectores()) +
        `<div id="detalles">${P.sectores.map(s => detalleSector(s)).join('')}</div>`;
      $('#b-add').onclick = () => { const s = S.sectorNuevo({ nombre: 'Sector ' + (P.sectores.length + 1), areaHa: 1, areaManual: true }); P.sectores.push(s); A.cambio(); this.render(el); A.enlazar(el); };
      const enlazarCols = this.enlazarCols = r => $$('[data-s]', r).forEach(i => { if (i._cs) return; i._cs = true; i.addEventListener('change', () => {
        const raiz = i.closest('tr[data-id], .det-extra'), sid = raiz.dataset.id || raiz.dataset.sid, s = P.sectores.find(x => x.id === sid), k = i.dataset.s;
        let v = i.type === 'number' || i.dataset.num !== undefined ? E.num(i.value) : i.value.slice(0, 60); if (i.type === 'number' && i.value === '') v = '';
        if (typeof v === 'number') { if (!isFinite(v) || v < 0) { v = isFinite(v) ? 0 : ''; i.value = v; } }
        s[k] = v; if (k === 'areaHa') s.areaManual = true;
        const ex = $(`.det-extra[data-sid="${s.id}"]`, el); if (ex) { $('[data-o="pp"]', ex).textContent = n0(E.ppSistema(s), 2) + ' mm/h'; $('[data-o="ph"]', ex).textContent = n0(10000 / ((+s.entreHilera || 2.2) * (+s.sobreHilera || 0.8))); }
        if (k === 'metodoKc' || k === 'nombre' || k === 'variedad' || k === 'metodoRiego') { const d = $(`#det-${s.id}`); if (d) d.outerHTML = detalleSector(s); enlazarDetalles(el); }
        A.cambio();
      }); });
      enlazarCols(el);
      $$('[data-ficha]', el).forEach(b => b.onclick = () => { const d = $(`#det-${b.dataset.ficha}`); if (!d) return; d.open = true; A.temp.abierto = b.dataset.ficha; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      $$('[data-pmu]', el).forEach(b => b.onclick = () => { const s = P.sectores.find(x => x.id === b.dataset.pmu); if (s && !s.geom) return toast('Este sector aún no tiene polígono: dibújalo en Mapa y polígonos.', 'error'); A.abrirSector(b.dataset.pmu, { seccion: 'muestreo' }); });
      $$('[data-edg]', el).forEach(b => b.onclick = () => A.editarSectorGeom(b.dataset.edg));
      $$('[data-del]', el).forEach(b => b.onclick = () => A.borrarSector(b.dataset.del));
      $$('[data-dup]', el).forEach(b => b.onclick = () => { const s = P.sectores.find(x => x.id === b.dataset.dup); const c = S.sectorNuevo(Object.assign(JSON.parse(JSON.stringify(s)), { id: S.uid(), nombre: s.nombre + ' (copia)', geom: null, areaManual: true })); P.sectores.push(c); A.cambio(); this.render(el); A.enlazar(el); });
      enlazarDetalles(el);
    },
    salidas(el) { $$('.det-out', el).forEach(o => { const s = A.P.sectores.find(x => x.id === o.dataset.id); if (s) o.innerHTML = salidaIAF(s); }); }
  };
  function detalleSector(s) {
    const P = A.P, M = mesesTemp();
    const son = (P.sondas || []).find(x => x.sectorId === s.id);
    return `<details class="card det" id="det-${s.id}" ${A.temp.abierto === s.id ? 'open' : ''}><summary><i class="dot" style="background:${Geo.colorVariedad(s.variedad)}"></i><b>${esc(s.nombre)}</b><span class="muted">${esc(s.variedad)} · método: ${{ tabla: 'Kc tabla', iaf: 'IAF', ndvi: 'NDVI', fi: 'factor de irrigación', manual: 'Kc manual' }[s.metodoKc]}</span></summary>
      ${extraS(s)}<div class="det-grid">
        <div><h4>Mediciones de brotes → índice de área foliar</h4><p class="muted small">Mide 5 brotes primarios en 4 plantas representativas (del cluster de mayor superficie). Escribe los largos en cm separados por coma.</p>
          <div class="iaf-list">${(s.iafMediciones || []).map((m, i) => `<div class="iaf-row" data-sid="${s.id}" data-i="${i}"><input type="date" data-m="fecha" value="${m.fecha || ''}"><input type="text" data-m="lbp" value="${esc((m.lbp || []).join(', '))}" placeholder="62, 70, 58, 66, 71"><input type="number" data-m="brotes" value="${m.brotes ?? s.brotesPlanta}" title="Brotes por planta" step="1"><button class="icon-btn" data-mdel>${ico('basura')}</button></div>`).join('')}</div>
          <div class="aviso sol small" data-brotes-planta><b>Brotes por planta (dato que debes medir):</b> cuenta los brotes de 3–4 plantas representativas del sector y promedia. El valor <b>${esc(s.brotesPlanta ?? 14)}</b> que aparece es un <b>supuesto de partida (14), no un dato de la tesis</b>: la tesis mide 5 brotes por planta y no fija este número. Cámbialo por tu conteo; el IAF y el Kc por IAF lo multiplican directamente.</div>
          <div class="fgrid">${fld('Brotes por planta', 'brotesPlanta', { obj: s, step: 1, min: 1, ph: '14', help: 'Fuente: conteo propio en terreno (promedio de plantas representativas). Supuesto inicial 14: mídelo.' })}</div>
          <button class="btn sm" data-madd="${s.id}">${ico('mas')} Agregar medición</button>
          <div class="det-out" data-id="${s.id}">${salidaIAF(s)}</div></div>
        <div><h4>Kc mensual propio <small class="muted">(método "manual")</small></h4><div class="mes-grid">${M.map(m => `<label><span>${E.MESES[m]}</span><input type="number" step="0.01" data-kcm="${m}" data-sid="${s.id}" value="${s.kcMensual && s.kcMensual[m] != null ? s.kcMensual[m] : ''}" placeholder="–"></label>`).join('')}</div>
          <h4>Factor de irrigación mensual ${son ? `<small class="muted">(desde ${esc(son.nombre)})</small>` : ''}</h4>
          <label class="chk"><input type="checkbox" data-fiman="${s.id}" ${s.fiMensualManual ? 'checked' : ''}><span>Ingresar FI a mano${son ? ' (en vez de la sonda)' : ''}</span></label>
          <div class="mes-grid">${M.map(m => { const v = s.fiMensualManual ? (s.fiMensual || {})[m] : (son && son.fiMensual ? son.fiMensual[m] : (s.fiMensual || {})[m]); return `<label><span>${E.MESES[m]}</span><input type="number" step="0.01" data-fim="${m}" data-sid="${s.id}" value="${v != null ? v : ''}" ${!s.fiMensualManual && son ? 'disabled' : ''} placeholder="–"></label>`; }).join('')}</div>
          <label class="fld"><span>Notas</span><textarea data-notas="${s.id}" rows="2">${esc(s.notas || '')}</textarea></label></div>
      </div>
      ${A.bloqueZonas ? A.bloqueZonas(s) : ''}
      <div class="det-grid det-suelo" data-sid="${s.id}">
        <div><h4>Suelo y balance de agua (planilla)</h4><div class="fgrid">${(() => { const D = P.demanda.sueloDef || {}; return [['cc', 'Capacidad de campo', '%'], ['pmp', 'Punto de marchitez', '%'], ['da', 'Densidad aparente', 'g/cm³'], ['prof', 'Profundidad de raíces', 'mm'], ['mad', 'Fracción de agotamiento (MAD)', '']].map(([k, t, u]) => fld(t, 'suelo.' + k, { obj: s, unit: u, ph: D[k] })).join(''); })()}</div><div class="det-suelo-out" data-id="${s.id}">${salidaSuelo(s)}</div></div>
        <div><h4>Método de riego y eficiencias del sector <small class="muted">(Ea, CU y Es son datos de campo: ingrésalos medidos; vacío = valor por defecto como supuesto)</small></h4>${!(+s.ea > 0 && +s.cu > 0 && +s.es > 0) ? '<div class="aviso sol small" data-faltan-campo><b>Faltan datos de campo:</b> ingresa Ea, CU y Es medidos. Mientras tanto el cálculo usa el valor por defecto como supuesto.</div>' : ''}<div class="fgrid">${fld('Método de riego', 'metodoRiego', { obj: s, options: [['', 'Sin definir (Ea general)']].concat(Object.entries(E.METODOS_RIEGO).map(([k, m]) => [k, m.n + ' · Ea ' + n0(((P.demanda.metodosEa || {})[k] || m.ea), 2)])), help: 'Fija la eficiencia de aplicación (Ea) del sector con valores de la literatura (FAO, Brouwer et al., 1989: goteo 0,90, aspersión 0,75, superficie 0,60; Irmak et al., 2011: microaspersión 0,85–0,90, subterráneo > 0,95). Los valores se editan en Métodos y parámetros → Eficiencias.' })}${fld('Eficiencia de aplicación (Ea) <b class="req">* dato de campo</b>', 'ea', { obj: s, cls: 'campo233', ph: E.eaSector(Object.assign({}, s, { ea: '' }), P.demanda).ea, help: 'Dato de campo que debes ingresar (medido). Si está vacío el cálculo usa el valor por defecto como supuesto.' })}${fld('Coeficiente de uniformidad (CU) <b class="req">* dato de campo</b>', 'cu', { obj: s, cls: 'campo233', ph: E.eficienciaSector(Object.assign({}, s, { cu: '' }), P.demanda).cu, help: 'Coeficiente de uniformidad (0–1). Lo que escribas manda siempre; vacío = el del método de riego o el general. Bajo 0,70 deficiente; 0,80–0,90 óptimo.' })}${fld('Eficiencia de almacenamiento (Es) <b class="req">* dato de campo</b>', 'es', { obj: s, cls: 'campo233', ph: P.demanda.es, help: 'Dato de campo que debes ingresar. Normalmente 1; bájala si hay islas secas entre goteros o líneas.' })}${fld('Brotes por planta', 'brotesPlanta', { obj: s, step: 1 })}</div>
          <h4>Largo de brote primario por etapa <small class="muted">(si no hay mediciones con fecha)</small></h4><div class="mes-grid">${['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'].map(k => `<label><span>${k}</span><input type="number" step="1" data-b="lbpEtapa.${k}" value="${(s.lbpEtapa || {})[k] ?? ''}"></label>`).join('')}</div></div>
      </div></details>`;
  }
  function salidaSuelo(s) {
    const su = E.sueloSector(s, A.P.demanda), pp = E.ppSistema(s);
    const efs = E.eficienciaSector(s, A.P.demanda), ef = efs.ef, orig = { sector: 'propia del sector', metodo: 'del método ' + ((E.METODOS_RIEGO[efs.metodoRiego] || {}).n || ''), general: 'general (Métodos y parámetros)' }, avCu = efs.cu < 0.7 ? '<span class="aviso sol small">CU deficiente (< 70 %): hay que regar más para compensar</span>' : efs.cu >= 0.8 && efs.cu <= 0.9 ? 'óptimo (80–90 %)' : efs.claseCu;
    return `<table class="tbl compacta"><tbody><tr><td>CC en el perfil</td><td class="num">${n0(su.ccPerfil, 1)} mm</td></tr><tr><td>PMP en el perfil</td><td class="num">${n0(su.pmpPerfil, 1)} mm</td></tr><tr><td><b>Umbral de riego (lámina a reponer)</b></td><td class="num"><b>${n0(su.umbral, 2)} mm</b></td></tr><tr><td>Nivel de agotamiento permitido</td><td class="num">${n0(su.nap, 1)} mm</td></tr><tr><td colspan="2"><code>Demanda bruta = Demanda neta / (Ea × CU × Es)</code></td></tr><tr><td>Ea (${esc(orig[efs.origenEa])})</td><td class="num">${n0(efs.ea, 2)}</td></tr><tr><td>CU (${esc(orig[efs.origenCu])}) · ${avCu}</td><td class="num">${n0(efs.cu, 2)}</td></tr><tr><td>Es (almacenamiento)</td><td class="num">${n0(efs.es, 2)}</td></tr><tr><td>Ea × CU × Es</td><td class="num"><b>${n0(ef, 3)}</b></td></tr><tr><td>Tiempo de cada riego = umbral / (pp · Ea · CU · Es)</td><td class="num"><b>${hm(su.umbral / (pp * ef))} h</b></td></tr></tbody></table><p class="muted small">Fórmulas de la planilla: CC perfil = CC/100 · Da · prof; umbral = (CC − PMP) perfil · MAD.</p>`;
  }
  function salidaIAF(s) {
    const cfg = A.P.demanda;
    const rows = (s.iafMediciones || []).filter(m => m.lbp && m.lbp.length).map(m => { const l = E.mean(m.lbp), cz = E.costanzaDe ? E.costanzaDe(cfg, s.variedad) : cfg.costanza, afb = E.afBrote(l, cz), iaf = E.iaf(l, m.brotes || s.brotesPlanta, s.entreHilera, s.sobreHilera, cz); return `<tr><td>${m.fecha || '—'}</td><td>${n0(l, 1)}</td><td>${n0(afb)}</td><td>${n0(afb * (m.brotes || s.brotesPlanta) / 10000, 2)}</td><td>${n0(iaf, 2)}</td><td><b>${n0(E.kcIAF(iaf, cfg.munitz), 2)}</b></td></tr>`; });
    return rows.length ? `<table class="tbl compacta"><thead><tr><th>Fecha</th><th>LBP cm</th><th>AF brote cm²</th><th>AF planta m²</th><th>IAF</th><th>Kc</th></tr></thead><tbody>${rows.join('')}</tbody></table>${cfg.munitz.verificado ? '' : '<p class="aviso sol small">Coeficientes de la Ec. 7 (Munitz) por confirmar en "Demanda y Kc".</p>'}` : '';
  }
  function enlazarDetalles(el) {
    const P = A.P; if (A.vistas.sectores.enlazarCols) A.vistas.sectores.enlazarCols(el);
    if (A.enlazarOperacion) A.enlazarOperacion(el);
    $$('details.det', el).forEach(d => d.ontoggle = () => { if (d.open) A.temp.abierto = d.id.slice(4); });
    $$('.iaf-row input', el).forEach(i => { if (i._b) return; i._b = true; i.addEventListener('change', () => { const r = i.closest('.iaf-row'), s = P.sectores.find(x => x.id === r.dataset.sid), m = s.iafMediciones[+r.dataset.i]; const k = i.dataset.m; m[k] = k === 'lbp' ? i.value.split(/[;,\s]+/).map(E.num).filter(isFinite) : k === 'brotes' ? E.num(i.value) : i.value; A.cambio(); }); });
    $$('[data-mdel]', el).forEach(b => { if (b._b) return; b._b = true; b.onclick = () => { const r = b.closest('.iaf-row'), s = P.sectores.find(x => x.id === r.dataset.sid); s.iafMediciones.splice(+r.dataset.i, 1); A.temp.abierto = s.id; const d = $(`#det-${s.id}`); d.outerHTML = detalleSector(s); enlazarDetalles(el); A.cambio(); }; });
    $$('[data-madd]', el).forEach(b => { if (b._b) return; b._b = true; b.onclick = () => { const s = P.sectores.find(x => x.id === b.dataset.madd); s.iafMediciones = s.iafMediciones || []; s.iafMediciones.push({ fecha: new Date().toISOString().slice(0, 10), lbp: [], brotes: s.brotesPlanta }); A.temp.abierto = s.id; $(`#det-${s.id}`).outerHTML = detalleSector(s); enlazarDetalles(el); }; });
    $$('[data-kcm]', el).forEach(i => { if (i._b) return; i._b = true; i.onchange = () => { const s = P.sectores.find(x => x.id === i.dataset.sid); s.kcMensual = s.kcMensual || {}; s.kcMensual[i.dataset.kcm] = i.value === '' ? null : E.num(i.value); A.cambio(); }; });
    $$('[data-fim]', el).forEach(i => { if (i._b) return; i._b = true; i.onchange = () => { const s = P.sectores.find(x => x.id === i.dataset.sid); s.fiMensual = s.fiMensual || {}; s.fiMensual[i.dataset.fim] = i.value === '' ? null : E.num(i.value); A.cambio(); }; });
    $$('[data-fiman]', el).forEach(i => { if (i._b) return; i._b = true; i.onchange = () => { const s = P.sectores.find(x => x.id === i.dataset.fiman); s.fiMensualManual = i.checked; A.temp.abierto = s.id; $(`#det-${s.id}`).outerHTML = detalleSector(s); enlazarDetalles(el); A.cambio(); }; });
    $$('.det-suelo', el).forEach(div => { if (div._b) return; div._b = true; const s = P.sectores.find(x => x.id === div.dataset.sid); A.enlazar(div, s, i => { if (i && i.dataset.b === 'metodoRiego') { A.temp.abierto = s.id; const ts = $(`tr[data-id="${s.id}"] [data-s="metodoRiego"]`, el); if (ts) ts.value = s.metodoRiego || ''; const d = $(`#det-${s.id}`); if (d) { d.outerHTML = detalleSector(s); enlazarDetalles(el); } A.cambio(); return; } const o = $(`.det-suelo-out[data-id="${s.id}"]`); if (o) o.innerHTML = salidaSuelo(s); A.cambio(); }); });
    if (A.enlazarK) A.enlazarK(el, sec => { A.temp.abierto = sec.id; const d = $(`#det-${sec.id}`); if (d) { d.outerHTML = detalleSector(sec); enlazarDetalles(el); } });
    $$('[data-notas]', el).forEach(i => { if (i._b) return; i._b = true; i.onchange = () => { P.sectores.find(x => x.id === i.dataset.notas).notas = i.value; A.guardarLuego(); }; });
  }

  /* ---- v2.46 · Índices propios: fórmula con bandas Sentinel-2 (se evalúa con el analizador seguro de Engine.compilarFormula, sin eval) ---- */
  const AYUDA_BANDAS = [['B02', 'azul', '490 nm', '10 m'], ['B03', 'verde', '560 nm', '10 m'], ['B04', 'rojo', '665 nm', '10 m'], ['B05', 'borde rojo', '705 nm', '20 m'], ['B06', 'borde rojo', '740 nm', '20 m'], ['B07', 'borde rojo', '783 nm', '20 m'], ['B08', 'infrarrojo cercano (NIR)', '842 nm', '10 m'], ['B8A', 'NIR angosto', '865 nm', '20 m'], ['B11', 'onda corta (SWIR)', '1610 nm', '20 m'], ['B12', 'onda corta (SWIR)', '2190 nm', '20 m']];
  const EJEMPLOS_IDX = [['NDRE con B05', '(B8A − B05) / (B8A + B05)'], ['MCARI', '((B05 − B04) − 0,2·(B05 − B03)) · (B05 / B04)'], ['NBR', '(B08 − B12) / (B08 + B12)']];
  const nIdx = (v, d) => v == null || !isFinite(v) ? 'sin valor' : n0(v, d || 3);
  function cardPropios(P) {
    const lista = P.ndvi.indicesUsuario || [], abierto = A.temp.sat && A.temp.sat.propiosAbierto, ed = A.puedeEditar && A.puedeEditar(), dis = ed ? '' : 'disabled';
    const filas = lista.map(d => { const D = E.INDICES[d.clave]; return D ? `<div class="ip-item" style="border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin:8px 0"><div><b>${esc(D.nombre)}</b> <span class="muted small">${esc(D.titulo)}</span></div><div class="small" style="overflow-wrap:anywhere"><code>${esc(D.formula)}</code></div><div class="muted small">Bandas: ${D.bandas.join(', ')} · rango esperado ${n0(D.rango[0], 2)} a ${n0(D.rango[1], 2)}</div><div class="row wrap" style="margin-top:6px"><button class="btn sm" data-ip-rec="${d.clave}" ${dis} title="Descarga de nuevo las imágenes ya calculadas para sumar este índice">Calcular este índice en las fechas ya calculadas</button><button class="btn sm ghost" data-ip-del="${d.clave}" ${dis} title="Quitar este índice">${ico('x')} Quitar</button></div></div>` : `<div class="muted small">${esc(d.nombre || d.clave)}: no válido (${esc((E.registrarIndicesUsuario.ultimoError || {})[d.clave] || 'revisa la fórmula')}). <button class="btn sm ghost" data-ip-del="${d.clave}" ${dis}>Quitar</button></div>`; }).join('');
    return `<details class="agr" id="idx-propios" ${abierto ? 'open' : ''}><summary>Índices propios (fórmula con bandas Sentinel-2)</summary>
      <p class="muted small">Crea tu propio índice con una fórmula de las bandas. Se calcula píxel a píxel como los demás y aparece en mapas, zonas, series y exportes.</p>
      ${lista.length ? `<div id="ip-tabla">${filas}</div>` : '<p class="muted small" id="ip-vacio">Aún no tienes índices propios.</p>'}
      <div class="fgrid mt">
        <label class="fld"><span>Nombre (hasta 16 caracteres)</span><input type="text" id="ip-nombre" maxlength="16" placeholder="NBR" ${dis}></label>
        <label class="fld"><span>Título corto</span><input type="text" id="ip-titulo" maxlength="60" placeholder="Índice de quema normalizado" ${dis}></label>
        <label class="fld" style="grid-column:1/-1"><span>Fórmula</span><input type="text" id="ip-formula" maxlength="300" placeholder="(B08 − B12) / (B08 + B12)" autocomplete="off" spellcheck="false" ${dis}></label>
        <label class="fld"><span>Rango esperado, mínimo (opcional)</span><input type="text" inputmode="decimal" id="ip-min" placeholder="-1" ${dis}></label>
        <label class="fld"><span>Rango esperado, máximo (opcional)</span><input type="text" inputmode="decimal" id="ip-max" placeholder="1" ${dis}></label>
      </div>
      <div class="row wrap"><button class="btn sm" id="ip-probar" type="button">Probar</button><button class="btn sm primary" id="ip-agregar" type="button" ${dis}>Agregar índice</button></div>
      <div id="ip-res" class="small mt" aria-live="polite"></div>
      <details class="agr"><summary>Ayuda: bandas y ejemplos</summary>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Banda</th><th>Qué mide</th><th>Longitud de onda</th><th>Resolución</th></tr></thead><tbody>${AYUDA_BANDAS.map(b => `<tr><td><b>${b[0]}</b></td><td>${b[1]}</td><td>${b[2]}</td><td>${b[3]}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted small">Puedes escribir B2 en vez de B02, usar coma o punto decimal (0,5), los operadores + − * / ^ (potencia), paréntesis y las funciones sqrt, abs, log, exp, min y max (separa los valores con «;», p. ej. min(B04; B08)). Si una banda no tiene dato en un píxel, el índice queda sin valor. Sin rango, los mapas usan −1 a 1.</p>
        <ul class="small">${EJEMPLOS_IDX.map(x => `<li><b>${esc(x[0])}</b>: <code>${esc(x[1])}</code> <button class="btn sm ghost" type="button" data-ip-ej="${esc(x[1])}">Usar</button></li>`).join('')}</ul></details></details>`;
  }
  function enlazarPropios(el, vista) {
    const P = A.P, T = A.temp.sat, d = $('#idx-propios', el); if (!d) return;
    d.addEventListener('toggle', () => { T.propiosAbierto = d.open; });
    const leer = () => { const num = id => { const t = String($('#' + id, el).value || '').trim().replace(',', '.'); return t === '' ? null : +t; }; return { nombre: $('#ip-nombre', el).value.trim(), titulo: $('#ip-titulo', el).value.trim(), formula: $('#ip-formula', el).value.trim(), min: num('ip-min'), max: num('ip-max') }; };
    const probar = f => {
      const c = E.compilarFormula(f); if (!c.ok) return `<span class="aviso coral small">${esc(c.error)}</span>`;
      const vid = c.f(E.REFL_VID), suelo = c.f(E.REFL_SUELO);
      return `<span class="chip verde sm">Fórmula válida</span> Usa ${c.bandas.join(', ')}. Con follaje típico de vid: <b>${nIdx(vid)}</b> · con suelo desnudo: <b>${nIdx(suelo)}</b>.`;
    };
    $$('[data-ip-ej]', el).forEach(b => b.onclick = () => { $('#ip-formula', el).value = b.dataset.ipEj; $('#ip-res', el).innerHTML = probar(b.dataset.ipEj); });
    $('#ip-probar', el).onclick = () => { $('#ip-res', el).innerHTML = probar($('#ip-formula', el).value); };
    $('#ip-agregar', el).onclick = () => {
      const v = leer(), lista = P.ndvi.indicesUsuario = P.ndvi.indicesUsuario || [];
      if (lista.length >= 12) { $('#ip-res', el).innerHTML = '<span class="aviso coral small">Puedes tener hasta 12 índices propios.</span>'; return; }
      let clave = E.claveUsuario(v.nombre); if (clave === 'u_') clave = 'u_indice'; for (let i = 2; lista.some(x => x.clave === clave); i++) clave = E.claveUsuario(v.nombre).slice(0, 22) + '_' + i;
      const d0 = { clave, nombre: v.nombre, titulo: v.titulo || v.nombre, formula: v.formula, rampa: 'vigor', bajo: 'valor más bajo', alto: 'valor más alto' };
      if (v.min != null || v.max != null) { if (v.min == null || v.max == null || !isFinite(v.min) || !isFinite(v.max)) { $('#ip-res', el).innerHTML = '<span class="aviso coral small">Completa el mínimo y el máximo del rango, o deja ambos vacíos.</span>'; return; } d0.rango = [v.min, v.max]; }
      const r = E.validarIndiceUsuario(d0, lista); if (!r.ok) { $('#ip-res', el).innerHTML = `<span class="aviso coral small">${esc(r.error)}</span>`; return; }
      lista.push(d0); E.registrarIndicesUsuario(lista);
      P.ndvi.indicesSel = (Array.isArray(P.ndvi.indicesSel) ? P.ndvi.indicesSel : E.INDICES_CLAVES.filter(k => !E.INDICES[k].usuario)).filter(k => k !== clave).concat([clave]);
      A.cambio(); T.propiosAbierto = true; toast(`Índice «${r.nombre}» agregado: se calculará en las próximas imágenes.`); vista.render(el);
    };
    $$('[data-ip-del]', el).forEach(b => b.onclick = async () => {
      const k = b.dataset.ipDel, q = (P.ndvi.indicesUsuario || []).find(x => x.clave === k); if (!q) return;
      if (!await confirmar(`¿Quitar el índice propio «${q.nombre}»? Los valores ya calculados quedan guardados pero dejan de mostrarse.`)) return;
      P.ndvi.indicesUsuario = P.ndvi.indicesUsuario.filter(x => x.clave !== k); E.registrarIndicesUsuario(P.ndvi.indicesUsuario);
      P.ndvi.indicesSel = (P.ndvi.indicesSel || []).filter(x => x !== k); if (A.temp.indiceMapa === k) A.temp.indiceMapa = 'ndvi'; if (A.temp.idxGrupo === k) A.temp.idxGrupo = 'ndvi';
      A.cambio(); T.propiosAbierto = true; vista.render(el);
    });
    $$('[data-ip-rec]', el).forEach(b => b.onclick = () => A.autoRecalcIndice && A.autoRecalcIndice(b.dataset.ipRec));
  }

  /* ================= SATÉLITE NDVI ================= */
  A.vistas.satelite = {
    render(el) {
      const P = A.P, hoy = new Date().toISOString().slice(0, 10);
      A.temp.sat = A.temp.sat || { desde: P.finca.inicio, hasta: hoy < P.finca.fin ? hoy : P.finca.fin, nubes: 20, prov: Cdse.proveedorEfectivo(P.ndvi) };
      const T = A.temp.sat;
      P.ndvi.indicesSel = Array.isArray(P.ndvi.indicesSel) ? P.ndvi.indicesSel.filter(k => E.INDICES[k]) : E.INDICES_CLAVES.slice();
      el.innerHTML = cab('Satélite · índices espectrales', 'Imágenes Sentinel-2 (10 m, cada ~5 días) para medir vigor, clorofila y agua del follaje en cada sector. El NDVI además se agrupa con k-medias (número de grupos por Silhouette) y el del grupo de mayor superficie entra a la fórmula de Kc.') +
        (!P.sectores.some(s => s.geom) ? `<div class="aviso sol">Para descargar imágenes necesitas sectores dibujados en el mapa. También puedes importar NDVI desde un archivo (abajo).</div>` : '') +
        (A.autoCard ? A.autoCard() : '') + `<div class="grid2">
        ${card('1 · Buscar imágenes Sentinel-2', `<div class="fgrid">${fld('Desde', 'desde', { type: 'date', obj: T })}${fld('Hasta', 'hasta', { type: 'date', obj: T })}${fld('Nubosidad máxima', 'nubes', { obj: T, unit: '%', min: 0, max: 100 })}${fld('Catálogo', 'prov', { obj: T, options: [['cdse', 'Copernicus (oficial, directo)' + (Cdse.hayCredenciales() ? '' : ' · requiere credenciales')], ['earth-search', 'Copia AWS verificada (Earth Search)'], ['planetary', 'Microsoft Planetary Computer']] })}</div>
          ${Cdse.hayCredenciales() ? '' : '<p class="aviso small" id="aviso-cdse">Para leer los píxeles directamente desde Copernicus, conecta tu cuenta gratuita en <a href="#perfil" data-vista="perfil">Mi cuenta → Imágenes Copernicus</a>.</p>'}
          <label class="chk"><input type="checkbox" id="chk-noverif" ${P.ndvi.incluirNoVerificadas ? 'checked' : ''}><span>Incluir escenas de copias que no se pudieron verificar contra el catálogo oficial</span></label>
          <div class="fld"><span>Índices a calcular</span><div class="chips idx-sel">${E.INDICES_CLAVES.map(k => `<label class="chip-chk" title="${esc(E.INDICES[k].titulo)}"><input type="checkbox" data-idx="${k}" ${P.ndvi.indicesSel.includes(k) || k === 'ndvi' ? 'checked' : ''} ${k === 'ndvi' ? 'disabled' : ''}><span>${E.INDICES[k].nombre}</span></label>`).join('')}</div><small class="muted">Más índices = más bandas por imagen (un poco más lento). El NDVI siempre se calcula.</small></div>
          ${cardPropios(P)}
          <details class="agr" id="agr-cfg"><summary>Agrupamiento por zonas (silueta decide k)</summary><div class="fgrid">
            <label class="fld"><span>Agrupar sobre</span><select data-agr="agruparSobre"><option value="orig" ${P.ndvi.agruparSobre !== 'suave' ? 'selected' : ''}>Valores originales de cada píxel (recomendado)</option><option value="suave" ${P.ndvi.agruparSobre === 'suave' ? 'selected' : ''}>Valores suavizados (filtro gaussiano de 10 m)</option></select><small class="muted">Con los valores originales, el k-medias y la silueta trabajan sobre el NDVI medido por Sentinel-2. El suavizado puede inflar la silueta de k grandes y dar más zonas de las reales; el mapa siempre se dibuja suavizado, solo para verse mejor.</small></label>
            <label class="fld"><span>k máximo a probar</span><input type="number" min="2" max="8" step="1" data-agr="kMax" value="${A.cfgAgrupar().kMax}"></label>
            <label class="fld"><span>Zona mínima (% del sector)</span><input type="number" min="0" max="30" step="1" data-agr="minFracZona" value="${+(A.cfgAgrupar().minFrac * 100).toFixed(1)}"></label>
            <label class="fld"><span>Zona mínima (ha)</span><input type="number" min="0" max="2" step="0.01" data-agr="minHaZona" value="${A.cfgAgrupar().minHa}"></label>
            <label class="fld"><span>Margen interior (m)</span><input type="number" min="0" max="50" step="1" data-agr="margenM" value="${A.opcionesCalc().margenM}" title="Excluye los píxeles cuyo centro está a menos de B m del borde del polígono (0 = desactivado)"></label>
            <label class="fld"><span>Dilatar nubes (píxeles de 10 m; 0 = sin dilatar)</span><select data-agr="dilatarNubes">${[0, 1, 2].map(v => `<option value="${v}" ${A.opcionesCalc().dilatar === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
            <label class="fld"><span>Compuesto temporal: cada píxel sin dato toma la observación válida más cercana en el tiempo</span><select data-agr="rellenoFechas"><option value="no" ${A.opcionesCalc().relleno ? '' : 'selected'}>No (dejar sin dato)</option><option value="si" ${A.opcionesCalc().relleno ? 'selected' : ''}>Sí (marcar la fecha usada de cada píxel)</option></select></label>
            <label class="fld"><span>Ventana del compuesto (± días)</span><select data-agr="compuestoDias">${[5, 10, 15, 20, 25, 30].map(v => `<option value="${v}" ${A.opcionesCalc().compuestoDias === v ? 'selected' : ''}>± ${v}</option>`).join('')}</select></label>
            <label class="fld"><span>Rellenar huecos chicos (&lt; 20 % del sector) por interpolación espacial</span><select data-agr="interpolarHuecos"><option value="si" ${A.opcionesCalc().interpolar ? 'selected' : ''}>Sí (marcar «interpolado»)</option><option value="no" ${A.opcionesCalc().interpolar ? '' : 'selected'}>No</option></select></label>
            <label class="fld"><span>Excluir «sin clasificar» (SCL 7)</span><select data-agr="excluirSinClasificar"><option value="no" ${A.opcionesCalc().sin7 ? '' : 'selected'}>No (recomendado)</option><option value="si" ${A.opcionesCalc().sin7 ? 'selected' : ''}>Sí</option></select></label>
            <label class="fld"><span>Excluir «área oscura» (SCL 2)</span><select data-agr="excluirOscuro"><option value="no" ${A.opcionesCalc().sin2 ? '' : 'selected'}>No (recomendado)</option><option value="si" ${A.opcionesCalc().sin2 ? 'selected' : ''}>Sí</option></select></label>
            <label class="fld"><span>Confirmar nubes por reflectancia (B02 &gt; 0,2 y B04 &gt; 0,2 = nube)</span><select data-agr="testReflectancia"><option value="no" ${A.opcionesCalc().testRefl ? '' : 'selected'}>No</option><option value="si" ${A.opcionesCalc().testRefl ? 'selected' : ''}>Sí</option></select></label></div>
            <small class="muted">Margen y dilatación se aplican a las próximas imágenes que calcules. El número de zonas (k) lo decide la silueta entre 2 y k máximo; se descartan los k con alguna zona bajo la superficie mínima. Las medias y el NDVI del Kc usan siempre los píxeles Sentinel-2 originales. Cada sector puede fijarse a mano en su detalle.</small></details>
          <button class="btn primary" id="b-esc" ${P.sectores.some(s => s.geom) ? '' : 'disabled'}>${ico('lupa')} Buscar imágenes</button><div id="escenas"></div>`)}
        ${card('O importar NDVI desde archivo', `<p class="muted small">GeoTIFF de dron, Copernicus Browser o Auravant (1 banda NDVI o bandas roja/NIR), o CSV con puntos (lat, lon, ndvi) o con promedios por sector (fecha, sector, ndvi).</p><div class="row wrap"><button class="btn" id="b-tif">${ico('subir')} GeoTIFF</button><button class="btn" id="b-csvn">${ico('subir')} CSV / Excel</button></div>`)}
        </div>
        ${card('Mapa por índice', `<div class="map-tools"><button class="btn sm" id="b-pmmapa" title="Abre el panel del sector seleccionado en sus puntos de muestreo">${ico('pin')} Puntos de muestreo</button><span class="muted small">Toca un sector y luego este botón para ver sus puntos de muestreo.</span></div><div data-out="pmt-sat"></div><div id="panel-capas"></div><div id="map-holder" class="map-holder bajo"></div><p class="muted small" id="nota-fuente"></p><p class="muted small">Toca un punto dentro de un sector para ver el dato del índice elegido en ese píxel.</p>`)}
        <div data-out="res"></div>
        ${card('¿Qué mide cada índice?', `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Índice</th><th>Fórmula (bandas Sentinel-2)</th><th>Para qué sirve</th></tr></thead><tbody>${E.INDICES_CLAVES.map(k => { const d = E.INDICES[k]; return `<tr><td><b>${d.nombre}</b><br><small class="muted">${esc(d.titulo)}</small></td><td><code>${esc(d.formula)}</code></td><td class="small">${esc(d.uso)}</td></tr>`; }).join('')}</tbody></table></div><p class="muted small">B2 azul · B3 verde · B4 rojo · B5/B7 borde rojo · B8 infrarrojo cercano (10 m) · B8A infrarrojo angosto (20 m) · B11 infrarrojo de onda corta (20 m). Se descartan píxeles con nubes, sombras o nieve según la capa SCL de Sentinel-2.</p>`)}`;
      A.enlazar(el, T, () => { }); if (A.autoEnlazar) A.autoEnlazar(el);
      $('#b-esc').onclick = () => this.buscar(); A.enlazarBtnMuestreo(el);
      const lk = $('[data-vista="perfil"]', el); if (lk) lk.onclick = e => { e.preventDefault(); A.ir('perfil'); };
      const nv = $('#chk-noverif', el); if (nv) nv.onchange = () => { P.ndvi.incluirNoVerificadas = nv.checked; A.cambio(); }; if (A.muestreoTodosUI) A.muestreoTodosUI(el.querySelector('[data-out="pmt-sat"]'));
      $$('[data-agr]', el).forEach(i => i.onchange = () => {
        const k = i.dataset.agr, v = i.value, N = P.ndvi;
        if (k === 'rellenoFechas') { N.rellenoFechas = v === 'si'; A.cambio(); toast('Se aplicará a las próximas imágenes'); return; }
        if (k === 'compuestoDias') { N.compuestoDias = Math.max(0, Math.min(30, Math.round(+v) || 15)); A.cambio(); toast('Se aplicará a las próximas imágenes'); return; }
        if (k === 'interpolarHuecos' || k === 'excluirSinClasificar' || k === 'excluirOscuro' || k === 'testReflectancia') { N[k] = v === 'si'; A.cambio(); toast('Se aplicará a las próximas imágenes'); return; }
        if (k === 'margenM' || k === 'dilatarNubes') { N[k] = Math.max(0, Math.min(k === 'margenM' ? 50 : 2, Math.round(+v) || 0)); A.cambio(); toast('Se aplicará a las próximas imágenes'); return; }
        if (k === 'agruparSobre') N.agruparSobre = v; else if (k === 'kMax') N.kMax = Math.max(2, Math.min(8, Math.round(+v) || 8)); else if (k === 'minFracZona') N.minFracZona = Math.max(0, Math.min(0.3, (+v || 0) / 100)); else N.minHaZona = Math.max(0, +v || 0);
        const n = A.reagrupar(); A.cambio(); toast(n ? `Zonas recalculadas en ${n} sector(es)` : 'Se aplicará a las próximas imágenes'); this.repintar(); this.salidas(el);
      });
      enlazarPropios(el, this);
      $('#b-tif').onclick = () => this.importarTif();
      $('#b-csvn').onclick = () => this.importarCSV();
      $$('[data-idx]', el).forEach(c => c.onchange = () => { P.ndvi.indicesSel = ['ndvi'].concat($$('[data-idx]', el).filter(x => x.checked && x.dataset.idx !== 'ndvi').map(x => x.dataset.idx)); A.cambio(); });
      montarMapa($('#map-holder')).then(ok => { if (ok) this.repintar(); });
      if (T.escenas) this.listar(T.escenas);
      this.salidas(el);
    },
    selFecha() { },
    botonesMapa() { },
    repintar() { A.temp.fuenteMapa = 'indice'; if (['ninguna', 'cem', 'zonas'].includes(A.temp.verCapa)) A.temp.verCapa = 'valores'; A.panelCapas($('#panel-capas'), { onCambio: () => this.notaFuente() }); this.notaFuente(); },
    /** Procedencia de la imagen que se ve en el mapa */
    notaFuente() {
      const nf = $('#nota-fuente'); if (!nf) return; const f = A.ultimaFechaMapa(), m = f && A.P.ndvi.mapas[f]; if (!m) { nf.textContent = ''; return; }
      const e = m.escena, sent = (m.fuente || '').startsWith('Sentinel');
      nf.innerHTML = sent ? `<b>Fuente:</b> Sentinel-2 L2A${e ? `, escena ${esc(e.id)}${e.tile ? ' (tesela ' + esc(e.tile) + ')' : ''}` : ''}, ${f}${e && e.nubes != null ? `, ${n0(e.nubes, 1)} % de nubes` : ''}. Procesamiento: máscara SCL, suavizado gaussiano, remuestreo bilineal, k-means + silueta, filtro de islas.<br><span id="nota-procedencia">${esc(Cdse.etiquetaFuente(A.procDeFecha(f)))}</span>` : `<b>Fuente:</b> ${esc(m.fuente || 'archivo importado')}, ${f}.`;
    },
    async buscar() {
      const T = A.temp.sat, b = $('#b-esc'); b.disabled = true; b.textContent = 'Buscando…';
      try {
        if (T.prov === 'cdse' && !Cdse.hayCredenciales()) { toast('Para leer desde Copernicus conecta tu cuenta gratuita en Mi cuenta → Imágenes Copernicus. Mientras, usa la copia AWS verificada.', 'error'); b.disabled = false; b.innerHTML = ico('lupa') + ' Buscar imágenes'; return; }
        T.escenas = await Geo.buscarEscenas(A.P.sectores, T.desde, T.hasta, +T.nubes, T.prov, { incluirNoVerificadas: A.P.ndvi.incluirNoVerificadas === true });
        A.P.ndvi.proveedor = T.prov; A.P.ndvi.provElegido = true; A.cambio(); this.listar(T.escenas);
        if (!T.escenas.length) toast('No hay imágenes con esa nubosidad en el período. Prueba ampliar fechas o nubosidad.');
        if (T.escenas.omitidas) toast(`${T.escenas.omitidas} escena(s) de la copia no coinciden con el catálogo oficial de Copernicus y se omitieron.`);
      }
      catch (e) { console.error(e); toast('No se pudo consultar el catálogo: ' + e.message + '. Prueba con el otro catálogo o importa un GeoTIFF.', 'error'); }
      b.disabled = false; b.innerHTML = ico('lupa') + ' Buscar imágenes';
    },
    listar(esc_) {
      const box = $('#escenas'); if (!box) return;
      const hechas = new Set(Object.values(A.P.ndvi.porSector || {}).flatMap(r => (r.serie || []).map(x => x.fecha)));
      box.innerHTML = esc_.length ? `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th><input type="checkbox" id="esc-all"></th><th>Fecha</th><th>Nubes</th><th>Tesela</th><th>Fuente</th><th></th></tr></thead><tbody>${esc_.map((x, i) => `<tr><td><input type="checkbox" data-esc="${i}" ${i < 6 && !hechas.has(x.fecha) ? 'checked' : ''}></td><td>${x.fecha}</td><td>${n0(x.nubes, 1)}%</td><td>${esc(x.tile || '')}${x.cubre ? '' : ' ⚠'}</td><td class="small" title="${esc(Cdse.etiquetaFuente(Cdse.procedencia(x)) + ' · ' + (x.id || ''))}">${esc(Cdse.etiquetaCorta(Cdse.procedencia(x)))}</td><td>${hechas.has(x.fecha) ? '<span class="chip verde sm">Calculada</span>' : ''}</td></tr>`).join('')}</tbody></table></div><button class="btn primary" id="b-calc">Calcular índices de las seleccionadas</button><div id="prog" class="prog"></div>` : '';
      const all = $('#esc-all'); if (all) all.onchange = () => $$('[data-esc]').forEach(c => c.checked = all.checked);
      const bc = $('#b-calc'); if (bc) bc.onclick = () => this.calcular($$('[data-esc]').filter(c => c.checked).map(c => esc_[+c.dataset.esc]));
    },
    async calcular(lista) {
      if (!lista.length) return toast('Selecciona al menos una imagen');
      const pg = $('#prog'), bc = $('#b-calc'); bc.disabled = true;
      let ok = 0;
      for (let i = 0; i < lista.length; i++) {
        const esc_ = lista[i];
        const msg = t => pg.innerHTML = `<div class="bar"><i style="width:${(i / lista.length * 100).toFixed(0)}%"></i></div><small>${esc_.fecha}: ${t}</small>`;
        try { const r = await Geo.indicesEscena(esc_, A.P.sectores, A.P.ndvi.indicesSel || ['ndvi'], msg, A.opcionesCalcFecha(esc_.fecha, T.escenas)); msg('agrupando (k-medias + Silhouette)…'); await new Promise(r => setTimeout(r, 10)); registrarNDVI(r, 'Sentinel-2'); const mp = A.P.ndvi.mapas[r.fecha]; if (mp) mp.escena = Object.assign({ id: esc_.id, tile: esc_.tile, nubes: esc_.nubes }, r.proc ? { fuente: r.proc.src, producto: r.proc.prod, baseline: r.proc.bl, verificado: r.proc.ver } : {}); ok++; }
        catch (e) { console.error(e); toast(`${esc_.fecha}: ${e.message}`, 'error'); if (/fetch|network|CORS|Failed/i.test(e.message) && i === 0) { toast('El navegador no pudo leer las imágenes. Prueba con el catálogo "Planetary Computer" o importa un GeoTIFF.', 'error'); break; } }
      }
      pg.innerHTML = ok ? `<small>Listo: ${ok} imagen(es) procesadas.</small>` : '';
      bc.disabled = false;
      A.cambio(); this.listar(A.temp.sat.escenas || []); this.selFecha(); this.botonesMapa(); this.repintar(); this.salidas($('#view'));
    },
    async importarTif() {
      if (!A.P.sectores.some(s => s.geom)) return toast('Primero dibuja los sectores en el mapa', 'error');
      const f = await pedirArchivo('.tif,.tiff'); if (!f) return;
      A.temp.tif = { fecha: new Date().toISOString().slice(0, 10), esNDVI: true, red: 3, nir: 4 };
      const v = await modal({ titulo: 'Importar GeoTIFF', html: `<p class="muted">${esc(f.name)}</p><div class="fgrid">${fld('Fecha de la imagen', 'fecha', { type: 'date', obj: A.temp.tif })}${fld('La imagen ya es NDVI (1 banda)', 'esNDVI', { type: 'checkbox', obj: A.temp.tif })}${fld('Banda roja (si no es NDVI)', 'red', { obj: A.temp.tif, step: 1 })}${fld('Banda infrarroja NIR', 'nir', { obj: A.temp.tif, step: 1 })}</div>`, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Procesar', v: 'ok', cls: 'primary' }], onOpen: w => A.enlazar(w, A.temp.tif, () => { }) });
      if (v !== 'ok') return;
      try { toast('Procesando imagen…'); const r = await Geo.ndviDesdeArchivo(f, A.P.sectores, A.temp.tif); registrarNDVI(r, 'GeoTIFF ' + f.name); A.cambio(); this.selFecha(); this.botonesMapa(); this.repintar(); this.salidas($('#view')); toast('NDVI importado'); }
      catch (e) { console.error(e); toast('No se pudo leer el GeoTIFF: ' + e.message, 'error'); }
    },
    async importarCSV() {
      const f = await pedirArchivo('.csv,.txt,.xlsx,.xls'); if (!f) return;
      const t = await IO.readTable(f);
      const m = await A.mapearColumnas(t, [
        { k: 'fecha', label: 'Fecha', regs: [/fecha|date|dia/] }, { k: 'ndvi', label: 'NDVI', req: true, regs: [/ndvi/, /indice|valor|value/] },
        { k: 'lat', label: 'Latitud (si son puntos)', regs: [/^lat/, /latitud/] }, { k: 'lon', label: 'Longitud (si son puntos)', regs: [/^lon/, /longitud/, /^lng/] },
        { k: 'sector', label: 'Sector (si son promedios)', regs: [/sector|lote|cuartel|nombre|parcela/] }
      ], 'Importar NDVI', `<label class="fld"><span>Fecha si el archivo no la trae</span><input type="date" data-x="fecha" value="${new Date().toISOString().slice(0, 10)}"></label>`);
      if (!m) return;
      const P = A.P, fFix = m.extra.fecha;
      const fechaDe = r => { const t0 = m.fecha >= 0 ? E.parseFecha(r[m.fecha]) : null; return t0 ? E.iso(t0) : fFix; };
      if (m.lat >= 0 && m.lon >= 0) {
        const porF = new Map();
        t.rows.forEach(r => { const la = E.num(r[m.lat]), lo = E.num(r[m.lon]), v = E.num(r[m.ndvi]); if (!isFinite(la) || !isFinite(lo) || !isFinite(v)) return; const f0 = fechaDe(r); if (!porF.has(f0)) porF.set(f0, []); porF.get(f0).push({ la, lo, v }); });
        await Geo.ensureProj4();
        for (const [f0, pts] of porF) {
          const epsg = Geo.epsgUTM(pts[0].lo, pts[0].la), pr = Geo.projector(epsg);
          const pix = [], porSector = {}; P.sectores.forEach(s => porSector[s.id] = { vals: [], total: 0, nubes: 0 });
          pts.forEach(p => { const s = P.sectores.find(s => s.geom && Geo.dentroGeom(p.lo, p.la, Geo.anillos(s.geom))); if (!s) return; const [x, y] = pr.fwd(p.lo, p.la); pix.push({ x, y, v: p.v, sid: s.id }); porSector[s.id].vals.push(p.v); porSector[s.id].total++; });
          const res = Math.sqrt(E.sum(P.sectores.map(s => s.areaHa || 0)) * 10000 / Math.max(pix.length, 1));
          registrarNDVI({ fecha: f0, epsg, res: Math.min(10, res), pix, porSector }, 'CSV puntos');
        }
      } else if (m.sector >= 0) {
        let n = 0;
        t.rows.forEach(r => { const nm = String(r[m.sector]).trim().toLowerCase(), v = E.num(r[m.ndvi]); const s = P.sectores.find(x => x.nombre.trim().toLowerCase() === nm); if (!s || !isFinite(v)) return; const f0 = fechaDe(r); const reg = P.ndvi.porSector[s.id] = P.ndvi.porSector[s.id] || { serie: [] }; reg.serie = reg.serie.filter(x => x.fecha !== f0); reg.serie.push({ fecha: f0, k: 1, silScores: [], clusters: [{ id: 0, n: 1, areaHa: s.areaHa, media: v, min: v, max: v, sd: 0 }], dominante: 0, ndviDom: v, ndviMedio: v, fuente: 'CSV promedio' }); reg.serie.sort((a, b) => a.fecha.localeCompare(b.fecha)); n++; });
        toast(n + ' valores de NDVI importados. Los nombres de sector deben coincidir.');
      } else return toast('Indica columnas lat/lon (puntos) o sector (promedios)', 'error');
      A.cambio(); this.selFecha(); this.botonesMapa(); this.repintar(); this.salidas($('#view'));
    },
    salidas(el) {
      const o = $('[data-out="res"]', el); if (!o) return;
      const P = A.P, reg = P.ndvi.porSector || {};
      const fechas = [...new Set(Object.values(reg).flatMap(r => (r.serie || []).map(x => x.fecha)))].sort();
      if (!fechas.length) { o.innerHTML = ''; return; }
      const fSel = A.temp.fechaRes && fechas.includes(A.temp.fechaRes) ? A.temp.fechaRes : fechas[fechas.length - 1];
      const sSel = A.temp.secRes && P.sectores.find(s => s.id === A.temp.secRes) ? A.temp.secRes : (P.sectores[0] || {}).id;
      const filas = P.sectores.map(s => { const x = ((reg[s.id] || {}).serie || []).find(r => r.fecha === fSel); return { s, x }; });
      const conInd = E.INDICES_CLAVES.filter(k => k !== 'ndvi' && filas.some(({ x }) => x && x.ind && x.ind[k]));
      const idxGr = ['ndvi'].concat(E.INDICES_CLAVES.filter(k => k !== 'ndvi' && filas.some(({ x }) => x && x.gr && x.gr[k])));
      const kGr = idxGr.includes(A.temp.idxGrupo) ? A.temp.idxGrupo : 'ndvi', DG = E.INDICES[kGr];
      const kSerie = A.temp.idxSerie && (A.temp.idxSerie === 'ndvi' || conIndAlguna(reg, A.temp.idxSerie)) ? A.temp.idxSerie : 'ndvi';
      const celda = (k, st) => { if (!st) return '<td class="muted">–</td>'; const D = E.INDICES[k], t = (st.media - D.rango[0]) / (D.rango[1] - D.rango[0]); return `<td title="p10–p90: ${n0(st.p10, 3)} – ${n0(st.p90, 3)} · CV ${n0(st.cv, 0)}%"><i class="sw" style="background:${C.rampa(t, D.rampa === 'agua' ? 'agua' : undefined)}"></i>${n0(st.media, 3)}</td>`; };
      o.innerHTML = card('2 · Índices por sector', `<div class="row wrap"><label class="fld inline"><span>Fecha</span><select id="f-res2">${fechas.map(f => `<option ${f === fSel ? 'selected' : ''}>${f}</option>`).join('')}</select></label><button class="btn sm" id="b-xls-ind">${ico('bajar')} Descargar Excel</button><span class="muted small">Promedio de los píxeles sin nubes de cada sector. Pasa el cursor sobre un valor para ver el rango (p10–p90).</span></div>
        <div class="tabla-wrap"><table class="tbl compacta tbl-ind"><thead><tr><th>Sector</th><th>Píxeles</th><th>Nubes</th><th>NDVI</th>${conInd.map(k => `<th title="${esc(E.INDICES[k].titulo)}">${E.INDICES[k].nombre}</th>`).join('')}</tr></thead><tbody>${filas.map(({ s, x }) => x ? `<tr class="${x.nubosa ? 'tenue' : ''}"><td><i class="dot" style="background:${Geo.colorVariedad(s.variedad)}"></i>${esc(s.nombre)}${x.nubosa ? ' <span class="chip coral sm">Nublada</span>' : ''}</td><td>${x.n ?? '–'}</td><td>${x.nubesPct != null ? n0(x.nubesPct) + '%' : '–'}</td>${celda('ndvi', (x.ind && x.ind.ndvi) || { media: x.ndviMedio, p10: NaN, p90: NaN, cv: NaN })}${conInd.map(k => celda(k, x.ind && x.ind[k])).join('')}</tr>` : `<tr><td>${esc(s.nombre)}</td><td colspan="${3 + conInd.length}" class="muted">Sin datos para esta fecha</td></tr>`).join('')}</tbody></table></div>
        ${alertasIndices(filas, conInd)}`) +
        card('Evolución en la temporada', `<div class="row wrap"><div class="chips" id="idx-serie">${['ndvi'].concat(E.INDICES_CLAVES.filter(k => k !== 'ndvi' && conIndAlguna(reg, k))).map(k => `<button class="btn sm ${k === kSerie ? 'on' : ''}" data-is="${k}">${E.INDICES[k].nombre}</button>`).join('')}</div><div class="chips" id="idx-temp"></div><span class="muted small">${kSerie === 'ndvi' ? 'NDVI del cluster dominante (el que entra al Kc).' : 'Promedio del sector. ' + esc(E.INDICES[kSerie].titulo) + '.'}</span></div><div id="ch-serie"></div>`) +
        card('3 · Grupos por silueta (k-medias)', `<div class="row wrap"><label class="fld inline"><span>Fecha</span><select id="f-res">${fechas.map(f => `<option ${f === fSel ? 'selected' : ''}>${f}</option>`).join('')}</select></label><div class="chips">${idxGr.map(k => `<button class="btn sm ${k === kGr ? 'on' : ''}" data-ig="${k}" title="${esc(E.INDICES[k].titulo)}">${E.INDICES[k].nombre}</button>`).join('')}</div></div>
        <p class="muted small">En cada sector los píxeles de ${DG.nombre} se agrupan con k-medias (óptimo exacto en 1D) probando de 2 a ${A.cfgAgrupar().kMax} grupos; el número de grupos lo decide el mayor coeficiente silueta entre los k con zonas de superficie suficiente. Grupo 1 = ${esc(DG.bajo)}. El grupo dominante es el de mayor superficie${kGr === 'ndvi' ? ' y su NDVI es el que entra al Kc' : ''}. Toca un sector para ver su silueta y la distribución.</p>
        <div class="tabla-wrap"><table class="tbl compacta clickable"><thead><tr><th>Sector</th><th>Píxeles</th><th>k óptimo</th><th>Silueta</th><th>Grupos (${DG.nombre} medio · superficie)</th><th>${DG.nombre} dominante</th>${kGr === 'ndvi' ? '<th>Kc NDVI</th>' : ''}</tr></thead><tbody>${filas.map(({ s, x }) => { const g = A.grupoDe(x, kGr); return g ? `<tr data-sec="${s.id}" class="${s.id === sSel ? 'sel' : ''} ${x.nubosa ? 'tenue' : ''}"><td><i class="dot" style="background:${Geo.colorVariedad(s.variedad)}"></i>${esc(s.nombre)}</td><td>${x.n ?? '–'}</td><td>${g.k}</td><td>${g.silueta != null ? n0(g.silueta, 2) : '–'}</td><td><div class="chips">${g.clusters.map((c, j) => `<span class="cl ${j === g.dominante ? 'dom' : ''}" style="--c:${A.colorCluster(j, g.k, DG.rampa)}">${n0(c.media, 2)} · ${n0(c.areaHa, 2)} ha</span>`).join('')}</div></td><td><b>${n0(g.domMedia, 3)}</b>${x.nubosa ? ' <span class="chip coral sm">Nublada</span>' : ''}</td>${kGr === 'ndvi' ? `<td>${n0(E.kcNDVI(g.domMedia, P.demanda.ndviKc), 2)}</td>` : ''}</tr>` : `<tr><td>${esc(s.nombre)}</td><td colspan="${kGr === 'ndvi' ? 6 : 5}" class="muted">${x ? 'Sin grupos para este índice (vuelve a calcular la imagen)' : 'Sin datos para esta fecha'}</td></tr>`; }).join('')}</tbody></table></div>
        <div class="grid2 mt"><div><h4>Silueta por número de grupos · <span id="sil-n"></span></h4><div id="ch-sil"></div></div><div><h4>Distribución de ${DG.nombre} en el sector</h4><div id="ch-hist"></div></div></div>`);
      o.insertAdjacentHTML('beforeend', A.cardFechasCalc()); A.enlazarFechasCalc(o, () => { this.selFecha(); this.botonesMapa(); this.repintar(); this.salidas(el); });
      $('#f-res').onchange = $('#f-res2').onchange = e => { A.temp.fechaRes = e.target.value; this.salidas(el); };
      $$('[data-is]', o).forEach(b => b.onclick = () => { A.temp.idxSerie = b.dataset.is; this.salidas(el); });
      $$('[data-ig]', o).forEach(b => b.onclick = () => { A.temp.idxGrupo = b.dataset.ig; this.salidas(el); });
      $('#b-xls-ind').onclick = () => exportarIndices();
      $$('[data-sec]', o).forEach(tr => tr.onclick = () => { A.temp.secRes = tr.dataset.sec; this.salidas(el); });
      const s = P.sectores.find(x => x.id === sSel), x = s && ((reg[s.id] || {}).serie || []).find(r => r.fecha === fSel);
      $('#sil-n').textContent = s ? s.nombre + ' · ' + DG.nombre : '';
      const gS = A.grupoDe(x, kGr);
      if (gS && gS.silScores && gS.silScores.length) C.chart($('#ch-sil'), { x: gS.silScores.map(q => 'k=' + q.k), height: 200, legend: false, series: [{ name: 'Silueta', type: 'bar', color: COL.agua, values: gS.silScores.map(q => q.s) }], fmtDec: 3, silInfo: { k: gS.k, s: gS.silueta } });
      else $('#ch-sil').innerHTML = '<p class="muted">Sin datos de silueta (promedio importado, muy pocos píxeles o imagen calculada antes de esta función).</p>';
      const m = P.ndvi.mapas && P.ndvi.mapas[fSel], lab = A.gruposMapa(m, kGr);
      if (m && s && lab && gS) {
        const si = m.sids.indexOf(s.id), vals = kGr === 'ndvi' ? null : m.ind && m.ind[kGr];
        const px = []; m.pix.forEach((p, i) => { if (p[4] !== si || lab[i] == null) return; const v = vals ? vals[i] : p[2]; if (v != null) px.push([v, lab[i]]); });
        if (px.length) {
          let lo = Math.min(...px.map(q => q[0])), hi = Math.max(...px.map(q => q[0])); if (hi - lo < 1e-6) { lo -= 0.01; hi += 0.01; }
          const nb = 30, w = (hi - lo) / nb, bins = Array.from({ length: nb }, (_, b) => lo + b * w);
          C.chart($('#ch-hist'), { x: bins.map(b => (b + w / 2).toFixed(2)), height: 200, stacked: true, yLabel: 'píxeles', series: Array.from({ length: gS.k }, (_, c) => ({ name: 'Grupo ' + (c + 1) + (c === gS.dominante ? ' (dominante)' : ''), type: 'bar', color: A.colorCluster(c, gS.k, DG.rampa), values: bins.map((b, bi) => px.filter(q => q[1] === c && q[0] >= b && (q[0] < b + w || (bi === nb - 1 && q[0] <= hi))).length) })) });
        } else $('#ch-hist').innerHTML = '<p class="muted">Sin píxeles válidos.</p>';
      } else $('#ch-hist').innerHTML = '<p class="muted">La distribución está disponible para las últimas 4 imágenes procesadas.</p>';
      const AU = window.Auto, tempsS = AU ? [...new Set(fechas.map(f => AU.inicioTemporada(f)))].sort().reverse() : [], tSel = A.temp.tempSerie && tempsS.includes(A.temp.tempSerie) ? A.temp.tempSerie : 'todas';
      const chT = $('#idx-temp'); if (chT) chT.innerHTML = tempsS.length > 1 ? `<span class="muted small">Temporada:</span> ` + ['todas'].concat(tempsS).map(t => `<button class="btn sm ${t === tSel ? 'on' : ''}" data-ts="${t}">${t === 'todas' ? 'Ambas (eje continuo)' : AU.etiquetaTemporada(t)}</button>`).join('') : '';
      $$('[data-ts]', o).forEach(b => b.onclick = () => { A.temp.tempSerie = b.dataset.ts; this.salidas(el); });
      const fT = tSel === 'todas' ? fechas : fechas.filter(f => AU.inicioTemporada(f) === tSel);
      const fS = kSerie === 'ndvi' ? fT : fT.filter(f => P.sectores.some(s => { const r = ((reg[s.id] || {}).serie || []).find(q => q.fecha === f); return r && r.ind && r.ind[kSerie]; }));
      const series = P.sectores.map((s, i) => ({ name: s.nombre, type: 'line', dots: true, color: Geo.colorVariedad(s.variedad), dash: ['', '6 3', '2 3', '8 3 2 3'][Math.floor(i / 3) % 4], values: fS.map(f => { const r = ((reg[s.id] || {}).serie || []).find(q => q.fecha === f); if (!r || r.nubosa) return NaN; return kSerie === 'ndvi' ? r.ndviDom : (r.ind && r.ind[kSerie] ? r.ind[kSerie].media : NaN); }) }));
      C.chart($('#ch-serie'), { x: fS.map(f => E.fmtCorta(f) + (tSel === 'todas' && tempsS.length > 1 ? ' ' + f.slice(2, 4) : '')), xFull: fS, height: 260, yLabel: E.INDICES[kSerie].nombre, series, fmtDec: 3, noZero: true });
    }
  };
  /** Parámetros de agrupamiento (k lo decide la silueta; kMax y regla de superficie mínima son configurables en Satélite) */
  /** Opciones de lectura de imágenes: margen interior (m, 0 = sin margen) y dilatación de la máscara de nubes (píxeles SCL de 20 m, 0–2) */
  A.opcionesCalc = () => { const n = (A.P && A.P.ndvi) || {}; return { margenM: Math.max(0, Math.min(50, +(n.margenM ?? 5))), dilatar: Math.max(0, Math.min(2, Math.round(+(n.dilatarNubes ?? 0)))), relleno: n.rellenoFechas !== false,
    compuestoDias: Math.max(0, Math.min(30, Math.round(+(n.compuestoDias ?? 15)))), interpolar: n.interpolarHuecos !== false, sin7: n.excluirSinClasificar === true, sin2: n.excluirOscuro === true, testRefl: n.testReflectancia === true }; };
  /** v2.36: opciones de cálculo + las escenas de otras fechas (≤ 10 días) para rellenar lo que quede sin dato, si el usuario lo activó */
  A.opcionesCalcFecha = (fecha, escenas) => { const o = A.opcionesCalc(); if (o.relleno && o.compuestoDias > 0 && escenas && escenas.length) o.rellenoEscenas = Geo.vecinasRelleno(escenas, fecha, o.compuestoDias, 10, 85); return o; };
  A.cfgAgrupar = () => { const n = (A.P && A.P.ndvi) || {}; return { kMax: Math.max(2, Math.min(8, +n.kMax || 8)), minFrac: n.minFracZona ?? 0.05, minHa: n.minHaZona ?? 0.05, suave: n.agruparSobre === 'suave', sigma: 1 }; }; // v2.44: por defecto k-medias + silueta sobre el NDVI original de cada píxel; el suavizado es opcional
  /** Contexto de agrupamiento de un mapa: valores originales y suavizados (gauss normalizado por sector) de cada índice, calculados una sola vez */
  function contextoAgrupar(m, cfg) {
    const xs = m.pix.map(p => p[0]), ys = m.pix.map(p => p[1]), gs = m.pix.map(p => p[4]), c = {};
    const ctx = { arr: k => c['a' + k] || (c['a' + k] = k === 'ndvi' ? m.pix.map(p => p[2]) : m.ind[k]), sm: k => c['s' + k] || (c['s' + k] = E.suavizarPix(xs, ys, gs, ctx.arr(k), m.res, cfg.sigma)) };
    return ctx;
  }
  /** Agrupa los píxeles de los índices de un sector con la silueta decidiendo k (o s.kManual). Escribe las etiquetas en m.pix[i][3] (NDVI) y m.gr[k][i]; devuelve {clave: resultado de clusterAuto} */
  function agruparSector(m, si, s, cfg, ctx, kManual) {
    const pixelHa = m.res * m.res / 10000, pos = [], out = {};
    m.pix.forEach((p, i) => { if (p[4] === si) pos.push(i); });
    ['ndvi'].concat(Object.keys(m.ind || {})).forEach(k => {
      const a = ctx.arr(k), pv = pos.filter(i => a[i] != null && isFinite(a[i]));
      pos.forEach(i => { if (k === 'ndvi') m.pix[i][3] = 0; else if (m.gr && m.gr[k]) m.gr[k][i] = null; });
      if (pv.length < 3) return;
      const orig = pv.map(i => a[i]), X = (cfg.suave ? pv.map(i => ctx.sm(k)[i]) : orig).map(v => [v]);
      const cl = E.clusterAuto(X, { kMax: cfg.kMax, minFrac: cfg.minFrac, minHa: cfg.minHa, pixelHa, valsOrig: orig, kFijo: kManual || undefined });
      cl.sigma = cfg.suave ? cfg.sigma : 0;
      pv.forEach((i, j) => { if (k === 'ndvi') m.pix[i][3] = cl.labels[j]; else m.gr[k][i] = cl.labels[j]; });
      out[k] = cl;
    });
    return out;
  }
  /** Segmentos de todo el campo para cada índice (mismo método, con todos los píxeles) */
  function agruparCampo(m, cfg, ctx) {
    const pixelHa = m.res * m.res / 10000, grCampo = {};
    ['ndvi'].concat(Object.keys(m.ind || {})).forEach(k => {
      const arr = ctx.arr(k), pos = []; arr.forEach((v, i) => { if (v != null && isFinite(v)) pos.push(i); });
      if (pos.length < 6) return;
      const orig = pos.map(i => arr[i]), X = (cfg.suave ? pos.map(i => ctx.sm(k)[i]) : orig).map(v => [v]);
      const c3 = E.clusterAuto(X, { kMax: cfg.kMax, minFrac: cfg.minFrac, minHa: cfg.minHa, pixelHa, valsOrig: orig }), lab = arr.map(() => null); pos.forEach((i, j) => lab[i] = c3.labels[j]);
      c3.sigma = cfg.suave ? cfg.sigma : 0;
      grCampo[k] = Object.assign(resumenGrupos(c3), { labels: lab });
    });
    return grCampo;
  }
  /** Campos de la serie de un sector que dependen del agrupamiento del NDVI (el Kc usa ndviDom: media del grupo dominante con los píxeles originales) */
  function camposGrupo(cl) {
    return { k: cl.k, silueta: cl.silueta != null ? +cl.silueta.toFixed(4) : undefined, silScores: cl.silScores.map(q => ({ k: q.k, s: +q.s.toFixed(4), ok: q.ok })), kAuto: cl.kAuto, silAuto: +cl.silAuto.toFixed(4), umb: (cl.umbrales || []).map(u => +u.toFixed(5)), sig: cl.sigma, homogeneo: cl.homogeneo || undefined, manual: cl.manual || undefined,
      clusters: cl.clusters.map(c => ({ id: c.id, n: c.n, areaHa: c.areaHa, media: c.media, min: c.min, max: c.max, sd: c.sd })), dominante: cl.dominante, ndviDom: cl.clusters[cl.dominante].media };
  }
  /** Guarda resultados NDVI de una fecha: clusters por sector + mapa de píxeles. Si el resultado trae solo algunos sectores, conserva los del mapa ya guardado de esa fecha */
  function registrarNDVI(r, fuente, opts) {
    const P = A.P; P.ndvi.porSector = P.ndvi.porSector || {}; P.ndvi.mapas = P.ndvi.mapas || {};
    const sids = P.sectores.map(s => s.id), cfg = A.cfgAgrupar();
    // v2.36.1 · compuesto temporal: fechas usadas por píxel. p[5] = 0/ausente: fecha principal · k > 0: fecha m.fu[k-1] (observación válida más cercana) · -1: interpolado de los vecinos del sector
    const claves = new Set((r.claves || []).filter(k => k !== 'ndvi')), prev = P.ndvi.mapas[r.fecha], cubiertos = new Set(Object.keys(r.porSector));
    const mantener = prev && prev.epsg === r.epsg && prev.res === r.res ? prev.pix.map((p, i) => ({ p, i })).filter(({ p }) => { const id = prev.sids[p[4]]; return !cubiertos.has(id) && sids.includes(id); }) : [];
    if (mantener.length && prev.ind) Object.keys(prev.ind).forEach(k => claves.add(k));
    const fu = []; r.pix.forEach(p => { if (p.f && !fu.includes(p.f)) fu.push(p.f); }); if (mantener.length && prev.fu) mantener.forEach(({ p }) => { const f = p[5] > 0 && prev.fu[p[5] - 1]; if (f && !fu.includes(f)) fu.push(f); }); fu.sort();
    const pix = r.pix.map(p => { const a = [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, p.v, 0, sids.indexOf(p.sid)], c = p.i ? -1 : p.f ? fu.indexOf(p.f) + 1 : 0; if (c) a.push(c); return a; });
    const indMapa = {}; claves.forEach(k => { indMapa[k] = r.pix.map(p => p.ind && p.ind[k] != null ? p.ind[k] : null).concat(mantener.map(({ i }) => prev.ind && prev.ind[k] ? prev.ind[k][i] : null)); });
    const grMapa = {}; claves.forEach(k => grMapa[k] = pix.map(() => null).concat(mantener.map(({ i }) => prev.gr && prev.gr[k] ? prev.gr[k][i] : null)));
    mantener.forEach(({ p }) => { const a = [p[0], p[1], p[2], p[3], sids.indexOf(prev.sids[p[4]])], c = p[5] > 0 ? fu.indexOf((prev.fu || [])[p[5] - 1]) + 1 : p[5] < 0 ? -1 : 0; if (c) a.push(c); pix.push(a); });
    // margen interior usado por sector (B en m; 0 = sin margen) y dilatación de nubes: se guardan en el mapa
    const margen = {}; if (mantener.length && prev.margen) mantener.forEach(({ p }) => { const id = prev.sids[p[4]]; if (prev.margen[id] != null) margen[id] = prev.margen[id]; });
    Object.keys(r.porSector).forEach(id => { const q = r.porSector[id]; if (q && q.margen) margen[id] = q.margen.B; });
    const m = { epsg: r.epsg, res: r.res, sids, pix, fuente: mantener.length ? prev.fuente : fuente, ind: claves.size ? indMapa : undefined, gr: claves.size ? grMapa : undefined, escena: mantener.length ? prev.escena : undefined, margen: r.opciones || Object.keys(margen).length ? margen : undefined, margenPedido: r.opciones ? r.opciones.margenM : (mantener.length ? prev.margenPedido : undefined), dilat: r.opciones ? r.opciones.dilatar : (mantener.length ? prev.dilat : undefined), margenSin: Object.keys(r.porSector).filter(id => r.porSector[id] && r.porSector[id].margen && r.porSector[id].margen.sinMargen) };
    // v2.36: cobertura del sector en esa fecha (píxeles válidos / total, con el mosaico de las escenas de la fecha) y fechas usadas para rellenar
    const cob = {}; if (mantener.length && prev.cob) Object.keys(prev.cob).forEach(id => { if (!cubiertos.has(id) && sids.includes(id)) cob[id] = prev.cob[id]; });
    Object.keys(r.porSector).forEach(id => { const q = r.porSector[id]; if (!q || !q.total) return; cob[id] = { t: q.total, v: q.vals.length, n: q.nubes || 0, s: q.sinDato || 0, b: q.borde || 0 }; if (q.interpolados) cob[id].i = q.interpolados; if (q.rellenados) { cob[id].r = q.rellenados; cob[id].f = Object.keys(q.relleno || {}).sort(); } });
    if (r.proc) { P.ndvi.proc = P.ndvi.proc || {}; P.ndvi.proc[r.fecha] = r.proc; }
    m.cob = cob; m.comp = 1; if (fu.length) m.fu = fu; if (r.opciones && r.opciones.relleno) m.compDias = r.compuestoDias; if (r.escenasUsadas && r.escenasUsadas.length > 1) m.mos = r.escenasUsadas.length;
    const ctx = contextoAgrupar(m, cfg);
    P.sectores.forEach((s, si) => {
      const d = r.porSector[s.id]; if (!d || !d.total) return;
      const vals = d.vals, nubesPct = d.total ? ((d.nubes || 0) + (d.sinDato || 0)) / d.total * 100 : 0;
      if (vals.length < 3) return;
      const out = agruparSector(m, si, s, cfg, ctx, s.kManual), cl = out.ndvi; if (!cl) return;
      const reg = P.ndvi.porSector[s.id] = P.ndvi.porSector[s.id] || { serie: [] };
      reg.serie = (reg.serie || []).filter(x => x.fecha !== r.fecha);
      const ind = {}; if (d.ind) Object.keys(d.ind).forEach(k => { const st = E.statsIndice(d.ind[k]); if (st) ind[k] = roundStats(st); });
      const gr = {}; Object.keys(out).filter(k => k !== 'ndvi').forEach(k => gr[k] = resumenGrupos(out[k]));
      reg.serie.push(Object.assign({ ind: Object.keys(ind).length ? ind : undefined, gr: Object.keys(gr).length ? gr : undefined, fecha: r.fecha, n: vals.length, nubesPct, nubosa: nubesPct > 40, ndviMedio: E.mean(vals), fuente }, camposGrupo(cl)));
      reg.serie.sort((a, b) => a.fecha.localeCompare(b.fecha));
    });
    m.grCampo = agruparCampo(m, cfg, ctx);
    if (!m.ind) delete m.ind; if (!m.gr) delete m.gr; if (!m.escena) delete m.escena; ['margen', 'margenPedido', 'dilat'].forEach(k => { if (m[k] === undefined) delete m[k]; }); if (!m.margenSin.length) delete m.margenSin;
    P.ndvi.mapas[r.fecha] = m;
    // se guardan los 4 mapas más recientes (la fecha recién calculada siempre se conserva)
    const ks = Object.keys(P.ndvi.mapas).sort();
    if (opts && opts.auto) { ks.slice(0, Math.max(0, ks.length - 4)).forEach(k => delete P.ndvi.mapas[k]); } // revisión automática (v2.10): una fecha antigua no desplaza a los 4 mapas más recientes; su serie sí queda guardada
    else ks.filter(k => k !== r.fecha).slice(0, Math.max(0, ks.length - 4)).forEach(k => delete P.ndvi.mapas[k]);
    P.ndvi.ultimaFecha = Object.keys(P.ndvi.mapas).sort().pop();
    if (!(opts && opts.auto)) { A.temp.fechaMapa = r.fecha; A.temp.fechaRes = r.fecha; }
  }
  A.registrarNDVI = registrarNDVI;
  /** Procedencia guardada de una fecha (v2.43); null = calculada antes de v2.43 (copia AWS sin verificar) */
  A.procDeFecha = f => { const P = A.P, p = P && P.ndvi && P.ndvi.proc && P.ndvi.proc[f]; if (p) return p; const e = P && P.ndvi && P.ndvi.mapas && P.ndvi.mapas[f] && P.ndvi.mapas[f].escena; return e && e.fuente ? { src: e.fuente, prod: e.producto, bl: e.baseline, ver: e.verificado } : null; };
  /** Vuelve a agrupar los mapas guardados (un sector o todos) con la configuración actual: kManual, agrupar sobre suavizados / originales, kMax, superficie mínima */
  A.reagrupar = function (sid) {
    const P = A.P, cfg = A.cfgAgrupar(); let n = 0;
    Object.keys(P.ndvi.mapas || {}).forEach(f => {
      const m = P.ndvi.mapas[f], ctx = contextoAgrupar(m, cfg); if (m.ind && !m.gr) m.gr = {}; Object.keys(m.ind || {}).forEach(k => { if (!m.gr[k]) m.gr[k] = m.pix.map(() => null); });
      m.sids.forEach((id, si) => {
        if (sid && id !== sid) return; const s = P.sectores.find(q => q.id === id), reg = P.ndvi.porSector[id], e = reg && (reg.serie || []).find(x => x.fecha === f); if (!s || !e) return;
        const out = agruparSector(m, si, s, cfg, ctx, s.kManual), cl = out.ndvi; if (!cl) return;
        Object.assign(e, camposGrupo(cl)); if (!cl.manual) delete e.manual; if (!cl.homogeneo) delete e.homogeneo;
        const gr = {}; Object.keys(out).filter(k => k !== 'ndvi').forEach(k => gr[k] = resumenGrupos(out[k])); e.gr = Object.keys(gr).length ? gr : undefined; n++;
      });
      m.grCampo = agruparCampo(m, cfg, ctx); if (m.grSuave) m.grSuave = {};
    });
    return n;
  };
  function resumenGrupos(c) {
    return { k: c.k, silueta: c.silueta != null ? +c.silueta.toFixed(4) : null, silScores: (c.silScores || []).map(q => ({ k: q.k, s: +q.s.toFixed(4), ok: q.ok })), kAuto: c.kAuto, silAuto: +c.silAuto.toFixed(4), umb: (c.umbrales || []).map(u => +u.toFixed(5)), sig: c.sigma, homogeneo: c.homogeneo || undefined, manual: c.manual || undefined, dominante: c.dominante, domMedia: +c.clusters[c.dominante].media.toFixed(4),
      clusters: c.clusters.map(q => ({ id: q.id, n: q.n, areaHa: +q.areaHa.toFixed(4), media: +q.media.toFixed(4), min: +q.min.toFixed(4), max: +q.max.toFixed(4), sd: +q.sd.toFixed(4) })) };
  }
  /** Resultado de k-medias + silueta de un índice en una fecha de un sector (el NDVI vive en los campos de siempre) */
  A.grupoDe = function (r, k) {
    if (!r) return null;
    if (k === 'ndvi') return r.clusters ? { k: r.k, silueta: r.silueta, silScores: r.silScores, kAuto: r.kAuto, silAuto: r.silAuto, umb: r.umb, sig: r.sig, homogeneo: r.homogeneo, manual: r.manual, dominante: r.dominante, domMedia: r.ndviDom, clusters: r.clusters } : null;
    return r.gr && r.gr[k] && r.gr[k].clusters ? r.gr[k] : null; // las series compactas (v2.21) solo guardan la media del grupo dominante: A.domMediaIndice
  };
  A.domMediaIndice = (r, k) => !r ? null : k === 'ndvi' ? r.ndviDom : (r.gr && r.gr[k] && r.gr[k].domMedia != null ? r.gr[k].domMedia : null);
  /** Grupo de cada píxel del mapa para un índice */
  A.gruposMapa = (m, k) => !m ? null : k === 'ndvi' ? m.pix.map(p => p[3]) : (m.gr && m.gr[k]) || null;
  function roundStats(st) { const o = {}; Object.entries(st).forEach(([k, v]) => o[k] = typeof v === 'number' && isFinite(v) ? +v.toFixed(k === 'cv' ? 1 : 4) : v); return o; }
  function conIndAlguna(reg, k) { return Object.values(reg || {}).some(r => (r.serie || []).some(x => x.ind && x.ind[k])); }
  /** Avisos simples: sectores con NDMI o NDVI claramente bajo el resto del campo en la fecha elegida */
  function alertasIndices(filas, conInd) {
    const al = [];
    const chequear = (k, etiqueta) => {
      const vs = filas.filter(({ x }) => x && !x.nubosa && x.ind && x.ind[k]).map(({ s, x }) => ({ s, v: x.ind[k].media }));
      if (vs.length < 3) return;
      const med = E.quantile(vs.map(q => q.v), 0.5), sd = Math.sqrt(E.mean(vs.map(q => (q.v - med) ** 2)));
      vs.filter(q => q.v < med - Math.max(1.5 * sd, 0.05)).forEach(q => al.push(`<b>${esc(q.s.nombre)}</b>: ${etiqueta} (${E.INDICES[k].nombre} ${n0(q.v, 2)} vs. mediana del campo ${n0(med, 2)})`));
    };
    chequear('ndvi', 'vigor más bajo que el resto');
    if (conInd.includes('ndmi')) chequear('ndmi', 'menos agua en el follaje; revisa riego y sonda');
    if (conInd.includes('ndre')) chequear('ndre', 'menos clorofila; revisa nutrición');
    return al.length ? `<div class="aviso sol small mt"><b>Para revisar en terreno:</b><ul>${al.map(a => `<li>${a}</li>`).join('')}</ul></div>` : '';
  }
  async function exportarIndices() {
    const P = A.P, reg = P.ndvi.porSector || {};
    const filas = [['Fecha', 'Sector', 'Variedad', 'Índice', 'Media', 'Mediana', 'p10', 'p90', 'Desv. estándar', 'CV %', 'Píxeles', 'Nubes %', 'Fuente']];
    P.sectores.forEach(s => ((reg[s.id] || {}).serie || []).forEach(x => {
      const ind = Object.assign({ ndvi: { media: x.ndviMedio, n: x.n } }, x.ind || {});
      Object.entries(ind).forEach(([k, st]) => filas.push([x.fecha, s.nombre, s.variedad || '', (E.INDICES[k] || {}).nombre || k, st.media, st.mediana ?? '', st.p10 ?? '', st.p90 ?? '', st.sd ?? '', st.cv ?? '', st.n ?? x.n ?? '', x.nubesPct != null ? +x.nubesPct.toFixed(1) : '', x.fuente || '']));
    }));
    const dom = [['Fecha', 'Sector', 'k óptimo', 'Silhouette', 'NDVI cluster dominante', 'Kc NDVI']];
    P.sectores.forEach(s => ((reg[s.id] || {}).serie || []).forEach(x => dom.push([x.fecha, s.nombre, x.k, x.silueta ?? '', x.ndviDom, +E.kcNDVI(x.ndviDom, P.demanda.ndviKc).toFixed(3)])));
    const grs = [['Fecha', 'Sector', 'Índice', 'k óptimo', 'Silueta', 'Grupo', 'Media del grupo', 'Mínimo', 'Máximo', 'Superficie (ha)', 'Píxeles', 'Dominante']];
    P.sectores.forEach(s => ((reg[s.id] || {}).serie || []).forEach(x => ['ndvi'].concat(Object.keys(x.gr || {})).forEach(k => { const g = A.grupoDe(x, k); if (!g) return; g.clusters.forEach((c, j) => grs.push([x.fecha, s.nombre, (E.INDICES[k] || {}).nombre || k, g.k, g.silueta ?? '', j + 1, c.media, c.min ?? '', c.max ?? '', c.areaHa, c.n, j === g.dominante ? 'sí' : ''])); })));
    const def = [['Índice', 'Nombre', 'Fórmula', 'Uso']].concat(E.INDICES_CLAVES.map(k => [E.INDICES[k].nombre, E.INDICES[k].titulo, E.INDICES[k].formula, E.INDICES[k].uso]));
    await IO.exportXLSX(`indices_${(P.finca.nombre || 'campo').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '')}.xlsx`, { 'Índices por sector': filas, 'Grupos por silueta': grs, 'NDVI y Kc': dom, 'Definiciones': def });
  }

  /* ================= SUELO CEM ================= */
  /* La vista Suelo (CEM) está en js/cem.js */
  function ndviDomUltimo(sid) { const r = (A.P.ndvi.porSector || {})[sid]; if (!r || !r.serie || !r.serie.length) return null; const v = r.serie.filter(x => !x.nubosa); return v.length ? v[v.length - 1].ndviDom : null; }
  A.ndviDomUltimo = ndviDomUltimo;
  /** Zonas de manejo automáticas: variedad + suelo (CEM) + vigor (NDVI); si falta algo usa lo disponible */
  A.autoZonas = function () {
    const P = A.P; if (!P || P.sectores.length < 3) return;
    const datos = P.sectores.map(s => ({ id: s.id, variedad: s.variedad, ndviDom: ndviDomUltimo(s.id) ?? NaN, cemMedia: s.cemMedia ?? NaN }));
    if (!datos.some(d => isFinite(d.ndviDom) || isFinite(d.cemMedia))) return;
    const firma = JSON.stringify([datos, P.zonasCfg]);
    if (A.temp.firmaZonas === firma) return; A.temp.firmaZonas = firma;
    const r = E.zonasSectores(datos, { usarVariedad: !(P.zonasCfg && P.zonasCfg.usarVariedad === false) });
    P.zonas = r;
    P.sectores.forEach(s => { const a = r.ok && r.asignacion.find(x => x.id === s.id); s.zonaManejo = a ? a.zona : null; });
  };
})(window);
