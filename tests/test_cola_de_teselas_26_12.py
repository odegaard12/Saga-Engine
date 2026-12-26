"""Esperar turno para el origen de las teselas no caduca (26/12).

Con plazo en la cola, httpcore 1.0.9 deja conexiones «conectando» sin dueño: a las 16, el servidor no trae más mapa.
"""

import re
from pathlib import Path

import main
from backend.app.routers import public


def test_la_cola_no_caduca_y_la_peticion_si():
    plazo = public._plazo(main, 8.0)
    assert plazo.pool is None
    assert plazo.connect == plazo.read == plazo.write == 8.0


def test_todas_las_peticiones_al_origen_usan_ese_plazo():
    fuente = Path(public.__file__).read_text(encoding="utf-8")
    plazos = re.findall(r"\btimeout=([^,\n]+)", fuente)
    assert plazos and all(p.startswith("_plazo(main") for p in plazos), plazos
