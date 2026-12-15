# -*- coding: utf-8 -*-
"""15/12: fps del mapa girando con N cuerpos (ya cargados y en reposo), dos pasadas por vista. GPU=1 ESC=c15 MX=0"""
import json
import os

from cuerpos import FPS, MEDIR, reposo
from pw import URL, abrir, esperar

ESC = os.environ.get("ESC", "c15")
with abrir(f"{URL}&nivel=9&tresd=1&esc={ESC}&campo=1&mx={os.environ.get('MX', '0')}", cpu=1) as pag:
    pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
    c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
    pag.evaluate("([c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: 19, pitch: 60, bearing: 0 }); return 0 }", [c])
    esperar(20000)
    for z, p in ((19, 60), (17.5, 45), (19.5, 60)):
        pag.evaluate("([z, p, c]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }); return 0 }", [z, p, c])
        reposo(pag)
        a, b = pag.evaluate(FPS), pag.evaluate(FPS)
        m = pag.evaluate(MEDIR)
        print(json.dumps({"z": z, "p": p, "pasada1": a, "pasada2": b, "calidad": m["calidad"], "tope": m["tope"], "pintados": m["pintados"]}), flush=True)
