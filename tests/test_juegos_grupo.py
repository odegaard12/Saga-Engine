# -*- coding: utf-8 -*-
"""Juegos de grupo ligeros (4/12): Semáforo de brazos y Contrabando ¡dudo!, con la «carta secreta» común.

Puras: el reparto de cadenas y mesas, los mensajes, huellas y dados (iguales en móvil y servidor), la partida de
Contrabando rehecha desde su registro y la revisión del Semáforo (con ausentes). Con el servidor: lo que se baja cada
móvil (sólo SU clave; la huella sólo para quien comprueba), el avance con y sin red, el premio en estrellas, las trampas
detectadas (resultado falso, atajo en la cadena, demasiado rápido, ganador falso), equipos desiguales y el móvil caído.
"""
import json
import os
import random
import tempfile
import uuid
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-grupo-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import grupo  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

SESION = "sesion-admin-grupo"
SEMAFORO, DUDO = 402, 403
JUG = ["Ana", "Bea", "Cris", "Dani", "Eva", "Fran"]

# ---------------------------------------------------------------------------
# Puras
# ---------------------------------------------------------------------------


def test_cadenas_y_mesas_parejas_y_rotacion():
    assert grupo.partir(["a", "b", "c", "d", "e"], 4) == [["a", "b", "c"], ["d", "e"]]
    assert grupo.partir(list("abcdefgh"), 4) == [list("abcd"), list("efgh")]
    assert grupo.partir(list("abcdef"), 5) == [list("abc"), list("def")]
    assert grupo.partir(["a", "b", "c"], 4) == [["a", "b", "c"]] and grupo.partir([], 4) == []
    assert [len(c) for c in grupo.partir([f"j{i}" for i in range(15)], 4)] == [4, 4, 4, 3]
    c = ["a", "b", "c"]
    assert grupo.orden_de_ronda(c, 0) == ["a", "b", "c"] and grupo.orden_de_ronda(c, 1) == ["b", "c", "a"]
    assert grupo.orden_de_ronda(c, 3) == ["a", "b", "c"]
    assert grupo.presentes(["a", "b", "c"], ["b"]) == ["a", "c"]
    assert grupo.dados_iniciales(2) == 3 and grupo.dados_iniciales(3) == grupo.dados_iniciales(4) == grupo.dados_iniciales(5) == 2
    assert [grupo.tope_de_rondas(n) for n in (2, 3, 4, 5)] == [6, 6, 5, 5]


def test_claves_mensajes_y_dados_estables_y_distintos():
    k1, k2 = grupo.clave_de("secreto", 7, "faro", "Ana"), grupo.clave_de("secreto", 7, "faro", "Bea")
    assert k1 == grupo.clave_de("secreto", 7, "faro", "Ana") and k1 != k2
    assert k1 != grupo.clave_de("secreto", 8, "faro", "Ana") != grupo.clave_de("otro", 7, "faro", "Ana")
    assert [len(grupo.mensaje(k1, r)) for r in range(3)] == [3, 4, 5]
    assert all(0 <= g < grupo.GESTOS for r in range(3) for g in grupo.mensaje(k1, r))
    assert grupo.mensaje(k1, 0) != grupo.mensaje(k2, 0)
    assert all(1 <= d <= 6 for r in range(6) for d in grupo.dados(k1, r, 3))
    # Perder un dado quita el último: los primeros siguen siendo los mismos.
    assert grupo.dados(k1, 2, 2) == grupo.dados(k1, 2, 3)[:2]
    # Con los 1 comodín, salvo apostando a 1.
    assert grupo.cuenta([[1, 4], [4, 2]], 4) == 3 and grupo.cuenta([[1, 4], [4, 2]], 1) == 1


