"""22/12: la foto aérea del paquete, en AVIF (la mitad de bytes) para el móvil que sabe leerla; los demás, igual que antes."""
import io
import random
import re
import subprocess
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import main
from backend.app.routers import public
from backend.app.runtime import plan_lotes, teselas
from tests.test_cargas_22_11 import PNG, _con_su_escalon, _leer_lote, _pixeles

RAIZ = Path(__file__).resolve().parents[1]


def _jpeg(lado: int) -> bytes:
    azar = random.Random(7)
    chica = Image.new("RGB", (64, 64))
    chica.putdata([(azar.randrange(60, 120), azar.randrange(80, 150), azar.randrange(40, 90)) for _ in range(64 * 64)])
    salida = io.BytesIO()
    chica.resize((lado, lado), Image.BICUBIC).save(salida, format="JPEG", quality=teselas.CALIDAD_COMPUESTA)
    return salida.getvalue()


DOBLE, SENCILLA = _jpeg(512), _jpeg(256)
RUTAS = "/map-tiles/2x/15/100/200.png,/map-tiles/2x/15/101/200.png,/dem-tiles/12/50/60.png"


@pytest.fixture()
def cliente(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "enforce_player_rate_limit", lambda *a, **k: None)
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(teselas, "caja_de_la_mision", lambda: (42.0, 43.0, -4.0, -3.0))
    monkeypatch.setattr(teselas, "tesela_permitida", lambda z, x, y, caja: True)

    async def falsa(cliente, tipo, z, x, y):
        if tipo == "dem-tiles":
            return PNG, "image/png"
        return (DOBLE if x == 100 else SENCILLA), "image/jpeg"  # x=101: falta una hija, sale la sencilla provisional

    monkeypatch.setattr(public, "_tesela_para_lote", falsa)
    return TestClient(main.app), tmp_path


def test_el_lote_f_avif_pesa_la_mitad_y_se_guarda(cliente):
    c, datos = cliente
    r = c.get("/api/teselas/lote/p1abc", params={"t": RUTAS, "f": "avif"})
    assert r.status_code == 200 and r.headers["x-saga-lote"] == "completo"
    lote = _leer_lote(r.content)
    tipo, cuerpo = lote["/map-tiles/2x/15/100/200.png"]
    imagen = Image.open(io.BytesIO(cuerpo))
    assert tipo == "image/avif" and imagen.format == "AVIF" and imagen.size == (512, 512)
    assert len(cuerpo) < 0.7 * len(DOBLE), "si no ahorra, no compensa"
    # El relieve, en WebP y con sus alturas (el AVIF pierde: sólo para la foto).
    tipo_relieve, relieve = lote["/dem-tiles/12/50/60.png"]
    assert tipo_relieve == "image/webp" and _pixeles(relieve) == _con_su_escalon(PNG, 12)
    # La sencilla provisional ni se convierte ni se guarda como si fuera la doble.
    assert lote["/map-tiles/2x/15/101/200.png"] == ("image/jpeg", SENCILLA)
    guardadas = [p.name for p in (datos / "tile_cache_2x_avif").rglob("*.bin")]
    assert guardadas == ["200.bin"] and next((datos / "tile_cache_2x_avif").rglob("*.bin")).read_bytes() == cuerpo
    # La segunda vez sale del disco, idéntica.
    assert _leer_lote(c.get("/api/teselas/lote/p1abc", params={"t": RUTAS, "f": "avif"}).content) == lote


def test_quien_no_lee_avif_recibe_el_jpeg_de_siempre(cliente):
    c, datos = cliente
    c.get("/api/teselas/lote/p1abc", params={"t": RUTAS, "f": "avif"})  # ya convertida en el disco
    for pedido in ({"t": RUTAS, "f": "webp"}, {"t": RUTAS}):
        lote = _leer_lote(c.get("/api/teselas/lote/p1abc", params=pedido).content)
        assert lote["/map-tiles/2x/15/100/200.png"] == ("image/jpeg", DOBLE)


def test_si_falla_la_conversion_sale_el_jpeg_y_el_lote_vale(cliente, monkeypatch):
    c, _ = cliente

    async def revienta(*_a):
        raise OSError("disco lleno")

    monkeypatch.setattr(public, "_convertir_foto_a_avif", revienta)
    r = c.get("/api/teselas/lote/p1abc", params={"t": RUTAS, "f": "avif"})
    assert r.headers["x-saga-lote"] == "completo" and _leer_lote(r.content)["/map-tiles/2x/15/100/200.png"] == ("image/jpeg", DOBLE)
    assert public._WEBP_EN_CURSO == {}


def test_el_movil_lo_comprueba_antes_y_el_panel_precalienta_lo_mismo():
    ts = (RAIZ / "frontend/src/player/offline/mapTileCache.ts").read_text(encoding="utf-8")
    assert "urlDeLote(opciones.versionLotes ?? '', lista, await leeAvif())" in ts
    assert "&f=${avif ? 'avif' : 'webp'}`" in ts and "avif = true" in ts
    assert plan_lotes.url_de_lote("p1", ["/map-tiles/2x/1/2/3.png"]).endswith("&f=avif")
    # El AVIF de prueba se lee de verdad (si no, ningún móvil lo pediría y nadie se enteraría).
    import base64

    b64 = re.search(r"const AVIF_DE_PRUEBA =\s*'([^']+)'", ts).group(1)
    imagen = Image.open(io.BytesIO(base64.b64decode(b64)))
    assert imagen.format == "AVIF" and imagen.size == (2, 2)


def test_lee_avif_dice_que_no_ante_la_duda():
    node = shutil.which("node")
    if not node:
        pytest.skip("node no está disponible")
    ts = (RAIZ / "frontend/src/player/offline/mapTileCache.ts").read_text(encoding="utf-8")
    trozo = ts[ts.index("const AVIF_DE_PRUEBA"):]
    trozo = trozo[: trozo.index("return avifLeido\n}") + len("return avifLeido\n}")]
    trozo = trozo.replace("let avifLeido: Promise<boolean> | null = null", "let avifLeido = null").replace("export function leeAvif(): Promise<boolean>", "function leeAvif()")
    guion = """
const probar = async (falsa) => { globalThis.createImageBitmap = falsa; return await new Function(%r + '\\nreturn leeAvif()')() }
const visto = []
;(async () => {
  const bien = await probar(async (b) => { visto.push(b.type, b.size); return { width: 2, height: 2, close() {} } })
  const roto = await probar(async () => { throw new Error('no lo lee') })
  const raro = await probar(async () => ({ width: 0, height: 0, close() {} }))
  const nada = await probar(undefined)
  console.log(JSON.stringify([bien, roto, raro, nada, visto[0], visto[1] > 200]))
})()
""" % trozo
    p = subprocess.run([node, "-e", guion], capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert p.stdout.strip() == '[true,false,false,false,"image/png",true]', p.stderr[-800:]
