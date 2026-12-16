/* Water Budget · temas de color (v2.17)
 * Tres paletas con fondo blanco. Los colores de la interfaz viven en css/style.css (html[data-tema]);
 * aquí están los de las series de los gráficos y la elección del usuario (localStorage, sin fallar si no hay acceso).
 * Las rampas científicas de los mapas (vigor, espectral CEM, agua, suelo) y los colores de zonas NO dependen del tema. */
(function (root) {
  'use strict';
  const CLAVE = 'crearriego.tema', DEFECTO = 'vina';
  const TEMAS = {
    cobalto: { nombre: "Cobalto y coral", desc: "Azul cobalto, coral y verde; la más viva y la más cercana al agua.", color: "#2251C6", muestras: ["#2251C6","#E14D28","#0FA05C","#259ED6"],
      pal: {agua:'#2251C6',pozo:'#259ED6',demanda:'#E14D28',riego:'#0FA05C',rdc:'#F16E00',rds:'#C14AA3',deficit:'#B42318',tranque:'#9CCBF0',eto:'#BC8900',gris:'#838D98',son:['#2251C6','#E14D28','#0FA05C','#C14AA3','#259ED6','#16224D'],ndvi:'#2251C6',fi:'#259ED6',oferta:'#0F1B33',oferta2:'#B9CDF0',apl:'#C14AA3',hist:'#CBD3E0',etoProy:'#F1DFA6',nll:'#2251C6',ccs:'#0FA05C',pr:'#B42318',lluvia:'#259ED6',banda:{Dormancia:'#EEF1F6',Brotación:'#E5F3E9',Floración:'#FBF0D3',Cuaje:'#E2EDFB',Envero:'#F0E5F4',Madurez:'#FBE6DF',Postcosecha:'#F2F3F6'}} },
    vina: { nombre: "Viña", desc: "Burdeos, verde hoja y oro; el color de la uva con titulares en serif.", color: "#8A1C3C", muestras: ["#8A1C3C","#C9501A","#6AA14F","#00A6A2"],
      pal: {agua:'#2B6CB0',pozo:'#00A6A2',demanda:'#CF5A12',riego:'#6AA14F',rdc:'#E47800',rds:'#8A1C3C',deficit:'#B42318',tranque:'#A9CBE8',eto:'#CB8600',gris:'#8E8789',son:['#2B6CB0','#CF5A12','#6AA14F','#8A1C3C','#00A6A2','#5A4A1A'],ndvi:'#2B6CB0',fi:'#8A72FE',oferta:'#261A1D',oferta2:'#BCD4EC',apl:'#8A1C3C',hist:'#D8CCCA',etoProy:'#F2E0A8',nll:'#2B6CB0',ccs:'#6AA14F',pr:'#B42318',lluvia:'#00A6A2',banda:{Dormancia:'#F3EEEC',Brotación:'#E9F2E0',Floración:'#FAF0D2',Cuaje:'#E4EEF7',Envero:'#F1E3EA',Madurez:'#F8E4DC',Postcosecha:'#F4F1EF'}} },
    tierra: { nombre: "Tierra y cielo", desc: "Índigo, terracota y verde salvia; sobria pero con carácter.", color: "#3846B3", muestras: ["#3846B3","#C4553A","#00AA64","#2247B9"],
      pal: {agua:'#1F86C8',pozo:'#2247B9',demanda:'#C4553A',riego:'#00AA64',rdc:'#BC8900',rds:'#843E83',deficit:'#B42318',tranque:'#A5D0EC',eto:'#BC8900',gris:'#85889A',son:['#1F86C8','#C4553A','#00AA64','#843E83','#2247B9','#BC8900'],ndvi:'#3846B3',fi:'#2FA377',oferta:'#1B2030',oferta2:'#B9C4EE',apl:'#8B3C9E',hist:'#CDCFDB',etoProy:'#F0DFAE',nll:'#1F86C8',ccs:'#2FA377',pr:'#B42318',lluvia:'#1F86C8',banda:{Dormancia:'#F0F1F5',Brotación:'#E6F2EB',Floración:'#FAF0D6',Cuaje:'#E4EEF8',Envero:'#EDE5F2',Madurez:'#F8E6DF',Postcosecha:'#F3F3F6'}} }
  };
  // paleta viva: los módulos guardan esta referencia (A.COL) y se actualiza en el mismo objeto al cambiar de tema
  const pal = { son: [], banda: {} };
  function leer() { try { const v = root.localStorage.getItem(CLAVE); return TEMAS[v] ? v : DEFECTO; } catch (e) { return DEFECTO; } }
  function copiar(p) {
    Object.keys(p).forEach(k => {
      if (k === 'son') { pal.son.length = 0; p.son.forEach(c => pal.son.push(c)); }
      else if (k === 'banda') Object.assign(pal.banda, p.banda);
      else pal[k] = p[k];
    });
  }
  const T = {
    TEMAS, DEFECTO, pal,
    actual: DEFECTO,
    lista: () => Object.keys(TEMAS),
    aplicar(id, guardar) {
      if (!TEMAS[id]) id = DEFECTO;
      T.actual = id; copiar(TEMAS[id].pal);
      const d = root.document;
      if (d && d.documentElement) {
        d.documentElement.setAttribute('data-tema', id);
        d.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', TEMAS[id].color));
      }
      if (guardar) try { root.localStorage.setItem(CLAVE, id); } catch (e) { /* sin almacenamiento: el tema vale solo en esta sesión */ }
      if (guardar && T.alCambiar) try { T.alCambiar(id); } catch (e) { console.warn(e); }
      return id;
    }
  };
  root.Tema = T;
  T.aplicar(leer(), false);
})(typeof window !== 'undefined' ? window : globalThis);
