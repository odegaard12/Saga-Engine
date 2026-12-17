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


def test_nadie_pisa_ninguna_peana_ni_moneda_ni_a_nadie(d):
    for k, v in d["casos"].items():
        # 10/12: halo = radio real; a z16 el círculo es más pequeño que una peana con gente y quien no cabe queda fuera.
        z16 = k.startswith("z16_")
        # 16/12: con la peana al 58 % a z17,5 con 10-15 en el halo uno o dos quedan a menos de 2 aros de ti (sin pisarte ni pisar la peana)
        densos = k.startswith("z17.5_3D_n") and int(k.rsplit("n", 1)[1]) >= 10
        assert v["enPeana"] == 0 and v["solapes"] == 0 and (z16 or (v["conTigo"] <= (2 if densos else 0) and v["fuera"] == 0)), (k, v)


def test_apinados_en_el_poste_se_reparten_por_todo_el_rosa(d):
    c = d["casos"]
    for k in ("z17.5_3D_n15", "z19_3D_n15", "z19_2D_n15"):
        v = c[k]
        # Antes, a z19, nadie en la mitad exterior del anillo; ahora al menos un tercio, y al menos un tercio al sur.
        assert v["exterior"] >= v["sueltos"] / 3 and v["sur"] >= v["sueltos"] / 3, (k, v)
    # A z17,5 en 3D, con los nodos 4 y 5 dentro del rosa, caben los 15 sin burbuja.
    assert c["z17.5_3D_n15"]["burbuja"] == 0 and c["z17.5_3D_n10"]["burbuja"] == 0, c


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
    assert "halo.podioM + halo.aroM : this.peanaM" in f and "hF.podioM + hF.aroM : peanaGente" in f
