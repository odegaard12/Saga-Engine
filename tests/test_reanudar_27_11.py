# -*- coding: utf-8 -*-
"""27/11: volver a la app (segundo plano, pantalla apagada, corte) en la lógica pura del muñeco y del aviso de lo guardado.

Encontrado con la simulación: `elegirMarcha` guardaba «va rápido desde» a través de un hueco de minutos, así que quien
iba deprisa 3 s, bloqueaba el móvil y lo volvía a abrir 10 min después salía CORRIENDO al instante (y quien corría seguía
corriendo al volver andando). Ahora un hueco de más de 1,5 s corta la carrera. Y quien se preparó días antes de la salida
no ve «la misión guardada es de hace N días» el día de la salida sin cobertura. Lógica en tests/js/reanudar_27_11.cjs.
"""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "reanudar_27_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=240, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    datos = json.loads(p.stdout)
    assert "__error" not in datos, datos["__error"]
    return datos


def test_al_volver_tras_minutos_no_corre_de_golpe(d):
    m = d["marchaAlVolver"]
    assert m["alVolver"] == "andar" and m["dosSegundosDespues"] == "andar"
    assert m["sostenido"] == "correr", "correr sigue siendo posible: 6 s sostenidos DESPUÉS de volver"


def test_quien_corria_y_vuelve_andando_anda(d):
    c = d["corriendoYVuelve"]
    assert c["corria"] == "correr" and c["alVolverAndando"] == "andar" and c["alVolverQuieto"] == "quieto"


def test_ponerse_al_dia_tras_un_corte_nunca_es_correr(d):
    a = d["alcance"]
    assert a["maxClip"] <= 2.4 and a["corre"] is False and a["saltoEn"] is None


def test_uno_mismo_tras_un_corte_largo_se_coloca_sin_cruzar_el_mapa(d):
    p = d["propio"]
    assert p["saltoEn"] == 600000 and p["velocidadReal"] == 0 and p["enMovimiento"] is False


def test_el_mismo_punto_tras_el_corte_no_anda(d):
    assert d["mismoPunto"] == {"enMovimiento": False, "velocidadReal": 0}


def test_preparado_antes_de_la_salida_no_es_viejo_el_dia(d):
    g = d["guardado"]
    assert g["elDiaPreparadoAntes"] is False
    assert g["sinFechaDeSalida"] is True and g["cuatroDiasDespues"] is True and g["fechaRota"] is True


def test_listo_para_el_dia_avisa_de_la_caducidad_solo_si_hace_falta(d):
    assert d["abrirAntes"] == {"a40dias": True, "a20dias": False}
