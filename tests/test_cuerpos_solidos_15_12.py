# -*- coding: utf-8 -*-
"""15/12/2026 (el dueño, viendo dos cuerpos fundidos a z19: «un jugador no puede estar dentro de otro; deben ser sólidos; pueden estar
muy juntitos, pegados, pero no solaparse»). Los cuerpos se dibujan mucho mayores que una persona (a z19, ~7 veces): 1,5 m en el suelo
los metía uno en otro. Ahora la distancia mínima es la de su huella a la escala de ahora (`separacionEntreCuerposM`: 2 x 0,5 m del
modelo, medido 0,32-0,42 m con los GLB reales, más 0,2 m de aire) y `separarCuerpos` la cumple para todos los pares.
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


def test_nadie_dentro_de_otro(d):
    assert d["dosMedioMetro"] >= round(d["sep19"], 3) - 0.001, "dos a 0,5 m reales quedan a la huella de sus cuerpos"
    assert d["mismoPunto"] >= 6.999 and d["quinceEnDosMetros"] >= 6.999
    assert d["lejosNoSeMueven"] == {"este": 0, "norte": 0}


def test_la_huella_es_la_del_modelo(d):
    assert d["radio"] >= 0.42 and d["aire"] == 0.2


def test_el_mapa_y_la_fuente_lo_usan():
    m = (SRC / "components/MapSurfaceGL.tsx").read_text(encoding="utf-8-sig")
    assert m.count("enTresDRef.current.has(CLAVE_YO))") >= 3, "con tu cuerpo dibujado, la separación de los cuerpos"
    f = (SRC / "posicion/fuentePosicion.ts").read_text(encoding="utf-8-sig")
    assert "if (sc) o = { este: sc.este / t, norte: sc.norte / t, abanico: o.abanico }" in f
    # y los cuerpos se tapan por profundidad (opacos, escriben profundidad; el objetivo de la capa tiene búfer de profundidad)
    assert "m.depthWrite = true" in (SRC / "avatares3d/mixamo/motor/stage.ts").read_text(encoding="utf-8-sig")
    assert "depthBuffer: true" in (SRC / "components/nodosTresD.ts").read_text(encoding="utf-8-sig")
