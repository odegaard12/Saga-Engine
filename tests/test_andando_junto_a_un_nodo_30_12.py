"""30/12: la gente anda junto a un nodo y nadie sale despedido (el reparto decide el sitio; a él se llega andando, no de un salto)."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]


def test_andar_junto_a_un_nodo_no_da_saltos():
    salida = subprocess.run(
        ["node", str(RAIZ / "tests" / "js" / "andando_junto_a_un_nodo_30_12.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=180, check=True,
    ).stdout
    casos = json.loads(salida)
    assert len(casos) == 6
    for c in casos:
        assert c["tuViaje"] < 0.01, c  # tú, parado, no te mueves pase quien pase (antes, hasta cuerpo y medio)
        assert c["prisa"] < 1.7, c  # cuerpos de ancho por segundo (antes, hasta 4,8)
        assert c["pisa"] < 0.15, c  # al cruzarse se rozan, no se atraviesan (antes, 0,68)
        assert c["peana"] < -0.2, c  # y nadie sube a la peana
