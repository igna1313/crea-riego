/* CREA RIEGO · Mi cuenta: perfil, seguridad, fincas, invitaciones y compartir con permisos */
(function (root) {
  'use strict';
  const A = root.APP, S = root.Estado, IO = root.IO;
  const { $, $$, esc, ico, toast, card, cab, fld, modal, confirmar, pedirArchivo } = A;
  const ROL = { dueno: 'Dueño', editor: 'Editor', lector: 'Lector' };
  const ROL_AYUDA = 'Editor: puede modificar todo menos los permisos. Lector: solo ve la información (no modifica).';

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
        ${card('Mis fincas', `<div id="fincas" class="fincas"><p class="muted">Cargando…</p></div><div class="row wrap"><button class="btn primary" id="b-nueva">${ico('mas')} Nueva finca</button><button class="btn" id="b-dup">Duplicar esta finca</button><button class="btn" id="b-exp">${ico('bajar')} Exportar respaldo (JSON)</button><button class="btn" id="b-imp">${ico('subir')} Importar respaldo</button><button class="btn" id="b-demo2">Cargar ejemplo del Limarí</button><button class="btn" id="b-proto">Cargar datos de mi planilla (TESIS_EXCEL)</button></div>`)}
        <div data-out="compartir"></div>
        ${card('Apariencia', `<p class="small muted">Elige la paleta de colores de la plataforma. Se guarda en este navegador y no cambia tus datos ni los mapas.</p><div class="temas" role="radiogroup" aria-label="Tema de color">${Tema.lista().map(id => { const t = Tema.TEMAS[id]; return `<label class="tema-op"><input type="radio" name="tema" value="${id}" ${Tema.actual === id ? 'checked' : ''}><span class="tema-sw">${t.muestras.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${esc(t.nombre)}</b><small>${esc(t.desc)}</small></label>`; }).join('')}</div>`)}
        ${card('Privacidad y datos', `<p class="small">En modo local tus fincas se guardan solo en este navegador. Con cuenta, se guardan además en la nube y solo las ven las personas a las que tú invites, con el permiso que elijas (editor o lector). El administrador de la plataforma ve el nombre de cada finca y su tamaño para mantenimiento, pero no su contenido. Cada cambio queda en la bitácora. No usamos cookies de seguimiento ni publicidad.</p><div class="row wrap"><button class="btn ghost" id="b-borrar-todo">${ico('basura')} Borrar mis datos de este navegador</button><button class="btn ghost" id="b-errores">Errores registrados en este equipo</button></div>`)}`;
      $$('input[name=tema]', el).forEach(r => { r.onchange = () => { if (r.checked) Tema.aplicar(r.value, true); }; });
      $('#b-salir').onclick = () => A.salir();
      const bAdm = $('#b-admin'); if (bAdm) bAdm.onclick = async () => { try { await Auth.reclamarAdmin(); toast('Ahora eres administrador de la plataforma'); A.renderNav(); this.render(el); } catch (e) { toast('No se pudo: ' + e.message, 'error'); } };
      const bAg = $('#b-agregar-clave'); if (bAg) bAg.onclick = () => dialogoClave(false);
      const bCa = $('#b-cambiar-clave'); if (bCa) bCa.onclick = () => dialogoClave(true);
      $('#b-nueva').onclick = async () => { await A.guardarYa(); const N = S.proyectoVacio('Finca ' + new Date().toLocaleDateString('es-CL')); N.usuario = Object.assign({}, P.usuario); Auth.nueva(N); await A.abrirProyecto(N, true); A.bitacora('Finca', 'Creó la finca'); A.ir('perfil'); toast('Finca nueva creada'); if (A.asistente) A.asistente.abrir(); };
      $('#b-dup').onclick = async () => { await A.guardarYa(); const N = JSON.parse(JSON.stringify(P)); N.id = S.uid(); N.finca.nombre += ' (copia)'; N.bitacora = []; Auth.nueva(N); await A.abrirProyecto(N, true); A.bitacora('Finca', 'Creó la finca como copia de «' + P.finca.nombre + '»'); A.ir('perfil'); toast('Finca duplicada'); };
      $('#b-exp').onclick = () => { IO.download(`crea-riego_${(P.finca.nombre || 'finca').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\W+/g, '_')}.json`, JSON.stringify(P), 'application/json'); A.bitacora && A.bitacora('Finca', 'Descargó un respaldo (JSON)'); };
      $('#b-imp').onclick = async () => { const f = await pedirArchivo('.json'); if (!f) return; try { const N = S.validarProyecto(JSON.parse(await IO.readText(f))); if (await confirmar('¿Importar como finca nueva?', 'Importar')) { N.id = S.uid(); Auth.nueva(N); await A.abrirProyecto(N, true); A.bitacora('Finca', 'Importó la finca desde un respaldo: ' + f.name); A.ir('perfil'); } } catch (e) { toast(e.message, 'error'); } };
      $('#b-demo2').onclick = async () => { await A.guardarYa(); await A.cargarDemo(); };
      $('#b-proto').onclick = async () => { await A.guardarYa(); await A.cargarPrototipo(); };
      $('#b-borrar-todo').onclick = async () => {
        if (!await confirmar(`Se borrarán <b>las fincas guardadas en este navegador</b> y tu perfil local.${nube ? ' Tus fincas en la nube no se borran.' : ' No se puede deshacer: si quieres conservarlas, primero descarga un respaldo (JSON).'}`, 'Borrar')) return;
        try { const l = await Auth.listar(); for (const f of l) await Auth.borrarLocal(f.id); await Auth.perfilLocal(null); } catch (e) { console.warn(e); }
        location.hash = ''; location.reload();
      };
      $('#b-errores').onclick = async () => { const l = (await Auth.erroresLocales()).slice().reverse(); modal({ titulo: 'Errores registrados en este equipo', html: l.length ? `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Fecha</th><th>Sección</th><th>Error</th></tr></thead><tbody>${l.map(x => `<tr><td class="small">${esc(new Date(x.t).toLocaleString('es-CL'))}</td><td>${esc(x.vista)}</td><td class="small">${esc(x.msg)}</td></tr>`).join('')}</tbody></table></div><p class="muted small">Si algo falla, descarga este registro y envíalo al soporte.</p><button class="btn sm" id="b-err-dl">${ico('bajar')} Descargar</button>` : '<p class="muted">Sin errores registrados. 👍</p>', botones: [{ txt: 'Cerrar', v: 'null', cls: 'ghost' }], onOpen: w => { const b = $('#b-err-dl', w); if (b) b.onclick = () => IO.download('errores_crea_riego.json', JSON.stringify(l, null, 1), 'application/json'); } }); };
      A.enlazar(el, null, i => { if (i.dataset.b === 'finca.inicio' || i.dataset.b === 'finca.fin') { if (P.finca.fin <= P.finca.inicio) { toast('El fin debe ser posterior al inicio', 'error'); return; } } A.cambio(); });
      this.invitaciones(el); this.fincas(el); this.compartir(el);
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
      box.innerHTML = lst.map(f => `<div class="finca ${f.id === P.id ? 'on' : ''}"><div class="grow"><b>${esc(f.nombre || 'Sin nombre')}</b><small>${f.rol && f.rol !== 'dueno' ? `<span class="chip sm ${f.rol === 'lector' ? 'sol' : ''}">${ROL[f.rol]}</span> de ${esc(f.duenoNombre || 'otro usuario')} · ` : ''}${f.actualizado ? 'Actualizada ' + new Date(f.actualizado).toLocaleString('es-CL') : ''}</small></div>${f.id === P.id ? '<span class="chip verde sm">abierta</span>' : `<button class="btn sm" data-abrir="${esc(f.id)}">Abrir</button>`}${(f.rol || 'dueno') === 'dueno' ? (f.id === P.id ? '' : `<button class="icon-btn" data-borrar="${esc(f.id)}" title="Borrar">${ico('basura')}</button>`) : `<button class="btn sm ghost" data-salir="${esc(f.id)}">Salir</button>`}</div>`).join('') || '<p class="muted">Sin fincas guardadas.</p>';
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
        ${m.miembros.sort((a, b) => (a.rol === 'dueno' ? -1 : 1)).map(x => `<tr><td><b>${esc(x.nombre || '')}</b><br><small class="muted">${esc(x.email || x.uid)}</small></td><td>${x.rol === 'dueno' ? '<span class="chip verde sm">Dueño</span>' : `<select data-rolm="${esc(x.uid)}"><option value="editor" ${x.rol === 'editor' ? 'selected' : ''}>Editor</option><option value="lector" ${x.rol === 'lector' ? 'selected' : ''}>Lector</option></select>`}</td><td>${x.rol === 'dueno' ? '' : `<button class="icon-btn" data-quitar="${esc(x.uid)}" title="Quitar acceso">${ico('basura')}</button>`}</td></tr>`).join('')}
        ${m.invitaciones.map(x => `<tr><td><small>${esc(x.email)}</small><br><span class="chip sol sm">invitación pendiente</span></td><td>${ROL[x.rol]}</td><td><button class="icon-btn" data-cancel="${esc(x.email)}" title="Cancelar invitación">${ico('x')}</button></td></tr>`).join('')}
        </tbody></table></div>
        <form class="row wrap mt" id="f-invitar"><input type="email" id="inv-email" placeholder="correo@ejemplo.cl" maxlength="120" required><select id="inv-rol"><option value="editor">Editor</option><option value="lector" selected>Lector</option></select><button class="btn primary" type="submit">Invitar</button></form>`);
      $('#f-invitar').onsubmit = async ev => { ev.preventDefault(); const em = $('#inv-email').value.trim(), r = $('#inv-rol').value; try { await Auth.invitar(A.P.id, em, r); A.bitacora('Permisos', `Invitó a ${em} como ${ROL[r]}`); Auth.vaciarBitacora(A.P.id); toast('Invitación creada. Avísale que entre a CREA RIEGO con ese correo.'); this.compartir(el); } catch (e) { toast(e.message, 'error'); } };
      $$('[data-rolm]', o).forEach(sl => sl.onchange = async () => { const x = m.miembros.find(q => q.uid === sl.dataset.rolm); try { await Auth.cambiarRol(A.P.id, x.uid, sl.value); A.bitacora('Permisos', `Cambió a ${x.email || x.nombre} de ${ROL[x.rol]} a ${ROL[sl.value]}`); Auth.vaciarBitacora(A.P.id); toast('Permiso actualizado'); this.compartir(el); } catch (e) { toast(e.message, 'error'); } });
      $$('[data-quitar]', o).forEach(b => b.onclick = async () => { const x = m.miembros.find(q => q.uid === b.dataset.quitar); if (!await confirmar(`¿Quitar el acceso de <b>${esc(x.email || x.nombre)}</b>?`, 'Quitar')) return; try { await Auth.quitarMiembro(A.P.id, x.uid); A.bitacora('Permisos', `Quitó el acceso de ${x.email || x.nombre}`); Auth.vaciarBitacora(A.P.id); this.compartir(el); } catch (e) { toast(e.message, 'error'); } });
      $$('[data-cancel]', o).forEach(b => b.onclick = async () => { try { await Auth.cancelarInvitacion(A.P.id, b.dataset.cancel); A.bitacora('Permisos', `Canceló la invitación a ${b.dataset.cancel}`); Auth.vaciarBitacora(A.P.id); this.compartir(el); } catch (e) { toast(e.message, 'error'); } });
    }
  };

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
