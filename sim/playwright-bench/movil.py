# -*- coding: utf-8 -*-
"""Un móvil de verdad (Chromium con perfil iPhone) contra el servidor del ensayo (sim/ensayo/servidor.py).

Lo común de los escenarios de fiabilidad sin red (fiabilidad_offline.py): entrar, pulsar por texto, andar al nodo, cortar la
red por CDP, recoger todo lo que pasa (errores de la página, promesas rechazadas, peticiones) y leer la cola de IndexedDB.
Playwright de Python (el de Node no está instalado en este banco).
"""
import json
import os
import re
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
OUT = AQUI / "out"
BASE = os.environ.get("SAGA_BASE_URL", "http://127.0.0.1:8790")
DATOS = Path(os.environ.get("SAGA_ENSAYO", str(Path(tempfile.gettempdir()) / "ens2"))) / "ensayo.json"

# Lo que instala en la página ANTES de que cargue nada: cualquier error que se escape (onerror, promesa rechazada) y
# cualquier console.error acaba en window.__fallos, para que ninguno pase en silencio.
INIT = r"""
(() => {
  const f = (window.__fallos = [])
  window.addEventListener('error', (e) => f.push('error: ' + (e.message || '') + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno))
  window.addEventListener('unhandledrejection', (e) => f.push('rechazo: ' + String((e.reason && (e.reason.stack || e.reason.message)) || e.reason).slice(0, 300)))
  const ce = console.error
  console.error = function (...a) { f.push('console.error: ' + a.map((x) => String((x && x.message) || x)).join(' ').slice(0, 300)); return ce.apply(this, a) }
  // Cuántas veces suena/vibra cada cosa (para cazar los avisos dobles).
  const v = (window.__vibraciones = [])
  if (navigator.vibrate) { const nv = navigator.vibrate.bind(navigator); navigator.vibrate = (p) => { v.push([Date.now(), JSON.stringify(p)]); return nv(p) } }
})()
"""


def cargar():
    return json.loads(DATOS.read_text(encoding="utf-8"))


