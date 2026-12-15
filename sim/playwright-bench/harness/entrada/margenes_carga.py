# -*- coding: utf-8 -*-
"""Márgenes de la pantalla de carga: barra, previsión, tarjeta de permisos y sus botones, en 375×667, 390×844 y 430×932.

Uso (con el servidor del ensayo: sim/playwright-bench/entorno_limpio.ps1, que fija SAGA_ENSAYO):
  python margenes_carga.py [SALIDA]
Variables: SAGA_BASE_URL (http://127.0.0.1:8790). Falla si algo se sale de la ventana o si la previsión o la tarjeta no
quedan centradas con la barra (márgenes izquierdo y derecho iguales, ±1 px)."""
import json
import os
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("SAGA_BASE_URL", "http://127.0.0.1:8790")
DATOS = json.loads((Path(os.environ["SAGA_ENSAYO"]) / "ensayo.json").read_text(encoding="utf-8"))
JUGADOR = os.environ.get("JUGADOR", "ENS01")
SALIDA = Path(sys.argv[1] if len(sys.argv) > 1 else "out/margenes_carga")
SALIDA.mkdir(parents=True, exist_ok=True)

ahora = int(time.time() * 1000)
h0 = ahora - ahora % 3600000 + 3600000
CIELOS = ["nubes", "nubes", "sol", "lluvia", "lluvia", "nubes"]
TIEMPO = {
    "disponible": True, "actualizado": ahora, "fuente": "estacion",
    "ahora": {"temp": 13, "viento": 12, "racha": 30, "dir": 225, "cielo": "nubes"},
    "horas": [{"hora": h0 + i * 3600000, "temp": [13, 14, 15, 14, 13, 13][i], "cielo": c, "prob_lluvia": 80 if c == "lluvia" else 10,
               "lluvia_mm": 1.5 if c == "lluvia" else 0, "racha": 30} for i, c in enumerate(CIELOS)],
    "avisos": [],
}
MIDE = r"""() => {
  const W = innerWidth, cosas = [];
  const m = (n, e) => { if (!e) return; const r = e.getBoundingClientRect(); cosas.push([n, Math.round(r.left * 10) / 10, Math.round((W - r.right) * 10) / 10]) };
  m('barra', document.querySelector('[data-saga-carga-barra]'));
  m('tiempo', document.querySelector('[data-saga-tiempo="prevision"]'));
  m('permisos', document.querySelector('[data-saga-anim="prep-tarjeta"]'));
  document.querySelectorAll('[data-saga-anim="prep-tarjeta"] button').forEach((b) => m('boton ' + b.innerText.trim(), b));
  ['viento', 'atribucion'].forEach((k) => m('tiempo ' + k, document.querySelector('[data-saga-tiempo="' + k + '"]')));
  return { W, scrollW: document.documentElement.scrollWidth, cosas } }"""

fallos = []
with sync_playwright() as pw:
    nav = pw.chromium.launch()
    for ancho, alto in [(375, 667), (390, 844), (430, 932)]:
        ctx = nav.new_context(viewport={"width": ancho, "height": alto}, device_scale_factor=3, is_mobile=True, has_touch=True,
                              locale="es-ES", timezone_id="Europe/Madrid")
        ctx.add_cookies([{"name": DATOS["cookie"], "value": DATOS["tokens"][JUGADOR], "url": BASE}])
        # Como en iPhone: el movimiento se pide con requestPermission (queda «Permitir» hasta pulsarlo).
        ctx.add_init_script(f"try{{localStorage.setItem('saga_remembered_player','{JUGADOR}');localStorage.setItem('saga:personaje:{JUGADOR}','explorador')}}catch(e){{}};"
                            "const f=async()=>'granted';if(window.DeviceOrientationEvent)DeviceOrientationEvent.requestPermission=f;"
                            "if(window.DeviceMotionEvent)DeviceMotionEvent.requestPermission=f;")
        pag = ctx.new_page()
        pag.route("**/api/tiempo", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(TIEMPO)))
        cdp = ctx.new_cdp_session(pag)
        cdp.send("Network.enable")
        # red lenta: la carga se queda al principio, con los permisos por dar
        cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 150, "downloadThroughput": 40000, "uploadThroughput": 40000})
        pag.goto(f"{BASE}/player/{JUGADOR}", wait_until="commit")
        pag.wait_for_selector('[data-saga-anim="prep-tarjeta"]', timeout=120000)
        pag.wait_for_timeout(2500)
        r = pag.evaluate(MIDE)
        pag.screenshot(path=str(SALIDA / f"{ancho}x{alto}.png"))
        ctx.close()
        print(f"{ancho}x{alto}  scrollWidth {r['scrollW']}")
        barra = next((c for c in r["cosas"] if c[0] == "barra"), None)
        tarjeta = next((c for c in r["cosas"] if c[0] == "permisos"), None)
        for nombre, izq, der in r["cosas"]:
            print(f"   {nombre:28s} izq {izq:6.1f}  der {der:6.1f}")
            if izq < 0 or der < 0:
                fallos.append(f"{ancho}: {nombre} se sale")
            if nombre.startswith("boton") and tarjeta and (izq < tarjeta[1] or der < tarjeta[2]):
                fallos.append(f"{ancho}: {nombre} se sale de la tarjeta")
            caja = next((c for c in r["cosas"] if c[0] == "tiempo"), None)
            if nombre.startswith("tiempo ") and caja and (izq < caja[1] or der < caja[2]):
                fallos.append(f"{ancho}: {nombre} se sale de la previsión")
            if nombre in ("tiempo", "permisos") and abs(izq - der) > 1:
                fallos.append(f"{ancho}: {nombre} descentrado ({izq} / {der})")
            if nombre in ("tiempo", "permisos") and barra and (izq < barra[1] - 1 or der < barra[2] - 1):
                fallos.append(f"{ancho}: {nombre} más ancho que la barra")
        if r["scrollW"] > ancho:
            fallos.append(f"{ancho}: la página se desplaza a lo ancho ({r['scrollW']})")
    nav.close()

print("\n".join(fallos) or "OK: todo dentro y centrado")
sys.exit(1 if fallos else 0)
