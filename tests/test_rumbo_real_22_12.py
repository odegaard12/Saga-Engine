# -*- coding: utf-8 -*-
"""22/12/2026 (el dueño: «lo más crítico ahora mismo es el posicionamiento de los jugadores y los nodos en el mapa»): junto a una foto o un nodo, cada
uno se dibuja cerca de su sitio y en su dirección real vista desde ti. Con el reparto de la 6.12.81 tu cuerpo quedaba a 1,5 separaciones de tu sitio
con una foto a 6 m (hasta 33 m a z18) y a los demás se les veía a 52° de media de su dirección. Banco: tests/js/rumbo_real_22_12.cjs."""
import json
import math
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "rumbo_real_22_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=170, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def media(d, caso, medida):
    v = [medida(x) for k, x in d.items() if f"/{caso}/" in k]
    return sum(v) / len(v)


# grados entre la dirección real y la dibujada; medido el 22/12 (entre paréntesis, la 6.12.81). Las dos a la vez: bajar sólo la primera ponía
# detrás de ti a quien tienes al lado (relaciones_en_el_nodo_16_12), y bajar sólo la segunda se llevaba el corro entero a un lado del mapa.
# desde tu sitio real en el mapa: foto 24 (16), foto al lado 24 (52), nodo 18 (18)
@pytest.mark.parametrize("caso,grados", [("solos", 2.5), ("foto", 26), ("fotoAlLado", 26), ("nodo", 21)])
def test_cada_uno_en_su_direccion_real(d, caso, grados):
    assert media(d, caso, lambda x: x["realMedio"]) <= grados


# desde tu cuerpo dibujado, que es como lo ves: foto 9 (14), foto al lado 8 (3), nodo 9 (7)
@pytest.mark.parametrize("caso,grados", [("foto", 10.5), ("fotoAlLado", 10), ("nodo", 11)])
def test_y_tambien_vista_desde_tu_cuerpo(d, caso, grados):
    assert media(d, caso, lambda x: x["tuerceMedio"]) <= grados


# en separaciones: foto 1,14 (1,13), foto al lado 0,74 (1,51), nodo 1,54 (1,54: es el radio de la peana)
@pytest.mark.parametrize("caso,sep", [("solos", 0), ("foto", 1.25), ("fotoAlLado", 0.9), ("nodo", 1.65)])
def test_tu_cuerpo_cerca_de_tu_sitio(d, caso, sep):
    assert media(d, caso, lambda x: math.hypot(*x["yo"]) / x["sep"]) <= sep


# 1,48 / 1,66 / 1,63 / 2,05 (1,48 / 1,97 / 2,07 / 2,26). 02/01: en separaciones más (1,74 solos), porque la separación es un tercio menor: en metros, menos
@pytest.mark.parametrize("caso,sep", [("solos", 1.8), ("foto", 1.95), ("fotoAlLado", 1.95), ("nodo", 2.3)])
def test_nadie_se_va_lejos_de_su_sitio(d, caso, sep):
    assert media(d, caso, lambda x: x["apartaMax"] / x["sep"]) <= sep


def test_nadie_encima_de_la_foto_ni_del_nodo(d):
    for k, x in d.items():
        assert x["encima"] is None or x["encima"] > 0, (k, x)
