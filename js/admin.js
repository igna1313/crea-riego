/* CREA RIEGO · Administración de la plataforma (solo administradores) */
(function (root) {
  'use strict';
  const A = root.APP, IO = root.IO;
  const { $, $$, esc, n0, ico, toast, card, cab, confirmar } = A;
  const fch = s => s ? new Date(s).toLocaleString('es-CL') : '–';

  A.vistas.admin = {
    async render(el) {
      if (!Auth.esAdmin()) { el.innerHTML = cab('Administración') + card('', '<p class="muted">Esta sección es solo para administradores de la plataforma.</p>'); return; }
      el.innerHTML = cab('Administración de la plataforma', 'Usuarios, cupo, registro, errores y estado de los datos. Las fincas se muestran solo con su nombre y tamaño: el contenido es privado de cada usuario.') + '<div class="map-load">Cargando…</div>';
      let us = [], cfg = {}, n = 0, err = [], fincas = [], estEst = null;
      try { [us, cfg, n, err, fincas] = await Promise.all([Auth.admin.usuarios(), Auth.admin.config(), Auth.admin.contador(), Auth.admin.errores(200).catch(() => []), Auth.admin.fincas().catch(() => [])]); }
      catch (e) { el.innerHTML = cab('Administración') + card('', `<p class="aviso coral">No se pudo leer la información: ${esc(e.message)}</p>`); return; }
      try { const r = await fetch('data/clima/estaciones.json', { cache: 'no-cache' }); if (r.ok) estEst = await r.json(); } catch (e) { }
      cfg = cfg || {};
      const activos30 = us.filter(u => u.ultimoIngreso && Date.now() - Date.parse(u.ultimoIngreso) < 30 * 864e5).length;
      const bloqueados = us.filter(u => u.bloqueado).length;
      const tam = fincas.reduce((a, f) => a + f.tam, 0);
      el.innerHTML = cab('Administración de la plataforma', 'Usuarios, cupo, registro, errores y estado de los datos. Las fincas se muestran solo con su nombre y tamaño: el contenido es privado de cada usuario.', `<button class="btn" id="b-adm-xls">${ico('bajar')} Excel</button>`) +
        `<div class="kpis">${[['Usuarios registrados', n0(us.length), cfg.maxUsuarios ? `cupo ${cfg.maxUsuarios}` : 'sin cupo'], ['Activos (30 días)', n0(activos30), ''], ['Fincas', n0(fincas.length), (tam / 1e6).toFixed(1) + ' MB'], ['Errores recientes', n0(err.length), 'últimos 200'], ['Bloqueados', n0(bloqueados), '']].map(([a, b, c]) => `<div class="kpi"><div><small>${a}</small><b>${b}</b><span>${c}</span></div></div>`).join('')}</div>
        <div class="grid2">
        ${card('Registro y cupo', `<div class="fgrid"><label class="fld"><span>Cupo máximo de usuarios (0 = sin límite)</span><div class="inp"><input type="number" id="cfg-max" min="0" step="1" value="${cfg.maxUsuarios || 0}"></div><small>Último número asignado: N° ${n}. Los nuevos registros se rechazan al llegar al cupo.</small></label><label class="chk"><input type="checkbox" id="cfg-abierto" ${cfg.registroAbierto !== false ? 'checked' : ''}><span>Registro de nuevos usuarios abierto</span></label></div>
          <label class="fld"><span>Administradores (correos, uno por línea)</span><textarea id="cfg-admins" rows="3" maxlength="2000">${esc((cfg.admins || []).join('\n'))}</textarea></label><button class="btn primary" id="b-cfg">Guardar configuración</button>`)}
        ${card('Estado de los datos', `<table class="tbl compacta"><tbody><tr><td>Versión de la aplicación</td><td><b>${esc(A.VERSION)}</b></td></tr><tr><td>Estaciones meteorológicas</td><td>${estEst ? `${estEst.estaciones.length} estaciones · actualizado ${fch(estEst.actualizado.replace('Z', ':00Z'))}` : '<span class="muted">sin datos</span>'}</td></tr><tr><td>Catálogos Sentinel-2</td><td>Earth Search (AWS) · Planetary Computer</td></tr><tr><td>Almacenamiento de fincas</td><td>${(tam / 1e6).toFixed(2)} MB en ${fincas.length} fincas</td></tr></tbody></table><p class="muted small">Los datos de clima los actualiza cada día la tarea automática de GitHub. Si la fecha tiene más de 2 días, revisa la pestaña «Actions» del repositorio.</p>`)}
        </div>
        ${card('Usuarios', `<div class="row wrap"><input type="search" id="adm-q" placeholder="Buscar por nombre o correo" maxlength="80"></div><div class="tabla-wrap alto"><table class="tbl compacta" id="adm-tab"><thead><tr><th>N°</th><th>Nombre</th><th>Correo</th><th>Ingreso con</th><th>Registro</th><th>Último ingreso</th><th>Estado</th><th></th></tr></thead><tbody>${us.map(u => `<tr data-q="${esc((u.nombre + ' ' + u.email).toLowerCase())}"><td><b>${u.numero}</b></td><td>${esc(u.nombre)}${(cfg.admins || []).includes(u.email) ? ' <span class="chip verde sm">admin</span>' : ''}</td><td class="small">${esc(u.email)}</td><td class="small">${esc(u.proveedor === 'google.com' ? 'Google' : 'correo')}</td><td class="small">${fch(u.creado)}</td><td class="small">${fch(u.ultimoIngreso)}</td><td>${u.bloqueado ? '<span class="chip coral sm">bloqueado</span>' : '<span class="chip verde sm">activo</span>'}</td><td>${u.email === (A.user || {}).email ? '' : `<button class="btn sm ${u.bloqueado ? '' : 'ghost'}" data-bloq="${esc(u.uid)}" data-v="${u.bloqueado ? 0 : 1}">${u.bloqueado ? 'Desbloquear' : 'Bloquear'}</button>`}</td></tr>`).join('')}</tbody></table></div>`)}
        ${card('Fincas (solo datos generales)', `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Finca</th><th>Dueño</th><th>Personas</th><th>Tamaño</th><th>Actualizada</th></tr></thead><tbody>${fincas.sort((a, b) => (b.actualizado || '').localeCompare(a.actualizado || '')).map(f => `<tr><td>${esc(f.nombre)}</td><td class="small">${esc(f.dueno)}</td><td>${f.miembros}</td><td>${(f.tam / 1e3).toFixed(0)} kB</td><td class="small">${fch(f.actualizado)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin fincas</td></tr>'}</tbody></table></div>`)}
        ${card('Errores de la aplicación', err.length ? `<div class="tabla-wrap alto"><table class="tbl compacta"><thead><tr><th>Fecha</th><th>Usuario</th><th>Versión</th><th>Sección</th><th>Error</th><th></th></tr></thead><tbody>${err.map(x => `<tr><td class="small">${fch(x.ts)}</td><td class="small">${esc(x.email || x.uid)}</td><td>${esc(x.v)}</td><td>${esc(x.vista)}</td><td class="small" title="${esc(x.stack || '')}">${esc(x.msg)}</td><td><button class="icon-btn" data-derr="${esc(x.id)}" title="Marcar como revisado">${ico('ok')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin errores registrados. 👍</p>')}`;
      $('#adm-q').oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('#adm-tab tbody tr').forEach(tr => tr.style.display = !q || tr.dataset.q.includes(q) ? '' : 'none'); };
      $('#b-cfg').onclick = async () => {
        try { await Auth.admin.guardarConfig({ maxUsuarios: +$('#cfg-max').value, registroAbierto: $('#cfg-abierto').checked, admins: $('#cfg-admins').value.split(/[\n,;]+/) }); toast('Configuración guardada'); this.render(el); }
        catch (e) { toast(e.message, 'error'); }
      };
      $$('[data-bloq]', el).forEach(b => b.onclick = async () => { const u = us.find(x => x.uid === b.dataset.bloq), bl = b.dataset.v === '1'; if (bl && !await confirmar(`¿Bloquear a <b>${esc(u.nombre)}</b> (${esc(u.email)})? No podrá entrar a sus fincas hasta que lo desbloquees.`, 'Bloquear')) return; try { await Auth.admin.bloquear(u.uid, bl); toast(bl ? 'Usuario bloqueado' : 'Usuario desbloqueado'); this.render(el); } catch (e) { toast(e.message, 'error'); } });
      $$('[data-derr]', el).forEach(b => b.onclick = async () => { try { await Auth.admin.borrarError(b.dataset.derr); b.closest('tr').remove(); } catch (e) { toast(e.message, 'error'); } });
      $('#b-adm-xls').onclick = () => IO.exportXLSX(`plataforma_${new Date().toISOString().slice(0, 10)}.xlsx`, {
        'Usuarios': [['N°', 'Nombre', 'Correo', 'Ingreso con', 'Registro', 'Último ingreso', 'Bloqueado']].concat(us.map(u => [u.numero, u.nombre, u.email, u.proveedor, u.creado, u.ultimoIngreso, u.bloqueado ? 'sí' : ''])),
        'Fincas': [['Finca', 'Dueño', 'Personas', 'Tamaño (bytes)', 'Actualizada']].concat(fincas.map(f => [f.nombre, f.dueno, f.miembros, f.tam, f.actualizado])),
        'Errores': [['Fecha', 'Usuario', 'Versión', 'Sección', 'Error', 'Detalle']].concat(err.map(x => [x.ts, x.email, x.v, x.vista, x.msg, x.stack]))
      });
    }
  };
})(window);
