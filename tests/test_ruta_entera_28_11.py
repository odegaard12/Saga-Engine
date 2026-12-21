# -*- coding: utf-8 -*-
"""28/11/2026 (organizador, captura de la ruta entera a 390x844): «unos nodos se ven con su moneda y otros son un disco oscuro
con un 2 o un 3; ¿por qué no se pueden ver todos?; y tu retrato encima de una moneda, y el aro raro».

Desde z13 (vista de la ruta) ya no se agrupa: cada nodo con su moneda, repartidos con el tope de `repartirNodos` y
apartados de tu retrato (que no se mueve). Sólo por debajo de z13 se agrupa, y el grupo es una pila de monedas con los
colores de sus nodos y el número. Simulación en tests/js/ruta_entera_28_11.cjs.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest
from fuente_del_mapa import fuente_del_mapa  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player" / "components"


@pytest.fixture(scope="module")
def datos():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "ruta_entera_28_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_solo_se_agrupa_por_debajo_de_z13(datos):
    assert datos["agrupar"] == [True, True, True, False, False, False]


def test_viendo_la_ruta_ninguna_moneda_tapa_a_otra_y_el_tope_se_respeta(datos):
    assert datos["separacionMinimaEnMonedas"] >= 0.9
    assert datos["desvioMaximoEnMonedas"] <= 1.2


def test_las_monedas_se_apartan_de_tu_retrato_que_no_se_mueve(datos):
    assert datos["yoNoSale"] and datos["sinFijosIgual"]
    assert datos["apartadoDeTiEnMonedas"] >= 0.9


def test_el_mapa_usa_el_umbral_la_pila_y_tu_retrato():
    gl = fuente_del_mapa()
    assert "const agrupar = lejos && agruparNodosA(zoomVivo)" in gl
    assert "repartirNodos(repartibles, zoomSitios, 0, 0, clusters.length > 0, fijos)" in gl
    assert "const clusters = agrupar ? agruparNodosLejos(repartibles, zoomN) : []" in gl
    assert "dibujarPilaDeMonedas(Number(grupoNodos[1]), capas)" in gl
    iconos = (SRC / "mapa" / "iconos.ts").read_text(encoding="utf-8")
    assert "export function dibujarPilaDeMonedas(" in iconos
    css = (SRC / "map-surface.css").read_text(encoding="utf-8")
    assert "border: 2.5px solid currentColor;" in css and "transform: scale(" not in css.split("@keyframes saga-yo-pulso")[1].split("@media")[0]  # 14/12: late sin crecer


def test_todos_en_grupo_o_todos_sueltos_y_sin_saltos():
    """21/12 (iPhone): «algunos nodos se ven antes que otros» y «el 2 se reubica a veces» (saltos de 4-8 px por cuarto de zoom y de 32 px en z16)."""
    import json
    import subprocess

    raiz = Path(__file__).resolve().parent.parent
    if not (raiz / "frontend/node_modules/typescript").exists():
        pytest.skip("sin frontend/node_modules")
    p = subprocess.run(["node", str(raiz / "tests/js/nodos_lejos_21_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert p.returncode == 0, p.stderr[-2000:]
    for nombre, d in json.loads(p.stdout).items():
        assert d["mezclas"] == 0 and d["seCierra"] == 0 and d["saltoPx"] < 5, (nombre, d)
