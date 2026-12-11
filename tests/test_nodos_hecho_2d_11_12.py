# -*- coding: utf-8 -*-
"""11/12/2026 (el organizador: «los nodos completados en 2D, que el tamaño sea igual que el siguiente nodo»). El «siguiente» al que vas es el
nodo en juego (`actual`, disco de 13,5 px a tamaño 1): el hecho (y el dorado de la celebración, que es el mismo disco un rato) miden lo
mismo. Antes el hecho medía 11 (el del `siguiente` de la lista, que es el de después). Su chapa verde y el obstáculo del reparto siguen
cabiendo: `alcanceDeFicha` <= `radioDeMonedaPx`."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player" / "components"

@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "nodos_hecho_2d_11_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_completado_mide_lo_que_el_nodo_en_juego(d):
    assert d["hecho"]["radio"] == d["actual"]["radio"] == d["oro"]["radio"] == 13.5, d
    assert d["hecho"]["radio"] > d["siguiente"]["radio"] > d["pendiente"]["radio"], d


def test_el_disco_mas_grande_sigue_cabiendo_en_el_obstaculo_del_reparto(d):
    for est in ("hecho", "oro", "actual", "siguiente", "pendiente"):
        assert d[est]["alcance"] <= d[est]["obstaculo"], (est, d[est])


def test_la_ficha_hecha_se_hornea_con_el_radio_de_la_ficha():
    i = (SRC / "mapa" / "iconos.ts").read_text(encoding="utf-8-sig")
    assert "const r = radioDeFicha(estado)" in i
    f = (SRC / "mapa" / "fichaDeNodo.ts").read_text(encoding="utf-8-sig")
    assert "estado === 'actual' || estado === 'hecho' || estado === 'oro' ? 13.5 : estado === 'siguiente' ? 11 : 9" in f
