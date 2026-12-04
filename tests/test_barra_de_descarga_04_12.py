# -*- coding: utf-8 -*-
"""04/12 (incidente 6.12.23): la barra de la pantalla de carga cuenta por bytes recibidos (también dentro de cada lote), dice la
velocidad y el tiempo que queda, avisa si va lenta, y los lotes a la vez se ajustan al caudal real (de 2 a 6)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]


@pytest.mark.skipif(shutil.which("node") is None, reason="node no está disponible")
def test_la_barra_cuenta_por_bytes_y_los_lotes_se_ajustan_al_caudal():
    p = subprocess.run(
        [shutil.which("node"), str(RAIZ / "tests" / "js" / "descarga_04_12.cjs")],
        cwd=str(RAIZ), capture_output=True, text=True, encoding="utf-8", timeout=240,
    )
    assert p.returncode == 0, p.stderr[-2000:]
    r = json.loads(p.stdout.strip().splitlines()[-1])
    pu, ca = r["puras"], r["carga"]
    assert pu["bps"] == 250000 and pu["restante"] == 10000 and pu["restanteSinVelocidad"] is None
    assert pu["lenta"] == [False, False, True, False], "avisa tras 15 s de lentitud sostenida y se calla al recuperarse"
    assert pu["origenLimitado"]["subioYVolvio"] and pu["origenLimitado"]["final"] == 4 and pu["origenLimitado"]["max"] == 5, \
        "con el origen limitado, más lotes no ayudan: prueba uno más y vuelve"
    assert pu["caudalCrece"] == 6, "si el caudal crece con los lotes, sube hasta el máximo"
    # Un origen que da ~1 MB/s por lote (2 MB por lote): la cuenta se mueve DENTRO del lote.
    assert ca["primeraDoneFraccionaria"] and ca["avancesAntesDelPrimerLote"] >= 6
    assert ca["maxSinMoverse"] < 1000, "antes, la barra pasaba un lote entero sin moverse"
    assert ca["velocidadDicha"] and ca["restanteDicho"] and ca["sinAvisoDeLentaConBuenaRed"]
    assert ca["monotono"] and ca["bytesMonotonos"]
