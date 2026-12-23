# -*- coding: utf-8 -*-
"""23/12: la foto de la entrada es de la misión (`data/login-fondo.jpg`), no del repositorio; sin ella, la genérica."""
from fastapi.testclient import TestClient

import main


def test_la_foto_de_la_entrada_sale_de_los_datos_y_si_no_la_generica(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    cliente = TestClient(main.app)
    generica = cliente.get("/login-fondo.jpg")
    assert generica.status_code == 200 and generica.content[:2] == b"\xff\xd8"
    (tmp_path / "login-fondo.jpg").write_bytes(b"\xff\xd8la de la mision")
    propia = cliente.get("/login-fondo.jpg")
    assert propia.content == b"\xff\xd8la de la mision" and propia.headers["cache-control"] == "public, max-age=86400"
