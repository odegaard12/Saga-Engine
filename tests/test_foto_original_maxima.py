# -*- coding: utf-8 -*-
"""7/12: la foto original conserva la resolución del móvil y se descarga en trozos (`Range`) con un ETag estable.

Antes la original se reescalaba a 2048 px / 0,85 en el móvil y el servidor la recodificaba otra vez (JPEG 95) aunque no
llevara metadatos. Ahora: hasta 12 MB y 16 Mpx, un JPEG limpio se guarda tal cual, y /image admite `Range`.
"""
import io
import os
import re
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-maxima-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import main  # noqa: E402
from backend.app.routers import field_proofs as fotos  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

USUARIO = "PLAYER 1"
CABECERA = {"content-type": "image/jpeg"}


def _textura(ancho, alto, calidad=92, exif=None):
    """Una imagen sintética con detalle (ruido + degradado): pesa como una foto de campo, no como un color liso."""
    base = Image.effect_noise((ancho, alto), 40).convert("RGB")
    degradado = Image.linear_gradient("L").resize((ancho, alto)).convert("RGB")
    img = Image.blend(base, degradado, 0.5)
    salida = io.BytesIO()
    extra = {"exif": exif} if exif else {}
    img.save(salida, "JPEG", quality=calidad, **extra)
    return salida.getvalue()


