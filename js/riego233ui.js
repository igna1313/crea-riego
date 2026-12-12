/* CREA RIEGO · v2.33 · Interfaz del módulo de riego: decisión según el agua (arriba de Demanda), tiempo y frecuencia por método y fuente de los riegos (Programa),
 * datos de entrada de los métodos y datos de campo Ea · CU · Es (Métodos y parámetros), jerarquía de Demanda y Balance. El cálculo está en js/riego233.js.
 * Solo AGREGA y ordena: ningún control existente se elimina (los editores de Kc, GDD y FI se mueven a «Datos de entrada de los métodos»). */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, D = root.Riego233;
  if (!A || !E || !S || !D) return;
  const { $, $$, esc, n0, hm, ico } = A;
  const U = A.ui222 || {};
  const hoyISO = () => new Date().toISOString().slice(0, 10);
  const NOM = D.NOM, NIVEL = { suficiente: 'Agua suficiente', ajustada: 'Agua ajustada', escasa: 'Agua escasa' }, CHIP = { suficiente: 'verde', ajustada: 'sol', escasa: 'coral' };
  const ESTR = { completo: 'Riego completo (100 % ETc)', rdc: 'RDC por variedad', rds: 'RDS + priorizar sectores' };
  const pc = v => isFinite(v) ? n0(v * 100, 0) + ' %' : '–';
  const cfgDec = () => { const d = A.P.demanda; const c = d.decision233 = d.decision233 || {}; if (!(+c.suficiente > 0)) c.suficiente = D.UMBRALES_DEF.suficiente; if (!(+c.escasa > 0)) c.escasa = D.UMBRALES_DEF.escasa; return c; };
  const perdTxt = p => !p ? '–' : `<b>${n0(p.pct, 1)} %</b>${isFinite(p.kg) ? `<br><small class="muted">${n0(p.kg)} kg de ${n0(p.prodKg)} kg</small>` : ''}`;

  /* ---------- evaluación con memoria (se recalcula solo si cambia R, los umbrales o el día) ---------- */
  let memo = null;
  function evaluar() {
    const R = A.R, P = A.P; if (!R || !P || !P.sectores.length) return null;
    const k = JSON.stringify([cfgDec(), hoyISO(), P.demanda.estrategia]); if (memo && memo.R === R && memo.k === k) return memo.ev;
    let ev = null; try { ev = D.evaluarAgua(S.paraMotor(P), R, { hoy: hoyISO() }); } catch (e) { console.error('decisión del agua', e); }
    memo = { R, k, ev }; return ev;
  }
  A.evaluarAgua233 = evaluar;

  /* ---------- 2) Situación del agua y decisión ---------- */
  function decisionHtml() {
    const ev = evaluar(); if (!ev) return '';
    if (ev.sinOferta) return `<div class="aviso sol small dec233" data-dec233><b>Falta ingresar tu agua disponible.</b> Indica acciones, desmarque, pozo y tranque en <a href="#agua">Agua disponible</a>: hasta entonces no se puede decidir cuánto regar según el agua que hay.</div>`;
    const F = ev.finca, u = ev.umbrales, w = ev.semanaLabel, lam = F.lamina;
    const kpi = (cls, ic, t, b, s) => `<div class="kpi ${cls}">${ico(ic)}<div><small>${t}</small><b>${b}</b><span>${s}</span></div></div>`;
    const top = `<div class="dec-top">
      <div class="dec-estado ${F.nivel}" data-dec233-nivel="${F.nivel}"><small>Situación del agua · toda la finca</small><b>${NIVEL[F.nivel]}</b><span>Esta semana (${esc(w)}) el agua cubre <b>${pc(F.cSem)}</b> de la demanda · el resto de la temporada <b>${pc(F.cResto)}</b> · toda la temporada <b>${pc(F.cTemp)}</b> (método más exigente con datos propios: ${esc(NOM[F.exigente] || '')})</span></div>
      <div class="dec-estado"><small>Estrategia recomendada</small><b>${esc(ESTR[F.estrategia])}</b><span>${F.estrategia === 'completo' ? 'Reponer toda la ETc para mantener la producción.' : F.estrategia === 'rdc' ? 'Recortes solo en las etapas tolerantes; se protege floración‑cuaje.' : 'Fracción fija y prioridad por sector: el agua no alcanza para todos.'} Lámina de esta semana: <b>${n0(lam.m3)} m³</b>${lam.completoM3 > 0 ? ` (${n0(lam.m3 / lam.completoM3 * 100, 0)} % de los ${n0(lam.completoM3)} m³ del riego completo)` : ''}</span></div>
      <div class="dec-estado"><small>Producción estimada (FAO‑33)</small><b>${F.perdida ? '−' + n0(F.perdida.pct, 1) + ' %' : '–'}</b><span>${F.perdida && isFinite(F.perdida.kg) ? `≈ ${n0(F.perdida.kg)} kg de ${n0(F.perdida.prodKg)} kg esperados con la estrategia recomendada` : 'pérdida de rendimiento con la estrategia recomendada' + (F.perdida ? '' : '')}${F.perdida && !isFinite(F.perdida.kg) ? ' · ingresa el rendimiento de cada sector (Métodos y parámetros → Rendimiento) para verla en kg' : ''}</span></div></div>`;
    const avisos = [...new Set([].concat(F.notas, ev.sectores.filter(x => x.anticipar).length && !F.anticipar ? ['Algunos sectores anticipan déficit de temporada aunque esta semana alcance: revisa su fila.'] : []))].map(t => `<div class="aviso ${F.nivel === 'escasa' ? 'sol' : 'verde'} small">${esc(t)}</div>`).join('');
    const filas = ev.sectores.map(s => {
      const l = s.lamina;
      return `<tr data-sec="${esc(s.id)}"><td><b>${esc(s.nombre)}</b></td>
        <td><span class="chip ${CHIP[s.nivel]} sm">${NIVEL[s.nivel]}</span><span class="porque">semana ${pc(s.cSem)} · resto ${pc(s.cResto)} · temporada ${pc(s.cTemp)}${s.anticipar ? '<br><b>anticipa déficit</b>' : ''}</span></td>
        <td><b>${esc(NOM[s.metodo])}</b><span class="porque">${esc(s.motivoMetodo)}</span></td>
        <td><b>${esc(ESTR[s.estrategia])}</b></td>
        <td>${l ? `${n0(l.mm, 1)} mm<br><small class="muted">${n0(l.m3)} m³${l.pct < 100 ? ` (${n0(l.pct, 0)} % ETc)` : ''}</small>` : '–'}</td>
        <td>${perdTxt(s.perdida)}</td></tr>`;
    }).join('');
    const est = F.estrategias, rec = F.estrategia;
    const filasEst = ['completo', 'rdc', 'rds'].map(k => `<tr class="${k === rec ? 'dec-sel' : ''}"><td><b>${ESTR[k]}</b>${k === rec ? ' <span class="chip verde sm">recomendada</span>' : ''}</td><td>${est[k] ? perdTxt(est[k]) : '–'}</td></tr>`).join('');
    const lp = F.lp ? (() => { const f = v => F.lp.unidad === 'clp' ? '$' + n0(v.clp) : F.lp.unidad === 'kg' ? n0(v.kg) + ' kg' : n0(v.pct, 2) + ' %'; return `<div class="aviso small"><b>Reparto óptimo (programación lineal de «Si el agua no alcanza»):</b> pérdida ${f(F.lp.lp)} frente a ${f(F.lp.prioridad)} con la prioridad por sector. <a href="#balance">Ver el reparto en Balance</a>.</div>`; })() : (F.nivel === 'escasa' ? '<div class="aviso small">El reparto por sector con programación lineal está en <a href="#balance">Balance → Si el agua no alcanza</a>.</div>' : '');
    const tabla = ev.tabla.map(r => `<tr class="${r.nivel === F.nivel ? 'dec-sel' : ''}"><td><b>${esc(r.etiqueta)}</b></td><td>${esc(r.cond)}</td><td>${esc(r.metodo)}</td><td>${esc(r.estrategia)}</td></tr>`).join('');
    const mets = F.metodos.map(m => `<tr><td><b>${esc(m.nombre)}</b>${m.propio ? '' : ' <span class="chip sm">supuesto de la planilla</span>'}</td><td>${pc(m.cSem)}</td><td>${pc(m.cResto)}</td><td>${pc(m.cTemp)}</td><td>${n0(m.brutaM3)} m³</td></tr>`).join('');
    const c = cfgDec();
    return `<div class="dec233" data-dec233>
      ${top}${avisos}
      <h4>Qué hacer en cada sector</h4>
      <div class="tabla-wrap"><table class="tbl compacta t-cards-no"><thead><tr><th>Sector</th><th>Situación del agua</th><th>Método de Kc recomendado y por qué</th><th>Estrategia</th><th>Lámina esta semana</th><th>Pérdida estimada de producción</th></tr></thead><tbody>${filas}</tbody></table></div>
      <h4>Pérdida de producción con cada estrategia (toda la finca)</h4>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Estrategia</th><th>Pérdida de rendimiento estimada (FAO‑33)</th></tr></thead><tbody>${filasEst}</tbody></table></div>${lp}
      <p class="muted small">Pérdida = Σ Ky·(ETc − ETa)/ΣETc por etapa (Ky editables en Balance → «Si el agua no alcanza»); la ETa de cada semana es lo que la estrategia pide por la fracción que el agua alcanza a cubrir (el déficit cae donde el agua se acaba). Es una estimación para contrastar con la producción, no una medición.</p>
      <h4>Cobertura del agua por método de Kc (toda la finca)</h4>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Método</th><th>C semana (${esc(w)})</th><th>C resto de la temporada</th><th>C temporada</th><th>Demanda bruta</th></tr></thead><tbody>${mets}</tbody></table></div>
      <h4>Reglas de decisión</h4>
      <p class="small"><b>C = oferta disponible / demanda bruta</b>, con tranque, pozo y evaporación (como en «Agua disponible»). Se usa el menor entre la semana y el resto de la temporada, con el método más exigente que tenga datos propios.</p>
      <div class="tabla-wrap"><table class="tbl compacta" data-dec233-reglas><thead><tr><th>Situación</th><th>Cuándo</th><th>Método de Kc</th><th>Estrategia</th></tr></thead><tbody>${tabla}</tbody></table></div>
      <div class="umbrales">${A.fld('Agua suficiente si C ≥', 'demanda.decision233.suficiente', { step: 0.05, min: 0.2, max: 3, help: 'Umbral editable (1,0 por defecto).' })}${A.fld('Agua escasa si C <', 'demanda.decision233.escasa', { step: 0.05, min: 0.05, max: 2, help: 'Umbral editable (0,7 por defecto). Entre ambos: agua ajustada.' })}</div>
      <p class="muted small">Umbrales vigentes: suficiente ≥ ${n0(u.suficiente, 2)} · escasa < ${n0(u.escasa, 2)}.</p></div>`;
  }
  function enlazarDecision(box) {
    A.enlazar(box, null, () => { A.cambio(); });
  }
  A.decision233 = { html: decisionHtml, enlazar: enlazarDecision, evaluar };

  /* repinta la tarjeta de decisión cuando cambian los datos (sin molestar si el usuario está escribiendo en ella) */
  function repintarDecision(el) {
    const box = el && el.querySelector('#guia-metodos'); if (!box || !A.guiaMetodos) return;
    if (document.activeElement && box.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    A.guiaMetodos.pintar(el);
  }
  U.envolver && U.envolver('demanda', 'salidas', function (el) { repintarDecision(el); });
})(window);
