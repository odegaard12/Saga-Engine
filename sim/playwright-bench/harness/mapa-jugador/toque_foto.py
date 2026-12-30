# -*- coding: utf-8 -*-
"""29/12: ¿se abre la foto al tocarla, y sólo ahí? La de campo y la de un nodo, en 2D (dónde se ve la miniatura se saca de la diferencia con su capa apagada) y en 3D
(el marco de la pieza), con varios zooms y rumbos. Toca el centro, cerca de dos esquinas y un punto de fuera; lee en `__fotosAbiertas` qué abrió el mapa.
  GPU=1 DPR=2 T3=0|1 ESCENA=campo|nodo ZS=17,18.6,19.3 RS=0,90,180,270 python toque_foto.py      (sale con 1 si algún toque no acierta)"""
import io
import os
import sys

from PIL import Image, ImageChops
from pw import URL, abrir, esperar

E = os.environ.get
TRES = E("T3", "0") == "1"
CAMPO = E("ESCENA", "campo") == "campo"
CAPA = "saga-fotos-capa" if CAMPO else "saga-fotos-nodo-capa"


def cerrar(pag):
    """Quita la burbuja o la ficha que abrió el toque anterior (en una persona de al lado): taparía la foto."""
    pag.keyboard.press("Escape")
    pag.evaluate("() => { document.querySelectorAll('.maplibregl-popup').forEach((p) => p.remove()); window.__fotosAbiertas = null; return 0 }")
    esperar(350)


def caja(pag, dpr):
    """La caja (px CSS) de la foto que se ve."""
    if TRES:
        return pag.evaluate("() => { const r = window.__sagaMapa.getCanvas().getBoundingClientRect(), c = window.__sagaCarteles().diagnostico().find((c) => c.marco)?.marco; return c ? [r.left + c.x0, r.top + c.y0, r.left + c.x1, r.top + c.y1] : null }")
    con = Image.open(io.BytesIO(pag.screenshot())).convert("RGB")
    # Con un filtro: la visibilidad y la opacidad las repone el propio mapa en el siguiente fotograma.
    antes = pag.evaluate("(c) => { const m = window.__sagaMapa, f = m.getFilter(c) ?? null; m.setFilter(c, ['==', ['get', 'id'], '-']); return f }", CAPA)
    esperar(500)
    sin = Image.open(io.BytesIO(pag.screenshot())).convert("RGB")
    pag.evaluate("([c, f]) => { window.__sagaMapa.setFilter(c, f); return 0 }", [CAPA, antes])
    esperar(700)
    b = ImageChops.difference(con, sin).convert("L").point(lambda v: 255 if v > 24 else 0).getbbox()
    return [v / dpr for v in b] if b else None


mal, tocadas = [], 0
extra = "campo=1&fotos=2&fn=12" if CAMPO else "fotos=4"
with abrir(f"{URL}&nivel=9&tresd={int(TRES)}&esc={E('ESC', '1')}&seguir=0&{extra}", cpu=1) as pag:
    pag.add_style_tag(content="[data-saga-depurar-mapa]{display:none!important}")
    # Al abrir, el mapa se adelanta las vistas moviendo la cámara con el lienzo invisible: hasta que acaba no hay nada que tocar.
    esperar(5000)
    pag.wait_for_function("window.__sagaMapa.getCanvas().style.opacity !== '0'", timeout=30000)
    esperar(3000)  # y que se asienten los retratos: moviéndose, la diferencia entre capturas no es sólo la foto
    c = pag.evaluate("(campo) => { const y = campo ? window.__h.foto() : window.__h.nodos()[9]; return [y.lon, y.lat] }", CAMPO)
    if TRES:  # la pieza sólo tiene marco con el sitio a la vista
        pag.evaluate("(c) => { window.__h.setSeguir(false); window.__sagaMapa.jumpTo({ center: c, zoom: 18, pitch: 60 }); return 0 }", c)
        pag.wait_for_function("window.__sagaCarteles?.()?.diagnostico().some((c) => c.marco)", timeout=45000)
    ancho, alto, dpr = pag.evaluate("() => [innerWidth, innerHeight, devicePixelRatio]")
    for z in [float(v) for v in E("ZS", "17,18.6,19.3").split(",")]:
        for rumbo in [float(v) for v in E("RS", "0,90,180,270").split(",")]:
            pag.evaluate("([c, z, p, b]) => { window.__h.setSeguir(false); window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: b }); return 0 }", [c, z, 60 if TRES else 0, rumbo])
            cerrar(pag)
            esperar(1500)
            b = caja(pag, dpr)
            if not b:
                print("MAL", f"z{z:g} r{rumbo:g}: no se ve la foto", flush=True)
                mal.append((z, rumbo, "no se ve"))
                continue
            x0, y0, x1, y1 = b
            mx, my, dx, dy = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 0.32, (y1 - y0) * 0.32
            for nombre, x, y in [("centro", mx, my), ("arriba izq", mx - dx, my - dy), ("abajo der", mx + dx, my + dy), ("fuera", x1 + 34, y1 + 34)]:
                if not (0 < x < ancho and 0 < y < alto):
                    continue
                cerrar(pag)
                pag.mouse.click(x, y)
                esperar(120)
                ab = pag.evaluate("window.__fotosAbiertas")
                tocadas += nombre != "fuera"
                bien = bool(ab) != (nombre == "fuera")
                print("ok " if bien else "MAL", f"z{z:g} r{rumbo:g} {nombre} ({x:.0f},{y:.0f}) caja {x1 - x0:.0f}x{y1 - y0:.0f}", ab, flush=True)
                if not bien:
                    mal.append((z, rumbo, nombre))
                    if E("CAP"):  # carpeta donde dejar la captura de cada fallo
                        pag.screenshot(path=f"{E('CAP')}/toque_mal_{z:g}_{rumbo:g}_{nombre.replace(' ', '_')}.png")
    print("tocadas:", tocadas, "fallos:", mal)
    sys.stdout.flush()
    os._exit(1 if mal or not tocadas else 0)
