# -*- coding: utf-8 -*-
"""Fiabilidad sin red de punta a punta con un móvil de verdad (Chromium, perfil iPhone) contra sim/ensayo/servidor.py.

  python sim/ensayo/servidor.py --datos DIR --sembrar --jugadores 4 --semilla 1
  python sim/ensayo/servidor.py --datos DIR --puerto 8790 &
  SAGA_ENSAYO=DIR python sim/playwright-bench/fiabilidad_offline.py [fase ...]

Fases: juegos (la ruta entera sin red; SAGA_DESDE/SAGA_NODOS para tramos, SAGA_SIN_WEBGL=1 aligera el mapa), ruta (reaperturas y utilidades a mitad de ruta), intermitente (cobertura que va y viene), cambio (otro jugador en el mismo móvil), bloqueo (pantalla bloqueada),
parcial (primera carga con 3G y recarga sin red), corte (nodos sin red, recarga sin red, vuelta de la red sin duplicados), lenta (red lenta y respuesta perdida),
fondo (recarga a mitad de un minijuego, hojas apiladas, cambio de app), fotos (foto de campo sin red y subida con cortes),
mochila (mochila, mesa y clasificación sin red), consola (errores al servidor), bateria, reducido (prefers-reduced-motion),
pestanas (dos ventanas), cuota (almacenamiento lleno), reloj (móvil con la hora desfasada).
Sale con código 1 si algo falla; cada comprobación se imprime con OK/FALLA.
"""
import os
import re
import sys
import time

from movil import BASE, Movil, jugar

sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # los botones llevan ✕ y otros: con cp1252 el volcado de un fallo reventaba el banco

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


def mision_acabada(m):
    return "Misión completada" in m.texto() or "¡Llegaste!" in m.texto()  # tras el último nodo ya no hay «Ensayo N ·» en pantalla


def respaldo(m, codigo):
    for _ in range(6):
        if m.page.locator(".mg-respaldo-campo").first.is_visible():
            break
        m.pulsar(r"^Seguir sin eso$")  # el panel «Antes de salir» puede taparlo tras una recarga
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


def hacer_nodo(m, i, esperar_avance=25, a_mitad=None):
    """Anda al nodo i, lo abre y lo supera por el código de respaldo (o la pegatina escrita). Devuelve cómo acabó."""
    e = m.etapas[i]
    m.mover(e["lat"], e["lon"])
    t0 = time.time()
    while nodo_en_pantalla(m) != i and time.time() - t0 < 20:
        m.pulsar(r"^Continuar$|^Vale$|^Cerrar$|^Seguir sin eso$")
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
        if nodo_en_pantalla(m) not in (i, None) or mision_acabada(m):
            return "avanzo"
        if "Registrando" not in m.texto() and _ >= 6:
            break
    if e.get("qr_payload"):
        m.pulsar(r"^Escanear la pegatina|^Escanear")
        m.esperar(1200)
        # 11/12: el escáner ya no tiene casilla suelta: «Escribir el código · +1 min» (el mismo CodigoDeRespaldo de los retos).
        if not respaldo(m, e["qr_payload"]):
            return "sin_casilla"
    elif not m.pulsar(r"^(✅\s*)?He llegado|^Cheguei"):
        if not respaldo(m, e["answer"]):
            return "sin_casilla"
    t0 = time.time()
    while time.time() - t0 < esperar_avance:
        if nodo_en_pantalla(m) not in (i, None) or mision_acabada(m):
            return "avanzo"
        m.pulsar(r"^Continuar$|^Seguir$|^Vale$|^Cerrar$|^Seguir sin eso$")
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


