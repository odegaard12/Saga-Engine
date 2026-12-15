# -*- coding: utf-8 -*-
"""15/12 (noche): capturas del orden real con el inflado: c15 y c5, 3D a z17/18/19/19,5 con p45/p60 y giro 0/90/180, y 2D a z18,5;
por vista, cuántos se ven en pantalla. Salida: out/cuerpos_15_12/orden_*.png y orden.json.  GPU=1 ESCS=c15,c5 python orden.py"""
import json
import os

from cuerpos import SAL, captura, reposo
from pw import URL, abrir, esperar

ESCS = os.environ.get("ESCS", "c15,c5").split(",")
VISTAS = [(z, p, g) for z in (17, 18, 19, 19.5) for p in (45, 60) for g in (0, 90, 180)]
EN_PANTALLA = r"""() => { const m = window.__sagaMapa, P = window.__sagaPos(), W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight
  const k = Object.keys(P).filter((k) => !k.startsWith('grupo:') && P[k].dibujo)
  return { total: k.length, enPantalla: k.filter((c) => { const p = m.project([P[c].dibujo.lon, P[c].dibujo.lat]); return p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H }).length } }"""


def main():
    SAL.mkdir(parents=True, exist_ok=True)
    filas = []
    for esc in ESCS:
        for tres, vistas in ((True, VISTAS), (False, [(18.5, 0, 0)])):
            with abrir(f"{URL}&nivel=9&tresd={1 if tres else 0}&esc={esc}&campo=1&mx=1", cpu=1) as pag:
                pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
                c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
                if tres:
                    esperar(15000)
                for z, p, g in vistas:
                    pag.evaluate("([c, z, p, g]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: g }); return 0 }", [c, z, p, g])
                    reposo(pag, 2500)
                    k = f"orden_{esc}_{'3d' if tres else '2d'}_z{z:g}_p{p:g}_g{g:g}"
                    fila = {"vista": k, **pag.evaluate(EN_PANTALLA)}
                    filas.append(fila)
                    print(json.dumps(fila), flush=True)
                    captura(pag, k)
    (SAL / "orden.json").write_text(json.dumps(filas, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
