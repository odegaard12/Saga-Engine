# -*- coding: utf-8 -*-
"""25/11/2026: «Quitar a todos» una pieza (el espejo de «Regalar a todos») y «Quitar» desde la ficha del jugador.

- `POST /api/admin/desbloqueos/retirar` con `{todos: true, clave}`: UNA operación con su `op_id` (un reintento sin
  cobertura no repite nada; el mismo `op_id` con otra pieza es un 409).
- Lo quitado desaparece de lo que lee el móvil (`/api/desbloqueos/{id}` y la carga de la partida) y sigue así al volver a
  pedirlo; se puede volver a dar.
- Dar, quitar y estrellas suben la revisión de cada jugador tocado (runtime/cambios_del_jugador.py): su móvil se entera
  en segundos. Un reintento repetido no la sube.

Misión sintética de tests/ruta_de_proba.py (a través de test_desbloqueables); nada de datos reales.
"""
import os
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-quitar-ropa-"))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import cambios_del_jugador  # noqa: E402
from test_desbloqueables import DOS, UNO, _activar, sitio  # noqa: E402,F401 - `sitio` es la fixture

PIEZA = "item:casco"
FRONT = Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin"


def _lo_que_ve(usuario):
    cliente = TestClient(main.app)
    juego = cliente.get(f"/api/game/{usuario.replace(' ', '%20')}").json()
    tienda = cliente.get(f"/api/desbloqueos/{usuario.replace(' ', '%20')}").json()
    return set(tienda["mios"]), set(juego["desbloqueos"]["mios"])


def test_quitar_a_todos_una_pieza_y_el_movil_deja_de_verla(sitio):  # noqa: F811
    _activar(sitio, [])
    r = sitio.post("/api/admin/desbloqueos/conceder", json={"todos": True, "claves": [PIEZA], "op_id": "op-dar-todos-1"})
    assert r.status_code == 200 and set(r.json()["concedidos"]) >= {UNO, DOS}
    for usuario in (UNO, DOS):
        tienda, juego = _lo_que_ve(usuario)
        assert PIEZA in tienda and PIEZA in juego

    antes = {u: cambios_del_jugador.rev(u) for u in (UNO, DOS)}
    cuerpo = {"todos": True, "clave": PIEZA, "motivo": "prueba", "op_id": "op-quitar-todos-1"}
    r = sitio.post("/api/admin/desbloqueos/retirar", json=cuerpo)
    assert r.status_code == 200, r.text
    assert set(r.json()["retirados"]) >= {UNO, DOS} and r.json()["etiqueta"]
    despues = {u: cambios_del_jugador.rev(u) for u in (UNO, DOS)}
    assert all(despues[u] != antes[u] for u in (UNO, DOS)), "el móvil tiene que enterarse ya, no en el próximo latido"

    for usuario in (UNO, DOS):
        tienda, juego = _lo_que_ve(usuario)
        assert PIEZA not in tienda and PIEZA not in juego, usuario
        # Y sigue así al volver a pedirlo (otra sesión, otra lectura del almacén).
        assert PIEZA not in _lo_que_ve(usuario)[0]

    # Un reintento (la respuesta se perdió sin cobertura) no repite nada ni vuelve a avisar.
    r = sitio.post("/api/admin/desbloqueos/retirar", json=cuerpo)
    assert r.status_code == 200 and r.json().get("repetida") is True
    assert {u: cambios_del_jugador.rev(u) for u in (UNO, DOS)} == despues
    # El mismo op_id con otra pieza no es un reintento.
    otro = sitio.post("/api/admin/desbloqueos/retirar", json={**cuerpo, "clave": "item:gaita"})
    assert otro.status_code == 409

    # Se puede volver a dar.
    sitio.post("/api/admin/desbloqueos/conceder", json={"todos": True, "claves": [PIEZA]})
    assert PIEZA in _lo_que_ve(UNO)[0]


def test_quitar_a_todos_sin_nadie_que_la_tenga_no_toca_a_nadie(sitio):  # noqa: F811
    _activar(sitio, [])
    antes = cambios_del_jugador.rev(UNO)
    r = sitio.post("/api/admin/desbloqueos/retirar", json={"todos": True, "clave": PIEZA})
    assert r.status_code == 200 and r.json()["retirados"] == []
    assert cambios_del_jugador.rev(UNO) == antes
    assert sitio.post("/api/admin/desbloqueos/retirar", json={"todos": True, "clave": "no:existe"}).status_code == 400


def test_dar_quitar_y_estrellas_a_uno_suben_su_revision(sitio):  # noqa: F811
    _activar(sitio, [])
    for peticion in (
        ("/api/admin/desbloqueos/conceder", {"jugadores": [UNO], "claves": [PIEZA]}),
        ("/api/admin/desbloqueos/retirar", {"jugador": UNO, "clave": PIEZA}),
        ("/api/admin/estrellas", {"jugadores": [UNO], "cantidad": 3}),
    ):
        antes = cambios_del_jugador.rev(UNO)
        assert sitio.post(peticion[0], json=peticion[1]).status_code == 200
        assert cambios_del_jugador.rev(UNO) != antes, peticion[0]
    assert PIEZA not in _lo_que_ve(UNO)[0]


def test_el_panel_quita_a_todos_por_la_cola_y_la_ficha_quita_lo_que_tiene():
    acciones = (FRONT / "lib" / "accionesDeVestuario.ts").read_text(encoding="utf-8")
    bloque = acciones[acciones.index("export function quitarPiezaATodos"):acciones.index("/** `profileId` null")]
    assert "lanzarOperacion(" in bloque and "opId: nuevoOpId()" in bloque and "cuerpo: { todos: true, clave, motivo }" in bloque
    panel = (FRONT / "components" / "vestuario" / "DesbloqueablesPanel.tsx").read_text(encoding="utf-8")
    assert panel.count("Quitar a todos") >= 2 and "quitarPiezaATodos(clave" in panel
    assert "window.confirm(" in panel[panel.index("async function quitarATodos"):panel.index("if (!datos) {")]
    hoja = (FRONT / "components" / "HojaDar.tsx").read_text(encoding="utf-8")
    assert "Dar o quitar a {nombre}" in hoja and "quitarPieza(profileId, nombre, p.clave, p.nombre)" in hoja
    assert "peligro={verbo === 'Quitar'}" in hoja
    assert "<strong>Dar o quitar…</strong>" in (FRONT / "components" / "FichaDeCampo.tsx").read_text(encoding="utf-8")
