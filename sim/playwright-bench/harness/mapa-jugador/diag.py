# -*- coding: utf-8 -*-
from pw import URL, abrir, esperar, foto

with abrir(f"{URL}&nivel=5&tresd=1", cpu=1) as pag:
    pag.evaluate("window.__sagaMapa.jumpTo({zoom: 16})")
    esperar(5000)
    print(pag.evaluate("window.__errores"))
    foto(pag, "diag-3d-z16")
