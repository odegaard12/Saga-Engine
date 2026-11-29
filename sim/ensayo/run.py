# -*- coding: utf-8 -*-
"""Ensayo general de la ruta: 15 móviles, red y servidor fallando, e informe «listo / no listo».

  python sim/ensayo/run.py --jugadores 15 --semilla 1 --duracion 9m             # la ruta entera con averías
  python sim/ensayo/run.py --jugadores 15 --largo --sin-averias-de-servidor --duracion 9m   # ~2 h comprimidas

Lo que hace, en orden:
  1. Si hay un limitador de carga local (opcional: `sim/ensayo/privado/limitador.py`, fuera del repositorio), espera a
     que la máquina vaya holgada y limita la prueba. PARAR.txt en esta carpeta lo corta en el acto.
  2. Una carpeta de datos temporal con la ruta inventada (mision.py) y la app de verdad (servidor.py: uvicorn, un solo
     proceso, como el contenedor).
  3. Un proxy por jugador (proxy.py): latencia, ancho de banda, 52x como los de un proxy inverso, y la cuenta de datos.
  4. Los móviles por HTTP de verdad (sin_navegador.py: avance, cola sin red, recibos, latido, dos teléfonos, fotos) y
     el organizador con acciones de campo. Los navegadores (jugadores.mjs, `--navegadores 1|2`) siguen aquí pero
     apagados: sólo en una máquina con recursos de sobra (varios Chromium sin ventana pueden colgarla).
  5. A mitad: reinicio del servidor; después, conmutación por fallo con la copia de antes, y la comprobación de que la de
     respaldo tiene los datos del servidor principal (una copia rota sin avisar es justo lo que hay que cazar).
  6. Al final, la verdad del servidor contra lo que enseña cada móvil, y el informe en sim/ensayo/out/
     (ensayo-<semilla>.html para leer en el móvil, .md y .json), con la carga de la máquina (si hay limitador).

La versión rápida de lo mismo es tests/test_ruta_15_jugadores.py (va en la batería de siempre).
"""
import argparse
import json
import os
import random
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]
sys.path.insert(0, str(AQUI))

import informe  # noqa: E402
try:  # limitador de carga local y opcional (sim/ensayo/privado/, ignorado por git): que tarde más, pero que la máquina siga usable
    sys.path.insert(0, str(AQUI / "privado"))
    from limitador import Limitador  # noqa: E402
except ImportError:

    class Limitador:
        """Sin limitador: lo mínimo que usa el ensayo, sin esperas ni límites."""

        def __init__(self, **_kw):
            pass

        def esperar_hueco(self):
            pass

        def pausa_si_hace_falta(self):
            pass

        def puedo_abrir_otro(self, abiertos):
            return True

        def dormir(self, s):
            time.sleep(s)

        def lanzar(self, args, **kw):
            return subprocess.Popen(args, **kw)

        def resumen(self):
            return None


import mision  # noqa: E402
from proxy import Perfil, Proxies  # noqa: E402

