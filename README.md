# Water Budget

Plataforma web de soporte para la gestión del riego en viñedos bajo escasez hídrica estructural (Valle del Limarí).
Desarrollada a partir del proyecto de AFE de Ignacio Palominos Figueroa (Magíster en Ciencias Agropecuarias, Universidad de Chile, 2026).

Cruza la **oferta hídrica** (acciones de agua, prorrata o desmarque, eficiencia de conducción, pozo y tranque) con la **demanda** de cada sector (ETo FAO‑56 × Kc por tabla/GDD, IAF, NDVI o factor de irrigación de sondas, con RDC o RDS) y entrega **tiempos y frecuencias de riego semanales**, el balance de la temporada y recomendaciones.

---

## Qué incluye

| Módulo | Qué hace |
|---|---|
| Cuentas | Google o correo y contraseña (Firebase), verificación de correo, contraseña de 8+ caracteres con letras y números, contraseña opcional para cuentas Google, **número correlativo de usuario**, cupo máximo y registro abierto/cerrado. Sin configurar, funciona en "modo local". |
| Permisos | Fincas compartidas con roles **dueño, editor y lector**, invitaciones por correo, modo solo lectura, control de versión (avisa si otra persona guardó antes) y reglas de Firestore probadas. |
| Registro | **Bitácora automática** (qué cambió, quién y cuándo; en la nube no se puede borrar) y **cuaderno de campo** (riegos aplicados con lámina calculada, fertilizaciones, aplicaciones, labores, mediciones, cosecha, observaciones) con validaciones y Excel. |
| Administración | Total de usuarios y activos, cupo, registro, bloqueo de usuarios, fincas (solo datos generales), errores de la aplicación y estado de los datos. |
| Mapa y polígonos | Imagen satelital (Esri), búsqueda de lugares o coordenadas, dibujo y edición de sectores (como Auravant), importar/exportar KML y GeoJSON. Área calculada automáticamente. |
| Sectores | Variedad, marco de plantación, goteros, método de Kc, prioridad, mediciones de largo de brote → IAF → Kc, Kc mensual propio, FI manual. |
| Satélite · índices | Sentinel‑2 L2A (Earth Search de AWS o Microsoft Planetary Computer) con máscara SCL: **NDVI, EVI, SAVI, MSAVI2, GNDVI, NDRE, CIre, NDMI y NDWI** por píxel. Para cada índice: **k‑medias por sector y del campo completo con k elegido por silueta**. El NDVI del grupo de mayor superficie entra al Kc. También importa GeoTIFF (dron, Copernicus Browser, Auravant) o CSV. |
| Suelo CEM y zonas | Varias capas de CEM (puntos CSV/Excel en lat/lon o UTM, o mapas **GeoTIFF**), grilla de 10 m (IDW), **grupos por silueta en cada sector y segmentos de todo el campo**, y **zonas de manejo por píxel** combinando CEM e índices satelitales (k por silueta). Exporta Excel y la grilla en CSV. |
| Clima y ETo | Estación virtual Open‑Meteo (3 temporadas + pronóstico de 16 días) o importación de tu estación (Davis/WeatherLink, CEAZA‑Met, Agromet, DMC; diario u horario). ETo Penman‑Monteith si falta, grados‑día, lluvias atípicas. |
| Sondas | Importa históricos CSV/Excel (DropControl, etc.), calcula el consumo diario fuera de riegos, sugiere NLL, CCS y PR, y obtiene FI mensual = ETc sonda / ETo. |
| Agua disponible | Acciones, l/s por acción y prorrata mensual, o desmarque en m³/acción con distribución mensual; días de turno, arriendos/compras, pozo (horas, límite, costo energético) y tranque con evaporación (Valiantzas, 2006). |
| Demanda | Arriba, **situación del agua y decisión** (cobertura C semana y temporada, método de Kc y estrategia por sector, lámina y pérdida FAO‑33, tabla de decisión con umbrales editables); luego demanda por método, gráfico de Kc con fenología, demanda vs oferta (semanal o acumulado), estrategia recomendada y Kc que usa el programa. |
| Métodos y parámetros | Fichas de cada método de Kc, tabla Kc‑GDD editable, IAF, FI, frío y brotación, coeficientes de las ecuaciones, eficiencias Ea, CU, Es, lluvia efectiva, rendimiento y precios. |
| Mapa del campo → Zonas y grupos | Dentro del sector, todo el campo y entre sectores (Agrupar sectores es un alias de «Entre sectores»); puntos de muestreo. |
| Programa de riego | Tabla «Tiempo y frecuencia por método» (algoritmo de la planilla: Tabulado, NDVI, IAF y FI), selector de criterio (planilla | MAD) y **fuente de los riegos** por sector (plataforma | histórico | ingresado); lámina, volumen, horas, riegos por semana, duración de cada riego y frecuencia por sector; ajuste manual del productor; capacidad del cabezal; exportación a Excel. |
| Balance | Gráfico tipo Anexo 3 (referencia, optimizado y ajustado), déficit acumulado, comparación de estrategias, resumen mensual, reparto por sector y recomendaciones. |
| Asistente de inicio | 5 pasos (ubicación, sectores, agua, clima y método de Kc) que reutilizan las vistas existentes; se ofrece al crear una finca, se reabre desde Inicio, se puede saltar y recuerda el avance. |
| Aviso semanal | Tarjeta en Inicio con el plan de la semana por sector, alerta del tranque bajo un nivel configurable, notificación del navegador (con permiso) y copiar/compartir por WhatsApp. El correo automático no está activado (ver «Aviso semanal por correo»). |
| Plan vs aplicado | «Anotar riego aplicado» en Programa (un clic o editable) crea el registro del cuaderno; tabla semanal con diferencia y acumulado, también en Demanda y en Comparar con histórico. |
| Ψ xilema | Mediciones de cámara de presión en el cuaderno, banda buscada editable por variedad y etapa (con fuentes), semáforo, gráfico y aviso junto a la estrategia vigente. No cambia cálculos. |
| Reporte de temporada | Página imprimible/PDF en Balance → Reportes con finca, sectores, oferta, demanda, plan vs aplicado, déficit, histórico y zonas. |
| Visita a terreno | Modo celular con mapa del sector, puntos de muestreo, «Ir al punto» y formulario rápido (brote, Ψ xilema, observación, foto < 500 KB) al cuaderno. |
| Pronóstico en el programa | Pronóstico de 7 días (Open‑Meteo) en Programa: ETo pronosticada vs promedio, lluvia y lluvia efectiva, aviso «viene lluvia de X mm el día Y: considera postergar o reducir el riego del Sector N» y «Ajustar plan con el pronóstico» (solo semana en curso y siguiente; el plan original queda guardado y se puede volver). |
| Comparar | En Balance: dos fincas tuyas o dos temporadas de una finca lado a lado (oferta, demanda total y por método, aplicado, déficit, NDVI medio, rendimiento, productividad del agua kg/m³), con diferencias en %, gráfico y una frase de lectura. |
| Visita sin señal | En Visita a terreno: «Descargar el sector para usar sin internet» guarda en el equipo los mosaicos del mapa (zoom 15 a 19, menos de 30 MB), la ficha y los puntos; funciona en modo avión con GPS, y lo anotado sin conexión se sube al volver internet sin pisar cambios ajenos. |
| Avisos push | Aviso «Esta semana» con la app cerrada (Firebase Cloud Messaging): permiso explícito, token en tu perfil y envío semanal por GitHub Actions. Preparado: requiere clave VAPID y un secreto (ver «Avisos push»). |
| Regador | Rol nuevo por sector: el dueño lo invita desde Compartir y marca en qué sectores puede anotar riegos, mediciones y visitas. Solo ve Inicio, Mapa, Programa y Cuaderno; no modifica nada más. Requiere republicar `firestore.rules` (ver «Rol regador»). |
| Histórico | Compara los riegos reales con la propuesta: déficit acumulado, reducción en mm y % y prueba t pareada. |
| Área foliar por variedad | En Sectores de riego y en Métodos y parámetros: se escribe el **largo de brote** (y, si se quiere, el **NDVI**) y entrega el área foliar del brote y de la planta, el **IAF** (área foliar ÷ marco de plantación) y el **Kc**, con las ecuaciones propias de Chardonnay, Malbec y Pinot Noir (Viñedos Emiliana Limarí). Esas ecuaciones también ajustan el Kc por IAF de los sectores de esas variedades (casilla para volver a Costanza). Se puede guardar el largo como medición del sector. |
| Descargar cartografía | En Mapa del campo (Satélite e índices, y Suelo · CEM): elige las capas de **CEM** y los **índices espectrales** de una fecha, el ámbito (campo o sector) y el formato: **GeoTIFF** (QGIS/ArcGIS, valores reales), **PNG** (lámina con leyenda, norte y escala), **KMZ** (Google Earth) o **CSV**. Varios archivos salen en un ZIP. |