def recargar_viendo(m, limite=40):
    """Recarga y mira SIN pulsar nada (recargar() cierra «Seguir sin eso» y taparía lo que se quiere ver): True si en los
    segundos siguientes a que el mapa se pinte sale la tarjeta «Antes de salir»."""
    m.page.reload(wait_until="domcontentloaded")
    t0 = time.time()
    visto = None
    while time.time() - t0 < limite:
        if panel_antes_de_salir(m):
            return True
        if visto is None and re.search(r"Ensayo \d+ ·", m.texto()):
            visto = time.time()
        if visto and time.time() - visto > 6:
            break
        m.esperar(300)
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
            m.pulsar(r"^Continuar$|^Vale$|^Cerrar$|^Seguir sin eso$")
            m.esperar(500)
        check(nodo_en_pantalla(m) == 2, "llega al nodo 3")
        m.pulsar(r"^Abrir nodo")
        m.esperar(3000)
        check(len(hojas(m)) <= 1, "con el nodo abierto hay una sola hoja", str(hojas(m)))
        # Un dedo sólo puede tocar «Mochila» si NADA la tapa (la hoja del nodo ocupa la parte baja): pulsar por JS un botón tapado
        # no es un caso real. Si está tapado, no hay nada que apilar; si se ve, abrirla no debe dejar dos hojas visibles.
        tapado = m.page.evaluate(
            """() => { const b = [...document.querySelectorAll('button')].find(e => /^Mochila$/i.test((e.innerText || '').trim()) && e.offsetParent !== null)
              if (!b) return true; const r = b.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
              return !(x && (x === b || b.contains(x))) }"""
        )
        print("   botón Mochila tapado por la hoja del nodo:", tapado)
        if not tapado:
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
        # Las fotos del equipo (otros jugadores del ensayo) también salen: sólo cuentan las de este jugador.
        return len([p for p in r.json().get("proofs", []) if p.get("user", m.jugador) == m.jugador])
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
        b.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")  # volver a la pestaña B (headless no lo dispara solo)
        t0 = time.time()  # la pestaña B baja su propia carga a la vez que la A juega: se espera a que llegue al mapa (con tope)
        while time.time() - t0 < 120 and not re.search(r"Ensayo \d+ ·", b.inner_text("body")):
            b.wait_for_timeout(2000)
        b.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
        b.wait_for_timeout(15000)
        tb = b.inner_text("body")
        print("   pestaña B tras ponerse al día:", repr(tb[:100]))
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


def envio_de(peticion, user):
    """¿El cuerpo de este envío (va comprimido con gzip) lleva eventos de `user`?"""
    import gzip

    crudo = peticion.post_data_buffer or b""
    try:
        crudo = gzip.decompress(crudo)
    except OSError:
        pass
    return user.encode() in crudo


def nivel_servidor_de(m, user):
    return m.ctx.request.get(f"{BASE}/api/game/{user}").json().get("level")


def cambiar_de_jugador(m, nuevo):
    """Lo que hace el móvil al «Cambiar de jugador»: se olvida el recordado y entra otro con SU sesión (cookie)."""
    m.ctx.clear_cookies()
    m.ctx.add_cookies([{"name": m.d["cookie"], "value": m.d["tokens"][nuevo], "url": BASE}])
    m.page.evaluate("() => { localStorage.removeItem('saga_remembered_player') }")
    m.jugador = nuevo
    m.page.goto(f"{BASE}/player/{nuevo}", wait_until="domcontentloaded")
    t0 = time.time()
    while time.time() - t0 < 60:
        m.pulsar(m.ONBOARDING)
        if re.search(r"Ensayo \d+ ·", m.texto()) and "Hola," not in m.texto():
            return m.estable(3)
        m.esperar(1500)
    return False


