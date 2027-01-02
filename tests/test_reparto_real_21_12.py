# -*- coding: utf-8 -*-
"""21/12/2026 (el dueño: «sigue siendo crítico el posicionamiento de los jugadores en el mapa»).

La escena de la hoja 10 (nodo con 50 m, tres nodos cerca, 10 o 15 apiñados junto al poste) con el reparto TAL CUAL lo monta el mapa
(`ponerSeparacion` de MapSurfaceGL.tsx, con sus peanas sólidas y monedas). Sustituye a las dos pruebas de tests/test_reparto_halo_27_11.py
que medían una escena sin esas peanas (contaban a tu cuerpo sobre la peana porque no se apartaba en su simulación).
Lógica en Node (tests/js/reparto_real_21_12.cjs).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "reparto_real_21_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=300, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)["out"]


def test_en_3d_nadie_pisa_una_peana_ni_a_otro(d):
    for k, v in d.items():
        if "_3D_" in k:
            assert v["enPeana"] == 0 and v["solapes"] == 0 and v["holguraPeanaM"] > 0, (k, v)


def test_en_2d_nadie_dentro_de_una_moneda(d):
    for k, v in d.items():
        if "_2D_" in k:
            assert v["enPeana"] == 0 and v["solapes"] == 0, (k, v)


def test_de_cerca_todos_en_el_rosa_y_sin_grupo(d):
    for k, v in d.items():
        if k.startswith(("z19_", "z20_")):
            # 02/01: con un solo sitio a cualquier zoom, de 15 pueden quedar dos justo fuera del rosa
            assert v["fuera"] <= (2 if k.endswith("_n15") else 0) and v["grupo"] == 0, (k, v)