def _js(arg):
    import shutil
    import subprocess
    from pathlib import Path

    raiz = Path(__file__).resolve().parents[1]
    node = shutil.which("node")
    if not node or not (raiz / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(raiz / "tests" / "js" / "grupo.cjs"), json.dumps(arg)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_el_movil_saca_lo_mismo_que_el_servidor():
    claves = [grupo.clave_de("s", 5, "faro", p) for p in ("Ana", "Bea", "Cris")]
    sal = grupo.sal_de("s", 5, "faro", 0, 1)
    msg = grupo.mensaje(claves[0], 1)
    log = [[3, 4, 0, 1, 1], [2, 3, 2, 0, 2], [1, 2, 1, 2, 2]]
    js = _js({"claves": claves, "huellas": [[sal, msg]], "cadena": ["a", "b", "c"], "ausentes": ["b"],
              "config_huellas": {"1": {"sal": sal, "h": grupo.huella(sal, msg)}},
              "config_huellas_de": {"1": {"c": {"sal": "x", "h": grupo.huella("x", [1, 2, 3, 4])}}},
              "tecleados": [[1, msg], [1, [(g + 1) % 8 for g in msg]], [1, [1, 2, 3, 4], ["b"]], [1, msg, ["b"]]],
              # Ronda 1 (orden b, c, a): cierra «a» con todos; sin «b» señala «c» y «a» sigue pudiendo. En la ronda 0
              # cierra «c», que aquí no tiene ninguna huella; «b» señala.
              "puede": [["a", 1, []], ["a", 1, ["b"]], ["c", 0, []], ["b", 1, []]],
              "palabras": [["faro", ["a", "b", "c"], []], ["faro", ["c", "b", "a"], []], ["faro", ["a", "b", "c"], ["b"]], ["ria", ["a", "b", "c"], []]],
              "log": log})
    assert js["mensajes"] == [[grupo.mensaje(c, r) for r in range(3)] for c in claves]
    assert js["dados"] == [[grupo.dados(c, r, 3) for r in range(4)] for c in claves]
    assert js["huellas"] == [grupo.huella(sal, msg)]
    assert js["comprueba"] == [True, False, True, False]
    assert js["puede"] == [True, True, False, False]
    # La palabra del grupo es la misma sólo si en los dos móviles están el mismo equipo, la misma gente y los mismos que faltan.
    assert len(set(js["palabras"])) == 4 and all(len(p) < 16 for p in js["palabras"])
    esperado = [[("s" if p == orden[0] else "v" if p == orden[-1] else "r") if p in orden else "-"
                 for p in ("a", "b", "c")] for orden in (grupo.presentes(grupo.orden_de_ronda(["a", "b", "c"], r), ["b"]) for r in range(3))]
    assert js["roles"] == esperado
    # La partida contada por el móvil = la del servidor (vivos, ganador).
    res = grupo.repetir_dudo({"a": "x", "b": "y", "c": "z"}, ["a", "b", "c"], [], log, 2, 10)
    assert js["vivos"] == res["vivos"] and js["ganadores"] == res["ganadores"]
    assert js["evidencia"]["l"] == log and js["terminado"] == (sum(1 for v in res["vivos"] if v > 0) <= 1)
    assert js["pierde"] == "0,1"


def _mesa(n=3, secreto="s"):
    ids = [f"j{i}" for i in range(n)]
    return ids, {p: grupo.clave_de(secreto, 9, "e", p) for p in ids}


def _partida_honrada(ids, claves, azar, ini, max_rondas=None):
    """Lo que harían los móviles de una mesa si todos cuentan bien: apuestas al azar y pierde quien toca."""
    max_rondas = max_rondas or grupo.tope_de_rondas(len(ids))
    vivos = [ini] * len(ids)
    log = []
    while sum(1 for v in vivos if v > 0) > 1 and len(log) < max_rondas:
        r = len(log)
        activos = [i for i, v in enumerate(vivos) if v > 0]
        apostador, retador = azar.sample(activos, 2)
        manos = [grupo.dados(claves[ids[i]], r, vivos[i]) if vivos[i] > 0 else [] for i in range(len(ids))]
        cara = azar.randint(1, 6)
        cant = azar.randint(1, max(1, sum(vivos)))
        pierde = retador if grupo.cuenta(manos, cara) >= cant else apostador
        vivos[pierde] -= 1
        log.append([cant, cara, apostador, retador, pierde])
    return log


def test_contrabando_rehecho_honrado_y_con_trampas():
    ids, claves = _mesa(4)
    azar = random.Random(4)
    log = _partida_honrada(ids, claves, azar, 2)
    res = grupo.repetir_dudo(claves, ids, [], log, 2, 6)
    assert not res["fallos"] and res["rondas"] == len(log)
    assert sum(res["vivos"]) == 8 - len(log)

    # Resultado falso: el que perdió la duda dice que perdió el otro.
    malo = [list(e) for e in log]
    cant, cara, ap, ret, per = malo[1]
    malo[1][4] = ap if per == ret else ret
    assert {"ronda": 1, "motivo": "resultado_falso"} in grupo.repetir_dudo(claves, ids, [], malo, 2, 10)["fallos"]
    # Duda de alguien que ya estaba eliminado.
    eliminado = next((i for i, v in enumerate(res["vivos"]) if v == 0), None)
    if eliminado is not None:
        extra = log + [[1, 2, eliminado, (eliminado + 1) % 4, eliminado]]
        motivos = {f["motivo"] for f in grupo.repetir_dudo(claves, ids, [], extra, 2, 10)["fallos"]}
        assert motivos & {"jugador_eliminado", "ronda_tras_el_final"}
    # Basura del móvil: no rompe.
    assert grupo.repetir_dudo(claves, ids, [], [["x"], [1, 9, 0, 1, 0], [0, 1, 0, 1, 0]], 2, 10)["fallos"]


def _fila(r, rol, tecleado, intentos, ms, ok):
    return [r, rol, tecleado, intentos, ms, ok]


def _semaforo_honrado(cadena, claves, aus=(), ms_por_gesto=3000):
    """Las filas de cada móvil de una cadena jugando bien las tres rondas (con quienes falten fuera de la fila)."""
    filas = {p: {"aus": list(aus), "r": []} for p in cadena if p not in aus}
    for r in range(3):
        orden = grupo.presentes(grupo.orden_de_ronda(cadena, r), aus)
        msg = "".join(str(g) for g in grupo.mensaje(claves[orden[0]], r))
        for k, p in enumerate(orden):
            rol = "s" if k == 0 else "v" if k == len(orden) - 1 else "r"
            filas[p]["r"].append(_fila(r, rol, "" if rol == "s" else msg, 1, (len(orden) - 1) * len(msg) * ms_por_gesto, 1))
    return filas


def test_revision_del_semaforo_honrado_y_pendiente():
    cadena = ["a", "b", "c"]
    claves = {p: grupo.clave_de("s", 1, "e", p) for p in cadena}
    filas = _semaforo_honrado(cadena, claves)
    r = grupo.revisar_semaforo(filas, [cadena], claves)
    assert {p: (v["estado"], v["rondas_ok"]) for p, v in r.items()} == {p: ("confirmado", 3) for p in cadena}
    # Si sólo ha subido el primero (señala la ronda 0 y no comprueba ninguna con datos suyos): pendiente.
    solo_a = {"a": {"aus": [], "r": [fila for fila in filas["a"]["r"] if fila[1] == "s"]}}
    assert grupo.revisar_semaforo(solo_a, [cadena], claves)["a"]["estado"] == "pendiente"
    # Nadie ha subido: no hay filas.
    assert grupo.revisar_semaforo({}, [cadena], claves) == {}


def test_jugar_limpio_y_rapido_no_es_trampa():
    """01/01: los mínimos de tiempo pillaban a gente honrada, que se quedaba sin estrellas."""
    cadena = ["a", "b", "c", "d"]
    claves = {p: grupo.clave_de("s", 1, "e", p) for p in cadena}
    # El último pulsa «¡Listos!» cuando ya le llegan los gestos: su reloj sólo cuenta lo que tarda en marcarlos.
    filas = _semaforo_honrado(cadena, claves)
    for f in filas.values():
        for fila in f["r"]:
            fila[4] = 4000
    r = grupo.revisar_semaforo(filas, [cadena], claves)
    assert all(r[p]["motivos"] == [] for p in cadena), r
    # Chispas del relevo: la primera sale a los 0,7 s y las demás cada vez más seguidas; sin fallar ninguna, 7,4 s.
    limpio = 700 + sum(700 * (1 - 0.25 * k / 12) for k in range(1, 12))
    assert 6000 < grupo.MS_MINIMO_TRAMO < limpio < 8000


def test_revision_del_semaforo_trampas():
    cadena = ["a", "b", "c"]
    claves = {p: grupo.clave_de("s", 1, "e", p) for p in cadena}
    # Declara que llegó lo que no llegó.
    filas = _semaforo_honrado(cadena, claves)
    ver = next(f for f in filas["c"]["r"] if f[0] == 0)
    ver[2] = "".join(str((int(c) + 1) % 8) for c in ver[2])
    r = grupo.revisar_semaforo(filas, [cadena], claves)
    assert r["c"] == {"estado": "dudoso", "motivos": ["resultado_falso"], "rondas_ok": 0}
    # Atajo: el último acierta el mensaje entero, pero quien se lo señalaba tecleó otra cosa (vio el móvil del primero).
    filas = _semaforo_honrado(cadena, claves)
    rel = next(f for f in filas["b"]["r"] if f[0] == 0)
    rel[2] = "".join(str((int(c) + 1) % 8) for c in rel[2])
    assert "atajo" in grupo.revisar_semaforo(filas, [cadena], claves)["c"]["motivos"]
    # Demasiado rápido: tres gestos y dos saltos en 4 s.
    filas = _semaforo_honrado(cadena, claves, ms_por_gesto=200)
    assert "demasiado_rapido" in grupo.revisar_semaforo(filas, [cadena], claves)["c"]["motivos"]
    # Más intentos de los permitidos.
    filas = _semaforo_honrado(cadena, claves)
    next(f for f in filas["c"]["r"] if f[0] == 0)[3] = 9
    assert "intentos_de_mas" in grupo.revisar_semaforo(filas, [cadena], claves)["c"]["motivos"]


def test_revision_del_semaforo_con_un_movil_caido():
    cadena = ["a", "b", "c"]
    claves = {p: grupo.clave_de("s", 1, "e", p) for p in cadena}
    filas = _semaforo_honrado(cadena, claves, aus=("b",))
    assert "b" not in filas
    r = grupo.revisar_semaforo(filas, [cadena], claves)
    assert {p: v["estado"] for p, v in r.items()} == {"a": "confirmado", "c": "confirmado"}
    assert r["a"]["rondas_ok"] == r["c"]["rondas_ok"] == 3


# ---------------------------------------------------------------------------
# Con el servidor
# ---------------------------------------------------------------------------


def _ruta():
    base = {"lat": 40.5, "lon": -3.5, "radius": 25}
    return [
        {"id": 401, "title": "Paso", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
        {"id": SEMAFORO, "title": "Semáforo", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "semaforo_brazos"}}, "config": {}},
        {"id": DUDO, "title": "Contrabando", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "dudo_contrabando"}}, "config": {}},
        {"id": 404, "title": "Fin", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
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
                        lambda request, data=None: request.cookies.get(main.ADMIN_SESSION_COOKIE) == SESION)
    monkeypatch.setattr(main, "REGISTRO_ANALISIS_DB", str(tmp_path / "registro_analisis.sqlite3"))
    monkeypatch.setattr(main, "ADVANCE_RATE_LIMIT_MAX", 10_000)
    monkeypatch.setattr(main, "EVENT_SYNC_RATE_LIMIT_MAX", 10_000)
    main.clear_player_rate_limits()
    return tmp_path