# Una avería (o dos) por jugador, en este orden. `red` es lo que hace el proxy; el resto lo hace el navegador.
# Con límite de carga sólo caben 1-2 navegadores: cada uno lleva varias averías a la vez y el resto de los
# jugadores van sin navegador (el banco httpx del servidor). `dos_moviles` lo cubre tests/test_ruta_15_jugadores.py.
# La capa sin navegador (la de por defecto): averías del móvil (sin_navegador.py) y de la red (el proxy de cada uno).
AVERIAS_HTTP = [
    ("buena", []), ("buena", ["eco"]), ("buena", ["sin_cobertura"]), ("buena", ["a_saltos"]), ("cloudflare", []),
    ("buena", ["dos_moviles"]), ("buena", ["bolsillo"]), ("lenta", []), ("lenta", ["a_saltos"]),
    ("cloudflare", ["eco"]), ("cloudflare", ["sin_cobertura"]), ("buena", ["dos_moviles", "eco"]),
    ("lenta", ["bolsillo"]), ("buena", []), ("cloudflare", ["a_saltos"]),
]
AVERIAS_LIGERO = [
    ("cloudflare", ["recargas", "bolsillo", "proxy", "reloj"]),
    ("lenta", ["a_saltos", "avion_minijuego", "reloj_atras", "tramposo"]),
]
AVERIAS = [
    # Los diez primeros cubren TODAS las averías (un PC normal aguanta ~10 navegadores con el mapa 3D a la vez).
    ("buena", []),
    ("lenta", ["a_saltos"]),
    ("buena", ["avion_minijuego", "reloj_atras"]),
    ("cloudflare", ["recargas"]),
    ("buena", ["proxy", "bolsillo"]),
    ("buena", ["dos_moviles"]),
    ("buena", ["reloj"]),
    ("buena", ["tramposo"]),
    ("lenta", []),
    ("cloudflare", ["a_saltos"]),
    ("buena", ["bolsillo"]),
    ("buena", ["recargas"]),
    ("buena", ["avion_minijuego"]),
    ("buena", ["proxy"]),
    ("buena", []),
]
REDES = {
    "buena": dict(latencia_ms=60, bajada_kbps=20000, subida_kbps=5000),
    # «Slow 3G» de Chrome: 400 ms de ida y vuelta, 400 kbit/s.
    "lenta": dict(latencia_ms=400, bajada_kbps=400, subida_kbps=400),
    "cloudflare": dict(latencia_ms=120, bajada_kbps=8000, subida_kbps=2000, p52x=0.15),
}


def _duracion(texto):
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*([hms]?)", texto.strip())
    if not m:
        raise SystemExit(f"--duracion no válida: {texto} (ej. 30m, 2h, 900s)")
    n, u = float(m.group(1)), m.group(2) or "m"
    return int(n * {"h": 3600, "m": 60, "s": 1}[u])


def _libre():
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _carpeta_principal():
    """La copia principal del repositorio (los avatares no viajan con los worktrees)."""
    try:
        comun = subprocess.check_output(["git", "rev-parse", "--git-common-dir"], cwd=RAIZ, text=True).strip()
        return (RAIZ / comun).resolve().parent
    except Exception:
        return RAIZ


class Servidor:
    def __init__(self, datos, puerto, registro, lanzar=subprocess.Popen):
        self.datos, self.puerto, self.registro, self.lanzar = datos, puerto, registro, lanzar
        self.proc = None

    def arrancar(self):
        self.proc = self.lanzar(
            [sys.executable, str(AQUI / "servidor.py"), "--datos", str(self.datos), "--puerto", str(self.puerto)],
            cwd=RAIZ, stdout=self.registro, stderr=subprocess.STDOUT, env={**os.environ, "PYTHONUNBUFFERED": "1"},
        )
        sin_proxy = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        t0 = time.time()
        while time.time() - t0 < 240:  # con la máquina cargada de navegadores, importar la app tarda mucho más que en reposo
            if self.proc.poll() is not None:
                raise RuntimeError(f"el servidor murió al arrancar (código {self.proc.returncode})")
            try:
                sin_proxy.open(f"http://127.0.0.1:{self.puerto}/api/version", timeout=3)
                self.ultimo_arranque_s = round(time.time() - t0, 1)
                return
            except Exception:
                time.sleep(0.5)
        vivo = self.proc.poll() is None
        self.parar()  # nunca dos servidores sobre los mismos datos (se pisan: 503 «storage_busy»)
        raise RuntimeError(f"el servidor no arranca en {round(time.time() - t0)} s (vivo: {vivo})")

    def parar(self, duro=True):
        if self.proc and self.proc.poll() is None:
            (self.proc.kill if duro else self.proc.terminate)()
            self.proc.wait(timeout=30)


def _foto(datos):
    """La copia (como el script de copia): JSON copiados y SQLite con `.backup`."""
    foto = {}
    for ruta in Path(datos).glob("*"):
        if ruta.suffix == ".json":
            foto[ruta] = ruta.read_bytes()
        elif ruta.suffix in (".sqlite3", ".db"):
            mem = sqlite3.connect(":memory:")
            origen = sqlite3.connect(ruta)  # cerrada a mano: `with` sólo confirma y en Windows el fichero queda cogido
            origen.backup(mem)
            origen.close()
            foto[ruta] = mem
    return foto


