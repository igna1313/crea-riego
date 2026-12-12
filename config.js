/*
 * CREA RIEGO · Configuración
 * ------------------------------------------------------------------
 * Para activar el ingreso con cuenta Google o correo y guardar los datos
 * en la nube, crea un proyecto gratuito en https://console.firebase.google.com,
 * agrega una "App web" y pega aquí su configuración (ver README.md).
 *
 * Si lo dejas en null, la plataforma funciona en "modo local":
 * los datos se guardan solo en el navegador de este computador.
 */
window.CREA_CONFIG = {
  firebase: {
    apiKey: "AIzaSyD_wfVw3HXBzOJQHgKaQ-0pDtmyhPvpUQ4",
    authDomain: "crea-riego.firebaseapp.com",
    projectId: "crea-riego",
    storageBucket: "crea-riego.firebasestorage.app",
    messagingSenderId: "1037746946196",
    appId: "1:1037746946196:web:ce8e17b514e0729d7b3481"
  },
  /* Opcional (F7 · Visita a terreno sin señal): proveedor de mosaicos para descargar el sector. null = Esri World Imagery (el mapa base de la app).
     Ejemplo: { url: "https://mi-servidor/{z}/{y}/{x}.jpg", atribucion: "© Mi proveedor", zmin: 15, zmax: 19, maxMB: 30 } */
  mosaicosOffline: null,
  /* Opcional (F6 · avisos push con la app cerrada): clave pública VAPID de Firebase (Consola → Configuración del proyecto → Cloud Messaging → Certificados push web).
     null = los avisos push quedan desactivados y el botón explica el paso. */
  vapidKey: null,
  /* App Check (opcional): pega aquí la clave de sitio de reCAPTCHA (ver README → «Seguridad»). Con null no se activa. */
  appCheckSiteKey: null,        // p. ej. "6Lc..."
  appCheckProveedor: "v3",      // "v3" (reCAPTCHA v3) o "enterprise" (reCAPTCHA Enterprise)
  appCheckDebug: false          // true: modo de depuración (el token aparece en la consola del navegador)
  /* Ejemplo:
  firebase: {
    apiKey: "AIza...",
    authDomain: "crea-riego.firebaseapp.com",
    projectId: "crea-riego",
    storageBucket: "crea-riego.appspot.com",
    messagingSenderId: "1234567890",
    appId: "1:1234567890:web:abcdef"
  }
  */
};
