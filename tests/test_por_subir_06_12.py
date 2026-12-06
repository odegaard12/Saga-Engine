# -*- coding: utf-8 -*-
"""06/12: el latido dice cuántos avances tiene el móvil sin subir; el panel lo enseña (estado en vivo y cierre de la
clasificación) para no cerrar con alguien a medio subir tras una caída del servidor."""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-por-subir-"))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.routers import admin as admin_router  # noqa: E402
from backend.app.routers import equipos as equipos_router  # noqa: E402
from backend.app.runtime import live_positions  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402


def _latir(cliente, **datos):
    main.HEARTBEAT_LAST_SEEN_BY_KEY.clear()  # el servidor ignora latidos a menos de 2 s del anterior
    return cliente.post("/api/heartbeat", json={"gps_status": "unavailable", **datos})


def _estado():
    return {p["user"]: p for p in admin_router._estado_de_la_mision(main)["profiles"]}


def test_el_latido_anota_lo_pendiente_y_el_panel_lo_ve(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    perfiles = [{"id": "PLAYER 1", "display_name": "Ana"}, {"id": "PLAYER 2", "display_name": "Luis"}]
    con = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {**con(), "player_profiles": perfiles})
    monkeypatch.setattr(main, "require_player_session", lambda *a, **k: None)
    monkeypatch.setattr(main, "exigir_ser_del_grupo", lambda *a, **k: None)
    monkeypatch.setattr(main, "enforce_player_rate_limit", lambda *a, **k: None)
    monkeypatch.setattr(main, "match_log_display_name", lambda user, profile=None: {"PLAYER 1": "Ana"}.get(user, user))
    live_positions.POR_SUBIR.clear()
    cliente = TestClient(main.app)

    assert _latir(cliente, user="PLAYER 1", por_subir=3).status_code == 200
    # Un móvil viejo (sin el campo) no rompe nada; basura tampoco cuenta.
    _latir(cliente, user="PLAYER 2")
    _latir(cliente, user="PLAYER 2", por_subir="x")

    estado = _estado()
    assert estado["PLAYER 1"]["por_subir"] == 3 and "por_subir" not in estado["PLAYER 2"]
    assert "por_subir" in admin_router._CAMPOS_DE_FICHA
    assert equipos_router._acabados(main, main.load_config())["por_subir"] == [{"nombre": "Ana", "n": 3}]

    # La cola se vació: el siguiente latido dice 0 y deja de salir.
    _latir(cliente, user="PLAYER 1", por_subir=0)
    assert "por_subir" not in _estado()["PLAYER 1"]
    assert equipos_router._acabados(main, main.load_config())["por_subir"] == []
