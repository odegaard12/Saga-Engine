# -*- coding: utf-8 -*-
"""02/01/2027: «si andamos todos juntos a la vez, ¿cómo andan?», «qué pasa si unos paran y otros andan». Con gente andando, el reparto se decidía de cero diez veces
por segundo y bastaba que dos se cruzaran un metro para que cambiase de sitio medio grupo: 8 brincos por minuto y persona, y todos a 50-90 m de donde estaban.
Banco en Node con la función del mapa tal cual: tests/js/grupo_andando_02_01.cjs."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "grupo_andando_02_01.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


@pytest.mark.parametrize("caso", ["despacio", "normal", "quince"])
def test_andando_juntos_nadie_pega_brincos(d, caso):
    # medido antes de arreglarlo: 52-92 m de su sitio, 24 m/s y 4-8 brincos por minuto
    g = d[caso]
    assert g["brincosPorMinuto"] < 0.6 and g["vMax"] < 18, g
    assert g["lejos"] < 35, g


@pytest.mark.parametrize("caso", ["despacio", "normal", "quince"])
def test_al_pararse_todos_queda_cada_uno_en_su_hueco(d, caso):
    # 0,8 es lo que se juntan en un corro
    g = d[caso]
    assert g["juntos"] >= 0.77 and g["seMueven"] < 3, g


def test_parados_en_un_nodo_tu_gps_no_recoloca_a_los_demas(d):
    # tu GPS pasea 14 m alrededor del nodo: recolocaba a todos cada vez (39 m por persona y minuto)
    assert d["parados"]["metrosPorPersonaYMinuto"] < 12, d["parados"]


def test_se_le_lleva_por_delante_de_su_punto_sin_pasar_del_nodo(d):
    # por el camino, en el sentido en que va; el nodo que tiene delante lo para y el que dejó atrás no
    assert 78 < d["adelante"] < 83 and 27 < d["atras"] < 33, d
    assert abs(d["conNodo"] - 76) < 0.5 and d["nodoDetras"] == d["adelante"], d
    assert d["fuera"] is None


def test_la_linea_azul_sale_de_tus_pies():
    mapa = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "fuenteRef.current.porElCamino(playerPosition" in mapa and "...camino.slice(mejor).map(" not in mapa