def _restaurar(foto):
    for ruta, contenido in foto.items():
        if isinstance(contenido, bytes):
            ruta.write_bytes(contenido)
        else:
            for extra in ("-wal", "-shm"):
                Path(str(ruta) + extra).unlink(missing_ok=True)
            destino = sqlite3.connect(ruta)
            contenido.backup(destino)
            destino.close()


def _video_de_pegatinas(payloads, destino):
    """La «cámara» de los móviles: un Y4M que va pasando por las pegatinas de la ruta (y una ajena), 1,5 s cada una.

    Chromium lo usa como cámara de todos (`--use-file-for-fake-video-capture`), así que cada escáner acaba viendo la
    suya entre las demás, como quien enfoca un poste con varias pegatinas. Sin qrcode/opencv: None (respaldo a mano).
    """
    try:
        import cv2
        import numpy as np
        import qrcode
    except ImportError:
        return None
    with open(destino, "wb") as f:
        f.write(b"YUV4MPEG2 W640 H480 F2:1 Ip A1:1 C420jpeg\n")
        for texto in list(payloads) + ["https://example.org/cartel-que-no-es-de-saga"]:
            img = np.array(qrcode.make(texto, box_size=8, border=4).convert("L"))
            lienzo = np.full((480, 640), 235, np.uint8)
            lado = min(440, img.shape[0])
            img = cv2.resize(img, (lado, lado), interpolation=cv2.INTER_NEAREST)
            y, x = (480 - lado) // 2, (640 - lado) // 2
            lienzo[y:y + lado, x:x + lado] = img
            yuv = cv2.cvtColor(cv2.cvtColor(lienzo, cv2.COLOR_GRAY2BGR), cv2.COLOR_BGR2YUV_I420)
            for _ in range(3):
                f.write(b"FRAME\n" + yuv.tobytes())
    return str(destino)


def _ocupacion(servidor, datos, t0):
    """Memoria del proceso del servidor (MB) y tamaño de la carpeta de datos por partes (KB)."""
    import ctypes
    from ctypes import wintypes

    class _PMC(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
            (n, ctypes.c_size_t) for n in ("PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                                           "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage", "QuotaNonPagedPoolUsage",
                                           "PagefileUsage", "PeakPagefileUsage")]

    mb = None
    try:
        h = ctypes.windll.kernel32.OpenProcess(0x1000 | 0x0010, False, servidor.proc.pid)
        pmc = _PMC(cb=ctypes.sizeof(_PMC))
        if ctypes.windll.psapi.GetProcessMemoryInfo(h, ctypes.byref(pmc), pmc.cb):
            mb = round(pmc.WorkingSetSize / 1048576, 1)
        ctypes.windll.kernel32.CloseHandle(h)
    except Exception:  # noqa: BLE001 — fuera de Windows o con el servidor reiniciándose
        pass
    partes = {}
    for f in Path(datos).rglob("*"):
        if f.is_file():
            clave = f.suffix if f.parent == Path(datos) else f.relative_to(datos).parts[0]
            partes[clave] = partes.get(clave, 0) + f.stat().st_size
    return {"t": round(time.time() - t0), "servidor_mb": mb,
            **{k: round(v / 1024) for k, v in partes.items() if k in (".sqlite3", ".json", "logs", ".sqlite3-wal", "proofs")}}


def _niveles(puerto, clave):
    """Nivel de cada jugador según el servidor que esté sirviendo."""
    post, _ = _admin(puerto, clave)
    return {j.get("user"): int(j.get("level") or 0) for j in post("/api/admin/tiempos").get("jugadores", [])}


def _admin(puerto, clave):
    """Un cliente del panel directo al servidor (sin proxy) para leer la verdad al final."""
    import http.cookiejar

    jar = http.cookiejar.CookieJar()
    abridor = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    base = f"http://127.0.0.1:{puerto}"

    def post(ruta, cuerpo=None):
        pet = urllib.request.Request(base + ruta, data=json.dumps(cuerpo or {}).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "Origin": base})
        with abridor.open(pet, timeout=3600 if "simulation" in ruta else 60) as r:
            return json.loads(r.read() or b"{}")

    def get(ruta):
        with abridor.open(urllib.request.Request(base + ruta, headers={"Origin": base}), timeout=60) as r:
            return json.loads(r.read() or b"{}")

    post("/api/admin/login", {"password": clave})
    return post, get


