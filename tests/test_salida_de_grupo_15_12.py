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


def test_sin_movimiento_si_se_pide(d):
    assert d["reducido"] == 0


def test_el_mapa_lo_usa():
    m = (RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "salidasRef.current.cambiar(elementosOtrosRef.current, elementos, (c) => fuente.dibujo(c, ahora), ahora, fuente.reducido)" in m
    assert m.count("salidasRef.current.posicion(base.clave") == 3, "cuerpos, retratos y los que se desvanecen"
