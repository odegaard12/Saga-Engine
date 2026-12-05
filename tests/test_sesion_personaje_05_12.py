# -*- coding: utf-8 -*-
"""05/12: el estado del personaje no se pierde por pedirlo antes de tener la sesión (tests/js/sesion_personaje_05_12.cjs).

Sin PIN, la cookie de jugador la deja /api/game; `/api/personaje` salía antes, daba 403 y quien ya había elegido
personaje en otro móvil volvía a ver «Elige tu personaje». Sin Node o sin frontend/node_modules, se salta.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "sesion_personaje_05_12.cjs"


def test_el_personaje_se_reintenta_al_llegar_la_sesion():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    p = subprocess.run([node, str(ARNES)], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    datos = json.loads(p.stdout)
    assert datos["conPartida"] == {"ok": True, "elegido": True, "peticiones": 2}
    # Sin partida (sin red) no se queda esperando: falla dentro de su plazo y con una sola petición.
    assert datos["sinPartida"]["ok"] is False and datos["sinPartida"]["peticiones"] == 1
