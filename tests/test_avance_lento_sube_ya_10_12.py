# -*- coding: utf-8 -*-
"""10/12/2026: un nodo guardado en el móvil porque el servidor iba LENTO (con cobertura) subía la cola hasta 30 s después,
con el aviso «se enviará solo cuando haya cobertura». Ahora pide subir ya; sin cobertura de verdad no lo pide (no hay a dónde).

Lógica TS del móvil en tests/js/avance_lento_sube_ya_10_12.cjs.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from test_mesa_de_trabajo_07_12 import _partida, cliente  # noqa: F401  (fixture)

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "avance_lento_sube_ya_10_12.cjs"


def _node(fichero, modo):
    node = shutil.which("node")
    if not node:
        pytest.skip("node no instalado")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    p = subprocess.run([node, str(ARNES), str(fichero), modo], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    return json.loads(p.stdout)


def test_nodo_guardado_por_servidor_lento_sube_la_cola_ya(cliente, tmp_path):  # noqa: F811
    _, fichero = _partida(cliente, tmp_path)
    r = _node(fichero, "lenta")
    assert r["ok"] is True
    assert r["subidas"] == 1, r


def test_nodo_guardado_sin_cobertura_no_pide_subir(cliente, tmp_path):  # noqa: F811
    _, fichero = _partida(cliente, tmp_path)
    r = _node(fichero, "sin_red")
    assert r["ok"] is True
    assert r["subidas"] == 0, r


def test_nodo_aceptado_pasa_al_siguiente_sin_esperar_la_partida(cliente, tmp_path):  # noqa: F811
    """02/01/2027: con el nodo aceptado, la pantalla seguía en él («Abrir nodo») hasta que volvía la partida entera, y con la
    app cerrada ahí y sin red había que repetirlo."""
    _, fichero = _partida(cliente, tmp_path)
    r = _node(fichero, "aceptado")
    assert r["ok"] is True and r["subidas"] == 0, r
    assert len(r["pintadas"]) == 1, r
    assert r["pintadas"][0]["nivel"] == r["antes"] + 1 and r["pintadas"][0]["nodo"] == r["esperado"], r
    assert r["pintadas"][0]["ms"] >= 10_000, r
    assert r["guardado"] == r["antes"] + 1, "y queda guardado en el móvil"