def _admin():
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, SESION)
    return c


def _formar(admin, asignacion):
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        "lista": [{"nombre": "Faro"}, {"nombre": "Ría"}], "modo": "media", "asignacion": asignacion}})
    assert r.status_code == 200, r.text


EQUIPOS_6 = {"Ana": "faro", "Bea": "faro", "Cris": "faro", "Dani": "ria", "Eva": "ria", "Fran": "ria"}


def _config_de(cliente, j, nodo):
    datos = cliente.get(f"/api/game/{j}?offline_pack=true").json()
    st = next(s for s in datos["stages"] if str(s["id"]) == str(nodo))
    return st, (st.get("minigame") or {}).get("config") or st.get("config")


def _iso(minutos_atras=0.0):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutos_atras)).isoformat().replace("+00:00", "Z")


def _avanzar(cliente, j, nivel, evidencia=None):
    r = cliente.post("/api/advance", json={"user": j, "code": "OK", "level_before": nivel, "time_spent_ms": 60_000,
                                           "penalty_ms": 0, "evidence": evidencia or {"v": 1, "via": "juego"}})
    assert r.status_code == 200 and r.json()["status"] == "ok", r.text


def _por_la_cola(cliente, j, nivel, nodo, evidencia, minutos_atras=1.0):
    ev = {"client_event_id": f"{j}:{nodo}:{uuid.uuid4().hex[:8]}", "type": "node_completed", "node_id": str(nodo),
          "payload": {"code": "OK", "level_before": nivel, "time_spent_ms": 60_000, "penalty_ms": 0,
                      "local_created_at": _iso(minutos_atras), "evidence": evidencia}}
    r = cliente.post("/api/events/sync", json={"user": j, "events": [ev]})
    assert r.status_code == 200 and r.json()["events"][0]["status"] != "failed", r.text


