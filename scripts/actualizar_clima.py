#!/usr/bin/env python3
"""
CREA RIEGO · Descarga diaria de estaciones meteorológicas de CEAZA-Met
(regiones de Atacama, Coquimbo y algunas del sur).

Fuente: servicio web público de CEAZA-Met (www.ceazamet.cl), que publica las
estaciones de la Región de Coquimbo, incluidas las de la red INIA
(Agrometeorología). No requiere clave.

Genera, dentro de la carpeta del sitio:
  data/clima/estaciones.json   índice de estaciones (nombre, coordenadas, fechas)
  data/clima/<codigo>.json     datos diarios: tmin, tmax, tmed, hr, rs, u2, pp, eto

Uso:  python3 scripts/actualizar_clima.py [--desde 2021-08-01] [--provincias 043]
Lo ejecuta una vez al día la tarea de GitHub Actions (.github/workflows/clima.yml).
Solo usa la biblioteca estándar de Python.
"""
import argparse
import datetime as dt
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

WS = "https://www.ceazamet.cl/ws/pop_ws.php"
UA = "CREA-RIEGO/1.0 (plataforma de riego, github.com/igna1313/crea-riego)"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SALIDA = os.path.join(RAIZ, "data", "clima")
COLUMNAS = ["fecha", "tmin", "tmax", "tmed", "hr", "rs", "u2", "pp", "eto"]

# Nombre del tipo de sensor en CEAZA-Met → variable de la plataforma
SENSORES = {
    "Temperatura del Aire": "ta",
    "Humedad Relativa": "hr",
    "Velocidad de Viento": "vv",
    "Radiación Solar": "rs",
    "Precipitación": "pp",
    "Evapotranspiración": "eto",
}


def pedir(params, intentos=3):
    q = dict(params, user="crea-riego")
    url = WS + "?" + urllib.parse.urlencode(q)
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                txt = r.read().decode("utf-8", errors="replace")
            time.sleep(0.6)  # ser amables con el servidor
            return txt
        except Exception as e:  # noqa: BLE001
            if i == intentos - 1:
                raise
            time.sleep(5 * (i + 1))
    return ""


def tabla(txt):
    """CSV de CEAZA: líneas de comentario '#', la última con los nombres de columna."""
    cab, filas = None, []
    for ln in txt.splitlines():
        if ln.startswith("#"):
            if "," in ln:
                cab = [c.strip() for c in ln[1:].split(",") if c.strip()]
            continue
        if not ln.strip() or cab is None:
            continue
        partes = ln.split(",")
        filas.append(dict(zip(cab, partes)))
    return filas


def num(x):
    try:
        v = float(x)
        return None if math.isnan(v) else v
    except (TypeError, ValueError):
        return None


def u2_desde(uz, z):
    if uz is None:
        return None
    z = z or 2.0
    if abs(z - 2.0) < 0.05:
        return uz
    return uz * 4.87 / math.log(67.8 * z - 5.42)


def estaciones(provincias):
    txt = pedir({"fn": "GetListaEstaciones", "p_cod": "ceazamet", "c0": "e_cod", "c1": "e_nombre", "c2": "e_lat",
                 "c3": "e_lon", "c4": "e_altitud", "c5": "e_primera_lectura", "c6": "e_ultima_lectura", "c7": "e_cod_provincia"})
    out = []
    hace2 = (dt.date.today() - dt.timedelta(days=730)).isoformat()
    for f in tabla(txt):
        if provincias and f.get("e_cod_provincia") not in provincias:
            continue
        if (f.get("e_ultima_lectura") or "")[:10] < hace2:
            continue  # estación inactiva
        out.append({"cod": f["e_cod"], "nombre": f["e_nombre"].strip(), "lat": num(f["e_lat"]), "lon": num(f["e_lon"]),
                    "alt": num(f["e_altitud"]), "primera": (f.get("e_primera_lectura") or "")[:10], "red": "CEAZA-Met"})
    return out


def sensores(cod):
    txt = pedir({"fn": "GetListaSensores", "p_cod": "ceazamet", "e_cod": cod, "c0": "tf_nombre", "c1": "s_cod", "c2": "s_altura", "c3": "um_notacion"})
    elegidos = {}
    for f in tabla(txt):
        var = SENSORES.get(f.get("tf_nombre", "").strip())
        if not var:
            continue
        alt = num(f.get("s_altura"))
        # si hay varios sensores del mismo tipo, preferir el más cercano a 2 m
        prev = elegidos.get(var)
        if prev is None or abs((alt or 2) - 2) < abs((prev["altura"] or 2) - 2):
            elegidos[var] = {"s_cod": f["s_cod"], "altura": alt, "unidad": f.get("um_notacion", "")}
    return elegidos


