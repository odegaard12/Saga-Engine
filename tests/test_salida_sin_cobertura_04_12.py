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
    monkeypatch.setattr(main, "MATCH_LOG_DB", str(tmp_path / "match_log.sqlite3"))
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
        {"id": i, "title": f"Nodo {i}", "content": "", "lat": 42.6 + i / 1000, "lon": -3.7 - i / 1000, "radius": 25,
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
    mundo["jugador"].post("/api/heartbeat", json={"user": "PLAYER 1", "lat": 42.6, "lon": -3.7, "accuracy": 5})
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


# ---------------------------------------------------------------- 24/12: la hora de verdad de la salida


def _dar_la_salida(mundo, **mas):
    cuerpo = {"accion": "salida", "op_id": "op-" + uuid.uuid4().hex[:20], **mas}
    r = mundo["panel"].post("/api/admin/accion-de-mision", json=cuerpo)
    assert r.status_code == 200, r.text
    return datetime.fromisoformat(mundo["cfg"]["mission_launch_at"])


def _hace(**t):
    return datetime.now(timezone.utc) - timedelta(**t)


def _cerca(a, b):
    return abs((a - b).total_seconds()) < 20


def test_dada_sin_cobertura_cuenta_desde_que_se_pulso_y_no_desde_que_llego(mundo):
    assert _cerca(_dar_la_salida(mundo, hace_ms=40 * 60_000), _hace(minutes=40))


@pytest.mark.parametrize("hace_ms", [None, "x", -5000, {}, 0])
def test_sin_espera_o_con_un_valor_raro_la_salida_es_ahora(mundo, hace_ms):
    assert _cerca(_dar_la_salida(mundo, hace_ms=hace_ms), _hace())


def test_la_espera_tiene_tope(mundo):
    assert _cerca(_dar_la_salida(mundo, hace_ms=10**18), _hace(hours=12))


def test_una_salida_que_ya_paso_hoy_no_se_retrasa(mundo):
    """Estaba puesta para las 10:00; a las 9:50 se pulsa sin red, o se pulsa a las 10:20: lo jugado desde antes vale."""
    mundo["cfg"]["mission_launch_at"] = _hace(minutes=30).isoformat()
    assert _cerca(_dar_la_salida(mundo, hace_ms=10 * 60_000), _hace(minutes=30))
    assert _cerca(_dar_la_salida(mundo, hace_ms=45 * 60_000), _hace(minutes=45))


def test_la_salida_de_otro_dia_no_vale_para_hoy(mundo):
    mundo["cfg"]["mission_launch_at"] = _hace(days=2).isoformat()
    assert _cerca(_dar_la_salida(mundo), _hace())


def test_el_movil_recibe_la_hora_con_su_zona(mundo):
    """Sin zona cada móvil la leía en la SUYA: con una antena de otro país la cortina se abría a otra hora."""
    pide = lambda: mundo["jugador"].get("/api/config").json()["mission_launch_at"]  # noqa: E731
    for puesta, sale in (("2027-02-14T10:00", "2027-02-14T10:00:00+01:00"), ("2027-07-14T10:00", "2027-07-14T10:00:00+02:00"),
                         ("2027-02-14T10:00+01:00", "2027-02-14T10:00+01:00"), ("2027-02-14T09:00:00Z", "2027-02-14T09:00:00Z"),
                         ("", ""), (None, "")):
        mundo["cfg"]["mission_launch_at"] = puesta
        assert pide() == sale, puesta


def test_lo_apuntado_en_casa_antes_de_la_salida_no_se_guarda(mundo):
    """La víspera, en modo avión, el móvil apunta dónde está; si la cola sube con la partida en marcha, eso no se guarda."""
    mundo["cfg"]["mission_launch_at"] = _hace(hours=1).isoformat()
    ms = lambda **t: int(_hace(**t).timestamp() * 1000)  # noqa: E731
    muestras = [{"t": ms(days=2, minutes=i), "lat": 41.1111, "lon": -4.1111, "acc": 8, "src": "real"} for i in range(5)]
    muestras.append({"t": ms(minutes=10), "lat": 42.6011, "lon": -3.7011, "acc": 8, "src": "real"})
    cid = "track-" + uuid.uuid4().hex
    main.clear_player_rate_limits()
    r = mundo["jugador"].post("/api/events/sync", json={"user": "PLAYER 1", "events": [
        {"client_event_id": cid, "type": "position_track", "payload": {"samples": muestras, "sample_count": 6}}]})
    assert r.json()["accepted"] == 1, r.text
    guardado = str(main.list_events(main.EVENT_LOG_DB)) + str(main.match_log_list_timeline(user="PLAYER 1"))
    assert "42.6011" in guardado and "41.1111" not in guardado


def test_cambiar_la_hora_en_ajustes_despierta_a_quien_espera(mundo):
    clave = cambios_del_jugador._clave("PLAYER 1")
    antes = cambios_del_jugador._revisiones.get(clave, 0)
    r = mundo["panel"].post("/api/admin/save-config", json={"config": {"mission_launch_at": "2099-01-01T10:00:00+01:00"}})
    assert r.status_code == 200, r.text
    assert cambios_del_jugador._revisiones.get(clave, 0) > antes
    antes = cambios_del_jugador._revisiones.get(clave, 0)
    mundo["panel"].post("/api/admin/save-config", json={"config": {"mission_launch_at": "2099-01-01T10:00:00+01:00"}})
    assert cambios_del_jugador._revisiones.get(clave, 0) == antes, "sin cambio de hora no se despierta a nadie"
