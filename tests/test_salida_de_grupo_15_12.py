# -*- coding: utf-8 -*-
"""15/12/2026 (el dueño: «la transición entre el icono con número y los jugadores sueltos no es fluida»): al abrirse un grupo cada jugador
sale del icono hacia SU sitio en 500 ms (y al formarse vuelve a él), a la vez que el fundido; sin saltos. Con «reducir movimiento», nada.
Banco en Node: tests/js/salida_de_grupo_15_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "salida_de_grupo_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_sale_del_icono_a_su_sitio(d):
    a = d["abre"]
    assert d["duracionMs"] == 500 and a["empiezaM"] == 0 and a["acabaM"] == 0
    # 11 m en 30 fotogramas: ningún fotograma mueve más de un 10 % del recorrido
    assert a["saltoMaxM"] <= 0.1 * a["recorridoM"], a
    assert d["activo"] == [True, True, False] and d["despues"] == 0


def test_vuelve_al_icono_al_alejar(d):
    c = d["cierra"]
    assert c["empiezaM"] == 0 and c["acabaM"] == 0 and c["saltoMaxM"] <= 0.1 * c["recorridoM"], c


def test_en_el_grupo_cada_uno_sigue_en_su_sitio(d):
    # 29/12 (el dueño: «tardan 10-15 segundos y aparecen todos de golpe»): el vuelo al icono no caducaba y cada compañero se quedaba para
    # siempre en el punto donde se formó el grupo: al ampliar caían fuera de la pantalla y nadie cargaba ni montaba su personaje.
    assert d["alFundirse"] == 0 and d["trasCerrar"] == 0, d


def test_sin_movimiento_si_se_pide(d):
    assert d["reducido"] == 0


def test_el_mapa_lo_usa():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    # 23/12: el icono del grupo en el que estás tú es tu retrato: de ahí salen y ahí van.
    assert "(c) => (c === contigoAntes && enMi ? enMi : (aUnLadoRef.current(basesOtrosRef.current.find((b) => b.clave === c)?.aparte) ?? fuente.dibujo(c, ahora)))," in m
    assert m.count("salidasRef.current.posicion(") == 4, "cuerpos (sueltos y de un grupo), retratos y los que se desvanecen"
