/* Water Budget · v2.34 · (comparador de métodos y criterio «Planilla · semana completa») sobre v2.33 · Interfaz del módulo de riego: decisión según el agua (arriba de Demanda), tiempo y frecuencia por método y fuente de los riegos (Programa),
 * datos de entrada de los métodos y datos de campo Ea · CU · Es (Métodos y parámetros), jerarquía de Demanda y Balance. El cálculo está en js/riego233.js.
 * Solo AGREGA y ordena: ningún control existente se elimina (los editores de Kc, GDD y FI se mueven a «Datos de entrada de los métodos»). */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, S = root.Estado, D = root.Riego233;
  if (!A || !E || !S || !D) return;
  const { $, $$, esc, n0, hm, ico } = A;
  const U = A.ui222 || {};
  let nEnv = 0;
  /** Envuelve un método de una vista (con marca propia, para no chocar con los envoltorios de ui222): corre el original y después fn(el) */
  const env = (vista, metodo, fn) => { const V = A.vistas[vista]; if (!V || !V[metodo]) return; const orig = V[metodo]; V[metodo] = function () { const r = orig.apply(this, arguments); try { fn.call(this, arguments[0], r); } catch (e) { console.error(e); } return r; }; nEnv++; };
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
  let lastTop = '';
  function decisionHtml() {
    lastTop = ''; const ev = evaluar(); if (!ev) return '';
    if (ev.sinOferta) return `<div class="aviso sol small dec233" data-dec233><b>Falta ingresar tu agua disponible.</b> Indica acciones, desmarque, pozo y tranque en <a href="#agua">Agua disponible</a>: hasta entonces no se puede decidir cuánto regar según el agua que hay.</div>`;
    const F = ev.finca, u = ev.umbrales, w = ev.semanaLabel, lam = F.lamina;
    const kpi = (cls, ic, t, b, s) => `<div class="kpi ${cls}">${ico(ic)}<div><small>${t}</small><b>${b}</b><span>${s}</span></div></div>`;
    const top = `<div class="dec-top">
      <div class="dec-estado ${F.nivel}" data-dec233-nivel="${F.nivel}"><small>Situación del agua · toda la finca</small><b>${NIVEL[F.nivel]}</b><span>Esta semana (${esc(w)}) el agua cubre <b>${pc(F.cSem)}</b> de la demanda · el resto de la temporada <b>${pc(F.cResto)}</b> · toda la temporada <b>${pc(F.cTemp)}</b> (método más exigente con datos propios: ${esc(NOM[F.exigente] || '')})</span></div>
      <div class="dec-estado"><small>Estrategia recomendada</small><b>${esc(ESTR[F.estrategia])}</b><span>${F.estrategia === 'completo' ? 'Reponer toda la ETc para mantener la producción.' : F.estrategia === 'rdc' ? 'Recortes solo en las etapas tolerantes; se protege floración‑cuaje.' : 'Fracción fija y prioridad por sector: el agua no alcanza para todos.'} Lámina de esta semana: <b>${n0(lam.m3)} m³</b>${lam.completoM3 > 0 ? ` (${n0(lam.m3 / lam.completoM3 * 100, 0)} % de los ${n0(lam.completoM3)} m³ del riego completo)` : ''}</span></div>
      <div class="dec-estado"><small>Producción estimada (FAO‑33)</small><b>${F.perdida ? '−' + n0(F.perdida.pct, 1) + ' %' : '–'}</b><span>${F.perdida && isFinite(F.perdida.kg) ? `≈ ${n0(F.perdida.kg)} kg de ${n0(F.perdida.prodKg)} kg esperados con la estrategia recomendada` : 'Pérdida de rendimiento con la estrategia recomendada' + (F.perdida ? '' : '')}${F.perdida && !isFinite(F.perdida.kg) ? ' · ingresa el rendimiento de cada sector (Métodos y parámetros → Rendimiento) para verla en kg' : ''}</span></div></div>`;
    lastTop = top;
    const avisos = [...new Set([].concat(F.notas, ev.sectores.filter(x => x.anticipar).length && !F.anticipar ? ['Algunos sectores anticipan déficit de temporada aunque esta semana alcance: revisa su fila.'] : []))].map(t => `<div class="aviso ${F.nivel === 'escasa' ? 'sol' : 'verde'} small">${esc(t)}</div>`).join('');
    const filas = ev.sectores.map(s => {
      const l = s.lamina;
      return `<tr data-sec="${esc(s.id)}"><td><b>${esc(s.nombre)}</b></td>
        <td><span class="chip ${CHIP[s.nivel]} sm">${NIVEL[s.nivel]}</span><span class="porque">Semana ${pc(s.cSem)} · resto ${pc(s.cResto)} · temporada ${pc(s.cTemp)}${s.anticipar ? '<br><b>Anticipa déficit</b>' : ''}</span></td>
        <td><b>${esc(NOM[s.metodo])}</b><span class="porque">${esc(s.motivoMetodo)}</span></td>
        <td><b>${esc(ESTR[s.estrategia])}</b></td>
        <td>${l ? `${n0(l.mm, 1)} mm<br><small class="muted">${n0(l.m3)} m³${l.pct < 100 ? ` (${n0(l.pct, 0)} % ETc)` : ''}</small>` : '–'}</td>
        <td>${perdTxt(s.perdida)}</td></tr>`;
    }).join('');
    const est = F.estrategias, rec = F.estrategia;
    const filasEst = ['completo', 'rdc', 'rds'].map(k => `<tr class="${k === rec ? 'dec-sel' : ''}"><td><b>${ESTR[k]}</b>${k === rec ? ' <span class="chip verde sm">Recomendada</span>' : ''}</td><td>${est[k] ? perdTxt(est[k]) : '–'}</td></tr>`).join('');
    const lp = F.lp ? (() => { const f = v => F.lp.unidad === 'clp' ? '$' + n0(v.clp) : F.lp.unidad === 'kg' ? n0(v.kg) + ' kg' : n0(v.pct, 2) + ' %'; return `<div class="aviso small"><b>Reparto óptimo (programación lineal de «Si el agua no alcanza»):</b> pérdida ${f(F.lp.lp)} frente a ${f(F.lp.prioridad)} con la prioridad por sector. <a href="#balance">Ver el reparto en Balance</a>.</div>`; })() : (F.nivel === 'escasa' ? '<div class="aviso small">El reparto por sector con programación lineal está en <a href="#balance">Balance → Si el agua no alcanza</a>.</div>' : '');
    const tabla = ev.tabla.map(r => `<tr class="${r.nivel === F.nivel ? 'dec-sel' : ''}"><td><b>${esc(r.etiqueta)}</b></td><td>${esc(r.cond)}</td><td>${esc(r.metodo)}</td><td>${esc(r.estrategia)}</td></tr>`).join('');
    const mets = F.metodos.map(m => `<tr><td><b>${esc(m.nombre)}</b>${m.propio ? '' : ' <span class="chip sm">Supuesto de la planilla</span>'}</td><td>${pc(m.cSem)}</td><td>${pc(m.cResto)}</td><td>${pc(m.cTemp)}</td><td>${n0(m.brutaM3)} m³</td></tr>`).join('');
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
  A.decision233 = { top: () => { decisionHtml(); return lastTop; }, html: decisionHtml, enlazar: enlazarDecision, evaluar };

  /* repinta la tarjeta de decisión cuando cambian los datos (sin molestar si el usuario está escribiendo en ella) */
  function repintarDecision(el) {
    const box = el && el.querySelector('#guia-metodos'); if (!box || !A.guiaMetodos) return;
    if (document.activeElement && box.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    A.guiaMetodos.pintar(el);
  }
  env('demanda', 'salidas', function (el) { repintarDecision(el); });

  /* ---------- 5) Programa: tiempo y frecuencia de riego por método (algoritmo de la planilla) ---------- */
  const prog = () => { const p = A.P.programa = A.P.programa || {}; return p; };
  const enfocado = box => document.activeElement && box.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) && !document.activeElement.hasAttribute('data-cmp-m');
  /** v2.34.1 · nota para el productor: la planilla promedia, en el campo se riega en días enteros. det = frase de esta semana (opcional) */
  const QF = '<i class="q" tabindex="0" data-tip="' + E.NOTA_FRECUENCIA.replace(/"/g, '&quot;') + '">?</i>';
  const notaFrec = det => `<p class="aviso agua small frec-nota" data-frec-nota>${QF} <b>Frecuencia en días enteros.</b> La planilla calcula la frecuencia como promedio (días de la semana ÷ riegos), por eso puede dar 1,8 días. En el campo se riega en días enteros: ${det || 'se muestran los riegos de la semana, el intervalo entero entre ellos y los días de riego.'} El promedio queda como dato pequeño.</p>`;
  const detSemana = (sec, m, i, R) => { const x = sec && sec.metodos[m] && sec.metodos[m].semanas.find(q => q.sem === i + 1); const f = x && x.frec; return f && f.riegos ? `esta semana son ${f.riegos} riego${f.riegos === 1 ? '' : 's'}, ${f.cada}, en estos días ${f.diasTxt} (${esc(NOM[m])}).` : ''; };
  const fFrec = x => x == null ? '<span class="muted">Sin riego</span>' : 'cada ' + n0(x, 1) + ' d';
  const MS4 = ['tabla', 'ndvi', 'iaf', 'fi'], COLOR_M = { tabla: '#2a7f62', iaf: '#d98a1f', ndvi: '#2f6fb0', fi: '#8e5bc4' };
  const activos = () => D.activosDe(prog()).sort((a, b) => MS4.indexOf(a) - MS4.indexOf(b));
  function tablaTF() {
    const ev = evaluar(); if (!ev || !ev.an) return null;
    const k = JSON.stringify([prog().criterio233, prog().ventana233, prog().factor233, prog().factorSec233, prog().intMin233, prog().intMax233]);
    if (memoTF && memoTF.ev === ev && memoTF.k === k) return memoTF.r;
    const Q = S.paraMotor(A.P), r = { ev, T: D.tablaTiempoFrecuencia(Q, ev.an, { ventana: prog().ventana233 || 'resto' }) }; memoTF = { ev, k, r }; return r;
  }
  let memoTF = null;
  const intTxt = h => { const k = Object.keys(h).map(Number).sort((a, b) => a - b); return k.length ? k.map(d => `${d} d: ${h[d]}`).join(' · ') : '–'; };
  const mmTxt = v => v == null || !isFinite(v) ? '–' : n0(v, 1) + ' mm';
  function tfHtml() {
    const r = tablaTF(); if (!r) return '';
    const { ev, T } = r, R = A.R, P = A.P; if (!A.temp.tf233 || !T.sectores.some(x => x.id === A.temp.tf233)) A.temp.tf233 = T.sectores[0].id;
    const sec = T.sectores.find(x => x.id === A.temp.tf233), us = ev.sectores.find(x => x.id === sec.id), rec = us ? us.metodo : 'tabla', hoy = ev.semana;
    const ms = activos(), dat = us ? us.datos : { tabla: true }, crit = T.criterio, sem = crit === 'semanal';
    const th = ms.map(m => `<th class="${m === rec ? 'tf-rec' : ''}">${NOM[m]}${m === rec ? '<br><span class="chip verde sm">Recomendado</span>' : ''}${dat[m] ? '' : '<br><small class="tf-sup">Supuesto de la planilla</small>'}<br><small class="muted">Riegos · frecuencia entera · tiempo${sem ? ' · umbral U' : ''}</small></th>`).join('');
    const filas = R.semanas.map((w, i) => `<tr class="${i === hoy ? 'tf-hoy' : ''}"><td>${w.label}<small>${esc(E.fmtCorta(w.inicio))}${i === hoy ? ' · hoy' : ''}</small></td>${ms.map(m => { const x = sec.metodos[m] && sec.metodos[m].semanas.find(q => q.sem === i + 1); return `<td class="${m === rec ? 'tf-rec' : ''}">${x ? `${E.frecuenciaHtml(x.frec)}<small>${x.tiempo == null ? '–' : hm(x.tiempo) + ' h por riego'}</small>${sem ? `<small class="tf-u">U = ${mmTxt(x.umbral)}</small>` : ''}` : '–'}</td>`; }).join('')}</tr>`).join('');
    const fld = (l, p, o) => A.fld(l, p, o);
    const vent = fld('ETc máxima de referencia', 'programa.ventana233', { options: [['resto', 'Como la planilla (resto de la semana)'], ['semana', 'Semana completa']], help: 'Solo vale con «Planilla exacta»: la planilla toma la ETc máxima de los días de la semana desde el día anterior (así están escritos sus rangos). «Semana completa» usa el máximo de los 7 días. En «Planilla · semana completa (dinámico)» la ventana ya es siempre la semana completa.' });
    const ventH = crit === 'planilla' ? vent : vent.replace('<select ', '<select disabled ').replace('</label>', `<small>${crit === 'semanal' ? 'Fija: semana completa (7 días).' : 'No aplica con MAD.'}</small></label>`);
    const inter = ms.map(m => sec.metodos[m] ? `<b>${NOM[m]}</b> (${n0(sec.metodos[m].intervalos.length)} riegos): ${intTxt(D.distribucionIntervalos(sec.metodos[m].intervalos))}` : '').filter(Boolean).join('<br>');
    return `<div class="tf233" data-tf233>
      <div class="row wrap" style="gap:14px"><label class="fld inline"><span>Sector</span><select data-tf-sec>${T.sectores.map(x => `<option value="${esc(x.id)}" ${x.id === sec.id ? 'selected' : ''}>${esc(x.nombre)} · ${esc(x.variedad)}</option>`).join('')}</select></label>
        ${fld('Criterio de riego', 'programa.criterio233', { options: Object.entries(D.CRITERIOS), help: 'Planilla · semana completa (dinámico, por defecto): el criterio de la planilla, con la ETc máxima de los 7 días de cada semana (cada semana tiene la suya). Planilla exacta: la ventana del Excel, para validar contra la hoja. MAD: se riega al agotar la fracción permitida del agua útil.' })}
        ${ventH}
        <button class="btn" id="b-tf-xls">${ico('bajar')} Descargar Excel</button></div>
      ${sem ? `<div class="row wrap tf-par" style="gap:14px" data-tf-par>
        ${fld('Factor f (todos los sectores)', 'programa.factor233', { step: 0.05, min: 0.1, max: 5, ph: '1', help: 'Riega cuando el déficit acumulado alcanza f veces la ETc máxima diaria de la semana. 1,0 = la planilla; menos de 1 riega más seguido y menos por vez (más cómodo para el suelo), más de 1 espacia los riegos.' })}
        ${fld('Factor f de este sector', 'programa.factorSec233.' + sec.id, { step: 0.05, min: 0.1, max: 5, ph: n0(D.factorDe({ factor233: prog().factor233 }, ''), 2), help: 'Opcional. Si lo dejas vacío, este sector usa el factor de todos los sectores.' })}
        ${fld('Intervalo mínimo entre riegos (días)', 'programa.intMin233', { step: 1, min: 1, ph: 'Sin límite', help: 'Opcional. No se riega antes de esta cantidad de días desde el último riego, aunque el déficit ya alcance el umbral.' })}
        ${fld('Intervalo máximo entre riegos (días)', 'programa.intMax233', { step: 1, min: 1, ph: 'Sin límite', help: 'Opcional. Se riega al cumplirse esta cantidad de días desde el último riego, aunque el déficit no alcance el umbral.' })}</div>
      <p class="muted small">Se riega cuando el déficit acumulado alcanza <b>f × la ETc máxima diaria de la semana</b> (umbral U, en mm, de cada semana en la tabla). Factor de este sector: <b>${n0(sec.factor, 2)}</b>${T.intMin ? ` · intervalo mínimo ${T.intMin} d` : ''}${T.intMax ? ` · intervalo máximo ${T.intMax} d` : ''}.</p>` : ''}
      <p class="small">Equipo: <b>${n0(sec.pp, 2)} mm/h</b> · Ea ${n0(sec.ea, 2)} · CU ${n0(sec.cu, 2)} · Es ${n0(sec.es, 2)} · agua en el perfil a capacidad de campo ${n0(sec.cc, 1)} mm.</p>
      ${ms.length ? `<div class="tabla-wrap"><table class="tbl compacta tf-tab"><thead><tr><th>Semana</th>${th}</tr></thead><tbody>${filas}</tbody></table></div>
      ${notaFrec(detSemana(sec, rec, hoy, R))}
      <details class="small tf-int"><summary>Intervalos entre riegos de la temporada (días: n.º de riegos)</summary><p>${inter}</p></details>` : '<p class="aviso sol small">Todos los métodos están apagados: enciende al menos uno en «Comparador de métodos de demanda».</p>'}
      <p class="muted small">${crit === 'semanal' ? '<b>Algoritmo «Planilla · semana completa»</b> (diario): ETc = Kc·ETo; el agua del perfil Hw parte en CC (primer día o GDD acumulado = 0 → lleno, «RIEGO») y cada día baja en la ETc (Hw = Hw anterior − ETc); si (CC − Hw) ≥ U de esa semana, con U = f · ETc máxima diaria de los 7 días de la semana, se riega y Hw vuelve a CC («RIEGO»); si no, «NO RIEGO». Los empates exactos se resuelven siempre regando (tolerancia 1e‑9 mm). <b>Frecuencia</b> = días de la semana / días con riego; <b>tiempo</b> = ETc máxima de la semana / (PP·Ea·CU·Es), igual que la planilla.' : crit === 'planilla' ? '<b>Planilla exacta</b> (diario, para validar): ETc = Kc·ETo; el agua del perfil Hw parte en CC y baja cada día en la ETc; si (CC − Hw) ≥ ETc máxima diaria de la ventana de la planilla, se riega y Hw vuelve a CC. <b>Frecuencia</b> = días de la semana / días con riego; <b>tiempo</b> = ETc máxima diaria de la semana / (PP·Ea·CU·Es).' : '<b>Criterio MAD</b>: se riega al bajar del nivel de agotamiento permitido; tiempo = umbral de riego / (PP·Ea·CU·Es).'} Los métodos «supuesto» usan valores por defecto de la planilla (largo de brote por etapa, FI por etapa) porque el sector no tiene datos propios. Esta tabla no cambia el plan de la semana de arriba: es la referencia por método.</p></div>`;
  }
  function tfEnlazar(box) {
    A.enlazar(box, null, () => { A.cambio(); });
    const s = $('[data-tf-sec]', box); if (s) s.onchange = () => { A.temp.tf233 = s.value; pintarProg(); };
    const x = $('#b-tf-xls', box); if (x) x.onclick = () => {
      const r = tablaTF(); if (!r) return; const sec = r.T.sectores.find(q => q.id === A.temp.tf233), ms = activos();
      const fil = [['Semana', 'Inicio'].concat(...ms.map(m => [NOM[m] + ' riegos/semana', NOM[m] + ' días de riego', NOM[m] + ' intervalo (días enteros)', NOM[m] + ' frecuencia promedio (d)', NOM[m] + ' tiempo por riego (h)', NOM[m] + ' umbral U (mm)']))];
      A.R.semanas.forEach((w, i) => fil.push([w.label, w.inicio].concat(...ms.map(m => { const q = sec.metodos[m] && sec.metodos[m].semanas.find(z => z.sem === i + 1); return [q ? q.riegos : '', q && q.frec ? q.frec.diasFechas : '', q && q.frec && q.frec.riegos ? q.frec.cada : '', q && q.frecuencia != null ? +q.frecuencia.toFixed(2) : '', q && q.tiempo != null ? +q.tiempo.toFixed(3) : '', q && q.umbral != null ? +q.umbral.toFixed(2) : '']; }))));
      root.IO.exportXLSX(`Tiempo_frecuencia_${sec.nombre.replace(/\W+/g, '_')}.xlsx`, { 'Tiempo y frecuencia': fil });
    };
  }

  /* ---------- 5b) v2.34 · Comparador de los 4 métodos de demanda (Programa y Demanda) ---------- */
  function cmpDatos() {
    const r = tablaTF(); if (!r) return null; const { ev, T } = r, rec = {}; ev.sectores.forEach(x => { rec[x.id] = x.metodo; });
    return { ev, T, C: D.compararMetodos(T, { activos: activos(), oferta: A.R.of, recomendados: rec, recomendadoFinca: ev.finca ? ev.finca.metodo : null }) };
  }
  const VOL = v => n0(v) + ' m³';
  function cmpHtml(pref) {
    const d = cmpDatos(); if (!d) return ''; const { C } = d, R = A.R;
    if (!A.temp.cmp233 || (A.temp.cmp233 !== 'todos' && !C.sectores.some(x => x.id === A.temp.cmp233))) A.temp.cmp233 = 'todos';
    const sid = A.temp.cmp233, fin = sid === 'todos', U = fin ? C.finca : C.sectores.find(x => x.id === sid), rec = fin ? C.finca.recomendado : U.recomendado, ms = C.activos;
    const sw = MS4.map(m => `<label class="chk cmp-sw"><input type="checkbox" data-cmp-m="${m}" ${ms.includes(m) ? 'checked' : ''}><span><i class="sw" style="background:${COLOR_M[m]}"></i>${NOM[m]}${m === rec ? ' <span class="chip verde sm">Recomendado</span>' : ''}</span></label>`).join('');
    const sel = `<label class="fld inline"><span>Mostrar</span><select data-cmp-sec><option value="todos" ${fin ? 'selected' : ''}>Toda la finca (suma de sectores)</option>${C.sectores.map(x => `<option value="${esc(x.id)}" ${x.id === sid ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>`;
    if (!ms.length) return `<div class="cmp233" data-cmp233><div class="row wrap" style="gap:14px"><div class="cmp-sws" role="group" aria-label="Métodos a comparar">${sw}</div>${sel}</div><p class="aviso sol small">Enciende al menos un método para compararlos.</p></div>`;
    const th = ms.map(m => `<th class="${m === rec ? 'tf-rec' : ''}">${NOM[m]}${m === rec ? '<br><span class="chip verde sm">Recomendado</span>' : ''}</th>`).join('');
    const filas = R.semanas.map((w, i) => `<tr class="${i === d.ev.semana ? 'tf-hoy' : ''}"><td>${w.label}<small>${esc(E.fmtCorta(w.inicio))}${i === d.ev.semana ? ' · hoy' : ''}</small></td><td>${n0((U.oferta ? U.oferta[i] : 0))} m³</td>${ms.map(m => { const x = U.metodos[m] && U.metodos[m].semanas[i]; if (!x) return '<td>–</td>';
      return `<td class="${m === rec ? 'tf-rec' : ''}">${fin ? `<b>${n0(x.riegos)}</b> riegos · ${x.tiempo ? hm(x.tiempo) : '–'} h prom.` : `${E.frecuenciaHtml(x.frec)}<br>${x.tiempo == null ? '–' : hm(x.tiempo)} h por riego`}<small>${mmTxt(x.laminaMm)} · ${VOL(x.volM3)}</small><small>ETc ${mmTxt(x.etcMm)}</small></td>`; }).join('')}</tr>`).join('');
    const tot = ms.map(m => { const t = U.metodos[m] && U.metodos[m].total; return t ? `<tr class="${m === rec ? 'dec-sel' : ''}"><td><i class="sw" style="background:${COLOR_M[m]}"></i><b>${NOM[m]}</b>${m === rec ? ' <span class="chip verde sm">Recomendado</span>' : ''}</td><td>${mmTxt(t.etcMm)}</td><td>${mmTxt(t.laminaMm)}</td><td>${VOL(t.volM3)}</td><td>${n0(t.riegos)}</td><td>${n0(t.horas, 0)} h</td></tr>` : ''; }).join('');
    const ofTot = sum2(U.oferta || []);
    return `<div class="cmp233" data-cmp233>
      <div class="row wrap" style="gap:14px"><div class="cmp-sws" role="group" aria-label="Métodos a comparar">${sw}</div>${sel}</div>
      <p class="muted small">Enciende o apaga cada método: al apagarlo desaparece de la tabla de tiempo y frecuencia, de los gráficos y de los totales (se recuerda en el proyecto). El método «recomendado» es el que elige el algoritmo de decisión según el agua disponible.</p>
      <h4>Tiempo de riego por semana (h por riego)</h4><div class="chart-box" data-cmp-g="t" role="img" aria-label="Tiempo de riego por semana y método"></div>
      <h4>Agua semanal (m³) y oferta disponible</h4><div class="chart-box" data-cmp-g="v" role="img" aria-label="Agua semanal por método y oferta"></div>
      <h4>Totales de temporada · ${fin ? 'toda la finca' : esc(U.nombre)}</h4>
      <div class="tabla-wrap"><table class="tbl compacta cmp-tot"><thead><tr><th>Método</th><th>ETc de la temporada</th><th>Lámina aplicada</th><th>Volumen</th><th>Riegos</th><th>Horas de riego</th></tr></thead><tbody>${tot}</tbody><tfoot><tr><td><b>Oferta disponible</b> (canal + pozo${fin ? '' : ', por superficie'})</td><td colspan="5">${VOL(ofTot)}</td></tr></tfoot></table></div>
      <h4>Por semana · ${fin ? 'toda la finca' : esc(U.nombre)}</h4>
      <div class="tabla-wrap"><table class="tbl compacta tf-tab"><thead><tr><th>Semana</th><th>Oferta</th>${th}</tr></thead><tbody>${filas}</tbody></table></div>
      ${fin ? '' : notaFrec('')}<p class="muted small">Por método y semana: riegos (entero), frecuencia en días enteros (cada X días, con los días de riego) y promedio de la planilla; tiempo = ETc máxima de la semana / (PP·Ea·CU·Es); lámina = riegos × tiempo × PP (mm brutos aplicados); volumen = lámina × superficie; ETc = suma de la semana (mm) con el Kc de cada método. ${fin ? 'En «toda la finca» los volúmenes y riegos se suman y el tiempo, la lámina y la ETc son promedios (ponderados por superficie en lámina y ETc).' : ''} La oferta se reparte por superficie. Criterio de riego: ${esc(D.CRITERIOS[d.T.criterio])}.</p></div>`;
  }
  const sum2 = a => a.reduce((x, y) => x + (+y || 0), 0);
  function cmpGraficos(box) {
    const d = cmpDatos(); const Ch = root.Charts; if (!d || !Ch) return; const { C } = d, R = A.R, fin = A.temp.cmp233 === 'todos', U = fin ? C.finca : C.sectores.find(x => x.id === A.temp.cmp233) || C.finca, rec = fin ? C.finca.recomendado : U.recomendado;
    const x = R.semanas.map(w => w.label), nom = m => NOM[m] + (m === rec ? ' ★' : '');
    const gt = $('[data-cmp-g="t"]', box), gv = $('[data-cmp-g="v"]', box);
    if (gt) Ch.chart(gt, { x, height: 250, yLabel: 'h por riego', series: C.activos.filter(m => U.metodos[m]).map(m => ({ name: nom(m), type: 'line', color: COLOR_M[m], values: U.metodos[m].semanas.map(q => q.tiempo == null ? NaN : q.tiempo) })), legend: true });
    if (gv) Ch.chart(gv, { x, height: 250, yLabel: 'm³ por semana', series: C.activos.filter(m => U.metodos[m]).map(m => ({ name: nom(m), type: 'line', color: COLOR_M[m], values: U.metodos[m].semanas.map(q => q.volM3) })).concat([{ name: 'Oferta disponible', type: 'line', color: '#c2410c', dash: '6 4', values: U.oferta || [] }]), legend: true });
  }
  function cmpEnlazar(box) {
    $$('[data-cmp-m]', box).forEach(c => c.onchange = () => { const a = prog().activos233 = prog().activos233 || {}; a[c.dataset.cmpM] = c.checked; A.cambio(); repintarTodo(); });
    const s = $('[data-cmp-sec]', box); if (s) s.onchange = () => { A.temp.cmp233 = s.value; repintarTodo(); };
  }
  function mkCmp(el, id, titulo) {
    let c = el.querySelector('#' + id); if (!c) { c = document.createElement('section'); c.className = 'card'; c.id = id; }
    if (!enfocado(c)) { try { c.innerHTML = `<div class="card-h"><h3>${titulo}</h3></div>` + (A.R && A.P.sectores.length ? cmpHtml(id) : ''); cmpEnlazar(c); cmpGraficos(c); } catch (e) { console.error(e); c.innerHTML = ''; } }
    return c;
  }
  const T_CMP = 'Comparador de métodos de demanda (Tabulado · IAF · NDVI · FI)';
  function repintarTodo() { const el = $('#view'); if (!el) return; if (A.vista === 'programa') pintarProg(el); else if (A.vista === 'demanda') { mkCmp(el, 'cmpd233', T_CMP); const t = el.querySelector('#tfd233'); if (t) mkTf(el, 'tfd233', 'Programa: tiempo y frecuencia de riego (método recomendado)', 2); } }

  /* ---------- 6) Fuente de los riegos ---------- */
  function fuenteHtml() {
    const R = A.R, P = A.P; if (!R || !P.sectores.length) return '';
    const sectores = R.prog.map(x => P.sectores.find(q => q.id === x.id) || { id: x.id }), hist = D.histSemanal(P, sectores, R.semanas), aj = prog().ajustes || {};
    const filas = R.prog.map((s, k) => {
      const f = D.fuenteDe(P, s.id), nH = hist.H[k].filter(v => v != null).length, nA = Object.keys(aj).filter(q => q.startsWith(s.id + '|')).length;
      const usa = f === 'plataforma' ? `Plan de la plataforma (clima, NDVI y sondas): ${R.semanas.length} semanas` : f === 'historico' ? (nH ? `Promedio de ${hist.n[k]} temporada${hist.n[k] === 1 ? '' : 's'} anterior${hist.n[k] === 1 ? '' : 'es'} (${hist.temps.join(', ')}): ${nH} semanas; el resto usa el plan` : '<span class="din-falta">Sin riegos históricos de este sector: se usa el plan de la plataforma</span>') : `Tus tiempos y frecuencias: ${nA} semana${nA === 1 ? '' : 's'} ajustada${nA === 1 ? '' : 's'}; el resto usa el plan`;
      return `<tr><td><b>${esc(s.nombre)}</b></td><td><select data-fte="${esc(s.id)}">${Object.entries(D.FUENTES).map(([v, t]) => `<option value="${v}" ${v === f ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></td><td class="small"><span class="fte-act">Activo: ${esc(({ plataforma: 'Plataforma', historico: 'Histórico', manual: 'Ingresado por el usuario' })[f])}</span><br>${usa}</td></tr>`;
    }).join('');
    return `<div class="fte233" data-fte233><div class="row wrap"><label class="fld inline"><span>Aplicar a todos los sectores</span><select data-fte-todos><option value="">— elegir —</option>${Object.entries(D.FUENTES).map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></label></div>
      <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Origen de los riegos (temporada ${esc(P.finca.inicio.slice(0, 4))}–${esc(P.finca.fin.slice(0, 4))})</th><th>Qué riegos usa el balance</th></tr></thead><tbody>${filas}</tbody></table></div>
      <p class="muted small">El balance («Tu programa ajustado»), el plan vs aplicado y los avisos usan los riegos del origen activo de cada sector. <b>Plataforma:</b> el plan que calcula la app. <b>Histórico:</b> riegos registrados de temporadas anteriores (Histórico → registros). <b>Ingresado por el usuario:</b> el ajuste manual de «riegos × h:mm» de cada semana en el plan de arriba.</p></div>`;
  }
  function fuenteEnlazar(box) {
    const set = (sid, v) => { const f = prog().fuente233 = prog().fuente233 || {}; f.porSector = f.porSector || {}; f.porSector[sid] = v; };
    $$('[data-fte]', box).forEach(s => s.onchange = () => { set(s.dataset.fte, s.value); A.cambio(); });
    const t = $('[data-fte-todos]', box); if (t) t.onchange = () => { if (!t.value) return; A.P.sectores.forEach(x => set(x.id, t.value)); A.cambio(); };
  }
  function pintarProg(el) {
    el = el || $('#view'); if (!el || A.vista !== 'programa' || !A.R || !A.P.sectores.length) return;
    let a = $('#tf233', el), b = $('#fte233', el), c = $('#cmp233', el);
    if (!a) { const ref = $('[data-out="semana"]', el); if (!ref) return; ref.insertAdjacentHTML('afterend', `<section class="card" id="tf233"></section><section class="card" id="cmp233"></section><section class="card" id="fte233"></section>`); a = $('#tf233', el); b = $('#fte233', el); c = $('#cmp233', el); }
    else if (!c) { a.insertAdjacentHTML('afterend', '<section class="card" id="cmp233"></section>'); c = $('#cmp233', el); }
    if (!enfocado(a)) { try { a.innerHTML = `<div class="card-h"><h3>Tiempo y frecuencia de riego por método</h3></div>` + tfHtml(); tfEnlazar(a); } catch (e) { console.error(e); a.innerHTML = ''; } }
    mkCmp(el, 'cmp233', T_CMP);
    if (!enfocado(b)) { try { b.innerHTML = `<div class="card-h"><h3>Fuente de los riegos</h3></div>` + fuenteHtml(); fuenteEnlazar(b); } catch (e) { console.error(e); b.innerHTML = ''; } }
  }
  ['render', 'salidas'].forEach(m => env('programa', m, function (el) { pintarProg(el); }));

  /* ---------- 3 y 4) Métodos y parámetros: datos de campo (Ea · CU · Es) y datos de entrada de los métodos ---------- */
  const FEN5 = ['Brotación', 'Floración', 'Cuaje', 'Envero', 'Madurez'];
  const inp = (path, v, ph, cls, paso) => `<input type="number" min="0" step="${paso || 'any'}" data-b="${esc(path)}" value="${esc(v ?? '')}" placeholder="${esc(ph ?? '')}" class="${cls || ''}">`;
  const val = x => x != null && x !== '' && isFinite(+x) && +x > 0;
  function camposHtml() {
    const P = A.P, d = P.demanda;
    const filas = P.sectores.map(s => {
      const ef = E.eficienciaSector(s, d), ok = val(s.ea) && val(s.cu) && val(s.es);
      return `<tr data-sid="${esc(s.id)}"><td><b>${esc(s.nombre)}</b></td>
        <td class="${val(s.ea) ? '' : 'vacio'}">${inp('ea', s.ea, E.eaSector(Object.assign({}, s, { ea: '' }), d).ea, 'campo233-in')}</td>
        <td class="${val(s.cu) ? '' : 'vacio'}">${inp('cu', s.cu, E.eficienciaSector(Object.assign({}, s, { cu: '' }), d).cu, 'campo233-in')}</td>
        <td class="${val(s.es) ? '' : 'vacio'}">${inp('es', s.es, d.es ?? 1, 'campo233-in')}</td>
        <td class="small">${ok ? `<span class="din-ok">medidos · Ea·CU·Es = ${n0(ef.ef, 3)}</span>` : `<span class="din-falta">Faltan datos de campo</span><br>supuesto: Ea ${n0(ef.ea, 2)} · CU ${n0(ef.cu, 2)} · Es ${n0(ef.es, 2)}`}</td></tr>`;
    }).join('');
    return `<div class="card-h"><h3>Datos de campo del riego: Ea, CU y Es <span class="req" style="color:var(--coral-t)">*</span></h3></div>
      <p class="small"><b>Son datos que debes ingresar, medidos en tu campo</b> (por sector): <b>Eficiencia de aplicación (Ea)</b>, <b>Coeficiente de uniformidad (CU)</b> y <b>Eficiencia de almacenamiento (Es)</b>. Si falta alguno, el cálculo usa un valor por defecto como <b>supuesto</b> (marcado en rojo): demanda bruta = demanda neta / (Ea · CU · Es).</p>
      <div class="tabla-wrap"><table class="tbl compacta camposec233-t"><thead><tr><th>Sector</th><th>Eficiencia de aplicación (Ea)</th><th>Coeficiente de uniformidad (CU)</th><th>Eficiencia de almacenamiento (Es)</th><th>Estado</th></tr></thead><tbody>${filas}</tbody></table></div>`;
  }
  function entradaHtml() {
    const P = A.P, d = P.demanda, R = A.R, ev = evaluar(), hoyI = ev ? ev.semana : 0;
    const U5 = Object.assign({}, E.UMBRALES_GDD, d.umbralesGDD || {});
    const fila = (f, gdd, kc) => `<tr><td><b>${f}</b></td><td>${gdd}</td><td>${kc}</td></tr>`;
    const cuerpoT = [['Dormancia', '<span class="muted" title="La planilla la rotula «>100»">Antes de brotación</span>']].concat(FEN5.map(f => [f, A.miniSt('demanda.umbralesGDD.' + f, d.umbralesGDD && d.umbralesGDD[f] != null ? d.umbralesGDD[f] : U5[f], 10, U5[f])])).concat([['Postcosecha', '<span class="muted">Tras la cosecha</span>']])
      .map(([f, g]) => fila(f, g, A.miniSt('demanda.kcEtapa.' + f, (d.kcEtapa || {})[f], 0.05, ''))).join('');
    const cuerpoF = ['Dormancia'].concat(FEN5, ['Postcosecha']).map(f => fila(f, FEN5.includes(f) ? n0(U5[f]) : '<span class="muted">–</span>', A.miniSt('demanda.fiEtapa.' + f, (d.fiEtapa || {})[f], 0.05, ''))).join('');
    const dem = R && R.dem ? R.dem.sectores : [], hoy = R ? R.semanas[Math.min(hoyI, R.semanas.length - 1)] : null;
    const kcHoy = (k) => { const x = dem[k]; if (!x || !hoy) return null; const dia = x.dias.find(q => q.fecha >= hoy.inicio) || x.dias[x.dias.length - 1]; return dia; };
    const filT = P.sectores.map((s, k) => { const di = kcHoy(k), et = di ? di.etapaFeno : '', falta = d.kcModo === 'etapa' && et && !val((d.kcEtapa || {})[et]); return `<tr><td>${esc(s.nombre)}</td><td>${di ? `Kc <b>${n0(di.kcTab, 2)}</b> · ${esc(et)}` : '–'}</td><td class="small">${falta ? `<span class="din-falta">Falta el Kc de ${esc(et)}</span>` : `<span class="din-ok">Usa ${d.kcModo === 'etapa' ? 'el valor por etapa' : 'la curva Kc‑GDD'}</span>`}</td></tr>`; }).join('');
    const filF = P.sectores.map(s => { const son = (P.sondas || []).find(x => x.sectorId === s.id), prop = s.fiMensual && Object.values(s.fiMensual).some(v => +v > 0); return `<tr><td>${esc(s.nombre)}</td><td>${prop ? (s.fiMensualManual ? 'FI ingresado a mano' : 'FI de la sonda ' + esc(son ? son.nombre : '')) : 'FI por etapa (tabla)'}</td><td class="small">${prop ? '<span class="din-ok">Con datos propios</span>' : '<span class="din-falta">Falta sonda o FI propio: se usa el FI por etapa (provisorio)</span>'}</td></tr>`; }).join('');
    const filI = P.sectores.map(s => {
      const nM = (s.iafMediciones || []).filter(x => x.lbp && x.lbp.length).length, falta = [];
      if (!val(s.entreHilera) || !val(s.sobreHilera)) falta.push('marco'); if (!val(s.brotesPlanta)) falta.push('brotes por planta'); if (!nM && FEN5.some(f => !val((s.lbpEtapa || {})[f]))) falta.push('largo de brote por etapa');
      return `<tr data-sid="${esc(s.id)}"><td><b>${esc(s.nombre)}</b></td><td>${inp('entreHilera', s.entreHilera, '2,2')} × ${inp('sobreHilera', s.sobreHilera, '0,8')}</td><td>${inp('brotesPlanta', s.brotesPlanta, '14', '', 1)}</td>${FEN5.map(f => `<td>${inp('lbpEtapa.' + f, (s.lbpEtapa || {})[f], '', '', 1)}</td>`).join('')}<td class="small">${nM ? `<span class="din-ok">Usa ${nM} medición(es) de brotes</span>` : '<span>Usa el largo por etapa</span>'}${falta.length ? `<br><span class="din-falta">Falta: ${esc(falta.join(', '))}</span>` : ''}</td></tr>`;
    }).join('');
    return `<div class="card-h"><h3>Datos de entrada de los métodos</h3></div>
      <p class="muted small">Lo que alimenta el Kc de cada método: <b>Tabulado</b> (Kc por etapa y grados‑día), <b>FI</b> (factor de irrigación por etapa) e <b>IAF</b> (largo de brote, brotes por planta y marco). Son los mismos datos de siempre, ahora reunidos aquí; cada sector muestra qué valor usa y avisa si falta.</p>
      <div class="grid3">
        <div class="din-card" id="din-tabla"><h4>Tabulado · Kc por etapa y grados‑día</h4>
          <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Estado fenológico</th><th>Grados‑día (&gt;)</th><th>Kc</th></tr></thead><tbody>${cuerpoT}</tbody></table></div>
          <div data-din-kcmodo></div>
          <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Valor que usa hoy</th><th>Estado</th></tr></thead><tbody>${filT}</tbody></table></div></div>
        <div class="din-card" id="din-fi"><h4>FI · factor de irrigación por etapa</h4>
          <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Estado fenológico</th><th>Grados‑día (&gt;)</th><th>FI</th></tr></thead><tbody>${cuerpoF}</tbody></table></div>
          <p class="muted small">Los grados‑día son los mismos del Tabulado. El FI por etapa se usa donde no hay sonda; reemplázalo por los FI de tus sondas.</p>
          <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Valor que usa</th><th>Estado</th></tr></thead><tbody>${filF}</tbody></table></div></div>
      </div>
      <div class="din-card" id="din-iaf" style="margin-top:14px"><h4>IAF · largo de brote primario por etapa, brotes por planta y marco de plantación</h4>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Marco: entre hileras × sobre hilera (m)</th><th>Brotes por planta</th>${FEN5.map(f => `<th>LBP ${f} (cm)</th>`).join('')}<th>Qué usa</th></tr></thead><tbody>${filI}</tbody></table></div>
        <p class="muted small">Con mediciones de brotes con fecha (en la ficha del sector) se usan esas; si no, el largo de brote de cada etapa. «Brotes por planta» es un conteo propio (supuesto inicial 14).</p></div>`;
  }
  function pintarMetodos(el) {
    if (A.vista !== 'metodos' || !A.P.sectores.length || !el.querySelector('#m213') || el.querySelector('#campo233')) return;
    const vh = el.querySelector(':scope > .vh'); if (!vh) return;
    // Kc por etapa, FI por etapa y umbrales de GDD: se mueven aquí (se quitan de sus lugares de antes; los controles son los mismos)
    const quitar = [];
    $$('h4', el).forEach(h => { if (/^Umbrales de GDD acumulados/.test(h.textContent)) { quitar.push(h); if (h.nextElementSibling && h.nextElementSibling.classList.contains('mes-grid')) quitar.push(h.nextElementSibling); } });
    $$('.tabla-wrap', el).forEach(t => { if (t.querySelector('[data-b="demanda.kcEtapa.Brotación"]')) quitar.push(t); });
    const kcm = el.querySelector('select[data-b="demanda.kcModo"]'), kcmLabel = kcm && kcm.closest('label');
    quitar.forEach(n => n.remove());
    const c1 = document.createElement('section'); c1.className = 'card din233'; c1.id = 'campo233'; c1.innerHTML = camposHtml();
    const c2 = document.createElement('section'); c2.className = 'card din233'; c2.id = 'din233'; c2.innerHTML = entradaHtml();
    vh.after(c1); c1.after(c2);
    if (kcmLabel) { const box = c2.querySelector('[data-din-kcmodo]'); if (box) box.appendChild(kcmLabel); }
    $$('tr[data-sid]', c1).forEach(tr => A.enlazar(tr, A.P.sectores.find(x => x.id === tr.dataset.sid)));
    $$('tr[data-sid]', c2).forEach(tr => A.enlazar(tr, A.P.sectores.find(x => x.id === tr.dataset.sid)));
    A.enlazar(c2);
    $$('#tf233 p', el).length;
    if (U.plegable) { /* los editores ya están arriba; el resto de la vista queda como estaba */ }
    const aviso = document.createElement('p'); aviso.className = 'muted small'; aviso.innerHTML = 'Kc por etapa, FI por etapa y grados‑día de cada etapa se editan en «Datos de entrada de los métodos» (arriba).';
    const g = [...el.querySelectorAll('.card-h h3')].find(h => /^Kc tabulado y factor de irrigación por etapa/.test(h.textContent));
    if (g) g.closest('.card, section, div.card').insertBefore(aviso, g.closest('.card-h').nextSibling);
  }
  env('metodos', 'render', function (el) { pintarMetodos(el); });

  /* ---------- 7) Jerarquía de Demanda y Balance: agua y decisión → programa (tiempo y frecuencia) → estrategia y producción → gráficos → detalles plegados ---------- */
  function tfResumenHtml(nSem) {
    const r = tablaTF(); if (!r) return '';
    const { ev, T } = r, R = A.R, i0 = ev.semana, idx = Array.from({ length: nSem }, (_, k) => i0 + k).filter(i => i < R.semanas.length);
    const filas = T.sectores.map(sec => {
      const us = ev.sectores.find(x => x.id === sec.id), m = us ? us.metodo : 'tabla', M = sec.metodos[m];
      return `<tr><td><b>${esc(sec.nombre)}</b></td><td>${esc(NOM[m])}</td>${idx.map(i => { const x = M && M.semanas.find(q => q.sem === i + 1); return `<td>${x ? `${E.frecuenciaHtml(x.frec, { sinProm: true })}<br><small class="muted">${x.tiempo == null ? '–' : hm(x.tiempo) + ' h por riego'}</small>` : '–'}</td>`; }).join('')}</tr>`;
    }).join('');
    return `<div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Sector</th><th>Método recomendado</th>${idx.map(i => `<th>${R.semanas[i].label} · ${esc(E.fmtCorta(R.semanas[i].inicio))}${i === i0 ? ' (esta semana)' : ''}</th>`).join('')}</tr></thead><tbody>${filas}</tbody></table></div>
      <p class="muted small frec-nota" data-frec-nota>${QF} La planilla calcula la frecuencia como promedio (días de la semana ÷ riegos), por eso puede dar 1,8 días; en el campo se riega en días enteros (arriba: riegos de la semana y días de riego).</p>
      <p class="muted small">Criterio de la planilla (reponer al superar la ETc máxima diaria). Todos los métodos, semana a semana, y el plan con tus ajustes están en <a href="#programa">Programa de riego</a>.</p>`;
  }
  const hCard = (el, re) => [...el.children].find(n => n.matches && n.matches('section.card, .grid2, details') && (n.querySelector('.card-h h3, summary') || {}).textContent && re.test(n.querySelector('.card-h h3, summary').textContent));
  const colocar = (ancla, nodos) => { let a = ancla; nodos.filter(Boolean).forEach(n => { if (n !== a.nextSibling) a.after(n); a = n; }); return a; };
  function mkTf(el, id, titulo, nSem) {
    let c = el.querySelector('#' + id); if (!c) { c = document.createElement('section'); c.className = 'card'; c.id = id; }
    if (!enfocado(c)) c.innerHTML = `<div class="card-h"><h3>${titulo}</h3></div>` + (A.R && A.P.sectores.length ? (() => { try { return tfResumenHtml(nSem); } catch (e) { console.error(e); return ''; } })() : '');
    return c;
  }
  function ordenarDemanda(el) {
    if (A.vista !== 'demanda' || !A.P.sectores.length) return;
    const guia = el.querySelector('#guia-metodos'); if (!guia) return;
    const tf = mkTf(el, 'tfd233', 'Programa: tiempo y frecuencia de riego (método recomendado)', 2);
    const reco = hCard(el, /^Estrategia recomendada según el agua/), estr = hCard(el, /^Estrategia de riego$/), sel = hCard(el, /^Demanda de agua por método/), feno = hCard(el, /^Fenología y Kc de los 4/);
    const dyo = hCard(el, /^Demanda y oferta de la temporada/), dist = hCard(el, /^Distribución de la demanda/), kcs = hCard(el, /^Kc de cada sector/);
    let kcp = hCard(el, /^Kc que usa el programa/);
    if (kcp && !kcp.closest('details') && U.plegable) { const d = U.plegable('Detalle: Kc que usa el programa de riego', [kcp], false, 'det233'); kcp = d || kcp; }
    const cmpd = mkCmp(el, 'cmpd233', T_CMP);
    colocar(guia, [tf, cmpd, estr, reco, sel, feno, dyo, dist, kcs, kcp]);
  }
  env('demanda', 'render', function (el) { ordenarDemanda(el); });
  env('demanda', 'salidas', function (el) { const t = el.querySelector('#tfd233'); if (t) mkTf(el, 'tfd233', 'Programa: tiempo y frecuencia de riego (método recomendado)', 2); if (el.querySelector('#cmpd233')) mkCmp(el, 'cmpd233', T_CMP); });

  /* recomendaciones priorizadas por impacto en agua y producción, con cifras */
  const PESO_REC = { alerta: 0, atencion: 1, idea: 2, info: 3, bien: 4 };
  function recsPriorizadas() {
    const R = A.R, P = A.P, ev = evaluar(), out = [], f0 = v => n0(v);
    if (ev && !ev.sinOferta) {
      const F = ev.finca, e = R.estrategias, ahorro = e.completo.dem.total - e.rdc.dem.total, per = F.perdida;
      const perTxt = per ? ` Pérdida de producción estimada con esta estrategia: ${n0(per.pct, 1)} %${isFinite(per.kg) ? ' (≈ ' + f0(per.kg) + ' kg)' : ''}.` : '';
      out.push({ tipo: F.nivel === 'escasa' ? 'alerta' : F.nivel === 'ajustada' ? 'atencion' : 'bien', titulo: `${NIVEL[F.nivel]}: ${ESTR[F.estrategia]}`, texto: `El agua cubre ${pc(F.cSem)} de la demanda esta semana y ${pc(F.cResto)} del resto de la temporada.${perTxt}` });
      if (F.anticipar) out.push({ tipo: 'atencion', titulo: 'Empieza el RDC antes', texto: `La semana alcanza pero la temporada no (déficit proyectado ${f0(Math.max(0, e.completo.sim.deficit))} m³ con riego completo). El RDC por variedad ahorra ${f0(ahorro)} m³ y deja agua en ${(P.oferta.tranque || {}).activo ? 'el tranque' : 'la oferta'} para floración‑cuaje y envero.` });
      ev.sectores.filter(s => s.faltaVigor && s.nivel !== 'suficiente').slice(0, 1).forEach(() => out.push({ tipo: 'idea', titulo: 'Afina el método con NDVI o sonda', texto: `Con agua ${ev.finca.nivel === 'escasa' ? 'escasa' : 'ajustada'} el Kc tabulado o por IAF puede sobre‑regar. Hay ${ev.sectores.filter(s => s.faltaVigor && s.nivel !== 'suficiente').length} sector(es) sin NDVI ni sonda: consigue imágenes en Satélite o una sonda para ajustar el riego al vigor real.` }));
    }
    return out.concat((R.recomendaciones || []).slice().sort((a, b) => (PESO_REC[a.tipo] ?? 9) - (PESO_REC[b.tipo] ?? 9)));
  }
  function ordenarBalance(el) {
    if (A.vista !== 'balance' || !A.P.sectores.length || !A.R) return;
    const kpis = el.querySelector(':scope > .kpis'); if (!kpis) return;
    const rc = el.querySelector('[data-out="recs"]'), rcCard = rc && rc.closest('section.card'); if (rc) rc.innerHTML = A.recsHTML(recsPriorizadas());
    if (rcCard) { const h = rcCard.querySelector('.card-h h3'); if (h) h.textContent = 'Recomendaciones (por impacto en agua y producción)'; }
    let sit = el.querySelector('#sitb233'); if (!sit) { sit = document.createElement('section'); sit.className = 'card dec233'; sit.id = 'sitb233'; }
    sit.innerHTML = '<div class="card-h"><h3>Situación del agua y decisión</h3><div class="card-acc"><a class="btn sm" href="#demanda">Ver el detalle por sector →</a></div></div>' + (A.decision233.top() || '<p class="muted small">Ingresa tu agua disponible para decidir.</p>');
    const tf = mkTf(el, 'tfb233', 'Programa: tiempo y frecuencia de riego (método recomendado)', 2);
    const estr = hCard(el, /^Comparación de estrategias/), apag = el.querySelector('#v213-apagar'), din = hCard(el, /^Dinámica de la dotación/), def = [...el.children].find(n => n.classList && n.classList.contains('grid2') && /Déficit acumulado/.test(n.textContent));
    const mes = [...el.children].find(n => n.classList && n.classList.contains('grid2') && /Resumen mensual/.test(n.textContent));
    let mesD = mes; if (mes && !mes.closest('details') && U.plegable) mesD = U.plegable('Detalles: resumen mensual y reparto por sector', [mes], false, 'det233') || mes;
    colocar(kpis, [sit, rcCard, tf, estr, apag, din, def, mesD]);
  }
  env('balance', 'render', function (el) { ordenarBalance(el); });
  env('balance', 'salidas', function (el) {
    const rc = el.querySelector('[data-out="recs"]'); if (rc && A.R) rc.innerHTML = A.recsHTML(recsPriorizadas());
    const sb = el.querySelector('#sitb233'); if (sb && A.R) sb.innerHTML = '<div class="card-h"><h3>Situación del agua y decisión</h3><div class="card-acc"><a class="btn sm" href="#demanda">Ver el detalle por sector →</a></div></div>' + (A.decision233.top() || '');
    if (el.querySelector('#tfb233')) mkTf(el, 'tfb233', 'Programa: tiempo y frecuencia de riego (método recomendado)', 2);
  });
})(window);
