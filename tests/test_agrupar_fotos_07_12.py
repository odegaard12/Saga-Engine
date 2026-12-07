# -*- coding: utf-8 -*-
"""07/12: las fotos de campo de sitios a menos de ~100 m que de lejos se pisan salen como UN marcador «×N» (z < 13) y se
abren en sus pilas al acercar. Cálculo puro en mapa/agruparFotos.ts (simulación: tests/js/agrupar_fotos_07_12.cjs)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
COMP = RAIZ / "frontend" / "src" / "player" / "components"


@pytest.fixture(scope="module")
def datos():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "agrupar_fotos_07_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_una_foto_no_forma_grupo(datos):
    assert datos["una"] == [] and datos["vacio"] == []


def test_dos_sitios_a_90_m_se_juntan_y_a_110_no(datos):
    assert datos["constantes"] == {"suelta": 13, "abrir": 14, "metros": 100}
    assert datos["a90"] == [{"sitios": [0, 1], "fotos": 2}]
    assert datos["a110"] == []


def test_por_zoom_de_13_en_adelante_no_hay_grupos(datos):
    assert datos["z13"] == [] and datos["z17"] == []
    assert datos["z1299"] == [{"sitios": [0, 1], "fotos": 2}]


def test_25_fotos_en_7_sitios(datos):
    v = datos["v25"]
    # Tres grupos de dos sitios y uno suelto (el de 3 fotos a 150 m del primero).
    assert v["grupos"] == [
        {"sitios": [0, 1], "fotos": 9}, {"sitios": [3, 4], "fotos": 7}, {"sitios": [5, 6], "fotos": 6},
    ]
    assert v["totalFotos"] == 25 and v["enGrupos"] == 22
    c = datos["centro"]
    assert min(c["entreLat"]) <= c["lat"] <= max(c["entreLat"]) and min(c["entreLon"]) <= c["lon"] <= max(c["entreLon"])


def test_cableado_sin_repintados_y_con_reducir_movimiento():
    mapa = (COMP / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    estilo = (COMP / "mapa" / "estilo.ts").read_text(encoding="utf-8")
    # Los datos son fijos y la capa del grupo se quita por `maxzoom`: nada se escribe en el estilo al cruzar el zoom.
    assert "maxzoom: ZOOM_FOTOS_SUELTAS" in estilo
    assert "ZOOM_FOTOS_SUELTAS - 0.01" in mapa
    trozo = mapa[mapa.index("mapa.on('click', CAPA_FOTOS_GRUPO"): mapa.index("const sueltaDeLejos")]
    assert "duracionDeCamara(PASO_2D_3D_MS)" in trozo and "ZOOM_AL_ABRIR_GRUPO" in trozo
    assert "setPaintProperty" not in trozo and "setLayoutProperty" not in trozo
    # La miniatura es la ya guardada: el grupo no pide nada nuevo más que ella.
    assert "fotosPorIconoRef.current.get(`foto-${grupoDeFotos[1]}`)" in mapa
    assert "CAPA_FOTOS_GRUPO" in mapa[mapa.index("const CAPAS_SOLO_CON_DATOS"): mapa.index("function verSoloConDatos")]
