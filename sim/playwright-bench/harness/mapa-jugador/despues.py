# -*- coding: utf-8 -*-
"""Pasada «después» en UNA sesión: hechos y grupo en 2D, fotos junto al jugador en 2D y 3D, y fotogramas de zoom 12->17->12.
SALIDA=carpeta ARNES=dirección. Imprime sin búfer (python -u)."""
from pw import URL, abrir, esperar, foto

with abrir(f"{URL}&nivel=5&tresd=0&fotos=1", cpu=3) as pag:
    esperar(4000)
    m = "window.__sagaMapa"
    pag.on("crash", lambda: print("CRASH de la pagina", flush=True))
    for z in ():
        pag.evaluate(f"z => {m}.jumpTo({{zoom: z}})", z)
        esperar(2500)
        foto(pag, f"2d-z{z}")
        print("2d", z, flush=True)
    for z in (18.2, 19.5):
        pag.evaluate(f"z => {m}.jumpTo({{zoom: z}})", z)
        esperar(2500)
        foto(pag, f"fotos-2d-z{z:g}")
        print("fotos 2d", z, flush=True)
    pag.evaluate("window.__h.setTresD(true)")
    esperar(3500)
    for z in (17.2, 19.5):
        pag.evaluate(f"z => {m}.jumpTo({{zoom: z}})", z)
        esperar(2500)
        foto(pag, f"fotos-3d-z{z:g}")
        print("fotos 3d", z, flush=True)
    # fotogramas del zoom (modo 2D, como en el móvil lejos): 12 -> 17
    pag.evaluate("window.__h.setTresD(false)")
    pag.evaluate(f"{m}.jumpTo({{zoom: 12, pitch: 0}})")
    esperar(3000)
    pag.evaluate(f"{m}.easeTo({{zoom: 17, duration: 1800}})")
    for i in range(4):
        esperar(300)
        foto(pag, f"zoom-sube-{i}")
        print("sube", i, round(pag.evaluate(f"{m}.getZoom()"), 2), flush=True)
    esperar(2500)
    pag.evaluate(f"{m}.easeTo({{zoom: 12, duration: 1800}})")
    for i in range(4):
        esperar(300)
        foto(pag, f"zoom-baja-{i}")
        print("baja", i, round(pag.evaluate(f"{m}.getZoom()"), 2), flush=True)
    esperar(2500)
    pag.evaluate(f"{m}.jumpTo({{zoom: 10}})")
    esperar(2500)
    foto(pag, "minzoom-10")
    print("minzoom", pag.evaluate(f"{m}.getZoom()"), pag.evaluate(f"{m}.getMinZoom()"), flush=True)
