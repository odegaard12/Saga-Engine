# -*- coding: utf-8 -*-
"""03/12: las acciones críticas del panel con cobertura mínima (lado del servidor).

El organizador: «el botón de quitar clave y de iniciar, los botones críticos, deben funcionar con una cobertura mínima,
enviando solo unos pocos kilobytes, pero ultra rápido». Aquí, con el servidor de verdad:

- cada acción crítica es UNA petición, con su respuesta ya completa (no hace falta releer nada) y por debajo del
  presupuesto de bytes (PRESUPUESTO_*: si una acción crece, este test falla);
- reintentar con el mismo `op_id` (respuesta perdida) no repite nada, tampoco al quitar la clave: un reintento tardío no
  quita la clave NUEVA que el organizador pusiera entretanto;
- dar la salida la pone a la hora del servidor (un móvil con el reloj mal no la deja en el futuro);
- «¿Listo para salir?» trae el estado de la entrada (`pk`) sólo cuando cambia;
- con la clave fijada por el entorno (SAGA_CLAVE_TEMPORAL) quitarla dura hasta el reinicio: el panel lo sabe y lo avisa.
La cola del panel (sin red, cortes a mitad, recargas) está en tests/js/criticos_03_12.cjs (test_criticos_js_03_12.py).
"""
import json
import os
import tempfile
import time
import uuid

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-criticos-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import listos as _listos  # noqa: E402
from backend.app.runtime import mission_schedule  # noqa: E402

#: Bytes del cuerpo JSON que manda el panel en una acción crítica (sin cabeceras HTTP, que son ~400 B más).
PRESUPUESTO_PETICION_B = 400
#: Bytes del cuerpo JSON de la respuesta, SIN comprimir (con gzip viaja menos de la mitad).
PRESUPUESTO_RESPUESTA_B = 2048
CLAVE = "Prueba-Kx7q-Pv93"


@pytest.fixture
def panel(monkeypatch, tmp_path):
    main.clear_admin_sessions()
    main.ADMIN_LOGIN_ATTEMPTS.clear()
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    monkeypatch.setattr(main, "ADMIN_OPS_DB", str(tmp_path / "admin_ops.json"))
    monkeypatch.setattr(main, "TIMERS_DB", str(tmp_path / "timers.json"))
    monkeypatch.setattr(main, "MISSION_AUTH_DB", str(tmp_path / "mission_auth.json"))
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "CLAVE_TEMPORAL", "")
    monkeypatch.setattr(_listos, "_CONTACTO", {})
    cfg = {"site_name": "Prueba", "players": ["CRI_A", "CRI_B"], "mission_launch_at": "2099-01-01T10:00:00+01:00"}
    monkeypatch.setattr(main, "load_config", lambda: dict(cfg))
    monkeypatch.setattr(main, "save_config", lambda nuevo: (cfg.clear(), cfg.update(nuevo)))
    perfiles = [{"id": "CRI_A", "display_name": "Ana", "avatar_url": ""}, {"id": "CRI_B", "display_name": "Beto", "avatar_url": ""}]
    monkeypatch.setattr(main, "get_player_profiles", lambda cfg=None: perfiles)
    monkeypatch.setattr(main, "get_runtime_stages", lambda: [{"id": f"n{i}", "presentation": {"title": f"Nodo {i}"}} for i in range(6)])
    niveles = {}
    monkeypatch.setattr(main, "get_player_progress_level", lambda user, default=0: niveles.get(user, default))
    monkeypatch.setattr(main, "load_player_progress", lambda *a, **k: dict(niveles))

    def _poner(user, level, penalty_ms=0, desde_admin=False, **k):
        niveles[user] = level
        if penalty_ms:
            main.add_player_penalty(user, penalty_ms)

    monkeypatch.setattr(main, "set_player_progress_level", _poner)
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())
    c.niveles = niveles
    c.cfg = cfg
    main.set_mission_password(CLAVE)
    return c


def _op():
    return "op-" + uuid.uuid4().hex[:24]


def _mandar(panel, ruta, cuerpo):
    """Una sola petición, como la manda la cola del panel; devuelve (respuesta, bytes de ida, bytes de vuelta)."""
    crudo = json.dumps(cuerpo, separators=(",", ":"))
    r = panel.post(ruta, content=crudo, headers={"Content-Type": "application/json"})
    return r, len(crudo.encode()), len(r.content)


ACCIONES = {
    "quitar la clave": ("/api/admin/accion-de-mision", lambda: {"accion": "quitar_clave"}),
    "dar la salida": ("/api/admin/accion-de-mision", lambda: {"accion": "salida"}),
    "+1 min": ("/api/admin/jugador/tiempo", lambda: {"profile_id": "CRI_A", "segundos": 60}),
    "+30 s": ("/api/admin/jugador/tiempo", lambda: {"profile_id": "CRI_A", "segundos": 30}),
    "nodo adelante con su tiempo": ("/api/admin/profile-action", lambda: {
        "profile_id": "CRI_A", "action": "level_next", "tiempo_modo": "cifra", "tiempo_ms": 240000, "nivel_antes": 0}),
    "nodo atrás": ("/api/admin/profile-action", lambda: {"profile_id": "CRI_A", "action": "level_prev", "nivel_antes": 1}),
    "dar objeto": ("/api/admin/profile-action", lambda: {"profile_id": "CRI_A", "action": "give_item:llave_de_prueba", "quantity": 1}),
    "terminar la partida": ("/api/admin/profile-action", lambda: {"profile_id": "CRI_B", "action": "mark_finished", "nivel_antes": 0}),
    "lo he visto en su móvil": ("/api/admin/listos/visto", lambda: {"user": "CRI_A", "hora_ms": int(time.time() * 1000)}),
}