def _informe(admin, nodo, equipo):
    datos = admin.post("/api/admin/equipos", json={"accion": "ver"}).json()
    return next(c for c in datos["juegos_grupo"] if str(c["nodo"]) == str(nodo) and c["equipo"] == equipo)


def _movil(j):
    c = TestClient(main.app)
    assert c.get(f"/api/game/{j}").status_code == 200
    return c


def test_el_nodo_lleva_la_chapa_y_el_movil_recibe_solo_lo_suyo(mision):
    _formar(_admin(), EQUIPOS_6)
    ana, dani = TestClient(main.app), TestClient(main.app)
    st, c = _config_de(ana, "Ana", SEMAFORO)
    assert st.get("juego_de_grupo") == "grupo" and st["kind"] == "minijuego"
    assert c["equipo"] == "faro" and [m["id"] for m in c["cadena"]] == ["Ana", "Bea", "Cris"] and not c["solo"]
    secreto = main.get_session_signing_secret()
    assert c["clave"] == grupo.clave_de(secreto, SEMAFORO, "faro", "Ana")
    # Sólo su clave: ni las de sus compañeros ni los mensajes del equipo viajan.
    texto = json.dumps(c)
    for otro in ("Bea", "Cris"):
        assert grupo.clave_de(secreto, SEMAFORO, "faro", otro) not in texto
    # Huella sólo en las rondas en que SU móvil comprueba (Ana comprueba la ronda 1: orden [Bea, Cris, Ana]).
    assert set(c["huellas"]) == {"1"}
    msg = grupo.mensaje(grupo.clave_de(secreto, SEMAFORO, "faro", "Bea"), 1)
    assert grupo.huella(c["huellas"]["1"]["sal"], msg) == c["huellas"]["1"]["h"]
    assert "".join(map(str, msg)) not in texto
    # 01/01: y la de cada compañero en cada ronda, para poder comprobar si falta alguien y cierra la fila otro.
    assert {r: set(d) for r, d in c["huellas_de"].items()} == {str(r): {"Bea", "Cris"} for r in range(3)}
    deb = c["huellas_de"]["1"]["Bea"]
    assert grupo.huella(deb["sal"], msg) == deb["h"]
    _, cd = _config_de(dani, "Dani", SEMAFORO)
    assert cd["equipo"] == "ria" and cd["clave"] != c["clave"]
    # Contrabando: la mesa de su equipo y sus dados por clave propia.
    _, m = _config_de(ana, "Ana", DUDO)
    assert [x["id"] for x in m["mesa"]] == ["Ana", "Bea", "Cris"] and m["dados"] == 2 and m["rondas_max"] == 6 and m["clave"] != c["clave"]


