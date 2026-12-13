# -*- coding: utf-8 -*-
"""La carga de un iPhone en frío, tras un despliegue y en la segunda apertura: serie con marcas de tiempo.

  VERSION_VIEJA=6.12.54 VERSION_NUEVA=6.12.55 python despliegue_carga.py DIST_VIEJO DIST_NUEVO [SEGUNDOS]

DIST_VIEJO y DIST_NUEVO son dos compilaciones (`vite build --outDir`) de versiones DISTINTAS (la del fichero VERSION
cambia entre una y otra). Se copian a frontend/dist una tras otra y se restaura la de antes al terminar. Levanta el
servidor del ensayo (sim/ensayo/servidor.py) con SAGA_VERSION de cada una, y abre en un iPhone simulado (permisos SIN dar,
como en la primera apertura):

  1. frio:      primera apertura con la versión vieja (el service worker se instala).
  2. despliegue: el servidor pasa a la versión nueva; se reabre la MISMA pestaña (el service worker viejo sirve su caché).
  3. segunda:   otra apertura normal con la versión nueva.

Cada 100 ms anota: cifra de la barra, si se ve el tiempo (previsión), la tarjeta de permisos, la pantalla (carga / velo /
mapa), y cuenta las navegaciones de la página (una recarga = una navegación más). Falla si:
  - la cifra retrocede o vuelve a empezar (más de 5 puntos hacia atrás) o salta más de 40 puntos en 0,3 s,
  - hay más de una recarga de la página en una apertura,
  - la tarjeta de permisos se ve, desaparece y vuelve a verse sin que nadie la toque,
  - se entra al mapa con permisos por dar sin que nadie pulse «Seguir sin eso».
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]
DIST = RAIZ / "frontend" / "dist"
PUERTO = int(os.environ.get("PUERTO", "8793"))
BASE = f"http://127.0.0.1:{PUERTO}"
JUGADOR = "ENS01"

# Permisos SIN dar, como en la primera apertura de un iPhone: la ubicación, la cámara y el micrófono en «prompt» (nadie
# contesta) y el movimiento con requestPermission (existe sólo en iOS). Chromium headless no enseña avisos.
INIT = r"""
(() => {
  try { localStorage.setItem('saga:personaje:ENS01', 'explorador') } catch (e) {}
  const pos = { coords: { latitude: 42.6, longitude: -8.7, accuracy: 12 }, timestamp: Date.now() }
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition() {}, watchPosition() { return 1 }, clearWatch() {} } })
  if (navigator.permissions) {
    const q = navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query = async (d) => (d && ['geolocation', 'camera', 'microphone'].includes(d.name) ? { state: 'prompt', addEventListener() {} } : q(d))
  }
  const md = navigator.mediaDevices || {}
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { ...md, getUserMedia: () => new Promise(() => {}) } })
  const O = window.DeviceOrientationEvent || function () {}
  O.requestPermission = () => new Promise(() => {})
  window.DeviceOrientationEvent = O
})()
"""

LEER = r"""
() => {
  const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false
    for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) < 0.05) return false }
    return true }
  const b = document.querySelector('[role="progressbar"]')
  return {
    pct: b ? Number(b.getAttribute('aria-valuenow')) : null,
    tiempo: visible(document.querySelector('[data-saga-tiempo="prevision"]')),
    tarjeta: visible(document.querySelector('[data-saga-anim="prep-tarjeta"]')),
    carga: visible(document.querySelector('[data-saga-anim="pantalla-de-carga"]')),
    mapa: visible(document.querySelector('canvas.maplibregl-canvas')),
    seguir: Array.from(document.querySelectorAll('button')).some((x) => /Seguir sin eso/.test(x.innerText) && visible(x)),
  }
}
"""


def TIEMPO():
    ms = int(time.time() * 1000)
    horas = [{"hora": time.strftime("%Y-%m-%dT%H:00:00", time.localtime(time.time() + 3600 * i)), "temp": 12 + i, "cielo": "sol", "racha": 10, "prob_lluvia": 0} for i in range(6)]
    return {"disponible": True, "actualizado": ms, "fuente": "ensayo", "ahora": {"temp": 12, "viento": 8, "racha": 10, "dir": 90, "cielo": "sol"}, "horas": horas, "avisos": []}


def esperar_servidor():
    abridor = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(90):
        try:
            return json.loads(abridor.open(BASE + "/api/version", timeout=3).read())
        except Exception:
            time.sleep(1)
    raise SystemExit("el servidor no arranca")


def servidor(datos, version):
    env = dict(os.environ, SAGA_VERSION=version)
    p = subprocess.Popen([sys.executable, str(RAIZ / "sim" / "ensayo" / "servidor.py"), "--datos", str(datos), "--puerto", str(PUERTO)],
                         env=env, cwd=str(RAIZ), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    esperar_servidor()
    return p


def parar(p):
    p.terminate()
    try:
        p.wait(10)
    except Exception:
        p.kill()


def poner_dist(origen):
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(origen, DIST)


def salir(page):
    """El iPhone pasa la app a segundo plano: la página queda oculta. Si había una recarga esperando ese momento (versión nueva),
    ocurre ahora y puede interrumpir la navegación: no es un fallo."""
    try:
        page.goto("about:blank")
    except Exception:
        time.sleep(2)
        try:
            page.goto("about:blank")
        except Exception:
            pass


def apertura(page, nombre, segundos, nav):
    """Abre la pestaña y anota la serie hasta que el mapa esté a la vista (o pasen `segundos`)."""
    n0 = nav["n"]
    t0 = time.time()
    serie = []
    try:
        page.goto(f"{BASE}/player/{JUGADOR}", wait_until="commit")
    except Exception:
        pass
    estable = None
    quieta = None
    pulsado = False
    while time.time() - t0 < segundos:
        t = round(time.time() - t0, 1)
        try:
            e = page.evaluate(LEER)
        except Exception:
            e = None  # la página se está recargando
        if e is not None:
            e.update(t=t, nav=max(0, nav["n"] - n0 - 1), click=pulsado)  # la primera carga no cuenta
            # La carga acabada (100 %) con la tarjeta delante: el jugador tarda unos segundos y pulsa «Seguir sin eso».
            if e["seguir"] and e["pct"] == 100 and not pulsado:
                quieta = quieta or time.time()
                if time.time() - quieta > 6:
                    pulsado = bool(page.evaluate("(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => /Seguir sin eso/.test(x.innerText)); if (b) b.click(); return Boolean(b) })()"))
                    e["click"] = pulsado
            elif not pulsado:
                quieta = None
            e["h"] = t
            if not serie or {k: v for k, v in serie[-1].items() if k not in ("t", "h")} != {k: v for k, v in e.items() if k not in ("t", "h")}:
                serie.append(e)
            else:
                serie[-1]["h"] = t
            if e["mapa"] and not e["carga"] and not e["tarjeta"]:
                estable = estable or time.time()
                if time.time() - estable > 6:
                    break
            else:
                estable = None
        time.sleep(0.1)
    if os.environ.get("DEPURAR"):
        page.screenshot(path=os.environ["DEPURAR"] + f"-{nombre.replace(' ', '_')}.png")
        print(nombre, "texto final:", page.evaluate("document.body.innerText.replace(/\\s+/g,' ').slice(0,300)"), page.url)
    return nombre, serie


def analizar(nombre, serie):
    """Los problemas de una apertura (lista de textos) y un resumen legible."""
    p = []
    pcts = [(e["h"], e["t"], e["pct"]) for e in serie if e["pct"] is not None]
    for (_, t1, a), (_, t2, b) in zip(pcts, pcts[1:]):
        if b < a - 5:
            p.append(f"la cifra retrocede de {a} a {b} en {t2} s")
        # Dos muestras seguidas: con el tope de 200 ms por paso y 40 puntos/s al cerrar, lo más que sube entre una y otra (aunque
        # el hilo se pare) son ~16; 20 es el límite. Sin el tope, el hilo parado 8 s daba 36 -> 97.
        if b - a > 20:
            p.append(f"la cifra salta de {a} a {b} entre dos muestras seguidas ({t2} s)")
    recargas = max((e["nav"] for e in serie), default=0)
    if recargas > 1:
        p.append(f"{recargas} recargas de la página")
    tj = [e["tarjeta"] for e in serie]
    veces = sum(1 for a, b in zip([False] + tj, tj) if b and not a)
    if veces > 1:
        p.append(f"la tarjeta de permisos aparece {veces} veces")
    final = serie[-1] if serie else {}
    if any(e["mapa"] and not e["carga"] and not e["click"] and e["pct"] is None for e in serie):
        p.append("entra al mapa con permisos por dar sin pulsar «Seguir sin eso»")
    # Tiempo y tarjeta: si el tiempo se ve, desaparece y vuelve (con la carga delante), es el parpadeo.
    tp = [e["tiempo"] and e["carga"] for e in serie]
    if sum(1 for a, b in zip([False] + tp, tp) if b and not a) > 1:
        p.append("la previsión del tiempo aparece más de una vez")
    print(f"\n== {nombre} ==")
    for e in serie:
        print(f"{e['t']:6.1f}s pct={str(e['pct']):>4} tiempo={int(e['tiempo'])} tarjeta={int(e['tarjeta'])} carga={int(e['carga'])} mapa={int(e['mapa'])} recargas={e['nav']} click={int(e['click'])}")
    print("PROBLEMAS:", p or "ninguno")
    return p


def main(viejo, nuevo, segundos):
    datos = Path(tempfile.mkdtemp(prefix="despliegue-"))
    respaldo = None
    if DIST.exists():
        respaldo = Path(tempfile.mkdtemp(prefix="dist-respaldo-")) / "dist"
        shutil.copytree(DIST, respaldo)
    srv = None
    malo = []
    try:
        poner_dist(viejo)
        subprocess.run([sys.executable, str(RAIZ / "sim" / "ensayo" / "servidor.py"), "--datos", str(datos), "--sembrar", "--jugadores", "2", "--semilla", "1", "--nodos", "4"],
                       check=True, cwd=str(RAIZ), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        d = json.loads((datos / "ensayo.json").read_text(encoding="utf-8"))
        v_viejo, v_nuevo = os.environ["VERSION_VIEJA"], os.environ["VERSION_NUEVA"]
        srv = servidor(datos, v_viejo)
        with sync_playwright() as pw:
            nav_ = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
            ctx = nav_.new_context(**pw.devices["iPhone 14"], locale="es-ES", timezone_id="Europe/Madrid")
            ctx.add_cookies([{"name": d["cookie"], "value": d["tokens"][JUGADOR], "url": BASE}])
            ctx.add_init_script(INIT)
            page = ctx.new_page()
            # La previsión del tiempo (sin internet no hay): una de mentira para ver si aparece y desaparece.
            page.route("**/api/tiempo", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(TIEMPO())))
            nav = {"n": 0}
            page.on("load", lambda *_: nav.__setitem__("n", nav["n"] + 1))
            malo += analizar(*apertura(page, "frio", int(os.environ.get("SEGUNDOS_FRIO", segundos * 2)), nav))
            # El iPhone cierra la app; se despliega la versión nueva y se reabre la misma pestaña.
            salir(page)
            parar(srv)
            poner_dist(nuevo)
            srv = servidor(datos, v_nuevo)
            malo += analizar(*apertura(page, "tras el despliegue", segundos, nav))
            salir(page)
            time.sleep(5)
            malo += analizar(*apertura(page, "segunda apertura", segundos, nav))
            nav_.close()
    finally:
        if srv:
            parar(srv)
        if respaldo:
            shutil.rmtree(DIST, ignore_errors=True)
            shutil.copytree(respaldo, DIST)
        shutil.rmtree(datos, ignore_errors=True)
    print("\nTOTAL:", malo or "ninguno")
    return 1 if malo else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 120))
