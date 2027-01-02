# -*- coding: utf-8 -*-
"""15/12/2026 (revisión de `ponerSeparacion`): en 2D (sin carteles) los retratos esquivaban huecos invisibles; cuerpo o retrato se decidía
por si tu cuerpo se pintaba (con tu punto fuera de pantalla todos saltaban); y por debajo de z16 el icono de un grupo caía encima de tu
retrato (regresión del 14/12). Banco en Node: tests/js/poner_separacion_15_12.cjs (ejecuta la función del componente tal cual)."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "poner_separacion_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_foto_es_un_solo_disco_en_2d_y_en_3d(d):
    # 21/12 (noche): un disco en su coordenada en las dos vistas; la franja hacia la cámara movía a la gente al girar
    assert d["en2D"]["obstaculos"] == 1 and d["inclinado"]["obstaculos"] == 0, "23/12: con cuerpos la foto va en alto y no aparta a nadie"


def test_la_separacion_es_la_misma_en_las_dos_vistas(d):
    assert d["inclinado"]["sep"] == d["en2D"]["sep"] == pytest.approx(d["cuerpoRef"]), d


