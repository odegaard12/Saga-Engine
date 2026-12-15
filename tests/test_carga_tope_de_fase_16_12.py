# -*- coding: utf-8 -*-
"""16/12: recargando a media carga (suelo en sessionStorage), `reescalar` repartía lo real hacia 100 mientras lo medido se topa en
TOPE_ANTES_DEL_MAPA (90) hasta el mapa: al acabar la descarga la barra quedaba en 92-96 y luego meseta; con el suelo en 90 o más,
clavada. Ahora va hacia el tope de la fase."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "carga_tope_de_fase_16_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_con_suelo_la_descarga_acaba_en_el_tope_de_la_fase(r):
    s = r["suelo41"]
    assert s["alAcabar"] == r["tope"] == 90 and s["maxCalculado"] == 90
    assert s["nuncaBaja"] and s["mesetaBajando"] <= 6


def test_con_suelo_en_el_tope_o_mas_no_se_queda_clavada(r):
    s = r["suelo93"]
    assert 93 < s["alAcabar"] < 99, "sube con lo real y deja tramo para el mapa"
    assert s["nuncaBaja"] and s["mesetaBajando"] <= 6


def test_con_el_mapa_pintado_llega_a_100_y_prepararse_sigue_hacia_100(r):
    assert r["conMapa"] == 100 and r["conMapaSueloAlto"] == 100
    assert r["prepararse"][0] == 41 and r["prepararse"][-1] == 100 and r["prepararse"] == sorted(r["prepararse"])


def test_la_pantalla_pasa_el_tope_de_la_fase():
    carga = (RAIZ / "frontend/src/player/components/PantallaDeCarga.tsx").read_text(encoding="utf-8")
    assert "const topeDeLaFase = modo === 'entrada' && !mapaHecho ? TOPE_ANTES_DEL_MAPA : 100" in carga
    assert "reescalar(medido, ancla, topeDeLaFase)" in carga
