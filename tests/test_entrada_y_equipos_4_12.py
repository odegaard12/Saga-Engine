# -*- coding: utf-8 -*-
"""Entrada, PIN y equipos (4/12).

- Entrar como «Luis» da la sesión de «Luis», aunque otro jugador se llame «Luis» de nombre visible.
- El PIN de UN jugador (móvil perdido) se cambia sin tirar las sesiones de los demás.
- Dos dispositivos del organizador: guardar los equipos con un reparto viejo avisa en vez de pisar.
- El progreso de un jugador borrado no deja los equipos congelados.
"""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-entrada-equipos-"))

import main  # noqa: E402
from backend.app.runtime import equipos, live_positions, pines_jugador  # noqa: E402
from test_equipos import JUG, _admin, _formar, mision  # noqa: E402,F401


def test_el_id_exacto_gana_al_nombre_visible():
    cfg = {"player_profiles": [{"id": "p1", "display_name": "Luis"}, {"id": "Luis", "display_name": "Luis M."}]}
    assert live_positions.resolve_known_player_profile(cfg, "Luis")["id"] == "Luis"
    assert live_positions.resolve_known_player_profile(cfg, "p1")["id"] == "p1"


def test_pin_nuevo_para_uno_solo(mision):
    admin = _admin()
    r = admin.post("/api/admin/player-pins", json={"accion": "generar", "todos": True})
    assert r.status_code == 200 and len(r.json()["nuevos"]) == len(JUG)
    antes = {k: dict(v) for k, v in pines_jugador._pines().items()}
    r = admin.post("/api/admin/player-pins", json={"accion": "generar", "ids": ["Ana"]})
    assert r.status_code == 200
    assert list(r.json()["nuevos"]) == [main.normalize_player_session_user("Ana")]
    despues = pines_jugador._pines()
    clave_ana = main.normalize_player_session_user("Ana")
    assert despues[clave_ana]["hash"] != antes[clave_ana]["hash"]
    assert all(despues[k] == v for k, v in antes.items() if k != clave_ana), "los demás siguen con su PIN y su sesión"
    assert admin.post("/api/admin/player-pins", json={"accion": "generar", "ids": ["Nadie"]}).status_code == 404


def test_dos_dispositivos_no_se_pisan_los_equipos(mision):
    admin = _admin()
    assert _formar(admin).status_code == 200
    rev = admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["rev"]
    lista = [{"nombre": "Faro"}, {"nombre": "Ría"}]

    def guardar(asignacion, rev_):
        return admin.post("/api/admin/equipos", json={"accion": "guardar", "rev": rev_,
                                                      "equipos": {"lista": lista, "modo": "media", "asignacion": asignacion}})

    mueve_ana = {"Ana": "ria", "Bea": "faro", "Cris": "faro", "Dani": "ria", "Eva": "ria", "Fran": "faro"}
    r = guardar(mueve_ana, rev)
    assert r.status_code == 200, r.text
    # El otro dispositivo, con lo que cargó antes, mueve a Bea: ya no pisa lo de Ana.
    mueve_bea = {"Ana": "faro", "Bea": "ria", "Cris": "faro", "Dani": "ria", "Eva": "ria", "Fran": "faro"}
    r2 = guardar(mueve_bea, rev)
    assert r2.status_code == 409 and r2.json()["detail"] == "cambiado"
    assert admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["equipos"]["asignacion"]["Ana"] == "ria"
    # El reintento del guardado que ya entró (poca cobertura) no es un conflicto.
    assert guardar(mueve_ana, rev).status_code == 200


def test_progreso_de_un_jugador_borrado_no_congela_los_equipos(mision):
    assert not equipos.bloqueados(main)
    main.set_player_progress_level("YaNoEsta", 2)
    assert not equipos.bloqueados(main)
    main.set_player_progress_level("Ana", 1)
    assert equipos.bloqueados(main)
