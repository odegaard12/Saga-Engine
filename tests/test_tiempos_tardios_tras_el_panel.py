# -*- coding: utf-8 -*-
"""04/12: el organizador pasa a alguien desde el panel («+1 nodo», «Terminar partida») mientras está sin cobertura y
luego sube de su cola lo que jugó de verdad. Antes se tiraba como eco (`already_advanced`) y se quedaba con el cobro
del salto y la marca «terminada por el panel». Ahora cuenta el tiempo real, si la evidencia vale.
"""
import os
import tempfile
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-tardios-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

J = "PLAYER 1"
SESION = "sesion-admin-tardios"
CODIGOS = ["OK", "SAGA_QR_1", "OK", "OK", "OK", "OK"]
IDS = ["101", "102", "103", "104", "105", "106"]


@pytest.fixture
def admin(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    con_fecha = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {
        **con_fecha(), "players": [J], "player_profiles": [{"id": J, "display_name": J, "mode": "solo", "members": [J]}],
    })
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    monkeypatch.setattr(main, "admin_request_authorized",
                        lambda request, data=None: request.cookies.get(main.ADMIN_SESSION_COOKIE) == SESION)
    monkeypatch.setattr(main, "ADMIN_OPS_DB", str(tmp_path / "ops.json"))
    monkeypatch.setattr(main, "ADVANCE_RATE_LIMIT_MAX", 10_000)
    monkeypatch.setattr(main, "EVENT_SYNC_RATE_LIMIT_MAX", 10_000)
    main.clear_player_rate_limits()
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, SESION)
    return c


def _hace(minutos):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutos)).isoformat().replace("+00:00", "Z")


def _avance(nivel, minutos, codigo=None):
    return {
        "client_event_id": f"tardio-{nivel}-{codigo or ''}",
        "type": "node_completed",
        "source": "offline_queue",
        "node_id": IDS[nivel],
        "payload": {
            "code": codigo or CODIGOS[nivel], "level_before": nivel, "time_spent_ms": 20_000, "penalty_ms": 0,
            "local_created_at": _hace(minutos), "offline_at_creation": True,
            "evidence": {"v": 1, "via": "qr" if nivel == 1 else "juego"},
        },
    }


def _sync(eventos):
    c = TestClient(main.app)
    assert c.get("/api/game/PLAYER%201").status_code == 200
    r = c.post("/api/events/sync", json={"user": J, "events": eventos})
    assert r.status_code == 200, r.text
    return r.json()["events"]


def _accion(admin, accion, **extra):
    r = admin.post("/api/admin/profile-action", json={"profile_id": J, "action": accion, **extra})
    assert r.status_code == 200, r.text


def _reloj():
    return main.load_player_timers().get(J) or {}


def test_mas_un_nodo_y_luego_llega_el_real_quita_el_cobro_y_cuenta_su_tiempo(admin):
    _accion(admin, "level_next", tiempo_modo="cifra", tiempo_ms=300_000)
    assert int(_reloj().get("penalties_ms") or 0) == 300_000

    (r,) = _sync([_avance(0, 10)])

    assert r["status"] == "synced", r
    assert main.get_player_progress_level(J, 0) == 1
    reloj = _reloj()
    assert int(reloj.get("penalties_ms") or 0) == 0, "el cobro del salto se queda aunque jugó el nodo"
    assert reloj["nodos"]["0"]["origen"] == "offline"
    assert main.get_player_total_time_ms(J) < 300_000


def test_terminar_partida_y_luego_llega_todo_deja_de_ser_terminada_por_el_panel(admin):
    _sync([_avance(n, 50 - n * 5) for n in range(4)])
    _accion(admin, "mark_finished", tiempo_modo="cifra", tiempo_ms=600_000)
    reloj = _reloj()
    assert reloj.get("terminada_por_panel") and int(reloj["penalties_ms"]) == 600_000
    fin_del_panel = int(reloj["finished_at"])

    (r,) = _sync([_avance(4, 20)])
    assert r["status"] == "synced"
    reloj = _reloj()
    # Aún le falta el último: el cobro de cifra fija cubre el tramo entero y se queda.
    assert reloj.get("terminada_por_panel") and int(reloj["penalties_ms"]) == 600_000

    (r,) = _sync([_avance(5, 15)])
    assert r["status"] == "synced"
    reloj = _reloj()
    assert not reloj.get("terminada_por_panel")
    assert int(reloj.get("penalties_ms") or 0) == 0
    assert int(reloj["finished_at"]) < fin_del_panel, "acabó cuando superó el último, no cuando pulsó el panel"


def test_el_avance_tardio_con_codigo_malo_no_quita_nada(admin):
    _accion(admin, "level_next", tiempo_modo="cifra", tiempo_ms=300_000)

    (r,) = _sync([_avance(0, 10, codigo="MALO")])

    assert (r["status"], r["error"]) == ("ignored", "already_advanced")
    assert int(_reloj().get("penalties_ms") or 0) == 300_000


def test_un_eco_de_un_nodo_jugado_sigue_siendo_eco(admin):
    _sync([_avance(0, 10)])
    (r,) = _sync([{**_avance(0, 10), "client_event_id": "otro"}])
    assert (r["status"], r["error"]) == ("ignored", "already_advanced")
