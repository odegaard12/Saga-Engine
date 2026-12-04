# -*- coding: utf-8 -*-
"""Panel «¿Listo para salir?» (30/11): el parte de preparación por la cola y el panel por diferencias.

- El parte llega por `/api/events/sync` (la cola de siempre) con la hora en que se midió, aunque suba mucho después.
- Idempotente: el mismo parte dos veces, o uno viejo que llega tarde, no pisan el más nuevo.
- El panel pide sólo diferencias (`since`): sin cambios, la respuesta es la hora y poco más.
- Cambiar la misión cambia `mr` (el panel pone en ámbar los partes de antes).
- «Lo he visto en su móvil» es idempotente por `op_id`.
La parte del móvil (cola sin red, sin duplicar, sin despertar) y las cuentas de colores van en tests/js/listos_panel.cjs.
"""
import json
import os
import tempfile
import time
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-listos-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import listos as _listos  # noqa: E402

PERFILES = [{"id": f"J{i}", "display_name": f"Jugador {i}", "avatar_url": ""} for i in range(3)]


def _iso(minutos_atras):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutos_atras)).isoformat().replace("+00:00", "Z")


def parte(cid, minutos_atras=0, **datos):
    base = {"v": "6.13.0", "mr": "R1", "a": 100, "m": 100, "t": 100, "z": 18, "mc": 1, "pj": 0, "s": 1,
            "pu": 1, "pc": 1, "pm": 1, "ps": 1}
    return {"client_event_id": cid, "type": "preparacion", "source": "preparacion",
            "payload": {**base, **datos, "local_created_at": _iso(minutos_atras)}}


@pytest.fixture
def mundo(monkeypatch, tmp_path):
    monkeypatch.setenv("SAGA_STORAGE_BACKEND", "sqlite")
    monkeypatch.setenv("SAGA_SQLITE_DB", str(tmp_path / "saga.sqlite3"))
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "EVENT_LOG_DB", str(tmp_path / "events.json"))
    monkeypatch.setattr(main, "POSITIONS_DB", str(tmp_path / "positions.json"))
    monkeypatch.setattr(main, "MATCH_LOG_DB", str(tmp_path / "match_log.sqlite3"))
    monkeypatch.setattr(main, "get_player_profiles", lambda cfg=None: PERFILES)
    monkeypatch.setattr(main, "resolve_known_player_profile",
                        lambda user, cfg=None: next((p for p in PERFILES if p["id"] == user), None))
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    revision = {"v": "R1-xxxxxxxxxxxxxxxx"}
    monkeypatch.setattr(main, "mission_revision", lambda cfg=None, stages_rev=None: revision["v"])
    monkeypatch.setattr(_listos, "_CONTACTO", {})
    main.clear_player_rate_limits()
    main.clear_admin_sessions()

    panel = TestClient(main.app)
    panel.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())

    def movil(user):
        c = TestClient(main.app)
        token = main.player_session_security.create_player_session_token(
            user, ttl_seconds=3600, secret=main.get_session_signing_secret()
        )
        c.cookies.set(main.PLAYER_SESSION_COOKIE, token)
        return c

    return {"panel": panel, "movil": movil, "revision": revision}


def subir(c, user, *eventos):
    main.clear_player_rate_limits()
    r = c.post("/api/events/sync", json={"user": user, "events": list(eventos),
                                         "client_sent_at_ms": int(time.time() * 1000)})
    assert r.status_code == 200, r.text
    return r.json()


def test_el_parte_llega_por_la_cola_con_la_hora_en_que_se_midio(mundo):
    r = subir(mundo["movil"]("J0"), "J0", parte("p-1", minutos_atras=40))
    assert r["events"][0]["status"] == "synced"
    j = mundo["panel"].post("/api/admin/listos", json={}).json()
    assert [n for _, n in j["jug"]] == ["Jugador 0", "Jugador 1", "Jugador 2"]
    (fila,) = j["f"]
    assert fila["i"] == 0 and fila["d"]["a"] == 100 and fila["d"]["v"] == "6.13.0"
    # Medido hace 40 min (hora del móvil), aunque llegue ahora.
    assert abs(fila["t"] - (time.time() * 1000 - 40 * 60_000)) < 5_000
    # Y su llegada cuenta como contacto (hace 0 s).
    assert any(c[0] == 0 and c[1] <= 1 for c in j["c"])
    # Sin fila en el histórico de eventos ni en el Registro: sólo el último parte.
    assert not [e for e in main.list_events(main.EVENT_LOG_DB) if e.get("type") == "preparacion"]


