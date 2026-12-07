# -*- coding: utf-8 -*-
"""Nodos hechos y agrupados a varios zooms, en 2D (monedas) y 3D. ETIQUETA=antes|despues SALIDA=carpeta ZOOMS=12,15,17,19"""
import os

from pw import URL, abrir, esperar, foto

ETIQUETA = os.environ.get("ETIQUETA", "antes")
ZOOMS = [float(z) for z in os.environ.get("ZOOMS", "12,13,15,17,19").split(",")]
for modo in os.environ.get("MODOS", "0,1").split(","):
    with abrir(f"{URL}&nivel=5&tresd={modo}") as pag:
        esperar(4000)
        for z in ZOOMS:
            pag.evaluate("z => window.__sagaMapa.jumpTo({zoom: z})", z)
            esperar(3000)
            foto(pag, f"{ETIQUETA}-{'2d' if modo == '0' else '3d'}-z{z:g}")
        print(modo, pag.evaluate("() => { const m = window.__sagaMapa; return {zoom: m.getZoom(), pitch: m.getPitch(), errs: window.__errores.slice(0,3), imgs: m.listImages().filter(i => /moneda-1-hecho|nodo3d-1-hecho|nodo3dm-1-hecho|nodos-grupo/.test(i))} }"))
