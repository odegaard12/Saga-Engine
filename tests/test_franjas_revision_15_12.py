# -*- coding: utf-8 -*-
"""15/12/2026 (revisión de `separarPorFranjas` y `escalasDeCorros`): una foto a cientos de metros lanzaba al corro al otro lado (la rama
«al otro lado de la foto» empujaba sin mirar si se pisaba); y un corro encadenado y estirado bajaba a la escala mínima aunque nadie se
pisara (encoger no acorta su extensión real). Banco en Node: tests/js/franjas_revision_15_12.cjs."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "franjas_revision_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_una_foto_lejos_no_aparta_a_nadie(d):
    assert d["fotoLejosMayorM"] < d["sinFotoMayorM"] + 0.01, d


def test_una_cadena_estirada_no_encoge_y_un_corro_denso_si(d):
    assert d["cadenaMinima"] >= 0.95, d
    assert d["densoMinima"] < 1, d