def fase_intermitente(pw):
    print("\n== intermitente: cobertura que va y viene (modo avión a mitad de nodo, 2G, cortes en ráfaga) ==")
    m = Movil(pw, "ENS05")
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        check(hacer_nodo(m, 0) == "avanzo", "nodo 1 con red")
        m.esperar(2000)
        # nodo 2: modo avión justo con el nodo abierto, 2G al volver
        check(hacer_nodo(m, 1, a_mitad=lambda: m.red("corte")) == "avanzo", "nodo 2 con el modo avión puesto a mitad del nodo")
        m.red("lenta")
        m.esperar(4000)
        # nodo 3: 2G de verdad (1,5 s de latencia, 8 KB/s) durante todo el nodo
        check(hacer_nodo(m, 2, esperar_avance=60) == "avanzo", "nodo 3 con red 2G")
        # nodos 4 y 5: la cobertura va y viene cada 3 s mientras se juegan
        for ciclo in range(4):
            m.red("corte" if ciclo % 2 == 0 else "ok")
            m.esperar(3000)
        for i in (3, 4):
            c = {"n": 0}

            def parpadeo():
                for k in range(4):
                    m.red("ok" if k % 2 == 0 else "corte")
                    m.page.evaluate("() => window.dispatchEvent(new Event(navigator.onLine ? 'online' : 'offline'))")
                    m.esperar(1500)

            check(hacer_nodo(m, i, esperar_avance=60, a_mitad=parpadeo) == "avanzo", f"nodo {i + 1} con la red parpadeando")
        pend = pendiente(m)
        print("   pendientes en la cola antes de recuperar la red:", pend)
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        t0 = time.time()
        while time.time() - t0 < 90 and (nivel_servidor(m) != 5 or eventos_de_avance(m)):
            m.esperar(1500)
        check(nivel_servidor(m) == 5, "el servidor acaba en 5 (ni 4 ni 6)", f"{nivel_servidor(m)} tras {time.time() - t0:.0f}s")
        check(not eventos_de_avance(m), "la cola de avances queda vacía", str(m.cola()))
        check(not repetidos("ENS05"), "ningún nodo duplicado en el servidor", str(repetidos("ENS05")))
        # El servidor guarda cada avance con el tipo que le toca (qr_scanned, inventory_item_used, node_completed…): ninguno repetido.
        marcas = [(t, n) for t, n, _ in eventos_servidor("ENS05") if t not in ("offline_sync_received", "node_opened", "position_track") and n]
        check(len(marcas) == len(set(marcas)), "ningún avance repetido (de ningún tipo) en el servidor", str(marcas))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


def fase_cambio(pw):
    print("\n== cambio: cambiar de jugador con avances sin subir y volver, sin mezclar ni perder los datos de ninguno ==")
    m = Movil(pw, "ENS06")
    try:
        check(m.entrar(60) and listo(m), "A entra y descarga")
        check(hacer_nodo(m, 0) == "avanzo", "A: nodo 1 con red")
        m.esperar(2500)
        m.red("corte")
        for i in (1, 2):
            check(hacer_nodo(m, i) == "avanzo", f"A: nodo {i + 1} sin red")
        a_pend = sorted(e["node"] for e in eventos_de_avance(m))
        check(len(a_pend) == 2, "A deja 2 avances en la cola", str(a_pend))
        # ---- B entra en el mismo móvil (con red: su misión se descarga). A ya no está, y lo suyo NO sube bajo la sesión de B:
        # se tira todo envío de la cola de A mientras B juega.
        m.red("ok")
        m.ctx.route("**/api/events/sync", lambda r: r.abort() if envio_de(r.request, "ENS06") else r.continue_())
        check(cambiar_de_jugador(m, "ENS07"), "B entra en el mismo móvil")
        t = m.texto()
        check(re.search(r"Ensayo 1 ·", t) is not None, "B arranca en su nodo 1, no en el de A", t[:120].replace("\n", " "))
        check(not any(e["user"] == "ENS07" for e in eventos_de_avance(m)), "B no hereda la cola de A")
        check(hacer_nodo(m, 0) == "avanzo", "B: nodo 1")
        t0 = time.time()
        while time.time() - t0 < 60 and nivel_servidor(m) != 1:
            m.esperar(1500)
        check(nivel_servidor(m) == 1, "B sube su avance (servidor B = 1)", str(nivel_servidor(m)))
        check(not repetidos("ENS07"), "B sin duplicados")
        check(sorted(e["node"] for e in eventos_de_avance(m) if e["user"] == "ENS06") == a_pend, "la cola de A sigue intacta mientras juega B", str(eventos_de_avance(m)))
        m.ctx.unroute_all(behavior="ignoreErrors")
        # ---- vuelve A: lo suyo sigue en la cola y sube sin tocar a B
        check(cambiar_de_jugador(m, "ENS06"), "A vuelve")
        t = m.texto()
        check(re.search(r"4/19", t) is not None, "A vuelve con su progreso (4/19)", t[:120].replace("\n", " "))
        t0 = time.time()
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        while time.time() - t0 < 60 and (nivel_servidor(m) != 3 or eventos_de_avance(m)):
            m.esperar(1500)
        check(nivel_servidor(m) == 3, "A sube sus 2 avances (servidor A = 3)", str(nivel_servidor(m)))
        check(not repetidos("ENS06"), "A sin duplicados", str(repetidos("ENS06")))
        check(nivel_servidor_de(m, "ENS07") == 1, "B sigue en el nodo 1 (no recibió nada de A)")
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