---

## Probarla en tu computador

Necesitas internet (mapas, Sentinel‑2 y clima se cargan desde servicios externos).

```bash
cd crea-riego
python3 -m http.server 8080
# abre http://localhost:8080
```

En "Inicio" puedes **cargar el ejemplo del Limarí** (12 sectores, datos sintéticos) para recorrer todo.
En la carpeta `plantillas/` hay archivos de ejemplo con el formato de cada importador.

---

## Activar las cuentas (Firebase, gratis)

La página se publica en GitHub Pages (`https://igna1313.github.io/crea-riego/`). Las cuentas y la nube usan Firebase:

1. <https://console.firebase.google.com> → **Agregar proyecto** (`crea-riego`, sin Analytics).
2. **Authentication → Comenzar → Método de acceso**: activa **Google** y **Correo electrónico/contraseña**.
   En **Configuración → Dominios autorizados** agrega `igna1313.github.io`. En **Plantillas**, idioma español.
3. **Firestore Database → Crear base de datos** → modo producción → ubicación **southamerica-west1 (Santiago)**.
4. **Firestore → Reglas**: pega el contenido de `firestore.rules` y **Publicar**.
5. **⚙ Configuración del proyecto → Tus apps → Web (</>)** → registra «Water Budget» y copia `firebaseConfig` en `config.js`
   (esa configuración es pública por diseño; la seguridad está en las reglas).
