#!/usr/bin/env python3
"""
Water Budget · Descarga diaria de estaciones meteorológicas de CEAZA-Met
(regiones de Atacama, Coquimbo y algunas del sur).

Fuente: servicio web público de CEAZA-Met (www.ceazamet.cl), que publica las
estaciones de la Región de Coquimbo, incluidas las de la red INIA
(Agrometeorología). No requiere clave.

Genera, dentro de la carpeta del sitio:
  data/clima/estaciones.json   índice de estaciones (nombre, coordenadas, fechas)
  data/clima/<codigo>.json     datos diarios: tmin, tmax, tmed, hr, rs, u2, pp (total del día), eto y, desde v2.16,
                               hf7 (horas frío base 7 °C, Weinberger), utah (unidades de frío Utah, Richardson 1974)
                               y gd10 (grados-día base 10 °C). Vienen de los sensores derivados de CEAZA-Met (shf7, sufu, sgd10);
                               si la estación no los tiene, se calculan de su serie horaria de temperatura (ver frio_de_horas).
  data/clima/hora/<codigo>.json  datos HORARIOS de las últimas 48 h (ta, hr, u2, rs, pp), solo estaciones activas

Uso:  python3 scripts/actualizar_clima.py [--modo todo|diario|horario|frio] [--desde 2021-08-01] [--provincias 043]
      --modo frio [--solo-faltantes]  completa hf7/utah/gd10 de todo el historial de los archivos diarios ya descargados
Lo ejecuta cada hora la tarea de GitHub Actions (.github/workflows/clima.yml): cada hora el modo
horario y, una vez al día, también el diario.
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
from concurrent.futures import ThreadPoolExecutor

WS = "https://www.ceazamet.cl/ws/pop_ws.php"
UA = "CREA-RIEGO/1.0 (plataforma de riego, github.com/igna1313/crea-riego)"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SALIDA = os.path.join(RAIZ, "data", "clima")
COLUMNAS = ["fecha", "tmin", "tmax", "tmed", "hr", "rs", "u2", "pp", "eto", "hf7", "utah", "gd10"]

# Nombre del tipo de sensor en CEAZA-Met → variable de la plataforma
SENSORES = {
    "Temperatura del Aire": "ta",
    "Humedad Relativa": "hr",
    "Velocidad de Viento": "vv",
    "Radiación Solar": "rs",
    "Precipitación": "pp",
    "Evapotranspiración": "eto",
    "Horas Frio Base 7": "hf7",
    "Unidades de Frio Utah": "utah",
    "Grados Dia Base 10": "gd10",
}
FRIO_VARS = ("hf7", "utah", "gd10")


def pedir(params, intentos=3, pausa=0.6):
    q = dict(params, user="crea-riego")
    url = WS + "?" + urllib.parse.urlencode(q)
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                txt = r.read().decode("utf-8", errors="replace")
            time.sleep(pausa)  # ser amables con el servidor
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


def pp_dia(f):
    """Precipitación del día (mm) desde una fila diaria de la API.

    Para el sensor de lluvia, CEAZA-Met agrega el intervalo como ACUMULADO: min = prom = max = total del día
    (verificado contra la suma de los 24 valores horarios, ver --modo pp --verificar). Por eso 'max' es el
    total y no la lectura más alta. Si alguna vez min/prom/max no coinciden (el servidor entregaría una
    estadística y no el total), se usa prom × n.º de registros del día (10 min → 144 × data_pc/100), que es la
    suma de las lecturas. Hora: el día es el de la API (gmt-4 fijo, ver LEEME de la vista Clima)."""
    if not f:
        return None
    mn, pr, mx = num(f.get("min")), num(f.get("prom")), num(f.get("max"))
    if mx is None and pr is None:
        return None
    if mn is not None and pr is not None and mx is not None and abs(mx - mn) < 1e-9 and abs(mx - pr) < 1e-9:
        return mx  # acumulado del día
    if pr is None:
        return mx
    pc = num(f.get("data_pc"))
    n = 144 * (pc if pc is not None else 100) / 100.0
    return round(pr * n, 2)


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
                    "alt": num(f["e_altitud"]), "primera": (f.get("e_primera_lectura") or "")[:10], "ultima": (f.get("e_ultima_lectura") or "")[:19], "red": "CEAZA-Met"})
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


# ---------------------------------------------------------------- frío invernal (v2.16)
def utah_hora(t):
    """Unidades Utah de una hora (Richardson et al., 1974), T en °C."""
    if t <= 1.4:
        return 0.0
    if t <= 2.4:
        return 0.5
    if t <= 9.1:
        return 1.0
    if t <= 12.4:
        return 0.5
    if t <= 15.9:
        return 0.0
    if t <= 18.0:
        return -0.5
    return -1.0


def frio_de_horas(temps):
    """Horas frío base 7 °C (T <= 7, Weinberger), unidades Utah y grados-día base 10 de un día a partir de sus temperaturas horarias.
    Con menos de 20 horas válidas el día no es confiable y devuelve None. Si faltan algunas horas (hasta 4) se escalan a 24."""
    t = [x for x in temps if x is not None]
    if len(t) < 20:
        return None
    k = 24.0 / len(t)
    return {"hf7": round(sum(1 for x in t if x <= 7.0) * k, 2), "utah": round(sum(utah_hora(x) for x in t) * k, 2),
            "gd10": round(sum(max(0.0, x - 10.0) for x in t) / len(t), 3)}


def frio_calculado(sens, desde, hasta):
    """Frío por día calculado de la serie horaria de temperatura del aire de la estación, en [desde, hasta] (solo abril–septiembre,
    que es lo que importa para la brotación; el resto del año no se calcula). Devuelve {fecha: {hf7, utah, gd10}}."""
    ta = sens.get("ta")
    if not ta:
        return {}
    out = {}
    d0, d1 = dt.date.fromisoformat(desde), dt.date.fromisoformat(hasta)
    for y in range(d0.year, d1.year + 1):
        a, b = max(d0, dt.date(y, 4, 1)), min(d1, dt.date(y, 9, 30))
        if a > b:
            continue
        por = {}
        for k, f in serie_hora(ta["s_cod"], a.isoformat(), b.isoformat()).items():
            v = num(f.get("prom"))
            if v is not None:
                por.setdefault(k[:10], []).append(v)
        for dia, temps in por.items():
            r = frio_de_horas(temps)
            if r:
                out[dia] = r
    return out


def completar_fila(fila):
    """Las filas antiguas tienen 9 valores; se completan con None hasta las columnas actuales."""
    return fila + [None] * (len(COLUMNAS) - len(fila))


SENS_EST = {}  # código de sensor por variable de cada estación (se guarda en el JSON para mostrarlo en la vista Clima)


def actualizar_estacion(est, desde_global, hasta):
    ruta = os.path.join(SALIDA, est["cod"] + ".json")
    previo = {}
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as fh:
            viejo = json.load(fh)
        for fila in viejo.get("dias", []):
            previo[fila[0]] = completar_fila(fila)
    # incremental: volver 5 días atrás para recoger datos corregidos
    if previo:
        desde = (dt.date.fromisoformat(max(previo)) - dt.timedelta(days=5)).isoformat()
    else:
        desde = max(desde_global, est.get("primera") or desde_global)
    if desde > hasta:
        return previo, ruta
    sens = sensores(est["cod"])
    SENS_EST[est["cod"]] = {k: {"s_cod": v["s_cod"], "altura": v["altura"], "unidad": v["unidad"]} for k, v in sens.items()}
    if "ta" not in sens and "eto" not in sens:
        return None, ruta
    datos = {var: serie(s["s_cod"], desde, hasta) for var, s in sens.items()}
    calc = frio_calculado(sens, desde, hasta) if any(v not in sens for v in FRIO_VARS) else {}  # estaciones sin sensores de frío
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
        pp = pp_dia(datos.get("pp", {}).get(f))
        eto = g("eto", "max")
        fr = {}
        for var in FRIO_VARS:  # sensor derivado de CEAZA; si falta, el calculado de la serie horaria
            v = g(var, "prom") if var in sens and pc(var) >= 70 else None
            fr[var] = v if v is not None else (calc.get(f) or {}).get(var)
        if fr["gd10"] is not None and "gd10" not in sens and tmin is not None and tmax is not None:
            fr["gd10"] = round(max(0.0, (tmin + tmax) / 2 - 10.0), 3)  # mismo método que el sensor sgd10 de CEAZA y que la plataforma (promedio simple)
        fila = [f, tmin, tmax, tmed, hr, rs, u2, pp, eto, fr["hf7"], fr["utah"], fr["gd10"]]
        fila = [fila[0]] + [None if v is None else round(v, 2) for v in fila[1:]]
        if any(v is not None for v in fila[1:]):
            previo[f] = fila
    return previo, ruta


# ---------------------------------------------------------------- datos horarios
SALIDA_H = os.path.join(SALIDA, "hora")
COLS_H = ["t", "ta", "hr", "u2", "rs", "pp"]
HORAS = 48
PRESUPUESTO_S = 240  # tiempo máximo del modo horario; lo que falte se completa en la próxima hora
# clave de la plataforma → (variable de sensor, campo del JSON horario)
CAMPOS_H = {"ta": ("ta", "prom"), "hr": ("hr", "prom"), "vv": ("vv", "prom"), "rs": ("rs", "prom"), "pp": ("pp", "max")}


def ahora_ceaza():
    """CEAZA-Met entrega las horas en UTC-4 fijo (gmt-4)."""
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None) - dt.timedelta(hours=4)


def serie_hora(s_cod, desde, hasta):
    txt = pedir({"fn": "GetSerieSensor", "interv": "hora", "valor_nan": "nan", "tipo_resp": "json", "s_cod": s_cod,
                 "fecha_inicio": desde, "fecha_fin": hasta}, pausa=0.4)
    try:
        d = json.loads(txt[txt.index("{"):])
    except ValueError:
        return {}
    return {f["fecha"][:13]: f for f in (d.get("serie") or []) if f.get("fecha")}


def actualizar_hora(est, ahora):
    ruta = os.path.join(SALIDA_H, est["cod"] + ".json")
    previo = {}
    if os.path.exists(ruta):
        try:
            with open(ruta, encoding="utf-8") as fh:
                previo = json.load(fh)
        except ValueError:
            previo = {}
    sens = previo.get("sens") or {}
    if not sens or previo.get("sens_fecha", "") < (ahora - dt.timedelta(hours=24)).strftime("%Y-%m-%d"):
        sens = {k: v for k, v in sensores(est["cod"]).items() if k in CAMPOS_H}
        sens_fecha = ahora.strftime("%Y-%m-%d")
    else:
        sens_fecha = previo["sens_fecha"]
    if "ta" not in sens:
        return None
    limite = ahora - dt.timedelta(hours=HORAS)
    desde, hasta = limite.strftime("%Y-%m-%d"), (ahora + dt.timedelta(days=1)).strftime("%Y-%m-%d")
    datos = {k: serie_hora(s["s_cod"], desde, hasta) for k, s in sens.items()}
    horas = sorted(set().union(*[set(d) for d in datos.values()]))
    z = (sens.get("vv") or {}).get("altura")
    filas = []
    for h in horas:
        t = dt.datetime.strptime(h, "%Y-%m-%d %H")
        if t <= limite or t > ahora + dt.timedelta(hours=1):
            continue
        fila = [h.replace(" ", "T") + ":00"]
        for k in ("ta", "hr", "vv", "rs", "pp"):
            f = datos.get(k, {}).get(h)
            v = num(f.get(CAMPOS_H[k][1])) if f else None
            if v is not None and k == "vv":
                v = u2_desde(v, z)
            fila.append(None if v is None else round(v, 2 if k != "ta" else 1))
        if any(v is not None for v in fila[1:]):
            filas.append(fila)
    if not filas:
        return None
    if previo.get("h") == filas and previo.get("sens") == sens:
        return previo  # sin cambios: no se reescribe el archivo
    return {"cod": est["cod"], "nombre": est["nombre"], "lat": est["lat"], "lon": est["lon"], "alt": est["alt"], "tz": "UTC-4",
            "actualizado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "sens": sens, "sens_fecha": sens_fecha,
            "cols": COLS_H, "h": filas}


def modo_horario(lista):
    os.makedirs(SALIDA_H, exist_ok=True)
    t0 = time.time()
    ahora = ahora_ceaza()
    umbral = (ahora - dt.timedelta(days=4)).strftime("%Y-%m-%d")
    activas = [e for e in lista if (e.get("ultima") or "")[:10] >= umbral]
    # primero las que no tienen archivo o tienen el más antiguo (si se agota el tiempo, la próxima hora sigue por ahí)
    def antig(e):
        r = os.path.join(SALIDA_H, e["cod"] + ".json")
        return os.path.getmtime(r) if os.path.exists(r) else 0
    activas.sort(key=antig)
    print(f"Horario: {len(activas)} estaciones activas de {len(lista)}")
    ok = 0

    def una(est):
        if time.time() - t0 > PRESUPUESTO_S:
            return "tiempo"
        try:
            doc = actualizar_hora(est, ahora)
        except Exception as e:  # noqa: BLE001
            print(f"  ! {est['cod']} {est['nombre']}: {e}", file=sys.stderr)
            return "error"
        if doc is None:
            return "vacia"
        ruta = os.path.join(SALIDA_H, est["cod"] + ".json")
        nuevo = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
        try:
            with open(ruta, encoding="utf-8") as fh:
                if fh.read() == nuevo:
                    return "igual"
        except OSError:
            pass
        with open(ruta, "w", encoding="utf-8") as fh:
            fh.write(nuevo)
        return "ok"

    with ThreadPoolExecutor(max_workers=4) as ex:
        res = list(ex.map(una, activas))
    for r in sorted(set(res)):
        print(f"  {r}: {res.count(r)}")
    print(f"Horario listo en {time.time() - t0:.0f} s")


def modo_pp(lista, verificar, desde_v, hasta_v):
    """Recalcula SOLO la columna pp de los archivos diarios existentes (con pp_dia) y la compara con lo guardado.
    Con --verificar compara además con la suma de la serie HORARIA de la API en [desde_v, hasta_v].
    Además registra en cada archivo el código de cada sensor ('sensores'), para que la vista Clima lo muestre."""
    from collections import defaultdict
    tot = cambios = 0
    dif_h = []

    def una(est):
        ruta = os.path.join(SALIDA, est["cod"] + ".json")
        if not os.path.exists(ruta):
            return None
        with open(ruta, encoding="utf-8") as fh:
            doc = json.load(fh)
        dias = doc.get("dias", [])
        if not dias:
            return None
        sens = sensores(est["cod"])
        sc = sens.get("pp")
        ch, n, cambios_l, dif = 0, 0, [], []
        if sc:
            d = serie(sc["s_cod"], dias[0][0], dias[-1][0])
            for fila in dias:
                nuevo = pp_dia(d.get(fila[0]))
                nuevo = None if nuevo is None else round(nuevo, 2)
                if nuevo is not None and fila[7] != nuevo:
                    cambios_l.append(f"  {est['cod']} {fila[0]}: pp {fila[7]} -> {nuevo}")
                    fila[7] = nuevo
                    ch += 1
                n += 1
            if verificar:
                h = serie_hora(sc["s_cod"], desde_v, hasta_v)
                suma = defaultdict(float)
                for k, x in h.items():
                    v = num(x.get("prom"))
                    if v is not None:
                        suma[k[:10]] += v
                for f_, x in d.items():
                    if desde_v <= f_ <= hasta_v and f_ in suma:
                        dif.append((est["cod"], f_, pp_dia(x), round(suma[f_], 2)))
        nuevo_sens = {k: {"s_cod": v["s_cod"], "altura": v["altura"], "unidad": v["unidad"]} for k, v in sens.items()}
        if ch or doc.get("sensores") != nuevo_sens:
            doc["sensores"] = nuevo_sens
            with open(ruta, "w", encoding="utf-8") as fh:
                json.dump(doc, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"  {est['cod']}: {n} días, {ch} cambios", flush=True)
        return n, ch, cambios_l, dif

    with ThreadPoolExecutor(max_workers=4) as ex:
        for r in ex.map(una, lista):
            if not r:
                continue
            tot += r[0]
            cambios += r[1]
            dif_h += r[3]
            for ln in r[2][:5]:
                print(ln)
    print(f"pp recalculada: {tot} días revisados, {cambios} valores cambiados")
    if verificar:
        mal = [x for x in dif_h if x[2] is None or abs(x[2] - x[3]) > 0.15]
        con_lluvia = [x for x in dif_h if x[3] > 1]
        print(f"verificación horaria {desde_v}..{hasta_v}: {len(dif_h)} días-estación, {len(con_lluvia)} con lluvia, {len(mal)} difieren de la suma horaria")
        for x in mal[:20]:
            print("   DIFIERE", x)


def modo_frio(lista, solo_faltantes):
    """Completa hf7, utah y gd10 en TODO el historial de los archivos diarios ya descargados (los días nuevos los completa el modo diario).
    Usa los sensores derivados de CEAZA (shf7, sufu, sgd10) y, donde no existen, la serie horaria de temperatura."""
    hechas = 0

    def una(est):
        ruta = os.path.join(SALIDA, est["cod"] + ".json")
        if not os.path.exists(ruta):
            return "sin archivo"
        with open(ruta, encoding="utf-8") as fh:
            doc = json.load(fh)
        dias = doc.get("dias", [])
        if not dias:
            return "vacío"
        if solo_faltantes and doc.get("columnas") == COLUMNAS and doc.get("frio_fuente") is not None:
            return "ya tiene"
        dias = [completar_fila(f) for f in dias]
        d1, d2 = dias[0][0], dias[-1][0]
        sens = sensores(est["cod"])
        series = {v: serie(sens[v]["s_cod"], d1, d2) for v in FRIO_VARS if v in sens}
        calc = frio_calculado(sens, d1, d2) if any(v not in sens for v in FRIO_VARS) else {}
        idx = {"hf7": 9, "utah": 10, "gd10": 11}
        n = {v: 0 for v in FRIO_VARS}
        for fila in dias:
            f = fila[0]
            for v in FRIO_VARS:
                val = None
                if v in series:
                    x = series[v].get(f)
                    pc = num((x or {}).get("data_pc")) or 0
                    val = num((x or {}).get("prom")) if pc >= 70 else None
                if val is None:
                    val = (calc.get(f) or {}).get(v)
                if v == "gd10" and v not in sens and fila[1] is not None and fila[2] is not None:
                    val = max(0.0, (fila[1] + fila[2]) / 2 - 10.0)  # promedio simple de Tmín y Tmáx, como el sensor sgd10 de CEAZA
                fila[idx[v]] = None if val is None else round(val, 3)
                n[v] += val is not None
        doc["columnas"] = COLUMNAS
        doc["dias"] = dias
        doc["frio_fuente"] = {v: ("sensor CEAZA" if v in sens else "calculado de la serie horaria") for v in FRIO_VARS}
        with open(ruta, "w", encoding="utf-8") as fh:
            json.dump(doc, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"  {est['cod']:<8} hf7 {n['hf7']} · utah {n['utah']} · gd10 {n['gd10']} días · {', '.join(doc['frio_fuente'].values())[:60]}", flush=True)
        return "ok"

    def seguro(est):
        try:
            return una(est)
        except Exception as e:  # noqa: BLE001
            print(f"  ! {est['cod']} {est['nombre']}: {e}", file=sys.stderr)
            return "error"

    with ThreadPoolExecutor(max_workers=4) as ex:
        res = list(ex.map(seguro, lista))
    for r in sorted(set(res)):
        print(f"{r}: {res.count(r)}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", default="2021-08-01")
    ap.add_argument("--provincias", default="", help="códigos de provincia separados por coma (043 = Limarí); vacío = todas")
    ap.add_argument("--solo", default="", help="códigos de estación separados por coma (opcional)")
    ap.add_argument("--modo", default="todo", choices=["todo", "diario", "horario", "pp", "frio"])
    ap.add_argument("--solo-faltantes", action="store_true", help="con --modo frio: solo los archivos sin hf7/utah/gd10")
    ap.add_argument("--verificar", action="store_true", help="con --modo pp: compara también con la suma de la serie horaria")
    ap.add_argument("--verif-desde", default="2026-07-14")
    ap.add_argument("--verif-hasta", default="2026-07-21")
    a = ap.parse_args()
    os.makedirs(SALIDA, exist_ok=True)
    hasta = (dt.date.today() - dt.timedelta(days=1)).isoformat()
    provs = [p.strip() for p in a.provincias.split(",") if p.strip()]
    lista = estaciones(provs)
    if a.solo:
        quiero = {c.strip() for c in a.solo.split(",")}
        lista = [e for e in lista if e["cod"] in quiero]
    if a.modo == "horario":
        modo_horario(lista)
        return
    if a.modo == "pp":
        modo_pp(lista, a.verificar, a.verif_desde, a.verif_hasta)
        return
    if a.modo == "frio":
        modo_frio(lista, a.solo_faltantes)
        return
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
        if SENS_EST.get(est["cod"]):
            doc["sensores"] = SENS_EST[est["cod"]]
            doc["frio_fuente"] = {v: ("sensor CEAZA" if v in SENS_EST[est["cod"]] else "calculado de la serie horaria") for v in FRIO_VARS}
        with open(ruta, "w", encoding="utf-8") as fh:
            json.dump(doc, fh, ensure_ascii=False, separators=(",", ":"))
        con_eto = sum(1 for f in filas if f[8] is not None)
        indice.append(dict(est, archivo=est["cod"] + ".json", desde=filas[0][0], hasta=filas[-1][0], n=len(filas), conEto=con_eto))
        print(f"  ✓ {est['cod']:<8} {est['nombre']:<32} {filas[0][0]} → {filas[-1][0]} ({len(filas)} días, {con_eto} con ETo)")
    with open(os.path.join(SALIDA, "estaciones.json"), "w", encoding="utf-8") as fh:
        json.dump({"actualizado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "fuente": "CEAZA-Met / red INIA", "estaciones": indice},
                  fh, ensure_ascii=False, indent=1)
    print(f"Listo: {len(indice)} estaciones")
    if a.modo == "todo":
        modo_horario(lista)


if __name__ == "__main__":
    main()
