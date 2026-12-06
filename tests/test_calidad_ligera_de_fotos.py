# -*- coding: utf-8 -*-
"""La foto de campo en dos calidades: la ligera de 800 px («modo ahorro») por /preview, y la original por /image."""
import base64
import io
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-previa-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import main  # noqa: E402
from backend.app.routers import field_proofs as fotos  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402


def _jpeg(ancho=2000, alto=1500):
    salida = io.BytesIO()
    # Ruido suave para que pese algo y la ligera gane de verdad.
    Image.effect_noise((ancho, alto), 60).convert("RGB").save(salida, "JPEG", quality=85)
    return salida.getvalue()


@pytest.fixture
def cliente(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    c = TestClient(main.app)
    assert c.get("/api/game/PLAYER%201").status_code == 200
    return c


def _subir(c, datos):
    uri = "data:image/jpeg;base64," + base64.b64encode(datos).decode()
    r = c.post("/api/field-proofs", json={"user": "PLAYER 1", "lat": 40.5, "lon": -3.5, "stage_id": "101", "image_data_url": uri})
    assert r.status_code == 200, r.text
    return r.json()["proof"]


def test_la_previa_es_de_800_px_y_pesa_mucho_menos_que_la_original(cliente):
    original = _jpeg()
    proof = _subir(cliente, original)
    assert proof["preview_url"] == "/api/field-proofs/%s/preview" % proof["id"]
    r = cliente.get(proof["preview_url"])
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    with Image.open(io.BytesIO(r.content)) as im:
        assert max(im.size) == fotos.LADO_PREVIA_PX
    assert len(r.content) < len(original) * 0.5
    # Pedirla otra vez no la rehace: sale del disco.
    assert cliente.get(proof["preview_url"]).content == r.content


def test_borrar_la_foto_borra_su_previa(cliente, tmp_path):
    proof = _subir(cliente, _jpeg())
    assert cliente.get(proof["preview_url"]).status_code == 200
    assert len(list((tmp_path / "proofs" / "previews").glob("*.jpg"))) == 1
    assert cliente.delete("/api/field-proofs/%s?user=PLAYER%%201" % proof["id"]).status_code in (200, 204)
    assert not list((tmp_path / "proofs" / "previews").glob("*.jpg"))


def test_una_foto_pequena_no_se_agranda_ni_pesa_mas(cliente):
    proof = _subir(cliente, _jpeg(300, 200))
    r = cliente.get(proof["preview_url"])
    assert r.status_code == 200
    with Image.open(io.BytesIO(r.content)) as im:
        assert max(im.size) <= 300
