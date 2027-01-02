# -*- coding: utf-8 -*-
"""19/12/2026: batería de PROPIEDADES del reparto de jugadores (tests/js/propiedades_reparto_19_12.cjs): 2000 escenas aleatorias deterministas
(1-15 jugadores, fila/juntos/dispersos, 0-3 nodos con peana, 2D y 3D, z16-20,5, giros) con la `ponerSeparacion` real del mapa. Cuatro trozos en
paralelo (<60 s). Lo que ya es exacto se exige a 0; lo conocido (orden y solapes cuando una peana empuja; saltos de zoom) tiene TECHO: si sube,
algo se ha roto; si baja, bájalo aquí."""
import json
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
JS = RAIZ / "tests" / "js" / "propiedades_reparto_19_12.cjs"
TROZOS, POR_TROZO = 4, 500
# techos sobre 2000 escenas (19/12, peanas como obstáculo en el propio reparto: antes solape 34, peana 5, orden 933, ordenRumbo 642, saltoZoom 196)
# 20/12: la peana ocupa lo que se ve de ella en el suelo (x1,55): empuja un poco más (ordenRumbo 426, saltoZoom 101 de 2000 escenas).
# 21/12: el cuerpo mengua como el nodo al desampliar (mayor en metros bajo z17,5): ordenRumbo 434.
# 21/12 (2): separación de referencia a z17,5 con cuerpos; saltoZoom 109 (tu salida de la peana, que bajo z17,5 crece con el cuerpo).
# 22/12: junto a un nodo cada uno queda más cerca de su sitio (1,47 -> 1,29 separaciones de media) y por su lado real; a cambio cede el orden por ejes:
# "orden" cuenta ahí las inversiones que se ven (>4 m reales y >1 m dibujadas; antes >0,5 m y >1 cm, y daba 0-2), ordenRumbo 436 -> 470 y saltoZoom 110 -> 118
# (su umbral baja con lo apartado que está cada uno; lo que se mueve la gente de media al hacer zoom baja un 13 %). Sin nodos, el orden sigue exacto.
# 30/12: más sitio entre cuerpos (0,38 -> 0,48 m a cada lado): ordenRumbo 470 -> 475; bajan solape (2 -> 1) y saltoZoom (118 -> 116).
# 30/12 (2): tú no cedes tu sitio por la gente (orden 34 -> 92 y ordenRumbo 475 -> 537, en corros apretados junto a un nodo) y los cambios de reparto se
# recorren: saltoZoom, medido en el mismo mapa como en el móvil, 116 -> 61.
# 02/01: un solo reparto para todos los zooms (saltoZoom 61 -> 0) y quien queda a menos de la separación de alguien que se movió entra siempre en el reparto
# (los 3 solapes que quedan, junto a dos peanas, son de menos de 5 cm); ordenRumbo 537 -> 590: de cerca los cuerpos ya no encogen en el suelo.
TECHO = {"solape": 3, "orden": 80, "ordenRumbo": 600}
CERO = ["modo", "ladoLado", "saltoPitch", "giro", "saltoZoom", "peana"]


@pytest.fixture(scope="module")
def r():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    import os
    procs = [subprocess.Popen([node, str(JS)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", cwd=str(RAIZ),
                              env={**os.environ, "N": str(POR_TROZO), "TROZO": str(t)}) for t in range(TROZOS)]
    tot, sin_nodos, peores = Counter(), Counter(), {}
    for p in procs:
        out, err = p.communicate(timeout=170)
        assert p.returncode == 0, err[-2000:]
        d = json.loads(out)
        tot.update(d["cuentas"])
        sin_nodos.update(d["sinNodos"])
        for k, v in d["peores"].items():
            peores.setdefault(k, []).extend(v)
    return tot, sin_nodos, {k: sorted(v, key=lambda c: c["n"])[:5] for k, v in peores.items()}


@pytest.mark.parametrize("k", CERO)
def test_invariantes_exactas(r, k):
    tot, _, peores = r
    assert tot[k] == 0, peores[k][:2]


@pytest.mark.parametrize("k,techo", sorted(TECHO.items()))
def test_techos_conocidos(r, k, techo):
    tot, _, peores = r
    assert tot[k] <= techo, (tot[k], peores[k][:2])


def test_sin_peanas_el_orden_es_exacto(r):
    # sin nodos nadie empuja: el orden norte-sur y este-oeste es exacto y apenas hay solapes ni saltos
    _, sn, peores = r
    assert sn["orden"] == 0 and sn["peana"] == 0, peores["orden"][:2]
    assert sn["solape"] == 0 and sn["saltoZoom"] == 0, (sn["solape"], sn["saltoZoom"])
