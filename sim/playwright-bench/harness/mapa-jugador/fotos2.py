# -*- coding: utf-8 -*-
"""Fotos junto al jugador (fotos=1) en 2D a z12, z15 y z19.5, con la foto colgando bajo los pies. SALIDA=carpeta ARNES=dirección."""
from pw import URL, abrir, esperar, foto

with abrir(f"{URL}&nivel=5&tresd=0&fotos=1", cpu=3) as pag:
    esperar(4000)
    for z in (12, 15):
        pag.evaluate("z => window.__sagaMapa.jumpTo({zoom: z})", z)
        esperar(2500)
        foto(pag, f"fotos-pila-2d-z{z:g}")
        print("fotos", z, flush=True)
