# -*- coding: utf-8 -*-
"""04/12: descargar todo días antes y jugar el día de la ruta aunque en la salida no haya cobertura.

El flujo, con el servidor de verdad:
- antes de la salida el móvil se baja la misión ENTERA (los nodos con sus coordenadas): el día no le falta nada;
- antes de la salida no se guarda su posición (privacidad: quien prepara el móvil lo hace en casa);
- la configuración trae la sal y la huella del código de salida, NUNCA el código; el panel sí lo ve (para dictarlo);
- el código no cambia al mover la fecha ni al dar la salida;
- lo jugado antes de que el servidor sepa la salida se rechaza como reintentable y entra solo después de «Dar la salida»;
- «Dar la salida» despierta la escucha de cambios de cada jugador (los móviles con algo de red se enteran ya).
La parte del móvil (comprobar el código sin red, apuntarlo, la copia de la config) está en tests/js/salida_04_12.cjs.
"""
import hashlib
import os
import tempfile
import uuid
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-salida-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import cambios_del_jugador  # noqa: E402
from backend.app.runtime import codigo_de_salida  # noqa: E402

FUTURO = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat(timespec="seconds")


@pytest.fixture
def mundo(monkeypatch, tmp_path):
    monkeypatch.setenv("SAGA_STORAGE_BACKEND", "sqlite")
    monkeypatch.setenv("SAGA_SQLITE_DB", str(tmp_path / "saga.sqlite3"))
    monkeypatch.setenv("SECRET_KEY", "test-secret-key")
    for nombre, fichero in (("GAME_DB", "gamestate.json"), ("STAGES_DB", "stages.json"), ("EVENT_LOG_DB", "events.json"),
                            ("POSITIONS_DB", "positions.json"), ("INVENTORY_DB", "inventory.json"),
                            ("ADMIN_OPS_DB", "admin_ops.json"), ("MISSION_AUTH_DB", "mission_auth.json")):
        monkeypatch.setattr(main, nombre, str(tmp_path / fichero))
    base = main.load_config()
    cfg = {**base, "mission_launch_at": FUTURO, "players": ["PLAYER 1"]}
    cfg.pop("salida_codigo", None)
    monkeypatch.setattr(main, "load_config", lambda: dict(cfg))
    monkeypatch.setattr(main, "save_config", lambda nuevo: (cfg.clear(), cfg.update(nuevo)))
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    nodos = [
        {"id": i, "title": f"Nodo {i}", "content": "", "lat": 42.6 + i / 1000, "lon": -8.7 - i / 1000, "radius": 25,
         "answer": f"CODIGO{i}", "minigame": {"type": "signal_hunt", "config": {}}, "config": {}}
        for i in (1, 2, 3)
    ]
    main.save_stages(main.STAGES_DB, nodos)
    main.set_player_progress_level("PLAYER 1", 0)
    main.clear_player_rate_limits()
    main.clear_admin_sessions()
    jugador = TestClient(main.app)
    jugador.get("/api/game/PLAYER%201")
    panel = TestClient(main.app)
    panel.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())
    return {"cfg": cfg, "jugador": jugador, "panel": panel, "nodos": nodos}


def test_antes_de_la_salida_el_movil_se_baja_la_mision_entera_con_coordenadas(mundo):
    datos = mundo["jugador"].get("/api/game/PLAYER%201?offline_pack=true").json()
    nodos = datos.get("stages") or datos.get("mission", {}).get("stages") or []
    assert len(nodos) == 3
    assert all(isinstance(n.get("lat"), (int, float)) and isinstance(n.get("lon"), (int, float)) for n in nodos)


def test_antes_de_la_salida_no_se_guarda_la_posicion(mundo):
    main.clear_player_rate_limits()
    mundo["jugador"].post("/api/heartbeat", json={"user": "PLAYER 1", "lat": 42.6, "lon": -8.7, "accuracy": 5})
    pos = main.get_live_position("PLAYER 1") or {}
    assert pos.get("lat") is None and pos.get("lon") is None


def test_la_config_trae_la_huella_y_nunca_el_codigo(mundo):
    publica = mundo["jugador"].get("/api/config").json()
    clave = publica["salida_clave"]
    codigo = mundo["cfg"]["salida_codigo"]["codigo"]
    assert len(codigo) == 6 and codigo.isdigit()
    assert codigo not in str(publica)
    assert clave["h"] == hashlib.pbkdf2_hmac("sha256", codigo.encode(), bytes.fromhex(clave["s"]), clave["i"]).hex()
    # El panel sí lo ve, para dictarlo.
    assert mundo["panel"].post("/api/admin/listos", json={}).json()["pk"].endswith("|" + codigo)


def test_sin_fecha_de_salida_no_hay_codigo(mundo):
    mundo["cfg"]["mission_launch_at"] = ""
    assert mundo["jugador"].get("/api/config").json()["salida_clave"] is None


def test_el_codigo_no_cambia_al_mover_la_fecha_ni_al_dar_la_salida(mundo):
    h = mundo["jugador"].get("/api/config").json()["salida_clave"]["h"]
    mundo["cfg"]["mission_launch_at"] = "2099-01-01T10:00:00+01:00"
    assert mundo["jugador"].get("/api/config").json()["salida_clave"]["h"] == h
    r = mundo["panel"].post("/api/admin/accion-de-mision", json={"accion": "salida", "op_id": "op-" + uuid.uuid4().hex[:20]})
    assert r.json()["salida_codigo"] == mundo["cfg"]["salida_codigo"]["codigo"]
    assert mundo["jugador"].get("/api/config").json()["salida_clave"]["h"] == h


def test_lo_jugado_sin_red_entra_solo_cuando_el_servidor_sabe_la_salida(mundo):
    cid = "sin-red-" + uuid.uuid4().hex
    evento = {"user": "PLAYER 1", "events": [{"client_event_id": cid, "type": "node_completed", "node_id": "1",
                                               "payload": {"code": "CODIGO1", "level_before": 0}}]}
    main.clear_player_rate_limits()
    antes = mundo["jugador"].post("/api/events/sync", json=evento).json()["events"][0]
    assert antes["status"] == "failed" and antes["error"] == "mission_not_started_yet"
    assert main.get_player_progress_level("PLAYER 1", 0) == 0
    # El organizador da la salida (en cuanto su panel tiene red); la cola del móvil reintenta el MISMO evento.
    revision = cambios_del_jugador._revisiones.get(cambios_del_jugador._clave("PLAYER 1"), 0)
    mundo["panel"].post("/api/admin/accion-de-mision", json={"accion": "salida", "op_id": "op-" + uuid.uuid4().hex[:20]})
    assert cambios_del_jugador._revisiones.get(cambios_del_jugador._clave("PLAYER 1"), 0) > revision
    main.clear_player_rate_limits()
    despues = mundo["jugador"].post("/api/events/sync", json=evento).json()["events"][0]
    assert despues["status"] == "synced", despues
    assert main.get_player_progress_level("PLAYER 1", 0) == 1


def test_huella_del_modulo_es_estable():
    assert codigo_de_salida.huella("123456", "00" * 16, 1000) == hashlib.pbkdf2_hmac("sha256", b"123456", bytes(16), 1000).hex()
