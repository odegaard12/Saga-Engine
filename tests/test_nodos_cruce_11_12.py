# -*- coding: utf-8 -*-
"""11/12/2026 (el organizador, probando la 6.12.45 en el iPhone): «la animación al aparecer los nodos entre 2D y 3D debe ser más lenta» y
«que el cambio 2D <-> 3D de los nodos sea continuo». El fundido de entrada pasa de 260 a ~600 ms con una curva suave (smootherstep) y el
cambio de vista es un CRUCE: la moneda (o el poste) que se va baja con `salidaNodos` (= 1 - lo que ha entrado) mientras entra lo otro; antes
caía a 0 de golpe y los nodos nuevos subían desde nada (un instante sin nodos). Con «menos movimiento» o `html.saga-ahorro`, sin fundido.
Lógica en Node (tests/js/nodos_cruce_11_12.cjs); el cableado del mapa, por literales."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "nodos_cruce_11_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_fundido_dura_unos_600_ms_y_no_retrocede(d):
    assert 550 <= d["duracion"] <= 650, d
    assert d["empieza"] == [0, 1] and d["acaba"] == [1, 0] and d["monotono"], d


def test_la_curva_es_suave_sin_arranque_ni_parada_secos(d):
    c = d["curva"]
    assert c[0] == 0 and c[-1] == 1 and abs(c[3] - 0.5) < 1e-9, c
    assert c[1] < 0.003 and c[5] > 0.997, c  # casi plana en las puntas
    assert all(b > a for a, b in zip(c, c[1:])), c


def test_en_el_cruce_lo_que_se_va_baja_a_la_vez_que_lo_otro_sube(d):
    assert d["sumaUno"], d  # entrada + salida = 1 en todo momento: nunca un instante sin nodos
    assert d["sinCruceSalida"], d  # un fundido simple (grupo -> postes) no enciende nada de lo que se apaga
    assert d["hay"] == [True, False] and d["acabo"] == [1, 1], d
    # un fundido simple a mitad de un cruce no corta lo que se va
    assert d["pegadoReinicio"] == [0, 1] and d["pegadoAcaba"] == [1, 0], d


def test_sin_fundido_con_menos_movimiento_o_modo_ahorro(d):
    assert d["reducido"] == [0, False] and d["ahorro"] == [0, False], d


def test_las_expresiones_de_salida_no_cuentan_como_apagadas(d):
    x = d["expresiones"]
    assert x["salida"] == ["*", ["coalesce", ["global-state", "salidaNodos"], 0], 0.5], x
    assert x["saliendo"] == [True, False, False, False], x
    assert x["apagada"] == [True, True, False], x  # ocultarTrasNodos sigue viendo la que se va (aún se pinta)


def test_el_mapa_cablea_el_cruce_solo_en_2d_3d_y_las_capas_que_se_apagan_lo_llevan():
    m = (SRC / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    # 2D <-> 3D (inclinar y botón): con cruce; el cambio de forma por zoom (grupo -> postes): sin él
    assert m.count("cruceNodosRef.current = entradaNodosRef.current?.arrancar(true) ?? false") == 2
    assert m.count("entradaNodosRef.current?.arrancar()") == 0 and "entradaNodosRef.current?.cambiarConFundido(() => {" in m  # 16/12: sale con fundido previo
    assert "enTresD === en3d ? visible : cruceNodosRef.current ? conSalidaDeNodos(visible) : 0" in m
    assert "alAcabar: () => {" in m and "cruceNodosRef.current = false" in m
    assert "mapaRef.current?.setGlobalStateProperty(ESTADO_SALIDA_NODOS, salida)" in m
    e = (SRC / "mapa" / "estilo.ts").read_text(encoding="utf-8-sig")
    assert "state: { entradaNodos: { default: 1 }, salidaNodos: { default: 0 }, entradaSuelo: { default: 1 } }," in e
