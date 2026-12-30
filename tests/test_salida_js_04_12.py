# -*- coding: utf-8 -*-
"""04/12: el código de salida en el móvil (tests/js/salida_04_12.cjs, los .ts tal cual).

- se comprueba sin red contra la huella del servidor (PBKDF2-SHA256), con espacios o sin ellos; uno malo no vale;
- queda apuntado en el móvil para ESTA misión (sobrevive a cerrar la app; otra misión no lo hereda);
- con la cortina puesta la copia de la configuración no vale: si el organizador da la salida antes, un móvil con algo
  de red se entera en el siguiente refresco; sin cortina sigue valiendo cinco minutos.
Sin Node o sin frontend/node_modules, se salta.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "salida_04_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    return json.loads(p.stdout)


def test_el_codigo_se_comprueba_sin_red(r):
    assert r["bueno"] is True and r["malo"] is False and r["corto"] is False and r["sinClave"] is False


def test_queda_apuntado_para_esta_mision(r):
    assert r["antes"] is False and r["despues"] is True and r["otraMision"] is False
    assert r["esaTarde"] is True and r["otroDia"] is False, "vale el día de la ruta, no para siempre"


def test_con_la_cortina_puesta_se_pregunta_la_config(r):
    assert r["conCortinaPide"] == 1 and r["sinCortinaPide"] == 0
