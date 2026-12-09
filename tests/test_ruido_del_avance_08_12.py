# -*- coding: utf-8 -*-
"""08/12/2026: un nodo superado sin cobertura sonaba y vibraba MENOS que con red (nada), y «Eco rítmico» sonaba dos veces.

- El avance sin red (tests/js/ruido_del_avance_08_12.cjs, la lógica TS del móvil) llama una vez a sounds.success y a
  haptics.success.
- Eco rítmico ya no suena por su cuenta al ganar: lo hace enviarCodigo, con red y sin ella.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from test_mesa_de_trabajo_07_12 import _partida, cliente  # noqa: F401  (fixture)

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "ruido_del_avance_08_12.cjs"


def _node(fichero):
    node = shutil.which("node")
    if not node:
        pytest.skip("node no instalado")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    p = subprocess.run([node, str(ARNES), str(fichero)], capture_output=True, text=True, encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    return json.loads(p.stdout)


def test_superar_un_nodo_sin_red_suena_y_vibra_una_vez(cliente, tmp_path):  # noqa: F811
    _, fichero = _partida(cliente, tmp_path)
    r = _node(fichero)
    assert r["ok"] is True
    assert r["sonidos"] == 1, r
    assert r["vibraciones"] == 1, r
    assert any("sin cobertura" in a.lower() for a in r["avisos"]), r


def test_eco_ritmico_no_repite_el_sonido_de_victoria():
    fuente = (RAIZ / "frontend/src/player/minigames/families/sequenceCode/EcoRitmicoRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "sounds.success" not in fuente
    # y la vibración de ronda no se suma a la del avance en la última
    assert "if (ronda < rondas) haptics.success()" in fuente
