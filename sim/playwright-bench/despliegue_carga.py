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
  - se entra al mapa con permisos por dar sin que nadie pulse «Seguir sin eso»,
  - el tiempo desaparece estando la carga delante (con o sin tarjeta de permisos) antes de entrar,
  - «Entrar igualmente» aparece y desaparece en menos de 4 s (destello) o aparece más de una vez,
  - la barra se mueve de sitio (más de 2 px) al salir la tarjeta de permisos,
  - hay un hueco de más de 90 px entre la barra y lo de debajo, o de más de 40 entre el tiempo y la tarjeta de permisos,
  - (14/12) algo cambia de golpe con la carga delante (ver `bruscos`), o la segunda apertura no corre la versión nueva.
Opciones: CORTAR (s), ALTO (px), CAPTURAS (prefijo de ruta: «-seco-*» en frío, «-lluvia-*» en la segunda), SEGUNDOS_FRIO.
"""
import json
import os
import re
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
  // Qué JavaScript corre: el paquete de arranque de la página (lleva el hash de su compilación en el nombre).
  const s = document.querySelector('script[src*="/assets/index-"]')
  return {
    ver: s ? (s.getAttribute('src').match(/index-([^./]+)\.js/) || [])[1] || null : null,
    todo: /Todo descargado/.test(document.body.innerText),
    // 15/12: el alto de la ventana (la tarjeta de permisos entera dentro) y la línea de la barra («Todo descargado ✓»).
    vh: window.innerHeight,
    fase: ((document.querySelector('[data-saga-carga-fase]') || {}).innerText || '').trim(),
    pct: b ? Number(b.getAttribute('aria-valuenow')) : null,
    // 14/12: lo que se VE lleno de la barra (el relleno se mueve con translateX dentro de la pista), en %.
    lleno: (() => { const r = b && b.firstElementChild; if (!r || !visible(b)) return null; const p = b.getBoundingClientRect(), f = r.getBoundingClientRect()
      return Math.round(Math.max(0, Math.min(f.right, p.right) - p.left) / p.width * 100) })(),
    tiempo: visible(document.querySelector('[data-saga-tiempo="prevision"]')),
    tarjeta: visible(document.querySelector('[data-saga-anim="prep-tarjeta"]')),
    carga: visible(document.querySelector('[data-saga-anim="pantalla-de-carga"]')),
    mapa: visible(document.querySelector('canvas.maplibregl-canvas')),
    seguir: Array.from(document.querySelectorAll('button')).some((x) => /Seguir sin eso/.test(x.innerText) && visible(x)),
    entrar: Array.from(document.querySelectorAll('button')).some((x) => /Entrar (igualmente|ya)|Entrar igualmente|Entrar xa/.test(x.innerText) && visible(x)),
    // Posiciones (y de arriba / de abajo) de la barra, el tiempo y la tarjeta: un salto de altura al salir la tarjeta se ve aquí.
    g: [b, document.querySelector('[data-saga-tiempo="prevision"]'), document.querySelector('[data-saga-anim="prep-tarjeta"]')].map((el) => {
      if (!visible(el)) return null
      const r = el.getBoundingClientRect()
      return [Math.round(r.top), Math.round(r.bottom)]
    }),
  }
}
"""


#: 15/12: la apertura en frío con tiempo seco y la segunda con lluvia a las 3 h (capturas de las dos; el dato que cambia a
#: mitad de apertura tampoco puede mover nada).
LLUEVE = {"si": False}


