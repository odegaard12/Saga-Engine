# -*- coding: utf-8 -*-
"""4/12: «Cerrar clasificación» común (individual y equipos). Quien no ha acabado queda como no terminado, las pantallas
finales pasan a definitiva, se puede reabrir, el reinicio del ensayo lo reabre y un final real que llega después de la
cola entra y rehace la clasificación."""
import os
import tempfile
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-cierre-"))

import main  # noqa: E402
from backend.app.runtime import equipos  # noqa: E402
from test_equipos import _admin, _avanzar, _formar, _jugador, mision  # noqa: E402,F401


def _cerrar(admin, cerrada=True):
    r = admin.post("/api/admin/equipos", json={"accion": "cerrar", "cerrada": cerrada})
    assert r.status_code == 200, r.text
    return r.json()


def _latido(j):
    main.HEARTBEAT_LAST_SEEN_BY_KEY.clear()
    r = _jugador(j).post("/api/heartbeat", json={"user": j, "equipo_campos": True})
    assert r.status_code == 200, r.text
    return r.json()


def test_sin_equipos_se_cierra_y_reabre_y_el_movil_lo_sabe(mision):
    admin = _admin()
    estado = _cerrar(admin)
    assert estado["cierre"]["cerrada"] and estado["cierre"]["cerrada_ms"] > 0
    assert estado["cierre"]["jugadores"] == 6 and estado["cierre"]["acabados"] == 0
    assert _latido("Ana").get("clasificacion_cerrada") is True
    assert _jugador("Ana").get("/api/game/Ana").json().get("clasificacion_cerrada") is True
    estado = _cerrar(admin, False)
    assert not estado["cierre"]["cerrada"]
    assert "clasificacion_cerrada" not in _latido("Ana")


def test_con_equipos_el_mismo_cierre_hace_definitiva_la_de_equipos(mision):
    admin = _admin()
    _formar(admin)
    clasif = _cerrar(admin)["clasificacion"]
    assert clasif["cerrada"] and clasif["definitiva"]
    assert main.load_config().get("equipos", {}).get("cerrada") in (None, False)


def test_un_cierre_guardado_dentro_de_los_equipos_sigue_contando():
    cfg = {"equipos": {"lista": [{"id": "a"}, {"id": "b"}], "cerrada": True, "cerrada_ms": 5}}
    assert equipos.cierre(cfg) == {"cerrada": True, "cerrada_ms": 5}
    assert equipos.cierre(equipos.poner_cierre(cfg, False, 0)) == {"cerrada": False, "cerrada_ms": 0}


def test_el_reinicio_del_ensayo_reabre_el_cierre_comun(mision):
    admin = _admin()
    _avanzar(_jugador("Ana"), "Ana", 0)
    _cerrar(admin)
    r = admin.post("/api/admin/profile-action", json={"profile_id": "Ana", "action": "reset_profile"})
    assert r.status_code == 200, r.text
    assert not equipos.cierre(main.load_config())["cerrada"]


def test_tras_cerrar_el_final_real_que_llega_de_la_cola_entra_y_rehace_la_clasificacion(mision):
    admin = _admin()
    _formar(admin)
    for j in ("Ana", "Bea", "Cris", "Dani", "Eva"):
        cli = _jugador(j)
        for n in range(3):
            _avanzar(cli, j, n)
    # Fran acabó sin red: aún no consta. Se cierra.
    antes = _cerrar(admin)["clasificacion"]
    ria = next(f for f in antes["equipos"] if f["id"] == "ria")
    assert ria["terminados"] == 2

    hace = lambda m: (datetime.now(timezone.utc) - timedelta(minutes=m)).isoformat().replace("+00:00", "Z")  # noqa: E731
    eventos = [{
        "client_event_id": f"fran-{n}", "type": "node_completed", "source": "offline_queue", "node_id": str(201 + n),
        "payload": {"code": "OK", "level_before": n, "time_spent_ms": 20_000, "penalty_ms": 0,
                    "local_created_at": hace(30 - n * 5), "offline_at_creation": True,
                    "evidence": {"v": 1, "via": "juego"}},
    } for n in (0, 2)]
    # El cofre (nodo 2 de la ruta, índice 1) se supera con su combinación: se da por hecho con el avance en línea.
    fran = _jugador("Fran")
    r = fran.post("/api/events/sync", json={"user": "Fran", "events": eventos[:1]})
    assert r.status_code == 200 and r.json()["events"][0]["status"] == "synced", r.text
    _avanzar(fran, "Fran", 1)
    r = fran.post("/api/events/sync", json={"user": "Fran", "events": eventos[1:]})
    assert r.json()["events"][0]["status"] == "synced", r.text

    despues = admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["clasificacion"]
    ria = next(f for f in despues["equipos"] if f["id"] == "ria")
    assert ria["terminados"] == 3 and despues["cerrada"]
    yo = _latido("Ana")
    assert yo.get("clasificacion_cerrada") is True


def test_con_la_mision_congelada_se_puede_cerrar_pero_no_cambiar_equipos(mision, monkeypatch):
    from backend.app.routers import admin as panel

    monkeypatch.setattr(panel, "mision_congelada_desde", lambda main: "2026-12-04T10:00:00+00:00")
    admin = _admin()
    assert _cerrar(admin)["cierre"]["cerrada"]
    assert _formar(admin).status_code == 423


def test_el_panel_tiene_un_solo_boton_de_cierre_con_confirmacion():
    from pathlib import Path

    texto = (Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin" / "components" / "EquiposPanel.tsx").read_text(encoding="utf-8")
    assert texto.count("void cerrar(") == 1 and 'data-panel="cierre-clasificacion"' in texto
    assert "window.confirm(" in texto.split("const cerrar = async", 1)[1][:600]