6. Entra a la plataforma **antes que nadie** (quedas como usuario N° 1) → **Mi cuenta → Activar administración**.
7. Opcional: en Google Cloud → APIs y servicios → Credenciales, restringe la «Browser key» a `https://igna1313.github.io/*`.

Capacidad del plan gratuito (Spark): 1 GiB de datos, 50.000 lecturas y 20.000 escrituras de Firestore al día y 3.000 usuarios activos diarios en Authentication. Desde v2.32 el documento principal de la finca es liviano (centenares de KB) y lo pesado (mapas por píxel, series de temporadas anteriores, sondas, fotos y CEM) va en subcolecciones; una finca puede ocupar varios MB en total. El panel de administración muestra el uso estimado frente a estos límites. Si se supera, el plan Blaze cobra solo lo que exceda.

Para publicar las reglas automáticamente al cambiarlas: crea en GitHub el secreto `FIREBASE_SERVICE_ACCOUNT` (JSON de una cuenta de servicio con rol «Firebase Rules Admin») y la variable `FIREBASE_PROJECT`.

---

## Mantenimiento

- **Pruebas en cada cambio** (`.github/workflows/pruebas.yml`): motor de cálculo, sintaxis, versión y las reglas de seguridad en el emulador de Firebase (`test/reglas.test.mjs`).
- **Clima diario** (`clima.yml`): descarga las estaciones CEAZA-Met/INIA a `data/clima/`.
- **Nueva versión**: sube el número en `js/app.js` (`A.VERSION`), `sw.js` y `version.json`. Los usuarios ven el aviso «Hay una versión nueva» y la app instalada se actualiza sola.
- **App sin conexión**: se puede instalar en el celular (menú del navegador → «Agregar a la pantalla de inicio»). Abre sin internet con los datos guardados en el equipo; los cambios se suben al volver la conexión.
- **Errores**: se registran solos (en el equipo y, con cuenta, en la nube) y se revisan en **Administración**.

