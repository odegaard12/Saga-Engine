# -*- coding: utf-8 -*-
"""06/12 · Cámara, paso 2D/3D y nodos hechos en 2D (Óscar: «en 2D lo que han hecho son un tick verde y tienen que poner
también su número»; «hay que hacer bien las transiciones entre 2D y 3D»).

* El hecho en 2D es la estación de los pendientes, apagada, con su número y la chapa verde ✓ abajo a la derecha, como la
  moneda gris del 3D. Cabe en su radio de obstáculo (tests/test_nodos_estacion_29_11.py lo mide con la chapa).
* Pulsar 2D/3D dos veces seguidas ya no aleja el mapa un cuarto de punto cada vez.
* Siguiéndote, el doble toque acerca sobre ti (antes sobre el dedo y luego un deslizamiento de vuelta), y ya centrado no se
  lanza un deslizamiento que no mueve nada.
* Fin de ruta, siguiente nodo al completar y grupos de nodos encuadran con la perspectiva de la vista, como «ver la ruta».
* Zoom de suelo 11 (el paquete offline empieza en z12).
Simulación en tests/js/camara_06_12.cjs.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from fuente_del_mapa import fuente_del_mapa

RAIZ = Path(__file__).resolve().parent.parent
COMP = RAIZ / "frontend" / "src" / "player" / "components"


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(RAIZ / "tests" / "js" / "camara_06_12.cjs")],
                       capture_output=True, text=True, timeout=120, encoding="utf-8")
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout)


def test_el_hecho_2d_lleva_su_numero_y_la_chapa_de_hecho():
    iconos = (COMP / "mapa" / "iconos.ts").read_text(encoding="utf-8")
    hecho = iconos.split("if (estado === 'hecho' || estado === 'oro') {", 1)[1].split("return ctx.getImageData", 1)[0]
    # 10/12: el número, en el centro (tinta centrada), como en los pendientes
    assert "escribirCentrado(ctx, numero, c, c)" in hecho
    assert "discoLleno(ctx, cx, cy, radio, '#16a34a')" in hecho and "marcaDeHecho(ctx, cx, cy, radio * 0.95)" in hecho
    ficha = (COMP / "mapa" / "fichaDeNodo.ts").read_text(encoding="utf-8")
    # 10/12: el hecho, del tamaño del siguiente (antes del pendiente: «puntos muy pequeños»)
    assert "return estado === 'actual' || estado === 'hecho' || estado === 'oro' ? 13.5 : estado === 'siguiente' ? 11 : 9" in ficha
    assert "CHAPA_DE_HECHO.desfase * Math.SQRT2 + CHAPA_DE_HECHO.radio + CHAPA_DE_HECHO.borde" in ficha


def test_pulsar_2d_3d_dos_veces_no_aleja_el_mapa(js):
    i = js["inclinar"]
    assert i["dobles"] == [16, 16, 16], "antes 15,75 → 15,5 → 15,25"
    assert i["uno"] == 16.5 and i["despues"] == 17.5
    assert i["reducido"] == 0
    assert i["montar"] == 0, "al montar, el mapa ya nace inclinado: sin 700 ms de fotogramas"


def test_seguirte_ya_centrado_no_mueve_la_camara(js):
    s = js["seguir"]
    assert s["centrado"] is False and s["llamadasCentrado"] == 0
    assert s["fuera"] is True


def test_los_encuadres_usan_la_perspectiva_como_ver_la_ruta(js):
    e = js["encuadre"]
    for v in ("p0", "p55"):
        assert e[v]["movio"] and e[v]["igualQueElBoton"] and e[v]["bearing"] == 0 and e[v]["duracion"] == 800
    assert e["vacio"] is False
    mapa = fuente_del_mapa()
    assert "mapa.fitBounds(" not in mapa, "fitBounds encuadra como en plano"
    efectos = (COMP / "efectosDelMapa.ts").read_text(encoding="utf-8")
    assert "return encuadrarPuntos(mapa, puntos.map(" in efectos and "fitBounds" not in efectos.split("export function verRutaEntera", 1)[1]
    assert "duracion: duracionDeCamara(600)," in mapa, "el grupo de nodos, de golpe con «reducir movimiento»"


def test_doble_toque_sobre_ti_y_zoom_de_suelo():
    mapa = fuente_del_mapa()
    assert "followPlayerRef.current && datos?.originalEvent && opciones.around ? { ...opciones, around: undefined } : opciones" in mapa
    assert "minZoom: 10," in mapa and "maxZoom: 19.5," in mapa
