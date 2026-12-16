# -*- coding: utf-8 -*-
"""16/12/2026: la diana («centrar en mí») y «ver el mapa completo» del mapa del jugador.
Antes: `flyTo` fijo a z17 con `maxDuration` 1,4 s (si el vuelo necesitaba más, MapLibre SALTABA sin animar, p. ej. a 300 m a z19) y siempre a z17 aunque
jugaras a z19; «ver la ruta» siempre 800 ms. Ahora: duración según lo que recorre, zoom de juego conservado (o el de antes de soltar el mapa) y curva suave.
Banco en Node: tests/js/camara_boton_16_12.cjs. Banco de navegador: sim/playwright-bench/harness/mapa-jugador/camara.py."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
MAPA = RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "camara_boton_16_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_duracion_crece_con_lo_que_recorre_y_tiene_tope(d):
    v = d["duraciones"]
    assert v == sorted(v) and v[0] >= 350 and v[-1] <= 1400, v
    assert d["duracionZoom"] <= 2200  # 16/12: hasta 2,2 s si cambia 4 o más niveles de zoom


def test_nunca_salta_sin_animar_salvo_reducir_movimiento(d):
    for k in ("corto", "medio", "lejos"):
        assert d[k]["duracion"] >= 350 and d[k]["maxDuration"] is None and d[k]["curva"] == "function", (k, d[k])
    assert d["corto"]["f"] == "easeTo" and d["medio"]["f"] == "easeTo" and d["lejos"]["f"] == "flyTo"
    assert d["reducido"]["duracion"] == 0 and d["deGolpe"]["duracion"] == 0


def test_conserva_el_zoom_de_juego_y_vuelve_al_de_antes(d):
    assert d["corto"]["zoom"] == 19 and d["zoomDeJuego"] == 18.2
    assert d["zoomLejano"] == 17
    assert d["zoomPrevio"] == 18.5


def test_el_mapa_usa_centrar_en_ti_y_anota_el_zoom_siguiendote():
    m = MAPA.read_text(encoding="utf-8-sig")
    assert "centrarEnTi(mapa, [destino.lon, destino.lat], { zoomPrevio: vistaSiguiendoRef.current?.zoom, deGolpe })" in m
    assert "vistaSiguiendoRef.current = { zoom: mapa.getZoom() }" in m
    assert "duracion: duracionDeCamara(800), auto: true" in m
