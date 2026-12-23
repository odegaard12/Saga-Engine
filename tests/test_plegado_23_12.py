# -*- coding: utf-8 -*-
"""23/12/2026 (iPhone): «desamplío y van todos en grupo moviéndose hasta que de repente pasan a la vista de +7» y «en el nodo se ve un +6 grandísimo; voy
ampliando y se dividen en 4 y 2». El corro se recoge con el dedo hacia el icono que lo va a juntar, y la gente de un nodo es un grupo, en su nodo.
Banco en Node: tests/js/plegado_23_12.cjs. Lámina: sim/playwright-bench/harness/mapa-jugador (escenas `siembra7` y `seis`)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend/node_modules/typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests/js/plegado_23_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_gente_de_un_nodo_es_un_grupo_en_su_nodo(d):
    assert d["pasos"] == ["6", "4+2"], "de lejos a cerca, un solo paso y sin volver a juntarse"
    assert d["sueltos"] == 0, "nadie amontonado encima de los números"
    assert d["fueraDelNodoM"] < 0.01, "el icono, en un nodo; nunca en medio de los dos"


def test_quien_esta_contigo_va_en_tu_retrato(d):
    assert sorted(d["contigo"]) == [["grupo", 2, True], ["jugador", 1, False]], d["contigo"]
    assert d["sitioContigoM"] < 0.01


def test_el_corro_se_recoge_con_el_zoom_sin_que_nadie_se_meta_en_otro(d):
    r = d["recogida"]
    assert r["z18"] == r["z17"] == 1 and r["umbral"] == r["minima"] and 0.4 <= r["minima"] <= 0.7, r
    assert r["salto"] < 0.02, "continuo"
    assert all(abs(p - 0.6) < 1e-6 for p in d["proporcion"]), "sitios y cuerpos, en la misma proporción"
    assert d["yoMovidoM"] < 1e-6, "tú no te mueves"


def test_los_cuerpos_encogen_lo_mismo_que_sus_distancias():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "fuente.recogida = cuerpos ? recogidaAlAgrupar(zoom) : 1" in m
    assert m.count("* fuente.recogida })") == 3, "tú, los demás y los que van dentro de un grupo"


def test_el_cruce_se_dibuja_a_30_por_segundo():
    """Con el ritmo de lejos (un dibujo cada 250 ms) el recuento entraba en dos saltos (0, 0,62, 1) y había un instante sin cuerpos ni número."""
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "(cruzando ? INTERVALO_DEL_CRUCE_MS : intervaloDeDibujoMs(mapaRef.current.getZoom()))" in m
    assert "const cruzando = fundidoOtrosRef.current.activo(t) || salidasRef.current.activo(t) ||" in m
    s = (RAIZ / "frontend/src/player/avatares/movimientoSuave.ts").read_text(encoding="utf-8")
    assert "export const INTERVALO_DEL_CRUCE_MS = 33" in s
