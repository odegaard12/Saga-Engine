# -*- coding: utf-8 -*-
"""PIN de jugador de punta a punta (07/12): lo que pasa el día de la ruta, por las mismas rutas que usan el panel y
el móvil. Todo en un directorio temporal: no toca ningún PIN ni dato real.

Reparto desde el panel, entrada buena y mala, fallos con prisa que no bloquean, bloqueo, pase que sobrevive a cerrar la
app, PIN olvidado o móvil perdido (incluso con el jugador ya bloqueado), equipos, y el avance ganado sin pase que se
reenvía al volver a entrar.
"""
import os
import tempfile
import time

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-pin-extremo-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import pines_jugador  # noqa: E402
from test_equipos import JUG, _admin, _avanzar, _formar, mision  # noqa: E402,F401


@pytest.fixture
def con_pines(mision, monkeypatch):
    """La misión de equipos con la tabla de PIN en el directorio temporal y PBKDF2 rápido (sólo en la prueba)."""
    real = main.admin_auth_security.hash_password
    monkeypatch.setattr(main.admin_auth_security, "hash_password",
                        lambda password, salt=None, iterations=1000: real(password, salt=salt, iterations=iterations))
    monkeypatch.setattr(main, "PLAYER_PINS_DB", str(mision / "player_pins.json"))
    monkeypatch.setattr(pines_jugador, "INTENTOS", {})
    return mision


def _repartir(admin):
    r = admin.post("/api/admin/player-pins", json={"accion": "generar"})
    assert r.status_code == 200, r.text
    return r.json()["nuevos"]


def _entrar(cliente, jugador, pin):
    return cliente.post("/api/jugador/entrar", json={"user": jugador, "pin": pin})


def _malo(pin):
    return "000000" if pin != "000000" else "111111"


def _movil_con_sesion(jugador, pin):
    c = TestClient(main.app)
    assert _entrar(c, jugador, pin).status_code == 200
    return c


def test_reparto_desde_el_panel_se_ve_una_vez_y_no_se_guarda_en_claro(con_pines):
    admin = _admin()
    estado = admin.post("/api/admin/player-pins", json={"accion": "estado"}).json()
    assert estado["activos"] is False and estado["nuevos"] == {}
    pines = _repartir(admin)
    assert sorted(pines) == sorted(JUG) and all(len(p) == 6 and p.isdigit() for p in pines.values())
    guardado = (con_pines / "player_pins.json").read_text(encoding="utf-8") if (con_pines / "player_pins.json").exists() else ""
    assert not any(p in guardado for p in pines.values())
    # Ni el estado ni un segundo «generar» (dos pulsaciones) vuelven a enseñarlos ni los cambian.
    estado = admin.post("/api/admin/player-pins", json={"accion": "estado"}).json()
    assert estado["activos"] and estado["sin_pin"] == [] and estado["nuevos"] == {}
    assert _repartir(admin) == {}
    assert _entrar(TestClient(main.app), "Ana", pines["Ana"]).status_code == 200
    # Sólo el organizador reparte.
    assert TestClient(main.app).post("/api/admin/player-pins", json={"accion": "generar", "todos": True}).status_code == 403


def test_pin_bueno_y_malo_y_formas_de_escribirlo(con_pines):
    pines = _repartir(_admin())
    c = TestClient(main.app)
    assert _entrar(c, "Ana", _malo(pines["Ana"])).status_code == 403
    assert c.get("/api/state/Ana").status_code == 403
    # Pegado desde un mensaje, con espacios o guiones: sólo cuentan las cifras.
    p = pines["Ana"]
    assert _entrar(c, "Ana", f"{p[:3]} {p[3:]}").status_code == 200
    assert c.get("/api/state/Ana").status_code == 200
    # El pase de Ana no sirve para ser Bea.
    assert c.get("/api/state/Bea").status_code == 403
    assert _entrar(TestClient(main.app), "Ana", "").status_code == 403
    assert _entrar(TestClient(main.app), "Nadie", p).status_code == 403


def test_dos_fallos_con_prisa_no_bloquean_y_acertar_limpia_la_cuenta(con_pines):
    pines = _repartir(_admin())
    c = TestClient(main.app)
    for _ in range(4):
        assert _entrar(c, "Ana", _malo(pines["Ana"])).status_code == 403
    assert _entrar(c, "Ana", pines["Ana"]).status_code == 200
    # Acertar empieza la cuenta de cero: otros cuatro fallos siguen sin bloquear.
    for _ in range(4):
        assert _entrar(c, "Ana", _malo(pines["Ana"])).status_code == 403
    assert _entrar(c, "Ana", pines["Ana"]).status_code == 200


def test_el_bloqueo_de_un_jugador_no_toca_a_los_demas_de_la_misma_red(con_pines):
    pines = _repartir(_admin())
    c = TestClient(main.app)  # misma IP para todos: la wifi de la salida
    for _ in range(5):
        _entrar(c, "Ana", _malo(pines["Ana"]))
    assert _entrar(c, "Ana", pines["Ana"]).status_code == 429
    for j in JUG[1:]:
        assert _entrar(c, j, pines[j]).status_code == 200, j


def test_pin_olvidado_con_el_jugador_ya_bloqueado_se_arregla_con_un_pin_nuevo(con_pines):
    """Ana falla cinco veces (guantes, prisa), queda bloqueada, y el organizador le da un PIN nuevo: tiene que poder
    entrar YA con el nuevo, no esperar diez minutos más con el PIN bueno delante."""
    admin = _admin()
    pines = _repartir(admin)
    c = TestClient(main.app)
    for _ in range(5):
        _entrar(c, "Ana", _malo(pines["Ana"]))
    assert _entrar(c, "Ana", pines["Ana"]).status_code == 429
    nuevo = admin.post("/api/admin/player-pins", json={"accion": "generar", "ids": ["Ana"]}).json()["nuevos"]["Ana"]
    assert _entrar(c, "Ana", nuevo).status_code == 200