### Aviso semanal por correo (opcional, NO activado)

La tarjeta «Aviso semanal» de Inicio y las notificaciones del navegador funcionan sin servidor y sin costo. El **envío automático por correo no está implementado**, porque necesita código que corra en un servidor (Cloud Functions o una extensión), y eso exige el plan Blaze de Firebase (pago por uso). Cuando se quiera activar, el camino más corto es la extensión oficial **Trigger Email from Firestore** (`firebase/firestore-send-email`):

1. Pasar el proyecto de Firebase al plan Blaze (la extensión y Cloud Functions no funcionan en Spark). Poner un tope de gasto en Google Cloud → Facturación → Presupuestos y alertas.
2. Instalar la extensión: `firebase ext:install firebase/firestore-send-email` (o desde la consola → Extensions). Elegir una colección, por ejemplo `correos`, y configurar un servidor SMTP (SendGrid, Mailgun, el SMTP de Google Workspace, etc.) con su URI en el secreto de la extensión.
3. Agregar a `firestore.rules` una regla que permita a cada usuario crear en `correos` solo documentos con `to` igual a su propio correo verificado (y nada más), para que un usuario no pueda enviar correo a terceros.
4. Crear una función programada (Cloud Scheduler, una vez por semana) que, por cada finca con el aviso activado, calcule el mismo resumen de `js/aviso.js` (`Aviso.resumen` y `Aviso.texto` son funciones puras que corren en Node) y escriba un documento `{ to, message: { subject, text } }` en `correos`. La extensión lo envía.
5. Agregar en la tarjeta una casilla «Recibir también por correo» que guarde la preferencia en la finca (`P.aviso.correo`).

Mientras eso no se haga, el botón **Copiar resumen / Compartir (WhatsApp)** de la tarjeta sirve para mandar el aviso a quien corresponda.

---

## Seguridad, privacidad y respaldo (v2.28)

Todo esto es opcional y no cambia el funcionamiento si no lo activas. Estos son los pasos que haces tú en las consolas.

