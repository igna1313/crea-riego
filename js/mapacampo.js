/* Water Budget · «Mapa del campo»: una sola sección del menú con cuatro pestañas (Polígonos | Satélite e índices | Suelo · CEM y zonas | Vigor + CEM).
   Cada pestaña es la vista de siempre (A.vistas.campo / satelite / suelo) con sus mismas tarjetas, controles y mapa; esta capa solo agrega
   la barra de pestañas encima de #view (fuera de él, para que los re-render de cada vista no la borren), recuerda la última pestaña y
   conserva el zoom y el centro del mapa al cambiar de una pestaña a otra. Los enlaces #campo, #satelite y #suelo y A.ir('mapa'|'poligonos') siguen funcionando. */
(function (root) {
  'use strict';
  const A = root.APP;
  const TABS = [['campo', 'Polígonos', 'Dibujar y editar los sectores sobre el mapa'], ['satelite', 'Satélite e índices', 'Imágenes Sentinel-2 e índices espectrales'], ['suelo', 'Suelo · CEM y zonas', 'Conductividad eléctrica aparente y zonas de manejo'], ['vigorcem', 'Zonas y grupos', 'Dentro del sector, todo el campo y entre sectores: vigor y CEM juntos']];
  const KEY = 'crea.mapaTab', claves = TABS.map(t => t[0]);
  let guardada = null, ultima = 'campo';
  try { const g = root.localStorage && root.localStorage.getItem(KEY); if (claves.includes(g)) ultima = g; } catch (e) { /* sin almacenamiento */ }

  function barra(v) {
    const view = document.getElementById('view'); if (!view) return;
    let b = document.getElementById('tabs-mapa');
    if (!claves.includes(v)) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'tabs-mapa'; b.className = 'tabs-mapa'; view.parentNode.insertBefore(b, view); }
    b.innerHTML = `<div class="tabs-mapa-in" role="tablist" aria-label="Mapa del campo">${TABS.map(([k, t, d]) => `<a href="#${k}" role="tab" data-tabmapa="${k}" class="${k === v ? 'on' : ''}" aria-selected="${k === v}" title="${d}">${t}</a>`).join('')}</div>`;
  }
  A.mapaCampo = {
    tabs: TABS, ultima: () => ultima,
    /** antes de dibujar la vista v: pone la barra y guarda el encuadre del mapa si se viene de otra pestaña */
    antes(previo, v) {
      guardada = null;
      if (claves.includes(previo) && claves.includes(v) && root.Geo && root.Geo.map) { try { const c = root.Geo.map.getCenter(); guardada = { lat: c.lat, lng: c.lng, z: root.Geo.map.getZoom(), mapa: root.Geo.map }; } catch (e) { guardada = null; } }
      if (claves.includes(v)) { ultima = v; try { root.localStorage.setItem(KEY, v); } catch (e) { /* ignorar */ } }
      barra(v);
    },
    /** después de dibujar: cuando el mapa nuevo termina de montarse, vuelve al zoom y centro que tenía la pestaña anterior */
    despues(previo, v) {
      const g = guardada; guardada = null; if (!g || !claves.includes(v)) return;
      let n = 0; const t = setInterval(() => {
        const G = root.Geo, h = document.getElementById('map-holder');
        if (A.vista !== v || ++n > 60 || !h) return clearInterval(t);
        if (G.map && G.map !== g.mapa && h.contains(G.map.getContainer()) && !h.querySelector('.map-load')) { clearInterval(t); setTimeout(() => { if (A.vista === v && G.map && h.contains(G.map.getContainer())) G.map.setView([g.lat, g.lng], g.z, { animate: false }); }, 350); }
      }, 150);
    }
  };
})(window);