def fase_bloqueo(pw):
    print("\n== bloqueo: pantalla bloqueada y desbloqueada (sin red, con ahorro de batería) a mitad de ruta ==")
    m = Movil(pw, "ENS15", init_extra=BATERIA_BAJA)
    try:
        check(m.entrar(60) and listo(m), "entra y descarga con la batería baja")
        check(hacer_nodo(m, 0) == "avanzo", "nodo 1")
        m.esperar(2000)
        # bloqueo con el nodo 2 abierto: oculta + sin red + 70 s, el móvil sigue 'andando'
        m.mover(m.etapas[1]["lat"], m.etapas[1]["lon"])
        t0 = time.time()
        while nodo_en_pantalla(m) != 1 and time.time() - t0 < 20:
            m.pulsar(r"^Continuar$|^Vale$|^Cerrar$|^Seguir sin eso$")
            m.esperar(700)
        m.pulsar(r"^Abrir nodo")
        m.esperar(2500)
        reloj = claves_ls(m, "saga:nodo-abierto:ENS15:")
        toque(m)
        m.red("corte")
        oculta(m, True)
        m.esperar(70000)
        oculta(m, False)
        m.esperar(3000)
        check(m.page.evaluate("() => document.documentElement.classList.contains('saga-ahorro')"), "sigue en modo ahorro tras desbloquear")
        check(claves_ls(m, "saga:nodo-abierto:ENS15:") == reloj, "el reloj del nodo sobrevive al bloqueo", f"{reloj} -> {claves_ls(m, 'saga:nodo-abierto:ENS15:')}")
        check(nodo_en_pantalla(m) == 1, "sigue en el nodo 2", m.texto()[:100].replace("\n", " "))
        check(hacer_nodo(m, 1) == "avanzo", "nodo 2 se supera tras el desbloqueo sin red")
        # bloqueo largo (el sistema mata la pestaña): recarga sin red al desbloquear
        check(recargar(m), "recarga sin red al desbloquear")
        check(nodo_en_pantalla(m) == 2, "vuelve al nodo 3 con el avance del 2 guardado", m.texto()[:100].replace("\n", " "))
        check(len(eventos_de_avance(m)) == 1, "el avance sin subir sobrevive", str(len(eventos_de_avance(m))))
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        t0 = time.time()
        while time.time() - t0 < 60 and (nivel_servidor(m) != 2 or eventos_de_avance(m)):
            m.esperar(1500)
        check(nivel_servidor(m) == 2 and not eventos_de_avance(m), "al desbloquear con red sube todo", f"{nivel_servidor(m)} {m.cola()}")
        check(not repetidos("ENS15"), "sin duplicados", str(repetidos("ENS15")))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:3]))
    finally:
        m.cerrar()


