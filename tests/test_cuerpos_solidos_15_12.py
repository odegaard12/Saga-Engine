# -*- coding: utf-8 -*-
"""15/12/2026 (el dueño, viendo dos cuerpos fundidos a z19: «un jugador no puede estar dentro de otro; deben ser sólidos; pueden estar
muy juntitos, pegados, pero no solaparse»). Los cuerpos se dibujan mucho mayores que una persona (a z19, ~7 veces): 1,5 m en el suelo
los metía uno en otro. Ahora la distancia mínima es la de su huella a la escala de ahora (`separacionEntreCuerposM`: 2 x 0,5 m del
modelo, medido 0,32-0,42 m con los GLB reales, más 0,2 m de aire) y `separarPorFranjas` la cumple para todos los pares conservando el
orden norte-sur y este-oeste (15/12 noche: «si uno está más adelante que yo, tiene que verse más adelante»).
Banco en Node: tests/js/cuerpos_solidos_15_12.cjs."""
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "cuerpos_solidos_15_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_nadie_dentro_de_otro_y_el_orden_real(d):
    assert d["dosMedioMetro"]["minimo"] >= round(d["sep19"], 3) - 0.001, "dos a 0,5 m reales quedan a la huella de sus cuerpos"
    for k in ("mismoPunto", "quinceEnDosMetros", "fila", "conFoto"):
        assert d[k]["minimo"] >= 6.999 and d[k]["cruces"] == 0, (k, d[k])
    assert d["conFoto"]["fueraDeObstaculos"] >= 0, "nadie dentro de la huella de la foto"
    assert d["lejosNoSeMueven"] == {"este": 0, "norte": 0}
    assert abs(d["unoAlNorte"]["este"]) < 1e-6 and abs(d["unoAlNorte"]["norte"] - 5) < 1e-6, "sale de ti hacia donde está, lo justo: 7 - 2"


def test_la_huella_es_la_del_modelo(d):
    assert d["radio"] >= 0.42 and d["aire"] == 0.2


def test_el_mapa_y_la_fuente_lo_usan():
    m = (SRC / "components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert m.count("tresDRef.current, gruposCartelesRef.current)") >= 3, "con la vista de cuerpos (el modo, no tu cuerpo), la separación de los cuerpos"
    f = (SRC / "posicion/fuentePosicion.ts").read_text(encoding="utf-8-sig")
    # 21/12: y discos sólidos también para ti («mi personaje se pone encima de la foto»)
    assert "fuente.obstaculosFijos = cuerpos ? [...peanas(Math.max(ZOOM_MINIMO_CUERPOS, zoom)), ...carteles3D(Math.max(ZOOM_MINIMO_CUERPOS, zoom))] : miniaturas2D()" in m, "los carteles, obstáculos fijos"
    assert "huellasDeCarteles(carteles, z, latSep).map((h) => ({ ...h, disco: true as const }))" in m
    assert "fuente.inflar = true" in m and "separarPorFranjas(" in f and "inflarGrupos" not in f and "separarCuerpos" not in f
    # y los cuerpos se tapan por profundidad (opacos, escriben profundidad; el objetivo de la capa tiene búfer de profundidad)
    assert "m.depthWrite = true" in (SRC / "avatares3d/mixamo/motor/stage.ts").read_text(encoding="utf-8-sig")
    assert "depthBuffer: true" in (SRC / "components/nodosTresD.ts").read_text(encoding="utf-8-sig")
