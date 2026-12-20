# -*- coding: utf-8 -*-
"""20/12: 8 vistas del corro de 13 alrededor del nodo (giro de 45° en 45°) en un mosaico, para ver a ojo cortes y capas.
  GPU=1 DPR=1 SALIDA=out/giro_fotos ARNES="...&esc=nodo13&yonodo=1&ajeno=1" ZOOM=19 python giro_fotos.py"""
import os
from PIL import Image
from pw import SALIDA, URL, abrir, esperar
S = float(os.environ.get("DPR","1"))
Z = float(os.environ.get("ZOOM", "19"))
fotos = []
with abrir(URL, cpu=4) as pag:
    esperar(25000)
    for g in range(0, 360, 45):
        pag.evaluate("async ([z,g]) => { const m = window.__sagaMapa, c = window.__h.yo(); m.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: 60, bearing: g }); await new Promise(o => setTimeout(o, 1000)) }", [Z, g])
        f = SALIDA / f"g{g}.png"; pag.screenshot(path=str(f), timeout=60000); fotos.append(Image.open(f).crop((int(60*S), int(110*S), int(330*S), int(470*S))))
w, h = fotos[0].size
mos = Image.new("RGB", (w * 4, h * 2))
for i, f in enumerate(fotos): mos.paste(f, ((i % 4) * w, (i // 4) * h))
mos.save(SALIDA / f"mosaico_z{Z:g}.png")
