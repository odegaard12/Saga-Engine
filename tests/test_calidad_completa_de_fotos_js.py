# -*- coding: utf-8 -*-
"""La calidad completa de las fotos de campo baja sola, sólo con buena red y batería, y las cercanas primero."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")


@pytest.fixture(scope="module")
def datos():
    if not NODE:
        pytest.skip("sin node")
    p = subprocess.run([NODE, str(RAIZ / "tests" / "js" / "calidad_ligera_fotos.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_solo_baja_con_buena_red_cobertura_bateria_y_cola_vacia(datos):
    assert datos["buena"] is True
    assert datos["sinRed"] is False and datos["sinCobertura"] is False and datos["colaPendiente"] is False
    assert datos["bateriaBaja"] is False and datos["bateriaBajaCargando"] is True


def test_las_mas_cercanas_van_primero_y_sin_sitio_al_final(datos):
    assert datos["orden"] == ["cerca", "media", "lejos", "sinsitio"]
    assert datos["sinPosicion"] == ["a", "b"]


def test_la_pantalla_de_carga_baja_la_ligera_y_el_service_worker_guarda_la_previa():
    cache = (RAIZ / "frontend/src/player/offline/fieldProofCache.ts").read_text(encoding="utf-8")
    assert "sameOriginPath(proof.preview_url) || sameOriginPath(proof.image_url)" in cache
    sw = (RAIZ / "frontend/public/sw.js").read_text(encoding="utf-8")
    assert "(?:thumb|preview|image)$/.test(ruta)" in sw
