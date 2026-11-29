# -*- coding: utf-8 -*-
"""El servidor del ensayo: la app de verdad (uvicorn, un solo proceso, como el contenedor) sobre una carpeta de datos
temporal con la ruta inventada.

  python sim/ensayo/servidor.py --datos DIR --sembrar --jugadores 15 --semilla 1   # prepara la carpeta y sale
  python sim/ensayo/servidor.py --datos DIR --puerto 8790                          # sirve

Nada sale a internet: el satélite y el relieve los da una tesela de mentira (el resto del camino del servidor -caché en
disco, lotes, límites- es el de verdad) y cualquier otra petición de salida va a un proxy muerto.
"""
import argparse
import json
import os
import secrets
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(Path(__file__).resolve().parent))

CLAVE_ADMIN = "ensayo-general-clave-local"  # inventada, sólo para 127.0.0.1


def _entorno(datos):
    os.environ.update(
        SAGA_DATA_DIR=str(datos),
        SAGA_STORAGE_BACKEND="sqlite",
        ADMIN_PASS=CLAVE_ADMIN,
        SECRET_KEY=(Path(datos) / ".secreto").read_text() if (Path(datos) / ".secreto").exists() else "ensayo",
        SAGA_TIEMPO="0",
        SAGA_ENABLE_API_DOCS="0",
        HTTP_PROXY="http://127.0.0.1:9",
        HTTPS_PROXY="http://127.0.0.1:9",
        NO_PROXY="127.0.0.1,localhost",
        TZ="Europe/Madrid",
    )
    # Los avatares (licencia propia) los copia run.py a la carpeta de trabajo y los borra al terminar.
    if (Path(datos) / "avatares").is_dir():
        os.environ["SAGA_AVATAR_DIR"] = str(Path(datos) / "avatares")


def sembrar(datos, jugadores, semilla, nodos=0, tipica=False, plantilla=None):
    import mision

    datos = Path(datos)
    datos.mkdir(parents=True, exist_ok=True)
    (datos / ".secreto").write_text(secrets.token_hex(32))
    _entorno(datos)
    import main
    from backend.app.runtime import simulacion_glue

    modos = []
    if plantilla:
        # 27/11: la misión y la plantilla de verdad (exportadas por el organizador); los jugadores son J01… por orden.
        etapas, modos = mision.desde_exportacion(plantilla)
        jugadores = len(modos)
    elif tipica:
        etapas = mision.ruta_tipica(semilla)
    else:
        etapas = mision.ruta(semilla, nodos or None)
    main.save_stages(main.STAGES_DB, etapas)
    nombres = [f"J{i:02d}" for i in range(1, jugadores + 1)] if plantilla else mision.nombres(jugadores)
    cfg = main.load_config()
    cfg.update(
        site_name="ENSAYO",
        players=nombres,
        player_profiles=[
            {"id": n, "display_name": n, "mode": "solo", "members": [n], "status": "active", "avatar_url": ""}
            for n in nombres
        ],
        map_center=[etapas[0]["lat"], etapas[0]["lon"]],
        map_zoom=17,
        mission_launch_at="2020-01-01T00:00",
    )
    main.save_config(cfg)
    for n in nombres:
        main.set_player_progress_level(n, 0)
    tokens = simulacion_glue.mint_simulation_player_tokens(nombres)
    (datos / "ensayo.json").write_text(
        json.dumps(
            {"cookie": main.PLAYER_SESSION_COOKIE, "tokens": tokens, "clave_admin": CLAVE_ADMIN, "etapas": etapas,
             "modos": modos, "privado": bool(plantilla)},
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


class _TeselaFalsa:
    status_code = 200

    def __init__(self, url):
        relieve = "terrarium" in url or "dem" in url or "elevation" in url
        self.headers = {"Content-Type": "image/png" if relieve else "image/jpeg"}
        self.content = _PNG_RELIEVE if relieve else _JPEG_SATELITE


class _ClienteFalso:
    async def get(self, url, **_):
        return _TeselaFalsa(str(url))


def _imagenes():
    """Una tesela de satélite de ~15 KB (lo que pesa una de verdad, para que los datos por jugador sean creíbles) y
    un relieve plano terrain-RGB."""
    import io
    import random

    from PIL import Image

    rnd = random.Random(7)
    sat = Image.new("RGB", (256, 256))
    sat.putdata([(rnd.randrange(40, 120), rnd.randrange(60, 140), rnd.randrange(30, 90)) for _ in range(256 * 256)])
    b1 = io.BytesIO()
    sat.save(b1, "JPEG", quality=35)
    dem = Image.new("RGB", (256, 256), (128, 0, 0))  # terrarium: 0 m
    b2 = io.BytesIO()
    dem.save(b2, "PNG")
    return b1.getvalue(), b2.getvalue()


def _vigilar_arranque(puerto):
    """Si en 45 s no contesta, vuelca dónde está cada hilo al registro (cada 45 s) hasta que conteste: un arranque
    colgado tras un `kill` en mitad de la ruta es justo lo que el ensayo quiere poder explicar."""
    import faulthandler
    import threading
    import time
    import urllib.request

    faulthandler.dump_traceback_later(45, repeat=True, file=sys.stderr)

    def esperar():
        abridor = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        while True:
            try:
                abridor.open(f"http://127.0.0.1:{puerto}/api/version", timeout=3)
                faulthandler.cancel_dump_traceback_later()
                return
            except Exception:
                time.sleep(1)

    threading.Thread(target=esperar, daemon=True).start()


def servir(datos, puerto):
    global _JPEG_SATELITE, _PNG_RELIEVE
    _vigilar_arranque(puerto)
    _entorno(datos)
    import uvicorn

    import main
    from backend.app.routers import public

    _JPEG_SATELITE, _PNG_RELIEVE = _imagenes()
    public._cliente_de_teselas = lambda _main: _ClienteFalso()
    uvicorn.run(main.app, host="127.0.0.1", port=puerto, workers=1, log_level="warning", server_header=False)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--datos", required=True)
    p.add_argument("--puerto", type=int, default=8790)
    p.add_argument("--sembrar", action="store_true")
    p.add_argument("--jugadores", type=int, default=15)
    p.add_argument("--semilla", type=int, default=1)
    p.add_argument("--nodos", type=int, default=0)
    p.add_argument("--tipica", action="store_true")
    p.add_argument("--plantilla")
    a = p.parse_args()
    if a.sembrar:
        sembrar(a.datos, a.jugadores, a.semilla, a.nodos, a.tipica, a.plantilla)
    else:
        servir(a.datos, a.puerto)
