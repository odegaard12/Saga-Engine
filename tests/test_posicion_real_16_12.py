# -*- coding: utf-8 -*-
"""16/12/2026: fila de 5, corro hablando y anillo se dibujan lo más cerca posible de su sitio real: nadie se pisa, orden intacto, y el desplazamiento
máximo no pasa de ~2 separaciones (antes, a z17, una fila de 5 se abría 2x porque quien estaba lejos en un solo eje arrastraba al corro)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


def test_la_gente_queda_cerca_de_su_sitio_real():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "posicion_real_16_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    d = json.loads(p.stdout)
    # depuración: un salto de más de 30 m imposible a pie se coloca al instante (sin andar, sin fundido); uno corto sigue deslizándose
    t, a = d.pop("teleport60"), d.pop("paso20")
    assert t["metrosDelDestino"] == 0 and not t["enMovimiento"] and t["saltoEn"] is None, t
    assert a["enMovimiento"], a
    for k, v in d.items():
        assert v["minParSeps"] >= 0.99 and v["inversiones"] == 0, (k, v)
        assert v["dMaxSeps"] <= 2.0, (k, v)