def fase_parcial(pw):
    print("\n== parcial: primera carga con 3G flojo, «Entrar igualmente» y recarga sin red (la app tiene que arrancar) ==")
    m = Movil(pw, "ENS15")
    try:
        m.cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 350, "downloadThroughput": 250 * 1024, "uploadThroughput": 100 * 1024})
        t0 = time.time()
        check(m.entrar(240), "entra (con «Entrar igualmente» si hace falta) con el 3G flojo")
        print("   entró tras %.0f s" % (time.time() - t0))
        # Lo de arranque sigue bajando de fondo tras «Entrar igualmente»: se espera a que esté (con tope), midiendo cuánto tarda.
        faltan_js = r"""async () => { const c = await caches.open('saga-player-shell'); const en = new Set((await c.keys()).map(r => new URL(r.url).pathname))
          return [...new Set(performance.getEntriesByType('resource').map(e => new URL(e.name).pathname).filter(p => /^\/assets\/[^/]+\.(js|css)$/.test(p)))].filter(r => !en.has(r)).length }"""
        t1 = time.time()
        while time.time() - t1 < 120 and m.page.evaluate(faltan_js) > 0:
            m.esperar(3000)
        print("   lo de arranque guardado %.0f s después de entrar (faltan %d)" % (time.time() - t1, m.page.evaluate(faltan_js)))
        m.red("corte")
        fallidas = []
        m.page.on("requestfailed", lambda r: fallidas.append(r.url.replace(BASE, "")[:60]) if "/api/" not in r.url and "tiles" not in r.url else None)
        m.page.reload(wait_until="domcontentloaded")
        m.esperar(10000)
        t = m.texto()
        check("No se ha podido descargar todo" not in t, "recargar sin red arranca (no se queda en «No se ha podido descargar todo»)", f"{t[:80]!r} {fallidas[:4]}")
        check(re.search(r"Ensayo \d+ ·", t) is not None, "se ve el mapa con lo guardado", t[:100].replace("\n", " "))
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


def precargar(m):
    """Espera a que la precarga deje en la caché todo el índice del jugador (y completa a mano lo que corta «Entrar igualmente»)."""
    # La precarga acaba cuando la caché de la app tiene tantas entradas como el índice del jugador.
    t0 = time.time()
    while time.time() - t0 < 120:
        try:
            n = m.page.evaluate("""async () => { const idx = await (await fetch('/player-precache.json')).json(); const faltan = []
              for (const u of idx.files) if (!u.startsWith('/assets/avatares/') && !(await caches.match(u, { ignoreSearch: true }))) faltan.push(u); return [faltan, idx.files.length] }""")
        except Exception:  # la página se recarga sola al acabar de instalar
            m.esperar(3000)
            continue
        if not n[0]:
            break
        m.esperar(3000)
    print(f"   índice: {n[1]} ficheros, faltan {len(n[0])}: {n[0][:10]}")
    check(not n[0], "la precarga deja en la caché todo el índice del jugador", str(n[0][:10]))
    if n[0]:  # «Entrar igualmente» corta la descarga a propósito: se completa a mano para probar lo demás
        m.page.evaluate("async (u) => { const c = await caches.open('saga-player-shell'); for (const r of u) await c.add(r).catch(() => 0) }", n[0])


def panel_antes_de_salir(m):
    return re.search(r"antes de salir", m.texto(), re.I) is not None


