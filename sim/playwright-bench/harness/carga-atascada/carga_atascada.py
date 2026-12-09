# -*- coding: utf-8 -*-
"""09/12: la barra de descarga que se queda parada. iPhone simulado, arranque en frío, red lenta y un recurso que se cuelga.

Uso: python carga_atascada.py ETIQUETA [SEGUNDOS]
Variables: BASE (http://127.0.0.1:18802: el proxy de proxy_fallos.py), TOKEN (fichero de ../entrada/servidor.py),
SALIDA (capturas), RED (kbps, 0 = sin límite), TOCAR (segundos entre «Permitir»; 3 por defecto).

Cada segundo mira la pantalla de carga y apunta: el %, el texto de debajo de la barra, si ofrece «Entrar…», y el segundo
en que la app dejó de enseñarla (entró al juego). Al final imprime un resumen JSON: segundo de entrada, la parada más
larga de la cifra (segundos sin cambiar) y si hubo explicación en pantalla durante esa parada."""
import json
import os
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:18802")
SALIDA = Path(os.environ.get("SALIDA", "out/carga-atascada"))
SALIDA.mkdir(parents=True, exist_ok=True)
tok = json.loads(Path(os.environ["TOKEN"]).read_text(encoding="utf-8"))
JUGADOR = tok["nombres"][0]
RED = int(os.environ.get("RED", "0"))
TOCAR = int(os.environ.get("TOCAR", "3"))
ETIQUETA = sys.argv[1] if len(sys.argv) > 1 else "caso"
DURACION = int(sys.argv[2]) if len(sys.argv) > 2 else 120

INIT = """
(() => {
  try { localStorage.setItem('saga:personaje:%s', 'explorador'); } catch (e) {}
  const pos = { coords: { latitude: 42.6, longitude: -8.7, accuracy: 12 }, timestamp: Date.now() };
  Object.defineProperty(navigator, 'geolocation', { value: {
    getCurrentPosition(ok) { setTimeout(() => ok({ ...pos, timestamp: Date.now() }), 50); },
    watchPosition(ok) { setTimeout(() => ok({ ...pos, timestamp: Date.now() }), 50); return 1; },
    clearWatch() {},
  }, configurable: true });
  const md = navigator.mediaDevices || {};
  Object.defineProperty(navigator, 'mediaDevices', { value: { ...md, getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() {} }] }) }, configurable: true });
  const O = window.DeviceOrientationEvent || function () {};
  O.requestPermission = () => Promise.resolve('granted');
  window.DeviceOrientationEvent = O;
})();
""" % JUGADOR

LEER = """
() => {
  const texto = document.body.innerText.replace(/\\s+/g, ' ');
  const carga = document.querySelector('[data-saga-anim="pantalla-de-carga"]');
  return {
    pct: (texto.match(/(\\d{1,3}) ?%/) || [])[1] || null,
    carga: Boolean(carga),
    continuar: Boolean(carga && carga.hasAttribute('data-continuar')),
    entrar: (texto.match(/(Entrar ya|Entrar igualmente)/) || [])[0] || null,
    reintenta: /(eintent|sin avance|se sigue|segundo plano)/i.test(texto),
    mapa: Boolean(document.querySelector('canvas.maplibregl-canvas')),
    texto: texto.slice(0, 400),
  };
}
"""


def main():
    t0 = time.time()
    muestras = []
    with sync_playwright() as p:
        nav = p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = nav.new_context(**p.devices["iPhone 14"])
        ctx.add_cookies([{"name": "saga_player_session", "value": tok["tokens"][JUGADOR], "url": BASE}])
        ctx.add_init_script(INIT)
        pag = ctx.new_page()
        cdp = ctx.new_cdp_session(pag)
        if RED:
            cdp.send("Network.enable")
            cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 150, "downloadThroughput": RED * 1024 / 8, "uploadThroughput": RED * 1024 / 8})
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        pag.on("pageerror", lambda e: print("[pageerror]", str(e)[:200]))
        pag.goto(f"{BASE}/player/{JUGADOR}", wait_until="domcontentloaded")
        visto_carga = False
        entrada_s = None
        for seg in range(DURACION):
            try:
                e = pag.evaluate(LEER)
            except Exception as ex:  # navegación en curso
                e = {"error": str(ex)[:60]}
            e["s"] = seg
            muestras.append(e)
            if e.get("carga"):
                visto_carga = True
            if visto_carga and entrada_s is None and (not e.get("carga") or e.get("continuar")):
                entrada_s = seg
                print(f"t={seg:3d}s ENTRADA (pantalla de carga fuera o en «continuar»)", json.dumps({k: e[k] for k in ('pct', 'mapa')}))
                pag.screenshot(path=str(SALIDA / f"{ETIQUETA}-entrada.png"))
            if seg % 10 == 0:
                print(f"t={seg:3d}s", json.dumps({k: v for k, v in e.items() if k not in ('texto', 's')}, ensure_ascii=False))
                if seg >= 120:
                    print("    texto:", e.get("texto"))
            if seg in (20, 50, 90, 150, 200):
                pag.screenshot(path=str(SALIDA / f"{ETIQUETA}-{seg:03d}.png"))
            if TOCAR and seg >= 6 and seg % TOCAR == 0:
                boton = pag.get_by_role("button", name="Permitir").first
                if boton.count() and boton.is_visible() and boton.is_enabled():
                    try:
                        boton.click(timeout=2000)
                    except Exception:
                        pass
            if entrada_s is not None and seg >= entrada_s + 8:
                break
            time.sleep(1)
        nav.close()
    # La parada más larga de la cifra mientras la pantalla de carga estaba a la vista y sin entrar.
    paradas, desde, ultima = [], None, None
    for m in muestras:
        if not m.get("carga") or m.get("continuar"):
            continue
        if m.get("pct") != ultima:
            ultima, desde = m.get("pct"), m["s"]
        paradas.append((m["s"] - (desde or m["s"]), m.get("reintenta"), m.get("entrar")))
    mayor = max(paradas, key=lambda p: p[0], default=(0, None, None))
    resumen = {
        "caso": ETIQUETA,
        "entrada_s": entrada_s,
        "duracion_s": round(time.time() - t0),
        "parada_mas_larga_s": mayor[0],
        "explicacion_en_pantalla": any(r for _, r, _ in paradas if r),
        "ofrecio_entrar": any(en for _, _, en in paradas if en),
        "pct_final_en_carga": next((m.get("pct") for m in reversed(muestras) if m.get("carga")), None),
    }
    print("RESUMEN", json.dumps(resumen, ensure_ascii=False))


main()
