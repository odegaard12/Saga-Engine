# -*- coding: utf-8 -*-
"""10/12/2026: revisión de la tienda.

- Dos toques casi a la vez en «Comprar» (o dos piezas distintas) no apuntan más de una compra en el móvil.
- Sin 3D (o mientras llega el retrato) la tarjeta de un complemento lleva su inicial, no un cuadro vacío.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
TIENDA = RAIZ / "frontend" / "src" / "player" / "avatares3d" / "mixamo" / "TiendaDeRopa.tsx"


def test_compras_en_vuelo_no_se_duplican():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "compras_en_vuelo_10_12.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    salida = json.loads(r.stdout.strip().splitlines()[-1])
    assert salida["maxVivas"] <= 1, "dos compras a la vez se apuntaron las dos"


def test_tarjeta_sin_retrato_lleva_inicial():
    fuente = TIENDA.read_text(encoding="utf-8")
    assert ".charAt(0)" in fuente and "saga-tienda-sin-foto" in fuente
