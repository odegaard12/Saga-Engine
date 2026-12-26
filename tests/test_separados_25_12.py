# -*- coding: utf-8 -*-
"""25/12/2026 (iPhone): «si desamplías mucho, pone que yo estaba en otra casa, y +7, aunque estuviésemos separados» y «si giro o amplío desaparece la foto».
En tu «+N», sólo quien está a tu lado de verdad; los demás, en su icono, a un lado del tuyo y hacia donde están. Y la foto no depende de que se vea tu cuerpo.
Bancos en Node: tests/js/separados_25_12.cjs y tests/js/carteles_cerca_y_cota_16_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


def _node(guion):
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend/node_modules/typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests/js" / guion)], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_solo_va_contigo_quien_esta_a_tu_lado():
    d = _node("separados_25_12.cjs")
    assert d["conmigoDeLejos"] == 0, "gente a 2 km no va en tu «+N» a ningún zoom"
    assert d["mezcla"] == [["xy", True, False], ["abcd", False, True]]
    assert d["uno"] == [["grupo", True]], "uno solo a tu lado: «+1» en tu retrato, no un retrato debajo del tuyo"
    assert d["pisanMiRetrato"] == d["seTapan"] == d["perdidos"] == 0, d
    assert d["seDesvian"] == 0, "su icono, hacia donde están de verdad"
    assert d["saltoPx"] < 7, "al ampliar se acerca a su sitio sin saltos"


def test_la_foto_sigue_aunque_tu_cuerpo_no_se_vea():
    d = _node("carteles_cerca_y_cota_16_12.cjs")
    assert d["sinTuCuerpo"] == {"mezcla": 1, "visibles": 1}
    assert d["saliendo3D"] == {"mezcla": 0, "visibles": 0}


def test_el_mapa_dibuja_aparte_a_los_que_no_van_contigo():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "aUnLadoRef.current(base.aparte) ?? fuente.dibujo(base.clave, ahora)" in m


def test_los_grupos_de_nodos_van_en_el_trazado_y_no_se_pisan():
    d = _node("sitio_grupos_25_12.cjs")
    assert d["casos"] > 100 and d["fuera"] == 0, d
    assert d["pisados"] == 0, d


def test_del_numero_a_los_cuerpos_sin_retratos_en_medio():
    """«Pasa de verse +2 a medio segundo por la imagen 2D de los jugadores y de repente pasa a 3D». Banco: harness/mapa-jugador/asoma_2d.py (CPU=2): 2,5 s -> 0."""
    d = _node("separados_25_12.cjs")["numeroACuerpos"]
    assert d == {"aMedias": False, "todos": True, "tope": True, "sinNumero": True}
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "avataresRef.current?.cuerposEnCamino() ? TOPE_CON_CUERPOS_MS : TOPE_DEL_GRUPO_MS" in m
    import re
    lod = (RAIZ / "frontend/src/player/avatares3d/mixamo/lodAvatares.ts").read_text(encoding="utf-8-sig")
    capa = int(re.search(r"ESPERA_CON_GRUPO_MS = (\d+)", lod)[1])
    assert int(re.search(r"TOPE_CON_CUERPOS_MS = (\d+)", m)[1]) > capa + 1000, "el mapa aguanta el número algo más de lo que tarda la capa en rendirse"


def test_la_gente_de_un_nodo_va_debajo_y_no_tapa_su_numero():
    """La píldora «6» iba centrada en el nodo, encima de su número. Fijo en píxeles de pantalla: no salta al ampliar. Banco: esc=seis&campo=1."""
    estilo = (RAIZ / "frontend/src/player/components/mapa/estilo.ts").read_text(encoding="utf-8-sig")
    assert "['case', ['has', 'alPie'], ['literal', [0, DESPLAZAMIENTO_PIES_PX + BAJO_EL_NODO_PX]], ['literal', [0, DESPLAZAMIENTO_PIES_PX]]]" in estilo
    mapa = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "...(grupo && el.enNodo && !el.contigo && !el.aparte ? { alPie: true } : {})," in mapa
