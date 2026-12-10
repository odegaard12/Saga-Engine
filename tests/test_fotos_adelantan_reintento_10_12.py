# -*- coding: utf-8 -*-
"""10/12/2026: al volver la red, las fotos con cita lejana (espera de hasta 30 min tras intentos con mala cobertura) se
adelantan a 15 s como mucho; no se tocan las fallidas ni las que no tienen cita, y los intentos se conservan.

Lógica TS del móvil en tests/js/fotos_adelantan_reintento_10_12.cjs.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "fotos_adelantan_reintento_10_12.cjs"


def test_fotos_con_cita_lejana_se_adelantan_al_volver_la_red():
    node = shutil.which("node")
    if not node:
        pytest.skip("node no instalado")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    p = subprocess.run([node, str(ARNES)], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    r = json.loads(p.stdout)
    assert r["n"] == 1, r
    assert r["n2"] == 0, r  # ya está dentro del tope: una ráfaga de «online» no la mueve más
    por_intentos = {f["intentos"]: f for f in r["resumen"] if not f["fallida"] and f["intentos"]}
    assert por_intentos[6]["espera_s"] <= 15, r
    fallida = next(f for f in r["resumen"] if f["fallida"])
    assert fallida["espera_s"] > 1000, r
