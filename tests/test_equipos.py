# -*- coding: utf-8 -*-
"""Equipos (2-3) y su clasificación (30/11).

Puras: el cálculo de la clasificación de equipos (media, peor por nodo, estimación con la mediana, quien no acaba, el
reparto al azar). Con el servidor: el panel de equipos (validación, congelado con la misión, cerrar la clasificación), lo
que se baja el móvil (sus equipos), la etiqueta de equipo en la tabla del latido y la clasificación de equipos, sólo para
quien juega.
"""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-equipos-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import equipos  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

SESION_ADMIN = "sesion-admin-equipos"
NODO_COFRE = 202

# ---------------------------------------------------------------------------
# Clasificación por equipos (pura)
# ---------------------------------------------------------------------------

EQ = {"lista": [{"id": "a", "nombre": "A", "color": "#000000"}, {"id": "b", "nombre": "B", "color": "#ffffff"}],
      "modo": "media", "asignacion": {}, "cerrada": False}


def _j(user, equipo, tiempos, terminado=None, al_dia=True, extra=0):
    nivel = len(tiempos)
    return {"user": user, "nombre": user, "equipo": equipo, "nivel": nivel, "terminado": bool(terminado),
            "tiempos": dict(enumerate(tiempos)), "total_ms": sum(tiempos) + extra, "al_dia": al_dia, "visto_ms": 0}


def test_media_del_equipo_con_tamanos_distintos_y_todos_acabados_es_definitiva():
    jug = [_j("a1", "a", [10, 10], True), _j("a2", "a", [30, 30], True),
           _j("b1", "b", [20, 20], True), _j("b2", "b", [20, 20], True), _j("b3", "b", [20, 20], True)]
    r = equipos.clasificar(EQ, jug, 2, 1000)
    assert r["definitiva"]
    assert [(f["id"], f["tiempo_ms"], f["puesto"]) for f in r["equipos"]] == [("a", 40, 1), ("b", 40, 2)] or \
        [f["tiempo_ms"] for f in r["equipos"]] == [40, 40]
    assert {f["id"]: f["al_dia"] for f in r["equipos"]} == {"a": 2, "b": 3}


def test_sin_cambios_la_clasificacion_es_identica_y_da_304():
    """Sin la hora dentro, el mismo estado da el mismo cuerpo: el ETag contesta 304 al sondeo de 30 s."""
    jug = [_j("a1", "a", [10, 10], True), _j("b1", "b", [20, 20], False)]
    assert equipos.clasificar(EQ, jug, 2, 1000) == equipos.clasificar(EQ, jug, 2, 99_000)


def test_el_tiempo_devuelto_resta_tambien_en_la_de_equipos():
    """05/12: lo devuelto por fallos de la app (o un ajuste negativo del panel) baja `total_ms`; la de equipos lo
    ignoraba (`max(0, …)`) y un equipo podía ir por detrás aunque sus jugadores fuesen por delante en la individual."""
    jug = [_j("a1", "a", [30, 30], True, extra=-20), _j("b1", "b", [25, 25], True)]
    r = equipos.clasificar(EQ, jug, 2, 0)
    assert {f["id"]: f["tiempo_ms"] for f in r["equipos"]} == {"a": 40, "b": 50}
    assert r["equipos"][0]["id"] == "a"
    r = equipos.clasificar({**EQ, "modo": "peor"}, jug, 2, 0)
    assert {f["id"]: f["tiempo_ms"] for f in r["equipos"]} == {"a": 40, "b": 50}


def test_peor_por_nodo_va_al_ritmo_del_mas_lento():
    jug = [_j("a1", "a", [10, 50], True), _j("a2", "a", [40, 10], True),
           _j("b1", "b", [30, 30], True), _j("b2", "b", [20, 20], True)]
    r = equipos.clasificar({**EQ, "modo": "peor"}, jug, 2, 0)
    assert r["modo"] == "peor"
    tiempos = {f["id"]: f["tiempo_ms"] for f in r["equipos"]}
    assert tiempos == {"a": 40 + 50, "b": 60}


def test_peor_por_nodo_solo_con_equipos_iguales_y_si_no_cuenta_la_media():
    jug = [_j("a1", "a", [10, 50], True), _j("a2", "a", [40, 10], True), _j("b1", "b", [30, 30], True)]
    r = equipos.clasificar({**EQ, "modo": "peor"}, jug, 2, 0)
    assert r["modo"] == "media"
    assert {f["id"]: f["tiempo_ms"] for f in r["equipos"]} == {"a": 55, "b": 60}
    assert equipos.equipos_iguales({**EQ, "asignacion": {"x": "a", "y": "b"}})
    assert not equipos.equipos_iguales({**EQ, "asignacion": {"x": "a", "y": "a", "z": "b"}})
    assert not equipos.equipos_iguales({**EQ, "asignacion": {"x": "a"}})


