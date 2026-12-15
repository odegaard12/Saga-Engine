# -*- coding: utf-8 -*-
"""16/12/2026 (el dueño, nodo 10 en el iPhone 6.12.58): «el marcador del nodo se desplaza fuera de su radio al alejar», «aparece antes que los
demás y parpadea» y «mi jugador, a medias dentro del nodo, cortado por partes». Tres causas, un comportamiento cada una:
  - el reparto de monedas apartaba el nodo EN JUEGO de su coordenada (hasta 180 px a z19,5) para dejar sitio a un vecino o a ti: ahora el nodo en
    juego es inmóvil y los demás se apartan de él;
  - el radio de entrada del suelo salía de golpe mientras postes y monedas hacían su fundido: lleva la misma opacidad global, y en el cruce 2D <-> 3D
    (donde está en los dos modos) no se hunde ni parpadea;
  - el plano de profundidad de la silueta del nodo cortaba por la mitad al cuerpo que está en él: se aparta de la cámara el diámetro del cuerpo.
Lógica en Node (tests/js/nodo_en_juego_16_12.cjs); el banco (sim/playwright-bench/harness/mapa-jugador: nodo10.py, aparicion10.py, cuerpo10.py) lo mide con el navegador."""
import json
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
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "nodo_en_juego_16_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_el_nodo_en_juego_no_sale_de_su_coordenada_a_ningun_zoom(d):
    assert d["casos"] >= 50 and d["desplazamientoMax"] < 0.01, d


def test_los_demas_se_apartan_del_nodo_en_juego_y_sin_la_marca_el_reparto_sigue_igual(d):
    assert d["vecinoApartadoMin"] > 0.5, d  # el vecino a 0-12 m que se tapa con él deja sitio
    assert d["sinMarcaMovidos"] >= 1, d  # sin `inmovil`, el reparto de siempre


def test_el_radio_aparece_con_los_nodos_y_no_parpadea_en_el_cruce(d):
    assert d["reposo"] == pytest.approx(0.26), d
    assert d["alEmpezarFundido"] == 0, d
    assert d["fundido"] == sorted(d["fundido"]) and d["fundido"][-1] == pytest.approx(0.26), d
    assert all(v == pytest.approx(0.26) for v in d["cruce"]), d  # en el cruce 2D <-> 3D se queda quieto


def test_el_plano_de_la_silueta_se_aparta_de_la_camara_el_diametro_del_cuerpo(d):
    assert all(m >= 2 - 1e-9 for m in d["margenes"]), d
