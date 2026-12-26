# -*- coding: utf-8 -*-
"""27/11: el satélite nítido al acercar y la guía que se lee de lejos.

Al acercar, la foto salía estirada: la fuente acababa en z18 y el mapa llega a 19,5 (la tesela, 5,7 veces más grande).
Ahora pide hasta z20, la ortofoto nítida de Esri (hasta z19 da un mosaico blando); la z19 la sirve el servidor hecha
con sus cuatro hijas de z20, y el paquete offline la baja pegada al camino. Con «pocos datos», sólo lo bajado.

La guía azul eran trazos de 2-3,5 px que de lejos se perdían sobre la foto: ahora va más gruesa, sobre un halo blanco
continuo, y su latido ya no baja de 0,8.
"""
import io
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-nitido-"))

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import main  # noqa: E402
from backend.app.routers import public  # noqa: E402
from backend.app.runtime import plan_teselas, teselas  # noqa: E402

RAIZ = Path(__file__).resolve().parents[1]
CAJA = (39.9, 40.1, -3.1, -2.9)  # inventada
COLORES = [(220, 30, 30), (30, 200, 30), (30, 30, 220), (240, 240, 240)]


def _jpeg(color, tam=256):
    salida = io.BytesIO()
    Image.new("RGB", (tam, tam), color).save(salida, "JPEG", quality=90)
    return salida.getvalue()


def test_la_compuesta_pone_cada_hija_en_su_cuarto():
    datos = teselas.componer_de_hijas([_jpeg(c) for c in COLORES])
    imagen = Image.open(io.BytesIO(datos))
    assert imagen.format == "JPEG" and imagen.size == (256, 256)
    for (x, y), color in zip(((64, 64), (192, 64), (64, 192), (192, 192)), COLORES):
        assert all(abs(a - b) < 25 for a, b in zip(imagen.getpixel((x, y)), color)), (x, y, imagen.getpixel((x, y)))
    assert teselas.componer_de_hijas([b"no-es-imagen"] * 4) is None
    assert teselas.componer_de_hijas([_jpeg(c) for c in COLORES[:3]]) is None


class _Respuesta:
    def __init__(self, status, contenido=b"", tipo="image/jpeg"):
        self.status_code = status
        self.content = contenido
        self.headers = {"Content-Type": tipo}


class _Esri:
    """Esri de mentira: z20 con un color por hija; `falta` = URLs que contestan 404 (sin foto a ese zoom)."""

    def __init__(self):
        self.llamadas = []
        self.falta = set()

    async def get(self, url, *args, **kwargs):
        self.llamadas.append(url)
        if any(f in url for f in self.falta):
            return _Respuesta(404, b"no", "text/html")
        z, y, x = (int(t) for t in url.split("/tile/")[1].split("?")[0].split("/"))
        return _Respuesta(200, _jpeg(COLORES[(x % 2) + 2 * (y % 2)]) if z == 20 else b"esri-z%d" % z)


@pytest.fixture()
def cliente(monkeypatch, tmp_path):
    esri = _Esri()
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "_HTTPX_AVAILABLE", True)
    monkeypatch.setattr(public, "_cliente_de_teselas", lambda _main: esri)
    monkeypatch.setattr(teselas, "caja_de_la_mision", lambda: CAJA)
    monkeypatch.setattr(teselas, "PNOA_EN_EL_MAPA", False)
    monkeypatch.setattr(main, "verify_admin_session_token", lambda token: False)
    return TestClient(main.app), esri


def test_la_z19_se_sirve_hecha_con_sus_cuatro_hijas_de_z20(cliente):
    c, esri = cliente
    x, y = teselas.tesela_de(40.0, -3.0, 19)
    r = c.get("/map-tiles/19/%d/%d.png" % (x, y))
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert Image.open(io.BytesIO(r.content)).size == (256, 256)
    assert sorted(esri.llamadas) == sorted(
        teselas.url_satelite("esri", 20, 2 * x + dx, 2 * y + dy) for dx in (0, 1) for dy in (0, 1)
    ), "las cuatro hijas y no la z19 blanda de Esri"
    esri.llamadas.clear()
    assert c.get("/map-tiles/19/%d/%d.png" % (x, y)).content == r.content and esri.llamadas == [], "de la caché"


def test_si_falta_una_hija_se_sirve_la_z19_de_esri(cliente):
    c, esri = cliente
    x, y = teselas.tesela_de(40.0, -3.0, 19)
    esri.falta.add("/tile/20/%d/%d" % (2 * y + 1, 2 * x + 1))
    r = c.get("/map-tiles/19/%d/%d.png" % (x, y))
    assert r.status_code == 200 and r.content == b"esri-z19"


def test_esri_contesta_404_y_no_la_tesela_gris_y_se_llega_a_z20(cliente):
    c, esri = cliente
    assert "blankTile=false" in teselas.URL_ESRI
    x, y = teselas.tesela_de(40.0, -3.0, 20)
    assert c.get("/map-tiles/20/%d/%d.png" % (x, y)).status_code == 200
    x21, y21 = teselas.tesela_de(40.0, -3.0, 21)
    assert c.get("/map-tiles/21/%d/%d.png" % (x21, y21)).status_code == 400
    esri.falta.add("/tile/20/")
    assert c.get("/map-tiles/20/%d/%d.png" % (x + 1, y)).status_code == 404, "sin foto: MapLibre pinta la de abajo"


