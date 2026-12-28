# -*- coding: utf-8 -*-
"""Aislamiento común a todas las pruebas.

`rechazos_de_avance.json` (5.79.0: el último nodo rechazado para siempre de cada jugador) vive en la carpeta de
datos, que comparten las pruebas de un mismo proceso. Un rechazo de «PLAYER 1» en una prueba hacía que, en otra, los
avances de «PLAYER 1» por detrás llegasen como `after_rejected_node` en vez de `behind`: fallos según el orden.
"""
import os
import shutil
import sys
import tempfile

import pytest

# Antes de que nadie importe `main`: sin esto, un fichero de pruebas que no pone SAGA_DATA_DIR usaba la carpeta `data/` del repositorio.
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-"))
os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")  # sin ella `main` no arranca: dependía de qué fichero se cargaba antes


def _modulos_del_servidor():
    return [m for n, m in list(sys.modules.items()) if m is not None and (n == "main" or n.startswith("backend."))]


@pytest.fixture(scope="module", autouse=True)
def _datos_por_modulo(tmp_path_factory):
    """22/12: cada fichero de pruebas, con SU carpeta de datos (copia de la que dejó el arranque, que ya nadie toca).

    `main` se importa una vez por proceso, así que la primera carpeta la heredaban todos: los nodos, la clave de misión o los PIN que dejaba un fichero
    cambiaban el resultado de otro según el orden (con `-n 3`, tres fallos que solos no salían).
    """
    main = sys.modules.get("main")
    if main is None or not hasattr(main, "DATA_DIR"):
        yield
        return
    original = os.path.normpath(main.DATA_DIR)
    nueva = str(tmp_path_factory.mktemp("datos"))
    shutil.copytree(original, nueva, dirs_exist_ok=True, ignore=shutil.ignore_patterns("logs", "*.lock"))
    mp = pytest.MonkeyPatch()
    mp.setenv("SAGA_DATA_DIR", nueva)
    for modulo in _modulos_del_servidor():
        for nombre, valor in list(vars(modulo).items()):
            if isinstance(valor, (str, os.PathLike)) and not nombre.startswith("__"):
                ruta = os.path.normpath(str(valor))
                if ruta == original or ruta.startswith(original + os.sep):
                    mp.setattr(modulo, nombre, type(valor)(nueva + ruta[len(original):]))
    yield
    mp.undo()


@pytest.fixture(autouse=True)
def _limites_a_cero():
    """22/12: un latido o un intento de otra prueba no cuenta en ésta (una prueba con el reloj en el pasado los veía «en el futuro»: 429)."""
    main = sys.modules.get("main")
    if main is not None and hasattr(main, "HEARTBEAT_LAST_SEEN_BY_KEY"):
        main.HEARTBEAT_LAST_SEEN_BY_KEY.clear()
        main.clear_player_rate_limits()
    # 28/12: un fallo de disco simulado en otro fichero hacía que /api/salud diese 503 en el siguiente.
    almacen = sys.modules.get("backend.app.storage.json_store")
    if almacen is not None:
        almacen._FALLOS["ultima_escritura_fallida"] = None
    yield


@pytest.fixture(autouse=True)
def _rechazos_de_avance_aislados(monkeypatch, tmp_path):
    main = sys.modules.get("main")
    if main is not None and hasattr(main, "RECHAZOS_DE_AVANCE_DB"):
        monkeypatch.setattr(main, "RECHAZOS_DE_AVANCE_DB", str(tmp_path / "rechazos_de_avance.json"))
    # 11/11: el aviso «OK» exige haber entrado en el nodo (main.aviso_sin_entrada). Las pruebas de siempre avanzan a
    # pelo con {"code": "OK"} para comprobar OTRAS cosas: aquí va apagado, y tests/test_ok_exige_entrada_11_11.py lo
    # enciende para probar la regla.
    if main is not None and hasattr(main, "EXIGIR_ENTRADA_PARA_OK"):
        monkeypatch.setattr(main, "EXIGIR_ENTRADA_PARA_OK", False)
    # 13/11: avanzar y pedir /api/game exigen un perfil conocido; las pruebas de siempre usan nombres sueltos.
    if main is not None and hasattr(main, "EXIGIR_PERFIL_CONOCIDO"):
        monkeypatch.setattr(main, "EXIGIR_PERFIL_CONOCIDO", False)
    # 14/11: un punto de control sin GPS cobra el precio del respaldo; las pruebas de tiempos completan puntos de
    # control a pelo y esperan la penalización que mandan. Lo enciende tests/test_decisiones_14_11.py.
    if main is not None and hasattr(main, "COBRAR_CHECKPOINT_SIN_GPS"):
        monkeypatch.setattr(main, "COBRAR_CHECKPOINT_SIN_GPS", False)
    # 15/11 (M3): los precios del respaldo se FIJAN en un fichero de la carpeta de datos (compartida entre pruebas): uno
    # por prueba y la caché en blanco, o el precio fijado en una se colaría en la siguiente.
    if main is not None and hasattr(main, "PRECIOS_RESPALDO_DB"):
        monkeypatch.setattr(main, "PRECIOS_RESPALDO_DB", str(tmp_path / "precios_respaldo.json"))
        main._RESPALDO_CACHE["hasta"] = 0.0
        main._RESPALDO_CACHE["valores"] = {}
    yield


# 19/12: nivel RÁPIDO (`pytest -m rapido`, scripts/pruebas_rapidas.ps1). La lista tests/rapidos.txt (un módulo por línea, sin .py) son los tests de
# mapa/reparto/carga que, medidos, pasan cada uno en <2 s: se marcan aquí en vez de tocar 118 ficheros. Para añadir uno, apúntalo en la lista.
def pytest_collection_modifyitems(config, items):
    from pathlib import Path

    lista = Path(__file__).with_name("rapidos.txt")
    if not lista.exists():
        return
    rapidos = {x.strip() for x in lista.read_text(encoding="utf-8").splitlines() if x.strip()}
    for item in items:
        if item.module.__name__.split(".")[-1] in rapidos:
            item.add_marker(pytest.mark.rapido)
