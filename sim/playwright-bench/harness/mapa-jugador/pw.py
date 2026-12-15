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
def abrir(url, cpu=4, init=None):
    t0 = time.time()
    with sync_playwright() as p:
        # GPU=1: la tarjeta de verdad (D3D11), unas 20 veces más rápida que SwiftShader; sólo se lee el lienzo (nada de page.screenshot).
        gpu = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] if os.environ.get("GPU") == "1" else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
        nav = p.chromium.launch(headless=True, args=gpu)
        try:
            movil = dict(p.devices["iPhone 14"])
            if os.environ.get("DPR"):  # DPR=1: un lienzo de 390x844 en vez de 1170x2532 (mucho más rápido; las medidas salen en px CSS)
                movil["device_scale_factor"] = float(os.environ["DPR"])
            ctx = nav.new_context(**movil, service_workers="block")
            pag = ctx.new_page()
            if cpu > 1:
                ctx.new_cdp_session(pag).send("Emulation.setCPUThrottlingRate", {"rate": cpu})
            pag.on("pageerror", lambda e: print("[pageerror]", str(e)[:300]))
            pag.on("console", lambda m: print("[consola]", m.text[:200]) if m.type == "error" else None)
            if init:
                pag.add_init_script(init)  # 16/12: código que corre antes que la página (grabadoras desde el primer fotograma)
            pag.goto(url, wait_until="load")
            pag.wait_for_function("window.__sagaMapa && window.__h", timeout=60000)
            pag.evaluate("window.__errores = []; window.__sagaMapa.on('error', e => window.__errores.push(String(e.error && e.error.message || e.error).slice(0, 160)))")
            ocultar = pag.get_by_text("Ocultar", exact=True)
            if ocultar.count():  # el panel de depuración (?depurar-mapa) tapa medio mapa
                ocultar.first.evaluate("e => e.click()")
            yield pag
        finally:
            nav.close()
            print("duracion", round(time.time() - t0), "s")


def esperar(ms):
    time.sleep(ms / 1000)


def foto(pag, nombre):
    pag.screenshot(path=str(SALIDA / f"{nombre}.png"))
