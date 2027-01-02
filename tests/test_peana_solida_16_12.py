# -*- coding: utf-8 -*-
"""16/12/2026 (iPhone 6.12.59): la peana del nodo es un obstáculo sólido (disco) para los demás: los pies de un cuerpo no pisan su radio a ningún
zoom (antes quedaban a ~0 m del borde y se veían de pie SOBRE la peana), sin arrastrar al corro lejos. Banco en Node: tests/js/peana_solida_16_12.cjs.
Y el mapa la pasa como obstáculo (`disco: true`) y, con la vista 3D, los jugadores siguen como de lejos (icono de grupo) hasta z17 y hasta que los cuerpos están listos."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "peana_solida_16_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


@pytest.mark.parametrize("z", ["z16", "z17_5", "z19_5"])
def test_nadie_pisa_la_peana_ni_se_pisan(d, z):
    assert d[z]["minPeana"] >= 0.1 * 1  # fuera del disco (los pies se suman con la escala de cada uno)
    assert d[z]["minPar"] >= 0.95  # y a la separación entre cuerpos
    assert d[z]["lejos"] <= 3.6  # sin lanzar al corro lejos (30/12: 3,56 desde que tú no cedes tu sitio)


def test_el_mapa_la_pasa_y_no_hay_paso_en_2d():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "disco: true" in m and "huellasDelHaloM(Z, latitud)" in m
    assert "lejosDeJugadores" in m and "cuerposEnsenados()" in m and "ZOOM_MINIMO_CUERPOS" in m