def test_la_version_de_las_teselas_sigue_a_la_compuesta(monkeypatch):
    v = public.version_de_teselas()
    for nombre, valor in (("ZOOM_COMPUESTO", 18), ("CALIDAD_COMPUESTA", 70)):
        with monkeypatch.context() as m:
            m.setattr(teselas, nombre, valor)
            assert public.version_de_teselas() != v, nombre


@pytest.fixture(scope="module")
def estilo():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin typescript")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "estilo_mapa_27_11.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=RAIZ)
    assert p.returncode == 0, p.stderr[-2000:]
    return json.loads(p.stdout.strip().splitlines()[-1])


def test_el_satelite_es_doble_y_el_de_cerca_solo_va_con_el_mapa_plano(estilo):
    # 28/11: teselas dobles de la PNOA hasta z18 (detalle de z19) y, de cerca y plano, z19 doble (la aérea de z20).
    assert estilo["satelite"] == teselas.ZOOM_MAXIMO_2X == 19 and estilo["inclinado"] == estilo["maxzoom"] == 18
    assert all("/map-tiles/2x/{z}/{x}/{y}.png" in u for u in estilo["tiles"])
    # 30/11: la de cerca, por su protocolo: sólo la que se bajó (mapa/teselasDeCerca.ts), que es la doble de z19.
    assert estilo["cerca"]["tiles"] == ["saga-cerca://cerca/{z}/{x}/{y}"]
    assert (estilo["cerca"]["minzoom"], estilo["cerca"]["maxzoom"]) == (19, 19) and estilo["cercaAhorro"] is False
    assert estilo["capaCerca"]["minzoom"] == 18.4 and estilo["capaCerca"]["layout"]["visibility"] == "none"
    # 29/11: debajo de todo, la misma PNOA a zoom bajo (la que se ve mientras llega la buena, ver estilo.ts).
    assert estilo["orden"][:5] == ["saga-raster-fondo-capa", "saga-raster-lejos-capa", "saga-raster-base-capa", "saga-raster-capa", "saga-raster-cerca-capa"], "la de cerca, encima de la PNOA"
    # Más suave al alejarse (a z13 oscurecía medio mapa), fuerte donde se juega.
    assert estilo["sombras"] == ["interpolate", ["linear"], ["zoom"], 12, 0.3, 15, 0.5, 17, 0.8]
    # Lo que se baja llega justo al zoom del satélite de cerca, y el servidor y el móvil bajan el mismo corredor.
    assert max(z for z, *_ in estilo["corredores"]) == estilo["descargado"] == teselas.ZOOM_MAXIMO_2X
    assert [list(c) for c in plan_teselas.CORREDORES] == estilo["corredores"]
    assert estilo["rangoZ18"] == 0 and estilo["rangoZ19"] == 1, "z19 en segunda fila: se entra a jugar sin esperarla"


def _ancho(capa, zoom):
    """El ancho de una línea a ese zoom (interpolación lineal de sus paradas)."""
    expr = capa["paint"]["line-width"]
    assert expr[:3] == ["interpolate", ["linear"], ["zoom"]], expr
    paradas = list(zip(expr[3::2], expr[4::2]))
    for (z0, a0), (z1, a1) in zip(paradas, paradas[1:]):
        if z0 <= zoom <= z1:
            return a0 + (a1 - a0) * (zoom - z0) / (z1 - z0)
    return paradas[0][1] if zoom < paradas[0][0] else paradas[-1][1]


def test_la_guia_tiene_halo_continuo_y_trazo_que_se_lee_de_lejos(estilo):
    orden = [i for i in estilo["orden"] if i.startswith("saga-guia")]
    assert orden[:2] == ["saga-guia-borde", "saga-guia-capa"], "el halo, debajo de los trazos"
    borde, guia, sin_camino = estilo["borde"], estilo["guia"], estilo["sinCamino"]
    # 28/11: el halo va de punta a punta, también bajo los puntos del tramo «sin camino»: la unión es limpia.
    assert "line-dasharray" not in borde["paint"] and "filter" not in borde, "un solo halo continuo"
    for capa in (borde, guia, sin_camino):
        assert "line-blur" not in capa["paint"], capa["id"]
    for z in (12, 14, 16, 19):
        assert _ancho(guia, z) >= 3.5 and _ancho(sin_camino, z) >= 3.5, z
        assert _ancho(borde, z) >= _ancho(guia, z) + 2.5, z
    assert guia["paint"]["line-dasharray"] == [2, 1.2], "los trazos de siempre (22/11)"
    assert sin_camino["paint"]["line-opacity"] == 1


def test_el_latido_de_la_guia_no_la_apaga_y_el_halo_se_oculta_sin_datos():
    gl = (RAIZ / "frontend" / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    # 30/11: la guía ya no late por `setPaintProperty`: su opacidad fija es la del reposo del latido (0,8 + 0,2 × 0,75).
    assert "poner(vivo, CAPA_GUIA" not in gl and "intensidad(" not in gl
    assert "'line-opacity': 0.95" in (RAIZ / "frontend" / "src" / "player" / "components" / "mapa" / "estilo.ts").read_text(encoding="utf-8")
    assert "[FUENTE_GUIA]: [CAPA_GUIA_BORDE, CAPA_GUIA, CAPA_GUIA_FLECHAS, CAPA_GUIA_SIN_CAMINO]" in gl