def test_movil_perdido_el_pin_viejo_y_su_sesion_dejan_de_valer_y_los_demas_siguen(con_pines):
    admin = _admin()
    pines = _repartir(admin)
    perdido = _movil_con_sesion("Ana", pines["Ana"])
    bea = _movil_con_sesion("Bea", pines["Bea"])
    time.sleep(1.1)  # el pase y el PIN nuevo se fechan en segundos enteros
    nuevo = admin.post("/api/admin/player-pins", json={"accion": "generar", "ids": ["Ana"]}).json()["nuevos"]["Ana"]
    assert perdido.get("/api/state/Ana").status_code == 403
    assert perdido.get("/api/game/Ana").status_code == 403
    assert _entrar(TestClient(main.app), "Ana", pines["Ana"]).status_code == 403  # quien lo encontró no entra con el viejo
    assert bea.get("/api/state/Bea").status_code == 200
    ana = _movil_con_sesion("Ana", nuevo)
    assert ana.get("/api/state/Ana").status_code == 200


def test_el_pase_sobrevive_a_cerrar_la_app_y_a_reiniciar_el_servidor(con_pines):
    pines = _repartir(_admin())
    c = _movil_con_sesion("Ana", pines["Ana"])
    cookie = c.cookies.get(main.PLAYER_SESSION_COOKIE)
    assert cookie
    # «Cerrar la app»: otro cliente con sólo la cookie guardada (el navegador la conserva 30 días).
    reabierto = TestClient(main.app)
    reabierto.cookies.set(main.PLAYER_SESSION_COOKIE, cookie)
    assert reabierto.get("/api/jugador/sesion", params={"user": "Ana"}).status_code == 200
    assert reabierto.get("/api/state/Ana").status_code == 200
    # Reinicio del servidor: los PIN y la clave de firma están en disco, no en memoria; el bloqueo sí es de memoria.
    pines_jugador.INTENTOS.clear()
    assert reabierto.get("/api/state/Ana").status_code == 200


def test_quitar_los_pines_devuelve_la_entrada_por_nombre_y_los_pases_valen(con_pines):
    admin = _admin()
    pines = _repartir(admin)
    c = _movil_con_sesion("Ana", pines["Ana"])
    assert admin.post("/api/admin/player-pins", json={"accion": "quitar"}).status_code == 200
    assert c.get("/api/state/Ana").status_code == 200
    nuevo = TestClient(main.app)
    assert nuevo.get("/api/game/Bea").status_code == 200


def test_con_equipos_el_pin_no_cambia_el_reparto_ni_la_tabla_del_equipo(con_pines):
    admin = _admin()
    assert _formar(admin).status_code == 200
    rev = admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["rev"]
    pines = _repartir(admin)
    ana = _movil_con_sesion("Ana", pines["Ana"])
    bea = _movil_con_sesion("Bea", pines["Bea"])
    for c, j in ((ana, "Ana"), (bea, "Bea")):
        assert c.get(f"/api/game/{j}").status_code == 200
    tabla = ana.post("/api/heartbeat", json={"user": "Ana", "equipo": True}).json()["team"]
    assert {p["user"]: p.get("equipo") for p in tabla["profiles"]}["Dani"] == "ria"
    assert ana.get("/api/equipos/clasificacion").json()["activos"]
    assert TestClient(main.app).get("/api/equipos/clasificacion").status_code in (401, 403)
    time.sleep(1.1)
    admin.post("/api/admin/player-pins", json={"accion": "generar", "ids": ["Bea"]})
    main.HEARTBEAT_LAST_SEEN_BY_KEY.clear()
    assert admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["rev"] == rev
    assert ana.post("/api/heartbeat", json={"user": "Ana", "equipo": True}).status_code == 200
    assert bea.post("/api/heartbeat", json={"user": "Bea", "equipo": True}).status_code == 403


def test_nodo_ganado_sin_pase_no_se_pierde_se_reenvia_al_volver_a_entrar(con_pines):
    """El móvil gana un nodo, el pase ya no vale (PIN cambiado): el servidor dice 403 y no apunta nada (la cola del
    móvil lo guarda y reintenta). Con el PIN nuevo, el MISMO envío entra una sola vez."""
    admin = _admin()
    pines = _repartir(admin)
    ana = _movil_con_sesion("Ana", pines["Ana"])
    time.sleep(1.1)
    nuevo = admin.post("/api/admin/player-pins", json={"accion": "generar", "ids": ["Ana"]}).json()["nuevos"]["Ana"]
    cuerpo = {"user": "Ana", "code": "OK", "level_before": 0, "time_spent_ms": 20_000, "penalty_ms": 0,
              "evidence": {"v": 1, "via": "juego"}}
    assert ana.post("/api/advance", json=cuerpo).status_code == 403
    assert main.get_player_progress_level("Ana", 0) == 0
    assert _entrar(ana, "Ana", nuevo).status_code == 200
    assert _avanzar(ana, "Ana", 0)["status"] == "ok"
    assert main.get_player_progress_level("Ana", 0) == 1
    repetido = ana.post("/api/advance", json=cuerpo)
    assert main.get_player_progress_level("Ana", 0) == 1 and repetido.status_code in (200, 409)
