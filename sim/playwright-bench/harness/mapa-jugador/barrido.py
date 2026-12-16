# -*- coding: utf-8 -*-
"""16/12: barrido continuo de zoom (Z0 -> Z1, DURACION s, mapa plano) con capturas seguidas de la zona central; mide cuánto cambia la imagen de una
captura a la siguiente (media de |diferencia| por píxel, 0-255) normalizada por lo que avanzó el zoom entre ambas: los SALTOS de teselas/capa salen como
picos frente a la mediana. Teselas del arnés: un tono por nivel de zoom (se ve el cambio de nivel).
GPU=1 DPR=1 Z0=17 Z1=20 DURACION=12 RETARDO_TESELAS=0 SALIDA=out ETIQUETA=x"""
import json
import os
import time
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from pw import URL, abrir, esperar

Z0 = float(os.environ.get("Z0", "17"))
Z1 = float(os.environ.get("Z1", "20"))
D = float(os.environ.get("DURACION", "12"))
SAL = Path(os.environ.get("SALIDA", "out"))
ET = os.environ.get("ETIQUETA", "x")
MODO = os.environ.get("MODO", "barrido")
if MODO == "salto":
    # Entrada de las teselas nuevas tras ampliar (la nítida sobre la borrosa): capturas seguidas tras un salto de zoom con las teselas con retardo.
    with abrir(f"{URL}&fotos=0&tresd=0&esc=c1", cpu=1) as pag:
        esperar(6000)
        pag.evaluate("() => { window.__sagaMapa.jumpTo({ zoom: 17.2, pitch: 0, bearing: 0 }); return 0 }")
        esperar(9000)
        pag.evaluate("() => { window.__sagaMapa.jumpTo({ zoom: 18.0 }); return 0 }")
        clip = {"x": 95, "y": 222, "width": 200, "height": 400}
        previo, difs, t0 = None, [], time.time()
        while time.time() - t0 < 3.0:
            im = np.asarray(Image.open(BytesIO(pag.screenshot(clip=clip, timeout=60000))).convert("L"), dtype=np.float32)
            if previo is not None:
                difs.append(round(float(np.abs(im - previo).mean()), 2))
            previo = im
    res = {"capturas": len(difs), "max_salto": max(difs), "difs": difs}
    (SAL / f"salto-{ET}.json").write_text(json.dumps(res), encoding="utf-8")
    print("RESUMEN", json.dumps(res))
    raise SystemExit
with abrir(f"{URL}&fotos=0&tresd=0&esc=c1", cpu=1) as pag:
    esperar(6000)
    pag.evaluate("([z]) => { window.__sagaMapa.jumpTo({ zoom: z, pitch: 0, bearing: 0 }); return 0 }", [Z0])
    esperar(9000)
    pag.evaluate("([z, d]) => { window.__sagaMapa.easeTo({ zoom: z, duration: d * 1000, easing: (x) => x }); return 0 }", [Z1, D * 1000 / 1000])
    t0 = time.time()
    previo, zprev, filas, n = None, None, [], 0
    clip = {"x": 95, "y": 222, "width": 200, "height": 400}
    while time.time() - t0 < D + 0.5:
        z = pag.evaluate("() => window.__sagaMapa.getZoom()")
        png = pag.screenshot(clip=clip, timeout=60000)
        im = np.asarray(Image.open(BytesIO(png)).convert("L"), dtype=np.float32)
        if n % 6 == 0:
            Image.open(BytesIO(png)).save(SAL / f"barrido_{ET}_{n:03d}_z{z:.2f}.png")
        if previo is not None and z - zprev > 0.005:
            filas.append({"z": round(z, 3), "dz": round(z - zprev, 3), "dif": round(float(np.abs(im - previo).mean()), 2), "difPorNivel": round(float(np.abs(im - previo).mean()) / (z - zprev), 1)})
        previo, zprev, n = im, z, n + 1
v = np.array([f["difPorNivel"] for f in filas]) if filas else np.array([0.0])
res = {"capturas": n, "mediana": float(np.median(v)), "max": float(v.max()), "pico_sobre_mediana": round(float(v.max() / max(1e-6, np.median(v))), 2),
       "p95": float(np.percentile(v, 95))}
(SAL / f"barrido-{ET}.json").write_text(json.dumps({"resumen": res, "filas": filas}), encoding="utf-8")
print("RESUMEN", json.dumps(res))