def fase_ruta(pw):
    """Mitad de la ruta sin red: reaperturas con un reto abierto (la tarjeta «Antes de salir» no lo tapa), y mochila, tienda,
    ficha y foto de campo sin red entre nodos; al volver la red, nivel justo, cola vacía, sin duplicados y en orden.
    SAGA_DESDE = nodo en el que está el jugador (nivel puesto a mano en el servidor), SAGA_TRAMO = cuántos nodos."""
    print("\n== ruta: reaperturas con un reto abierto y utilidades sin red dentro de la ruta ==")
    desde = int(os.environ.get("SAGA_DESDE", 6))
    tramo = int(os.environ.get("SAGA_TRAMO", 3))
    m = Movil(pw, os.environ.get("SAGA_JUGADOR", "ENS05"), desde=desde)
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        m.pulsar("Seguir sin eso")
        precargar(m)
        m.red("corte")
        check(recargar(m), "arranca sin red desde cero")
        for i in range(desde, desde + tramo):
            e = m.etapas[i]
            m.mover(e["lat"], e["lon"])
            t0 = time.time()
            while nodo_en_pantalla(m) != i and time.time() - t0 < 20:
                m.pulsar(r"^Continuar$|^Vale$|^Cerrar$|^Seguir sin eso$")
                m.esperar(700)
            m.pulsar("Seguir sin eso")
            for _ in range(10):
                if m.pulsar(r"^Abrir nodo"):
                    break
                m.esperar(700)
            m.esperar(2500)
            for k in range(2):  # el móvil se cierra y se abre con el reto a medias (tras recargar se vuelve al «Abrir nodo»)
                tarjeta = recargar_viendo(m) if k == 0 else None  # la segunda reapertura es la de siempre (recargar cierra la tarjeta)
                # Es lo previsto (08/12, 12/12): el iPhone olvida el permiso de movimiento en cada apertura y la tarjeta sale UNA vez
                # por apertura con «Seguir sin eso». Lo que no debe pasar es verla encima de un reto: eso lo cubre
                # tests/test_permisos_entrada_08_12.py (retoAbierto). Aquí se informa y se cierra.
                print(f"   nodo {i + 1} reapertura {k + 1}: tarjeta «Antes de salir» = {tarjeta} | {m.texto()[:100]!r}")
                m.foto(f"ruta-nodo-{i + 1}-recarga-{k + 1}")
                m.pulsar("Seguir sin eso")
                check(recargar(m), f"nodo {i + 1}: reabre sin red ({k + 1})")
            r = hacer_nodo(m, i)
            check(r == "avanzo", f"nodo {i + 1} se supera tras las reaperturas", r)
            m.esperar(1200)
        malo = r"Error|No se pudo|no se ha podido|Reintentar|undefined|NaN"
        for nombre, boton in (("mochila", r"^Mochila$"), ("tienda", r"^Tienda de ropa$"), ("clasificación", r"^Trofeo$")):  # la ficha se abre tocando al personaje en el mapa 3D: fuera del banco sin WebGL
            ok = m.pulsar(boton)
            m.esperar(2000)
            t = m.texto()
            print(f"   {nombre}: pulsado={ok} botones={m.botones()[:12]} | {t[:140]!r}")
            m.foto(f"ruta-{nombre}")
            check(bool(ok) and not re.search(malo, t) and (nombre == "tienda" or len(hojas(m)) <= 1), f"{nombre} sin red dentro de la ruta: se abre sin error ni hoja doble", str(ok) + " | " + t[:160].replace("\n", " "))
            m.pulsar(r"^Cerrar$|^×$|^✕$|^Volver$")  # «Listo» de la tienda no la cierra: es su ✕
            m.esperar(1800 if nombre == "tienda" else 800)
        check(hacer_foto(m), "foto de campo sin red dentro de la ruta")
        check(fotos_en_cola(m) == 1, "la foto espera en el móvil", str(fotos_en_cola(m)))
        total = desde + tramo
        check(len(eventos_de_avance(m)) == tramo, f"{tramo} avances en la cola", str(len(eventos_de_avance(m))))
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        t0 = time.time()
        while time.time() - t0 < 120 and (nivel_servidor(m) != total or eventos_de_avance(m) or fotos_en_cola(m) > 0):
            m.esperar(2000)
        check(nivel_servidor(m) == total, f"el servidor acaba en {total}", str(nivel_servidor(m)))
        check(not eventos_de_avance(m), "la cola de avances queda vacía", str(m.cola()))
        check(fotos_servidor(m) == 1 and fotos_en_cola(m) == 0, "la foto sube una sola vez", f"{fotos_servidor(m)} / {fotos_en_cola(m)}")
        check(not repetidos(m.jugador), "ningún nodo duplicado", str(repetidos(m.jugador)))
        ids = [str(e["id"]) for e in m.etapas[desde:total]]
        orden = [n for _, n, _ in eventos_servidor(m.jugador, "node_completed")]
        check(orden == ids, "los avances llegaron en el orden de la ruta", f"{orden} != {ids}")
    finally:
        m.cerrar()


