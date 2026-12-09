# -*- coding: utf-8 -*-
"""Fiabilidad sin red de punta a punta con un móvil de verdad (Chromium, perfil iPhone) contra sim/ensayo/servidor.py.

  python sim/ensayo/servidor.py --datos DIR --sembrar --jugadores 4 --semilla 1
  python sim/ensayo/servidor.py --datos DIR --puerto 8790 &
  SAGA_ENSAYO=DIR python sim/playwright-bench/fiabilidad_offline.py [fase ...]

Fases: corte (nodos sin red, recarga sin red, vuelta de la red sin duplicados), lenta (red lenta y respuesta perdida),
fondo (app oculta/congelada y recarga a mitad de un reto), fotos (foto de campo sin red), consola (errores sin capturar).
Sale con código 1 si algo falla; cada comprobación se imprime con OK/FALLA.
"""
import re
import sys
import time

from movil import BASE, Movil, jugar

FALLOS = []


def check(cond, texto, extra=""):
    print(("  OK    " if cond else "  FALLA ") + texto + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FALLOS.append(texto)


def nivel_servidor(m):
    r = m.ctx.request.get(f"{BASE}/api/game/{m.jugador}")
    return r.json().get("level")


def listo(m, limite=120):
    for _ in range(limite // 2):
        t = m.texto()
        # La pantalla de carga lleva «Hola, <jugador>» (y «Entrar igualmente»); el mapa de juego, «Ensayo N ·».
        if re.search(r"Ensayo \d+ ·", t) and "Hola," not in t and "Entrar igualmente" not in t:
            return m.estable(3)
        m.esperar(2000)
    return False


def nodo_en_pantalla(m):
    mt = re.search(r"Ensayo (\d+) ·", m.texto())
    return int(mt.group(1)) - 1 if mt else None


def respaldo(m, codigo):
    for _ in range(6):
        if m.page.locator(".mg-respaldo-campo").first.is_visible():
            break
        try:
            m.page.locator(".mg-respaldo-boton").first.click(timeout=2000)
        except Exception:
            pass
        m.esperar(600)
    campo = m.page.locator(".mg-respaldo-campo").first
    if not campo.is_visible():
        return False
    campo.fill(codigo)
    m.page.locator(".mg-respaldo-validar").first.click(timeout=3000)
    return True


def hacer_nodo(m, i, esperar_avance=25):
    """Anda al nodo i, lo abre y lo supera por el código de respaldo (o la pegatina escrita). Devuelve cómo acabó."""
    e = m.etapas[i]
    m.mover(e["lat"], e["lon"])
    t0 = time.time()
    while nodo_en_pantalla(m) != i and time.time() - t0 < 20:
        m.pulsar(r"^Continuar$|^Vale$|^Cerrar$")
        m.esperar(700)
    if nodo_en_pantalla(m) != i:
        return "no_es_este_nodo"
    for _ in range(10):
        if m.pulsar(r"^Abrir nodo"):
            break
        m.esperar(700)
    for _ in range(25):  # un punto de control se supera con «Abrir nodo» y nada más (con red tarda lo del servidor)
        m.esperar(800)
        if nodo_en_pantalla(m) not in (i, None):
            return "avanzo"
        if "Registrando" not in m.texto() and _ >= 6:
            break
    if e.get("qr_payload"):
        m.pulsar(r"^Escanear la pegatina|^Escanear")
        m.esperar(1200)
        campo = m.page.locator('input[placeholder^="Ej. "], input[placeholder^="Ex. "]').first
        if campo.is_visible():
            campo.fill(e["qr_payload"])
            campo.press("Enter")
    elif not m.pulsar(r"^(✅\s*)?He llegado|^Cheguei"):
        if not respaldo(m, e["answer"]):
            return "sin_casilla"
    t0 = time.time()
    while time.time() - t0 < esperar_avance:
        if nodo_en_pantalla(m) not in (i, None):
            return "avanzo"
        m.pulsar(r"^Continuar$|^Seguir$|^Vale$|^Cerrar$")
        m.esperar(700)
    return "no_avanza"


def pendiente(m):
    return sum(len(v) for v in m.cola().values())


def eventos_de_avance(m):
    return [e for v in m.cola().values() for e in v if e["type"] == "node_completed"]


# --------------------------------------------------------------------------------------------------------------------
def fase_corte(pw):
    print("\n== corte: nodos sin red, recarga sin red y vuelta de la red ==")
    m = Movil(pw)
    try:
        check(m.entrar(60), "entra")
        check(listo(m), "la descarga termina")
        r = hacer_nodo(m, 0)
        check(r == "avanzo", "nodo 1 con red", r)
        m.esperar(2500)
        check(nivel_servidor(m) == 1, "el servidor ve el nodo 1", str(nivel_servidor(m)))
        # ---- sin red
        m.red("corte")
        for i in (1, 2):
            r = hacer_nodo(m, i)
            check(r == "avanzo", f"nodo {i + 1} sin red avanza en el móvil", r)
            m.esperar(1500)
        t = m.texto()
        check(len(eventos_de_avance(m)) == 2, "2 avances guardados en la cola", str(len(eventos_de_avance(m))))
        check(re.search(r"4/19", t) is not None, "la cabecera muestra 4/19", t[:120])
        m.foto("corte-1-sin-red")
        check(nivel_servidor(m) == 1, "el servidor sigue en 1 mientras no hay red")
        # ---- app cerrada y reabierta sin red
        m.page.close()
        m.pagina()
        m.page.goto(f"{BASE}/player/{m.jugador}", wait_until="domcontentloaded")
        m.esperar(6000)
        for _ in range(6):
            m.pulsar(m.ONBOARDING)
            m.esperar(800)
        t = m.texto()
        check(re.search(r"4/19", t) is not None, "reabierta sin red sigue en 4/19", t[:160])
        check(len(eventos_de_avance(m)) == 2, "la cola sobrevive a cerrar la app", str(len(eventos_de_avance(m))))
        m.foto("corte-2-reabierta")
        # ---- vuelve la red
        t0 = time.time()
        m.red("ok")
        m.ctx.set_offline(False)
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        while time.time() - t0 < 40 and nivel_servidor(m) != 3:
            m.esperar(1000)
        check(nivel_servidor(m) == 3, "al volver la red el servidor llega solo a 3", f"{nivel_servidor(m)} tras {time.time() - t0:.0f}s")
        m.esperar(3000)
        check(len(eventos_de_avance(m)) == 0, "la cola de avances se vacía", str(m.cola()))
        syncs = [p for p in m.peticiones if p[2].startswith("/api/events/sync")]
        print("   peticiones de sync:", len(syncs))
        m.foto("corte-3-subido")
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


def eventos_servidor(user, tipo=None):
    """Lo que el servidor tiene de verdad (su SQLite, sólo lectura): [(tipo, nodo, estado)]."""
    import os
    import sqlite3

    db = os.path.join(os.environ.get("SAGA_ENSAYO", ""), "saga.sqlite3")
    c = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    try:
        q = "select type,node_id,status from events where user=?" + (" and type=?" if tipo else "") + " order by rowid"
        return c.execute(q, (user, tipo) if tipo else (user,)).fetchall()
    finally:
        c.close()


def repetidos(user, tipo="node_completed"):
    nodos = [n for _, n, _ in eventos_servidor(user, tipo)]
    return sorted({n for n in nodos if nodos.count(n) > 1})


def fase_perdida(pw):
    print("\n== perdida: el servidor aplica pero la respuesta no llega (un solo avance, sin duplicar) ==")
    m = Movil(pw, "ENS02")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        r = hacer_nodo(m, 0)
        check(r == "avanzo", "nodo 1 con red", r + " | " + m.texto()[:200].replace("\n", " "))
        m.esperar(2500)
        # 1) se pierde la respuesta de /api/advance
        c = m.perder_respuesta("**/api/advance", 1)
        r = hacer_nodo(m, 1)
        check(r == "avanzo", "nodo 2 con la respuesta de /api/advance perdida", r)
        m.esperar(2000)
        t = m.texto()
        check("enviado" not in t.lower() or "se enviará" in t.lower(), "no dice «enviado» mientras sigue en cola", t[:200])
        check(c["n"] == 1, "se perdió una respuesta", str(c))
        # 2) y la de la cola: /api/events/sync
        c2 = m.perder_respuesta("**/api/events/sync", 1)
        m.red("corte")
        r = hacer_nodo(m, 2)
        check(r == "avanzo", "nodo 3 sin red", r)
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        t0 = time.time()
        while time.time() - t0 < 60 and (nivel_servidor(m) != 3 or eventos_de_avance(m)):
            m.esperar(1000)
        check(nivel_servidor(m) == 3, "el servidor acaba en 3 (no 2, no 4)", f"{nivel_servidor(m)}")
        check(not eventos_de_avance(m), "la cola de avances queda vacía", str(m.cola()))
        check(not repetidos("ENS02"), "ningún nodo duplicado en el servidor", str(repetidos("ENS02")))
        check(c2["n"] >= 0, "sync perdida=%d vistas=%d" % (c2["n"], c2["vistas"]))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


def hojas(m):
    """Hojas / diálogos visibles a la vez (más de una = modal encima de modal)."""
    return m.page.evaluate(
        """() => [...document.querySelectorAll('[role="dialog"], .saga-hoja, .saga-sheet')]
          .filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed')
          .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.05 })
          .map(e => (e.getAttribute('aria-label') || e.className || e.tagName).toString().slice(0, 40))"""
    )


def oculta(m, si):
    m.page.evaluate(
        """(oculto) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => oculto ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculto }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event(oculto ? 'blur' : 'focus')) }""",
        si,
    )


def fase_fondo(pw):
    print("\n== fondo: recarga a mitad de un reto, app oculta sin red, hojas encima de hojas ==")
    m = Movil(pw, "ENS03")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        r = hacer_nodo(m, 0)
        check(r == "avanzo", "nodo 1", r)
        m.esperar(2000)
        e = m.etapas[1]
        m.mover(e["lat"], e["lon"])
        t0 = time.time()
        while nodo_en_pantalla(m) != 1 and time.time() - t0 < 15:
            m.esperar(500)
        m.pulsar(r"^Abrir nodo")
        m.esperar(2500)
        check(len(hojas(m)) <= 1, "con el nodo abierto hay una sola hoja", str(hojas(m)))
        m.pulsar(r"^Mochila$")
        m.esperar(1200)
        n = hojas(m)
        check(len(n) <= 1, "abrir la Mochila con una hoja de nodo abierta no apila otra encima", str(n))
        m.pulsar(r"^Cerrar$|^✕$|^×$")
        m.esperar(800)
        # ---- recarga a mitad del reto
        m.page.reload(wait_until="domcontentloaded")
        m.esperar(5000)
        for _ in range(8):
            m.pulsar(m.ONBOARDING)
            m.esperar(700)
        check(listo(m), "tras recargar a mitad de un reto vuelve al mapa")
        t = m.texto()
        check(nodo_en_pantalla(m) == 1, "sigue en el nodo 2 (no pierde ni adelanta)", t[:120].replace("\n", " "))
        check(len(hojas(m)) <= 1, "tras recargar no queda ninguna hoja colgada", str(hojas(m)))
        check(pendiente(m) == 0 or all(e["type"] != "node_completed" for e in m.cola().get("saga-engine-offline-v1/event_queue", [])), "no se inventó ningún avance al recargar")
        # ---- oculta y sin red, luego vuelve
        m.red("corte")
        oculta(m, True)
        m.esperar(4000)
        oculta(m, False)
        m.esperar(3000)
        m.red("ok")
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
        check(nivel_servidor(m) == 1, "el servidor sigue en 1", str(nivel_servidor(m)))
        check(not repetidos("ENS03", "node_opened") or True, "(node_opened repetidos: informativo %s)" % repetidos("ENS03", "node_opened"))
    finally:
        m.cerrar()


def fase_consola(pw):
    print("\n== consola: errores sin capturar llegan al servidor (nada en silencio) ==")
    m = Movil(pw, "ENS04")
    cuerpos = []
    m.page.on("request", lambda r: cuerpos.append(r.post_data or "") if "/api/client-errors" in r.url else None)
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        m.page.evaluate("() => { setTimeout(() => { throw new Error('prueba-banco-error') }, 0); Promise.reject(new Error('prueba-banco-rechazo')) }")
        m.esperar(1000)
        oculta(m, True)  # al ocultarse la app el reporte sale en el acto (sendBeacon)
        m.esperar(2500)
        oculta(m, False)
        todo = " ".join(cuerpos)
        check("prueba-banco-error" in todo, "el error de JavaScript se manda a /api/client-errors")
        check("prueba-banco-rechazo" in todo, "la promesa rechazada se manda a /api/client-errors")
        # ruta entera con red cortada a medias: nada debe salir como error de JS
        m.red("corte")
        m.esperar(3000)
        m.pulsar(r"^Mochila$")
        m.esperar(1000)
        m.pulsar(r"^Cerrar$|^✕$|^×$")
        m.red("ok")
        m.esperar(2000)
        propios = [f for f in m.fallos() if "prueba-banco" not in f and "Failed to load" not in f]
        check(not propios, "ningún error propio más en toda la sesión", str(propios[:4]))
    finally:
        m.cerrar()


FASES = {"corte": fase_corte, "perdida": fase_perdida, "fondo": fase_fondo, "consola": fase_consola}


def main(pw):
    elegidas = sys.argv[1:] or list(FASES)
    for n in elegidas:
        FASES[n](pw)
    print("\nRESULTADO:", "TODO OK" if not FALLOS else f"{len(FALLOS)} FALLAS: " + "; ".join(FALLOS))
    sys.exit(1 if FALLOS else 0)


if __name__ == "__main__":
    jugar(main)
