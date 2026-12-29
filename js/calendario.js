/* Water Budget · v2.47 · «Calendario de riego» en Programa de riego.
 * Muestra por mes, en una grilla de lunes a domingo, qué sectores riegan cada día y cuánto dura cada riego.
 * Es SOLO LECTURA: no cambia ningún cálculo. Usa exactamente el plan que seguirá el productor, con la misma prioridad que los turnos:
 * ajuste del productor de la semana > plan práctico (tiempo mínimo por riego) > plan de la tesis (ETc máxima semanal, riego hasta capacidad de campo).
 * Si hay turnos configurados (cabezales, caudal o llaves manuales), agrega el horario de cada riego. Descarga .ics (calendario del teléfono) y CSV. */
(function (root) {
  'use strict';
  const E = root.Engine || (typeof require !== 'undefined' ? require('./engine.js') : null);
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS_L = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  const FUENTE = { ajuste: 'Tu ajuste de la semana', practico: 'Plan práctico (tiempo mínimo por riego)', tesis: 'Plan de la tesis' };

  /**
   * Días con riego de toda la temporada: { 'AAAA-MM-DD': [{ sectorId, nombre, variedad, semana, t (h), mm (lámina bruta), m3, fuente }] }.
   * Misma regla que E.turnos para elegir el plan de cada semana y sector.
   */
  function diasRiego(P, R) {
    const out = {}; if (!E || !R || !R.prog || !R.semanas) return out;
    const aj = (P && P.programa && P.programa.ajustes) || {};
    R.semanas.forEach((w, i) => R.prog.forEach(ps => {
      const x = ps.semanas && ps.semanas[i]; if (!x) return;
      const a = aj[ps.id + '|' + i], pra = !a && x.practico ? x.practico : null;
      const f = pra ? E.frecuenciaEntera({ riegos: pra.riegos, dias: pra.frec.dias, offsets: pra.frec.offsets, inicio: w.inicio }) : E.frecuenciaPlan(x, w.inicio, a);
      const t = a && isFinite(+a.tRiego) ? +a.tRiego : pra ? pra.tRiego : x.tRiego;
      if (!(t > 0) || !f.riegos) return;
      const nd = w.dias || f.dias || 7, mm = t * (ps.pp || 0);
      f.offsets.forEach(o => {
        if (o < 0 || o >= nd) return;
        const fe = E.addDays(w.inicio, o);
        (out[fe] = out[fe] || []).push({ sectorId: ps.id, nombre: ps.nombre, variedad: ps.variedad, semana: i, t, mm, m3: mm * (ps.area || 0) * 10, fuente: a ? 'ajuste' : pra ? 'practico' : 'tesis' });
      });
    }));
    Object.values(out).forEach(L => L.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true })));
    return out;
  }
  /** Horario de cada riego (solo si hay turnos configurados): { 'fecha|sectorId': { inicio, fin } } para las semanas indicadas */
  function horarios(P, R, semanas) {
    const out = {}; if (!E || !E.turnos || !E.turnosActivo || !E.turnosActivo(P || {})) return out;
    (semanas || []).forEach(i => {
      if (!R.semanas[i]) return;
      let res; try { res = E.turnos(P, R.prog, i, { inicio: R.semanas[i].inicio }); } catch (e) { return; }
      res.dias.forEach(d => d.bloques.forEach(b => { out[d.fecha + '|' + b.sectorId] = { inicio: b.inicio, fin: b.fin, movido: !!b.movido }; }));
    });
    return out;
  }
  /** Meses de la temporada: ['AAAA-MM', …] */
  function mesesTemporada(R) {
    if (!R || !R.semanas || !R.semanas.length) return [];
    const a = R.semanas[0].inicio.slice(0, 7), b = R.semanas[R.semanas.length - 1].fin.slice(0, 7), out = [];
    let [y, m] = a.split('-').map(Number);
    for (let k = 0; k < 40; k++) { const s = y + '-' + String(m).padStart(2, '0'); out.push(s); if (s >= b) break; m++; if (m > 12) { m = 1; y++; } }
    return out;
  }
  /** Celdas del mes (lunes primero): [{ fecha | null }] en múltiplos de 7 */
  function grillaMes(ym) {
    const [y, m] = ym.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, cel = [];
    for (let k = 0; k < lead; k++) cel.push(null);
    for (let d = 1; d <= n; d++) cel.push(ym + '-' + String(d).padStart(2, '0'));
    while (cel.length % 7) cel.push(null);
    return cel;
  }
  const filtra = (L, sel, grDe) => !sel ? L : sel.startsWith('g:') ? L.filter(r => grDe(r.sectorId) === sel.slice(2)) : L.filter(r => r.sectorId === sel);
  const durTxt = t => { const mi = Math.round(t * 60), h = Math.floor(mi / 60), m = mi % 60; return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`; };
  /** Archivo .ics (RFC 5545) con un evento por riego: con hora si hay turnos, si no de día completo */
  function ics(filas, titulo) {
    const esc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const plegar = l => { const out = []; let s = l; while (s.length > 73) { out.push(s.slice(0, 73)); s = ' ' + s.slice(73); } out.push(s); return out.join('\r\n'); };
    const f8 = f => f.replace(/-/g, ''), hh = h => h.replace(':', '') + '00', st = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Water Budget//Calendario de riego//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(titulo || 'Riego')];
    filas.forEach(r => {
      L.push('BEGIN:VEVENT', 'UID:' + f8(r.fecha) + '-' + String(r.sectorId).replace(/[^\w-]/g, '') + '@water-budget', 'DTSTAMP:' + st);
      if (r.inicio && r.fin && r.fin > r.inicio) L.push('DTSTART:' + f8(r.fecha) + 'T' + hh(r.inicio), 'DTEND:' + f8(r.fecha) + 'T' + hh(r.fin));
      else L.push('DTSTART;VALUE=DATE:' + f8(r.fecha), 'DTEND;VALUE=DATE:' + f8(E.addDays(r.fecha, 1)));
      L.push('SUMMARY:' + esc(`Riego ${r.nombre} · ${durTxt(r.t)}`), 'DESCRIPTION:' + esc(`${r.nombre}${r.variedad ? ' (' + r.variedad + ')' : ''}: riego de ${durTxt(r.t)}, lámina bruta ${(Math.round(r.mm * 10) / 10).toString().replace('.', ',')} mm, ${Math.round(r.m3)} m³. ${FUENTE[r.fuente] || ''}.`), 'TRANSP:TRANSPARENT', 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(plegar).join('\r\n') + '\r\n';
  }
  /** Filas planas (fecha ascendente) para .ics, CSV y Excel. desde/hasta: 'AAAA-MM-DD' inclusive (opcionales) */
  function filasPlanas(dias, hor, desde, hasta, sel, grDe) {
    const out = [];
    Object.keys(dias).sort().forEach(f => {
      if ((desde && f < desde) || (hasta && f > hasta)) return;
      filtra(dias[f], sel, grDe || (() => '')).forEach(r => { const h = (hor || {})[f + '|' + r.sectorId]; out.push(Object.assign({ fecha: f }, r, h ? { inicio: h.inicio, fin: h.fin } : {})); });
    });
    return out;
  }
  const API = { diasRiego, horarios, mesesTemporada, grillaMes, ics, filasPlanas, durTxt, FUENTE };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.CalendarioRiego = API;

  /* ======================= Interfaz (solo en el navegador) ======================= */
  const A = root.APP; if (!A || !E) return;
  const { $, $$, esc, n0, hm, ico, card, modal, toast } = A;
  const LS = 'wb.calendario.abierto';
  const abiertoGuardado = () => { try { return localStorage.getItem(LS) !== '0'; } catch (e) { return true; } };
  const guardarAbierto = v => { try { localStorage.setItem(LS, v ? '1' : '0'); } catch (e) { /* sin almacenamiento */ } };
  const hoyLocal = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const grDe = sid => ((A.P.sectores || []).find(x => x.id === sid) || {}).grupoRiego || '';
  const color = v => (root.Geo && root.Geo.colorVariedad) ? root.Geo.colorVariedad(v) : '#5EEAD4';
  const nombreMes = ym => { const [y, m] = ym.split('-').map(Number); return MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1) + ' ' + y; };
  const nomArch = s => String(s || 'finca').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'finca';

  A.pintarCalendario = function (cont, R) {
    if (!cont) return;
    const P = A.P; if (!R || !R.prog || !R.prog.length) { cont.innerHTML = ''; return; }
    let dias; try { dias = diasRiego(P, R); } catch (e) { console.warn('calendario', e); cont.innerHTML = ''; return; }
    const meses = mesesTemporada(R); if (!meses.length) { cont.innerHTML = ''; return; }
    const hoy = hoyLocal();
    if (!A.temp.calMes || !meses.includes(A.temp.calMes)) A.temp.calMes = meses.includes(hoy.slice(0, 7)) ? hoy.slice(0, 7) : meses[0];
    const ym = A.temp.calMes, sel = A.temp.calSec || '', iM = meses.indexOf(ym);
    if (sel && !(sel.startsWith('g:') ? P.sectores.some(s => s.grupoRiego === sel.slice(2)) : R.prog.some(s => s.id === sel))) A.temp.calSec = '';
    const cel = grillaMes(ym), ini = R.semanas[0].inicio, fin = R.semanas[R.semanas.length - 1].fin;
    const semIni = {}; R.semanas.forEach((w, i) => { semIni[w.inicio] = i; });
    const semMes = [...new Set(R.semanas.map((w, i) => (w.fin >= ym + '-01' && w.inicio <= ym + '-31') ? i : -1).filter(i => i >= 0))];
    const hor = horarios(P, R, semMes), conHora = Object.keys(hor).length > 0;
    const grs = [...new Set(P.sectores.map(s => s.grupoRiego).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    const MAXV = A.temp.calSec ? 6 : 4;
    const celdas = cel.map(f => {
      if (!f) return '<div class="cal-d cal-vacio" aria-hidden="true"></div>';
      const fuera = f < ini || f > fin, L = filtra(dias[f] || [], A.temp.calSec || '', grDe), dnum = +f.slice(8), sIdx = semIni[f];
      const items = L.slice(0, L.length > MAXV ? MAXV - 1 : MAXV).map(r => { const h = hor[f + '|' + r.sectorId]; return `<span class="cal-r${r.fuente === 'ajuste' ? ' aj' : ''}" title="${esc(r.nombre)} · ${esc(durTxt(r.t))}${h ? ' · ' + h.inicio + '–' + h.fin : ''}"><i class="dot" style="background:${color(r.variedad)}"></i><span class="cal-n">${esc(r.nombre)}</span><b>${hm(r.t)}</b>${h ? `<small class="cal-h">${h.inicio}</small>` : ''}</span>`; }).join('');
      const mas = L.length > MAXV ? `<span class="cal-mas">+${L.length - (MAXV - 1)} más</span>` : '';
      return `<button type="button" class="cal-d${fuera ? ' fuera' : ''}${f === hoy ? ' hoy' : ''}${L.length ? ' con' : ''}" data-cal-dia="${f}" ${L.length ? '' : 'tabindex="-1"'} aria-label="${dnum} de ${MESES[+f.slice(5, 7) - 1]}: ${L.length ? L.length + (L.length === 1 ? ' riego' : ' riegos') : 'sin riego'}"><span class="cal-num">${dnum}${sIdx != null ? `<small class="cal-sem" title="Inicio de la semana ${sIdx + 1} de la temporada">S${sIdx + 1}</small>` : ''}</span>${items}${mas}</button>`;
    }).join('');
    // resumen del mes por sector
    const filasMes = filasPlanas(dias, hor, ym + '-01', ym + '-31', A.temp.calSec || '', grDe), porSec = {};
    filasMes.forEach(r => { const o = porSec[r.sectorId] = porSec[r.sectorId] || { nombre: r.nombre, variedad: r.variedad, n: 0, h: 0, m3: 0, dias: [] }; o.n++; o.h += r.t; o.m3 += r.m3; o.dias.push(+r.fecha.slice(8)); });
    const orden = Object.values(porSec).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true }));
    const resumen = orden.length ? `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Riegos en ${esc(MESES[+ym.slice(5) - 1])}</th><th>Horas</th><th>Volumen</th><th>Días del mes</th></tr></thead><tbody>${orden.map(o => `<tr><td><i class="dot" style="background:${color(o.variedad)}"></i><b>${esc(o.nombre)}</b> <small class="muted">${esc(o.variedad || '')}</small></td><td>${o.n}</td><td>${hm(o.h)}</td><td>${n0(o.m3)} m³</td><td><small>${o.dias.join(', ')}</small></td></tr>`).join('')}<tr class="tot"><td>Total</td><td>${filasMes.length}</td><td>${hm(E.sum(orden.map(o => o.h)))}</td><td>${n0(E.sum(orden.map(o => o.m3)))} m³</td><td></td></tr></tbody></table></div>` : '<p class="muted small">No hay riegos en este mes para lo que elegiste.</p>';
    const opts = `<option value="">Todos los sectores</option>${grs.length ? `<optgroup label="Grupos de riego">${grs.map(g => `<option value="g:${esc(g)}" ${A.temp.calSec === 'g:' + g ? 'selected' : ''}>Grupo ${esc(g)}</option>`).join('')}</optgroup>` : ''}<optgroup label="Sectores">${R.prog.map(s => `<option value="${esc(s.id)}" ${A.temp.calSec === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</optgroup>`;
    const abierto = cont.querySelector('details') ? cont.querySelector('details').open : abiertoGuardado();
    cont.innerHTML = card('Calendario de riego', `<details class="det-cal" ${abierto ? 'open' : ''}><summary class="link">Calendario de riego del mes (qué sector riega cada día y cuánto dura)</summary>
      <p class="muted small">Muestra el mismo plan de las tablas de arriba, día por día: <b>tu ajuste</b> de la semana si lo hiciste, si no el <b>plan práctico</b> (tiempo mínimo por riego) y si no el de la tesis. Cada riego indica el sector y su duración (h:mm)${conHora ? ' y la hora de inicio de los turnos' : ''}. Toca un día para ver el detalle. No cambia ningún cálculo.</p>
      <div class="row wrap cal-ctl"><button class="btn sm" type="button" data-cal-prev ${iM <= 0 ? 'disabled' : ''} aria-label="Mes anterior">‹</button><select data-cal-mes aria-label="Mes">${meses.map(m => `<option value="${m}" ${m === ym ? 'selected' : ''}>${nombreMes(m)}${m === hoy.slice(0, 7) ? ' (hoy)' : ''}</option>`).join('')}</select><button class="btn sm" type="button" data-cal-next ${iM >= meses.length - 1 ? 'disabled' : ''} aria-label="Mes siguiente">›</button><select data-cal-sec aria-label="Sectores">${opts}</select>${meses.includes(hoy.slice(0, 7)) && ym !== hoy.slice(0, 7) ? '<button class="btn sm ghost" type="button" data-cal-hoy>Hoy</button>' : ''}</div>
      <div class="cal" role="grid" aria-label="Calendario de riego de ${esc(nombreMes(ym))}"><div class="cal-sem-h">${DIAS_L.map(d => `<span>${d}</span>`).join('')}</div><div class="cal-g">${celdas}</div></div>
      <p class="muted small cal-ley"><span class="cal-r aj"><b>Borde</b></span> = semana con tu ajuste. «S» = día en que empieza una semana de la temporada (semana 1 = días 1–7 desde el inicio de temporada). Los días grises están fuera de la temporada.</p>
      <h4>Resumen de ${esc(nombreMes(ym))}</h4>${resumen}
      <div class="row wrap"><button class="btn sm" type="button" data-cal-ics="mes">${ico('bajar')} Calendario del mes (.ics)</button><button class="btn sm" type="button" data-cal-ics="temp">${ico('bajar')} Toda la temporada (.ics)</button><button class="btn sm" type="button" data-cal-csv>${ico('bajar')} Descargar CSV del mes</button></div>
      <p class="muted small">El archivo .ics se abre en Google Calendar, Outlook o el calendario del teléfono y agrega cada riego como evento${conHora ? ' con su horario' : ' de día completo (configura los turnos para que tengan hora)'}. Solo baja lo que elegiste en «Sectores».</p></details>`, { id: 'card-calendario' });
    const det = cont.querySelector('details'); det.addEventListener('toggle', () => guardarAbierto(det.open));
    const ir = m => { A.temp.calMes = m; A.pintarCalendario(cont, R); };
    const bp = $('[data-cal-prev]', cont), bn = $('[data-cal-next]', cont), bh = $('[data-cal-hoy]', cont);
    if (bp) bp.onclick = () => iM > 0 && ir(meses[iM - 1]);
    if (bn) bn.onclick = () => iM < meses.length - 1 && ir(meses[iM + 1]);
    if (bh) bh.onclick = () => ir(hoy.slice(0, 7));
    $('[data-cal-mes]', cont).onchange = e => ir(e.target.value);
    $('[data-cal-sec]', cont).onchange = e => { A.temp.calSec = e.target.value; A.pintarCalendario(cont, R); };
    const nom = nomArch(P.finca && P.finca.nombre), suf = A.temp.calSec ? '_' + nomArch(A.temp.calSec.startsWith('g:') ? 'grupo_' + A.temp.calSec.slice(2) : (R.prog.find(s => s.id === A.temp.calSec) || {}).nombre) : '';
    $$('[data-cal-ics]', cont).forEach(b => b.onclick = () => {
      const temp = b.dataset.calIcs === 'temp', h2 = temp ? horarios(P, R, R.semanas.map((w, i) => i)) : hor;
      const F = filasPlanas(dias, h2, temp ? null : ym + '-01', temp ? null : ym + '-31', A.temp.calSec || '', grDe);
      if (!F.length) { toast('No hay riegos para descargar con lo que elegiste.', 'error'); return; }
      IO.download(`Calendario_riego_${nom}${suf}_${temp ? 'temporada' : ym}.ics`, ics(F, `Riego ${P.finca && P.finca.nombre ? P.finca.nombre : ''}`.trim()), 'text/calendar;charset=utf-8');
    });
    $('[data-cal-csv]', cont).onclick = () => {
      if (!filasMes.length) { toast('No hay riegos en este mes para lo que elegiste.', 'error'); return; }
      const q = v => { v = String(v == null ? '' : v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const rows = [['fecha', 'dia', 'semana_temporada', 'sector', 'variedad', 'duracion_h', 'duracion_hmm', 'inicio', 'fin', 'lamina_bruta_mm', 'volumen_m3', 'plan']];
      filasMes.forEach(r => rows.push([r.fecha, E.diaSemana(r.fecha), r.semana + 1, r.nombre, r.variedad || '', r.t.toFixed(2), hm(r.t), r.inicio || '', r.fin || '', r.mm.toFixed(1), r.m3.toFixed(1), FUENTE[r.fuente]]));
      IO.download(`Calendario_riego_${nom}${suf}_${ym}.csv`, '\ufeff' + rows.map(r => r.map(q).join(',')).join('\n'), 'text/csv;charset=utf-8');
    };
    $$('[data-cal-dia].con', cont).forEach(b => b.onclick = () => verDia(b.dataset.calDia, dias, hor, R, cont));
  };
  function verDia(f, dias, hor, R, cont) {
    const L = filtra(dias[f] || [], A.temp.calSec || '', grDe); if (!L.length) return;
    const conHora = L.some(r => hor[f + '|' + r.sectorId]), sem = L[0].semana, w = R.semanas[sem];
    const dn = (E.DIAS_NOMBRE && E.DIAS_NOMBRE[new Date(E.ms(f)).getUTCDay()]) || E.diaSemana(f), tit = `${dn.charAt(0).toUpperCase() + dn.slice(1)} ${+f.slice(8)} de ${MESES[+f.slice(5, 7) - 1]}`;
    const filas = L.map(r => { const h = hor[f + '|' + r.sectorId]; return `<tr><td><i class="dot" style="background:${color(r.variedad)}"></i><b>${esc(r.nombre)}</b> <small class="muted">${esc(r.variedad || '')}</small></td><td><b>${hm(r.t)}</b> <small class="muted">${esc(durTxt(r.t))}</small></td>${conHora ? `<td>${h ? h.inicio + '–' + h.fin + (h.movido ? ' <small class="muted">(movido por la llave manual)</small>' : '') : '<small class="muted">Sin horario</small>'}</td>` : ''}<td>${n0(r.mm, 1)} mm</td><td>${n0(r.m3)} m³</td><td><small>${esc(FUENTE[r.fuente])}</small></td></tr>`; }).join('');
    modal({ titulo: `Riego del ${tit}`, ancho: true, html: `<p class="muted small">Semana ${sem + 1} de la temporada (${E.fmtCorta(w.inicio)} al ${E.fmtCorta(w.fin)}). Lámina bruta = duración × precipitación del sistema.</p><div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Duración</th>${conHora ? '<th>Horario</th>' : ''}<th>Lámina bruta</th><th>Volumen</th><th>Plan</th></tr></thead><tbody>${filas}</tbody></table></div>`, botones: [{ txt: 'Ver la semana en el plan', v: 'sem', cls: 'ghost' }, { txt: 'Cerrar', v: null, cls: 'primary' }] }).then(v => {
      if (v !== 'sem') return;
      A.temp.sem = sem; const vista = A.vistas[A.vista], el = $('#view');
      if (vista && vista.salidas && el) { vista.salidas(el); const o = $('[data-out="semana"]', el); if (o) o.scrollIntoView({ behavior: 'smooth' }); }
    });
  }
  /** Filas para la hoja «Calendario diario» del Excel del Programa (toda la temporada, todos los sectores) */
  A.calendarioFilasExcel = function (P, R) {
    const dias = diasRiego(P, R), hor = horarios(P, R, R.semanas.map((w, i) => i)), F = filasPlanas(dias, hor);
    const rows = [['Fecha', 'Día', 'Semana', 'Sector', 'Variedad', 'Duración (h)', 'Duración (h:mm)', 'Inicio', 'Fin', 'Lámina bruta (mm)', 'Volumen (m³)', 'Plan']];
    F.forEach(r => rows.push([r.fecha, E.diaSemana(r.fecha), R.semanas[r.semana].label, r.nombre, r.variedad || '', +r.t.toFixed(2), hm(r.t), r.inicio || '', r.fin || '', +r.mm.toFixed(1), +r.m3.toFixed(1), FUENTE[r.fuente]]));
    return rows;
  };
})(typeof window !== 'undefined' ? window : globalThis);
