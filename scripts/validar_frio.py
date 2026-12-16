#!/usr/bin/env python3
"""
Water Budget v2.16 · Validación de horas frío, unidades Utah y GDD de la plataforma frente a los sensores derivados de CEAZA-Met.

Plataforma = lo que calcula scripts/actualizar_clima.py de la serie HORARIA de temperatura (frio_de_horas: horas T <= 7 °C, Utah de Richardson 1974)
y GDD base 10 con el promedio simple de Tmín y Tmáx diarias (método por defecto de la plataforma).
CEAZA = sensores shf7, sufu y sgd10 de la misma estación (los que se guardan en data/clima/<cod>.json).

Uso: python3 scripts/validar_frio.py [--desde 2026-05-01] [--hasta 2026-08-31] [--estaciones INIA66,TLH]
"""
import argparse
import os
import sys
import math

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import actualizar_clima as ac  # noqa: E402

NOMBRES = {"INIA66": "El Palqui", "TLH": "Ovalle"}


def comparar(cod, desde, hasta):
    sens = ac.sensores(cod)
    ta = sens.get("ta")
    por = {}
    for k, f in ac.serie_hora(ta["s_cod"], desde, hasta).items():
        v = ac.num(f.get("prom"))
        if v is not None:
            por.setdefault(k[:10], []).append(v)
    ce = {v: ac.serie(sens[v]["s_cod"], desde, hasta) for v in ac.FRIO_VARS}
    dia = ac.serie(ta["s_cod"], desde, hasta)  # tmin / tmax diarias de la estación
    filas = []
    for d in sorted(por):
        r = ac.frio_de_horas(por[d])
        c = {v: ac.num((ce[v].get(d) or {}).get("prom")) for v in ac.FRIO_VARS}
        t = dia.get(d) or {}
        tmin, tmax = ac.num(t.get("min")), ac.num(t.get("max"))
        gp = max(0.0, (tmin + tmax) / 2 - 10.0) if tmin is not None and tmax is not None else None
        if r and None not in c.values() and gp is not None:
            filas.append((d, r["hf7"], c["hf7"], r["utah"], c["utah"], gp, c["gd10"]))
    return filas


def resumen(filas, i, j):
    a, b = [f[i] for f in filas], [f[j] for f in filas]
    sa, sb = sum(a), sum(b)
    mae = sum(abs(x - y) for x, y in zip(a, b)) / len(a)
    ma, mb = sa / len(a), sb / len(b)
    cov = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    den = math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
    return sa, sb, (sa - sb) / sb * 100 if sb else float("nan"), mae, cov / den if den else float("nan")


def utah_acum(vals):
    s = 0.0
    for v in vals:
        s = max(0.0, s + v)
    return s


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", default="2026-05-01")
    ap.add_argument("--hasta", default="2026-08-31")
    ap.add_argument("--estaciones", default="INIA66,TLH")
    a = ap.parse_args()
    print(f"Validación {a.desde} a {a.hasta} (solo días con 24 h de temperatura y los tres sensores de CEAZA)\n")
    print(f"{'Estación':<10}{'Variable':<22}{'Plataforma':>11}{'CEAZA':>10}{'Dif. %':>8}{'MAE/día':>9}{'r':>7}{'Días':>6}")
    for cod in a.estaciones.split(","):
        filas = comparar(cod, a.desde, a.hasta)
        nom = NOMBRES.get(cod, cod)
        for etq, i, j in (("Horas frío base 7", 1, 2), ("Utah (suma diaria)", 3, 4), ("GDD base 10", 5, 6)):
            sa, sb, dp, mae, r = resumen(filas, i, j)
            print(f"{nom:<10}{etq:<22}{sa:>11.1f}{sb:>10.1f}{dp:>8.1f}{mae:>9.2f}{r:>7.3f}{len(filas):>6}")
        ua, ub = utah_acum([f[3] for f in filas]), utah_acum([f[4] for f in filas])
        print(f"{nom:<10}{'Utah acumulado (piso 0)':<22}{ua:>11.1f}{ub:>10.1f}{(ua - ub) / ub * 100 if ub else float('nan'):>8.1f}")


if __name__ == "__main__":
    main()