def _evidencia_semaforo(filas_j):
    return {"v": 1, "via": "juego", "grupo": {"aus": filas_j["aus"], "ms": 90_000, "r": filas_j["r"]}}


def test_semaforo_con_y_sin_red_premio_trampa_y_movil_caido(mision):
    admin = _admin()
    _formar(admin, EQUIPOS_6)
    secreto = main.get_session_signing_secret()
    cli = {j: _movil(j) for j in JUG}
    for j in JUG:
        _avanzar(cli[j], j, 0)
    faro, ria = ["Ana", "Bea", "Cris"], ["Dani", "Eva", "Fran"]
    claves = {j: grupo.clave_de(secreto, SEMAFORO, "faro" if j in faro else "ria", j) for j in JUG}
    # Faro, bien: Ana y Bea con red; Cris sin red (cola).
    filas = _semaforo_honrado(faro, claves)
    _avanzar(cli["Ana"], "Ana", 1, _evidencia_semaforo(filas["Ana"]))
    _avanzar(cli["Bea"], "Bea", 1, _evidencia_semaforo(filas["Bea"]))
    assert _informe(admin, SEMAFORO, "faro")["jugadores"]["Cris"]["estado"] == "sin_datos"
    _por_la_cola(cli["Cris"], "Cris", 1, SEMAFORO, _evidencia_semaforo(filas["Cris"]))
    inf = _informe(admin, SEMAFORO, "faro")
    assert {j: a["estado"] for j, a in inf["jugadores"].items()} == {j: "confirmado" for j in faro}
    assert main.load_player_progress()["Cris"] == 2
    # Estrellas: premio por defecto 2 con 3 rondas de 3 = 2 (y el tiempo del nodo no cambia: sólo estrellas).
    from backend.app.runtime import desbloqueos_glue

    est = {j: desbloqueos_glue.estrellas_de(j)["ganadas"] for j in JUG}
    assert est["Ana"] == est["Bea"] == est["Cris"] == 1 * 2 + 2  # 2 nodos superados (por_nodo = 1) + 2 del juego
    # Ría, con trampa: el último acierta, pero quien se lo señalaba (Eva) tecleó otra cosa → «atajo».
    filas = _semaforo_honrado(ria, claves)
    eva0 = next(f for f in filas["Eva"]["r"] if f[0] == 0)
    eva0[2] = "".join(str((int(c) + 1) % 8) for c in eva0[2])
    for j in ria:
        _avanzar(cli[j], j, 1, _evidencia_semaforo(filas[j]))
    inf = _informe(admin, SEMAFORO, "ria")
    assert inf["jugadores"]["Fran"]["estado"] == "dudoso" and "atajo" in inf["jugadores"]["Fran"]["motivos"]
    assert desbloqueos_glue.estrellas_de("Fran")["ganadas"] == 1 * 2  # sin premio del juego; el nodo sigue superado
    assert main.load_player_progress()["Fran"] == 2