@pytest.mark.parametrize("nombre", list(ACCIONES))
def test_cada_accion_critica_es_una_ida_y_vuelta_de_pocos_bytes_e_idempotente(panel, nombre):
    ruta, cuerpo = ACCIONES[nombre]
    datos = {**cuerpo(), "op_id": _op()}
    r, ida, vuelta = _mandar(panel, ruta, datos)
    assert r.status_code == 200, r.text
    assert not r.json().get("repetida")
    assert ida <= PRESUPUESTO_PETICION_B, f"{nombre}: la petición pesa {ida} B (máximo {PRESUPUESTO_PETICION_B})"
    assert vuelta <= PRESUPUESTO_RESPUESTA_B, f"{nombre}: la respuesta pesa {vuelta} B (máximo {PRESUPUESTO_RESPUESTA_B})"
    antes = (dict(panel.niveles), dict(panel.cfg), main.mission_gate_enabled())
    # La respuesta se perdió y la cola reintenta con el MISMO op_id: no se repite nada.
    r2, _, _ = _mandar(panel, ruta, datos)
    assert r2.status_code == 200 and r2.json()["repetida"] is True, r2.text
    assert (dict(panel.niveles), dict(panel.cfg), main.mission_gate_enabled()) == antes


def test_quitar_la_clave_trae_todo_lo_que_el_panel_necesita_sin_releer(panel):
    r, _, _ = _mandar(panel, "/api/admin/accion-de-mision", {"accion": "quitar_clave", "op_id": _op()})
    d = r.json()
    assert d["mission_pass_enabled"] is False and d["mission_pass_from_env"] is False
    assert d["mission_launch_at"] == panel.cfg["mission_launch_at"]
    assert not main.mission_gate_enabled()


def test_un_reintento_tardio_no_quita_la_clave_nueva(panel):
    op = _op()
    _mandar(panel, "/api/admin/accion-de-mision", {"accion": "quitar_clave", "op_id": op})
    # El organizador, mientras, pone otra clave (Ajustes); luego llega el reintento de la cola con el op_id de antes.
    main.set_mission_password("Otra-Clave-Zt48w")
    r, _, _ = _mandar(panel, "/api/admin/accion-de-mision", {"accion": "quitar_clave", "op_id": op})
    assert r.json()["repetida"] is True
    assert main.mission_gate_enabled() and main.check_mission_password("Otra-Clave-Zt48w")
    # Y contesta el estado de ahora (con clave), no el anotado: el panel no puede enseñar «entrada abierta».
    assert r.json()["mission_pass_enabled"] is True


def test_la_salida_va_a_la_hora_del_servidor(panel):
    r, _, _ = _mandar(panel, "/api/admin/accion-de-mision", {"accion": "salida", "op_id": _op(), "at": "2099-12-31T00:00:00Z"})
    momento = mission_schedule.parse_launch_at(r.json()["mission_launch_at"])
    assert momento is not None and abs(momento.timestamp() - time.time()) < 5
    assert panel.cfg["mission_launch_at"] == r.json()["mission_launch_at"]


def test_accion_desconocida_o_sin_sesion(panel):
    assert panel.post("/api/admin/accion-de-mision", json={"accion": "borrar_todo"}).status_code == 400
    assert TestClient(main.app).post("/api/admin/accion-de-mision", json={"accion": "quitar_clave"}).status_code == 403
    assert main.mission_gate_enabled()


def test_listos_trae_la_puerta_solo_cuando_cambia(panel):
    primera = panel.post("/api/admin/listos", json={}).json()
    # 04/12: con el código de salida detrás (ver test_salida_sin_cobertura_04_12.py).
    assert primera["pk"].startswith("1|2099-01-01T10:00:00+01:00|")
    quieta = panel.post("/api/admin/listos", json={"since": primera["s"], "h": primera["h"], "mr": primera["mr"], "pk": primera["pk"]}).json()
    assert "pk" not in quieta
    _mandar(panel, "/api/admin/accion-de-mision", {"accion": "quitar_clave", "op_id": _op()})
    otra = panel.post("/api/admin/listos", json={"since": quieta["s"], "h": primera["h"], "mr": primera["mr"], "pk": primera["pk"]}).json()
    assert otra["pk"].startswith("0|")


def test_clave_del_entorno_quitarla_dura_hasta_el_reinicio_y_se_avisa(panel, monkeypatch):
    monkeypatch.setattr(main, "CLAVE_TEMPORAL", CLAVE)
    assert panel.post("/api/admin/listos", json={}).json()["pk"].startswith("2|")
    r, _, _ = _mandar(panel, "/api/admin/accion-de-mision", {"accion": "quitar_clave", "op_id": _op()})
    assert r.json()["mission_pass_enabled"] is False and r.json()["mission_pass_from_env"] is True
    assert not main.mission_gate_enabled()
    # Reinicio del servidor: el entorno vuelve a poner su clave.
    main.ensure_mission_auth()
    assert main.mission_gate_enabled() and main.check_mission_password(CLAVE)
    guardar = panel.post("/api/admin/save-config", json={"config": {"mission_pass": ""}}).json()
    assert guardar["mission_pass_from_env"] is True