def test_provisional_estima_con_la_mediana_y_no_premia_al_que_va_por_detras():
    # «b» lleva un nodo de tres; «a» los tres. Sin estimar, «b» parecería mejor (60 < 100).
    jug = [_j("a1", "a", [20, 40, 40], True), _j("b1", "b", [60], False, al_dia=False),
           _j("c1", "", [20, 40, 40], True)]
    r = equipos.clasificar(EQ, jug, 3, 0)
    assert not r["definitiva"]
    b = next(f for f in r["equipos"] if f["id"] == "b")
    assert b["tiempo_ms"] == 60 + 40 + 40 and b["estimado"]
    assert b["faltan"] == [{"user": "b1", "nombre": "b1", "visto_ms": 0, "nodo": 2}]
    assert [f["id"] for f in r["equipos"]] == ["a", "b"]


def test_no_acabar_nunca_sale_mejor_que_ir_lento_ni_que_el_mas_lento():
    # Al cerrar, el que no acaba paga max(mediana + 2 min, el más lento + 1 min) en cada nodo que le falta.
    lento = 10 * 60 * 1000
    jug = [_j("a1", "a", [1000, lento], True), _j("a2", "a", [1000], False),
           _j("b1", "b", [1000, 2000], True), _j("b2", "b", [1000, 3000], True)]
    r = equipos.clasificar({**EQ, "cerrada": True}, jug, 2, 0)
    assert r["definitiva"] and r["cerrada"]
    a = next(f for f in r["equipos"] if f["id"] == "a")
    # a2 paga el más lento (10 min) + 1 min en el nodo 2: peor que haberlo hecho en 10 min.
    assert a["tiempo_ms"] == round(((1000 + lento) + (1000 + lento + 60_000)) / 2)


def test_equipo_de_una_persona_y_equipo_vacio():
    jug = [_j("a1", "a", [10], True)]
    r = equipos.clasificar(EQ, jug, 1, 0)
    assert [(f["id"], f["tiempo_ms"]) for f in r["equipos"]] == [("a", 10), ("b", None)]


def test_reparto_al_azar_equilibrado_y_normalizar_rechaza_basura():
    reparto = equipos.repartir([f"j{i}" for i in range(14)], ["x", "y", "z"], semilla=3)
    cuenta = sorted(list(reparto.values()).count(e) for e in "xyz")
    assert cuenta == [4, 5, 5]
    n = equipos.normalizar({"lista": [{"nombre": "Uno", "color": "rojo"}], "asignacion": {"p": "uno"}})
    assert n["lista"] == [] and n["asignacion"] == {}
    n = equipos.normalizar({"lista": [{"nombre": "Uno"}, {"nombre": "Uno"}], "modo": "x",
                            "asignacion": {"p": "uno", "q": "nada"}}, ["p", "q"])
    assert [e["id"] for e in n["lista"]] == ["uno", "uno-2"] and n["modo"] == "media"
    assert n["asignacion"] == {"p": "uno"}


# ---------------------------------------------------------------------------
# Con el servidor
# ---------------------------------------------------------------------------

JUG = ["Ana", "Bea", "Cris", "Dani", "Eva", "Fran"]


def _ruta():
    base = {"lat": 40.5, "lon": -3.5, "radius": 25}
    return [
        {"id": 201, "title": "Paso", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
        {"id": NODO_COFRE, "title": "Cofre", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "cerradura_tres_llaves"}}, "config": {}},
        {"id": 203, "title": "Fin", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
    ]


@pytest.fixture
def mision(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    main.save_stages(main.STAGES_DB, _ruta())
    con_fecha = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {
        **con_fecha(), "players": list(JUG),
        "player_profiles": [{"id": j, "display_name": j, "mode": "solo", "members": [j]} for j in JUG],
    })
    for j in JUG:
        main.set_player_progress_level(j, 0)
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    monkeypatch.setattr(main, "admin_request_authorized",
                        lambda request, data=None: request.cookies.get(main.ADMIN_SESSION_COOKIE) == SESION_ADMIN)
    monkeypatch.setattr(main, "REGISTRO_ANALISIS_DB", str(tmp_path / "registro_analisis.sqlite3"))
    monkeypatch.setattr(main, "ADVANCE_RATE_LIMIT_MAX", 10_000)
    monkeypatch.setattr(main, "EVENT_SYNC_RATE_LIMIT_MAX", 10_000)
    main.clear_player_rate_limits()
    return tmp_path


def _admin():
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, SESION_ADMIN)
    return c


def _jugador(j):
    c = TestClient(main.app)
    assert c.get(f"/api/game/{j}").status_code == 200
    return c


