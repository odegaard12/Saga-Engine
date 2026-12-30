"""25/12: la calidad no baja por la cadencia de la pantalla y una bola sin contexto WebGL no se guarda vacía."""
import json
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def d():
    r = subprocess.run(["node", str(RAIZ / "tests/js/recupera_el_3d_25_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_la_cadencia_de_la_pantalla_no_es_lentitud(d):
    assert d["calidad"]["a30Hz"] == d["calidad"]["a60Hz"] == "media", "un iPhone ahorrando batería o un Android sobrado no bajan"
    assert d["calidad"]["lento"] == "baja", "el que de verdad tarda sí baja"
    assert d["calidad"]["antesA30Hz"] == "baja", "sin perdonar el tic de pantalla, bajaba: la prueba mide lo que dice"
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
    assert "esperaPedida > 0 ? esperaPedida + TIC_DE_PANTALLA_MS : dtMs" in capa


def test_una_bola_sin_contexto_no_se_guarda_y_la_siguiente_sale(d):
    assert d["bola"] == {"vacia": None, "buena": True, "renderizadores": 2}


def test_parado_tu_cuerpo_sigue_al_movil_sin_despertar_por_el_temblor(d):
    assert d["brujula"]["temblor"] == 0 and d["brujula"]["andando"] == 0
    assert 3 <= d["brujula"]["giro"] <= 8
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
    assert "escucharBrujula(() => opciones.pedirFotograma())" in capa


def test_nadie_se_queda_a_media_zancada_ni_un_gesto_fuera_de_pantalla_gasta():
    capa = (RAIZ / "frontend/src/player/avatares3d/mixamo/capaAvatares.ts").read_text(encoding="utf-8")
    assert "Math.max(v, av.v, av.vi) > 0.05" in capa and "!girando && !av.mirando && !e.dice && !andaAun" in capa
    assert "if (e.holder.visible && e.avatar && e.avatar.gest.length > 0) return true" in capa


def test_las_imagenes_del_paso_siguiente_se_preparan_en_cada_nodo():
    mapa = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8")
    assert "window.setTimeout(() => adelantarSiguientesRef.current(), 8000)" in mapa


def test_una_miniatura_que_falla_se_pide_otra_vez_al_volver_la_red(d):
    assert d["miniatura"] == {"pedidas": 2, "llegadas": 1, "esperando": 0}
