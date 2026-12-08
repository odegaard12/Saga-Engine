# -*- coding: utf-8 -*-
"""La entrada al juego en un iPhone simulado: arranque en frío, red lenta y permisos que se contestan como en la vida real.

Uso: python entrada.py CASO [SEGUNDOS]
Variables: BASE (http://127.0.0.1:18801), TOKEN (fichero de servidor.py), SALIDA (capturas), RED (kbps, 0 = sin límite).
CASO = geo=<sin|denegado|tarde|ok>,cam=<sin|denegado|tarde|ok>,mov=<sin|denegado|tarde|ok>  (por defecto: todo ok)

Cuenta cada petición de permiso (geolocalización, cámara, movimiento) con su segundo y vuelca, cada segundo, la barra y las
tarjetas que se ven. Los permisos se simulan en la página (init script) porque Chromium headless no enseña avisos."""
import json
import os
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:18801")
SALIDA = Path(os.environ.get("SALIDA", "out/entrada"))
SALIDA.mkdir(parents=True, exist_ok=True)
tok = json.loads(Path(os.environ["TOKEN"]).read_text(encoding="utf-8"))
JUGADOR = tok["nombres"][0]
RED = int(os.environ.get("RED", "0"))
CASO = dict(p.split("=") for p in (sys.argv[1] if len(sys.argv) > 1 else "").split(",") if "=" in p)
DURACION = int(sys.argv[2]) if len(sys.argv) > 2 else 90
TOCAR = int(os.environ.get("TOCAR", "0"))
ENTRADA_LOGIN =os.environ.get("LOGIN") == "1"

INIT = """
(() => {
  const caso = %s;
  const t0 = Date.now();
  try { localStorage.setItem('saga:personaje:%s', 'explorador'); } catch (e) {}
  window.__peticiones = [];
  const reg = (k, extra) => window.__peticiones.push({ s: Math.round((Date.now() - t0) / 100) / 10, k, ...(extra || {}) });
  const respuesta = (modo, ok, ko) => {
    // sin: nunca contesta; denegado: error al instante; tarde: concede a los 12 s; ok: al instante
    if (modo === 'sin') return;
    if (modo === 'denegado') return ko();
    setTimeout(ok, modo === 'tarde' ? 12000 : 50);
  };
  const g = caso.geo || 'ok';
  const pos = { coords: { latitude: 42.6, longitude: -8.7, accuracy: 12, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() };
  const err = () => ({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'denied' });
  let concedidaGeo = g === 'ok';
  const geo = {
    getCurrentPosition(ok, ko) { reg('geo.getCurrentPosition'); respuesta(g, () => { concedidaGeo = true; ok({ ...pos, timestamp: Date.now() }) }, () => ko && ko(err())); },
    watchPosition(ok, ko) { reg('geo.watchPosition'); respuesta(g, () => { concedidaGeo = true; ok({ ...pos, timestamp: Date.now() }) }, () => ko && ko(err())); return Math.floor(Math.random() * 1e6) + 1; },
    clearWatch() {},
  };
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  const consultaOriginal = navigator.permissions && navigator.permissions.query.bind(navigator.permissions);
  if (navigator.permissions) navigator.permissions.query = async (d) => {
    if (d && d.name === 'geolocation') return { state: concedidaGeo ? 'granted' : g === 'denegado' ? 'denied' : 'prompt', addEventListener() {} };
    if (d && (d.name === 'camera' || d.name === 'microphone')) return { state: 'prompt', addEventListener() {} };
    return consultaOriginal(d);
  };
  const flujo = () => ({ getTracks: () => [{ stop() {} }] });
  const md = navigator.mediaDevices || {};
  Object.defineProperty(navigator, 'mediaDevices', { value: { ...md, getUserMedia: (c) => new Promise((res, rej) => {
    reg('getUserMedia', { video: Boolean(c && c.video), audio: Boolean(c && c.audio) });
    respuesta(caso.cam || 'ok', () => res(flujo()), () => rej(Object.assign(new Error('x'), { name: 'NotAllowedError' })));
  }) }, configurable: true });
  const mov = caso.mov || 'ok';
  const Orient = window.DeviceOrientationEvent || function () {};
  Orient.requestPermission = () => new Promise((res, rej) => {
    reg('requestPermission');
    respuesta(mov, () => res('granted'), () => res('denied'));
  });
  window.DeviceOrientationEvent = Orient;
})();
""" % (json.dumps(CASO), JUGADOR)

LEER = """
() => {
  const t = (s) => Array.from(document.querySelectorAll(s)).map((e) => (e.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 160));
  const texto = document.body.innerText.replace(/\\s+/g, ' ');
  return {
    pct: (texto.match(/(\\d{1,3}) ?%/) || [])[1] || null,
    velo: Boolean(document.querySelector('[data-saga-anim="velo"]')),
    carga: Boolean(document.querySelector('[data-saga-anim="pantalla-de-carga"]')),
    conPermisos: Boolean(document.querySelector('[data-con-permisos]')),
    tarjeta: (texto.match(/(Antes de salir|Faltan? [^.·]{0,40}|Todo listo[^.]{0,20})/) || [])[0] || null,
    entrar: (texto.match(/(Entrar ya|Entrar igualmente)/) || [])[0] || null,
    mapa: Boolean(document.querySelector('canvas.maplibregl-canvas')),
    peticiones: (window.__peticiones || []).length,
  };
}
"""


def main():
    t0 = time.time()
    with sync_playwright() as p:
        nav = p.chromium.launch(headless=True, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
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
        pag.goto(f"{BASE}/" if ENTRADA_LOGIN else f"{BASE}/player/{JUGADOR}", wait_until="domcontentloaded")
        if ENTRADA_LOGIN:
            pag.get_by_text(JUGADOR).first.click(timeout=30000)
        ultimo = None
        for seg in range(DURACION):
            try:
                e = pag.evaluate(LEER)
            except Exception as ex:  # navegación en curso
                e = {"error": str(ex)[:60]}
            clave = json.dumps({k: v for k, v in e.items() if k != "peticiones"}, sort_keys=True)
            if clave != ultimo or seg % 10 == 0:
                print(f"t={seg:3d}s", json.dumps(e, ensure_ascii=False))
                ultimo = clave
            # TOCAR=n: el jugador pulsa el primer «Permitir» que ve, cada n segundos (a partir del 8)
            if TOCAR and seg >= 8 and seg % TOCAR == 0:
                boton = pag.get_by_role("button", name="Permitir").first
                if boton.count() and boton.is_visible() and boton.is_enabled():
                    print(f"t={seg:3d}s  [toque] Permitir ->", (boton.inner_text() or "").strip())
                    try:
                        boton.click(timeout=2000)
                    except Exception as ex:
                        print("   (toque fallido:", str(ex).splitlines()[0][:80], ")")
            if seg in (4, 12, 25, 45, 70):
                pag.screenshot(path=str(SALIDA / f"{'-'.join(f'{k}-{v}' for k, v in CASO.items()) or 'ok'}-{seg:02d}.png"))
            time.sleep(1)
        print("peticiones:", json.dumps(pag.evaluate("window.__peticiones"), ensure_ascii=False))
        nav.close()
    print("duracion", round(time.time() - t0), "s")


main()
