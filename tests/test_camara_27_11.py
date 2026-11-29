# -*- coding: utf-8 -*-
"""27/11 · «La cámara va algo rara».

* El punto del GPS que llegaba en mitad del vuelo de «centrar en mí» (1,4 s) o del paso 2D/3D (0,7 s) lanzaba el
  deslizamiento de seguirte encima y cortaba el otro a medias: la cámara se quedaba alejada a mitad del arco o
  inclinada a medias. Seguir ya no se lanza con la cámara en movimiento.
* Seguirte, ir a un compañero, saludar y ver la ruta saltan (0 ms) con «reducir movimiento», como el vuelo y el 2D/3D.
* La aguja del botón de la brújula gira por el lado corto (al pasar por el sur daba una vuelta entera).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from fuente_del_mapa import fuente_del_mapa

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend"


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (FRONT / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "camara_27_11.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_seguirte_no_pisa_un_vuelo_en_curso(js):
    assert js["enVuelo"] == {"movio": False, "llamadas": []}
    assert js["quieto"]["movio"] is True
    assert js["quieto"]["llamadas"] == [{"center": [-8.6, 42.6], "duration": 600}]


def test_con_reducir_movimiento_seguirte_salta(js):
    assert js["reducido"]["llamadas"] == [{"center": [-8.6, 42.6], "duration": 0}]
    assert js["duracion"] == {"normal": 800, "reducido": 0}


def test_el_mapa_sigue_con_la_regla_nueva():
    mapa = fuente_del_mapa()
    assert "&& !mapa.isMoving()) {" in mapa
    assert "seguirA(mapa, [playerPosition.lon, playerPosition.lat])" in mapa
    # Ningún movimiento de cámara del jugador con una duración fija que ignore «reducir movimiento».
    for fijo in ("duration: 600,", "duration: 800, maxZoom", "zoom: Math.max(mapa.getZoom(), 17.5), duration: 800",
                 "center: [yo.lon, yo.lat], duration: 700"):
        assert fijo not in mapa, fijo


def test_la_aguja_de_la_brujula_gira_por_el_lado_corto():
    app = (FRONT / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    assert "const agujaDelMapa = useGiro(-rumboMapa) ?? 0" in app
    assert "rotate(${-rumboMapa}deg)" not in app