def _a_mitad(claves, papeles, lo_de, sin=("a",)):
    """Tres jugadores; tras la ronda 0, `sin` se va y los otros dos lo marcan (en la ronda 0 no faltaba nadie)."""
    G, todo = list(claves), {}
    for p in G:
        if p not in sin:
            todo[p] = []
    for r in range(3):
        faltan = [] if r == 0 else list(sin)
        orden = grupo.presentes(grupo.orden_de_ronda(G, r), faltan)
        mascara = sum(1 << i for i, p in enumerate(G) if p in faltan)
        for i, p in enumerate(orden):
            if p in todo:
                papel = papeles(i, len(orden))
                todo[p].append([r, papel, lo_de(papel, orden, r), 1, 5_000 if papel == "f" else 30_000, 1, mascara])
    return todo


def test_quien_se_va_a_mitad_no_le_quita_las_estrellas_a_los_demas():
    claves = {p: grupo.clave_de("s", 1, "faro", p) for p in ("a", "b", "c")}
    largo = grupo.largo_codigo(3)

    def trozos(papel, orden, r):
        return ".".join("".join(map(str, grupo.fragmento(claves[m], r, largo))) for m in orden[:-1]) if papel == "t" else ""

    def visto(papel, orden, r):
        return "" if papel == "s" else "".join(map(str, grupo.mensaje(claves[orden[0]], r)))

    for quien in ("a", "b"):
        quedan = {p for p in claves if p != quien}
        codigo = _a_mitad(claves, lambda i, n: "t" if i == n - 1 else "f", trozos, sin=(quien,))
        res = grupo.revisar_codigo({p: {"aus": [quien], "c": f} for p, f in codigo.items()}, [list(claves)], claves)
        assert {p: (res[p]["estado"], res[p]["rondas_ok"]) for p in quedan} == {p: ("confirmado", 3) for p in quedan}, quien
        sem = _a_mitad(claves, lambda i, n: "s" if i == 0 else "v" if i == n - 1 else "r", visto, sin=(quien,))
        res = grupo.revisar_semaforo({p: {"aus": [quien], "r": f} for p, f in sem.items()}, [list(claves)], claves)
        assert {p: (res[p]["estado"], res[p]["rondas_ok"]) for p in quedan} == {p: ("confirmado", 3) for p in quedan}, quien


def test_quien_sigue_la_ruta_sin_jugar_no_cobra_las_rondas_de_los_demas():
    claves = {p: grupo.clave_de("s", 1, "faro", p) for p in ("a", "b", "c")}
    largo = grupo.largo_codigo(3)
    codigo = _a_mitad(claves, lambda i, n: "t" if i == n - 1 else "f",
                      lambda papel, orden, r: ".".join("".join(map(str, grupo.fragmento(claves[m], r, largo))) for m in orden[:-1]) if papel == "t" else "")
    filas = {p: {"aus": ["a"], "c": f} for p, f in codigo.items()}
    filas["a"] = {"aus": [], "c": []}  # mandó «seguir sin jugarlo»
    res = grupo.revisar_codigo(filas, [list(claves)], claves)
    assert res["a"]["rondas_ok"] == 0 and res["b"]["rondas_ok"] == res["c"]["rondas_ok"] == 3
    # En Contrabando, igual: la partida de tres rondas es de quien la apuntó.
    log = _partida_honrada(["a", "b", "c"], claves, random.Random(3), 2)
    gana = grupo.repetir_dudo(claves, ["a", "b", "c"], [], log, 2, 6)["ganador"]
    mesa = {p: {"aus": [], "l": log, "g": gana} for p in ("b", "c")} | {"a": {"aus": [], "l": [], "g": -1}}
    res = grupo.revisar_dudo(mesa, [["a", "b", "c"]], claves, [], 6, {"premio_estrellas": 2, "premio_ganador": 0})
    assert len(log) >= 3 and [res[p]["estrellas"] for p in "abc"] == [0, 2, 2]


def test_el_panel_avisa_de_los_equipos_sin_hacer(mision):
    a = grupo.avisos_de_equipos
    assert a(0, {}, ["Ana"]) == [] and a(2, {"Faro": ["Ana", "Bea"]}, []) == []
    assert len(a(2, {"Faro": ["Ana"], "Ría": []}, ["Bea", "Cris"])) == 3
    admin = _admin()
    sin = admin.post("/api/admin/listos", json={}).json()["ge"]
    assert len(sin) == 1 and "no hay equipos" in sin[0]
    _formar(admin, EQUIPOS_6)
    assert "ge" not in admin.post("/api/admin/listos", json={}).json()
    _formar(admin, {k: v for k, v in EQUIPOS_6.items() if k != "Fran"})
    avisos = admin.post("/api/admin/listos", json={}).json()["ge"]
    assert len(avisos) == 1 and "Fran" in avisos[0]


