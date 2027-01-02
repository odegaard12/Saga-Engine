# -*- coding: utf-8 -*-
"""27/11/2026 (el organizador: «animaciones más naturales»).

- Pie que patina: el muñeco se dibuja mucho más grande que una persona y su ciclo de paso no puede ir tan despacio como el
  suelo; ahora también se acorta la zancada (andar mezclado con reposo, nunca menos de 0,5) y el ritmo usa el tamaño al que se
  dibuja de verdad (también encogido con mucha gente en el halo).
- Quieto, el ruido del rumbo (menos de 12°) no le hace pivotar.
- Cada cuerpo empieza su reposo en un punto distinto (estable por jugador): ya no respiran todos a la vez.
Lógica en Node (tests/js/animacion_27_11.cjs). Hoja: scratchpad movimiento, hoja-animacion-*.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player" / "avatares3d" / "mixamo"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "animacion_27_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_pie_patina_menos_y_se_lee_que_anda(d):
    for k, v in d["patinaje"].items():
        # 27/11 (noche, el organizador con las tiras: con 0,35 y 0,5 «arrastra los pies»): zancada mínima 0,8 y el ciclo más lento;
        # el pie nunca patina más que con la zancada entera al ritmo de antes.
        assert v["despuesCmS"] <= v["antesCmS"] + 1, (k, v)
        assert v["zancada"] >= 0.8, (k, v)
    # A la distancia de juego (z17,5) andando normal, menos de 16 px/s en pantalla; de cerca (z19, con el cuerpo casi el doble de alto desde el 02/01), menos de 28.
    assert d["patinaje"]["z17.5_e1_v1.4"]["despuesPxS"] < 16, d["patinaje"]["z17.5_e1_v1.4"]
    assert d["patinaje"]["z19_e1_v1.4"]["despuesPxS"] < 28, d["patinaje"]["z19_e1_v1.4"]


def test_quieto_no_pivota_con_el_ruido(d):
    g = d["giro"]
    assert g["despues"]["gradosPorSegundo"] <= g["antes"]["gradosPorSegundo"] * 0.6, g


def test_no_respiran_todos_a_la_vez(d):
    assert d["reposo"]["distintos"] >= 10 and d["reposo"]["despues"] > 0.15, d["reposo"]


def test_el_camino_en_el_codigo():
    c = (SRC / "capaAvatares.ts").read_text(encoding="utf-8-sig")
    assert "av.amplitud = marcha === 'andar' ? amplitudDelPaso(vm, kVisto, paso) : 1" in c
    assert "av.goal = rumboConMargen(giroDelMotor(rumboCuerpo), av.goal, e.andando)" in c
    assert "av.desfasarReposo(desfaseDeReposo(e.clave))" in c
    m = (SRC / "motor" / "motor.ts").read_text(encoding="utf-8-sig")
    assert "const WS = { idle: wi + ww * (1 - this.amp), walk: ww * this.amp, run: wr }" in m
