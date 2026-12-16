#!/usr/bin/env python3
"""
Water Budget · conector con la API oficial de la Red Agrometeorológica INIA (todo Chile).

Corre SOLO en el servidor autorizado por INIA (IP fija), nunca en GitHub ni en el navegador.
La clave se lee de la variable de entorno INIA_API_KEY (archivo privado ~/.config/crea-riego/inia.env)
y jamás se escribe en los datos publicados ni en el registro.

Uso:
  python3 scripts/actualizar_inia.py --probar   # diagnóstico: ¿la IP y la clave son aceptadas?
  python3 scripts/actualizar_inia.py            # descarga diaria → data/clima/inia/

Salida (mismo formato que CEAZA, para que la página la lea igual):
  data/clima/inia/estaciones.json
  data/clima/inia/<codigo>.json   columnas fecha, tmin, tmax, tmed, hr, rs, u2, pp, eto

ESTADO: la descarga se completa cuando INIA entregue la documentación de su API junto con la
clave (nombres de rutas y variables). Hasta entonces el modo normal no descarga nada y termina
sin error; el modo --probar ya sirve para verificar que INIA aceptó la IP del servidor.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

UA = "CREA-RIEGO/1.0 (plataforma de riego, github.com/igna1313/crea-riego)"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SALIDA = os.path.join(RAIZ, "data", "clima", "inia")


def config():
    clave = (os.environ.get("INIA_API_KEY") or "").strip()
    url = (os.environ.get("INIA_API_URL") or "https://agromet.inia.cl/api/v4/").strip()
    if not url.startswith("https://"):
        sys.exit("INIA_API_URL debe comenzar con https://")
    return clave, url if url.endswith("/") else url + "/"


def ocultar(texto, clave):
    return texto.replace(clave, "«clave»") if clave else texto


def pedir(url, cabeceras=None, timeout=60):
    req = urllib.request.Request(url, headers=dict({"User-Agent": UA, "Accept": "application/json"}, **(cabeceras or {})))
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(4000).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read(2000).decode("utf-8", errors="replace")
    except Exception as e:  # noqa: BLE001
        return None, f"{type(e).__name__}: {e}"


def probar(clave, base):
    """Prueba las formas habituales de enviar la clave y muestra qué responde INIA."""
    print(f"API: {base}")
    pruebas = [("sin clave", base, None)]
    if clave:
        pruebas += [
            ("cabecera Authorization: Bearer", base, {"Authorization": "Bearer " + clave}),
            ("cabecera Authorization: Token", base, {"Authorization": "Token " + clave}),
            ("cabecera X-API-Key", base, {"X-API-Key": clave}),
            ("parámetro ?key=", base + "?" + urllib.parse.urlencode({"key": clave}), None),
            ("parámetro ?token=", base + "?" + urllib.parse.urlencode({"token": clave}), None),
            ("parámetro ?api_key=", base + "?" + urllib.parse.urlencode({"api_key": clave}), None),
        ]
    for nombre, url, cab in pruebas:
        estado, cuerpo = pedir(url, cab)
        resumen = " ".join(ocultar(cuerpo, clave).split())[:300]
        print(f"- {nombre:<32} → {estado}  {resumen}")
    print("\n403 en todas = INIA aún no autoriza la IP de este servidor.")
    print("Copia este resultado y envíaselo a Claude para terminar el conector.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--probar", action="store_true", help="solo diagnosticar la conexión")
    a = ap.parse_args()
    clave, base = config()
    if a.probar:
        probar(clave, base)
        return
    if not clave:
        print("Sin clave INIA: no se descarga nada.")
        return
    os.makedirs(SALIDA, exist_ok=True)
    print("Conector INIA pendiente: se completa con la documentación de la API que entrega INIA junto con la clave.")


if __name__ == "__main__":
    main()
