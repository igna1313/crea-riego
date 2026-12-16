/* Water Budget · v2.22 · Guía «¿Qué método puedo usar?» (Demanda y Kc). v2.33: arriba va la decisión según el agua (js/riego233ui.js) y esta tabla de datos queda debajo.
 * Según los datos cargados (clima, largo de brote, imágenes NDVI, sonda) muestra qué métodos de Kc están disponibles,
 * cuál se recomienda y qué falta para el siguiente. Sin imágenes → tabulado; con largo de brote → IAF; con NDVI → Al-Bakri; con sonda → FI. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado;
  if (!A || !E || !S) return;
  const { esc } = A;

  /** Cuántos sectores tienen cada tipo de dato (puro: sirve también para pruebas) */
  function inventario(P) {
    const Q = S.paraMotor(P), secs = Q.sectores || [], n = secs.length;
    const hoy = new Date().toISOString().slice(0, 10), fin = P.finca.fin, ini = P.finca.inicio, h = hoy > fin ? fin : hoy < ini ? ini : hoy;
    const conImg = secs.filter(s => (s.ndviSerie || []).some(p => isFinite(p.ndvi))).length;
    const recientes = secs.filter(s => (s.ndviSerie || []).filter(p => isFinite(p.ndvi) && p.fecha <= h && E.diffDays(p.fecha, h) <= 60).length >= 3).length;
    return {
      n,
      clima: (P.clima.dias || []).length > 30, diasClima: (P.clima.dias || []).length,
      brote: secs.filter(s => (s.iafMediciones || []).some(x => x.lbp && x.lbp.length)).length,
      ndvi: conImg, ndviRecientes: recientes,
      fi: secs.filter(s => s.fiMensual && Object.values(s.fiMensual).some(v => +v > 0)).length,
      sondas: (P.sondas || []).length,
      ref: n ? E.metodoReferencia(Q, null) : null
    };
  }
  const estado = (k, n) => !n ? ['coral', 'Sin sectores'] : k >= n ? ['verde', 'Disponible'] : k > 0 ? ['sol', `Parcial: ${k} de ${n} sectores`] : ['coral', 'Faltan datos'];
  function guia(P) {
    const I = inventario(P), n = I.n;
    const filas = [
      ['tabla', 'Tabulado (GDD)', 'Solo clima: curva Kc vs grados-día (Fidelibus et al., 2022).', I.clima ? n : 0, I.clima ? `Clima cargado (${I.diasClima.toLocaleString('es-CL')} días)` : 'No hay clima cargado', 'Carga el clima en «Clima y ETo».'],
      ['iaf', 'IAF (largo de brote)', 'Mediciones de largo de brote primario (5 brotes × 4 plantas) → área foliar → IAF → Kc (Costanza; Munitz).', I.brote, `${I.brote} de ${n} sectores con largo de brote medido`, 'Mide el largo de brote en la ficha de cada sector («Sectores de riego»).'],
      ['ndvi', 'NDVI Sentinel-2 (Al-Bakri)', 'Imágenes Sentinel-2 sin nubes: NDVI del grupo de mayor superficie → Kc.', I.ndvi, `${I.ndvi} de ${n} sectores con imágenes (${I.ndviRecientes} con 3 o más en los últimos 60 días)`, 'Dibuja los sectores y deja que «Satélite e índices» calcule las imágenes (se necesitan 3 o más sin nubes en los últimos 60 días).'],
      ['fi', 'Factor de irrigación (sonda)', 'Sonda de humedad de suelo: FI = ETc / ETo medido por la sonda.', I.fi, `${I.fi} de ${n} sectores con factor de irrigación (${I.sondas} sonda${I.sondas === 1 ? '' : 's'})`, 'Carga los datos de una sonda en «Sondas de humedad» (o ingresa el FI a mano en la ficha del sector).']
    ];
    // siguiente método a conseguir: el primero, en orden de la tesis, que todavía no cubre todos los sectores
    const orden = ['iaf', 'ndvi', 'fi'], recom = I.ref ? I.ref.m : 'tabla';
    const falta = orden.map(k => filas.find(f => f[0] === k)).filter(f => f[3] < n && f[0] !== recom);
    const sig = falta[0] || null;
    return { I, filas, recom, sig, falta };
  }
  function html(P) {
    const g = guia(P), I = g.I, n = I.n;
    const nom = { tabla: 'Tabulado', iaf: 'IAF', ndvi: 'NDVI', fi: 'Factor de irrigación' };
    const filas = g.filas.map(f => { const [cl, tx] = estado(f[3], n); return `<tr class="${f[0] === g.recom ? 'sel' : ''}"><td><b>${f[1]}</b>${f[0] === g.recom ? ' <span class="chip verde sm">Recomendado</span>' : ''}<br><small class="muted">${f[2]}</small></td><td>${esc(f[4])}</td><td><span class="chip ${cl} sm">${esc(tx)}</span></td><td class="small">${f[3] >= n && n ? '—' : esc(f[5])}</td></tr>`; }).join('');
    const dec = A.decision233 ? A.decision233.html() : '';
    return `<div class="card-h"><h3>Situación del agua y decisión de riego</h3></div>${dec}
      <div class="dec-datos"><h4>¿Qué método de Kc puedo usar? <small class="muted">(datos disponibles)</small></h4>
      <p class="small">Primero decide <b>cuánta agua hay</b> (arriba); después, los datos que cargaste fijan qué método es posible. <b>Sin imágenes → tabulado; con largo de brote → IAF; con NDVI → Al-Bakri; con sonda → factor de irrigación.</b> Con más de un método disponible, compáralos más abajo y usa el que mejor siga a tu viñedo.</p>
      <div class="aviso verde small" data-guia-recom><b>Por los datos disponibles, el método más preciso es: ${esc(nom[g.recom] || g.recom)}.</b> ${esc(I.ref ? I.ref.motivo : '')}${g.sig ? ` <b>Para el siguiente nivel (${esc(g.sig[1])}):</b> ${esc(g.sig[5])}` : ''}</div>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Método</th><th>Lo que tienes ahora</th><th>Estado</th><th>Qué falta</th></tr></thead><tbody>${filas}</tbody></table></div></div>`;
  }
  function pintar(el) {
    if (!el || !A.P || A.vista === 'metodos') return; // en «Métodos y parámetros» la guía no se muestra (ver ui222)
    let box = el.querySelector('#guia-metodos');
    if (!box) { box = document.createElement('section'); box.className = 'card'; box.id = 'guia-metodos'; const vh = el.querySelector('.vh'); if (vh && vh.parentNode === el) vh.after(box); else el.prepend(box); }
    try { box.innerHTML = html(A.P); if (A.decision233) A.decision233.enlazar(box); } catch (e) { console.warn('guía de métodos', e); box.innerHTML = ''; }
  }
  A.guiaMetodos = { inventario, guia, html, pintar };
  const v = A.vistas.demanda;
  if (v && !v._guia222) {
    v._guia222 = true; const r0 = v.render;
    v.render = function (el) { const out = r0.apply(this, arguments); pintar(el); return out; };
  }
  root.GuiaMetodos = { inventario, guia };
})(window);