def test_semaforo_con_un_movil_caido_se_revisa_con_los_presentes(mision):
    admin = _admin()
    _formar(admin, EQUIPOS_6)
    secreto = main.get_session_signing_secret()
    cli = {j: _movil(j) for j in JUG}
    for j in ("Ana", "Cris"):
        _avanzar(cli[j], j, 0)
    faro = ["Ana", "Bea", "Cris"]
    claves = {j: grupo.clave_de(secreto, SEMAFORO, "faro", j) for j in faro}
    filas = _semaforo_honrado(faro, claves, aus=("Bea",))
    # Cris comprobaba en el plan la ronda 0; con Bea fuera sigue comprobando: su móvil sí puede (huella). Ana, no.
    _, cfg_cris = _config_de(cli["Cris"], "Cris", SEMAFORO)
    assert "0" in cfg_cris["huellas"]
    for j in ("Ana", "Cris"):
        _avanzar(cli[j], j, 1, _evidencia_semaforo(filas[j]))
    inf = _informe(admin, SEMAFORO, "faro")
    assert inf["jugadores"]["Ana"]["estado"] == inf["jugadores"]["Cris"]["estado"] == "confirmado"
    assert inf["jugadores"]["Bea"]["estado"] == "sin_datos"


def _log_de_mesa(mesa, claves, ini, semilla):
    return _partida_honrada(mesa, claves, random.Random(semilla), ini)


def _evidencia_dudo(log, aus=(), ganador=None):
    return {"v": 1, "via": "juego", "grupo": {"aus": list(aus), "ms": 120_000, "l": log, "g": -1 if ganador is None else ganador}}


def test_contrabando_equipos_desiguales_premio_ganador_y_trampas(mision):
    admin = _admin()
    # 4 contra 2: Faro juega una mesa de 4 (2 dados cada uno) y Ría una de 2 (3 dados cada uno).
    desigual = {"Ana": "faro", "Bea": "faro", "Cris": "faro", "Dani": "faro", "Eva": "ria", "Fran": "ria"}
    _formar(admin, desigual)
    secreto = main.get_session_signing_secret()
    cli = {j: _movil(j) for j in JUG}
    for j in JUG:
        _avanzar(cli[j], j, 0)
        _avanzar(cli[j], j, 1)  # el Semáforo se pasa sin informe (código a mano / nadie lo jugó): no bloquea
    _, cfa = _config_de(cli["Ana"], "Ana", DUDO)
    _, cfe = _config_de(cli["Eva"], "Eva", DUDO)
    assert (cfa["dados"], len(cfa["mesa"])) == (2, 4) and (cfe["dados"], len(cfe["mesa"])) == (3, 2)
    for equipo, mesa, ini in (("faro", ["Ana", "Bea", "Cris", "Dani"], 2), ("ria", ["Eva", "Fran"], 3)):
        claves = {j: grupo.clave_de(secreto, DUDO, equipo, j) for j in mesa}
        log = _log_de_mesa(mesa, claves, ini, 11)
        res = grupo.repetir_dudo(claves, mesa, [], log, ini, 10)
        assert not res["fallos"]
        for j in mesa:
            ganador = res["ganador"]
            ev = _evidencia_dudo(log, ganador=ganador)
            if equipo == "faro" and j == "Dani":
                ev = _evidencia_dudo(log, ganador=(ganador + 1) % len(mesa))  # dice que ganó otro
            if equipo == "ria" and j == "Fran":
                malo = [list(e) for e in log]
                malo[0][4] = malo[0][2] if malo[0][4] == malo[0][3] else malo[0][3]
                ev = _evidencia_dudo(malo, ganador=ganador)
            _avanzar(cli[j], j, 2, ev)
        inf = _informe(admin, DUDO, equipo)
        estados = {j: a["estado"] for j, a in inf["jugadores"].items()}
        if equipo == "faro":
            assert estados["Dani"] == "dudoso" and "ganador_falso" in inf["jugadores"]["Dani"]["motivos"]
            assert {estados[j] for j in ("Ana", "Bea", "Cris")} == {"confirmado"}
        else:
            assert estados["Fran"] == "dudoso" and "resultado_falso" in inf["jugadores"]["Fran"]["motivos"]
            assert estados["Eva"] == "confirmado"
    from backend.app.runtime import desbloqueos_glue

    # Estrellas: 3 nodos superados + el premio de jugar (2) + 1 al ganador (una sola persona por mesa); la trampa, nada.
    est = {j: desbloqueos_glue.estrellas_de(j)["ganadas"] for j in JUG}
    claves_f = {j: grupo.clave_de(secreto, DUDO, "faro", j) for j in ("Ana", "Bea", "Cris", "Dani")}
    ganador_f = ["Ana", "Bea", "Cris", "Dani"][grupo.repetir_dudo(claves_f, ["Ana", "Bea", "Cris", "Dani"], [], _log_de_mesa(["Ana", "Bea", "Cris", "Dani"], claves_f, 2, 11), 2, 10)["ganador"]]
    for j in ("Ana", "Bea", "Cris"):
        assert est[j] == 3 + 2 + (1 if j == ganador_f else 0), (j, est[j])
    assert est["Dani"] == 3 and est["Fran"] == 3  # los dos con informe dudoso: sin premio del juego, nodo superado igual