def serie(s_cod, desde, hasta):
    # El formato CSV entrega solo 24 filas por consulta; el JSON trae el período completo.
    txt = pedir({"fn": "GetSerieSensor", "interv": "dia", "valor_nan": "nan", "tipo_resp": "json", "s_cod": s_cod, "fecha_inicio": desde, "fecha_fin": hasta})
    try:
        d = json.loads(txt)
    except ValueError:
        return {}
    return {f["fecha"][:10]: f for f in (d.get("serie") or []) if f.get("fecha")}


def actualizar_estacion(est, desde_global, hasta):
    ruta = os.path.join(SALIDA, est["cod"] + ".json")
    previo = {}
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as fh:
            viejo = json.load(fh)
        for fila in viejo.get("dias", []):
            previo[fila[0]] = fila
    # incremental: volver 5 días atrás para recoger datos corregidos
    if previo:
        desde = (dt.date.fromisoformat(max(previo)) - dt.timedelta(days=5)).isoformat()
    else:
        desde = max(desde_global, est.get("primera") or desde_global)
    if desde > hasta:
        return previo, ruta
    sens = sensores(est["cod"])
    if "ta" not in sens and "eto" not in sens:
        return None, ruta
    datos = {var: serie(s["s_cod"], desde, hasta) for var, s in sens.items()}
    fechas = sorted(set().union(*[set(d.keys()) for d in datos.values()])) if datos else []
    for f in fechas:
        if f < desde or f > hasta:
            continue
        g = lambda var, campo: num(datos.get(var, {}).get(f, {}).get(campo))  # noqa: E731
        pc = lambda var: num(datos.get(var, {}).get(f, {}).get("data_pc")) or 0  # noqa: E731
        tmin, tmed, tmax = g("ta", "min"), g("ta", "prom"), g("ta", "max")
        if pc("ta") < 70:  # día con pocos datos: no confiable
            tmin = tmed = tmax = None
        rs = g("rs", "prom")
        rs = round(rs * 0.0864, 2) if rs is not None and pc("rs") >= 70 else None  # W/m² medio → MJ/m²·día
        hr = g("hr", "prom") if pc("hr") >= 70 else None
        vv = g("vv", "prom") if pc("vv") >= 70 else None
        u2 = u2_desde(vv, (sens.get("vv") or {}).get("altura"))
        pp = g("pp", "max")
        eto = g("eto", "max")
        fila = [f, tmin, tmax, tmed, hr, rs, u2, pp, eto]
        fila = [fila[0]] + [None if v is None else round(v, 2) for v in fila[1:]]
        if any(v is not None for v in fila[1:]):
            previo[f] = fila
    return previo, ruta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", default="2021-08-01")
    ap.add_argument("--provincias", default="", help="códigos de provincia separados por coma (043 = Limarí); vacío = todas")
    ap.add_argument("--solo", default="", help="códigos de estación separados por coma (opcional)")
    a = ap.parse_args()
    os.makedirs(SALIDA, exist_ok=True)
    hasta = (dt.date.today() - dt.timedelta(days=1)).isoformat()
    provs = [p.strip() for p in a.provincias.split(",") if p.strip()]
    lista = estaciones(provs)
    if a.solo:
        quiero = {c.strip() for c in a.solo.split(",")}
        lista = [e for e in lista if e["cod"] in quiero]
    indice = []
    for est in lista:
        try:
            dias, ruta = actualizar_estacion(est, a.desde, hasta)
        except Exception as e:  # noqa: BLE001
            print(f"  ! {est['cod']} {est['nombre']}: {e}", file=sys.stderr)
            if os.path.exists(os.path.join(SALIDA, est["cod"] + ".json")):
                indice.append(dict(est, archivo=est["cod"] + ".json", error=str(e)[:200]))
            continue
        if not dias:
            print(f"  - {est['cod']} {est['nombre']}: sin sensores útiles")
            continue
        filas = [dias[k] for k in sorted(dias)]
        doc = {"cod": est["cod"], "nombre": est["nombre"], "lat": est["lat"], "lon": est["lon"], "alt": est["alt"],
               "fuente": "CEAZA-Met (www.ceazamet.cl), incluye estaciones de la red INIA",
               "actualizado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "columnas": COLUMNAS, "dias": filas}
        with open(ruta, "w", encoding="utf-8") as fh:
            json.dump(doc, fh, ensure_ascii=False, separators=(",", ":"))
        con_eto = sum(1 for f in filas if f[8] is not None)
        indice.append(dict(est, archivo=est["cod"] + ".json", desde=filas[0][0], hasta=filas[-1][0], n=len(filas), conEto=con_eto))
        print(f"  ✓ {est['cod']:<8} {est['nombre']:<32} {filas[0][0]} → {filas[-1][0]} ({len(filas)} días, {con_eto} con ETo)")
    with open(os.path.join(SALIDA, "estaciones.json"), "w", encoding="utf-8") as fh:
        json.dump({"actualizado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "fuente": "CEAZA-Met / red INIA", "estaciones": indice},
                  fh, ensure_ascii=False, indent=1)
    print(f"Listo: {len(indice)} estaciones")


if __name__ == "__main__":
    main()
