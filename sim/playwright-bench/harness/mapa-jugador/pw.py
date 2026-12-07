# -*- coding: utf-8 -*-
"""Utilidad de los guiones del arnés del mapa del jugador: UN Chromium con perfil iPhone 14 y CPU x4.

El arnés lo sirve vite (vite.config.mjs; RETARDO_TESELAS=ms). Variables: SALIDA (carpeta de capturas), ARNES (dirección).
"""
import contextlib
import os
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

SALIDA = Path(os.environ.get("SALIDA", "out/mapa-jugador"))
SALIDA.mkdir(parents=True, exist_ok=True)
URL = os.environ.get("ARNES", "http://127.0.0.1:18795/index.html?v=1&depurar-mapa=1")


@contextlib.contextmanager
def abrir(url, cpu=4):
    t0 = time.time()
    with sync_playwright() as p:
        nav = p.chromium.launch(headless=True, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        try:
            ctx = nav.new_context(**p.devices["iPhone 14"], service_workers="block")
            pag = ctx.new_page()
            if cpu > 1:
                ctx.new_cdp_session(pag).send("Emulation.setCPUThrottlingRate", {"rate": cpu})
            pag.on("pageerror", lambda e: print("[pageerror]", str(e)[:300]))
            pag.on("console", lambda m: print("[consola]", m.text[:200]) if m.type == "error" else None)
            pag.goto(url, wait_until="load")
            pag.wait_for_function("window.__sagaMapa && window.__h", timeout=60000)
            pag.evaluate("window.__errores = []; window.__sagaMapa.on('error', e => window.__errores.push(String(e.error && e.error.message || e.error).slice(0, 160)))")
            ocultar = pag.get_by_text("Ocultar", exact=True)
            if ocultar.count():  # el panel de depuración (?depurar-mapa) tapa medio mapa
                ocultar.first.click()
            yield pag
        finally:
            nav.close()
            print("duracion", round(time.time() - t0), "s")


def esperar(ms):
    time.sleep(ms / 1000)


def foto(pag, nombre):
    pag.screenshot(path=str(SALIDA / f"{nombre}.png"))
