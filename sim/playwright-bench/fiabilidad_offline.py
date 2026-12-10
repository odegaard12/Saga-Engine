# -*- coding: utf-8 -*-
"""Fiabilidad sin red de punta a punta con un móvil de verdad (Chromium, perfil iPhone) contra sim/ensayo/servidor.py.

  python sim/ensayo/servidor.py --datos DIR --sembrar --jugadores 4 --semilla 1
  python sim/ensayo/servidor.py --datos DIR --puerto 8790 &
  SAGA_ENSAYO=DIR python sim/playwright-bench/fiabilidad_offline.py [fase ...]

Fases: corte (nodos sin red, recarga sin red, vuelta de la red sin duplicados), lenta (red lenta y respuesta perdida),
fondo (recarga a mitad de un minijuego, hojas apiladas, cambio de app), fotos (foto de campo sin red y subida con cortes),
mochila (mochila, mesa y clasificación sin red), consola (errores al servidor), bateria, reducido (prefers-reduced-motion),
pestanas (dos ventanas), cuota (almacenamiento lleno), reloj (móvil con la hora desfasada).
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
    n = nodo_en_pantalla(m)
    if n is not None and n > i:  # un punto de control se supera solo al llegar: ya pasó mientras se esperaba
        return "avanzo"
    if n != i:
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
        t0 = time.time()
        while time.time() - t0 < 40 and not re.search(r"4/19", m.texto()):
            m.pulsar(m.ONBOARDING)
            m.esperar(800)
        t = m.texto()
        print(f"   reabierta sin red: {time.time() - t0:.0f} s hasta ver el mapa")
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
        t1 = time.time()
        while time.time() - t1 < 15 and eventos_de_avance(m):
            m.esperar(1000)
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


def errores_servidor(user, espera=0):
    """Lo que el servidor guardó en client-errors para el jugador (SQLite del ensayo, sólo lectura)."""
    import os
    import sqlite3

    db = os.path.join(os.environ.get("SAGA_ENSAYO", ""), "registro_analisis.sqlite3")
    t0 = time.time()
    while True:
        c = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
        try:
            filas = c.execute("select tipo,mensaje,detalle_json from errores where usuario=?", (user,)).fetchall()
        finally:
            c.close()
        texto = " ".join(" ".join(map(str, f)) for f in filas)
        if texto or time.time() - t0 >= espera:
            return texto
        time.sleep(1)


def claves_ls(m, prefijo):
    return m.page.evaluate("(p) => Object.keys(localStorage).filter(k => k.startsWith(p)).sort().map(k => k + '=' + localStorage.getItem(k))", prefijo)


def recargar(m, limite=60):
    m.page.reload(wait_until="domcontentloaded")
    t0 = time.time()
    while time.time() - t0 < limite:
        m.pulsar(m.ONBOARDING)
        if re.search(r"Ensayo \d+ ·", m.texto()) and "Hola," not in m.texto():
            return m.estable(3)
        m.esperar(1000)
    return False


def toque(m):
    """Un toque real en la pantalla (el antitrampas sólo cobra una salida si el jugador estaba tocando)."""
    m.page.mouse.click(195, 420)


def fase_fondo(pw):
    print("\n== fondo: recarga a mitad de un minijuego, hojas apiladas, cambio de app y vuelta ==")
    m = Movil(pw, "ENS03")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        m.pulsar("Seguir sin eso")
        for i in (0, 1):
            r = hacer_nodo(m, i)
            check(r == "avanzo", f"nodo {i + 1}", r)
            m.esperar(1500)
        # ---- abrir el nodo 3 (minijuego) y dejarlo a medias
        e = m.etapas[2]
        m.mover(e["lat"], e["lon"])
        t0 = time.time()
        while nodo_en_pantalla(m) != 2 and time.time() - t0 < 20:
            m.pulsar(r"^Continuar$|^Vale$|^Cerrar$")
            m.esperar(500)
        check(nodo_en_pantalla(m) == 2, "llega al nodo 3")
        m.pulsar(r"^Abrir nodo")
        m.esperar(3000)
        check(len(hojas(m)) <= 1, "con el nodo abierto hay una sola hoja", str(hojas(m)))
        m.pulsar(r"^Mochila$")
        m.esperar(1200)
        n = hojas(m)
        check(len(n) <= 1, "abrir la Mochila con una hoja de nodo abierta no apila otra encima", str(n))
        m.pulsar(r"^Cerrar$|^✕$|^×$")
        m.esperar(800)
        reloj_antes = claves_ls(m, "saga:nodo-abierto:ENS03:")
        partidas_antes = claves_ls(m, "saga:partida:")
        print("   reloj del nodo:", reloj_antes, "| partidas:", len(partidas_antes))
        check(len(reloj_antes) == 1, "el nodo abierto tiene su reloj guardado", str(reloj_antes))
        m.esperar(6000)
        # ---- recarga a mitad del reto
        check(recargar(m), "tras recargar a mitad de un minijuego vuelve al mapa")
        reloj_despues = claves_ls(m, "saga:nodo-abierto:ENS03:")
        check(reloj_despues == reloj_antes, "el reloj del nodo sigue siendo el de antes (sin ventaja ni reinicio)", f"{reloj_antes} -> {reloj_despues}")
        check(nodo_en_pantalla(m) == 2, "sigue en el nodo 3 (no pierde ni adelanta)", m.texto()[:100].replace("\n", " "))
        check(len(hojas(m)) <= 1, "tras recargar no queda ninguna hoja colgada", str(hojas(m)))
        check(not eventos_de_avance(m) or len(eventos_de_avance(m)) <= 0 or all(x["node"] != 9003 for x in eventos_de_avance(m)), "no se inventó el avance del nodo 3 al recargar")
        m.pulsar(r"^Abrir nodo")
        m.esperar(2500)
        check(claves_ls(m, "saga:nodo-abierto:ENS03:") == reloj_antes, "reabrir la hoja no reinicia el reloj", str(claves_ls(m, "saga:nodo-abierto:ENS03:")))
        check(len(hojas(m)) <= 1, "una sola hoja al reabrir", str(hojas(m)))
        # ---- cambio de app: salida corta (no cobra) y salida larga (cobra una vez)
        toque(m)
        oculta(m, True)
        m.esperar(2000)
        oculta(m, False)
        m.esperar(1500)
        corta = claves_ls(m, "saga:partida:salidas:")
        check(not corta, "una salida de 2 s no se cobra", str(corta))
        toque(m)
        m.esperar(400)
        oculta(m, True)
        m.esperar(8000)
        oculta(m, False)
        m.esperar(2500)
        larga = claves_ls(m, "saga:partida:salidas:")
        check(len(larga) == 1 and larga[0].endswith("=1"), "una salida de 8 s se cobra UNA vez (no doble por blur + visibilidad)", str(larga))
        check(len(hojas(m)) <= 1, "tras volver sigue una sola hoja", str(hojas(m)))
        # recargar tras cobrar: la cuenta no se pierde
        check(recargar(m), "recarga tras la salida")
        check(claves_ls(m, "saga:partida:salidas:") == larga, "la salida cobrada sobrevive a la recarga", str(claves_ls(m, "saga:partida:salidas:")))
        # ---- sin red y oculta, luego vuelve
        m.red("corte")
        oculta(m, True)
        m.esperar(3000)
        oculta(m, False)
        m.esperar(2000)
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        m.esperar(4000)
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
        check(nivel_servidor(m) == 2, "el servidor sigue en el nodo 3 (nivel 2)", str(nivel_servidor(m)))
        ab = eventos_servidor("ENS03", "node_opened")
        print("   node_opened en el servidor para el nodo 9003: %d (registro + reloj, a propósito)" % len([1 for _, n, _ in ab if n == "9003"]))
    finally:
        m.cerrar()


# ---------------------------------------------------------------------------------------------------- campo
def hacer_foto(m):
    """Foto de campo con la cámara de mentira: abrir, disparar, «Usar foto». True si pasó los tres pasos."""
    a = m.pulsar(r"^Hacer foto de campo")
    b = c = None
    for _ in range(20):  # el obturador no se puede pulsar hasta que la cámara arranca
        m.esperar(700)
        b = m.pulsar(r"^Disparar foto")
        if b:
            break
    for _ in range(20):
        m.esperar(700)
        c = m.pulsar(r"^Usar foto")
        if c:
            break
    m.esperar(1500)
    return bool(a and b and c)


def fotos_en_cola(m):
    try:
        return _fotos_en_cola(m)
    except Exception:
        return -1


def _fotos_en_cola(m):
    return m.page.evaluate(
        """() => new Promise((res) => { const o = indexedDB.open('SagaOfflinePhotos'); o.onsuccess = () => { const db = o.result; const n = [...db.objectStoreNames]; if (!n.length) { db.close(); return res(0) } const g = db.transaction(n[0]).objectStore(n[0]).count(); g.onsuccess = () => { db.close(); res(g.result) }; g.onerror = () => { db.close(); res(-1) } }; o.onerror = () => res(-1) })"""
    )


def fotos_servidor(m):
    try:
        r = m.ctx.request.get(f"{BASE}/api/field-proofs?user={m.jugador}", timeout=8000)
        return len(r.json().get("proofs", []))
    except Exception:
        return -1


def subidas_de_foto(m):
    return [p for p in m.peticiones if p[1] == "POST" and p[2].startswith("/api/field-proofs")]


def fase_fotos(pw):
    print("\n== fotos: foto de campo sin red (cola), 3 fotos con cortes intermedios, sin subir dos veces ==")
    m = Movil(pw, "ENS08")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        m.pulsar("Seguir sin eso")
        m.esperar(800)
        m.red("corte")
        m.esperar(1500)
        for k in range(3):
            ok = hacer_foto(m)
            check(ok, f"foto {k + 1} sin red (abrir, disparar, usar)", m.page.url[:60] + " | " + m.texto()[:120].replace("\n", " "))
            m.foto(f"fotos-0-tras-{k + 1}")
        n = fotos_en_cola(m)
        check(n == 3, "las 3 fotos esperan en el móvil", str(n))
        t = m.texto().lower()
        check("enviada" not in t, "no dice «enviada» mientras sigue en cola", t[:160])
        check(len(hojas(m)) <= 1, "no queda la cámara ni ninguna hoja colgada", str(hojas(m)))
        # cerrar y reabrir sin red: las fotos siguen
        check(recargar(m), "reabre la app sin red")
        check(fotos_en_cola(m) == 3, "las 3 fotos sobreviven a cerrar la app", str(fotos_en_cola(m)))
        m.foto("fotos-1-en-cola")
        # vuelve la red con cortes intermedios; además se pierde la respuesta de una subida (el servidor la aplica)
        perdida = m.perder_respuesta("**/api/field-proofs", 1)
        t0 = time.time()
        for ciclo in range(4):
            m.red("ok")
            m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
            m.esperar(5000)
            m.red("corte")
            m.esperar(2500)
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        while time.time() - t0 < 240 and (fotos_servidor(m) < 3 or fotos_en_cola(m) > 0):
            m.esperar(3000)
        print(f"   subidas POST: {len(subidas_de_foto(m))}, respuestas perdidas: {perdida['n']}, tardó {time.time() - t0:.0f} s")
        check(fotos_servidor(m) == 3, "el servidor tiene exactamente 3 fotos (ninguna perdida ni duplicada)", str(fotos_servidor(m)))
        check(fotos_en_cola(m) == 0, "la cola de fotos queda vacía", str(fotos_en_cola(m)))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
        m.foto("fotos-2-subidas")
    finally:
        m.cerrar()


def fase_mochila(pw):
    print("\n== mochila: mochila, mesa de trabajo y clasificación sin red (sin pantallas vacías ni en error) ==")
    m = Movil(pw, "ENS09")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        m.pulsar("Seguir sin eso")
        m.esperar(800)
        malo = r"Error|No se pudo|no se ha podido|Reintentar|undefined|NaN"
        for fase in ("con red", "sin red", "reabierta sin red"):
            if fase == "sin red":
                m.red("corte")
                m.esperar(1500)
            if fase == "reabierta sin red":
                check(recargar(m), "reabre sin red")
                m.pulsar("Seguir sin eso")
                m.esperar(500)
            m.pulsar(r"^Mochila$")
            m.esperar(1500)
            t = m.texto()
            check(re.search(r"Objetos", t) is not None and not re.search(malo, t), f"Mochila {fase}: se ve y sin error", t[:200].replace("\n", " "))
            m.pulsar(r"^Mesa$")
            m.esperar(1500)
            t = m.texto()
            print("   mesa:", repr(t[:160]))
            check(not re.search(malo, t) and len(hojas(m)) <= 1, f"Mesa de trabajo {fase}: sin error ni hoja doble", t[:200].replace("\n", " "))
            m.foto(f"mochila-mesa-{fase.replace(' ', '_')}")
            m.pulsar(r"^Cerrar$")
            m.esperar(800)
            m.pulsar(r"^Trofeo$")
            m.esperar(1800)
            t = m.texto()
            check("Clasificación" in t and not re.search(malo, t) and re.search(r"TU PUESTO|jugadores|Sin empezar|puesto", t, re.I) is not None, f"Clasificación {fase}: con datos y sin error", t[:200].replace("\n", " "))
            m.foto(f"clasificacion-{fase.replace(' ', '_')}")
            m.pulsar(r"^Cerrar$|^×$|^✕$")
            m.esperar(800)
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


BATERIA_BAJA = """
(() => { const b = { level: 0.1, charging: false, addEventListener() {}, removeEventListener() {} }; navigator.getBattery = () => Promise.resolve(b) })()
"""


def fase_bateria(pw):
    print("\n== bateria: batería al 10 % sin cargar (ahorro automático) ==")
    m = Movil(pw, "ENS10", init_extra=BATERIA_BAJA)
    try:
        check(m.entrar(60) and listo(m), "entra y descarga con la batería baja")
        m.esperar(2500)
        ahorro = m.page.evaluate("() => document.documentElement.classList.contains('saga-ahorro')")
        check(ahorro, "el ahorro automático se activa (clase saga-ahorro)", str(m.page.evaluate("() => localStorage.getItem('saga:bateria-baja')")))
        r = hacer_nodo(m, 0)
        check(r == "avanzo", "nodo 1 con ahorro", r)
        m.red("corte")
        for i in (1, 2):
            check(hacer_nodo(m, i) == "avanzo", f"nodo {i + 1} sin red y con ahorro")
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        t0 = time.time()
        while time.time() - t0 < 60 and nivel_servidor(m) != 3:
            m.esperar(1500)
        check(nivel_servidor(m) == 3, "al volver la red sube todo con la batería baja", str(nivel_servidor(m)))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


def fase_reducido(pw):
    print("\n== reducido: prefers-reduced-motion: reduce (nada depende de una animación para avanzar) ==")
    m = Movil(pw, "ENS11", reduced_motion="reduce")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga con menos movimiento")
        check(m.page.evaluate("() => matchMedia('(prefers-reduced-motion: reduce)').matches"), "el navegador anuncia reduce")
        for i in (0, 1, 2):
            r = hacer_nodo(m, i)
            check(r == "avanzo", f"nodo {i + 1} con reduce", r)
            m.esperar(1200)
        infinitas = m.page.evaluate(
            """() => [...document.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return s.animationName !== 'none' && s.animationIterationCount === 'infinite' && s.animationDuration !== '0s' && e.offsetParent !== null }).map(e => (e.className || e.tagName).toString().slice(0, 40))"""
        )
        print("   animaciones infinitas con reduce:", infinitas[:8], len(infinitas))
        check(len(infinitas) <= 3, "con reduce casi nada gira sin parar", str(infinitas[:8]))
        check(nivel_servidor(m) == 3, "el servidor llegó a 3", str(nivel_servidor(m)))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


def fase_pestanas(pw):
    print("\n== pestanas: dos ventanas abiertas a la vez con el mismo jugador ==")
    m = Movil(pw, "ENS12")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga en la pestaña A")
        m.pulsar("Seguir sin eso")
        b = m.ctx.new_page()
        b.goto(f"{BASE}/player/{m.jugador}", wait_until="domcontentloaded")
        b.wait_for_timeout(15000)
        tb = b.inner_text("body")
        print("   pestaña B:", repr(tb[:140]))
        check(re.search(r"Ensayo \d+ ·|Abrir nodo|Acércate|Hola|Bajando|Entrar", tb) is not None, "la pestaña B arranca (con la A abierta)")
        r = hacer_nodo(m, 0)
        check(r == "avanzo", "nodo 1 en la pestaña A", r)
        m.esperar(3000)
        b.bring_to_front()
        b.wait_for_timeout(35000)
        tb = b.inner_text("body")
        print("   pestaña B tras 35 s:", repr(tb[:100]))
        check(not repetidos("ENS12"), "ningún nodo duplicado en el servidor", str(repetidos("ENS12")))
        check(nivel_servidor(m) == 1, "el servidor está en el nodo 1", str(nivel_servidor(m)))
        check(re.search(r"2/19", tb) is not None, "la pestaña B también muestra 2/19 (se puso al día)", tb[:120].replace("\n", " "))
        b.close()
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar (A)", str(m.fallos()[:3]))
    finally:
        m.cerrar()


CUOTA = """
(() => {
  window.__sinEspacio = false
  const lanza = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError') }
  for (const f of ['put', 'add']) {
    const o = IDBObjectStore.prototype[f]
    IDBObjectStore.prototype[f] = function (...a) { if (window.__sinEspacio) lanza(); return o.apply(this, a) }
  }
})()
"""


def fase_cuota(pw):
    print("\n== cuota: almacenamiento lleno (QuotaExceededError en IndexedDB) con aviso claro ==")
    m = Movil(pw, "ENS13", init_extra=CUOTA)
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        m.pulsar("Seguir sin eso")
        m.red("corte")
        m.esperar(1000)
        m.page.evaluate("() => { window.__sinEspacio = true }")
        e0 = m.etapas[0]
        m.mover(e0["lat"], e0["lon"])
        for _ in range(30):
            if m.pulsar(r"^Abrir nodo"):
                break
            m.esperar(500)
        t, r = "", "sin_aviso"
        for _ in range(20):  # el aviso es un toast: se mira mientras sale, no al final
            m.esperar(500)
            t = m.texto()
            if re.search(r"sin espacio|libera", t, re.I):
                break
        if nodo_en_pantalla(m) != 0:
            r = "avanzo"
        print("   resultado:", r, "|", repr(t[:220]))
        check(r != "avanzo", "con el móvil lleno el nodo NO se da por superado en falso", r)
        check(re.search(r"sin espacio|libera", t, re.I) is not None, "avisa claro: sin espacio en el móvil", t[:200].replace("\n", " "))
        check(len(hojas(m)) <= 1, "no queda ninguna hoja doble", str(hojas(m)))
        m.foto("cuota-1-aviso")
        m.page.evaluate("() => { window.__sinEspacio = false }")
        m.pulsar(r"^Cerrar$|^Vale$")
        r = hacer_nodo(m, 0)
        check(r == "avanzo", "con espacio otra vez, el nodo se supera", r)
        check(len(eventos_de_avance(m)) == 1, "un solo avance guardado (sin duplicar)", str(len(eventos_de_avance(m))))
        m.page.evaluate("() => { window.__sinEspacio = true }")
        hacer_foto(m)
        t = m.texto()
        print("   foto sin espacio:", repr(t[:200]))
        check(re.search(r"sin espacio|libera|no se ha podido|no se pudo", t, re.I) is not None, "la foto sin espacio también avisa", t[:200].replace("\n", " "))
        m.page.evaluate("() => { window.__sinEspacio = false }")
        check(not [f for f in m.fallos() if "Failed to load" not in f and "quota" not in f.lower()], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


RELOJ_ADELANTADO = """
(() => {
  const OFF = 2 * 3600 * 1000, R = Date.now.bind(Date), D = Date
  window.Date = class extends D { constructor(...a) { if (a.length === 0) super(R() + OFF); else super(...a) } static now() { return R() + OFF } }
  // Un móvil con la hora mal la tiene mal también en el GPS: la marca de cada fix va igual de adelantada.
  const g = navigator.geolocation, gc = g.getCurrentPosition.bind(g), wp = g.watchPosition.bind(g)
  const w = (cb) => cb && ((p) => cb({ coords: p.coords, timestamp: p.timestamp + OFF }))
  g.getCurrentPosition = (s, e, o) => gc(w(s), e, o)
  g.watchPosition = (s, e, o) => wp(w(s), e, o)
})()
"""


def fase_reloj(pw):
    print("\n== reloj: el reloj del móvil adelantado 2 h (nodos sin red y subida) ==")
    m = Movil(pw, "ENS14", init_extra=RELOJ_ADELANTADO)
    try:
        check(m.entrar(60) and listo(m), "entra y descarga con el reloj 2 h adelantado")
        r = hacer_nodo(m, 0)
        check(r == "avanzo", "nodo 1 con red", r)
        m.red("corte")
        for i in (1, 2):
            check(hacer_nodo(m, i) == "avanzo", f"nodo {i + 1} sin red")
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        t0 = time.time()
        while time.time() - t0 < 60 and nivel_servidor(m) != 3:
            m.esperar(1500)
        check(nivel_servidor(m) == 3, "el servidor acepta los avances pese al reloj adelantado", str(nivel_servidor(m)))
        check(not repetidos("ENS14"), "sin duplicados", str(repetidos("ENS14")))
        r = m.ctx.request.get(f"{BASE}/api/game/{m.jugador}").json()
        tot = r.get("total_time_ms") or r.get("total_ms") or 0
        print("   tiempo total del servidor (ms):", tot, "| claves:", [k for k in r][:14])
        check(tot < 40 * 60 * 1000, "el tiempo total no se inventa por el reloj del móvil (< 40 min)", str(tot))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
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
        # sendBeacon no lo ve page.on('request'): se mira lo que el servidor guardó de verdad.
        todo = " ".join(cuerpos) + " " + errores_servidor("ENS04", espera=8)
        check("prueba-banco-error" in todo, "el error de JavaScript llega al servidor (client-errors)")
        check("prueba-banco-rechazo" in todo, "la promesa rechazada llega al servidor (client-errors)")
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


FASES = {"corte": fase_corte, "perdida": fase_perdida, "fondo": fase_fondo, "consola": fase_consola, "fotos": fase_fotos,
         "mochila": fase_mochila, "bateria": fase_bateria, "reducido": fase_reducido, "pestanas": fase_pestanas,
         "cuota": fase_cuota, "reloj": fase_reloj}


def main(pw):
    elegidas = sys.argv[1:] or list(FASES)
    for n in elegidas:
        FASES[n](pw)
    print("\nRESULTADO:", "TODO OK" if not FALLOS else f"{len(FALLOS)} FALLAS: " + "; ".join(FALLOS))
    sys.exit(1 if FALLOS else 0)


if __name__ == "__main__":
    jugar(main)
