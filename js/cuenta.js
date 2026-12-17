/* Water Budget · Mi cuenta: perfil, seguridad, fincas, invitaciones y compartir con permisos */
(function (root) {
  'use strict';
  const A = root.APP, S = root.Estado, IO = root.IO;
  const { $, $$, esc, ico, toast, card, cab, fld, modal, confirmar, pedirArchivo } = A;
  const ROL = { dueno: 'Dueño', editor: 'Editor', lector: 'Lector', regador: 'Regador' };
  const ROL_AYUDA = 'Editor: puede modificar todo menos los permisos. Lector: solo ve la información (no modifica). Regador: solo anota riegos, mediciones y visitas en los sectores que tú le asignes; no ve ni modifica nada más.';

  /* ---------- Recordatorio de respaldo: si pasaron más de 30 días desde el último que descargaste ---------- */
  const DIAS_RESPALDO = 30, K_RESP = 'crea_ultimo_respaldo', K_VISTO = 'crea_respaldo_visto';
  function marcarRespaldo() { try { localStorage.setItem(K_RESP, new Date().toISOString()); } catch (e) { } }
  /** Días desde el último respaldo descargado (o desde la primera vez que se vio la aplicación, si nunca descargó uno); null si no se puede saber */
  function diasDesdeRespaldo(ahora) {
    try {
      let t = localStorage.getItem(K_RESP);
      if (!t) { t = localStorage.getItem(K_VISTO); if (!t) { localStorage.setItem(K_VISTO, (ahora || new Date()).toISOString()); return 0; } }
      return Math.floor(((ahora || new Date()) - new Date(t)) / 86400000);
    } catch (e) { return null; }
  }
  function renderRecordatorio(el) {
    const o = $('[data-out="respaldo"]', el); if (!o) return;
    const d = diasDesdeRespaldo(), hay = A.P && A.P.sectores && A.P.sectores.length;
    if (d == null || d <= DIAS_RESPALDO || !hay) { o.innerHTML = ''; return; }
    let nunca = false; try { nunca = !localStorage.getItem(K_RESP); } catch (e) { }
    o.innerHTML = `<div class="aviso sol" role="status" id="aviso-respaldo"><b>Descarga tu respaldo.</b> ${nunca ? 'Aún no has descargado un respaldo de tus fincas' : `Tu último respaldo tiene ${d} días`}. Guarda una copia (JSON) en tu computador o en tu nube personal: es la forma más simple de no perder el trabajo de la temporada. <button class="btn sm primary" id="b-resp-ya" type="button">${ico('bajar')} Descargar respaldo ahora</button></div>`;
    $('#b-resp-ya', o).onclick = () => $('#b-exp').click();
  }
  A.respaldo = { dias: diasDesdeRespaldo, marcar: marcarRespaldo, limiteDias: DIAS_RESPALDO };

  A.vistas.perfil = {
    async render(el) {
      const P = A.P, u = A.user || {}, nube = !!u.nube, rol = Auth.rol, esDueno = rol === 'dueno';
      P.usuario = P.usuario || {};
      const provs = u.proveedores || [], tieneClave = provs.includes('password'), conGoogle = provs.includes('google.com');
      el.innerHTML = cab('Mi cuenta y fincas') + `<div class="grid2">
        ${card('Usuario', `<div class="user-card">${u.foto ? `<img src="${esc(u.foto)}" alt="">` : `<span class="av xl">${esc((u.nombre || '?').slice(0, 1).toUpperCase())}</span>`}<div><b>${esc(u.nombre || '')}</b><small>${esc(u.email || 'Sin correo')}</small><small>${nube ? `Usuario <b>N° ${u.numero || '–'}</b> · ${conGoogle ? 'Google' : ''}${conGoogle && tieneClave ? ' + ' : ''}${tieneClave ? 'correo y contraseña' : ''} · datos en la nube` : 'Modo local · datos solo en este navegador'}</small></div></div>
          <div class="fgrid">${fld('Rol', 'usuario.rol', { options: ['Agricultor', 'Empresario / administrador', 'Asesor de riego', 'Estudiante / investigador'] })}${fld('Empresa o viña', 'usuario.empresa', { type: 'text' })}</div>
          <div class="row wrap">${nube ? `${tieneClave ? '<button class="btn sm" id="b-cambiar-clave">Cambiar contraseña</button>' : '<button class="btn sm" id="b-agregar-clave">Crear contraseña</button>'}` : ''}${Auth.esAdmin() ? `<a class="btn sm" href="#admin">${ico('admin')} Administración</a>` : ''}${nube && u.numero === 1 && !Auth.config ? '<button class="btn sm primary" id="b-admin">Activar administración (usuario N° 1)</button>' : ''}<button class="btn ghost" id="b-salir">Cerrar sesión</button></div>
          ${nube && !tieneClave ? '<p class="muted small">Entraste con Google. Si creas una contraseña podrás entrar también con tu correo y contraseña.</p>' : ''}`)}
        ${card('Finca y temporada', `${!esDueno && nube ? `<p class="small"><span class="chip ${rol === 'lector' ? 'sol' : ''} sm">${ROL[rol]}</span> en esta finca compartida.</p>` : ''}<div class="fgrid">${fld('Nombre de la finca', 'finca.nombre', { type: 'text' })}${fld('Ubicación', 'finca.ubicacion', { type: 'text' })}${fld('Latitud', 'finca.lat', { help: 'Se usa para la radiación extraterrestre, la ETo y el clima virtual.' })}${fld('Longitud', 'finca.lon')}${fld('Altitud', 'finca.elev', { unit: 'm' })}${fld('Inicio de temporada', 'finca.inicio', { type: 'date' })}${fld('Fin de temporada', 'finca.fin', { type: 'date' })}</div>`)}
        </div>
        <div data-out="invit"></div>
        <div data-out="respaldo"></div>
        ${card('Mis fincas', `<div id="fincas" class="fincas"><p class="muted">Cargando…</p></div><div class="row wrap"><button class="btn primary" id="b-nueva">${ico('mas')} Nueva finca</button><button class="btn" id="b-dup">Duplicar esta finca</button><button class="btn" id="b-exp">${ico('bajar')} Exportar respaldo (JSON)</button><button class="btn" id="b-imp">${ico('subir')} Importar respaldo</button><button class="btn" id="b-demo2">Cargar ejemplo del Limarí</button><button class="btn" id="b-proto">Importar mi planilla (TESIS_EXCEL .xlsx)</button></div>`)}
        <div data-out="compartir"></div>
        <div data-out="cdse"></div>
        ${card('Apariencia', `<p class="small muted">Elige la paleta de colores de la plataforma. Se guarda en este navegador y no cambia tus datos ni los mapas.</p><div class="temas" role="radiogroup" aria-label="Tema de color">${Tema.lista().map(id => { const t = Tema.TEMAS[id]; return `<label class="tema-op"><input type="radio" name="tema" value="${id}" ${Tema.actual === id ? 'checked' : ''}><span class="tema-sw">${t.muestras.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${esc(t.nombre)}</b><small>${esc(t.desc)}</small></label>`; }).join('')}</div>`)}
        ${card('Privacidad y datos', `<p class="small">En modo local tus fincas se guardan solo en este navegador. Con cuenta, se guardan además en la nube y solo las ven las personas a las que tú invites, con el permiso que elijas (editor, lector o regador por sectores). El administrador de la plataforma ve el nombre de cada finca y su tamaño para mantenimiento, pero no su contenido. Cada cambio queda en la bitácora. No usamos cookies de seguimiento ni publicidad.</p><div class="row wrap"><button class="btn ghost" id="b-borrar-todo">${ico('basura')} Borrar mis datos de este navegador</button><button class="btn ghost" id="b-errores">Errores registrados en este equipo</button></div>
          <div class="privacidad-legal" id="priv-legal"><p class="small"><a href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a> · <a href="terminos.html" target="_blank" rel="noopener">Términos de uso</a>${nube && Auth.perfil && Auth.perfil.terminosVersion ? ` · <span class="muted">Aceptaste la versión ${esc(Auth.perfil.terminosVersion)}${Auth.perfil.terminosFecha && Auth.perfil.terminosFecha.toDate ? ' el ' + esc(Auth.perfil.terminosFecha.toDate().toLocaleDateString('es-CL')) : ''}</span>` : ''}</p>
          <p class="small muted">Tus derechos (Ley 21.719): descarga una copia de todo lo que guardamos de ti y, si quieres, borra tu cuenta con sus fincas.</p>
          <div class="row wrap"><button class="btn" id="b-mis-datos">${ico('bajar')} Descargar mis datos</button>${nube ? `<button class="btn danger" id="b-borrar-cuenta">${ico('basura')} Borrar mi cuenta</button>` : '<span class="muted small">Estás en modo local: tus datos están solo en este navegador (usa «Borrar mis datos de este navegador»).</span>'}</div></div>`)}`;
      $$('input[name=tema]', el).forEach(r => { r.onchange = () => { if (r.checked) Tema.aplicar(r.value, true); }; });
      $('#b-salir').onclick = () => A.salir();
      const bAdm = $('#b-admin'); if (bAdm) bAdm.onclick = async () => { try { await Auth.reclamarAdmin(); toast('Ahora eres administrador de la plataforma'); A.renderNav(); this.render(el); } catch (e) { toast('No se pudo: ' + e.message, 'error'); } };
      const bAg = $('#b-agregar-clave'); if (bAg) bAg.onclick = () => dialogoClave(false);
      const bCa = $('#b-cambiar-clave'); if (bCa) bCa.onclick = () => dialogoClave(true);
      $('#b-nueva').onclick = async () => { await A.guardarYa(); const N = S.proyectoVacio('Finca ' + new Date().toLocaleDateString('es-CL')); N.usuario = Object.assign({}, P.usuario); Auth.nueva(N); await A.abrirProyecto(N, true); A.bitacora('Finca', 'Creó la finca'); A.ir('perfil'); toast('Finca nueva creada'); if (A.asistente) A.asistente.abrir(); };
      $('#b-dup').onclick = async () => { await A.guardarYa(); await A.asegurar(); const N = JSON.parse(JSON.stringify(P)); delete N._ext; N.id = S.uid(); N.finca.nombre += ' (copia)'; N.bitacora = []; Auth.nueva(N); await A.abrirProyecto(N, true); A.bitacora('Finca', 'Creó la finca como copia de «' + P.finca.nombre + '»'); A.ir('perfil'); toast('Finca duplicada'); };
      $('#b-exp').onclick = async () => { try { await A.asegurar(); } catch (e) { return toast('No se pudieron cargar todos los datos: ' + e.message, 'error'); } IO.download(`water-budget_${(P.finca.nombre || 'finca').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\W+/g, '_')}.json`, JSON.stringify(P, (k, v) => k === '_ext' ? undefined : v), 'application/json'); A.bitacora && A.bitacora('Finca', 'Descargó un respaldo (JSON)'); marcarRespaldo(); renderRecordatorio(el); };
      $('#b-imp').onclick = async () => { const f = await pedirArchivo('.json'); if (!f) return; try { const N = S.validarProyecto(JSON.parse(await IO.readText(f))); if (await confirmar('¿Importar como finca nueva?', 'Importar')) { N.id = S.uid(); Auth.nueva(N); await A.abrirProyecto(N, true); A.bitacora('Finca', 'Importó la finca desde un respaldo: ' + f.name); A.ir('perfil'); } } catch (e) { toast(e.message, 'error'); } };
      $('#b-demo2').onclick = async () => { await A.guardarYa(); await A.cargarDemo(); };
      $('#b-proto').onclick = async () => { await A.guardarYa(); await A.cargarPrototipo(); };
      $('#b-borrar-todo').onclick = async () => {
        if (!await confirmar(`Se borrarán <b>las fincas guardadas en este navegador</b> y tu perfil local.${nube ? ' Tus fincas en la nube no se borran.' : ' No se puede deshacer: si quieres conservarlas, primero descarga un respaldo (JSON).'}`, 'Borrar')) return;
        try { const l = await Auth.listar(); for (const f of l) await Auth.borrarLocal(f.id); await Auth.perfilLocal(null); } catch (e) { console.warn(e); }
        location.hash = ''; location.reload();
      };
      $('#b-mis-datos').onclick = async () => { try { toast('Reuniendo tus datos…'); const d = await Auth.misDatos(); IO.download(`water-budget_mis-datos_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 1), 'application/json'); marcarRespaldo(); renderRecordatorio(el); toast('Descargaste tus datos: perfil y fincas donde eres dueño.'); } catch (e) { toast('No se pudieron reunir tus datos: ' + e.message, 'error'); } };
      const bBC = $('#b-borrar-cuenta'); if (bBC) bBC.onclick = () => dialogoBorrarCuenta();
      $('#b-errores').onclick = async () => { const l = (await Auth.erroresLocales()).slice().reverse(); modal({ titulo: 'Errores registrados en este equipo', html: l.length ? `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Fecha</th><th>Sección</th><th>Error</th></tr></thead><tbody>${l.map(x => `<tr><td class="small">${esc(new Date(x.t).toLocaleString('es-CL'))}</td><td>${esc(x.vista)}</td><td class="small">${esc(x.msg)}</td></tr>`).join('')}</tbody></table></div><p class="muted small">Si algo falla, descarga este registro y envíalo al soporte.</p><button class="btn sm" id="b-err-dl">${ico('bajar')} Descargar</button>` : '<p class="muted">Sin errores registrados. 👍</p>', botones: [{ txt: 'Cerrar', v: 'null', cls: 'ghost' }], onOpen: w => { const b = $('#b-err-dl', w); if (b) b.onclick = () => IO.download('errores_crea_riego.json', JSON.stringify(l, null, 1), 'application/json'); } }); };
      A.enlazar(el, null, i => { if (i.dataset.b === 'finca.inicio' || i.dataset.b === 'finca.fin') { if (P.finca.fin <= P.finca.inicio) { toast('El fin debe ser posterior al inicio', 'error'); return; } } A.cambio(); });
      this.cdse(el); renderRecordatorio(el); this.invitaciones(el); this.fincas(el); this.compartir(el);
    },
    /** v2.43: credenciales de Copernicus Data Space Ecosystem (Sentinel Hub). Se guardan solo en este dispositivo (localStorage) y solo se envían al servidor de identidad de Copernicus */
    cdse(el) {
      const o = $('[data-out="cdse"]', el); if (!o) return; const Cd = root.Cdse, c = Cd.credenciales();
      o.innerHTML = card('Imágenes Copernicus (Sentinel-2 oficial)', `<p class="small">Con una cuenta gratuita de Copernicus la plataforma lee los píxeles <b>directamente desde el servidor oficial</b> (Copernicus Data Space Ecosystem, de la Unión Europea y la ESA), y cada fecha queda con el nombre del producto ESA y su línea base.</p>
        <ol class="small"><li>Crea una cuenta gratuita en <a href="https://dataspace.copernicus.eu" target="_blank" rel="noopener">dataspace.copernicus.eu</a>.</li>
          <li>Entra a <a href="https://shapps.dataspace.copernicus.eu/dashboard/#/account/settings" target="_blank" rel="noopener">tu configuración de cuenta</a> → <b>OAuth clients</b> → <b>Create</b>.</li>
          <li>Marca la opción de <b>aplicación de una sola página (SPA)</b> y, en los dominios permitidos, escribe <code>${esc(location.origin)}</code> (así el navegador puede hablar con Copernicus).</li>
          <li>Copia el <b>ID</b> y el <b>secret</b> (el secret se muestra una sola vez) y pégalos aquí.</li></ol>
        <div class="fgrid"><label class="fld"><span>Client ID</span><div class="inp"><input type="text" id="cd-id" autocomplete="off" spellcheck="false" maxlength="120" value="${esc(c ? c.id : '')}" placeholder="sh-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"></div></label>
          <label class="fld"><span>Client secret</span><div class="inp"><input type="password" id="cd-sec" autocomplete="new-password" spellcheck="false" maxlength="120" placeholder="${c ? 'Guardado en este dispositivo (déjalo vacío para conservarlo)' : 'Pega aquí el secret'}"></div></label></div>
        <div class="row wrap"><button class="btn primary" id="cd-guardar">Guardar y probar conexión</button><button class="btn" id="cd-probar" ${c ? '' : 'disabled'}>Probar conexión</button><button class="btn danger" id="cd-olvidar" ${c ? '' : 'disabled'}>Olvidar credenciales</button></div>
        <p class="small" id="cd-estado" role="status">${c ? 'Credenciales guardadas en este dispositivo.' : 'Sin credenciales: la plataforma usa la copia AWS verificada contra el catálogo oficial.'}</p>
        <p class="muted small">Se guardan solo en este dispositivo (no se envían a nuestros servidores ni se suben a tu finca) y solo se transmiten a Copernicus para obtener el acceso. Cuota gratuita: 10 000 solicitudes y 10 000 unidades de proceso al mes (máximo 300 por minuto); calcular una fecha de una finca usa 1 o 2 solicitudes. Si llegas al límite, la plataforma espera y reintenta, y puedes volver a la copia AWS verificada.</p>`);
      const est = (t, cls) => { const e = $('#cd-estado', o); e.textContent = t; e.className = 'small ' + (cls || ''); };
      const probar = async () => {
        est('Probando conexión con Copernicus…');
        try { const r = await Cd.probarConexion(); est('Conexión correcta: Copernicus aceptó tus credenciales' + (r.pu != null ? ` (la prueba usó ${r.pu} unidades de proceso)` : '') + '.', 'verde'); return true; }
        catch (e) { est(e.message, 'coral'); return false; }
      };
      $('#cd-guardar', o).onclick = async () => {
        const id = $('#cd-id', o).value.trim(), sec = $('#cd-sec', o).value.trim(), prev = Cd.credenciales();
        try { Cd.guardarCredenciales(id, sec || (prev && prev.id === id ? prev.secret : '')); } catch (e) { return est(e.message, 'coral'); }
        $('#cd-sec', o).value = '';
        if (!await probar()) { if (prev) Cd.guardarCredenciales(prev.id, prev.secret); else Cd.olvidarCredenciales(); return; }
        toast('Credenciales de Copernicus guardadas en este dispositivo'); this.cdse(el); const e2 = $('#cd-estado', el); if (e2) { e2.textContent = 'Conexión correcta. Desde ahora las imágenes se leen directamente desde Copernicus.'; e2.className = 'small verde'; }
      };
      $('#cd-probar', o).onclick = probar;
      $('#cd-olvidar', o).onclick = async () => { if (!await confirmar('¿Olvidar las credenciales de Copernicus en este dispositivo? Las imágenes volverán a leerse desde la copia AWS verificada.', 'Olvidar')) return; Cd.olvidarCredenciales(); toast('Credenciales olvidadas'); this.cdse(el); };
    },
    async invitaciones(el) {
      const o = $('[data-out="invit"]', el); if (!o || !A.user || !A.user.nube) return;
      const inv = await Auth.invitaciones(); A.temp.invitaciones = inv;
      if (!inv.length) { o.innerHTML = ''; return; }
      o.innerHTML = card('Invitaciones a fincas', inv.map(f => `<div class="finca"><div class="grow"><b>${esc(f.nombre || 'Finca')}</b><small>${esc(f.de || 'Alguien')} te invitó como <b>${ROL[f.rol]}</b></small></div><button class="btn sm primary" data-acep="${esc(f.id)}">Aceptar</button><button class="btn sm ghost" data-rech="${esc(f.id)}">Rechazar</button></div>`).join(''));
      $$('[data-acep]', o).forEach(b => b.onclick = async () => { try { await Auth.aceptar(b.dataset.acep); toast('Invitación aceptada'); const N = await Auth.cargar(b.dataset.acep); if (N) { await A.abrirProyecto(N, false); A.ir('inicio'); location.hash = 'inicio'; } } catch (e) { toast(e.message, 'error'); } });
      $$('[data-rech]', o).forEach(b => b.onclick = async () => { try { await Auth.rechazar(b.dataset.rech); this.invitaciones(el); } catch (e) { toast(e.message, 'error'); } });
    },
    async fincas(el) {
      const P = A.P, lst = await Auth.listar().catch(() => []), box = $('#fincas', el); if (!box) return;
      box.innerHTML = lst.map(f => `<div class="finca ${f.id === P.id ? 'on' : ''}"><div class="grow"><b>${esc(f.nombre || 'Sin nombre')}</b><small>${f.rol && f.rol !== 'dueno' ? `<span class="chip sm ${f.rol === 'lector' ? 'sol' : ''}">${ROL[f.rol]}</span> de ${esc(f.duenoNombre || 'otro usuario')} · ` : ''}${f.actualizado ? 'Actualizada ' + new Date(f.actualizado).toLocaleString('es-CL') : ''}</small></div>${f.id === P.id ? '<span class="chip verde sm">Abierta</span>' : `<button class="btn sm" data-abrir="${esc(f.id)}">Abrir</button>`}${(f.rol || 'dueno') === 'dueno' ? (f.id === P.id ? '' : `<button class="icon-btn" data-borrar="${esc(f.id)}" title="Borrar">${ico('basura')}</button>`) : `<button class="btn sm ghost" data-salir="${esc(f.id)}">Salir</button>`}</div>`).join('') || '<p class="muted">Sin fincas guardadas.</p>';
      $$('[data-abrir]', box).forEach(b => b.onclick = async () => { await A.guardarYa(); const N = await Auth.cargar(b.dataset.abrir); if (N) { await A.abrirProyecto(N, false); A.ir('inicio'); location.hash = 'inicio'; } });
      $$('[data-borrar]', box).forEach(b => b.onclick = async () => { if (!await confirmar('¿Borrar esta finca de forma permanente? También se borra para las personas con quienes la compartiste.', 'Borrar')) return; try { await Auth.borrar(b.dataset.borrar); this.fincas(el); } catch (e) { toast(e.message, 'error'); } });
      $$('[data-salir]', box).forEach(b => b.onclick = async () => { if (!await confirmar('¿Dejar de tener acceso a esta finca compartida?', 'Salir')) return; try { await Auth.salirDeFinca(b.dataset.salir); this.fincas(el); } catch (e) { toast(e.message, 'error'); } });
    },
    async compartir(el) {
      const o = $('[data-out="compartir"]', el), u = A.user || {}; if (!o) return;
      if (!u.nube) { o.innerHTML = card('Compartir esta finca', `<p class="muted small">Para compartir una finca con tu equipo (administrador, asesor, jefe de campo) necesitas entrar con cuenta Google o correo.</p>`); return; }
      if (Auth.rol !== 'dueno') { o.innerHTML = ''; return; }
      let m; try { m = await Auth.miembros(A.P.id); } catch (e) { o.innerHTML = card('Compartir esta finca', '<p class="muted small">Guarda la finca en la nube para poder compartirla.</p>'); return; }
      o.innerHTML = card('Compartir esta finca', `<p class="muted small">${esc(ROL_AYUDA)} Solo el dueño cambia los permisos. La persona invitada debe entrar con ese mismo correo.</p>
        <div class="tabla-wrap"><table class="tbl compacta"><thead><tr><th>Persona</th><th>Permiso</th><th></th></tr></thead><tbody>
        ${m.miembros.sort((a, b) => (a.rol === 'dueno' ? -1 : 1)).map(x => `<tr><td><b>${esc(x.nombre || '')}</b><br><small class="muted">${esc(x.email || x.uid)}</small></td><td>${x.rol === 'dueno' ? '<span class="chip verde sm">Dueño</span>' : `<select data-rolm="${esc(x.uid)}"><option value="editor" ${x.rol === 'editor' ? 'selected' : ''}>Editor</option><option value="lector" ${x.rol === 'lector' ? 'selected' : ''}>Lector</option><option value="regador" ${x.rol === 'regador' ? 'selected' : ''}>Regador</option></select>${x.rol === 'regador' ? `<br><small class="muted">${(x.sectores || []).length ? esc((x.sectores || []).map(id => (A.P.sectores.find(s => s.id === id) || {}).nombre || id).join(', ')) : 'Sin sectores asignados'}</small> <button type="button" class="btn sm" data-sect="${esc(x.uid)}">Sectores…</button>` : ''}`}</td><td>${x.rol === 'dueno' ? '' : `<button class="icon-btn" data-quitar="${esc(x.uid)}" title="Quitar acceso">${ico('basura')}</button>`}</td></tr>`).join('')}
        ${m.invitaciones.map(x => `<tr><td><small>${esc(x.email)}</small><br><span class="chip sol sm">Invitación pendiente</span></td><td>${ROL[x.rol]}</td><td><button class="icon-btn" data-cancel="${esc(x.email)}" title="Cancelar invitación">${ico('x')}</button></td></tr>`).join('')}
        </tbody></table></div>
        <form class="row wrap mt" id="f-invitar"><input type="email" id="inv-email" placeholder="correo@ejemplo.cl" maxlength="120" required><select id="inv-rol"><option value="editor">Editor</option><option value="lector" selected>Lector</option><option value="regador">Regador</option></select><button class="btn primary" type="submit">Invitar</button></form>`);
      $('#f-invitar').onsubmit = async ev => { ev.preventDefault(); const em = $('#inv-email').value.trim(), r = $('#inv-rol').value; try { await Auth.invitar(A.P.id, em, r); A.bitacora('Permisos', `Invitó a ${em} como ${ROL[r]}`); Auth.vaciarBitacora(A.P.id); toast('Invitación creada. Avísale que entre a Water Budget con ese correo.'); this.compartir(el); } catch (e) { toast(e.message, 'error'); } };
      $$('[data-rolm]', o).forEach(sl => sl.onchange = async () => { const x = m.miembros.find(q => q.uid === sl.dataset.rolm); try { await Auth.cambiarRol(A.P.id, x.uid, sl.value); A.bitacora('Permisos', `Cambió a ${x.email || x.nombre} de ${ROL[x.rol]} a ${ROL[sl.value]}`); Auth.vaciarBitacora(A.P.id); toast('Permiso actualizado'); this.compartir(el); } catch (e) { toast(e.message, 'error'); } });
      $$('[data-sect]', o).forEach(b => b.onclick = async () => {
        const x = m.miembros.find(q => q.uid === b.dataset.sect), cur = new Set(x.sectores || []); let sel = null;
        const html = `<p class="small">Marca los sectores donde <b>${esc(x.nombre || x.email || '')}</b> puede anotar riegos, mediciones y visitas.</p><div class="chips">${A.P.sectores.map(s => `<label class="chip-chk"><input type="checkbox" data-sc="${esc(s.id)}" ${cur.has(s.id) ? 'checked' : ''}><span>${esc(s.nombre)}</span></label>`).join('')}</div>`;
        const ok = await modal({ titulo: 'Sectores del regador', html, botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Guardar', v: 'ok', cls: 'primary' }], validar: (v, mm) => { sel = $$('[data-sc]', mm).filter(c => c.checked).map(c => c.dataset.sc); return true; } });
        if (ok !== 'ok' || !sel) return;
        try { await Auth.asignarSectores(A.P.id, x.uid, sel); A.bitacora('Permisos', `Asignó ${sel.length} sector(es) a ${x.email || x.nombre}`); Auth.vaciarBitacora(A.P.id); toast('Sectores asignados'); this.compartir(el); } catch (e) { toast(e.message, 'error'); }
      });
      $$('[data-quitar]', o).forEach(b => b.onclick = async () => { const x = m.miembros.find(q => q.uid === b.dataset.quitar); if (!await confirmar(`¿Quitar el acceso de <b>${esc(x.email || x.nombre)}</b>?`, 'Quitar')) return; try { await Auth.quitarMiembro(A.P.id, x.uid); A.bitacora('Permisos', `Quitó el acceso de ${x.email || x.nombre}`); Auth.vaciarBitacora(A.P.id); this.compartir(el); } catch (e) { toast(e.message, 'error'); } });
      $$('[data-cancel]', o).forEach(b => b.onclick = async () => { try { await Auth.cancelarInvitacion(A.P.id, b.dataset.cancel); A.bitacora('Permisos', `Canceló la invitación a ${b.dataset.cancel}`); Auth.vaciarBitacora(A.P.id); this.compartir(el); } catch (e) { toast(e.message, 'error'); } });
    }
  };

  /** Borrar la cuenta: confirmación fuerte, aviso de fincas compartidas y reautenticación */
  async function dialogoBorrarCuenta() {
    let r; try { r = await Auth.resumenBorrado(); } catch (e) { return toast('No se pudo revisar tus fincas: ' + e.message, 'error'); }
    const u = A.user || {}, conClave = (u.proveedores || []).includes('password');
    const propias = r.propias.map(f => `<li><b>${esc(f.nombre || 'Finca')}</b>${f.otros.length ? ` <span class="chip coral sm">compartida con ${f.otros.length}</span> <small class="muted">${esc(f.otros.slice(0, 5).join(', '))}${f.otros.length > 5 ? '…' : ''} perderán el acceso</small>` : ''}</li>`).join('');
    const comp = r.compartidas.map(f => `<li>${esc(f.nombre || 'Finca')} <small class="muted">(${ROL[f.rol] || f.rol}) · saldrás de ella; la finca sigue existiendo para su dueño</small></li>`).join('');
    const v = await modal({
      titulo: 'Borrar mi cuenta', fijo: true,
      html: `<div class="aviso coral"><b>Esto no se puede deshacer.</b> Se borrarán tu perfil, tu cuenta de ingreso y las fincas de las que eres dueño.</div>
        ${propias ? `<p class="small"><b>Fincas que se borrarán por completo:</b></p><ul class="small">${propias}</ul>` : '<p class="small muted">No tienes fincas propias en la nube.</p>'}
        ${r.propias.some(f => f.otros.length) ? '<p class="small"><b>Atención:</b> algunas de tus fincas están compartidas. Se borrarán también para las personas con quienes las compartiste. Si quieres que las conserven, entrégaselas antes (descarga un respaldo y pídeles que la importen).</p>' : ''}
        ${comp ? `<p class="small"><b>Fincas compartidas contigo:</b></p><ul class="small">${comp}</ul>` : ''}
        <p class="small"><button class="btn sm" type="button" id="bc-datos">${ico('bajar')} Descargar mis datos antes de borrar</button></p>
        <div class="lg-form">${conClave ? '<input type="password" id="bc-clave" placeholder="Tu contraseña, para confirmar" autocomplete="current-password" maxlength="128">' : '<p class="small muted">Se abrirá la ventana de Google para confirmar que eres tú.</p>'}
        <input type="text" id="bc-texto" placeholder="Escribe BORRAR para confirmar" autocomplete="off" maxlength="10"><p class="small" id="bc-err" style="display:none;color:var(--coral)"></p></div>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Borrar mi cuenta definitivamente', v: 'ok', cls: 'danger' }],
      onOpen: w => { $('#bc-datos', w).onclick = async () => { try { const d = await Auth.misDatos(); IO.download(`water-budget_mis-datos_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 1), 'application/json'); } catch (e) { toast(e.message, 'error'); } }; },
      validar: (val, w) => {
        const err = $('#bc-err', w), mostrar = t => { err.style.display = ''; err.textContent = t; return false; };
        if ($('#bc-texto', w).value.trim() !== 'BORRAR') return mostrar('Escribe la palabra BORRAR (en mayúsculas) para confirmar.');
        if (conClave && !$('#bc-clave', w).value) return mostrar('Escribe tu contraseña.');
        A.temp.bc = { clave: conClave ? $('#bc-clave', w).value : null };
      }
    });
    if (v !== 'ok') return;
    try {
      await Auth.borrarCuenta(A.temp.bc.clave, t => toast(t));
      A.temp.bc = null; toast('Tu cuenta y tus datos fueron borrados.'); setTimeout(() => { location.hash = ''; location.reload(); }, 1200);
    } catch (e) { A.temp.bc = null; toast('No se pudo borrar la cuenta: ' + e.message, 'error'); }
  }

  A.dialogoBorrarCuenta = dialogoBorrarCuenta;

  async function dialogoClave(cambiar) {
    const v = await modal({
      titulo: cambiar ? 'Cambiar contraseña' : 'Crear contraseña',
      html: `<div class="lg-form">${cambiar ? '<input type="password" id="ck-actual" placeholder="Contraseña actual" autocomplete="current-password" maxlength="128">' : ''}<input type="password" id="ck-nueva" placeholder="Nueva contraseña" autocomplete="new-password" maxlength="128"><input type="password" id="ck-rep" placeholder="Repite la nueva contraseña" autocomplete="new-password" maxlength="128"></div><p class="muted small">Mínimo 8 caracteres, con letras y números.</p><div class="aviso coral small" id="ck-err" style="display:none"></div>`,
      botones: [{ txt: 'Cancelar', v: 'null', cls: 'ghost' }, { txt: 'Guardar', v: 'ok', cls: 'primary' }],
      validar: (val, w) => {
        const n = $('#ck-nueva', w).value, r = $('#ck-rep', w).value, err = $('#ck-err', w), mostrar = t => { err.style.display = ''; err.textContent = t; return false; };
        const e1 = Auth.validarClave(n); if (e1) return mostrar(e1);
        if (n !== r) return mostrar('Las contraseñas no coinciden.');
        A.temp.ck = { actual: cambiar ? $('#ck-actual', w).value : null, nueva: n };
      }
    });
    if (v !== 'ok') return;
    try { if (cambiar) await Auth.cambiarClave(A.temp.ck.actual, A.temp.ck.nueva); else { await Auth.agregarClave(A.temp.ck.nueva); A.user = Object.assign({}, A.user, Auth.user, { numero: A.user.numero }); } toast(cambiar ? 'Contraseña cambiada' : 'Contraseña creada: ahora también puedes entrar con tu correo'); A.temp.ck = null; A.vistas.perfil.render($('#view')); }
    catch (e) { A.temp.ck = null; toast(e.message, 'error'); }
  }
})(window);
