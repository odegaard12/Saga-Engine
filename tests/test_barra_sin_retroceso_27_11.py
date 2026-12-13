# -*- coding: utf-8 -*-
"""27/11 (organizador): la barra de carga NUNCA va hacia atrás.

Medido con Slow 3G: al recargar a mitad de la descarga bajaba del 30 al 16 %. La app y la misión, ya guardadas, salían
de la cuenta («lo que ya está al día no estira la barra»). Ahora cuentan como hechas; además la barra recuerda lo último
que enseñó en esta pestaña (sessionStorage) y, mientras se comprueba, se queda ahí en vez de volver a la barra sin
número. Con la cifra parada un rato (tandas lentas del mapa), la barra late despacio sin que la cifra baje.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
PANTALLA = RAIZ / "frontend" / "src" / "player" / "components" / "PantallaDeCarga.tsx"


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin dependencias del frontend")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "barra_sin_retroceso_27_11.cjs")], capture_output=True,
                       text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_recargar_a_mitad_no_baja_la_barra(r):
    assert r["antes"] == 48
    assert r["despues"] >= r["antes"]


def test_la_primera_carga_sigue_igual(r):
    assert r["primeraVez"] == 10


def test_lo_visible_nunca_baja_ni_vuelve_a_sin_numero(r):
    assert r["visible"] == [None, 30, 30, 42]


def _sin_comentarios(t: str) -> str:
    t = re.sub(r"/\*.*?\*/", "", t, flags=re.DOTALL)
    return re.sub(r"(?m)^\s*//.*$", "", t)


def test_la_pantalla_recuerda_lo_ensenado_y_late_si_se_para():
    t = _sin_comentarios(PANTALLA.read_text(encoding="utf-8"))
    assert "porcentajeVisible(calculado, maximo)" in t
    # 11/12: ya no hay bienvenida con su cifra; el suelo es sólo el guardado de esta sesión.
    assert "continuar ? ultimoPctMostrado : modo === 'entrada' ? sueloGuardado() : 0" in t
    assert "datosDeBienvenida().pct" not in t
    assert "if (modo === 'entrada') guardarSuelo(pct ?? real)" in t  # 13/12: lo que SE VIO, no lo real (si no, la cifra salta al recargar)
    assert "if (pct >= 100) window.sessionStorage.removeItem(CLAVE_SUELO)" in t
    assert "animation: mapaEnCurso || parada" in t


def test_el_suelo_guardado_caduca_y_la_apertura_siguiente_sale_de_cero():
    # 12/12 («al abrir la app la barra arranca ya en 97»): el suelo de una carga cortada no pasa a la apertura siguiente.
    t = _sin_comentarios(PANTALLA.read_text(encoding="utf-8"))
    assert "const SUELO_VALE_MS = 30_000" in t
    assert "`${pct}:${Date.now()}`" in t
    assert "Date.now() - cuando < SUELO_VALE_MS" in t
