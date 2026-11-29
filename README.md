# CREA RIEGO

Plataforma web de soporte para la gestión del riego en viñedos bajo escasez hídrica estructural (Valle del Limarí).
Desarrollada a partir del proyecto de AFE de Ignacio Palominos Figueroa (Magíster en Ciencias Agropecuarias, Universidad de Chile, 2026).

Cruza la **oferta hídrica** (acciones de agua, prorrata o desmarque, eficiencia de conducción, pozo y tranque) con la **demanda** de cada sector (ETo FAO‑56 × Kc por tabla/GDD, IAF, NDVI o factor de irrigación de sondas, con RDC o RDS) y entrega **tiempos y frecuencias de riego semanales**, el balance de la temporada y recomendaciones.

---

## Qué incluye

| Módulo | Qué hace |
|---|---|
| Ingreso | Cuenta Google o correo y contraseña (Firebase). Sin configurar, funciona en "modo local". |
| Mapa y polígonos | Imagen satelital (Esri), búsqueda de lugares o coordenadas, dibujo y edición de sectores (como Auravant), importar/exportar KML y GeoJSON. Área calculada automáticamente. |
| Sectores | Variedad, marco de plantación, goteros, método de Kc, prioridad, mediciones de largo de brote → IAF → Kc, Kc mensual propio, FI manual. |
| Satélite NDVI | Búsqueda de imágenes Sentinel‑2 L2A (Earth Search de AWS o Microsoft Planetary Computer), lectura de bandas B04/B08 a 10 m con máscara de nubes SCL, NDVI por píxel, **k‑medias por sector con k elegido por Silhouette**, y NDVI de entrada = media del **cluster de mayor superficie**. También importa GeoTIFF (dron, Copernicus Browser, Auravant) o CSV. |
| Suelo CEM y zonas | Importa puntos de CEM (lat/lon o UTM), media por sector, zonas de manejo automáticas entre sectores (variedad + suelo + vigor; si falta algo, usa lo disponible) y mapa de zonas por píxel (NDVI × CEM). |
| Clima y ETo | Estación virtual Open‑Meteo (3 temporadas + pronóstico de 16 días) o importación de tu estación (Davis/WeatherLink, CEAZA‑Met, Agromet, DMC; diario u horario). ETo Penman‑Monteith si falta, grados‑día, lluvias atípicas. |
| Sondas | Importa históricos CSV/Excel (DropControl, etc.), calcula el consumo diario fuera de riegos, sugiere NLL, CCS y PR, y obtiene FI mensual = ETc sonda / ETo. |
| Agua disponible | Acciones, l/s por acción y prorrata mensual, o desmarque en m³/acción con distribución mensual; días de turno, arriendos/compras, pozo (horas, límite, costo energético) y tranque con evaporación (Valiantzas, 2006). |
| Demanda y Kc | Estrategia (100%, RDC por variedad, RDS, personalizada), fenología, tabla Kc‑GDD editable, coeficientes de las ecuaciones, eficiencias Ea, CU, Es, lluvia efectiva. |
| Programa de riego | Lámina, volumen, horas, riegos por semana, duración de cada riego y frecuencia por sector; ajuste manual del productor; capacidad del cabezal; exportación a Excel. |
| Balance | Gráfico tipo Anexo 3 (referencia, optimizado y ajustado), déficit acumulado, comparación de estrategias, resumen mensual, reparto por sector y recomendaciones. |
| Histórico | Compara los riegos reales con la propuesta: déficit acumulado, reducción en mm y % y prueba t pareada. |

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

## Publicarla en internet con login de Google o correo (gratis)

1. Entra a <https://console.firebase.google.com> → **Agregar proyecto** (por ejemplo `crea-riego`). Analytics es opcional.
2. **Authentication → Comenzar → Sign-in method**: activa **Google** y **Correo electrónico/contraseña**.
3. **Firestore Database → Crear base de datos** (modo producción, región `southamerica-east1` o la más cercana).
4. En **Firestore → Reglas**, pega el contenido de `firestore.rules` y publica.
5. **Configuración del proyecto (⚙) → Tus apps → Web (</>)**: registra la app y copia el objeto `firebaseConfig` en `config.js`:

   ```js
   window.CREA_CONFIG = {
     firebase: { apiKey: "…", authDomain: "crea-riego.firebaseapp.com", projectId: "crea-riego", storageBucket: "…", messagingSenderId: "…", appId: "…" }
   };
   ```
6. Publica con Firebase Hosting:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add          # elige tu proyecto
   firebase deploy --only hosting,firestore:rules
   ```
   Quedará en `https://crea-riego.web.app`.

   Alternativa: arrastra la carpeta a <https://app.netlify.com/drop> y luego agrega ese dominio en **Authentication → Settings → Authorized domains**.

Cada usuario ve solo sus fincas (las reglas de Firestore lo garantizan). Los datos también quedan en una copia local del navegador.

---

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
js/auth.js          ingreso (Firebase) y guardado (nube + IndexedDB)
js/app.js           núcleo de la app
js/vistas*.js       pantallas
test/               pruebas del motor (node test/engine.test.js)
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
- **Datos de la planilla**: botón "Cargar datos de mi planilla" (13 sectores, clima 2022–2025, NDVI, oferta).

## Pendientes por confirmar

- **Turnos por mes**: la planilla da 10 h por turno pero no cuántos turnos hay al mes. Hoy se supone un turno diario.
- **IAF**: en la planilla AF = 17,184·(LBP × N° brotes) − 325,03, lo que da IAF ≈ 4 y Kc ≈ 2,4 en envero. La plataforma aplica Costanza por brote y multiplica por brotes por planta (14 por defecto). Hay que confirmar el número de brotes.
- **Tranque**: volumen máximo e inicial (área 1.500 m² según la planilla).
- **FI por etapa**: los valores de la planilla son iguales al Kc tabulado (provisorios).
- **API de Agromet INIA**: requiere API key (formulario de INIA).

## Ideas para abrirla al mundo

- Conector directo a WeatherLink v2, CEAZA‑Met o Agromet y a la API de DropControl (requiere una pequeña función en la nube para guardar las claves).
- Otros cultivos (paltos, cítricos, nogales) con su tabla de Kc y reglas de riego deficitario.
- Pronóstico de 16 días aplicado al programa de la semana siguiente y alertas por correo o WhatsApp.
- Varias personas por finca (dueño, administrador, regador) con permisos distintos.
- Versión en inglés y portugués; unidades configurables.
- Instalación como app en el celular (PWA) y modo sin conexión en terreno.