def test_es_idempotente_y_un_parte_viejo_no_pisa_al_nuevo(mundo):
    c = mundo["movil"]("J1")
    subir(c, "J1", parte("p-nuevo", minutos_atras=5, a=100))
    subir(c, "J1", parte("p-nuevo", minutos_atras=5, a=100))  # respuesta perdida: se repite igual
    subir(c, "J1", parte("p-viejo", minutos_atras=30, a=40))  # llega tarde uno de antes
    doc = main.load_document(os.path.join(main.DATA_DIR, "preparacion.json"), "preparacion", {})
    assert doc["j"]["J1"]["d"]["a"] == 100
    assert list(doc["j"]) == ["J1"]


def test_el_panel_solo_trae_lo_que_cambio(mundo):
    p = mundo["panel"]
    primera = p.post("/api/admin/listos", json={}).json()
    # 03/12: `pk` = la entrada y la salida (clave sí/no, salida): sólo vuelve si cambian.
    since = {"since": primera["s"], "h": primera["h"], "mr": primera["mr"], "pk": primera["pk"]}
    quieta = p.post("/api/admin/listos", json=since).json()
    assert set(quieta) == {"s"}, quieta  # nada cambió: sólo la hora
    assert len(json.dumps(quieta)) < 40

    subir(mundo["movil"]("J2"), "J2", parte("p-2", minutos_atras=1, t=64))
    cambio = p.post("/api/admin/listos", json={**since, "since": quieta["s"]}).json()
    assert [f["i"] for f in cambio["f"]] == [2] and cambio["f"][0]["d"]["t"] == 64
    assert [c[0] for c in cambio["c"]] == [2]
    assert "jug" not in cambio and "mr" not in cambio


def test_el_latido_cuenta_como_contacto(mundo):
    main.upsert_live_position_for_user("J0", {"last_seen": int(time.time()) - 120, "gps_status": "ok"})
    j = mundo["panel"].post("/api/admin/listos", json={}).json()
    (c,) = [c for c in j["c"] if c[0] == 0]
    assert 119 <= c[1] <= 122
    assert not [c for c in j["c"] if c[0] == 1]  # J1 nunca conectó: sin contacto


def test_cambiar_la_mision_cambia_mr_y_dice_desde_cuando(mundo):
    p = mundo["panel"]
    primera = p.post("/api/admin/listos", json={}).json()
    assert primera["mr"] == "R1-xxxxxxxxxxxxx" and primera["mc"] == 0
    mundo["revision"]["v"] = "R2-yyyyyyyyyyyyyyyy"
    segunda = p.post("/api/admin/listos", json={"since": primera["s"], "h": primera["h"], "mr": primera["mr"]}).json()
    assert segunda["mr"] == "R2-yyyyyyyyyyyyy"
    assert abs(segunda["mc"] - time.time()) < 5


def test_lo_he_visto_es_idempotente_por_op_id(mundo):
    p = mundo["panel"]
    hora = int(time.time() * 1000) - 60_000
    r1 = p.post("/api/admin/listos/visto", json={"user": "J1", "hora_ms": hora, "op_id": "op-1"}).json()
    r2 = p.post("/api/admin/listos/visto", json={"user": "J1", "hora_ms": hora + 5, "op_id": "op-1"}).json()
    assert r1 == {"status": "ok", "repetida": False, "vi": hora}
    assert r2["repetida"] is True and r2["vi"] == hora
    assert p.post("/api/admin/listos/visto", json={"user": "NADIE", "op_id": "x"}).status_code == 404
    (fila,) = p.post("/api/admin/listos", json={}).json()["f"]
    assert fila == {"i": 1, "vi": hora}


def test_sin_sesion_de_panel_no_se_ve_nada(mundo):
    assert TestClient(main.app).post("/api/admin/listos", json={}).status_code == 403
    assert TestClient(main.app).post("/api/admin/listos/visto", json={"user": "J0"}).status_code == 403


def test_el_parte_se_limpia(mundo):
    sucio = parte("p-s", a=250, z="18", pu=None, mr="R1" * 20, otra="no")
    subir(mundo["movil"]("J0"), "J0", sucio)
    (fila,) = mundo["panel"].post("/api/admin/listos", json={}).json()["f"]
    assert fila["d"]["a"] == 100 and fila["d"]["z"] == 18 and fila["d"]["pu"] is None
    assert len(fila["d"]["mr"]) == 16 and "otra" not in fila["d"]
