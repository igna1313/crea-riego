/* Water Budget v2.41 · «Control del riego (Anexo 3)»: salida gráfica de la tesis en mm semanales.
 * Tres líneas por semana: ETc con Kc ajustado (referencia), optimizado propuesto (plan de la plataforma con el agua real) y riego efectivo
 * (lo que aplica el productor: plataforma, histórico o ingresado, con sus ajustes de tiempo y frecuencia). Se AGREGA al Balance: no cambia nada. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine, C = root.Charts;
  const { $, esc, n0, card } = A;
  const COLS = { efectivo: '#2F6FD0', optim: '#D2343A', etc: '#79B530' };
  const INI = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const dia = iso => +iso.slice(8, 10), mes = iso => +iso.slice(5, 7) - 1;
  /** Etiqueta tipo Anexo 3: inicial del mes + días de la semana (A1-7, A29-S4) */
  const etiqueta = w => mes(w.inicio) === mes(w.fin) ? `${INI[mes(w.inicio)]}${dia(w.inicio)}-${dia(w.fin)}` : `${INI[mes(w.inicio)]}${dia(w.inicio)}-${INI[mes(w.fin)]}${dia(w.fin)}`;

  /** Series en mm/semana. sid = '' (finca completa, promedio ponderado por superficie) o id de sector. neta = lámina que llega al cultivo (× Ea·CU·Es) */
  function series(P, R, sid, neta) {
    const ef = A.efectivo ? A.efectivo(R, P) : R.prog.map(s => s.semanas.map(w => w.m3));
    const ks = R.prog.map((s, k) => k).filter(k => !sid || R.prog[k].id === sid);
    const area = E.sum(ks.map(k => R.prog[k].area || 0)) || 1;
    const f = k => neta ? (R.dem.sectores[k].efTotal || 1) : 1;
    const pond = g => R.semanas.map((w, i) => E.sum(ks.map(k => g(k, i) * (R.prog[k].area || 0))) / area);
    return {
      etc: pond((k, i) => R.dem.sectores[k].semanas[i].etcAj || 0),
      optim: pond((k, i) => (R.prog[k].semanas[i].db || 0) * f(k)),
      efectivo: pond((k, i) => (R.prog[k].area > 0 ? (ef[k][i] || 0) / (R.prog[k].area * 10) : 0) * f(k))
    };
  }

  A.anexo3Html = function () {
    const P = A.P, t = A.temp;
    return card('Control del riego (Anexo 3)', `<div class="row wrap">
      <label class="fld inline"><span>Ver</span><select data-ax-sec><option value="">Finca completa</option>${(A.R ? A.R.prog : []).map(s => `<option value="${esc(s.id)}" ${t.ax3Sec === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
      <label class="fld inline"><span>Lámina</span><select data-ax-lam><option value="neta" ${t.ax3Bruta ? '' : 'selected'}>Neta (llega al cultivo)</option><option value="bruta" ${t.ax3Bruta ? 'selected' : ''}>Bruta (aplicada por el equipo)</option></select></label>
      <button class="btn sm" type="button" data-ax-xls>${A.ico('bajar')} Descargar Excel</button></div>
      <div data-out="anx3"></div>
      <p class="muted small">Ejemplo de salida del control del riego, como el Anexo 3 de la tesis. <b>ETc (Kc ajustado)</b>: sistema de referencia. <b>Optimizado propuesto</b>: la función optimizada por semana según la disponibilidad real de agua. <b>Riego efectivo</b>: lo que aplica el productor combinando tiempos y frecuencias de riego según su criterio (o el histórico, si elegiste esa fuente). Todo en mm por semana; con «Neta» las tres líneas se comparan en la misma base que la ETc.</p>`, { id: 'card-anexo3' });
  };

  A.pintarAnexo3 = function (el) {
    const P = A.P, R = A.R, cont = $('[data-out="anx3"]', el); if (!cont || !R || !R.prog || !R.prog.length) return;
    const t = A.temp, sid = t.ax3Sec && R.prog.some(s => s.id === t.ax3Sec) ? t.ax3Sec : '', neta = !t.ax3Bruta;
    let S; try { S = series(P, R, sid, neta); } catch (e) { console.warn('anexo3', e); cont.innerHTML = ''; return; }
    const x = R.semanas.map(etiqueta), xf = R.semanas.map(w => `${w.label} · ${E.fmtCorta(w.inicio)} al ${E.fmtCorta(w.fin)}`);
    C.chart(cont, { x, xFull: xf, height: 320, yLabel: 'mm semanales', unit: 'mm', series: [
      { name: 'Riego efectivo', type: 'line', color: COLS.efectivo, width: 2.4, dots: true, values: S.efectivo },
      { name: 'Optimizado propuesto', type: 'line', color: COLS.optim, width: 2.4, dots: true, values: S.optim },
      { name: 'ETc (Kc ajustado)', type: 'line', color: COLS.etc, width: 2.4, dots: true, values: S.etc }] });
    const sel = $('[data-ax-sec]', el), lam = $('[data-ax-lam]', el), xls = $('[data-ax-xls]', el);
    if (sel) sel.onchange = () => { t.ax3Sec = sel.value; A.pintarAnexo3(el); };
    if (lam) lam.onchange = () => { t.ax3Bruta = lam.value === 'bruta'; A.pintarAnexo3(el); };
    if (xls) xls.onclick = () => {
      const nom = sid ? (R.prog.find(s => s.id === sid) || {}).nombre : 'Finca completa', r1 = v => Math.round(v * 100) / 100;
      const rows = [['Semana', 'Desde', 'Hasta', 'Etiqueta', `Riego efectivo (mm ${neta ? 'netos' : 'brutos'})`, `Optimizado propuesto (mm ${neta ? 'netos' : 'brutos'})`, 'ETc Kc ajustado (mm)']]
        .concat(R.semanas.map((w, i) => [w.label, w.inicio, w.fin, x[i], r1(S.efectivo[i]), r1(S.optim[i]), r1(S.etc[i])]));
      IO.exportXLSX(`Anexo3_control_riego_${String(nom).replace(/\W+/g, '_')}.xlsx`, { 'Anexo 3': rows });
    };
  };
  A.anexo3Series = series; A.anexo3Etiqueta = etiqueta;
})(window);