def _formar(admin, asignacion=None, forzar=False, n=2):
    lista = [{"nombre": "Faro"}, {"nombre": "Ría"}, {"nombre": "Castro"}][:n]
    asignacion = asignacion or {"Ana": "faro", "Bea": "faro", "Cris": "faro", "Dani": "ria", "Eva": "ria", "Fran": "ria"}
    return admin.post("/api/admin/equipos", json={"accion": "guardar", "forzar": forzar,
                                                  "equipos": {"lista": lista, "modo": "media", "asignacion": asignacion}})


def _avanzar(cliente, j, nivel, evidencia=None, penalty_ms=0):
    r = cliente.post("/api/advance", json={"user": j, "code": "OK", "level_before": nivel, "time_spent_ms": 20_000,
                                           "penalty_ms": penalty_ms, "evidence": evidencia or {"v": 1, "via": "juego"}})
    assert r.status_code == 200 and r.json()["status"] == "ok", r.text
    return r.json()


def test_panel_valida_forma_y_congela_los_equipos_con_la_mision(mision):
    admin = _admin()
    assert admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["equipos"]["lista"] == []
    malo = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {"lista": [{"nombre": "Solo"}]}})
    assert malo.status_code == 400 and malo.json()["detail"] == "numero_de_equipos"
    malo = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        "lista": [{"nombre": "A"}, {"nombre": "B"}], "asignacion": {"Nadie": "a"}}})
    assert malo.status_code == 400 and malo.json()["detail"] == "jugador_desconocido"
    assert TestClient(main.app).post("/api/admin/equipos", json={"accion": "ver"}).status_code == 403
    ok = _formar(admin)
    assert ok.status_code == 200 and len(ok.json()["equipos"]["lista"]) == 2 and not ok.json()["bloqueados"]

    _avanzar(_jugador("Ana"), "Ana", 0)
    cambio = _formar(admin, {"Ana": "ria", "Bea": "faro", "Cris": "faro", "Dani": "ria", "Eva": "ria", "Fran": "faro"})
    assert cambio.status_code == 409 and cambio.json()["detail"] == "bloqueados"
    # El modo de puntuar sí se puede cambiar; el reparto, sólo confirmando.
    modo = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        **ok.json()["equipos"], "modo": "peor"}})
    assert modo.status_code == 200 and modo.json()["equipos"]["modo"] == "peor"
    # «Peor por nodo» con equipos desiguales (3 y 2): no se acepta.
    desigual = admin.post("/api/admin/equipos", json={"accion": "guardar", "forzar": True, "equipos": {
        **ok.json()["equipos"], "modo": "peor",
        "asignacion": {"Ana": "faro", "Bea": "faro", "Cris": "faro", "Dani": "ria", "Eva": "ria"}}})
    assert desigual.status_code == 400 and desigual.json()["detail"] == "peor_desigual"
    forzado = _formar(admin, {"Ana": "ria", "Bea": "faro", "Cris": "faro", "Dani": "ria", "Eva": "ria", "Fran": "faro"},
                      forzar=True)
    assert forzado.status_code == 200 and forzado.json()["equipos"]["asignacion"]["Ana"] == "ria"
    cerrada = admin.post("/api/admin/equipos", json={"accion": "cerrar", "cerrada": True}).json()
    assert cerrada["clasificacion"]["cerrada"] and cerrada["clasificacion"]["definitiva"]


def test_el_movil_recibe_sus_equipos_y_la_clasificacion_es_solo_para_quien_juega(mision):
    _formar(_admin())
    ana = _jugador("Ana")
    datos = ana.get("/api/game/Ana").json()
    assert datos["equipos"]["mio"] == "faro" and {e["id"] for e in datos["equipos"]["lista"]} == {"faro", "ria"}
    # En la tabla de equipo, el equipo de cada uno (la etiqueta de la clasificación individual).
    tabla = ana.post("/api/heartbeat", json={"user": "Ana", "equipo": True}).json()["team"]
    assert {p["user"]: p.get("equipo") for p in tabla["profiles"]}["Dani"] == "ria"
    clasif = ana.get("/api/equipos/clasificacion").json()
    assert clasif["activos"] and [f["id"] for f in clasif["equipos"]] and not clasif["definitiva"]
    assert TestClient(main.app).get("/api/equipos/clasificacion").status_code in (401, 403)


def test_sin_equipos_nada_cambia_para_el_movil(mision):
    ana = _jugador("Ana")
    assert "equipos" not in ana.get("/api/game/Ana").json()
    assert ana.get("/api/equipos/clasificacion").json() == {"activos": False}


def test_la_pestana_de_equipos_pide_con_limite_de_tiempo():
    """05/12: sin límite, con poca cobertura la petición se colgaba minutos («Calculando…» sin fin y el ciclo parado)."""
    from pathlib import Path

    fuente = (Path(__file__).resolve().parent.parent / "frontend" / "src" / "player" / "components"
              / "ClasificacionDeEquipos.tsx").read_text(encoding="utf-8")
    assert "fetchConLimite(\n              '/api/equipos/clasificacion'" in fuente
    assert "await fetch(" not in fuente
