# -*- coding: utf-8 -*-
"""28/12: «lo pendiente, ¿por qué no se va bajando solo?».

Tras «Entrar igualmente» la descarga se paraba del todo hasta cerrar y abrir la app, también con días por delante antes de la
salida. Ahora sigue sola: esperando la salida, hasta tenerlo todo; ya jugando, las rondas de siempre. Lógica en
tests/js/seguir_sola_28_12.cjs.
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "seguir_sola_28_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    datos = json.loads(p.stdout)
    assert "__error" not in datos, datos["__error"]
    return datos


def test_esperando_la_salida_insiste_hasta_tenerlo_todo_y_jugando_solo_un_rato(d):
    assert d["siempre"] == 5 and d["unRato"] == 3


def test_sin_red_o_con_datos_moviles_no_gasta_y_al_volver_sigue(d):
    assert d["sinRed"] == [0, 1]
    assert d["conDatos"] == [0, 1]


def test_la_app_lo_pide_en_los_dos_casos_y_no_toca_la_partida_ya_jugando():
    app = (SRC / "PlayerApp.tsx").read_text(encoding="utf-8")
    assert "esperandoLaSalida\n        ? 'siempre'" in app.replace("\r\n", "\n")
    assert "entrarIgualmenteRef.current || relevoDeFondoRef.current" in app
    terminar = app[app.index("alTerminar: (resultado, sola)"):]
    assert terminar.index("if (sola && !esperandoLaSalida && !resultado.huboReset)") < terminar.index("setState(")
    # Mientras espera, la descarga de fondo que venía de la carga cede el sitio: no se baja dos veces.
    assert "cancelled || relevoDeFondoRef.current" in (SRC / "hooks" / "useCargaDeMision.ts").read_text(encoding="utf-8")


def test_con_la_hora_ya_pasada_no_se_espera_ni_en_el_primer_render(d):
    assert d["salida"] == {"sinHora": True, "pasada": True, "futura": False, "segunElServidor": True, "conCodigo": True}
    app = (SRC / "PlayerApp.tsx").read_text(encoding="utf-8")
    trozo = app[app.index("const esperandoLaSalida ="):][:220]
    assert "!salidaDada(horaDeSalida" in trozo