class Movil:
    def __init__(self, pw, jugador="ENS01", desde=0, ancho=390, alto=844, dev="iPhone 14", reduced_motion="no-preference", init_extra=""):
        self.d = cargar()
        self.jugador = jugador
        self.etapas = self.d["etapas"]
        e = self.etapas[desde]
        self.pos = {"latitude": e["lat"] - 0.0003, "longitude": e["lon"] - 0.0002, "accuracy": 8}
        # Cámara de mentira (franja de colores) para la foto de campo y el escáner.
        self.browser = pw.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        disp = dict(pw.devices[dev])
        disp["device_scale_factor"] = 1
        disp["viewport"] = {"width": ancho, "height": alto}
        self.ctx = self.browser.new_context(**disp, geolocation=self.pos, permissions=["geolocation", "camera"],
                                            locale="es-ES", timezone_id="Europe/Madrid", reduced_motion=reduced_motion)
        self.ctx.add_init_script(INIT)
        # 22/12: con el personaje ya elegido (sin él, la app abre antes el vestuario y ningún escenario llegaba al mapa).
        self.ctx.add_init_script(f"try{{localStorage.setItem('saga:personaje:{jugador}','explorador')}}catch(e){{}}")
        if os.environ.get("SAGA_SIN_WEBGL"):
            # Aligera el banco: el mapa en software tarda minutos por nodo. Sin WebGL la app cae a la brújula sin mapa.
            self.ctx.add_init_script("(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/i.test(t) ? null : g.call(this, t, ...a) } })()")
        if init_extra:  # batería falsa, reloj desfasado…
            self.ctx.add_init_script(init_extra)
        self.ctx.add_cookies([{"name": self.d["cookie"], "value": self.d["tokens"][jugador], "url": BASE}])
        self.peticiones = []
        self.consola = []
        self.offline = False
        self.pagina()

    def pagina(self):
        self.page = self.ctx.new_page()
        self.cdp = self.ctx.new_cdp_session(self.page)
        self.cdp.send("Network.enable")
        self.cargas = 0
        self.page.on("load", lambda *_: setattr(self, "cargas", self.cargas + 1))
        self.page.on("pageerror", lambda e: self.consola.append("pageerror " + str(e)[:300]))
        self.page.on("console", lambda m: self.consola.append(m.type + " " + m.text[:200]) if m.type in ("error",) else None)
        self.page.on("request", lambda r: self.peticiones.append((time.time(), r.method, r.url.replace(BASE, ""))) if "/api/" in r.url else None)
        return self.page

    # ------------------------------------------------------------------ red
    def red(self, estado, latencia=0, bajada=-1, subida=-1, perdida=False):
        """estado: 'ok' | 'corte' | 'lenta'."""
        self.offline = estado == "corte"
        if estado == "corte":
            self.cdp.send("Network.emulateNetworkConditions", {"offline": True, "latency": 0, "downloadThroughput": 0, "uploadThroughput": 0})
            self.ctx.set_offline(True)
        elif estado == "lenta":
            self.ctx.set_offline(False)
            self.cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 1500, "downloadThroughput": 8 * 1024, "uploadThroughput": 4 * 1024})
        else:
            self.ctx.set_offline(False)
            self.cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1})

    def perder_respuesta(self, patron, veces=1):
        """El servidor RECIBE y aplica la petición, pero al móvil no le llega la respuesta (la cobertura se va justo ahí).
        Devuelve un contador {'n': veces que se perdió}."""
        cuenta = {"n": 0, "vistas": 0}

        def manejar(route):
            cuenta["vistas"] += 1
            if cuenta["n"] < veces:
                try:
                    route.fetch()  # llega al servidor y se aplica
                except Exception:
                    pass
                cuenta["n"] += 1
                route.abort("connectionreset")
            else:
                route.continue_()

        self.ctx.route(patron, manejar)
        return cuenta

    def mover(self, lat, lon):
        self.ctx.set_geolocation({"latitude": lat, "longitude": lon, "accuracy": 8})

    # ------------------------------------------------------------------ pantalla
    def texto(self):
        try:
            return self.page.inner_text("body")
        except Exception:
            return ""

    def pulsar(self, regex, excepto=None):
        try:
            return self._pulsar(regex, excepto)
        except Exception:  # la página navegaba justo ahora (recarga): se reintenta en la siguiente vuelta
            return None

    def _pulsar(self, regex, excepto=None):
        r = self.page.evaluate(
            """([f, x]) => {
          const r = new RegExp(f, 'i'), no = x ? new RegExp(x, 'i') : null
          const b = [...document.querySelectorAll('button, [role="button"]')].find((el) => {
            const t = (el.innerText || el.getAttribute('aria-label') || '').trim()
            return el.offsetParent !== null && !el.disabled && r.test(t) && !(no && no.test(t))
          })
          if (b) b.click()
          return b ? (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 40) : null
        }""",
            [regex, excepto],
        )
        return r

    def botones(self):
        return self.page.evaluate("""() => [...document.querySelectorAll('button, [role="button"]')].filter(e => e.offsetParent !== null).map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\\s+/g,' ').slice(0, 40)).filter(Boolean)""")

    def foto(self, nombre):
        OUT.mkdir(exist_ok=True)
        self.page.screenshot(path=str(OUT / f"{nombre}.png"))

    def esperar(self, ms):
        self.page.wait_for_timeout(ms)

    # ------------------------------------------------------------------ entrar
    ONBOARDING = r"^(✓ )?Listo$|Seguir sin eso|^Empezar|^Comezar|Entendido|^Siguiente|^Vamos|^Jugar|^Entrar ya$|^Vale$|^Saltar|Entrar igualmente"

    def entrar(self, limite=90):
        self.page.goto(f"{BASE}/player/{self.jugador}", wait_until="domcontentloaded", timeout=60000)
        t0 = time.time()
        while time.time() - t0 < limite:
            t = self.texto()
            if re.search(r"Abrir nodo|Acércate|Ya estás|Herramientas", t) and not re.search(r"Bajando el mapa|Preparando tu partida", t):
                return True
            self.pulsar(self.ONBOARDING)
            self.esperar(1500)
        return False

    def estable(self, seg=4, limite=40):
        """Espera a que la página lleve `seg` s sin recargarse sola (tras el primer arranque la app puede recargarse una vez)."""
        t0 = time.time()
        while time.time() - t0 < limite:
            antes = self.cargas
            self.esperar(seg * 1000)
            if self.cargas == antes:
                return True
        return False

    def cola(self):
        """Eventos pendientes en IndexedDB (event_queue), sin tocarlos."""
        return self.page.evaluate(
            """() => new Promise((res) => {
          const rq = indexedDB.databases ? indexedDB.databases() : Promise.resolve([])
          rq.then(async (dbs) => {
            const salida = {}
            for (const info of dbs) {
              await new Promise((ok) => {
                const o = indexedDB.open(info.name)
                o.onsuccess = () => {
                  const db = o.result
                  const nombres = [...db.objectStoreNames]
                  const q = nombres.filter((n) => /queue|cola|event/i.test(n))
                  if (!q.length) { db.close(); return ok() }
                  const tx = db.transaction(q, 'readonly')
                  let falta = q.length
                  for (const n of q) {
                    const g = tx.objectStore(n).getAll()
                    g.onsuccess = () => { salida[info.name + '/' + n] = g.result.map((e) => ({ id: e.id || e.client_event_id, type: e.type, node: e.node_id, user: e.user })); if (--falta === 0) { db.close(); ok() } }
                    g.onerror = () => { if (--falta === 0) { db.close(); ok() } }
                  }
                }
                o.onerror = () => ok()
              })
            }
            res(salida)
          })
        })"""
        )

    def fallos(self):
        try:
            return self.page.evaluate("() => window.__fallos || []")
        except Exception:
            return ["(página no disponible)"]

    def cerrar(self):
        # Con rutas puestas, cerrar sin quitarlas deja el navegador colgado esperando respuestas que nadie dará.
        try:
            self.ctx.unroute_all(behavior="ignoreErrors")
        except Exception:
            pass
        try:
            self.browser.close()
        except Exception:
            pass


def jugar(fn):
    with sync_playwright() as pw:
        fn(pw)
