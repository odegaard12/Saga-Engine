# -*- coding: utf-8 -*-
"""02/01/2027: «¿qué pasa si alguien se desvía?». Hasta los 500 m del camino no se decía nada: quien cogía mal un cruce se enteraba tarde. Ahora, un aviso corto a los
~25 s de irse a más de 50 m. Banco en Node: tests/js/desvio_02_01.cjs."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "desvio_02_01.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=60, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_avisa_pronto_y_una_sola_vez(d):
    assert len(d["malCruce"]) == 1 and 110 <= d["malCruce"][0] <= 135, d
    assert len(d["dosVeces"]) == 2, d


@pytest.mark.parametrize("caso", ["porElCamino", "gpsMalo", "saltoCorto", "yaVuelve", "buscandoLaPegatina", "nuncaEstuvo", "otroNodo"])
def test_no_molesta_a_quien_no_se_ha_desviado(d, caso):
    assert d[caso] == [], d


def test_el_mapa_lo_ensena_y_se_va_solo():
    mapa = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "setTimeout(() => setDesviado(null), 6000)" in mapa and "navigator.vibrate?.([80, 60, 80])" in mapa
    textos = (RAIZ / "frontend/src/player/components/textosDePantallas.ts").read_text(encoding="utf-8")
    assert "teSales: 'Te has salido del camino ·'" in textos and "teSales: 'Saíches do camiño ·'" in textos
