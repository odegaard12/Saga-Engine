# -*- coding: utf-8 -*-
"""Prueba SIN COBERTURA del mapa del jugador, con la app de verdad (sim/ensayo/servidor.py) y un Chromium con perfil iPhone.

  python sim/playwright-bench/sin_cobertura.py            # siembra, arranca el servidor del ensayo, prueba y lo para
  SC_PUERTO=8794 SC_RED_LENTA=3g python sim/playwright-bench/sin_cobertura.py

Necesita frontend/dist (cd frontend && npx vite build) y `playwright install chromium`. UN solo navegador a la vez.
Comprueba (OK/FALLA, sale con 1 si falla algo):
  1. con red: el mapa pinta tu punto, los compañeros y los nodos (queryRenderedFeatures de saga-jugador/otros/nodos-iconos);
  2. SIN red (context.set_offline + CDP offline): siguen pintados los mismos; tus posiciones nuevas se encolan en local
     (position_track en IndexedDB o en el rastro en memoria) y no sale ninguna petición /api/ con éxito;
  3. vuelve la red: la cola se vacía y el servidor recibe el latido/los eventos;
  4. tiempo de carga en frío con red rápida vs red lenta (CDP Network.emulateNetworkConditions; SC_RED_LENTA=3g|2g, por defecto 3g).
Cada medida se imprime y se guarda en sim/playwright-bench/out/sin_cobertura.json (ignorado por git).
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]
PUERTO = int(os.environ.get("SC_PUERTO", "8794"))
DATOS = Path(tempfile.mkdtemp(prefix="sc_ens_"))
# movil.py lee estas dos al importarse
os.environ["SAGA_BASE_URL"] = f"http://127.0.0.1:{PUERTO}"
os.environ["SAGA_ENSAYO"] = str(DATOS)
sys.path.insert(0, str(AQUI))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from playwright.sync_api import sync_playwright  # noqa: E402

from movil import BASE, Movil as _Movil  # noqa: E402


class Movil(_Movil):
    """Como el de siempre, pero con ?depurar-mapa=1 (el único modo de que el mapa deje su asa en window.__sagaMapa)."""

    def entrar(self, limite=90):
        t0 = time.time()
        self.page.goto(f"{BASE}/player/{self.jugador}?depurar-mapa=1", wait_until="domcontentloaded", timeout=60000)
        while time.time() - t0 < limite:
            t = self.texto()
            if re.search(r"Abrir nodo|Acércate|Ya estás|Herramientas", t) and not re.search(r"Bajando el mapa|Preparando tu partida", t):
                return True
            self.pulsar(self.ONBOARDING)
            self.esperar(1500)
        return False

PERFILES = {"3g": (400, 400 * 1024 // 8, 400 * 1024 // 8), "2g": (800, 50 * 1024 // 8, 50 * 1024 // 8)}  # latencia ms, bajada B/s, subida B/s
FALLOS, MEDIDAS = [], {}


def check(cond, texto, extra=""):
    print(("  OK    " if cond else "  FALLA ") + texto + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FALLOS.append(texto)


def servidor():
    if not (RAIZ / "frontend" / "dist" / "index.html").exists():
        sys.exit("falta frontend/dist: cd frontend && npx vite build")
    py = sys.executable
    subprocess.run([py, str(RAIZ / "sim" / "ensayo" / "servidor.py"), "--datos", str(DATOS), "--sembrar", "--jugadores", "4", "--semilla", "1"], check=True, cwd=RAIZ)
    p = subprocess.Popen([py, str(RAIZ / "sim" / "ensayo" / "servidor.py"), "--datos", str(DATOS), "--puerto", str(PUERTO)], cwd=RAIZ,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            urllib.request.urlopen(BASE + "/api/version", timeout=2)
            return p
        except Exception:
            time.sleep(1)
    p.terminate()
    sys.exit("el servidor del ensayo no arranca")


LEER_MAPA = """() => {
  const m = window.__sagaMapa
  if (!m || !m.getLayer) return null
  const n = (capa) => (m.getLayer(capa) ? m.queryRenderedFeatures({ layers: [capa] }).length : -1)
  return { yo: n('saga-jugador-capa'), otros: n('saga-otros-capa'), nodos: n('saga-nodos-iconos-capa'), zoom: m.getZoom() }
}"""


def mapa(m):
    try:
        return m.page.evaluate(LEER_MAPA)
    except Exception as e:
        return {"error": str(e)[:100]}


def pendientes_posicion(m):
    """position_track en la cola de IndexedDB (event_queue) de este móvil."""
    c = m.cola()
    return sum(1 for lista in c.values() for e in lista if e.get("type") == "position_track")


def latidos_otros(pw, d, nombres, lat, lon):
    """Los demás aparecen en el mapa de ENS01: cada uno manda un latido con su posición (sesión propia de cada uno)."""
    for i, n in enumerate(nombres):
        r = pw.request.new_context(extra_http_headers={"Cookie": f"{d['cookie']}={d['tokens'][n]}", "Content-Type": "application/json"})
        r.post(f"{BASE}/api/heartbeat", data=json.dumps({"user": n, "lat": lat + 0.00004 * (i + 1), "lon": lon + 0.00003 * (i + 1), "accuracy": 8, "gps_status": "ok"}))
        r.dispose()


def carga_en_frio(pw, perfil):
    """Segundos desde que se abre la app hasta ver el mapa de juego, con la red del perfil (None = sin límite)."""
    m = Movil(pw, "ENS01")
    try:
        if perfil:
            lat, bajada, subida = PERFILES[perfil]
            m.cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": lat, "downloadThroughput": bajada, "uploadThroughput": subida})
        t0 = time.time()
        ok = m.entrar(limite=int(os.environ.get("SC_LIMITE_S", "240")))
        return round(time.time() - t0, 1), ok
    finally:
        m.cerrar()


def main():
    srv = servidor()
    try:
        d = json.loads((DATOS / "ensayo.json").read_text(encoding="utf-8"))
        e0 = d["etapas"][0]
        with sync_playwright() as pw:
            m = Movil(pw, "ENS01")
            try:
                print("\n== 1. con red ==")
                ok = m.entrar(int(os.environ.get("SC_LIMITE_S", "90")))
                check(ok, "entra y llega al mapa")
                m.estable(3)
                latidos_otros(pw, d, ["ENS02", "ENS03", "ENS04"], e0["lat"] - 0.0003, e0["lon"] - 0.0002)
                t0 = time.time()
                antes = None
                while time.time() - t0 < 150:  # quieto, el móvil late cada 60 s: con el PC cargado, 60 s justos no llegaban
                    antes = mapa(m)
                    if antes and antes.get("nodos", 0) > 0 and antes.get("otros", 0) > 0:
                        break
                    m.esperar(2000)
                print("   mapa:", antes)
                check(bool(antes) and antes.get("nodos", 0) > 0, "se pintan nodos", str(antes))
                check(bool(antes) and antes.get("otros", 0) > 0, "se pintan compañeros", str(antes))
                check(bool(antes) and antes.get("yo", 0) > 0, "se pinta tu punto", str(antes))
                MEDIDAS["con_red"] = antes

                print("\n== 2. sin red ==")
                p0 = len(m.peticiones)
                m.red("corte")
                n_cola0 = pendientes_posicion(m)
                # El rastro sin red se apunta con cada latido (30 s) y pasa a la cola al guardar el móvil (pagehide / app a segundo plano) o cada 5 muestras:
                # 130 s andando: si al cortar estaba quieto, el primer latido tarda 60 s y falla a los 70-75 (con 75 s, a veces no había muestra).
                for i in range(26):
                    m.mover(e0["lat"] - 0.0003 + i * 0.00003, e0["lon"] - 0.0002 + i * 0.00002)
                    m.esperar(5000)
                m.page.evaluate("() => window.dispatchEvent(new Event('pagehide'))")
                m.esperar(3000)
                sin = mapa(m)
                print("   mapa sin red:", sin)
                check(bool(sin) and sin.get("nodos", 0) >= antes.get("nodos", 0), "no se pierde ningún nodo (ha andado 45 m: puede ver más)", f"{antes} -> {sin}")
                check(bool(sin) and sin.get("otros") == antes.get("otros"), "los mismos compañeros pintados", f"{antes} -> {sin}")
                check(bool(sin) and sin.get("yo", 0) > 0, "tu punto sigue pintado", str(sin))
                n_cola = pendientes_posicion(m)
                print(f"   position_track en la cola: {n_cola0} -> {n_cola}")
                check(n_cola > n_cola0, "tus posiciones sin red se guardan en la cola local (IndexedDB)", f"{n_cola0} -> {n_cola}")
                check(not m.fallos(), "ni un error de la página sin red", "; ".join(m.fallos())[:300])
                MEDIDAS["sin_red"] = {"mapa": sin, "cola": n_cola}

                print("\n== 3. vuelve la red ==")
                m.red("ok")
                m.page.evaluate("() => window.dispatchEvent(new Event('online'))")
                t0 = time.time()
                while time.time() - t0 < 60 and pendientes_posicion(m) > 0:
                    m.esperar(1500)
                t_vacia = round(time.time() - t0, 1)
                print(f"   cola vaciada en {t_vacia} s; peticiones /api/ desde el corte: {len(m.peticiones) - p0}")
                check(pendientes_posicion(m) == 0, "la cola de posiciones se vacía al volver la red", f"quedan {pendientes_posicion(m)}")
                check(any(x[1] == "POST" for x in m.peticiones[p0:]), "el móvil manda peticiones al volver")
                MEDIDAS["vuelta"] = {"cola_vaciada_s": t_vacia}
            finally:
                m.cerrar()

            print("\n== 4. carga en frío: red rápida vs lenta ==")
            perfil = os.environ.get("SC_RED_LENTA", "3g")
            rapida, ok1 = carga_en_frio(pw, None)
            lenta, ok2 = carga_en_frio(pw, perfil)
            print(f"   rápida {rapida} s (llega: {ok1}) · lenta {perfil} {lenta} s (llega: {ok2})")
            check(ok1, "con red rápida llega al mapa")
            check(ok2, f"con red {perfil} llega al mapa", f"{lenta} s")
            MEDIDAS["carga_s"] = {"rapida": rapida, "lenta": lenta, "perfil": perfil}
    finally:
        srv.terminate()
        out = AQUI / "out"
        out.mkdir(exist_ok=True)
        (out / "sin_cobertura.json").write_text(json.dumps({"medidas": MEDIDAS, "fallos": FALLOS}, indent=1, default=str), encoding="utf-8")
    print("\nFALLOS:", FALLOS or "ninguno")
    sys.exit(1 if FALLOS else 0)


if __name__ == "__main__":
    main()
