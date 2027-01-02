# -*- coding: utf-8 -*-
"""02/01/2027: «al ampliar y desampliar se movían, no quedaban fijos en la ubicación» y «el +7 no está en su ubicación; con algo de zoom se reubica».
Un solo reparto en el suelo para todos los zooms, vistas y cámaras: crecen y menguan en su sitio, como las casas que tienen al lado.
Banco en Node con la función del mapa tal cual: tests/js/zoom_fijo_02_01.cjs."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "zoom_fijo_02_01.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_ni_el_zoom_ni_la_vista_ni_la_camara_mueven_a_nadie(d):
    # de z15 a z19,5: cuentan también quienes de lejos van dentro del número (al abrirse salen ya en su sitio)
    assert len(d["escenas"]) == 15
    for k, v in d["escenas"].items():
        assert v["mueveM"] <= 0.01, (k, v)


def test_nadie_dentro_de_otro_ni_rozando_una_peana_a_ningun_zoom(d):
    for k, v in d["escenas"].items():
        assert v["seMeteUnoEnOtroM"] > 0, (k, v)
        assert v["retratosM"] >= -0.05, (k, "en 2D los círculos se tocan, no se tapan", v)
        assert v["peanaM"] is None or v["peanaM"] > 0, (k, v)


def test_quedan_cerca_de_su_sitio(d):
    # quince personas juntas caben a menos de 50 m de donde están (con el cuerpo casi fijo en pantalla eran 120)
    assert max(v["lejosM"] for v in d["escenas"].values()) < 50, d["escenas"]
    assert d["escenas"]["dos/campo"]["lejosM"] < 15


def test_el_numero_de_un_grupo_esta_en_un_sitio_real_y_solo_se_parte(d):
    assert d["grupos"] == {"fueraM": 0, "bajan": 0}


def test_crecen_con_el_suelo_y_con_el_nodo(d):
    assert d["proporcion"] == pytest.approx(1)
    assert d["px"]["z17"] >= 75 and d["px"]["z17_5"] >= 90 and d["px"]["z19_5"] <= 260, d["px"]
    assert d["suelo"] < 2, "de z17 a z19,5 el mapa crece 5,7 veces; en metros, un cuerpo cambia menos del doble"
    assert d["juego"] >= 0.25, "el mapa abre por encima del paso a personas"
