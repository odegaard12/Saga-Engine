# -*- coding: utf-8 -*-
"""Serie de porcentajes de la barra de carga y peticiones de permiso, en una entrada en frío y en segundas aperturas.

  SAGA_BASE_URL=http://127.0.0.1:8790 python carga_barra.py [jugador]

Anota cada 100 ms el `aria-valuenow` de la barra y cada llamada a getUserMedia / requestPermission (movimiento, falso
como en iOS) / geolocalización / notificaciones / storage.persist, con la cifra que se veía en ese momento.
Falla si la barra empieza por encima de 20, retrocede, o si un permiso se pide más de una vez por apertura.
"""
import json
import sys
import time

from playwright.sync_api import sync_playwright

import movil
from movil import Movil

REGISTRO = r"""
(() => {
  window.__serie = []; window.__perm = []
  const pct = () => { const b = document.querySelector('[role="progressbar"]'); return b ? b.getAttribute('aria-valuenow') : null }
  const t0 = Date.now()
  const nota = (q) => window.__perm.push([Date.now() - t0, q, pct()])
  setInterval(() => { const v = pct(); const s = window.__serie; if (!s.length || s[s.length - 1][1] !== v) s.push([Date.now() - t0, v]) }, 100)
  const md = navigator.mediaDevices
  if (md && md.getUserMedia) { const g = md.getUserMedia.bind(md); md.getUserMedia = (c) => { nota('getUserMedia ' + (c && c.audio ? 'audio' : 'video')); return g(c) } }
  // iOS: el permiso de movimiento existe y se pide con requestPermission.
  const f = async () => { nota('requestPermission movimiento'); return 'granted' }
  if (window.DeviceOrientationEvent) window.DeviceOrientationEvent.requestPermission = f
  if (window.DeviceMotionEvent) window.DeviceMotionEvent.requestPermission = f
  const gl = navigator.geolocation
  for (const k of ['getCurrentPosition', 'watchPosition']) { const o = gl[k].bind(gl); gl[k] = (...a) => { nota('geolocation ' + k); return o(...a) } }
  if (window.Notification && Notification.requestPermission) { const o = Notification.requestPermission.bind(Notification); Notification.requestPermission = (...a) => { nota('Notification.requestPermission'); return o(...a) } }
  if (navigator.storage && navigator.storage.persist) { const o = navigator.storage.persist.bind(navigator.storage); navigator.storage.persist = () => { nota('storage.persist'); return o() } }
})()
"""


def apertura(m, nombre, segundos=int(__import__("os").environ.get("SEGUNDOS", "200"))):
    m.page.goto(movil.BASE + "/player/" + m.jugador, wait_until="domcontentloaded")
    fin = time.time() + segundos
    visto = False
    while time.time() < fin:
        time.sleep(1)
        hay = m.page.evaluate("!!document.querySelector('[role=progressbar]')")
        visto = visto or hay
        if visto and not hay:
            time.sleep(4)
            break
    serie = m.page.evaluate("window.__serie")
    perm = m.page.evaluate("window.__perm")
    nums = [int(v) for _, v in serie if v is not None]
    print(f"\n== {nombre} ==")
    print("barra:", " ".join(f"{v}@{t // 100 / 10}s" for t, v in serie if v is not None))
    print("permisos:", json.dumps(perm, ensure_ascii=False))
    problemas = []
    if nums and nums[0] > 20:
        problemas.append(f"arranca en {nums[0]}")
    if any(b < a for a, b in zip(nums, nums[1:])):
        problemas.append("retrocede")
    cuenta = {}
    for _, q, _p in perm:
        cuenta[q] = cuenta.get(q, 0) + 1
    # La ubicación se reinicia en silencio cada 90 s SÓLO con el permiso concedido (puedePedirLaPosicion): no es un aviso.
    problemas += [f"{q} pedido {n} veces" for q, n in cuenta.items() if n > 1 and not q.startswith("geolocation")]
    problemas += [f"{q} pedido con la barra al {p}" for _, q, p in perm if p is not None and int(p) >= 90 and not q.startswith("geolocation")]
    print("PROBLEMAS:", problemas or "ninguno")
    return problemas


def main(pw):
    jugador = sys.argv[1] if len(sys.argv) > 1 else "ENS01"
    m = Movil(pw, jugador, init_extra=REGISTRO)
    malo = apertura(m, "frio")
    # Carga cortada a mitad (el iPhone cierra la app) y, un rato después, otra apertura en la misma sesión.
    apertura(m, "cortada a los 20 s", segundos=20)
    time.sleep(35)
    malo += apertura(m, "apertura tras la cortada (misma sesion)")
    m.browser.close()
    return 1 if malo else 0


if __name__ == "__main__":
    with sync_playwright() as pw:
        sys.exit(main(pw))
