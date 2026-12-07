# -*- coding: utf-8 -*-
"""7/12: el organizador cambia o quita la foto de perfil de UN jugador desde su ficha (POST /api/admin/jugador/foto).

Es la misma `avatar_url` que ven el login y la partida del jugador. Solo con sesión del panel, validada como al guardar
jugadores (tipo real, sin EXIF), reversible (el panel devuelve la anterior) y sin tocar el resto de la configuración.
"""
import base64
import io
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-foto-jugador-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402


def _jpeg(color):
    from PIL import Image

    b = io.BytesIO()
    Image.new("RGB", (16, 16), color).save(b, "JPEG")
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


FOTO_A = _jpeg((200, 30, 30))
FOTO_B = _jpeg((30, 30, 200))


@pytest.fixture
def panel(monkeypatch):
    main.clear_admin_sessions()
    main.ADMIN_LOGIN_ATTEMPTS.clear()
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    cfg = {
        "site_name": "otra cosa",
        "player_profiles": [
            {"id": "ANA", "display_name": "Ana", "avatar_url": FOTO_A, "avatar_initials": ""},
            {"id": "BETO", "display_name": "Beto", "avatar_url": "", "avatar_initials": "BE"},
        ],
    }
    monkeypatch.setattr(main, "load_config", lambda: cfg)
    monkeypatch.setattr(main, "save_config", lambda nuevo: cfg.update(nuevo))
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())
    c.cfg = cfg
    return c


def _poner(c, pid, foto):
    return c.post("/api/admin/jugador/foto", json={"profile_id": pid, "foto": foto})


def test_cambia_la_foto_de_uno_y_no_toca_a_los_demas(panel):
    r = _poner(panel, "BETO", FOTO_B)
    assert r.status_code == 200 and r.json()["tiene_foto"] is True
    assert r.json()["avatar_url"].startswith("/api/admin/foto/BETO?v=")
    por_id = {p["id"]: p for p in panel.cfg["player_profiles"]}
    assert por_id["BETO"]["avatar_url"].startswith("data:image/jpeg")
    assert por_id["BETO"]["avatar_initials"] == ""  # con foto no salen las iniciales
    assert por_id["ANA"]["avatar_url"] == FOTO_A
    assert panel.cfg["site_name"] == "otra cosa"


def test_quitar_y_devolver_la_anterior_es_reversible(panel):
    assert _poner(panel, "ANA", "").json()["tiene_foto"] is False
    assert panel.cfg["player_profiles"][0]["avatar_url"] == ""
    assert _poner(panel, "ANA", FOTO_A).json()["tiene_foto"] is True  # «Deshacer» del panel
    assert panel.cfg["player_profiles"][0]["avatar_url"].startswith("data:image/jpeg")


def test_la_foto_nueva_se_sirve_por_la_url_del_panel(panel):
    _poner(panel, "BETO", FOTO_B)
    url = _poner(panel, "BETO", FOTO_B).json()["avatar_url"]
    r = panel.get(url)
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"


@pytest.mark.parametrize("basura", ["javascript:alert(1)", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", "data:image/jpeg;base64,AAAA"])
def test_solo_vale_una_imagen_de_verdad(panel, basura):
    assert _poner(panel, "ANA", basura).status_code == 400
    assert panel.cfg["player_profiles"][0]["avatar_url"] == FOTO_A


def test_jugador_desconocido_y_sin_sesion(panel):
    assert _poner(panel, "NADIE", FOTO_B).status_code == 404
    anonimo = TestClient(main.app)
    assert _poner(anonimo, "ANA", "").status_code == 403
    assert panel.cfg["player_profiles"][0]["avatar_url"] == FOTO_A


def test_con_la_mision_congelada_no_se_toca(panel):
    panel.cfg["mision_congelada"] = {"desde": "2026-12-07T10:00:00+01:00"}
    assert _poner(panel, "ANA", "").status_code == 423
    assert panel.cfg["player_profiles"][0]["avatar_url"] == FOTO_A