def principal():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--jugadores", type=int, default=15, help="jugadores en total: navegadores + sin navegador")
    p.add_argument("--navegadores", type=int, default=0,
                   help="navegadores reales (0 = ninguno, lo normal). 1-2 sólo en una máquina con recursos de sobra: "
                        "varios Chromium sin ventana pueden colgarla")
    p.add_argument("--sin-limite", action="store_true", help="sin límites de carga (sólo en una máquina dedicada)")
    p.add_argument("--semilla", type=int, default=1)
    p.add_argument("--duracion", default="30m", help="tope de la prueba: 30m, 2h, 900s")
    p.add_argument("--nodos", type=int, default=0, help="sólo los N primeros nodos de la ruta (pruebas cortas)")
    p.add_argument("--largo", action="store_true", help="sesión larga: más tiempo en cada nodo y muestras de memoria")
    p.add_argument("--sin-averias-de-servidor", action="store_true", help="sin reinicio ni conmutación por fallo")
    p.add_argument("--ver", action="store_true", help="navegadores con ventana")
    p.add_argument("--simulados", type=int, default=0,
                   help="jugadores de más sin navegador (el banco httpx del propio servidor) a mitad de ruta")
    p.add_argument("--trabajo", help="carpeta temporal (por defecto, una nueva en el temporal del sistema)")
    p.add_argument("--conservar", action="store_true", help="no borrar la carpeta de trabajo al terminar")
    p.add_argument("--tipica", action="store_true",
                   help="la ruta típica: 10 nodos de 50 m (GPS y libres, juegos, coleccionables, QR), andando a paso real")
    p.add_argument("--plantilla",
                   help="el ZIP de «Exportar partida» (anonimizar=0) en sim/ensayo/privado/: la misión y la plantilla de "
                        "verdad, andando a paso real. Jugadores J01…, sin nombres ni coordenadas en el informe; el ZIP se "
                        "borra al acabar (salvo --conservar)")
    a = p.parse_args()
    privado = None
    if a.plantilla:
        privado = Path(a.plantilla).resolve()
        if (AQUI / "privado").resolve() not in privado.parents:
            raise SystemExit("--plantilla tiene que estar en sim/ensayo/privado/ (ignorada por git)")

    duracion = _duracion(a.duracion)
    rnd = random.Random(a.semilla)
    salida_base = AQUI / "out"
    salida = salida_base / f"ensayo-{a.semilla}-{time.strftime('%Y%m%d-%H%M%S')}"
    salida.mkdir(parents=True, exist_ok=True)
    g = Limitador(log=str(salida / "carga.csv"), archivo_parar=str(AQUI / "PARAR.txt"), max_paralelo=2)
    print("ensayo: esperando hueco (máquina holgada)", flush=True)
    g.esperar_hueco()
    navegadores = 0
    while navegadores < min(a.navegadores, a.jugadores, 2) and g.puedo_abrir_otro(navegadores):
        navegadores += 1
    if navegadores and not a.sin_limite:
        a.simulados = max(a.simulados, a.jugadores - navegadores)
        a.jugadores = navegadores
    print(f"ensayo: {navegadores} con navegador, {0 if navegadores else a.jugadores} por HTTP, "
          f"{a.simulados} con el banco del servidor", flush=True)
    trabajo = Path(a.trabajo or tempfile.mkdtemp(prefix="saga-ensayo-"))
    datos = trabajo / "datos"
    if datos.exists():
        shutil.rmtree(datos)
    print(f"ensayo: datos en {datos}, informe en {salida}")

    siembra = g.lanzar([sys.executable, str(AQUI / "servidor.py"), "--datos", str(datos), "--sembrar",
                        "--jugadores", str(a.jugadores), "--semilla", str(a.semilla), "--nodos", str(a.nodos)]
                       + (["--tipica"] if a.tipica else []) + (["--plantilla", str(privado)] if privado else []), cwd=RAIZ)
    if siembra.wait() != 0:
        raise SystemExit("no se pudo preparar la carpeta de datos")
    avatares = _carpeta_principal() / "assets_privados" / "avatares"
    if avatares.is_dir():  # licencia propia: sólo a la carpeta temporal, se borra al terminar
        shutil.copytree(avatares, datos / "avatares")
    sembrado = json.loads((datos / "ensayo.json").read_text(encoding="utf-8"))
    nombres_sembrados = list(sembrado["tokens"])
    a.jugadores = len(nombres_sembrados)
    andar = bool(a.tipica or privado)

    puerto = _libre()
    registro = open(salida / "servidor.log", "w", encoding="utf-8")
    servidor = Servidor(datos, puerto, registro, lanzar=g.lanzar)
    servidor.arrancar()
    proxies = Proxies(("127.0.0.1", puerto), a.semilla)

    jugadores = []
    for i, nombre in enumerate(nombres_sembrados):
        if not navegadores:
            red, averias = AVERIAS_HTTP[i % len(AVERIAS_HTTP)]
        elif a.sin_limite:
            red, averias = AVERIAS[i % len(AVERIAS)]
        else:
            red, averias = AVERIAS_LIGERO[i % 2]
        pp = proxies.abrir(nombre, Perfil(ip=f"10.9.{i // 200}.{i % 200 + 10}", **REDES[red]))
        jugadores.append({"nombre": nombre, "token": sembrado["tokens"][nombre], "base": f"http://127.0.0.1:{pp}",
                          "red": red, "averias": averias})
    admin_puerto = proxies.abrir("ADMIN", Perfil(ip="10.9.9.9", **REDES["buena"]))

    def _config(e):
        return ((e.get("minigame") or {}).get("config") or (e.get("interaction") or {}).get("config") or {})

    etapas = [
        {"id": e["id"], "lat": mision.coords(e)[0], "lon": mision.coords(e)[1], "radius": mision.coords(e)[2],
         "answer": e.get("answer") or e.get("fallback_code") or "", "qr_payload": e.get("qr_payload"),
         "physical_item_id": e.get("physical_item_id"), "physical_item_label": e.get("physical_item_label"),
         "game_id": _config(e).get("game_id"), "config": _config(e)}
        for e in sembrado["etapas"]
    ]
    # El ritmo: andando a paso normal; lo que dure la prueba lo marca el rato dentro de cada nodo.
    # El rato «jugando» en cada nodo: corto en la prueba normal (lo que cuenta son las averías); en la sesión larga se
    # estira para que la ruta llene --duracion, como la de verdad (10 nodos en ~2 h).
    andar_s = 110 * len(etapas)  # ~90 m a 1,3 m/s, más abrir, el respaldo y comprobar el avance
    nodo_s = max(15, (duracion * 0.85 - andar_s - 300) / len(etapas)) if a.largo else 17
    nombres = [j["nombre"] for j in jugadores]
    acciones = []
    for frac, que in ((0.25, "mas_minuto"), (0.35, "penalizar"), (0.45, "mas_nodo"), (0.6, "retroceder")):
        acciones.append({"t_ms": int(duracion * frac * 1000), "que": que, "jugador": rnd.choice(nombres)})
    plan = {
        "semilla": a.semilla, "duracion_ms": duracion * 1000, "headless": not a.ver, "salida": str(salida),
        "cookie": sembrado["cookie"], "clave_admin": sembrado["clave_admin"], "admin_base": f"http://127.0.0.1:{admin_puerto}",
        "etapas": etapas, "jugadores": jugadores, "ritmo": 1.0,
        "nodo_ms": [int(nodo_s * 600), int(nodo_s * 1400)], "muestra_ms": 30000 if not a.largo else 60000,
        "escalon_ms": 8000, "espera_final_ms": 45000, "acciones_admin": acciones,
        "fotos_t_ms": int(duracion * 0.5 * 1000), "largo": a.largo,
        # 27/11 (--tipica, --plantilla): se anda de nodo a nodo a 1,0-1,5 m/s y se juega 20-60 s en cada uno.
        "andar": andar, "velocidad_ms": [1.0, 1.5], "jugar_s": [20, 60],
        # Sin navegador no se anda: el rato entre nodos reparte la ruta en ~70 % de la prueba (en la larga, el 40 %).
        "paso_s": max(2.0, duracion * (0.4 if a.largo else 0.7) / max(1, len(etapas))),
        "camara": None if not navegadores else _video_de_pegatinas([e["qr_payload"] for e in etapas if e.get("qr_payload")], salida / "pegatinas.y4m"),
    }
    # Con la misión de verdad, el plan (lleva las coordenadas) vive en la carpeta temporal, que se borra al acabar.
    ruta_plan = (trabajo if privado else salida) / "plan.json"
    ruta_plan.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")

    class _Cronologia(list):
        def append(self, x):  # también al registro, al momento: si la prueba muere a medias, queda lo que pasó
            print(f"[servidor] {x}", flush=True)
            super().append(x)

    cronologia = _Cronologia()
    replica_info = {}
    hilo_parar = threading.Event()

    def averias_de_servidor():
        t0 = time.time()

        def a_los(frac):
            while time.time() - t0 < duracion * frac:
                if hilo_parar.wait(1):
                    return False
            return True

        if a.sin_averias_de_servidor:
            return
        if not a_los(0.3):
            return
        g.pausa_si_hace_falta()
        cronologia.append({"t": round(time.time() - t0), "que": "reinicio del servidor (docker restart)"})
        servidor.parar(duro=True)
        time.sleep(6)
        servidor.arrancar()
        cronologia.append({"t": round(time.time() - t0), "que": f"servidor de vuelta tras el reinicio ({servidor.ultimo_arranque_s} s)"})
        if not a_los(0.42):
            return
        antes_de_replicar = _niveles(puerto, sembrado["clave_admin"])
        replica = _foto(datos)
        t_replica = time.time()
        niveles_replica = _niveles(puerto, sembrado["clave_admin"])  # entre las dos lecturas está lo replicado
        cronologia.append({"t": round(time.time() - t0), "que": "copia al servidor de respaldo (cron)"})
        if not a_los(0.58):
            return
        g.pausa_si_hace_falta()
        niveles_titular = _niveles(puerto, sembrado["clave_admin"])
        cronologia.append({"t": round(time.time() - t0), "que": "conmutación por fallo: el servidor de respaldo con la copia de antes"})
        proxies.caer()
        servidor.parar(duro=True)
        _restaurar(replica)
        time.sleep(4)
        servidor.arrancar()
        proxies.levantar()
        # 25/11 (una copia real puede romperse sin que nadie lo vea): ¿la de respaldo tiene los
        # datos del servidor principal? Lo que sirve tras el salto debe ser EXACTAMENTE lo que había al hacer la copia, y la
        # copia no puede ser más vieja que su ciclo (5 min en el servidor, aquí el hueco entre copia y salto).
        niveles_respaldo = _niveles(puerto, sembrado["clave_admin"])
        replica_info.update(
            edad_s=round(time.time() - t_replica), titular=niveles_titular, al_replicar=niveles_replica,
            respaldo=niveles_respaldo,
            iguales_a_la_replica=all(
                antes_de_replicar.get(j, 0) <= niveles_respaldo.get(j, -1) <= niveles_replica.get(j, 0) for j in niveles_replica
            ),
            perdidos_en_el_salto=sum(max(0, niveles_titular.get(j, 0) - niveles_respaldo.get(j, 0)) for j in niveles_titular),
        )
        cronologia.append({"t": round(time.time() - t0), "que": f"respaldo sirviendo: copia de hace {replica_info['edad_s']} s, "
                           f"igual al servidor principal al replicar: {replica_info['iguales_a_la_replica']}, "
                           f"avances que repondrán los móviles: {replica_info['perdidos_en_el_salto']}"})

    def averias_seguras():
        try:
            averias_de_servidor()
        except Exception as exc:  # noqa: BLE001 — una avería del banco no puede dejar el servidor parado
            cronologia.append({"t": -1, "que": f"FALLO DEL BANCO en la avería: {exc!r}"})
            proxies.levantar()
            if servidor.proc is None or servidor.proc.poll() is not None:
                servidor.arrancar()

    hilo = threading.Thread(target=averias_seguras, daemon=True)
    hilo.start()
    simulados = {}

    def jugadores_sin_navegador():
        # Los que no caben como navegador: el banco httpx del servidor (SIM_XX, red mala) recorre la ruta
        # entera a la vez que los navegadores, así el servidor carga con 15 aunque sólo se vean 8.
        if hilo_parar.wait(duracion * 0.15) or not a.simulados:
            return
        try:
            post_s, _ = _admin(puerto, sembrado["clave_admin"])
            simulados["informe"] = post_s("/api/admin/simulation/run",
                                          {"player_count": a.simulados, "network": "mala", "device": "mixed", "force": True})
        except Exception as exc:  # noqa: BLE001
            simulados["error"] = repr(exc)

    hilo_sim = threading.Thread(target=jugadores_sin_navegador, daemon=True)
    hilo_sim.start()
    t_inicio = time.time()
    g.pausa_si_hace_falta()
    capa = ["node", str(AQUI / "jugadores.mjs")] if navegadores else [sys.executable, str(AQUI / "sin_navegador.py")]
    registro_capa = open(salida / "capa.log", "w", encoding="utf-8")  # sin ventana, lo que imprima la capa va aquí
    nodo = g.lanzar(capa + [str(ruta_plan)], cwd=RAIZ, stdout=registro_capa, stderr=subprocess.STDOUT)
    crecimiento = []
    try:
        # Cada 10 s: el nivel de carga (si hay limitador; en rojo congela la tanda), PARAR.txt corta en el
        # acto, y lo que ocupa el servidor (memoria y disco) para ver si crece.
        while nodo.poll() is None:
            if time.time() - t_inicio > duracion + 900:
                nodo.kill()
                break
            g.pausa_si_hace_falta()
            crecimiento.append(_ocupacion(servidor, datos, t_inicio))
            g.dormir(10)
    except SystemExit:
        nodo.kill()
        servidor.parar()
        proxies.cerrar()
        raise
    hilo_parar.set()
    hilo.join(timeout=120)
    t_total = time.time() - t_inicio

    # La verdad del servidor, directa (sin proxy).
    post, get = _admin(puerto, sembrado["clave_admin"])
    hilo_sim.join(timeout=5)
    verdad = {"carga": g.resumen(), "crecimiento": crecimiento, "replica": replica_info, "simulados": simulados, "tiempos": post("/api/admin/tiempos"), "overview": post("/api/admin/react-overview"),
              "eventos": {}, "fotos": None}
    for n in nombres:
        verdad["eventos"][n] = post("/api/admin/events", {"user": n, "type": "node_completed", "limit": 500})
    try:
        verdad["fotos"] = get("/api/field-proofs")
    except Exception as exc:  # noqa: BLE001
        verdad["fotos"] = {"error": str(exc)}
    (salida / "verdad.json").write_text(json.dumps(verdad, ensure_ascii=False, indent=1), encoding="utf-8")
    servidor.parar(duro=False)
    registro.close()
    proxies.cerrar()

    moviles = json.loads((salida / "moviles.json").read_text(encoding="utf-8")) if (salida / "moviles.json").exists() else {"jugadores": []}
    eventos = [json.loads(x) for x in (salida / "eventos.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()] if (salida / "eventos.jsonl").exists() else []
    datos_informe = informe.construir(
        plan=plan, moviles=moviles, eventos=eventos, verdad=verdad, red=proxies.resumen(), cronologia=cronologia,
        etapas=sembrado["etapas"], duracion_real_s=t_total, salida_node=nodo.returncode,
        log_servidor=(salida / "servidor.log").read_text(encoding="utf-8", errors="replace"),
    )
    informe.escribir(salida, datos_informe)
    for f in ("ensayo.html", "ensayo.md", "ensayo.json"):
        shutil.copyfile(salida / f, salida_base / f.replace("ensayo.", f"ensayo-{a.semilla}."))
    if privado:
        # Sólo el informe: lo demás (la verdad del servidor, los eventos, el registro) lleva posiciones de la ruta.
        for f in ("verdad.json", "moviles.json", "eventos.jsonl", "servidor.log", "capa.log"):
            (salida / f).unlink(missing_ok=True)
        if not a.conservar:
            privado.unlink(missing_ok=True)
    if not a.conservar:
        shutil.rmtree(trabajo, ignore_errors=True)
    print(f"\n{datos_informe['veredicto']} — {len(datos_informe['fallos'])} fallos. Informe: {salida / 'ensayo.html'}")
    return 0 if datos_informe["listo"] else 1


if __name__ == "__main__":
    sys.exit(principal())