def TIEMPO():
    ms = int(time.time() * 1000)
    h0 = int(time.time() // 3600 * 3600)
    lluvia = [0, 0, 0, 2.1, 0.9, 0] if LLUEVE["si"] else [0] * 6
    cielos = ["nubes", "nubes", "despejado", "lluvia", "lluvia", "nubes"] if LLUEVE["si"] else ["despejado", "despejado", "nubes", "nubes", "despejado", "despejado"]
    horas = [{"hora": (h0 + 3600 * i) * 1000, "temp": [13, 14, 15, 14, 13, 13][i], "cielo": cielos[i], "racha": 20 + 2 * i, "viento": 12, "dir": 225,
              "prob_lluvia": 80 if lluvia[i] else 5, "lluvia_mm": lluvia[i]} for i in range(6)]
    return {"disponible": True, "actualizado": ms, "fuente": "estacion", "fuentes": ["estacion", "modelo"], "marca": "Estación",
            "ahora": {"temp": 13, "viento": 12, "racha": 20, "dir": 225, "cielo": "nubes"}, "horas": horas, "avisos": []}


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


def apertura(page, nombre, segundos, nav, cortar=None, capturas=None):
    """Abre la pestaña y anota la serie hasta que el mapa esté a la vista (o pasen `segundos`).

    `cortar`: segundos tras los que el jugador cierra la app a mitad de carga (como el iPhone del 14/12).
    `capturas`: prefijo de ruta para guardar la pantalla al empezar la carga, a la mitad de la barra y al final."""
    n0 = nav["n"]
    fotos = set()
    t0 = time.time()
    serie = []
    try:
        page.goto(f"{BASE}/player/{JUGADOR}", wait_until="commit")
    except Exception:
        pass
    estable = None
    quieta = None
    pulsado = False
    tras_foto = False
    while time.time() - t0 < segundos:
        try:
            e = page.evaluate(LEER)
        except Exception:
            e = None  # la página se está recargando
        # 15/12: la hora DESPUÉS de leer: con el hilo parado `evaluate` no vuelve hasta que acaba, y lo leído es de entonces
        # (con la hora de antes, 13 s de página parada salían como «relleno 26 -> 90 en 0,3 s»).
        t = round(time.time() - t0, 1)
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
            if capturas and e["carga"] and not pulsado:
                cual = "inicio" if "inicio" not in fotos else "mitad" if e["pct"] and e["pct"] >= 50 and "mitad" not in fotos else \
                    "final" if e["pct"] == 100 and "final" not in fotos and (e["tarjeta"] or e["todo"]) else None
                if cual:
                    fotos.add(cual)
                    try:  # con el hilo ocupado (montando el mapa) la captura puede tardar: no tumba la medida
                        page.screenshot(path=f"{capturas}-{cual}.png", timeout=8000)
                    except Exception:
                        fotos.discard(cual)
                    # 15/12: el rato de la captura es del banco, no de la página (que sigue subiendo): la muestra
                    # siguiente no cuenta como salto (con swiftshader, 4 s de captura daban «50 -> 100»).
                    tras_foto = True
            if cortar and t >= cortar:
                serie.append(e)
                break
            # 15/12: `parado`, el mayor hueco entre dos muestras (s): con el hilo parado (montando el mapa) la página no
            # contesta y lo que cambie en ese rato no se puede medir: se avisa aparte (ver `hilo_parado`), no como salto.
            hueco = round(t - serie[-1]["h"], 1) if serie else 0
            if not serie or {k: v for k, v in serie[-1].items() if k not in ("t", "h", "parado", "dentro", "foto")} != {k: v for k, v in e.items() if k not in ("t", "h", "parado", "dentro", "foto")}:
                e["parado"] = hueco
                if tras_foto:
                    e["foto"] = True
                    tras_foto = False
                serie.append(e)
            else:
                serie[-1]["dentro"] = max(serie[-1].get("dentro", 0), hueco)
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


# Hash del paquete de arranque -> versión (lo rellena main con las dos compilaciones).
VERSIONES = {}
NOMBRES = ("barra", "tiempo", "tarjeta")


def bruscos(serie):
    """Cambios bruscos con la carga delante: entre dos muestras seguidas (100 ms), la barra, el tiempo o la tarjeta de
    permisos cambian de alto o de sitio más de 8 px, aparecen o desaparecen (de 0 a su alto). Hasta que se pulsa «Seguir
    sin eso» o se entra: ahí la carga se va entera, que no es un salto dentro de ella."""
    p = []
    con = [e for e in serie if e["carga"] and not e["click"] and e.get("g")]
    for a, b in zip(con, con[1:]):
        for i, n in enumerate(NOMBRES):
            ga, gb = a["g"][i], b["g"][i]
            if ga is None and gb is None:
                continue
            if ga is None or gb is None:
                p.append(f"{n} {'aparece' if ga is None else 'desaparece'} de golpe ({b['t']} s)")
                continue
            dh = abs((gb[1] - gb[0]) - (ga[1] - ga[0]))
            dy = abs(gb[0] - ga[0])
            if dh > 8 or dy > 8:
                p.append(f"{n} cambia de golpe ({b['t']} s): alto {ga[1] - ga[0]}->{gb[1] - gb[0]}, arriba {ga[0]}->{gb[0]}")
    return p


def descuadres(serie):
    """La barra y la cifra van juntas: con la carga delante, lo lleno no se aparta más de 15 puntos de la cifra (la
    transición del relleno, 0,4 s, va algo por detrás). 14/12: comprobando con el suelo de la carga anterior la cifra decía
    97 % y la barra estaba al 8 %."""
    p = []
    # 15/12: con la página parada el relleno sigue (compositor) y la cifra no; al volver, la cifra lo alcanza en ~1,5 s.
    tras_parada = -99
    for e in serie:
        if max(e.get("parado", 0), e.get("dentro", 0)) > 1 or e.get("foto"):
            tras_parada = e["t"]
        if e["t"] - tras_parada <= 1.5:
            continue
        # Preparando el mapa el relleno va solo hacia 99 (compositor, 11/12) y la cifra sube a tirones con el hilo ocupado:
        # el relleno POR DELANTE ahí es lo previsto; por detrás, no.
        if (e.get("fase") or "").startswith("Preparando el mapa") and e.get("lleno") is not None and e.get("pct") is not None \
                and e["lleno"] > e["pct"]:
            continue
        if e["carga"] and not e["click"] and e.get("pct") is not None and e.get("lleno") is not None and abs(e["lleno"] - e["pct"]) > 15:
            p.append(f"la barra ({e['lleno']} %) no va con la cifra ({e['pct']} %) a los {e['t']} s")
            break
    return p


def barra_atras(serie):
    """15/12 (banco: el relleno al 93 % volvía a 58 al pintarse el mapa): con la carga delante el relleno nunca retrocede."""
    con = [e for e in serie if e["carga"] and not e["click"] and e.get("lleno") is not None]
    for a, b in zip(con, con[1:]):
        if b["lleno"] < a["lleno"] - 5:
            return [f"el relleno retrocede de {a['lleno']} a {b['lleno']} % ({b['t']} s)"]
    return []


def mesetas(serie, segundos=6):
    """15/12: la cifra quieta más de `segundos` con la carga delante y sin acabar (no al 100 esperando a los permisos)."""
    p = []
    ini = None
    for e in serie + [None]:
        quieta = e is not None and e["carga"] and not e["click"] and e.get("pct") is not None and e["pct"] < 100
        if ini is not None and (not quieta or e["pct"] != ini["pct"]):
            if fin - ini["t"] - parado > segundos:
                p.append(f"la cifra se queda en {ini['pct']} % de {ini['t']} s a {fin} s")
            ini = None
        if quieta and ini is None:
            ini, parado = e, 0
        if quieta:
            fin = e["h"]
            # El rato con la página parada (sin muestras) no cuenta: ver `hilo_parado`.
            parado += sum(x for x in (e.get("dentro", 0), 0 if e is ini else e.get("parado", 0)) if x > 1)
    return p


def hilo_parado(serie, segundos=1):
    """15/12: los ratos con la carga delante en que la página no contestó (el hilo parado montando el mapa: en el banco, con
    WebGL por software, hasta 17 s). Es un aviso, no un fallo: lo que cambie ahí no se puede medir como salto ni meseta."""
    return [f"página parada {max(e.get('parado', 0), e.get('dentro', 0))} s (hacia {e['t']} s)" for e in serie
            if e["carga"] and not e["click"] and not e.get("foto") and max(e.get("parado", 0), e.get("dentro", 0)) > segundos]


def fuera_de_pantalla(serie):
    """15/12 (iPhone: «el permiso de Cámara, abajo de todo, no se ve»): la tarjeta de permisos ENTERA dentro de la ventana."""
    for e in serie:
        g = e.get("g") or [None] * 3
        if e["carga"] and not e["click"] and e["tarjeta"] and g[2] and e.get("vh") and (g[2][1] > e["vh"] or g[2][0] < 0):
            return [f"la tarjeta de permisos ({g[2][0]}-{g[2][1]} px) no cabe en la ventana de {e['vh']} px ({e['t']} s)"]
    return []


def todo_descargado_se_va(serie):
    """15/12 («quita el check verde de todo descargado: que se quede»): una vez dicho, sigue hasta entrar."""
    visto = False
    for e in serie:
        if not e["carga"] or e["click"]:
            continue
        if "Todo descargado" in (e.get("fase") or ""):
            visto = True
        elif visto:
            return [f"«Todo descargado» desaparece con la carga delante ({e['t']} s: «{e.get('fase')}»)"]
    return []


def analizar(nombre, serie):
    """Los problemas de una apertura (lista de textos) y un resumen legible."""
    p = []
    # Tras una captura del banco (`foto`) el hueco es del banco: como con la página parada, no se mide salto ahí.
    pcts = [(e["h"], e["t"], e["pct"], 99 if e.get("foto") else e.get("parado", 0)) for e in serie if e["pct"] is not None]
    for (_, t1, a, _), (_, t2, b, parado) in zip(pcts, pcts[1:]):
        if b < a - 5:
            p.append(f"la cifra retrocede de {a} a {b} en {t2} s")
        # Dos muestras seguidas: con el tope de 200 ms por paso y 40 puntos/s al cerrar, lo más que sube entre una y otra (aunque
        # el hilo se pare) son ~16; 20 es el límite. Sin el tope, el hilo parado 8 s daba 36 -> 97.
        # 15/12: 15 (antes 20): «va muy lenta hasta un porcentaje y luego sube de golpe».
        # 15/12: lo que la cifra puede subir de verdad en ese rato (35 puntos/s, 3,5 cada 100 ms, sin saltos) no es salto: con
        # el banco leyendo a 0,8 s, 48 -> 74 era la cifra subiendo seguida.
        if b - a > max(15, 35 * (t2 - t1) + 2) and parado <= 1:  # tras la página parada, ver `hilo_parado`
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
    # El tiempo debe verse mientras haya carga delante (hasta que se pulsa «Seguir sin eso» y entra el mapa).
    ct = [e for e in serie if e["carga"] and not e["click"]]
    perdido = next((e for i, e in enumerate(ct) if not e["tiempo"] and any(x["tiempo"] for x in ct[:i])), None)
    if perdido:
        p.append(f"el tiempo desaparece con la carga delante ({perdido['t']} s, tarjeta={int(perdido['tarjeta'])})")
    # «Entrar igualmente»: una sola vez, y si sale se queda hasta que acaba la carga (nunca a destellos).
    ev = [e.get("entrar") for e in serie]
    subidas = sum(1 for a, b in zip([False] + ev, ev) if b and not a)
    if subidas > 1:
        p.append(f"«Entrar igualmente» aparece {subidas} veces")
    # Y si sale, no es a destellos: se ve al menos 4 s antes de irse (una carrera aparece-desaparece de menos es un parpadeo).
    ini = None
    for e in serie:
        if e.get("entrar") and ini is None:
            ini = e["t"]
        elif not e.get("entrar") and ini is not None:
            if e["t"] - ini < 4:
                p.append(f"«Entrar igualmente» destella: {ini} s -> {e['t']} s")
            ini = None
    # Layout: la barra no se mueve al salir la tarjeta y entre barra y tarjeta no hay hueco de más.
    barra = [e["g"][0] for e in serie if e.get("g") and e["g"][0]]
    if barra and max(b[0] for b in barra) - min(b[0] for b in barra) > 2:
        p.append(f"la barra se mueve de sitio: {min(b[0] for b in barra)}-{max(b[0] for b in barra)} px")
    # Layout continuo: lo primero de debajo de la barra (el tiempo, o la tarjeta si no hay) a menos de 90 px, y la tarjeta
    # pegada al tiempo (menos de 40 px): ningún vacío reservado entre una cosa y otra.
    h1 = [(e["g"][1] or e["g"][2])[0] - e["g"][0][1] for e in serie if e.get("g") and e["g"][0] and (e["g"][1] or e["g"][2]) and e["tarjeta"] and not e.get("entrar")]
    h2 = [e["g"][2][0] - e["g"][1][1] for e in serie if e.get("g") and e["g"][1] and e["g"][2] and e["tarjeta"] and e["tiempo"] and not e.get("entrar")]
    if h1 and max(h1) > 90:
        p.append(f"hueco de {max(h1)} px entre la barra y lo que va debajo (con la tarjeta de permisos)")  # sin «Entrar igualmente» abierto: ése sí ocupa su sitio
    if h2 and max(h2) > 40:
        p.append(f"hueco de {max(h2)} px entre el tiempo y la tarjeta de permisos")
    p += bruscos(serie)
    p += descuadres(serie)
    p += mesetas(serie)
    p += barra_atras(serie)
    avisos = hilo_parado(serie)
    if avisos:
        print("AVISOS (hilo parado):", avisos)
    p += fuera_de_pantalla(serie)
    p += todo_descargado_se_va(serie)
    print(f"\n== {nombre} ==  JS que corre: {sorted({VERSIONES.get(e.get('ver'), e.get('ver')) for e in serie if e.get('ver')})}")
    for e in serie:
        print(f"{e['t']:6.1f}s v={VERSIONES.get(e.get('ver'), e.get('ver'))} todo={int(bool(e.get('todo')))} lleno={e.get('lleno')} pct={str(e['pct']):>4} tiempo={int(e['tiempo'])} tarjeta={int(e['tarjeta'])} entrar={int(bool(e.get('entrar')))} carga={int(e['carga'])} mapa={int(e['mapa'])} rec={e['nav']} click={int(e['click'])} fase={e.get('fase', '')[:30]!r} barra={(e.get('g') or [None] * 3)[0]} tiempoY={(e.get('g') or [None] * 3)[1]} tarjY={(e.get('g') or [None] * 3)[2]}")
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
        for d_, v_ in ((viejo, v_viejo), (nuevo, v_nuevo)):
            hallado = re.search(r"/assets/index-([^./]+)\.js", (Path(d_) / "index.html").read_text(encoding="utf-8"))
            if hallado:
                VERSIONES[hallado.group(1)] = v_
        srv = servidor(datos, v_viejo)
        with sync_playwright() as pw:
            nav_ = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
            movil = dict(pw.devices["iPhone 14"])
            if os.environ.get("ALTO"):  # 667 (SE), 844 (14), 932 (Pro Max): alto de la ventana
                movil["viewport"] = {"width": movil["viewport"]["width"], "height": int(os.environ["ALTO"])}
            ctx = nav_.new_context(**movil, locale="es-ES", timezone_id="Europe/Madrid")
            ctx.add_cookies([{"name": d["cookie"], "value": d["tokens"][JUGADOR], "url": BASE}])
            ctx.add_init_script(INIT)
            page = ctx.new_page()
            # La previsión del tiempo (sin internet no hay): una de mentira para ver si aparece y desaparece.
            page.route("**/api/tiempo", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(TIEMPO())))
            nav = {"n": 0}
            page.on("load", lambda *_: nav.__setitem__("n", nav["n"] + 1))
            capturas = os.environ.get("CAPTURAS")
            if capturas:
                Path(capturas).parent.mkdir(parents=True, exist_ok=True)
            malo += analizar(*apertura(page, "frio", int(os.environ.get("SEGUNDOS_FRIO", segundos * 2)), nav,
                                       capturas=capturas and capturas + "-seco"))
            # El iPhone cierra la app; se despliega la versión nueva y se reabre la misma pestaña.
            salir(page)
            parar(srv)
            poner_dist(nuevo)
            srv = servidor(datos, v_nuevo)
            # CORTAR=s: el jugador cierra la app a los s segundos, con la carga a medias (el iPhone del 14/12).
            cortar = float(os.environ["CORTAR"]) if os.environ.get("CORTAR") else None
            malo += analizar(*apertura(page, "tras el despliegue", segundos, nav, cortar=cortar))
            salir(page)
            time.sleep(5)
            LLUEVE["si"] = True
            nombre, serie = apertura(page, "segunda apertura", segundos, nav, capturas=capturas and capturas + "-lluvia")
            malo += analizar(nombre, serie)
            # La segunda apertura tras un despliegue ya corre la versión nueva (el iPhone del 14/12 seguía con la vieja).
            corre = {VERSIONES.get(e.get("ver")) for e in serie if e.get("ver")}
            if corre != {v_nuevo}:
                malo.append(f"la segunda apertura corre {sorted(x or '?' for x in corre)} y no {v_nuevo}")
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
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # 15/12: la línea de la barra lleva «✓» (la consola de Windows no)
    sys.exit(main(Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 120))
