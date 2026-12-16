# -*- coding: utf-8 -*-
"""16/12: capturas del mapa a varios zooms (3D p60 o 2D) para ver numeros de nodo, grupo de jugadores y alturas de los postes."""
import os
from pathlib import Path
from pw import URL, abrir, esperar
SAL = Path(os.environ.get("SALIDA", "out/nodo_16_12/zs")); SAL.mkdir(parents=True, exist_ok=True)
ZS = [float(z) for z in os.environ.get("ZS", "11.5,12.5,13,13.5,14,15,15.9,16.5").split(",")]
P = int(os.environ.get("P", "60")); PRE = os.environ.get("PRE", "z")
with abrir(f"{URL}&esc={os.environ.get('ESC','nodo13')}&yonodo=1&ajeno={os.environ.get('AJENO','1')}&nivel={os.environ.get('NIVEL','4')}&tresd={'1' if P else '0'}", cpu=1) as pag:
    esperar(6000)
    c = pag.evaluate("() => window.__h.yo()")
    pag.evaluate("([c, p]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: 18, pitch: p, bearing: 0 }); return 0 }", [c, P])
    esperar(20000 if P else 5000)
    pag.evaluate("() => { for (const b of document.querySelectorAll('button')) if (b.textContent === 'Copiar') { let e = b; while (e.parentElement && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).position !== 'absolute') e = e.parentElement; e.style.visibility = 'hidden' } return 0 }")
    for z in ZS:
        pag.evaluate("([c, z, p]) => { window.__sagaMapa.jumpTo({ center: [c.lon, c.lat], zoom: z, pitch: p, bearing: 0 }); return 0 }", [c, z, P])
        esperar(2500)
        pag.screenshot(path=str(SAL / f"{PRE}{z:05.2f}.png"), timeout=60000)
