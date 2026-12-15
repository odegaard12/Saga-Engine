# -*- coding: utf-8 -*-
"""Capturas de las maquetas de la pantalla de carga (carga_propuestas.html) a 390×844 y 375×667, en tres momentos.
Uso: python -m http.server 8798 (en la raíz del repo) y luego  python capturar.py SALIDA [BASE]
Avisa si algo queda fuera de la ventana (ancho o alto) o si un botón mide menos de 44 px."""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SALIDA = Path(sys.argv[1])
SALIDA.mkdir(parents=True, exist_ok=True)
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8798"
REVISA = r"""() => {
  const W = innerWidth, H = innerHeight, mal = [];
  document.querySelectorAll('.pantalla *').forEach((e) => {
    const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') return;
    if (r.left < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) mal.push('fuera: ' + (e.className || e.tagName) + ' ' + Math.round(r.bottom));
    if (e.tagName === 'BUTTON' && e.textContent.trim() && r.height < 44) mal.push('botón bajo: ' + e.textContent.trim() + ' ' + Math.round(r.height));
  });
  return mal }"""

with sync_playwright() as pw:
    nav = pw.chromium.launch()
    for ancho, alto in [(390, 844), (375, 667)]:
        ctx = nav.new_context(viewport={"width": ancho, "height": alto}, device_scale_factor=3, is_mobile=True, has_touch=True, locale="es-ES")
        pag = ctx.new_page()
        for p in "ABC":
            for m in ("inicio", "mitad", "fin"):
                pag.goto(f"{BASE}/sim/playwright-bench/maquetas/carga_propuestas.html?p={p}&m={m}")
                pag.wait_for_load_state("networkidle")
                mal = pag.evaluate(REVISA)
                pag.screenshot(path=str(SALIDA / f"{p}_{alto}_{m}.png"))
                print(f"{p} {ancho}x{alto} {m}: {'OK' if not mal else '; '.join(mal[:6])}")
        ctx.close()
    nav.close()
