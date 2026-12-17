# -*- coding: utf-8 -*-
"""16/12: UNA apertura en frío de la app (la de despliegue_carga.py, sin los despliegues): serie de la barra con marcas de tiempo, con la CPU
limitada (CPU=4, como un iPhone) y la red con retardo (RETARDO_MS por petición de /map-tiles, /assets y /api). Imprime la serie, los problemas
(`analizar`: retrocesos, saltos, mesetas) y la meseta más larga de la cifra (s). Capturas de la carga: CAPTURAS=prefijo.

  python carga_serie.py DIST [SEGUNDOS]      (DIST: `vite build --outDir DIST` de la app)
"""
import json
import os
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

import despliegue_carga as D

sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def meseta_mas_larga(serie):
    """Lo más que estuvo la cifra sin cambiar con la carga delante (s) y en qué cifra."""
    mejor = (0.0, None)
    ini = None
    for e in serie:
        if e["pct"] is None or not e["carga"]:
            ini = None
            continue
        if ini is None or ini[1] != e["pct"]:
            ini = (e["t"], e["pct"])
        if e["t"] - ini[0] > mejor[0]:
            mejor = (round(e["t"] - ini[0], 1), e["pct"])
    return mejor


def main(dist, segundos):
    datos = Path(tempfile.mkdtemp(prefix="carga-serie-"))
    import subprocess
    D.poner_dist(dist)
    subprocess.run([sys.executable, str(D.RAIZ / "sim" / "ensayo" / "servidor.py"), "--datos", str(datos), "--sembrar", "--jugadores", "2", "--semilla", "1", "--nodos", "4"],
                   check=True, cwd=str(D.RAIZ), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    d = json.loads((datos / "ensayo.json").read_text(encoding="utf-8"))
    srv = D.servidor(datos, os.environ.get("VERSION", "6.12.65"))
    try:
        with sync_playwright() as pw:
            nav_ = pw.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] if os.environ.get("GPU") == "1" else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
            movil = dict(pw.devices["iPhone 14"])
            ctx = nav_.new_context(**movil, locale="es-ES", timezone_id="Europe/Madrid")
            ctx.add_cookies([{"name": d["cookie"], "value": d["tokens"][D.JUGADOR], "url": D.BASE}])
            ctx.add_init_script(D.INIT)
            page = ctx.new_page()
            cpu = float(os.environ.get("CPU", "4"))
            if cpu > 1:
                ctx.new_cdp_session(page).send("Emulation.setCPUThrottlingRate", {"rate": cpu})
            retardo = float(os.environ.get("RETARDO_MS", "0")) / 1000
            if retardo:
                def lento(ruta):
                    time.sleep(retardo)
                    ruta.continue_()
                page.route("**/map-tiles/**", lento)
                page.route("**/dem-tiles/**", lento)
            page.route("**/api/tiempo", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(D.TIEMPO())))
            nav = {"n": 0}
            page.on("load", lambda *_: nav.__setitem__("n", nav["n"] + 1))
            capturas = os.environ.get("CAPTURAS")
            if capturas:
                Path(capturas).parent.mkdir(parents=True, exist_ok=True)
            nombre, serie = D.apertura(page, "frio", segundos, nav, capturas=capturas)
            problemas = D.analizar(nombre, serie)
            print("MESETA_MAS_LARGA", meseta_mas_larga(serie))
            print("PROBLEMAS", problemas or "ninguno")
            nav_.close()
    finally:
        D.parar(srv)
        import shutil
        shutil.rmtree(datos, ignore_errors=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 120)
