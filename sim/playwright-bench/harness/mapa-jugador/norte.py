# -*- coding: utf-8 -*-
"""21/12 (iPhone: «todos hacia el norte»): con la siembra real (esc=siembra7, 3 al sur) y la foto en tu sitio, ¿dónde se dibuja cada uno?"""
import os
from pathlib import Path
from pw import URL, abrir, esperar

SAL = Path(os.environ.get("SALIDA", "out/norte"))
LEER = r"""() => {
  const P = window.__sagaPos(), kLon = 111320 * Math.cos((P.yo.real.lat * Math.PI) / 180)
  const xy = (q) => [Math.round((q.lon - P.yo.real.lon) * kLon * 10) / 10, Math.round((q.lat - P.yo.real.lat) * 111320 * 10) / 10]
  return Object.keys(P).filter((c) => P[c].dibujo).map((c) => [c, xy(P[c].real), xy(P[c].dibujo)])
}"""
SAL.mkdir(parents=True, exist_ok=True)
with abrir(f"{URL}&nivel=9&tresd=1&esc=siembra7&campo=1&mx=1&fotos={os.environ.get('FOTOS', '2')}", cpu=1) as pag:
    pag.wait_for_function("window.__sagaAvatares && window.__sagaAvatares()", timeout=60000)
    c = pag.evaluate("() => { const y = window.__h.yo(); return [y.lon, y.lat] }")
    for z, p, g in [(19.5, 60, 0), (19, 60, 0), (18.5, 60, 0), (18, 60, 0), (17, 60, 0)]:
        pag.evaluate("([c, z, p, g]) => { window.__sagaMapa.jumpTo({ center: c, zoom: z, pitch: p, bearing: g }); return 0 }", [c, z, p, g])
        pag.wait_for_function("!window.__sagaMapa.isMoving() && window.__sagaMapa.areTilesLoaded()", timeout=30000)
        esperar(2500)
        print(f"z{z} p{p} b{g}")
        for k, r, d in pag.evaluate(LEER):
            print(f"  {k:7s} real E{r[0]:+6.1f} N{r[1]:+6.1f}   dibujo E{d[0]:+6.1f} N{d[1]:+6.1f}")
        pag.screenshot(path=str(SAL / f"z{z}_b{g}.png"))
