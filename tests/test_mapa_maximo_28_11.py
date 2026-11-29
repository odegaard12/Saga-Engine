# -*- coding: utf-8 -*-
"""28/11: máxima calidad del mapa en todos los zooms.

- Teselas DOBLES (`/map-tiles/2x/z/x/y`): 512 px con las cuatro hijas de z+1 tal cual, dos píxeles de foto por píxel
  de pantalla (en z13-z17 el móvil veía un píxel de foto por cada tres suyos: «pixelado»).
- PNOA de z11 a z19 (un solo vuelo: sin costura de color al inclinar) y Esri en z20 (la ortofoto más nítida).
- En mar abierto la PNOA da una tesela lisa «sin datos»: ahí, Esri.
- «Preparar mapa 3D» deja montadas en el servidor las mismas teselas dobles que pedirá la pantalla de carga.
"""
import io
import os
import random
import tempfile

import pytest

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-maximo-"))

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import main  # noqa: E402
from backend.app.routers import public  # noqa: E402
from backend.app.runtime import mapa3d, plan_teselas, teselas  # noqa: E402

CAJA = (41.9, 42.1, -7.6, -7.4)  # inventada, dentro de España
LAT, LON = 42.0, -7.5
COLORES = [(200, 40, 40), (40, 180, 40), (40, 40, 200), (230, 230, 230)]


def _jpeg(color, ruido=True, calidad=90):
    """Una tesela JPEG de 256 px de un color (con grano, para que pese como una de verdad: >1,5 KB)."""
    rnd = random.Random(sum(color))
    imagen = Image.new("RGB", (256, 256), color)
    if ruido:
        imagen.putdata([tuple(max(0, min(255, c + rnd.randrange(-25, 26))) for c in color) for _ in range(256 * 256)])
    salida = io.BytesIO()
    imagen.save(salida, "JPEG", quality=calidad, optimize=True)
    return salida.getvalue()


def _zxy(url):
    if "ign.es" in url:
        p = dict(kv.split("=") for kv in url.split("?", 1)[1].split("&"))
        return int(p["tilematrix"]), int(p["tilecol"]), int(p["tilerow"])
    z, y, x = (int(t) for t in url.split("/tile/")[1].split("?")[0].split("/"))
    return z, x, y


class _Origen:
    """IGN y Esri de mentira: cada tesela de un color según su cuarto; `mar` = teselas PNOA «sin datos»."""

    def __init__(self):
        self.llamadas = []
        self.mar = set()

    def respuesta(self, url):
        self.llamadas.append(url)
        z, x, y = _zxy(url)
        if "ign.es" in url and (z, x, y) in self.mar:
            return 200, _jpeg((32, 26, 38), ruido=False, calidad=60)  # lisa y de ~1 KB, como la de mar abierto
        return 200, _jpeg(COLORES[(x % 2) + 2 * (y % 2)])

    async def get(self, url, *args, **kwargs):
        estado, datos = self.respuesta(url)
        return _Resp(estado, datos)


class _Resp:
    def __init__(self, status, contenido, tipo="image/jpeg"):
        self.status_code, self.content, self.headers = status, contenido, {"Content-Type": tipo}


@pytest.fixture()
def cliente(monkeypatch, tmp_path):
    origen = _Origen()
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "_HTTPX_AVAILABLE", True)
    monkeypatch.setattr(public, "_cliente_de_teselas", lambda _main: origen)
    monkeypatch.setattr(teselas, "caja_de_la_mision", lambda: CAJA)
    monkeypatch.setattr(teselas, "PNOA_EN_EL_MAPA", True)
    monkeypatch.setattr(main, "verify_admin_session_token", lambda token: False)
    return TestClient(main.app), origen


def test_la_pnoa_va_de_z11_a_z19_y_z20_es_de_esri():
    x, y = teselas.tesela_de(LAT, LON, 18)
    assert teselas.PNOA_EN_EL_MAPA is True
    assert teselas.origen_satelite(18, x, y) == "pnoa" and teselas.origen_satelite(19, 2 * x, 2 * y) == "pnoa"
    assert teselas.origen_satelite(20, 4 * x, 4 * y) == "esri", "la PNOA en z20 sólo amplía su z19"
    assert teselas.origen_satelite(10, x >> 8, y >> 8) == "esri"


