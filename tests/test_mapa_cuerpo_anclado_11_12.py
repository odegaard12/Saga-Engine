# -*- coding: utf-8 -*-
"""11/12/2026 (el organizador, probando la 6.12.45 en el iPhone): «el jugador (mi foto) muy mal: si amplío está cerca mío, pero si desamplío
en 3D se aleja, hasta que se vuelve a ver la foto, con la vista muy aérea».

Causa medida en el banco (sim/playwright-bench/harness/mapa-jugador/ancla.py, relieve local de 60 m de desnivel, iPhone 14): el 10/12 se anclaron
tu FOTO (z < 16, siempre en tu posición: <= 1 px de `map.project`) y su altura, pero tu CUERPO 3D (z >= 16 con inclinación) seguía saliendo de la
peana del nodo (`FuentePosicion.retratoPropio` con `pesoCuerpo` = tu fundido de cuerpo): 46-68 px de tu posición real a z16-19,5, con la
peana midiendo píxeles fijos (en metros, más lejos cuanto más alejas). Sin cuerpo (zoom lejano) la foto volvía a estar en su sitio: por eso «se
vuelve a ver la foto». Ahora tu cuerpo sigue la misma regla que tu retrato: `TU_SOBRE_LA_MONEDA !== 'al-lado'` => peso 0 y sin apartado."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "cuerpo_anclado_11_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_con_peso_el_cuerpo_se_aparta_mas_cuanto_mas_alejas(d):
    # el síntoma: lo que ocurría con el peso del cuerpo
    cp = d["conPeso"]
    assert cp["16"]["cuerpoM"] > 3 and cp["16"]["cuerpoM"] > cp["20"]["cuerpoM"], cp
    # tu dibujo (retrato, aro, cámara) ya iba siempre en tu sitio
    assert all(v["dibujoM"] < 0.01 for v in cp.values()), cp


def test_sin_peso_tu_cuerpo_va_en_tu_posicion_a_cualquier_zoom(d):
    assert all(v["cuerpoM"] < 0.01 and v["dibujoM"] < 0.01 for v in d["sinPeso"].values()), d["sinPeso"]


def test_el_mapa_da_peso_cero_a_tu_cuerpo_y_lo_coloca_en_tu_sitio():
    m = (SRC / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    cuerpo = m.split("fuenteRef.current.pesoCuerpo ??= (id) => {")[1].split("\n  }\n")[0]
    assert "if (id === CLAVE_YO && TU_SOBRE_LA_MONEDA !== 'al-lado') return 0" in cuerpo
    assert "const cuerpo = (TU_SOBRE_LA_MONEDA === 'al-lado' ? fuente.retratoPropio(CLAVE_YO, ahora) : null) ?? gps" in m
    # y tu retrato, igual que antes
    assert "(TU_SOBRE_LA_MONEDA === 'al-lado' ? fuente.retratoPropio(CLAVE_YO, ahora) : null) ?? posYo" in m
