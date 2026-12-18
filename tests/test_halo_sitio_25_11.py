# -*- coding: utf-8 -*-
"""25/11/2026 (el organizador, al ver la hoja 7).

1) «El halo es del siguiente nodo y no se distingue cuál es»: los otros nodos que caen dentro del halo del nodo en juego se
   ven atenuados (`cerca`, `OPACIDAD_NODO_CERCANO`), así el halo y su nodo se leen juntos.
2) «Que se ubiquen más acordes a sus ubicaciones»: dentro del halo dos jugadores se separan sólo lo que pisan sus huellas
   (no la separación general, mayor), así cada uno queda más cerca de su rumbo real.
3) «¿Cuántos caben?»: la capacidad cómoda del anillo (sin pisarse) a z16/z17,5/z19, con el radio de la ruta (50 m) y el
   de por defecto (30 m), y con los dibujos al 80 %.
4) Entrar y salir andando del halo no da saltos.
Lógica en Node (tests/js/halo_sitio_25_11.cjs). Hoja: scratchpad moneda-2d, hoja-8-*.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "halo_sitio_25_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=300, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_cada_uno_cerca_de_su_rumbo_real(d):
    r = d["rumbo"]
    # Con el radio de la ruta (50 m) a z17,5 en 3D, 7 jugadores. 27/11: sin pisarse nunca (antes se tocaban un poco), el
    # rumbo se desvía algo más: menos de 12° de media.
    # 17/12 (cuerpos x1,3, el mismo halo y la misma peana): su aro ocupa más del anillo y el rumbo se desvía algo más (19° de media, antes 12°).
    assert r["R50_z17.5_3D_n7"]["medio"] < 19 and r["R50_z17.5_3D_n7"]["max"] < 85, r["R50_z17.5_3D_n7"]
    # De cerca (z19), con 15. 27/11 (noche): con mucha gente se reparten por todo el halo (no sólo lo justo para no pisarse),
    # así que el rumbo se desvía algo más: menos de 8° de media.
    assert r["R50_z19_3D_n15"]["medio"] < 8 and r["R50_z19_2D_n15"]["medio"] < 8, r
    # Con 7 no se pisa nadie a ningún zoom.
    assert all(v["solapes"] <= 1 for k, v in r.items() if k.endswith("_n7")), r


def test_cuantos_caben_comodos(d):
    c = d["capacidad"]
    assert c["R50_z17.5_3D"]["caben"] >= 6 and c["R50_z19_3D"]["caben"] >= 30, c
    # Al 80 % caben más a la distancia de juego.
    assert c["R50_z17.5_3D"]["caben80"] > c["R50_z17.5_3D"]["caben"], c


def test_entrar_y_salir_andando_sin_saltos(d):
    p = d["paseo"]
    assert p["3D"]["peorPasoPx"] <= 12 and p["2D"]["peorPasoPx"] <= 12, p


def test_los_nodos_dentro_del_halo_se_atenuan():
    m = (SRC / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert "cerca: indice !== currentLevel && dentroDelHaloDelActual(nodo)," in m
    assert "const visto: maplibregl.ExpressionSpecification = ['case', ['to-boolean', ['get', 'cerca']], OPACIDAD_NODO_CERCANO, 1]" in m
    f = (SRC / "posicion" / "fuentePosicion.ts").read_text(encoding="utf-8-sig")
    # 27/11 (noche): los de dentro los coloca `repartirPorElHalo` y la separación general ya no los mueve.
    assert "if (a.fijo && b.fijo) continue" in f