def test_la_tesela_doble_lleva_sus_cuatro_hijas_a_512_px(cliente):
    c, origen = cliente
    x, y = teselas.tesela_de(LAT, LON, 17)
    r = c.get("/map-tiles/2x/17/%d/%d.png" % (x, y))
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    imagen = Image.open(io.BytesIO(r.content))
    assert imagen.size == (512, 512)
    # Cada hija en su cuarto, a su tamaño (sin reducir).
    hijas = [(2 * x + dx, 2 * y + dy) for dy in (0, 1) for dx in (0, 1)]
    for (cx, cy), (px, py) in zip(hijas, ((128, 128), (384, 128), (128, 384), (384, 384))):
        esperado = COLORES[(cx % 2) + 2 * (cy % 2)]
        assert all(abs(a - b) < 40 for a, b in zip(imagen.getpixel((px, py)), esperado)), (px, py)
    assert sorted(origen.llamadas) == sorted(teselas.url_satelite("pnoa", 18, hx, hy) for hx, hy in hijas)
    origen.llamadas.clear()
    assert c.get("/map-tiles/2x/17/%d/%d.png" % (x, y)).content == r.content and not origen.llamadas, "de la caché"


def test_la_doble_de_z19_es_la_ortofoto_de_esri_de_z20_y_no_hay_doble_de_z20(cliente):
    c, origen = cliente
    x, y = teselas.tesela_de(LAT, LON, 19)
    assert Image.open(io.BytesIO(c.get("/map-tiles/2x/19/%d/%d.png" % (x, y)).content)).size == (512, 512)
    assert origen.llamadas and all("arcgisonline" in u and "/tile/20/" in u for u in origen.llamadas)
    assert c.get("/map-tiles/2x/20/%d/%d.png" % (2 * x, 2 * y)).status_code == 400


def test_en_mar_abierto_la_pnoa_lisa_se_cambia_por_esri(cliente):
    c, origen = cliente
    x, y = teselas.tesela_de(LAT, LON, 16)
    origen.mar.add((16, x, y))
    r = c.get("/map-tiles/16/%d/%d.png" % (x, y))
    assert r.status_code == 200 and len(r.content) > teselas.PNOA_VACIA_BYTES
    assert any("arcgisonline" in u for u in origen.llamadas)
    # La segunda vez ni se pregunta al IGN: la lisa quedó guardada y se salta.
    origen.llamadas.clear()
    assert c.get("/map-tiles/16/%d/%d.png" % (x, y)).content == r.content and not origen.llamadas


def test_el_lote_sirve_teselas_dobles(cliente, monkeypatch):
    c, _ = cliente
    monkeypatch.setattr(main, "enforce_player_rate_limit", lambda *a, **k: None)
    x, y = teselas.tesela_de(LAT, LON, 17)
    ruta = "/map-tiles/2x/17/%d/%d.png" % (x, y)
    assert public._RE_TESELA_LOTE.match(ruta).group(1) == "map-tiles/2x"
    r = c.post("/api/teselas/lote", json={"teselas": [ruta]})
    assert r.status_code == 200 and ruta.encode() in r.content and b"image/jpeg" in r.content


def test_preparar_el_mapa_deja_montadas_las_dobles_en_la_pi(tmp_path, monkeypatch):
    monkeypatch.setattr(teselas, "PNOA_EN_EL_MAPA", True)
    nodos = [{"id": 1, "lat": LAT, "lon": LON}, {"id": 2, "lat": LAT + 0.004, "lon": LON + 0.005}]
    plan = [t for t in plan_teselas.plan_de_satelite(nodos) if t[0] in (16, 18, 19)][:12]
    monkeypatch.setattr(plan_teselas, "plan_de_satelite", lambda n: plan)

    class _Sincrono(_Origen):
        def get(self, url, headers=None, timeout=None):
            estado, datos = self.respuesta(url)
            return _Resp(estado, datos)

    origen = _Sincrono()
    r = mapa3d.preparar_satelite(origen, nodos, tmp_path, lambda **k: None, espera=lambda s: None, hilos=2)
    assert r["teselas"] == len(plan) and r["bajadas"] == len(plan) and r["fallos"] == 0
    for z, x, y in plan:
        doble = tmp_path / teselas.carpeta_satelite("2x") / str(z) / str(x) / ("%d.bin" % y)
        assert Image.open(io.BytesIO(doble.read_bytes())).size == (512, 512), (z, x, y)
    assert len(origen.llamadas) == 4 * len(plan)
    # Segunda vez: todo estaba.
    r2 = mapa3d.preparar_satelite(_Sincrono(), nodos, tmp_path, lambda **k: None, espera=lambda s: None)
    assert r2["ya_estaban"] == len(plan)