def test_contrabando_sin_informe_y_por_la_cola_desordenada(mision):
    admin = _admin()
    _formar(admin, EQUIPOS_6)
    secreto = main.get_session_signing_secret()
    cli = {j: _movil(j) for j in JUG}
    for j in JUG:
        _avanzar(cli[j], j, 0)
        _avanzar(cli[j], j, 1)
    mesa = ["Ana", "Bea", "Cris"]
    claves = {j: grupo.clave_de(secreto, DUDO, "faro", j) for j in mesa}
    log = _log_de_mesa(mesa, claves, 2, 5)
    g = grupo.repetir_dudo(claves, mesa, [], log, 2, 6)["ganador"]
    _avanzar(cli["Ana"], "Ana", 2, _evidencia_dudo(log, ganador=g))
    _por_la_cola(cli["Bea"], "Bea", 2, DUDO, _evidencia_dudo(log, ganador=g))
    # Cris nunca sube su resultado: sin datos, sin premio del juego; los demás no se ven afectados.
    inf = _informe(admin, DUDO, "faro")
    assert inf["jugadores"]["Cris"]["estado"] == "sin_datos"
    assert inf["jugadores"]["Ana"]["estado"] == inf["jugadores"]["Bea"]["estado"] == "confirmado"
    from backend.app.runtime import desbloqueos_glue

    assert desbloqueos_glue.estrellas_de("Cris")["ganadas"] == 2  # nodos 0 y 1 (por_nodo = 1)


def test_un_equipo_de_uno_no_puede_jugar_y_el_resto_sigue(mision):
    admin = _admin()
    _formar(admin, {"Ana": "faro", "Bea": "ria", "Cris": "ria", "Dani": "ria", "Eva": "ria", "Fran": "faro"})
    solo = {"Ana": "faro", "Bea": "faro", "Cris": "faro", "Dani": "faro", "Eva": "faro", "Fran": "ria"}
    _formar(admin, solo)
    _, c = _config_de(TestClient(main.app), "Fran", SEMAFORO)
    assert c["solo"] and len(c["cadena"]) == 1
    _, m = _config_de(TestClient(main.app), "Fran", DUDO)
    assert m["solo"]
    # Cinco en un equipo: dos filas (3 + 2) y una mesa de cinco con 2 dados.
    _, c5 = _config_de(TestClient(main.app), "Ana", SEMAFORO)
    assert len(c5["cadena"]) == 3 and not c5["solo"]
    _, m5 = _config_de(TestClient(main.app), "Ana", DUDO)
    assert len(m5["mesa"]) == 5 and m5["dados"] == 2


def test_la_config_del_nodo_se_sanea_y_basura_del_movil_no_rompe(mision):
    assert grupo.normalizar_config(grupo.DUDO, {"premio_estrellas": 99, "rondas_max": "x"}) == {
        "objective": "grupo", "game_id": "dudo_contrabando", "completion_method": "team", "premio_estrellas": 5,
        "tiempo_fijo_s": 180, "premio_ganador": 1, "rondas_max": 10}
    basura = {"grupo": {"aus": "x", "r": [[1, 2], "mal", [0, "sss", "12a3", 99999, "z", 5]], "l": [[1, 2], "x"], "g": "q"}}
    d = grupo._datos_limpios(basura)
    assert d["r"] == [[0, "s", "123", 99, 0, 1]] and d["l"] == [] and d["g"] == -1
    assert grupo._datos_limpios(None) == {"aus": [], "ms": 0}
