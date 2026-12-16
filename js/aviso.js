/* Water Budget · v2.24 · P20 · Aviso semanal.
 * Tarjeta «Aviso semanal» en Inicio: resumen del plan de la semana por sector, alerta si el tranque baja de un nivel configurable (P.aviso.tranqueMinPct),
 * notificación del navegador (Notification API, solo con permiso explícito) al abrir la app o al instalarla como PWA cuando cambia la semana,
 * y botones «Copiar resumen» / «Compartir» (Web Share o WhatsApp con texto).
 * NO envía correos: el envío automático requiere un servidor (plan Blaze). Cómo activarlo después: README → «Aviso semanal por correo». */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const E = isNode ? require('./engine.js') : root.Engine;
  const MIN_DEF = 25;
  const n = (v, d) => (v == null || !isFinite(v)) ? '–' : (+v).toLocaleString('es-CL', { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: 0 });
  const hm = h => { if (!isFinite(h) || h <= 0) return '0:00'; const t = Math.round(h * 60); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

  /** Índice de la semana de la temporada que contiene `hoy` (antes de empezar = 0; después de terminar = última) */
  function semanaDe(R, hoy) {
    if (!R || !R.semanas || !R.semanas.length) return { i: -1, fuera: true };
    const i = R.semanas.findIndex(w => hoy >= w.inicio && hoy <= w.fin);
    if (i >= 0) return { i, fuera: false };
    return { i: hoy < R.semanas[0].inicio ? 0 : R.semanas.length - 1, fuera: true };
  }
  /** Nivel mínimo de alerta del tranque (% del volumen máximo) */
  const minPct = P => { const v = +((P.aviso || {}).tranqueMinPct); return isFinite(v) && v >= 0 && v <= 100 ? v : MIN_DEF; };
  /** Tranque: nivel al inicio y al final de la semana i, y mínimo proyectado de la temporada desde esa semana */
  function tranque(P, R, i) {
    const t = ((P.oferta || {}).tranque) || {}, vmax = +t.volMax;
    if (!t.activo || !(vmax > 0) || i < 0) return { activo: false };
    const rows = R.optim.sim.rows, ini = i > 0 ? rows[i - 1].almacen : Math.min(+t.volIni || 0, vmax), fin = rows[i].almacen;
    let mn = Infinity, sm = -1; rows.forEach((r, k) => { if (k >= i && r.almacen < mn) { mn = r.almacen; sm = k; } });
    const u = minPct(P), pctIni = ini / vmax * 100, pctFin = fin / vmax * 100, pctMin = mn / vmax * 100;
    let alerta = null;
    if (pctIni < u) alerta = { tipo: 'bajo', texto: `El tranque está en ${n(pctIni)} % (${n(ini)} m³), bajo el nivel de aviso de ${n(u)} %.` };
    else if (pctMin < u) alerta = { tipo: 'proyectado', texto: `Según el plan, el tranque bajaría de ${n(u)} % en la semana ${R.semanas[sm].label} (${E.fmtCorta(R.semanas[sm].inicio)}), hasta ${n(pctMin)} % (${n(mn)} m³).` };
    return { activo: true, volMax: vmax, ini, fin, pctIni, pctFin, min: mn, pctMin, semMin: sm, umbralPct: u, alerta };
  }
  /** Resumen de la semana en curso por sector: lo que dice el plan (con los ajustes del productor) */
  function resumen(P, R, hoy) {
    hoy = hoy || new Date().toISOString().slice(0, 10);
    const sw = semanaDe(R, hoy); if (sw.i < 0 || !P.sectores.length) return null;
    const i = sw.i, w = R.semanas[i], aj = (P.programa && P.programa.ajustes) || {};
    const sectores = R.prog.map((s, k) => {
      const x = s.semanas[i], a = aj[s.id + '|' + i], d = R.dem.sectores[k].semanas[i];
      const pr = !a && x.practico ? x.practico : null; // v2.39 · si el plan práctico junta riegos cortos, se informa ese (misma agua)
      const riegos = a ? (+a.riegos || 0) : pr ? pr.riegos : x.riegos, tRiego = a ? (+a.tRiego || 0) : pr ? pr.tRiego : x.tRiego;
      const m3 = a ? riegos * tRiego * s.pp * s.area * 10 : x.m3;
      const frec = pr ? E.frecuenciaEntera({ riegos: pr.riegos, dias: pr.frec.dias, offsets: pr.frec.offsets, inicio: w.inicio }) : E.frecuenciaPlan(x, w.inicio, a);
      return { id: s.id, nombre: s.nombre, variedad: s.variedad, etapa: E.ETAPAS[d.etapa] || '', riegos, tRiego, horas: riegos * tRiego, m3, mm: s.area > 0 ? m3 / (s.area * 10) : 0, ajustado: !!a, frec };
    });
    const of = R.of[i] || {};
    return { i, semana: { label: w.label, inicio: w.inicio, fin: w.fin }, fueraTemporada: sw.fuera, clave: w.inicio, sectores, totalM3: sectores.reduce((a, s) => a + s.m3, 0), totalHoras: sectores.reduce((a, s) => a + s.horas, 0), ofertaM3: (of.canal || 0) + (of.pozo || 0), tranque: tranque(P, R, i) };
  }
  /** Texto plano del resumen (para copiar, compartir por WhatsApp o mostrar en la notificación) */
  function texto(P, r) {
    if (!r) return '';
    const L = [`Water Budget · ${P.finca.nombre || 'Mi viñedo'}`, `Semana ${r.semana.label} (${E.fmtCorta(r.semana.inicio)} al ${E.fmtCorta(r.semana.fin)})${r.fueraTemporada ? ' · fuera de la temporada' : ''}`];
    r.sectores.forEach(s => L.push(s.riegos > 0 ? `• ${s.nombre}: ${n(s.riegos)} riego${s.riegos === 1 ? '' : 's'} de ${hm(s.tRiego)} h · ${n(s.m3)} m³ · ${s.frec.cada}${s.frec.diasTxt ? ' (' + s.frec.diasTxt + ')' : ''}` : `• ${s.nombre}: sin riego esta semana`));
    L.push('Frecuencia en días enteros (la planilla la calcula como promedio: días de la semana ÷ riegos, por eso puede dar 1,8).');
    L.push(`Total: ${hm(r.totalHoras)} h · ${n(r.totalM3)} m³ (agua disponible esta semana: ${n(r.ofertaM3)} m³)`);
    if (r.tranque.activo) { L.push(`Tranque: ${n(r.tranque.pctIni)} % al iniciar la semana (${n(r.tranque.ini)} de ${n(r.tranque.volMax)} m³)`); if (r.tranque.alerta) L.push('ALERTA: ' + r.tranque.alerta.texto); }
    return L.join('\n');
  }
  const cuerpoNotif = (P, r) => { if (!r) return ''; const ss = r.sectores.filter(s => s.riegos > 0).length; return `Semana ${r.semana.label}: riegos en ${ss} de ${r.sectores.length} sectores, ${n(r.totalM3)} m³ en total.${r.tranque.alerta ? ' ' + r.tranque.alerta.texto : ''}`; };
  /** ¿Hay que notificar? Solo si cambió la semana desde la última notificación de esta finca en este equipo */
  const debeNotificar = (ult, clave) => !!clave && ult !== clave;
  const API = { semanaDe, resumen, tranque, texto, cuerpoNotif, debeNotificar, minPct, MIN_DEF };
  if (isNode) { module.exports = API; return; }
  root.Aviso = API;

  const A = root.APP; if (!A) return;
  const { $, esc, ico, toast, card } = A;
  const LS = 'crea_aviso_v1';
  const leer = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
  const poner = o => { try { localStorage.setItem(LS, JSON.stringify(Object.assign(leer(), o))); } catch (e) { /* sin almacenamiento */ } };
  const hay = () => typeof Notification !== 'undefined';
  const permiso = () => hay() ? Notification.permission : 'unsupported';
  const activo = () => permiso() === 'granted' && leer().notif === true;

  function actual() { const P = A.P, R = A.R; if (!P || !R || !P.sectores.length) return null; return resumen(P, R); }
  async function mostrarNotif(r) {
    const P = A.P, titulo = `Water Budget · ${P.finca.nombre || 'Mi viñedo'}`, op = { body: cuerpoNotif(P, r), tag: 'crea-semana', icon: 'img/icono-192.png', badge: 'img/icono-192.png' };
    try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg && reg.showNotification) { await reg.showNotification(titulo, op); return true; } } catch (e) { /* cae a la notificación simple */ }
    try { new Notification(titulo, op); return true; } catch (e) { return false; }
  }
  /** Se llama al abrir la app, al volver a ella y cada tanto: avisa una sola vez por semana y finca */
  async function revisar() {
    if (!activo() || !A.P) return;
    const r = actual(); if (!r) return;
    const ls = leer(), ult = (ls.ult || {})[A.P.id];
    if (!debeNotificar(ult, r.clave)) return;
    if (await mostrarNotif(r)) poner({ ult: Object.assign({}, ls.ult || {}, { [A.P.id]: r.clave }) });
  }
  async function activar() {
    if (!hay()) return toast('Este navegador no permite notificaciones. Puedes usar «Copiar resumen».', 'error');
    let p = Notification.permission;
    if (p === 'denied') return toast('Las notificaciones están bloqueadas: actívalas en los ajustes del sitio (candado junto a la dirección).', 'error');
    if (p !== 'granted') p = await Notification.requestPermission();
    if (p !== 'granted') { poner({ notif: false }); return toast('No se activaron los avisos (no diste permiso).'); }
    poner({ notif: true }); toast('Avisos activados en este equipo');
    const r = actual(); if (r && await mostrarNotif(r)) poner({ ult: Object.assign({}, leer().ult || {}, { [A.P.id]: r.clave }) });
    pintar();
  }
  function desactivar() { poner({ notif: false }); toast('Avisos desactivados en este equipo'); pintar(); }
  async function copiar() {
    const t = texto(A.P, actual()); if (!t) return;
    try { await navigator.clipboard.writeText(t); toast('Resumen copiado'); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Resumen copiado'); } catch (e2) { toast('No se pudo copiar', 'error'); } ta.remove(); }
  }
  async function compartir() {
    const t = texto(A.P, actual()); if (!t) return;
    if (navigator.share) { try { await navigator.share({ title: 'Water Budget · aviso semanal', text: t }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const w = window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
    if (!w) toast('El navegador bloqueó la ventana. Usa «Copiar resumen» y pégalo en WhatsApp.', 'error');
  }
  A.avisoSemanal = { actual, revisar, activar, desactivar, copiar, compartir, texto: () => texto(A.P, actual()) };

  /* ---- tarjeta en Inicio ---- */
  function cardHtml() {
    const P = A.P, r = actual(); if (!r) return '';
    const t = r.tranque, perm = permiso(), on = activo();
    const filas = r.sectores.map(s => `<tr><td><b>${esc(s.nombre)}</b>${s.ajustado ? ' <span class="chip sm sol">Ajustado</span>' : ''}<br><small class="muted">${esc(s.etapa)}</small></td><td>${s.riegos > 0 ? n(s.riegos) + ' × ' + hm(s.tRiego) + ' h' + '<br>' + E.frecuenciaHtml(s.frec, { sinN: true }) : '<span class="muted">Sin riego</span>'}</td><td>${n(s.m3)} m³<br><small class="muted">${n(s.mm, 1)} mm</small></td></tr>`).join('');
    const bar = t.activo ? `<div class="av-tq"><div class="av-tq-h"><b>Tranque</b> ${n(t.pctIni)} % al iniciar la semana · ${n(t.ini)} de ${n(t.volMax)} m³</div><div class="av-bar" role="img" aria-label="Nivel del tranque ${n(t.pctIni)} %"><i style="width:${Math.max(0, Math.min(100, t.pctIni))}%"></i><span style="left:${Math.min(100, t.umbralPct)}%" title="Nivel de aviso"></span></div></div>` : '<p class="muted small">Sin tranque configurado: no hay alerta de nivel.</p>';
    const alerta = t.alerta ? `<div class="aviso ${t.alerta.tipo === 'bajo' ? 'coral' : 'sol'} small" data-av-alerta><b>${t.alerta.tipo === 'bajo' ? 'Alerta del tranque' : 'Atención con el tranque'}:</b> ${esc(t.alerta.texto)}</div>` : '';
    const notif = perm === 'unsupported' ? '<span class="muted small">Este navegador no tiene notificaciones.</span>' : on ? `<button class="btn sm" data-av="off" type="button">Desactivar avisos del navegador</button>` : `<button class="btn sm" data-av="on" type="button">${ico('ok')} Activar avisos del navegador</button>`;
    return `<section class="card" id="card-aviso"><div class="card-h"><h3>Aviso semanal</h3><div class="card-acc"><span class="chip sm">${esc(r.semana.label)} · ${esc(E.fmtCorta(r.semana.inicio))} al ${esc(E.fmtCorta(r.semana.fin))}</span></div></div>
      <p class="small"><b>${n(r.totalM3)} m³</b> en ${hm(r.totalHoras)} h de riego esta semana (${r.sectores.filter(s => s.riegos > 0).length} de ${r.sectores.length} sectores).</p>
      <details class="av-det" ${r.sectores.length <= 6 ? 'open' : ''}><summary>Resumen por sector</summary><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Riego del plan <i class="q" tabindex="0" data-tip="${esc(E.NOTA_FRECUENCIA)}">?</i></th><th>Volumen</th></tr></thead><tbody>${filas}<tr class="tot"><td>Total</td><td>${hm(r.totalHoras)} h</td><td>${n(r.totalM3)} m³</td></tr></tbody></table></div><p class="muted small frec-nota" data-frec-nota>La planilla calcula la frecuencia como promedio (días de la semana ÷ riegos), por eso puede dar 1,8 días. En el campo se riega en días enteros: ${r.sectores.filter(s => s.riegos > 0).map(s => `${esc(s.nombre)}: ${s.frec.riegos} riego${s.frec.riegos === 1 ? '' : 's'}, ${s.frec.cada}, en estos días ${s.frec.diasTxt}`).join(' · ') || 'esta semana no hay riegos'}.</p></details>
      ${bar}${alerta}
      <div class="row wrap av-acc"><button class="btn sm" data-av="copiar" type="button">Copiar resumen</button><button class="btn sm" data-av="compartir" type="button">Compartir (WhatsApp)</button>${notif}
        <label class="fld inline"><span>Avisar si el tranque baja de</span><div class="inp"><input type="number" min="0" max="100" step="5" data-av-min value="${esc(minPct(P))}"><em>%</em></div></label></div>
      <p class="muted small">Los avisos del navegador se activan por equipo y solo con tu permiso: te avisan al abrir la app (o instalada en el celular) cuando cambia la semana. El envío automático por correo no está activado.</p></section>`;
  }
  let pintando = false;
  function pintar() {
    const v = $('#view'); if (!v || A.vista !== 'inicio' || pintando) return;
    pintando = true;
    try {
      const viejo = v.querySelector('#card-aviso'); const h = cardHtml();
      if (viejo && viejo.isConnected) { if (h) viejo.outerHTML = h; else viejo.remove(); } else if (h) insertar(v, h);
      enlazar(v);
    } catch (e) { console.warn('aviso semanal', e); } finally { pintando = false; }
  }
  function insertar(v, h) { const sem = v.querySelector('[data-out="semana"]'), sec = sem && sem.closest('section'); if (sec) sec.insertAdjacentHTML('afterend', h); else { const hero = v.querySelector('.hero'); if (hero) hero.insertAdjacentHTML('afterend', h); } }
  function enlazar(v) {
    const c = v.querySelector('#card-aviso'); if (!c) return;
    c.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { const k = b.dataset.av; if (k === 'copiar') copiar(); else if (k === 'compartir') compartir(); else if (k === 'on') activar(); else if (k === 'off') desactivar(); });
    const m = c.querySelector('[data-av-min]'); if (m) m.onchange = () => { let x = E.num(m.value); if (!isFinite(x)) x = MIN_DEF; x = Math.max(0, Math.min(100, x)); A.P.aviso = Object.assign({}, A.P.aviso, { tranqueMinPct: x }); A.guardarLuego(); setTimeout(pintar, 0); };
  }
  const vi = A.vistas.inicio;
  if (vi && !vi._av224) {
    vi._av224 = true; const r0 = vi.render, s0 = vi.salidas;
    vi.render = function (el) { const out = r0.apply(this, arguments); try { if (A.P.sectores.length && A.R && !el.querySelector('#card-aviso')) { const h = cardHtml(); if (h) { insertar(el, h); enlazar(el); } } } catch (e) { console.error('aviso semanal', e); } return out; };
    vi.salidas = function (el) { const out = s0.apply(this, arguments); try { const c = el && el.querySelector && el.querySelector('#card-aviso'); if (c && c.isConnected && !c.contains(document.activeElement) && !pintando) { pintar(); } } catch (e) { console.error('aviso semanal', e); } return out; };
  }
  /* ---- notificaciones: al abrir, al volver a la app y cada minuto (solo avisa si cambió la semana) ---- */
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(); });
  setInterval(revisar, 60000); setTimeout(revisar, 4000);
  // al instalar la app como PWA se ofrece activar los avisos (el permiso exige un toque del usuario)
  async function ofrecerInstalada() {
    if (!hay() || Notification.permission !== 'default' || leer().ofrecido) return; poner({ ofrecido: true });
    const v = await A.modal({ titulo: 'Avisos semanales', html: '<p>¿Quieres que Water Budget te avise cuando empiece una semana nueva, con el resumen del riego y el estado del tranque?</p><p class="muted small">Solo se usa para eso, en este equipo. Puedes desactivarlo cuando quieras desde Inicio.</p>', botones: [{ txt: 'Ahora no', v: 'null', cls: 'ghost' }, { txt: 'Activar avisos', v: 'ok', cls: 'primary' }] });
    if (v === 'ok') activar();
  }
  window.addEventListener('appinstalled', () => setTimeout(ofrecerInstalada, 800));
  try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) setTimeout(() => { if (A.P) ofrecerInstalada(); }, 6000); } catch (e) { /* sin matchMedia */ }
})(typeof window !== 'undefined' ? window : globalThis);