### App Check (reCAPTCHA) — S2
1. [google.com/recaptcha/admin](https://www.google.com/recaptcha/admin) → crear sitio **reCAPTCHA v3**, dominios `crea-riego.web.app`, `crea-riego.firebaseapp.com`, `igna1313.github.io` y `localhost`. Copia la **clave del sitio** y la **clave secreta**.
2. Consola de Firebase → **App Check** → pestaña *Apps* → tu app web → **reCAPTCHA v3** → pega la clave secreta.
3. Pega la clave del sitio en `config.js`: `appCheckSiteKey: "6Lc..."` (con `appCheckProveedor: "enterprise"` si usas reCAPTCHA Enterprise). Con `null` no se activa nada.
4. Pruebas: `appCheckDebug: true` (o `?appcheck-debug=1` en la dirección) imprime un token en la consola del navegador; regístralo en App Check → *Administrar tokens de depuración*.
5. Espera unos días y mira las **métricas** de App Check (Firestore y Authentication). Cuando casi todo sea «verificado», pulsa **Aplicar** en Firestore y en Authentication.

### Firebase Hosting con cabeceras de seguridad — S3
`firebase.json` define el sitio (CSP completa con `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS; `sw.js` y `version.json` sin caché). GitHub Pages sigue funcionando igual (no se apaga).
1. Consola de Google Cloud → IAM → Cuentas de servicio → crear una con el rol **Firebase Hosting Admin** → Claves → crear clave JSON.
2. GitHub → Settings → Secrets and variables → Actions: secreto `FIREBASE_SERVICE_ACCOUNT` (todo el JSON) y variable `FIREBASE_PROJECT` = `crea-riego`.
3. El workflow `hosting.yml` publica en cada cambio a `main` (o a mano desde *Actions*). El dominio `crea-riego.web.app` ya está autorizado en Authentication. Si no existen el secreto y la variable, se salta.

### Verificación en dos pasos (TOTP) — S4: NO implementada
Según la documentación oficial, TOTP exige **pasar el proyecto a «Firebase Authentication with Identity Platform»** y funciona **solo con el SDK web modular ≥ 9.19.1** (esta aplicación usa el SDK «compat» sin empaquetador). La mejora de Identity Platform se hace con una cuenta de facturación de Google Cloud; sus precios publicados indican gratis hasta 50 000 usuarios activos al mes y cobro solo por SMS (TOTP no usa SMS), pero no se pudo comprobar que la mejora sea posible sin tarjeta en el plan Spark ni probar el flujo contra un proyecto real, así que no se implementó. Mientras tanto: activa la verificación en dos pasos en la cuenta de Google de los administradores (entran con Google) y usa contraseñas largas.

### Respaldo semanal cifrado — S5
`respaldo.yml` (domingos 06:23 UTC) exporta perfiles y fincas con una cuenta de servicio, los cifra con AES-256-GCM y los sube a un **repositorio privado**, dejando solo los últimos 12.
1. Crea un repositorio **privado** vacío (p. ej. `tu-usuario/crea-riego-respaldos`) y un token (Settings → Developer settings → fine-grained, permiso *Contents: Read and write* solo en ese repositorio).
2. Cuenta de servicio con rol **Cloud Datastore Viewer** (puede ser la misma de arriba más ese rol) y su clave JSON.
3. Secretos: `FIREBASE_SERVICE_ACCOUNT`, `RESPALDO_CLAVE` (frase de 12+ caracteres; **guárdala fuera de GitHub: sin ella no se puede restaurar**), `RESPALDO_REPO` (`usuario/repositorio`), `RESPALDO_TOKEN`; variable `FIREBASE_PROJECT`. Sin ellos se salta.
4. **Restaurar** (en tu computador, con Node 18+; `npm i firebase-admin` solo para restaurar a la nube):
   - Listar: `RESPALDO_CLAVE=... node scripts/restaurar.js respaldo_AAAA-MM-DD.enc --listar`
   - Sacar una finca para «Importar respaldo» en la app: `... --finca ID > finca.json`
   - Descifrar todo: `... --json > respaldo.json`
   - Volver a Firestore: `GOOGLE_APPLICATION_CREDENTIALS=cuenta.json RESPALDO_CLAVE=... node scripts/restaurar.js archivo.enc --a-firestore crea-riego [--finca ID] [--perfiles]`
En **Mi cuenta** la app recuerda «Descarga tu respaldo» si pasaron más de 30 días desde el último que descargaste en ese navegador.

### Privacidad (Ley 21.719) — S6
`privacidad.html` y `terminos.html` son **borradores**: completa los datos entre corchetes y hazlos revisar. Al crear una cuenta (o al primer ingreso con Google, o si cambia `TERMINOS_VERSION` en `js/auth.js`) hay que aceptarlos; la versión y fecha quedan en el perfil. En Mi cuenta: **Descargar mis datos** y **Borrar mi cuenta** (pide contraseña o Google, borra tus fincas, tu perfil y tu cuenta de ingreso). Requiere **republicar `firestore.rules`**.

### Pruebas de navegador — S8
`e2e.yml` corre `node test/e2e_ci.js` (todas las vistas con la finca de ejemplo, inventario de controles en `test/inventario_base.json`, privacidad y cuenta) y, como opcional, los recorridos que usan red externa.

## Estructura

```
index.html          interfaz
config.js           configuración de Firebase
css/style.css       diseño (paleta clara: menta, celeste agua, amarillo sol)
js/engine.js        motor de cálculo puro (todas las fórmulas, sin dependencias)
js/state.js         estructura de datos del proyecto y ejemplo del Limarí
js/charts.js        gráficos SVG propios
js/io.js            lectura de CSV/Excel y exportación
js/geo.js           mapa, polígonos, Sentinel‑2, GeoTIFF, proyecciones
js/auth.js          cuentas, fincas compartidas, versión, bitácora en la nube, errores, administración
js/app.js           núcleo de la app (sesión, guardado, solo lectura, conflictos, versión)
js/vistas*.js       pantallas
js/cem.js           suelo: capas de CEM, grilla 10 m, silueta, zonas de manejo
js/registro.js      bitácora automática y cuaderno de campo
js/cuenta.js        mi cuenta, seguridad, invitaciones y compartir
js/admin.js         administración de la plataforma
firestore.rules     reglas de seguridad (quién puede leer y escribir qué)
sw.js, manifest     app instalable y sin conexión
test/               pruebas del motor, de versión y de las reglas
plantillas/         archivos de ejemplo para importar
```

El motor (`engine.js`) se puede usar desde Node o portar a Python tal cual: cada función corresponde a una ecuación del proyecto.

---

## Modelo de cálculo (alineado con la planilla TESIS_EXCEL)

- **Oferta (modo "desmarque y turnos")**: Q (m³/h) = acciones × l/s por acción × desmarque × eficiencia de conducción × 3,6; volumen del mes = Q × horas de turno × turnos del mes. Acciones, desmarque, horas y turnos se pueden cambiar por mes con botones + / −.
- **Tiempo térmico**: promedio simple (planilla), promedio modificado, seno simple (Baskerville y Emin) o triángulo simple; Tb y Tsup editables. Etapas por GDD acumulados desde el 1 de agosto: brotación 80, floración 350, cuaje 450, envero 850, madurez 1200.
- **Kc tabulado**: curva del Anexo 2 vs GDD desde brotación, o valor por etapa (0,15 · 0,3 · 0,6 · 0,8 · 1,0 · 0,85).
- **Ec. 5** Kc = 0,54·IAF + 0,16 (Munitz) · **Ec. 6** Kc = 1,048·NDVI − 0,080 (Al‑Bakri).
- **Balance de suelo**: umbral = (CC − PMP)/100 · Da · profundidad · MAD; se riega al agotar el umbral. Frecuencia y tiempo por etapa y por semana.
- **Datos de la planilla**: botón "Importar mi planilla (TESIS_EXCEL .xlsx)": se lee tu archivo en el navegador (nada se sube) y arma los sectores, el clima, el NDVI y la oferta. Los datos reales del predio ya no están en el repositorio; la validación del motor (Ayuda) y `test/planilla*.test.js` usan tu planilla (variable `PLANILLA_XLSX` o `test/datos/local/TESIS_EXCEL.xlsx`; sin archivo, se omiten).

## Pendientes por confirmar

- **Turnos por mes**: la planilla da 10 h por turno pero no cuántos turnos hay al mes. Hoy se supone un turno diario.
- **IAF**: en la planilla AF = 17,184·(LBP × N° brotes) − 325,03, lo que da IAF ≈ 4 y Kc ≈ 2,4 en envero. La plataforma aplica Costanza por brote y multiplica por brotes por planta (14 por defecto). Hay que confirmar el número de brotes.
- **Tranque**: volumen máximo e inicial (área 1.500 m² según la planilla).
- **FI por etapa**: los valores de la planilla son iguales al Kc tabulado (provisorios).
- **API de Agromet INIA**: requiere API key y un servidor con IP fija (carpeta `servidor/`, en pausa).

## Ideas para abrirla al mundo

- Conector directo a WeatherLink v2, CEAZA‑Met o Agromet y a la API de DropControl (requiere una pequeña función en la nube para guardar las claves).
- Otros cultivos (paltos, cítricos, nogales) con su tabla de Kc y reglas de riego deficitario.
- Pronóstico de 16 días aplicado al programa de la semana siguiente y alertas por correo o WhatsApp.
- Versión en inglés y portugués; unidades configurables.


---

## Fincas grandes, almacenamiento y carga (v2.32)

### Finca en piezas (C1)
El documento principal `fincas/{id}` (sectores, programa, registros, series de la temporada actual) se mantiene liviano. Lo pesado se guarda en subcolecciones `fincas/{id}/(mapas|series|sondas|fotos|cem)/{pieza.hash.n}`: cada pieza se comprime (gzip + base64) y se parte en documentos de menos de 900 KB, y solo se descarga cuando la vista lo necesita (p. ej. Cuaderno y visita cargan fotos; Satélite carga mapas; Inicio, Agua o Programa no cargan nada). Las fincas existentes se migran solas al guardar, sin pérdida. Una pieza sin cambios no se vuelve a escribir. El control de versión `rev` y el aviso de conflicto siguen igual. El modo local (IndexedDB) guarda lo mismo. Tope de fotos: 100.
**Reglas:** hay que republicar `firestore.rules` (Firebase → Firestore → Reglas). Mientras sigan las reglas antiguas la app guarda y lee en el formato anterior (todo en las partes del documento principal) sin mostrar errores, y reintenta pasarse a piezas a los 10 minutos cuando las reglas lo permitan.

### Fotos en Firebase Storage (C2, preparado y APAGADO)
Requiere plan Blaze. Para activarlo: crear el bucket, `firebase deploy --only storage` (usa `storage.rules`: solo miembros de la finca leen y escriben `fincas/{id}/fotos/*`) y poner `storage: true` en `window.CREA_CONFIG` de `config.js`. Con `storage` apagado (por defecto) las fotos van en la subcolección `fotos` como en C1; si Storage falla, vuelve a ese camino.

### Índices en la nube (C3, preparado)
`.github/workflows/indices.yml` corre todos los días (07:37 UTC) `scripts/precalcular.js`, que ejecuta en Node el mismo código del navegador (`js/geo.js`, `js/engine.js`, `js/auto.js`: máscara SCL dilatada, margen interior de 5 m, offset BOA) para las fincas con «Calcular en la nube (precalcular)» activado en Satélite, y guarda los resultados en `fincas/{id}/precalculo`. Al abrir la finca la app los incorpora sin repetir el cálculo y los borra. Para activarlo: secreto `FIREBASE_SERVICE_ACCOUNT` (cuenta de servicio con rol «Cloud Datastore User»), variable `FIREBASE_PROJECT` y republicar las reglas. Sin ellos el trabajo se salta solo. `test/precalcular.test.js` compara Node contra el navegador con una escena real.

### Carga más rápida (C4)
`node scripts/build.mjs` genera `dist/` (JS y CSS minificados con esbuild, un solo paquete de la aplicación, módulos de administración e histórico cargados al entrar a esas vistas, `sw.js` con el precaché correcto). `.github/workflows/pages.yml` publica `dist/` pero solo si se define la variable de repositorio `PAGES_DIST=1` y en Settings → Pages la fuente es «GitHub Actions»; si no, Pages sigue publicando el repositorio tal cual.

### Indicador de uso (C5)
En Administración, tarjeta «Uso de Firebase»: lecturas y escrituras estimadas por día (contador del navegador, agregado diario en `plataforma/uso/dias/{día}`), espacio por finca, usuarios activos y barras frente al plan Spark (50 000 lecturas, 20 000 escrituras, 1 GiB) con aviso al 80 %. Son estimaciones; la cifra oficial está en la consola de Firebase.

## Visita a terreno sin señal (v2.28)

- **Proveedor de mosaicos**: por defecto Esri World Imagery (el mismo mapa base de la app) con su atribución en pantalla. Los términos de Esri solo permiten llevar mosaicos sin conexión en volúmenes pequeños y para uso propio (no «cosechar» mapas): por eso la descarga es **por sector, la inicia el usuario y tiene tope de 30 MB** (si no cabe, baja el zoom máximo). Si prefieres otro proveedor, o Esri te exige otra condición, define `mosaicosOffline` en `config.js` (`{ url, atribucion, zmin, zmax, maxMB }`; el tope nunca pasa de 30 MB) y agrega su dominio a `img-src` y `connect-src` de `index.html`.
- Los mosaicos viven en el Cache Storage (`mosaicos-crea`) y el service worker los sirve primero; el paquete del sector (ficha, polígono, puntos) queda en la misma caché.
- **Cola sin conexión**: lo anotado sin señal se guarda en el equipo y queda marcado como «pendiente». Al volver la conexión (o al abrir de nuevo la app) se sube; si otra persona guardó mientras tanto, los registros del cuaderno anotados sin señal se agregan a la versión de la nube. Si la app se abre sin internet, entra con la cuenta que ya había iniciado sesión en ese equipo.


---

## Avisos push (v2.28)

Avisan el resumen «Esta semana» de cada finca suscrita **aunque la app esté cerrada**. Piezas: `js/push.js` (permiso, token, suscripción por finca), `sw.js` (muestra la notificación), `scripts/avisos.js` + `.github/workflows/avisos.yml` (cada lunes 11:37 UTC calcula el resumen con el mismo motor y lo envía por FCM HTTP v1).

Pasos (una sola vez, los hace quien administra el proyecto):

1. **Clave VAPID**: consola de Firebase → ⚙ Configuración del proyecto → **Cloud Messaging** → *Certificados push web* → **Generar par de claves**. Copia la clave pública en `config.js` → `vapidKey: "…"`. Mientras sea `null`, el botón «Activar avisos con la app cerrada» (Inicio) explica este paso.
2. **Reglas**: el perfil `usuarios/{uid}` ahora admite el campo `push` (token y fincas). Publica `firestore.rules` (se publican solas si existe el secreto `FIREBASE_SERVICE_ACCOUNT`; ver «Activar las cuentas»).
3. **Envío semanal**: crea el secreto de GitHub `FIREBASE_SERVICE_ACCOUNT` (JSON de una cuenta de servicio con los roles «Cloud Datastore Viewer» y «Firebase Cloud Messaging Admin»; puede ser el mismo JSON de las reglas si le agregas esos roles). Sin el secreto el workflow se salta sin error. Prueba con *Actions → Avisos semanales (push) → Run workflow* con `seco = 1` (calcula y muestra sin enviar).
4. Cada usuario entra a Inicio → **Avisos con la app cerrada** → Activar (el navegador pide permiso). En iPhone, primero instala la app en la pantalla de inicio.

## Rol regador (v2.30)

Un regador no edita la finca: sus anotaciones (riego, medición, visita) viajan como documentos aparte en `fincas/{id}/anotaciones/{n}`, que las reglas solo dejan **crear** si el sector está asignado a esa persona (`miembrosSectores` en la finca) y el contenido tiene el formato esperado; no puede modificarlas ni borrarlas. Sin internet quedan en una cola de su equipo y se suben solas. Cuando el dueño o un editor abre la finca, esas anotaciones se incorporan al Cuaderno y se limpian de la subcolección. Fotos y cambios de plan no están disponibles para el regador.

Pasos: (1) **publicar `firestore.rules`** (se publican solas si existe el secreto `FIREBASE_SERVICE_ACCOUNT`); (2) Mi cuenta y fincas → Compartir → invitar con permiso «Regador»; (3) cuando la persona acepte, botón **Sectores…** para asignarle los sectores. Pruebas: `test/reglas.test.mjs` (emulador) y `test/e2e_v230_regador.js` (navegador).