@pytest.fixture
def cliente(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    c = TestClient(main.app)
    assert c.get("/api/game/PLAYER%201").status_code == 200
    return c


def _ligera(c, id_cliente="m-1"):
    img = io.BytesIO()
    Image.new("RGB", (640, 480), (90, 120, 60)).save(img, "JPEG", quality=70)
    r = c.post("/api/field-proofs", params={"user": USUARIO, "lat": 40.5, "lon": -3.5, "stage_id": "101",
               "client_proof_id": id_cliente, "calidad": "ligera"}, content=img.getvalue(), headers=CABECERA)
    assert r.status_code == 200, r.text
    return r.json()["proof"]


def _original(c, datos, id_cliente="m-1"):
    return c.post("/api/field-proofs/original", params={"user": USUARIO, "client_proof_id": id_cliente},
                  content=datos, headers=CABECERA)


def _guardada(tmp_path, foto):
    ruta = tmp_path / "proofs"
    nombre = foto["image_url"].split("/")[3]
    # La foto vive en proofs/AAAA/MM/<id>.jpg
    return next(f for f in ruta.rglob(nombre + ".*") if f.parent.name not in ("thumbs", "previews"))


def test_una_original_de_12_mpx_de_5_mb_se_acepta_y_se_guarda_tal_cual(cliente, tmp_path):
    datos = _textura(4032, 3024, 92)
    assert 1_000_000 < len(datos) < fotos.FIELD_PROOF_MAX_IMAGE_BYTES
    foto = _ligera(cliente)
    r = _original(cliente, datos)
    assert r.status_code == 200, r.text
    assert r.json()["proof"]["es_original"] is True
    guardada = _guardada(tmp_path, foto).read_bytes()
    # Un JPEG sin metadatos no se recodifica: nada de segunda generación con pérdida.
    assert guardada == datos
    with Image.open(io.BytesIO(guardada)) as im:
        assert im.size == (4032, 3024)


def test_mas_de_12_mb_o_mas_de_16_mpx_se_rechaza(cliente):
    _ligera(cliente)
    assert _original(cliente, b"\xff\xd8\xff" + b"x" * (fotos.FIELD_PROOF_MAX_IMAGE_BYTES + 10)).status_code == 413
    # 5000 x 4000 = 20 Mpx: pasa de los 16 Mpx que se decodifican.
    grande = io.BytesIO()
    Image.new("L", (5000, 4000), 128).save(grande, "JPEG", quality=50)
    assert _original(cliente, grande.getvalue()).status_code == 400


def test_el_exif_con_gps_se_quita_y_la_orientacion_queda_aplicada(cliente, tmp_path):
    exif = Image.Exif()
    exif[0x0112] = 6  # girada 90 grados
    exif[0x8825] = {1: "N", 2: (40.0, 30.0, 0.0), 3: "W", 4: (3.0, 30.0, 0.0)}
    datos = _textura(1600, 1200, 92, exif=exif.tobytes())
    assert b"Exif" in datos
    foto = _ligera(cliente)
    assert _original(cliente, datos).status_code == 200
    guardada = _guardada(tmp_path, foto).read_bytes()
    assert b"Exif" not in guardada and not fotos.jpeg_sin_metadatos(datos)
    with Image.open(io.BytesIO(guardada)) as im:
        assert im.size == (1200, 1600) and not im.getexif()


def test_jpeg_sin_metadatos_distingue_limpio_con_exif_y_cortado():
    limpio = _textura(64, 48)
    assert fotos.jpeg_sin_metadatos(limpio)
    assert not fotos.jpeg_sin_metadatos(limpio[:-30]), "sin marcador de final = cortada"
    exif = Image.Exif()
    exif[0x0112] = 1
    assert not fotos.jpeg_sin_metadatos(_textura(64, 48, exif=exif.tobytes()))
    assert not fotos.jpeg_sin_metadatos(b"no es un jpeg")


@pytest.fixture
def foto_grande(cliente, tmp_path):
    datos = _textura(3000, 2250, 90)
    foto = _ligera(cliente)
    assert _original(cliente, datos).status_code == 200
    proof = cliente.get("/api/field-proofs").json()["proofs"][0]
    assert len(datos) > 3 * 256 * 1024
    return proof, datos


def test_image_admite_range_con_206_content_range_y_etag(cliente, foto_grande):
    proof, datos = foto_grande
    r = cliente.get(proof["image_url"], headers={"Range": "bytes=0-262143"})
    assert r.status_code == 206
    assert r.headers["accept-ranges"] == "bytes"
    assert r.headers["content-range"] == "bytes 0-262143/%d" % len(datos)
    assert len(r.content) == 262144 and r.content == datos[:262144]
    assert re.fullmatch(r'"[0-9a-f]+-[0-9a-f]+"', r.headers["etag"])
    # El mismo ETag en la foto entera y en cualquier otro trozo: es de la versión, no de la petición.
    entera = cliente.get(proof["image_url"])
    assert entera.status_code == 200 and entera.headers["etag"] == r.headers["etag"] and entera.content == datos
    r2 = cliente.get(proof["image_url"], headers={"Range": "bytes=262144-524287"})
    assert r2.headers["etag"] == r.headers["etag"] and r2.content == datos[262144:524288]


def test_los_trozos_juntos_son_la_foto_y_el_ultimo_es_mas_corto(cliente, foto_grande):
    proof, datos = foto_grande
    trozo = 256 * 1024
    junto = b""
    while len(junto) < len(datos):
        r = cliente.get(proof["image_url"], headers={"Range": "bytes=%d-%d" % (len(junto), len(junto) + trozo - 1)})
        assert r.status_code == 206
        junto += r.content
    assert junto == datos
    # Más allá del final: 416 con el total, para que el cliente sepa que su descarga es de otra versión.
    fuera = cliente.get(proof["image_url"], headers={"Range": "bytes=%d-" % (len(datos) + 10)})
    assert fuera.status_code == 416


def test_if_range_con_otra_version_da_la_foto_entera_no_un_trozo(cliente, foto_grande):
    proof, datos = foto_grande
    etag = cliente.get(proof["image_url"]).headers["etag"]
    igual = cliente.get(proof["image_url"], headers={"Range": "bytes=0-99", "If-Range": etag})
    assert igual.status_code == 206 and len(igual.content) == 100
    otra = cliente.get(proof["image_url"], headers={"Range": "bytes=0-99", "If-Range": '"de-otra-version"'})
    assert otra.status_code == 200 and otra.content == datos


def test_if_none_match_da_304_y_sigue_privada(cliente, foto_grande):
    proof, _ = foto_grande
    entera = cliente.get(proof["image_url"])
    assert "private" in entera.headers["cache-control"] and "public" not in entera.headers["cache-control"]
    r = cliente.get(proof["image_url"], headers={"If-None-Match": entera.headers["etag"]})
    assert r.status_code == 304 and r.headers["etag"] == entera.headers["etag"]


def test_el_etag_cambia_cuando_la_original_sustituye_a_la_ligera(cliente):
    foto = _ligera(cliente)
    antes = cliente.get(foto["image_url"]).headers["etag"]
    assert _original(cliente, _textura(1500, 1125, 92)).status_code == 200
    nueva = cliente.get("/api/field-proofs").json()["proofs"][0]["image_url"]
    assert nueva != foto["image_url"], "la URL lleva ?v=huella: el móvil no mezcla versiones"
    assert cliente.get(nueva).headers["etag"] != antes


def test_el_zip_lleva_la_original_entera_y_dice_cual_es_original(cliente, tmp_path):
    import zipfile

    datos = _textura(2400, 1800, 92)
    _ligera(cliente, "a")
    assert _original(cliente, datos, "a").status_code == 200
    _ligera(cliente, "b")  # esta se queda en la ligera
    r = cliente.get("/api/field-proofs/download")
    assert r.status_code == 200, r.text
    z = zipfile.ZipFile(io.BytesIO(r.content))
    import json

    manifiesto = json.loads(z.read("manifest.json"))["photos"]
    assert sorted(p["es_original"] for p in manifiesto) == [False, True]
    original = next(p for p in manifiesto if p["es_original"])
    assert z.read(original["file"]) == datos
