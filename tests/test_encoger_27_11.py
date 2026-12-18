# -*- coding: utf-8 -*-
"""27/11/2026. Con mucha gente en el halo del nodo.

Primero (hoja 9) los demás encogían hasta 0,6; el organizador lo rechazó («el antes me valía; los quiero igual de tamaño; si el halo
para jugar es el rosa, deberían repartirse por el rosa»). Ahora todos a tamaño completo y repartidos por TODO el halo rosa:
en 3D desde el borde de la peana hasta el borde del rosa (sólo los pies cuentan para no salirse ni pisar la peana; entre dos
cuerpos, su aro), en varias filas si hace falta; en 2D, el retrato entero dentro, entre la moneda y el borde. Cada uno cerca
de su rumbo real, sin pisarse nunca; sólo si de verdad no caben, los más juntos van a la burbuja «+N» (con dos, lado a lado).
Lógica en Node (tests/js/encoger_27_11.cjs). Hoja: scratchpad moneda-2d, hoja-10-*.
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "encoger_27_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=300, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_nadie_se_pisa_y_nadie_sale_del_halo(d):
    for k, v in d["casos"].items():
        # 10/12: el halo es el radio real (sin mínimo). A z16 (30-50 m = 13-22 px) no cabe el grupo: quien no cabe sale (ver el test del halo).
        assert v["solapes"] == 0 and (v["fueraDelHalo"] == 0 or "_z16_" in k) and v["yoEscala"] == 1, (k, v)


def test_todos_a_tamano_completo(d):
    # 17/12 (cuerpos 3D x1,3 en el mismo halo): en 2D nadie encoge; en 3D, con el halo repleto, encogen poco a poco, nunca bajo 0,5 de lo nuevo.
    assert all(v["escala"] == 1 for k, v in d["casos"].items() if "_2D_" in k), d["casos"]
    assert all(v["escala"] >= 0.5 for k, v in d["casos"].items() if "_3D_" in k), d["casos"]


def test_en_3d_caben_15_en_el_halo_de_la_ruta(d):
    c = d["casos"]
    # Con 50 m a z17,5, repartidos por todo el rosa caben 7, 10 y 15 sin burbuja; de cerca (z19), siempre.
    assert all(c[f"R50_z17.5_3D_n{n}"]["burbujaMax"] == 0 for n in (7, 10, 15)), c
    assert all(c[f"R{r}_z19_{v}_n15"]["burbujaMax"] == 0 for r in (30, 50) for v in ("2D", "3D"))
    # En 2D, a tamaño completo, a z17,5 caben 7 sin burbuja (la moneda ocupa el centro del halo).
    assert c["R50_z17.5_2D_n7"]["burbujaMax"] == 0


def test_sin_saltos_cuando_entran(d):
    for v in ("2D", "3D"):
        t = d["transicion"][v]
        # 17/12: en 3D el tamaño de quien está en un halo repleto se anima (menos de 0,01 por paso)
        assert t["peorPasoDeTamano"] <= (0.01 if v == "3D" else 0) and t["peorPasoPx"] <= 16, t


def test_el_camino_en_el_codigo():
    f = (SRC / "posicion" / "fuentePosicion.ts").read_text(encoding="utf-8-sig")
    assert "export const ESCALA_MINIMA_GENTE = 1" in f
    assert "const f = halo.bordeM ?? halo.huellaM" in f and "bordeM: piesM }" in f
    m = (SRC / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "halo.podioM = huellas.podio" in m and "halo.piesM = huellas.pies" in m
