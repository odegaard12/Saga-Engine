# -*- coding: utf-8 -*-
"""29/11/2026 (el organizador eligió la C de tres propuestas renderizadas en la app, «estación»): en 2D el nodo es una parada
sobre la línea (el en juego, relleno del color del tipo; el siguiente y los pendientes, con anillo; los hechos, punto
verde con ✓) y el radio de entrada se pinta en el suelo a su tamaño REAL en metros, sólo en 2D. Lo dibujado cabe en los
radios de obstáculo de siempre (`radioDeMonedaPx`, los usa `repartirPorElHalo`). Simulación en
tests/js/nodos_estacion_29_11.cjs.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest
from fuente_del_mapa import fuente_del_mapa  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src" / "player" / "components"


@pytest.fixture(scope="module")
def datos():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "nodos_estacion_29_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_estacion_cabe_en_los_radios_de_obstaculo(datos):
    for estado, c in datos["cabe"].items():
        assert c["alcance"] <= c["obstaculo"], estado


def test_el_radio_de_entrada_es_el_real_en_metros(datos):
    r = datos["radios"]
    assert r["niveles"] == ["actual", "siguiente", "pendiente"]  # los hechos, sin radio
    assert max(r["error"]) < 0.05
    assert r["hilos"] == ["hilo", "pie"]  # sólo la estación apartada (5 m) lleva hilo


def test_el_mapa_pinta_los_radios_solo_en_2d_y_deja_el_aro_3d():
    gl = fuente_del_mapa()
    assert "pintarRadiosDeEntrada(" in gl and "const plano = Boolean(planos)" in gl
    # 10/12: en 3D también el polígono en metros (sólo el nodo en juego); el aro de imagen ya no se enseña.
    assert "vivo.setLayoutProperty(CAPA_NODO_ENTRADA, 'visibility', 'none')" in gl
    assert "(plano ? repartibles : repartibles.filter((n) => n.actual))" in gl
    assert "disenoNodos" not in gl and not (SRC / "mapa" / "disenoNodos.ts").exists()
    radios = (SRC / "mapa" / "radiosDeEntrada.ts").read_text(encoding="utf-8")
    assert "circuloGeoJSON({ lat: n.lat, lon: n.lon }, n.radio)" in radios
    assert "'fill-opacity': conEntradaSinCruce(porNivel(0.26, 0.16, 0.1))" in radios
    # La agrupación de la vista de ruta sigue como estaba.
    assert "const clusters = agrupar ? agruparNodosLejos(repartibles, zoomN) : []" in gl
