# -*- coding: utf-8 -*-
"""Inclinar con dos dedos (CDP, toques de verdad) desde 3D y desde 2D: ¿a qué modo llega el mapa y cuándo?
GESTOS=40:3d,20:3d,40:2d,-30:2d  (dy en px por los dos dedos : modo inicial)  SALIDA=carpeta"""
import os

from pw import URL, abrir, esperar, foto

GESTOS = os.environ.get("GESTOS", "60:3d,120:3d,60:2d").split(",")


def dedos(cdp, tipo, ys):
    pts = [{"x": 130, "y": ys, "id": 1}, {"x": 260, "y": ys, "id": 2}] if tipo != "touchEnd" else []
    cdp.send("Input.dispatchTouchEvent", {"type": tipo, "touchPoints": pts})


for g in GESTOS:
    dy, modo = g.split(":")
    with abrir(f"{URL}&nivel=5&tresd={1 if modo == '3d' else 0}", cpu=2) as pag:
        cdp = pag.context.new_cdp_session(pag)
        esperar(4000)
        pag.evaluate("window.__sagaMapa.jumpTo({zoom: 16})")
        esperar(2500)
        m = lambda: pag.evaluate("() => ({pitch: Math.round(window.__sagaMapa.getPitch()*10)/10, tresD: window.__h.estado().tresD, mov: window.__sagaMapa.isMoving()})")
        print("inicio", g, m())
        y = 400
        dedos(cdp, "touchStart", y)
        for i in range(12):
            y += int(dy) / 12
            dedos(cdp, "touchMove", y)
            esperar(40)
        print("antes de soltar", m())
        dedos(cdp, "touchEnd", y)
        for t in (100, 300, 700, 1500):
            esperar(t if t == 100 else t - [100, 300, 700, 1500][[100, 300, 700, 1500].index(t) - 1])
            print(f"+{t} ms", m())
        foto(pag, f"gesto-{modo}-{dy}")
