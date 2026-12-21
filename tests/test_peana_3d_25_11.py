# -*- coding: utf-8 -*-
"""25/11/2026 (el organizador: «estás probando solo la vista 2D, ¿y en 3D?»).

En 3D el nodo se dibuja a tamaño de pantalla: a z17,5 su peana mide ~15 m de radio y un cuerpo ~30 m de alto, así que el disco
de 5 m dejaba a los demás de pie en la peana y delante del poste. Ahora el disco de cada poste es la peana que se ve más el aro
de un cuerpo (`radioDePeanaM`, sólo zoom y latitud: girar o inclinar no mueve a nadie). Tú no te mueves; y de pie en el nodo, tu
cuerpo ya no se come el toque del nodo. Lógica en Node (tests/js/peana_3d_25_11.cjs). Hoja: scratchpad moneda-2d, hoja-5.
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "peana_3d_25_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_nadie_mas_se_sube_a_la_peana_y_tu_no_te_mueves(d):
    # 11/12: los demás ya no se apartan de la peana en la separación (medía lo que el zoom quisiera y movía las fotos); tú, quieto.
    assert d["casos"] == 27 and d["yoMovido"] == 0, d


def test_el_radio_va_con_el_zoom_como_la_separacion(d):
    r = d["radios"]
    # 21/12: el cuerpo (y su aro) mengua como el nodo al desampliar: a z16 el radio crece de ~45 a ~61 m.
    assert 55 < r["16"] < 66 and 22 < r["17.5"] < 29 and 9 < r["19"] < 13, r


def test_el_camino_en_el_mapa():
    m = (SRC / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "fuente.peanaM = radioDePeanaM(mapa.getZoom(), lat ?? mapa.getCenter().lat, cuerpos ? 1 : 1 / AMPLIACION_CUERPO)" in m
    assert "if (clave === CLAVE_YO && debugRef.current.alNodo && tocaElNodoActual(evento.point)) return" in m
    f = (SRC / "posicion" / "fuentePosicion.ts").read_text(encoding="utf-8-sig")
    # 27/11: con mucha gente dentro del halo, la peana de los demás encoge con ellos (`peanaGente`).
    # 27/11: con halo, la peana del 3D es la peana sola más los pies (todos repartidos por el rosa).
    assert "separacionM: this.separacionM, separacionYoM: this.separacionYoM, peanaM: pTres, halo: haloTresGente, vista, vistaYo: vistaGente, vistaPar: this.parConCamara ? vistaGente : undefined })" in f
    assert "r: Math.max(R_DISCO_M, entrada.peanaM ?? 0, mon ? radioDeMonedaM(p, mon) : 0)" in f   # el halo sí cuenta la peana
