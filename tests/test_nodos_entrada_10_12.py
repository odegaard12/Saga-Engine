# -*- coding: utf-8 -*-
"""10/12/2026 (el organizador): «los nodos en 3D aparecen bruscamente al ampliar». Al cambiar de forma (grupo de lejos -> postes al cruzar
z13, moneda 2D <-> poste 3D) los nodos salen con un fundido de 260 ms (estado global `entradaNodos` que multiplica la opacidad de sus
capas). Sin fundido con «menos movimiento» ni con `html.saga-ahorro`. Lógica en Node (tests/js/entrada_nodos_10_12.cjs)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player" / "components"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "entrada_nodos_10_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_fundido_va_de_0_a_1_sin_retroceder_en_unos_600_ms(d):
    assert d["empieza"] == 0 and d["acaba"] == 1 and d["monotono"], d
    assert 550 <= d["duracion"] <= 650, d  # 11/12: antes 260 ms (ver test_nodos_cruce_11_12.py)


def test_sin_fundido_con_menos_movimiento_o_modo_ahorro(d):
    assert d["reducido"] == 0 and d["ahorro"] == 0, d


def test_cambiar_que_nodos_hay_se_desvanece_se_cambia_apagado_y_sale(d):
    c = d["cambio"]
    assert c["aplicadoEn"] == 0 and c["baja"] and c["sube"] and c["acaba"] == 1 and c["empiezaEn"] == 1, d
    assert d["cambioReducido"]["aplicadoEn"] == "sin-fundido", d


def test_apagada_se_reconoce_con_y_sin_el_fundido(d):
    assert d["apagada"] == [True, True, False, False], d


def test_el_mapa_lo_dispara_en_los_cambios_de_forma_y_las_capas_lo_llevan():
    m = (SRC / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    # grupo -> postes (z13), moneda <-> poste por inclinación y por el botón 2D/3D
    assert m.count("entradaNodosRef.current?.arrancar(") == 2  # 11/12: dos con cruce (ver test_nodos_cruce_11_12.py)
    assert m.count("entradaNodosRef.current?.cambiarConFundido(") == 1  # 16/12: un solo sitio: el repintado de nodos si cambia QUE nodos hay (grupo <-> postes, grupos de lejos que se parten o se juntan)
    assert "conEntradaDeNodos(valor)" in m
    assert "opacidadApagada(mapa.getPaintProperty(capa, 'icon-opacity'))" in m
    assert "document.documentElement.classList.contains('saga-ahorro')" in m
    e = (SRC / "mapa" / "estilo.ts").read_text(encoding="utf-8-sig")
    assert "state: { entradaNodos: { default: 1 }, salidaNodos: { default: 0 }, entradaSuelo: { default: 1 } }," in e
