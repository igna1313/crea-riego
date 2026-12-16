/* Water Budget · v2.22 · Ubicación del predio y confirmación de la estación de clima.
 * Una finca nueva no trae las coordenadas del predio de la tesis: el primer paso es ubicarla
 * (buscar un lugar, usar mis coordenadas o hacer clic en el mapa). La estación de clima se asigna sola
 * por cercanía, pero el paso «Carga el clima» solo queda listo cuando el usuario la confirma. */
(function (root) {
  'use strict';
  const A = root.APP, E = root.Engine;
  const { $, $$, esc, n0, ico, toast, card } = A;
  const LAT0 = -33.45, LON0 = -70.66; // centro neutral de un predio aún sin ubicar (solo centra el mapa)

  /** ¿La finca ya está ubicada? Las fincas anteriores a v2.22 (sin la marca) se consideran ubicadas. */
  const ubicada = P => !P || !P.finca || P.finca.ubicada !== false;
  A.fincaUbicada = ubicada;

  /** Fija la ubicación del predio (coordenadas, nombre) y vuelve a pedir la estación de clima */
  A.ubicarFinca = function (lat, lon, nombre) {
    const P = A.P; lat = +lat; lon = +lon;
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { toast('Las coordenadas no son válidas', 'error'); return false; }
    P.finca.lat = +lat.toFixed(6); P.finca.lon = +lon.toFixed(6); P.finca.ubicada = true;
    if (nombre && !P.finca.ubicacion) P.finca.ubicacion = String(nombre).split(',').slice(0, 2).join(',').slice(0, 120);
    A.temp.estacionRevisada = null; A.temp.ubicando = false;
    A.cambio(); if (A.actualizarEstacionAuto) A.actualizarEstacionAuto();
    toast('Predio ubicado en (' + n0(P.finca.lat, 4) + ', ' + n0(P.finca.lon, 4) + ')');
    const v = $('#view'); if (v && A.vistas[A.vista] && A.vistas[A.vista].render && (A.vista === 'inicio' || A.vista === 'clima')) { A.vistas[A.vista].render(v); A.enlazar(v); }
    return true;
  };
  /** Si ya hay sectores dibujados, el predio queda ubicado en su centro */
  A.asegurarUbicacion = function () {
    const P = A.P; if (!P || ubicada(P) || !root.Geo) return;
    const pts = (P.sectores || []).map(s => s.geom && root.Geo.centroide(s.geom)).filter(c => c && isFinite(c[0]) && isFinite(c[1]));
    if (!pts.length) return;
    P.finca.lat = +(pts.reduce((a, c) => a + c[1], 0) / pts.length).toFixed(6); P.finca.lon = +(pts.reduce((a, c) => a + c[0], 0) / pts.length).toFixed(6); P.finca.ubicada = true;
  };
  /** Cualquier cambio de coordenadas a mano (Mi cuenta) también ubica el predio */
  A.revisarUbicacion = function () {
    const P = A.P; if (!P || ubicada(P)) return;
    A.asegurarUbicacion();
    if (!ubicada(P) && (Math.abs(+P.finca.lat - LAT0) > 1e-6 || Math.abs(+P.finca.lon - LON0) > 1e-6)) { P.finca.ubicada = true; A.temp.estacionRevisada = null; if (A.actualizarEstacionAuto) A.actualizarEstacionAuto(); }
  };
  /** Después de dibujar o importar sectores, ubica y busca la estación */
  A.alCambiarSectores = function () {
    const P = A.P; if (!P || ubicada(P)) return;
    A.asegurarUbicacion(); if (ubicada(P)) { A.temp.estacionRevisada = null; if (A.actualizarEstacionAuto) A.actualizarEstacionAuto(); }
  };

  /** Tarjeta «Ubica tu predio» */
  A.cardUbicar = function () {
    const P = A.P;
    return card(`${ico('pin')} Ubica tu predio`, `<p class="small">Es el primer paso: con la ubicación se elige la estación de clima más cercana y el mapa abre en tu campo. Puedes buscar un lugar, escribir tus coordenadas o marcarlo en el mapa.</p>
      <div class="row wrap" style="gap:.5rem"><input id="ub-q" type="text" placeholder="Buscar lugar: localidad, fundo o «-30.7144, -71.3546»" style="flex:1;min-width:14rem"><button class="btn primary" id="ub-buscar" type="button">${ico('lupa')} Buscar</button></div>
      <div id="ub-res" class="lugares"></div>
      <div class="row wrap" style="gap:.5rem;margin-top:.5rem"><label class="fld" style="margin:0"><span>Latitud</span><div class="inp"><input id="ub-lat" type="text" inputmode="decimal" placeholder="-33.45"></div></label><label class="fld" style="margin:0"><span>Longitud</span><div class="inp"><input id="ub-lon" type="text" inputmode="decimal" placeholder="-70.66"></div></label>
        <button class="btn" id="ub-coord" type="button">Usar estas coordenadas</button><button class="btn" id="ub-gps" type="button">${ico('foco')} Usar mi ubicación</button><button class="btn" id="ub-mapa" type="button">${ico('campo')} Marcar en el mapa</button></div>`, { id: 'card-ubicar' });
  };
  A.enlazarUbicar = function (raiz) {
    const q = $('#ub-q', raiz); if (!q) return;
    const buscar = async () => {
      const t = q.value.trim(); if (!t) return;
      try {
        const res = await root.Geo.buscarLugar(t);
        if (res.length === 1 && res[0].nombre === 'Coordenadas') { A.ubicarFinca(res[0].lat, res[0].lon); return; }
        $('#ub-res', raiz).innerHTML = res.length ? res.map((r, i) => `<button type="button" class="lugar" data-i="${i}">${esc(r.nombre)}</button>`).join('') : '<span class="muted">Sin resultados</span>';
        $$('#ub-res .lugar', raiz).forEach(b => b.onclick = () => { const r = res[+b.dataset.i]; A.ubicarFinca(r.lat, r.lon, r.nombre); });
      } catch (e) { toast(e.message, 'error'); }
    };
    $('#ub-buscar', raiz).onclick = buscar; q.onkeydown = e => { if (e.key === 'Enter') buscar(); };
    $('#ub-coord', raiz).onclick = () => { const la = E.num($('#ub-lat', raiz).value), lo = E.num($('#ub-lon', raiz).value); A.ubicarFinca(la, lo); };
    $('#ub-gps', raiz).onclick = () => {
      if (!navigator.geolocation) return toast('Tu navegador no entrega la ubicación', 'error');
      navigator.geolocation.getCurrentPosition(p => A.ubicarFinca(p.coords.latitude, p.coords.longitude), () => toast('No se pudo obtener tu ubicación (revisa el permiso del navegador)', 'error'), { timeout: 10000 });
    };
    $('#ub-mapa', raiz).onclick = () => { A.temp.ubicando = true; location.hash = '#campo'; };
  };
  /** En el mapa: un clic marca el predio (se activa desde «Marcar en el mapa») */
  A.activarClicUbicar = function () {
    const G = root.Geo; if (!A.temp.ubicando || !G || !G.map) return;
    const holder = document.getElementById('map-holder');
    if (holder && !holder.querySelector('.ub-aviso')) { const d = document.createElement('div'); d.className = 'aviso sol small ub-aviso'; d.style.cssText = 'position:absolute;z-index:900;left:50%;top:.6rem;transform:translateX(-50%)'; d.textContent = 'Haz clic en el mapa sobre tu predio'; holder.style.position = holder.style.position || 'relative'; holder.appendChild(d); }
    G.map.once('click', e => { const d = holder && holder.querySelector('.ub-aviso'); if (d) d.remove(); A.ubicarFinca(e.latlng.lat, e.latlng.lng); G.irA(e.latlng.lat, e.latlng.lng, 15); });
  };

  /* ---- Confirmación de la estación de clima (P2) ---- */
  /** ¿El clima quedó listo? Hay datos, el predio está ubicado y, si la estación fue asignada sola, el usuario la confirmó */
  A.climaListo = function (P) {
    P = P || A.P; const c = P.clima || {};
    if ((c.dias || []).length <= 30 || !ubicada(P)) return false;
    if (!c.requiereConfirmar || !c.estacionAuto) return true;
    return c.estacionConfirmada === c.estacionAuto;
  };
  A.estacionPendiente = P => { P = P || A.P; const c = P.clima || {}; return !!(c.requiereConfirmar && c.estacionAuto && c.estacionConfirmada !== c.estacionAuto); };
  A.confirmarEstacion = function () {
    const P = A.P; if (!P.clima.estacionAuto) return;
    P.clima.estacionConfirmada = P.clima.estacionAuto; A.cambio(); toast('Estación confirmada para tu predio');
    if (A.pintarEstacionActual) A.pintarEstacionActual();
  };
})(window);
