# -*- coding: utf-8 -*-
"""27/11/2026 (noche, el organizador con la hoja 10).

En 3D a z17,5 los jugadores se amontonaban en la mitad de arriba y junto a la peana (el sur del rosa vacío), dos o tres
quedaban sobre las peanas de los nodos 4 y 5 (dentro del rosa) y uno tocaba la del 3. Ahora los de dentro se reparten por
TODO el halo (`repartirPorElHalo`): parten de su rumbo real y, cuanta más gente, más uniforme (radio por puesto en un anillo
de igual área y separación de una malla que llena el sitio libre), con las peanas o monedas de TODOS los nodos, tú y la
burbuja como obstáculos; nadie se pisa, nadie sale del rosa y quien no cabe va a la burbuja «+N». En 2D los retratos usan
todo el disco que queda entre la moneda y el borde (en zigzag si el anillo es estrecho).
Lógica en Node (tests/js/reparto_halo_27_11.cjs). Hoja: scratchpad moneda-2d, hoja-11-*.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "reparto_halo_27_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=300, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


# 21/12: «nadie pisa peana ni moneda» y «apiñados por todo el rosa» se miden ya con el reparto del mapa (`ponerSeparacion`, con sus
# peanas sólidas): tests/test_reparto_real_21_12.py. Aquí la escena no tenía esas peanas.


def test_no_depende_del_orden_de_llegada(d):
    assert all(d["orden"].values()), d["orden"]


def test_cuantos_caben_a_tamano_completo(d):
    c = d["caben"]
    # Con 50 m: de cerca (z19) los 14 (más tú) siempre; a z17,5 en 2D, 7 sin vecinos y 5 con los nodos 4 y 5 en el rosa.
    assert all(c[f"z19_{v}"]["sinVecinos"] == 14 and c[f"z19_{v}"]["conVecinos"] == 14 for v in ("2D", "3D")), c
    assert c["z17.5_2D"]["sinVecinos"] >= 7 and c["z17.5_2D"]["conVecinos"] >= 5, c


def test_el_camino_en_el_codigo():
    f = (SRC / "posicion" / "fuentePosicion.ts").read_text(encoding="utf-8-sig")
    assert "function repartirPorElHalo(" in f and "export const GENTE_PARA_LLENAR = 5" in f
    assert "if (a.fijo && b.fijo) continue" in f
    # 3D: de la peana, un aro entero (el cuerpo fuera de ella), también la tuya.
    assert "halo.podioM + halo.aroM : this.peanaM" in f and "hF.podioM + hF.aroM - aroM : peanaGente" in f
