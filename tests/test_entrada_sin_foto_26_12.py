"""Quien no tiene foto pregunta por ella UNA vez, no en cada avance de la barra de carga (26/12: ~30 `/api/config` de golpe)."""

import re
from pathlib import Path

CARGA = Path("frontend/src/player/components/PantallaDeCarga.tsx").read_text(encoding="utf-8")


def test_mirar_la_foto_es_una_funcion_estable():
    # `OpcionesDeEntrada` vuelve a pedir la configuración cada vez que esta función cambia de identidad.
    assert re.search(r"const mirarFoto = useCallback\(.*, \[\]\)", CARGA)
    assert "alCambiarFoto={mirarFoto}" in CARGA
