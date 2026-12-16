# -*- coding: utf-8 -*-
"""16/12/2026 (6.12.59 en el iPhone: «la chincheta 3D a veces queda delante de mi jugador y a veces detrás al ampliar o girar»):
- orden de profundidad fijo: con la placa solapándote en pantalla, NUNCA queda delante de tu cuerpo (antes cambiaba con el zoom y el giro);
- la tarjeta 3D es la de la miniatura 2D (mismo tamaño en pantalla, cuadrado de esquinas redondeadas con piquito, sin poste ni marco grueso);
- en 2D la miniatura sube sobre tu retrato con la misma holgura que el 3D (sin salto al cambiar de vista) y no lo tapa.
Banco en Node: tests/js/foto_orden_16_12.cjs."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
CARTELES = RAIZ / "frontend/src/player/components/mapa/cartelesDeFotos.ts"
MAPA = RAIZ / "frontend/src/player/components/MapSurfaceGL.tsx"


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "foto_orden_16_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout)


def test_la_regla_vieja_cambiaba_y_te_tapaba(d):
    assert d["antes"]["cambios"] > 0 and d["antes"]["tapa"] > 0, d["antes"]


def test_la_placa_nunca_queda_delante_de_tu_cuerpo(d):
    a = d["ahora"]
    assert a["fotogramas"] > 1000, a
    assert a["tapa"] == 0 and a["cambios"] == 0, a


def test_2d_sube_sobre_tu_retrato_y_comparte_holgura_con_el_3d(d):
    m = d["dosD"]
    assert m["peorHuecoPx"] >= 1, m
    assert m["mismaHolgura"] is True and m["mismoTamanoPx"] < 0.01, m
    assert m["lejos"] == {"este": 0, "norte": 0}, m


def test_la_tarjeta_3d_es_la_miniatura_sin_poste_ni_marco_grueso():
    t = CARTELES.read_text(encoding="utf-8-sig")
    assert "roundRect(0, 0, lado, lado, RADIO_ESQUINA_PX)" in t and "MARCO_PX = 3" in t
    assert "poste" not in t.replace("sin poste", "")
    assert "p.tarjeta.rotation.x = -inclin" in t


def test_las_miniaturas_se_apartan_de_tu_retrato():
    m = MAPA.read_text(encoding="utf-8-sig")
    assert "apartarMiniaturas(coleccion, sitioPulsoRef.current" in m


def test_miniaturas_2d_aparecen_por_tamano_y_siempre_opacas():
    """16/12: nada de fundido por opacidad con el zoom (salía translúcida): 0 a z16, la primera de cada sitio a su tamaño en z17 y las demás en z18."""
    e = (RAIZ / "frontend/src/player/components/mapa/estilo.ts").read_text(encoding="utf-8-sig")
    assert "'icon-opacity': 1," in e and "'icon-opacity': [\n      'interpolate'" not in e.replace("\r\n", "\n")
    c = (RAIZ / "frontend/src/player/components/mapa/capas.ts").read_text(encoding="utf-8-sig")
    assert "[16, 0]," in c and "['case', ['==', ['get', 'orden'], 0], TAM_Z17, 0]" in c and "ZOOM_FOTOS_REPARTIDAS = 18" in c


def test_el_cartel_3d_es_opaco_y_su_cota_no_se_reubica():
    t = CARTELES.read_text(encoding="utf-8-sig")
    assert "transparent: false, alphaTest: 0.5, depthWrite: true" in t
    assert "(!ctx.enMovimiento && ctx.ahora - p.cota.en > 500)" in t and "p.cotaVista" in t
    assert "RADIO_ANCLA_PX" in t and "matAncla" in t


def test_el_cartel_entra_con_los_cuerpos_y_la_miniatura_es_un_poco_menor_que_tu_retrato():
    t = CARTELES.read_text(encoding="utf-8-sig")
    assert "opciones.entrada ? opciones.entrada() : 1" in t and "curvaDeMezcla(vis)" in t and "_s.makeScale(u * e, -u * e, u * e)" in t
    m = MAPA.read_text(encoding="utf-8-sig")
    assert "entrada: () => avataresRef.current?.mezcla(CLAVE_YO) ?? 0" in m
    c = (RAIZ / "frontend/src/player/components/mapa/capas.ts").read_text(encoding="utf-8-sig")
    assert "RELACION_FOTO_RETRATO = 0.9" in c
    e = (RAIZ / "frontend/src/player/components/mapa/estilo.ts").read_text(encoding="utf-8-sig")
    assert "'raster-opacity': ['interpolate', ['linear'], ['zoom'], 18.5, 0, 19.3, 1]" in e and "FUNDIDO_TESELAS_MS = 300" in e
