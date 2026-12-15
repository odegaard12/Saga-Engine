# -*- coding: utf-8 -*-
"""14/12/2026 (iPhone): en 2D tu retrato pisaba al del vecino (~40 px) y en 3D su retrato salía pegado a tu cuerpo.
Causa: la separación contigo era la fija de 6 m, menos que un retrato o tu aro a z19 o menos (y tú no entras en los grupos).
Ahora la fuente separa a cualquiera de TI lo que mide un retrato o tu aro a ese zoom (`separacionYoM`)."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "vecino_pegado_14_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_vecino_cercano_nunca_queda_bajo_tu_retrato_ni_tu_cuerpo(d):
    pisan = [r for r in d if r["d"] <= 3 and r["despues"] < r["minPx"] - 2]
    assert not pisan, pisan


def test_antes_si_se_pisaba(d):
    assert any(r["d"] <= 3 and r["antes"] < r["minPx"] / 2 for r in d)


def test_el_mapa_pone_la_separacion_contigo():
    s = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    # 15/12: la separación contigo es la fija entre personas (m del suelo), sin la cámara (tests/test_mismo_modo_14_12.py).
    assert "fuente.separacionYoM = SEPARACION_FIJA_M" in s and "separacionesContigo(" not in s
