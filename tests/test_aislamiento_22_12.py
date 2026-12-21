# -*- coding: utf-8 -*-
"""22/12/2026: tres pruebas de servidor fallaban según el orden: todas las de un proceso compartían la carpeta de datos (nodos, configuración, clave
de misión) y los límites de latido. `_datos_por_modulo` y `_limites_a_cero` (conftest.py) dan a cada fichero la suya."""
import os

import main

def test_las_rutas_de_datos_son_las_de_este_fichero():
    carpeta = os.path.normpath(main.DATA_DIR)
    assert os.path.basename(carpeta).startswith("datos"), carpeta
    for ruta in (main.STAGES_DB, main.GAME_DB, main.PLAYER_PINS_DB, main.SESSION_KEY_DB, main.resolve_config_db_path()):
        assert os.path.normpath(ruta).startswith(carpeta + os.sep), ruta
    main.HEARTBEAT_LAST_SEEN_BY_KEY["testclient:X"] = 9e9


def test_los_limites_de_otra_prueba_no_llegan():
    assert not main.HEARTBEAT_LAST_SEEN_BY_KEY