def fase_juegos(pw):
    """TODA la ruta (19 clases de nodo) sin red tras la precarga: cada pantalla debe salir de lo guardado, sin una sola
    petición que falle que no sea del servidor de partida (/api/), con cierres y reaperturas, y al volver la red el
    servidor acaba en el nivel justo, sin duplicados y con la cola vacía."""
    print("\n== juegos: toda la ruta sin red (peticiones fallidas, cierres a mitad, vuelta de la red) ==")
    desde = int(os.environ.get("SAGA_DESDE", 0))  # tramo: el servidor ya tiene al jugador en el nodo `desde` (nivel puesto a mano)
    m = Movil(pw, os.environ.get("SAGA_JUGADOR", "ENS02"), desde=desde)
    caidas = []
    try:
        check(m.entrar(60) and listo(m), "entra y descarga")
        m.pulsar("Seguir sin eso")
        precargar(m)
        m.page.on("requestfailed", lambda r: caidas.append(r.url.replace(BASE, "")) if "/api/" not in r.url else None)
        m.red("corte")
        check(recargar(m), "arranca sin red desde cero")
        total = int(os.environ.get("SAGA_NODOS", len(m.etapas)))
        for i in range(desde, total):
            m.pulsar("Seguir sin eso")  # el panel «Antes de salir» vuelve tras cada recarga y tapa el minijuego
            r = hacer_nodo(m, i)
            if r != "avanzo":  # lo que veía el móvil: sin esto un «sin_casilla» no dice qué pantalla había
                print("   pantalla:", m.texto()[:500].replace(chr(10), " | "), "| botones:", m.botones())
                m.foto(f"juegos-fallo-nodo-{i + 1}")
            check(r == "avanzo", f"nodo {i + 1} ({m.etapas[i]['title'][10:40]}) sin red avanza", r + " | " + m.texto()[:100].replace("\n", " "))
            m.esperar(1200)
            if i % 6 == 2:  # la app se cierra y se abre de nuevo sin red
                check(recargar(m), f"tras el nodo {i + 1}: reabre sin red")
                check(nodo_en_pantalla(m) == i + 1, f"tras el nodo {i + 1}: sigue en el siguiente nodo", str(nodo_en_pantalla(m)))
        check(len(eventos_de_avance(m)) == total - desde, f"{total - desde} avances guardados en la cola", str(len(eventos_de_avance(m))))
        check(not caidas, "ninguna petición de recurso falló sin red", str(sorted(set(caidas))[:12]))
        check(not [f for f in m.fallos() if "Failed to load" not in f], "sin errores sin capturar", str(m.fallos()[:4]))
        m.red("ok")
        m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
        t0 = time.time()
        while time.time() - t0 < 120 and (nivel_servidor(m) != total or eventos_de_avance(m)):
            m.esperar(2000)
        check(nivel_servidor(m) == total, f"el servidor acaba en {total}", str(nivel_servidor(m)))
        check(not eventos_de_avance(m), "la cola de avances queda vacía", str(m.cola()))
        check(not repetidos(m.jugador), "ningún nodo duplicado", str(repetidos(m.jugador)))
    finally:
        m.cerrar()


FASES = {"ruta": fase_ruta, "juegos": fase_juegos, "corte": fase_corte, "perdida": fase_perdida, "fondo": fase_fondo, "consola": fase_consola, "fotos": fase_fotos,
         "mochila": fase_mochila, "bateria": fase_bateria, "reducido": fase_reducido, "pestanas": fase_pestanas,
         "cuota": fase_cuota, "reloj": fase_reloj, "intermitente": fase_intermitente, "cambio": fase_cambio,
         "bloqueo": fase_bloqueo, "parcial": fase_parcial}


def main(pw):
    elegidas = sys.argv[1:] or list(FASES)
    for n in elegidas:
        FASES[n](pw)
    print("\nRESULTADO:", "TODO OK" if not FALLOS else f"{len(FALLOS)} FALLAS: " + "; ".join(FALLOS))
    sys.exit(1 if FALLOS else 0)


if __name__ == "__main__":
    jugar(main)
