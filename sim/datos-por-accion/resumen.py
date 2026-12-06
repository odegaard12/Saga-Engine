# -*- coding: utf-8 -*-
"""Resume el JSON de medir.mjs: por paso, peticiones, bytes y qué rutas (sin latidos ni sondeos de fondo).

  python sim/datos-por-accion/resumen.py medida.json [--todo]
"""
import collections
import json
import re
import sys

d = json.load(open(sys.argv[1], encoding="utf-8"))
todo = "--todo" in sys.argv
FONDO = re.compile(r"/api/(heartbeat|jugador/cambios)|/sw\.js|/api/events/sync")
por = collections.OrderedDict()
for p in d["pasos"]:
    por[p["nombre"]] = [0, 0, 0, collections.Counter(), p["segundos"]]
for r in d["registro"]:
    e = por.setdefault(r["etiqueta"], [0, 0, 0, collections.Counter(), 0])
    fondo = bool(FONDO.search(r["ruta"]))
    if fondo and not todo:
        continue
    e[0] += 1
    e[1] += r["subida"]
    e[2] += r["bajada"]
    k = r["metodo"] + " " + re.sub(r"/[0-9a-f]{6,}.*", "/...", r["ruta"].split("?")[0]) + " " + str(r["estado"])
    e[3][k] += 1
for nombre, (n, s, b, c, seg) in por.items():
    print(f"{nombre:44s} {seg:4d}s  {n:3d} pet  sub {s:6d}  baj {b:7d}  total {s + b:7d}")
    for k, v in c.most_common(6):
        print(f"      {v:3d} x {k}")
