# -*- coding: utf-8 -*-
"""15/12/2026 (revisión de la escala de los corros): los cuerpos encogían o crecían a media ampliación (la firma de la escala llevaba el
sitio del cartel al zoom de ahora), se rehacía a cada fotograma con gente andando, `calcular` corría dos veces por fotograma, encoger
desde 1 saltaba sin animar y quien va dentro de un grupo empujaba a los sueltos. Banco en Node: tests/js/escala_estable_15_12.cjs."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "escala_estable_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_escala_no_cambia_con_el_zoom(d):
    assert d["antes"] == d["despues"] and min(d["antes"]) < 1, d


def test_no_se_rehace_a_cada_fotograma_y_un_calculo_por_fotograma(d):
    assert d["rehechas"] <= 10, d["rehechas"]
    assert d["calculos"] == 120, d["calculos"]


def test_encoger_desde_uno_se_anima(d):
    assert d["enUno"] == 1 and d["meta"] < 1
    assert d["tras16ms"] > d["meta"] + 0.05, d


def test_quien_va_en_un_grupo_no_empuja(d):
    assert abs(d["bConAEnGrupo"] - 4) < 0.01, "sólo tú lo apartas: 7 - 3"
    assert d["bConASuelto"] > 4
