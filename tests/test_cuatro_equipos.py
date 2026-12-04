# -*- coding: utf-8 -*-
"""4/12: de 2 a 4 equipos (con 15 jugadores, 4 equipos de 3-4). Reparto, clasificación, «peor por nodo» sólo con
equipos iguales, el cofre de grupo y el panel, con 8, 12 y 15 jugadores."""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-cuatro-eq-"))

import pytest  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import cerradura, equipos  # noqa: E402
from test_equipos import SESION_ADMIN, _ruta  # noqa: E402

CUATRO = [{"nombre": n} for n in ("Faro", "Castro", "Ría", "Muíño")]


def _eq4(asignacion, modo="media"):
    return equipos.normalizar({"lista": CUATRO, "modo": modo, "asignacion": asignacion})


@pytest.mark.parametrize("n, tamanos", [(8, [2, 2, 2, 2]), (12, [3, 3, 3, 3]), (15, [3, 4, 4, 4])])
def test_reparto_equilibrado_con_cuatro(n, tamanos):
    ids = [f"j{i}" for i in range(n)]
    eq = _eq4(equipos.repartir(ids, [e["id"] for e in _eq4({})["lista"]], semilla=7))
    assert len(eq["lista"]) == 4 and len(eq["asignacion"]) == n
    assert sorted(list(eq["asignacion"].values()).count(e["id"]) for e in eq["lista"]) == tamanos
    # «Peor por nodo» sólo si los cuatro son iguales.
    assert equipos.equipos_iguales(eq) == (len(set(tamanos)) == 1)


def test_un_quinto_equipo_no_entra():
    eq = equipos.normalizar({"lista": CUATRO + [{"nombre": "Quinto"}]})
    assert [e["nombre"] for e in eq["lista"]] == ["Faro", "Castro", "Ría", "Muíño"]
    assert len({e["color"] for e in eq["lista"]}) == 4


@pytest.mark.parametrize("n", [8, 12, 15])
def test_clasificacion_con_cuatro_equipos(n):
    ids = [f"j{i}" for i in range(n)]
    lista = _eq4({})["lista"]
    asignacion = equipos.repartir(ids, [e["id"] for e in lista], semilla=3)
    eq = _eq4(asignacion, modo="peor")
    # Cada jugador tarda 10 s más en cada nodo según su equipo: el primer equipo gana.
    orden = {e["id"]: i for i, e in enumerate(lista)}
    jug = [{"user": j, "nombre": j, "equipo": asignacion[j], "nivel": 2, "terminado": True,
            "tiempos": {0: 1000 + orden[asignacion[j]] * 10_000, 1: 1000}, "total_ms": 2000 + orden[asignacion[j]] * 10_000,
            "al_dia": True, "visto_ms": 0} for j in ids]
    r = equipos.clasificar(eq, jug, 2, 0)
    assert r["definitiva"] and len(r["equipos"]) == 4
    assert [f["id"] for f in r["equipos"]] == [e["id"] for e in lista]
    assert r["modo"] == ("media" if n == 15 else "peor")
    assert sum(len(f["miembros"]) for f in r["equipos"]) == n


@pytest.mark.parametrize("miembros", [3, 4])
def test_cofre_de_grupo_reparte_las_tres_cerraduras_entre_tres_o_cuatro(miembros):
    grupo = [f"m{i}" for i in range(miembros)]
    reparto = cerradura.cerraduras(grupo)
    assert len(reparto) == 3 and all(reparto)
    assert sorted(m for c in reparto for m in c) == grupo


@pytest.fixture
def ocho(monkeypatch, tmp_path):
    from ruta_de_proba import preparar_mision

    preparar_mision(monkeypatch, tmp_path)
    main.save_stages(main.STAGES_DB, _ruta())
    jug = [f"J{i}" for i in range(15)]
    con_fecha = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {
        **con_fecha(), "players": jug,
        "player_profiles": [{"id": j, "display_name": j, "mode": "solo", "members": [j]} for j in jug],
    })
    guardada = {}
    monkeypatch.setattr(main, "save_config", lambda cfg: guardada.update(cfg))
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    monkeypatch.setattr(main, "admin_request_authorized",
                        lambda request, data=None: request.cookies.get(main.ADMIN_SESSION_COOKIE) == SESION_ADMIN)
    from fastapi.testclient import TestClient

    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, SESION_ADMIN)
    return c, jug, guardada


def test_el_panel_guarda_cuatro_equipos_y_rechaza_cinco(ocho):
    admin, jug, guardada = ocho
    asignacion = equipos.repartir(jug, ["faro", "castro", "ria", "muino"], semilla=1)
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {"lista": CUATRO, "asignacion": asignacion}})
    assert r.status_code == 200, r.text
    assert len(guardada["equipos"]["lista"]) == 4 and len(guardada["equipos"]["asignacion"]) == 15
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        "lista": CUATRO, "modo": "peor", "asignacion": asignacion}})
    assert r.status_code == 400 and r.json()["detail"] == "peor_desigual"
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {"lista": CUATRO + [{"nombre": "Quinto"}]}})
    assert r.status_code == 400 and r.json()["detail"] == "numero_de_equipos"
