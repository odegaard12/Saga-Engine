# -*- coding: utf-8 -*-
"""Auditoría 07/12/2026 de la cola y del registro del jugador, con la lógica TS EJECUTADA
(tests/js/auditoria_cola_registro_7_12.cjs contra el navegador de mentira).

Sin Node o sin frontend/node_modules, se salta.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "auditoria_cola_registro_7_12.cjs"


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    proceso = subprocess.run(
        [node, str(ARNES)], capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ)
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    errores = {k: v["__error"] for k, v in datos.items() if isinstance(v, dict) and "__error" in v}
    assert not errores, errores
    return datos


def test_si_el_disco_se_llena_al_confirmar_encolar_no_dice_que_guardo(js):
    c = js["cuotaAlConfirmar"]
    assert c["lanzo"] == "QuotaExceededError", "encolar tiene que fallar: el evento NO se guardó"
    assert c["pendientesTrasFallo"] == 0
    assert c["pendientesDespues"] == 1, "tras liberar espacio, la cola vuelve a funcionar"
