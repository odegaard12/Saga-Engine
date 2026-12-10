# -*- coding: utf-8 -*-
"""10/12/2026: recargar la página (pagehide) con un móvil lento superaba los 6 s y cobraba +30 s con reinicio del reto.
Una recarga que vuelve en menos de 25 s ya no cuenta; abrir la app de nuevo, o tardar más, sí.
Lógica en tests/js/recarga_no_cobra_salida_10_12.cjs.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


def test_recarga_rapida_no_cobra_salida():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "recarga_no_cobra_salida_10_12.cjs")], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    js = json.loads(r.stdout)
    assert js["recargaLentaReabreTarde"] is None
    assert js["recargaCorta"] is None
    assert js["recargaQueTardoMucho"] is not None  # tardar 25 s o más en volver sí cuenta
    assert js["abrirDeNuevo"] is not None  # volver a abrir la app: igual que antes
    assert js["sinIndicar"] is not None
