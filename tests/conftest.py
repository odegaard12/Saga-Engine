# -*- coding: utf-8 -*-
"""Aislamiento común a todas las pruebas.

`rechazos_de_avance.json` (5.79.0: el último nodo rechazado para siempre de cada jugador) vive en la carpeta de
datos, que comparten las pruebas de un mismo proceso. Un rechazo de «PLAYER 1» en una prueba hacía que, en otra, los
avances de «PLAYER 1» por detrás llegasen como `after_rejected_node` en vez de `behind`: fallos según el orden.
"""
import sys

import pytest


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
