# -*- coding: utf-8 -*-
"""16/12/2026 (el dueño: «cuando lleguemos a un nodo estemos en el HALO, pero NO en la peana; cada jugador conforme a donde apunta su teléfono»):
la peana es sólida para TODOS, tú incluido. Banco en Node (la `ponerSeparacion` real del mapa): tests/js/relaciones_en_el_nodo_16_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
ZOOMS = ["16.5", "17.5", "19"]


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "relaciones_en_el_nodo_16_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=180, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


@pytest.mark.parametrize("escena", ["lado3", "delante3", "detras3", "norte_sur", "nodo_en_medio", "yo_en_el_centro", "yo_a_1m", "yo_a_3m", "aro_lado3", "aro_delante3", "aro_detras3", "aro_norte_sur"])
@pytest.mark.parametrize("z", ZOOMS)
def test_nadie_pisa_la_peana_tu_tampoco_ni_se_pisan(d, escena, z):
    c = d[f"{escena}_z{z}"]
    assert c["yoAlCentro"] > 0, c      # tú, fuera del disco de la peana aunque estés a 0, 1 o 3 m del centro
    assert c["pisaPeana"] > 0, c       # y nadie, de los demás
    assert c["minPar"] >= 0.4 * c["sep"] * (0.43 if z == "19" else 1), c   # ni se pisan entre sí (a la separación de ese zoom)


@pytest.mark.parametrize("escena", ["lado3", "norte_sur"])
@pytest.mark.parametrize("z", ZOOMS)
def test_amigos_a_tu_lado_y_uno_al_norte_conservan_su_direccion(d, escena, z):
    c = d[f"{escena}_z{z}"]
    assert c["peorAngulo"] <= 25, c     # el ángulo dibujado-vs-real de cada uno respecto a ti
    assert c["ordenMal"] == 0, c        # norte/este como en la realidad


# Con tres cuerpos de ~una peana de ancho (z16,5-17,5) delante o detrás de ti, o con el nodo en medio, abanicar es lo mínimo (p. ej. a z17,5, ±17 m de
# separación a 20 m: ~40°): el tope de cada escena es el óptimo geométrico, no el ideal de 25°. En el aro (peana fuera de en medio) manda la realidad.
# 30/12: tú no cedes tu sitio; tres amigos entre la peana y tú no caben sin abrirse hasta 70° (antes 45, moviéndote a ti).
TOPE_ANGULO = {"aro_lado3": 10, "aro_delante3": 45, "aro_detras3": 70, "aro_norte_sur": 50, "delante3": 60, "detras3": 60, "nodo_en_medio": 50}


@pytest.mark.parametrize("escena", sorted(TOPE_ANGULO))
@pytest.mark.parametrize("z", ZOOMS)
def test_angulo_dibujado_vs_real_acotado(d, escena, z):
    c = d[f"{escena}_z{z}"]
    assert c["peorAngulo"] <= TOPE_ANGULO[escena], c
    if escena.startswith("aro_"):
        assert c["ordenMal"] == 0, c


@pytest.mark.parametrize("escena", ["lado3", "norte_sur", "yo_en_el_centro", "yo_a_1m", "yo_a_3m", "nodo_en_medio"])
@pytest.mark.parametrize("z", ["17", "18", "19.5"])
def test_en_2d_la_moneda_tambien_es_solida_para_todos(d, escena, z):
    c = d[f"2d_{escena}_z{z}"]
    hasta = 5.5 if z == "17" else 0  # recién aparecidas las personas (retratos de 36 px) entran en la franja del icono del tipo (12 px), no en la moneda
    assert c["yoAlCentro"] >= -hasta and c["pisaPeana"] >= -hasta, c   # el centro del retrato, fuera de `radioDeMonedaM` (a lo más justo en su borde)
    if escena in ("lado3", "norte_sur"):
        assert c["peorAngulo"] <= 25 and c["ordenMal"] == 0, c


def test_tu_salida_de_la_peana_es_continua(d):
    assert d["continuidad"]["saltoPorMetro"] <= 2     # andando 0,1 m, tu dibujo se mueve a lo más 2x
    assert d["continuidad"]["saltoPorZoom"] <= 40     # y con el zoom (la peana crece en metros), sin saltos


def test_el_mapa_te_saca_de_la_peana_y_la_camara_sigue_tu_real():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "TU_SOBRE_LA_MONEDA: 'al-lado' | 'encima' | 'translucido' = 'al-lado'" in m
    assert "la cámara te sigue en tu posición REAL" in m
    f = (RAIZ / "frontend/src/player/posicion/fuentePosicion.ts").read_text(encoding="utf-8")
    assert "const yoPorFranjas = this.inflar && this.obstaculosFijos.some((o) => o.disco)" in f
    assert "salida.set(CLAVE_ESCALA_YO" in f
