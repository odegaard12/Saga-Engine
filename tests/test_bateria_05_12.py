# -*- coding: utf-8 -*-
"""05/12 (batería, medido con sim/playwright-bench/scenarios/bateria.mjs): escrituras a disco por render o por lectura del
GPS, el registro de ruta que nadie leía, el vigilante del mapa en el bolsillo y el cierre del lector QR sin lector."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
SRC = RAIZ / "frontend" / "src"
NODE = shutil.which("node")


def leer(*ruta):
    return SRC.joinpath(*ruta).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def datos():
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "bateria_05_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_jugador_recordado_se_escribe_una_vez_por_nombre(datos):
    r = datos["recordado"]
    # Ana x5 → una; Bea → otra; olvidar borra y ya no se vuelve a escribir.
    assert r["escrituras"] == ["saga_remembered_player", "saga_remembered_player", "-saga_remembered_player"], r
    assert r["queda"] is None


def test_gps_listo_una_vez_y_la_posicion_cada_15_s(datos):
    g = datos["gps"]
    assert g["escrituras"].count("saga:gps-ready:Ana") == 1, g
    assert g["escrituras"].count("saga:gps-last-position:Ana") == 2, g  # la primera y la de los 16 s, no la de los 5 s
    assert g["listo"] is True and g["ultima"] == 1.2 and g["rastroBorrado"] is True, g


def test_el_registro_de_ruta_sin_lector_ya_no_existe():
    assert not (SRC / "player" / "store" / "useGpsTracker.ts").exists()
    assert "useGpsTracker" not in leer("player", "PlayerApp.tsx")


def test_sondeos_que_se_paran_en_el_bolsillo():
    app = leer("player", "PlayerApp.tsx")
    assert "cadaMientrasVisible(bump, 15_000)" in app and "window.setInterval(bump" not in app
    mapa = leer("player", "components", "MapSurfaceGL.tsx")
    assert "cadaMientrasVisible(vigilar, 3000)" in mapa and "window.setTimeout(vigilar" not in mapa


def test_el_aro_propio_no_se_recoloca_si_no_te_mueves():
    mapa = leer("player", "components", "MapSurfaceGL.tsx")
    assert "if (ya.lng !== sitio.lon || ya.lat !== sitio.lat) p.marcador.setLngLat([sitio.lon, sitio.lat])" in mapa


def test_cerrar_el_lector_qr_sin_lector_abierto_no_repone_la_pantalla():
    t = leer("player", "components", "QuickProofPanel.tsx")
    assert "if (document.body.classList.contains('saga-qr-scanner-open')) cerrarEscaner()" in t
