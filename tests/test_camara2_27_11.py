# -*- coding: utf-8 -*-
"""27/11 (2) · La cámara tras ver las capturas.

* «Ver toda la ruta» respeta la vista: en 3D se ve en 3D pero llenando el hueco libre (antes `fitBounds` encuadraba
  como si el mapa estuviera plano y la ruta quedaba apretada en el centro); en 2D, en 2D. Sin la barra de arriba ni
  los botones de abajo encima.
* Viendo la ruta hay un solo «volver a mí» (la brújula encendida); la diana ya no sale a la vez.
* Pellizcar, girar o inclinar con dos dedos no deja de seguirte; arrastrar sí. Siguiéndote, se acerca sobre el centro.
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
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "camara2_27_11.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


@pytest.mark.parametrize("vista", ["p0", "p55"])
def test_la_ruta_llena_el_hueco_libre_sin_salirse(js, vista):
    v = js[vista]
    m, (x0, y0, x1, y1) = v["margen"], v["caja"]
    assert x0 >= m["left"] - 1 and x1 <= 390 - m["right"] + 1
    assert y0 >= m["top"] - 1 and y1 <= 844 - m["bottom"] + 1
    ancho, alto = 390 - m["left"] - m["right"], 844 - m["top"] - m["bottom"]
    assert max((x1 - x0) / ancho, (y1 - y0) / alto) > 0.9, "la ruta tiene que llenar el hueco, no quedarse en el centro"


def test_inclinado_se_acerca_mas_que_el_encuadre_plano(js):
    assert js["p55"]["zoom"] > js["p0"]["zoom"]
    assert js["vacio"] == {"centro": [1, 2], "zoom": 16}


def test_solo_arrastrar_suelta_el_mapa(js):
    g = js["gestos"]
    assert g["arrastrarUnDedo"] is True and g["arrastrarRaton"] is True
    assert not any(g[k] for k in ("arrastrarDosDedos", "pellizcar", "rueda", "girar", "inclinar"))


def test_el_mapa_usa_las_reglas_nuevas():
    mapa = fuente_del_mapa()
    assert "if (gestoSueltaElMapa(evento.type, evento.originalEvent)) {" in mapa
    assert "seguirA(mapa, [yo.lon, yo.lat])" in mapa
    assert "mapa.touchZoomRotate.enable(alrededor)" in mapa and "mapa.scrollZoom.enable(alrededor)" in mapa
    # 06/12: el encuadre vive en `encuadrarPuntos` (movimientoDeCamara.ts) y lo usan también el fin de ruta y los grupos.
    assert "encuadrarPuntos(mapa, puntos, { maxZoom: 16, duracion: duracionDeCamara(800), auto: true })" in mapa
    assert "mapa.fitBounds(limites, { padding: 70" not in mapa


def test_viendo_la_ruta_no_hay_dos_botones_de_volver():
    app = (FRONT / "src" / "player" / "PlayerApp.tsx").read_text(encoding="utf-8")
    assert "{!followPlayer && !routeOverviewActive ? (" in app


def test_moneda_y_poste_cambian_a_mitad_del_giro_en_los_dos_sentidos(js):
    # 06/12: al pasar a 2D las monedas salían nada más pulsar; al pasar a 3D, los postes a los pocos grados.
    g = js["giro"]
    assert 26 <= g["a3D"] <= 29 and 26 <= g["a2D"] <= 29, g
    assert g["reposo3D"] is False and g["reposo2D"] is True
    assert g["dedoEn3DA20"] is False, "en 3D con postes, inclinar con el dedo no los cambia hasta bajar de 8°"
