# -*- coding: utf-8 -*-
"""Trampas fuera de los minijuegos (4/12).

- Un latido con `source: "manual"` ya no pone al jugador en modo prueba: eso sólo con la sesión del panel.
- La marca de reinicio de la mochila (`reset_at`) sólo la sube el panel: el móvil que la sube a «ahora» antes de cada
  avance dejaba el tiempo observado de cada nodo en ~1 s.
"""
import os
import tempfile
import time

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-trampas-fuera-"))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.routers import game as game_router  # noqa: E402


def _cliente(monkeypatch):
    monkeypatch.setattr(main, "require_player_session", lambda *a, **k: None)
    monkeypatch.setattr(main, "exigir_ser_del_grupo", lambda *a, **k: None)
    monkeypatch.setattr(main, "enforce_player_rate_limit", lambda *a, **k: None)
    main.HEARTBEAT_LAST_SEEN_BY_KEY.clear()
    app = FastAPI()
    app.include_router(game_router.router)
    return TestClient(app)


def _jugador():
    perfiles = main.get_player_profiles(main.load_config())
    assert perfiles
    return perfiles[0].get("id")


def test_latido_manual_sin_panel_no_es_modo_prueba(monkeypatch):
    cliente = _cliente(monkeypatch)
    user = _jugador()
    game_router._MANUAL_SIN_PANEL.discard(user)
    r = cliente.post("/api/heartbeat", json={"user": user, "lat": 42.6, "lon": -8.7, "source": "manual"})
    assert r.status_code == 200
    assert not main.es_modo_prueba(user)
    assert main.get_live_position(user).get("source") != "manual"
    motivos = [n["reason"] for n in main.list_anti_cheat_suspicions(user).get(user) or []]
    assert "manual_gps_outside_test_mode" in motivos


def test_latido_manual_con_la_sesion_del_panel_si_es_modo_prueba(monkeypatch):
    cliente = _cliente(monkeypatch)
    user = _jugador()
    monkeypatch.setattr(main, "verify_admin_session_token", lambda token: True)
    r = cliente.post("/api/heartbeat", json={"user": user, "lat": 42.6, "lon": -8.7, "source": "manual"})
    assert r.status_code == 200
    assert main.es_modo_prueba(user)
    # Vuelta a GPS real para no dejar el modo prueba puesto a los demás tests.
    main.HEARTBEAT_LAST_SEEN_BY_KEY.clear()
    cliente.post("/api/heartbeat", json={"user": user, "lat": 42.6, "lon": -8.7, "source": "player"})


def test_el_movil_no_sube_la_marca_de_reinicio():
    user = "trampa_reset"
    main.save_player_inventory(user, {"user": user, "items": [], "updated_at": ""})
    ahora = int(time.time() * 1000)
    main.save_player_inventory(user, {"user": user, "items": [], "reset_at": ahora - 1000, "updated_at": ""})
    assert main.player_progress_reset_at(user) == 0
    # El panel sí.
    main.save_player_inventory(user, {"user": user, "items": [], "reset_at": ahora, "progress_reset_at": ahora}, desde_admin=True)
    assert main.player_progress_reset_at(user) == ahora
    # Y el móvil que repite la marca del servidor no la mueve.
    main.save_player_inventory(user, {"user": user, "items": [], "reset_at": ahora, "updated_at": ""})
    assert main.player_progress_reset_at(user) == ahora
