# -*- coding: utf-8 -*-
"""15/12/2026 (revisión de `ponerSeparacion`): en 2D (sin carteles) los retratos esquivaban huecos invisibles; cuerpo o retrato se decidía
por si tu cuerpo se pintaba (con tu punto fuera de pantalla todos saltaban); y por debajo de z16 el icono de un grupo caía encima de tu
retrato (regresión del 14/12). Banco en Node: tests/js/poner_separacion_15_12.cjs (ejecuta la función del componente tal cual)."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "poner_separacion_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_foto_es_obstaculo_en_2d_y_con_su_franja_en_3d(d):
    # 21/12: en 2D, su miniatura (un disco); inclinado, el cartel y la franja hacia la cámara (delante y detrás: nadie la tapa)
    assert d["en2D"]["obstaculos"] == 1 and d["inclinado"]["obstaculos"] > 4, d


def test_cuerpo_o_retrato_por_el_modo_de_la_vista(d):
    assert abs(d["inclinado"]["sep"] - d["cuerpoRef"]) < 1e-9, d  # 21/12: la de z17,5


def test_por_debajo_de_z16_contigo_crece_con_el_zoom_y_es_continua(d):
    assert d["z14"]["grupoM"] >= d["retratoZ14"] - 1e-9 and d["z14"]["apartadoM"] >= d["retratoZ14"] - 1e-9, d
    assert abs(d["z16menos"]["grupoM"] - d["z16"]["grupoM"]) < 0.05 and abs(d["z16menos"]["apartadoM"] - d["z16"]["apartadoM"]) < 0.05, d


def test_quien_va_en_un_grupo_sale_de_la_fuente():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "fuente.enGrupo = new Set(elementos.flatMap((el) => (el.tipo === 'grupo' ? el.jugadores.map(claveDeJugador) : [])))" in m
