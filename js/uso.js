/* Water Budget · Indicador de uso (v2.31): lecturas y escrituras estimadas de Firestore por día, comparadas con los límites del plan Spark.
 * El cliente cuenta sus propias lecturas/escrituras y las suma, con incrementos atómicos, en plataforma/uso/dias/{AAAA-MM-DD}
 * (el panel de administración las lee). Es una estimación: no incluye lo que hace el servidor ni otras aplicaciones. */
(function (root) {
  'use strict';
  const LIMITES = { lecturas: 50000, escrituras: 20000, bytes: 1024 ** 3, aviso: 0.8 };
  const dia = (t) => new Date(t == null ? Date.now() : t).toISOString().slice(0, 10);
  const pend = { dia: dia(), r: 0, w: 0 };
  const LS = 'crea_uso_pendiente';
  try { const g = JSON.parse((root.localStorage && root.localStorage.getItem(LS)) || 'null'); if (g && g.dia && g.dia === dia()) { pend.r = +g.r || 0; pend.w = +g.w || 0; } else if (g && (g.r || g.w)) { pend.antes = g; } } catch (e) { }
  const guardarLS = () => { try { root.localStorage && root.localStorage.setItem(LS, JSON.stringify(pend)); } catch (e) { } };
  function sumar(r, w) { const hoy = dia(); if (pend.dia !== hoy) { pend.antes = { dia: pend.dia, r: pend.r, w: pend.w }; pend.dia = hoy; pend.r = 0; pend.w = 0; } pend.r += r | 0; pend.w += w | 0; guardarLS(); }
  /** Envía lo acumulado (una escritura por vez; si falla, se conserva y se reintenta) */
  async function vaciar() {
    const A = root.Auth; if (!A || !A.enviarUso) return false;
    const lotes = []; if (pend.antes && (pend.antes.r || pend.antes.w)) lotes.push(pend.antes); if (pend.r || pend.w) lotes.push({ dia: pend.dia, r: pend.r, w: pend.w });
    for (const l of lotes) {
      try { await A.enviarUso(l.dia, l.r, l.w); } catch (e) { return false; }
      if (l === pend.antes) delete pend.antes; else { pend.r -= l.r; pend.w -= l.w; }
    }
    guardarLS(); return true;
  }
  /** dias: [{dia, r, w, u}] (de Firestore). Devuelve lo que muestra el panel. */
  function evaluar(dias, tamBytes, activos30) {
    const hoy = dia(), d = (dias || []).slice().sort((a, b) => a.dia.localeCompare(b.dia)), h = d.find(x => x.dia === hoy) || { dia: hoy, r: 0, w: 0, u: 0 };
    const barra = (v, lim) => { const f = lim > 0 ? v / lim : 0; return { valor: v, limite: lim, pct: Math.min(100, Math.round(f * 1000) / 10), aviso: f >= LIMITES.aviso, excedido: f >= 1 }; };
    const out = { hoy: h, lecturas: barra(h.r || 0, LIMITES.lecturas), escrituras: barra(h.w || 0, LIMITES.escrituras), espacio: barra(tamBytes || 0, LIMITES.bytes), activosHoy: h.u || 0, activos30: activos30 || 0, dias: d.slice(-14) };
    out.avisos = [['lecturas de hoy', out.lecturas], ['escrituras de hoy', out.escrituras], ['espacio usado', out.espacio]].filter(([, b]) => b.aviso).map(([n, b]) => `Se usó el ${b.pct} % del límite de ${n} del plan Spark${b.excedido ? ' (superado)' : ''}.`);
    return out;
  }
  const API = { LIMITES, dia, sumar, vaciar, evaluar, get pendiente() { return pend; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Uso = API;
  if (typeof window !== 'undefined') { setInterval(() => { vaciar(); }, 90000); window.addEventListener('pagehide', () => { vaciar(); }); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') vaciar(); }); }
})(typeof window !== 'undefined' ? window : globalThis);
