# -*- coding: utf-8 -*-
"""Juegos de grupo del 6/12: Código partido, Rumbo compartido y Cadena de códigos, y los cambios de Contrabando.

Todos para equipos de 2 a 5 y probados con los dos extremos (un equipo de 2 y otro de 5 en la misma partida): lo que se
baja cada móvil (sólo lo suyo), el avance con red y por la cola (sin red), el móvil caído o el jugador que falta (su
parte desaparece y nada se bloquea), las trampas que ve el servidor, el premio sólo en estrellas y el tiempo fijo del
nodo (igual para todos, tarde lo que tarde el grupo). Contrabando: un móvil apunta la duda, los demás confirman quién
perdió, y quien deja la mesa se marca en esa ronda.
"""
import json
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-grupo-612-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import grupo  # noqa: E402
from backend.app.runtime.minigames import JUEGOS_DE_GRUPO  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402
from test_juegos_grupo import SESION, _admin, _avanzar, _config_de, _informe, _js, _por_la_cola  # noqa: E402

CODIGO, RUMBO, RELEVO, DUDO = 502, 503, 504, 505
JUG = ["Ana", "Bea", "Cris", "Dani", "Eva", "Fran", "Gus"]
DOS, CINCO = ["Ana", "Bea"], ["Cris", "Dani", "Eva", "Fran", "Gus"]
EQUIPOS = {**{j: "faro" for j in DOS}, **{j: "ria" for j in CINCO}}
LAT, LON = 40.5, -3.5
DESTINO = (40.5009, -3.5)  # unos 100 m al norte del nodo


def test_los_juegos_de_grupo_son_los_mismos_en_el_catalogo_el_motor_y_el_registro():
    assert JUEGOS_DE_GRUPO == grupo.JUEGOS
    registro = json.loads(open("shared/game_registry.json", encoding="utf-8").read())
    por_id = {j["id"]: j for j in registro["games"]}
    for juego in grupo.JUEGOS:
        j = por_id[juego]
        assert j["category"] == "team" and j["runtime_status"] == "runtime_ready" and j["offline_status"] == "offline_ready"
        assert "tiempo_fijo_s" in j["extra_guided_keys"] and j["default_config"]["game_id"] == juego
        # Los valores de serie del registro = los del motor.
        assert {k: v for k, v in grupo.normalizar_config(juego, {}).items() if k in j["default_config"]} == j["default_config"]
    assert {"destino_lat", "destino_lon", "radio_m"} <= set(por_id[grupo.RUMBO]["extra_guided_keys"])


# ---------------------------------------------------------------------------
# Puras
# ---------------------------------------------------------------------------


def test_el_reparto_vale_igual_con_2_que_con_5():
    assert [grupo.largo_codigo(n) for n in (2, 3, 4, 5)] == [6, 4, 3, 3]
    # Las cifras que se dictan por ronda: entre 6 y 12, nunca una barbaridad.
    assert all(6 <= grupo.largo_codigo(n) * (n - 1) <= 12 for n in (2, 3, 4, 5))
    assert [grupo.tramos_relevo(n) for n in (2, 3, 4, 5)] == [4, 4, 4, 5]
    k = grupo.clave_de("s", 1, "faro", "Ana")
    assert grupo.fragmento(k, 0, 4) == grupo.fragmento(k, 0, 4) != grupo.fragmento(k, 1, 4)
    assert grupo.codigo_tramo(k, 0) != grupo.codigo_tramo(k, 1) and len(grupo.codigo_tramo(k, 3)) == 4


@pytest.mark.parametrize("n", [2, 3, 4, 5])
def test_los_tramos_del_rumbo_suman_el_camino_y_ninguno_llega_solo(n):
    import math

    tramos = grupo.tramos_de_rumbo((LAT, LON), DESTINO, n, f"semilla{n}")
    assert len(tramos) == n
    este = sum(t["metros"] * math.sin(math.radians(t["rumbo"])) for t in tramos)
    norte = sum(t["metros"] * math.cos(math.radians(t["rumbo"])) for t in tramos)
    total = grupo._distancia_m(LAT, LON, *DESTINO)
    assert math.hypot(este, norte - total) < 3 + n  # redondeo a grados y metros
    assert all(t["metros"] < total * 0.8 for t in tramos)
    assert grupo.tramos_de_rumbo((LAT, LON), (None, None), n, "x") == []


def test_el_movil_saca_lo_mismo_que_el_servidor_en_los_juegos_nuevos():
    claves = [grupo.clave_de("s", 9, "faro", p) for p in ("a", "b", "c")]
    sal = grupo.sal_codigo("s", 9, "faro", "b", 0)
    trozo = grupo.fragmento(claves[1], 0, 4)
    huellas_r = {str(t): [{"sal": grupo.sal_relevo("s", 9, "faro", p, t),
                           "h": grupo.huella(grupo.sal_relevo("s", 9, "faro", p, t), grupo.codigo_tramo(k, t))}
                          for p, k in zip("abc", claves)] for t in range(4)}
    js = _js({"claves": claves, "cadena": ["a", "b", "c"], "ausentes": ["b"],
              "a": {"lat": LAT, "lon": LON}, "b": {"lat": DESTINO[0], "lon": DESTINO[1]},
              "codigo_huellas": {"0": {"b": {"sal": sal, "h": grupo.huella(sal, trozo)}}},
              "trozos": [[0, "b", trozo], [0, "b", [(d + 1) % 10 for d in trozo]]],
              "relevo_huellas": huellas_r, "n_tramos": 4,
              "codigos": [grupo.codigo_tramo(claves[2], 2), [9, 9, 9, 9]]})
    assert js["fragmentos"] == [[grupo.fragmento(k, r, 4) for r in range(3)] for k in claves]
    assert js["codigosTramo"] == [[grupo.codigo_tramo(k, t) for t in range(5)] for k in claves]
    ordenes = [grupo.presentes(grupo.orden_de_ronda(["a", "b", "c"], r), ["b"]) for r in range(3)]
    assert js["teclistas"] == [o[-1] for o in ordenes] and js["dictan"] == [o[:-1] for o in ordenes]
    assert js["corredores"] == ["a", "c", "a", "c"]  # sin «b», los dos que quedan se turnan
    assert abs(js["distancia"] - grupo._distancia_m(LAT, LON, *DESTINO)) < 0.01
    assert js["trozos"] == [True, False] and js["tramoDel"][0] == 2
    # Contrabando: «c» deja la mesa en la ronda y «a» pierde un dado.
    assert js["vivosConMascara"] == [1, 2, 0]


def _pierde(claves, mesa, vivos, r, cant, cara, apostador, retador):
    manos = [grupo.dados(claves[mesa[i]], r, vivos[i]) if vivos[i] > 0 else [] for i in range(len(mesa))]
    return retador if grupo.cuenta(manos, cara) >= cant else apostador


def test_contrabando_un_movil_apunta_y_los_demas_confirman_con_quien_se_va():
    mesa = ["a", "b", "c"]
    claves = {p: grupo.clave_de("s", 3, "faro", p) for p in mesa}
    # Ronda 0 la apunta «a» entera; «b» y «c» sólo confirman quién perdió. En la ronda 1, «c» deja la mesa.
    perdio0 = _pierde(claves, mesa, [2, 2, 2], 0, 1, 2, 0, 1)
    entera0 = [1, 2, 0, 1, perdio0, 0]
    corta0 = [-1, -1, -1, -1, perdio0, 0]
    corta1 = [-1, -1, -1, -1, 1, 0b100]
    registros = {"a": [entera0, corta1], "b": [corta0, corta1], "c": [corta0]}
    fundido, autores = grupo.fundir_registros(registros)
    assert autores == ["a", None] and fundido[0] == entera0 and fundido[1] == [-1, -1, -1, -1, 1, 4]
    res = grupo.repetir_dudo(claves, mesa, [], fundido, 2, 10)
    assert not res["fallos"] and res["rondas"] == 2
    assert res["vivos"][2] == 0  # se fue en la ronda 1: fuera desde ahí, la partida sigue sin él


# ---------------------------------------------------------------------------
# Con el servidor
# ---------------------------------------------------------------------------


def _ruta():
    base = {"lat": LAT, "lon": LON, "radius": 25}

    def nodo(i, titulo, game_id, **extra):
        return {"id": i, "title": titulo, **base, "config": {},
                "minigame": {"type": "circuit_matrix", "config": {"game_id": game_id, **extra}}}

    return [
        {"id": 501, "title": "Paso", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
        nodo(CODIGO, "Código", "codigo_partido"),
        nodo(RUMBO, "Rumbo", "rumbo_compartido", destino_lat=DESTINO[0], destino_lon=DESTINO[1]),
        nodo(RELEVO, "Relevo", "relevo_encadenado", tiempo_fijo_s=240),
        nodo(DUDO, "Contrabando", "dudo_contrabando"),
        {"id": 506, "title": "Fin", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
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
    admin = _admin()
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        "lista": [{"nombre": "Faro"}, {"nombre": "Ría"}], "modo": "media", "asignacion": EQUIPOS}})
    assert r.status_code == 200, r.text
    cli = {j: TestClient(main.app) for j in JUG}
    for j in JUG:
        assert cli[j].get(f"/api/game/{j}").status_code == 200
        _avanzar(cli[j], j, 0)
    return admin, cli


def _clave(j, nodo):
    return grupo.clave_de(main.get_session_signing_secret(), nodo, EQUIPOS[j], j)


def _hasta(cli, nivel):
    """Todos pasan los nodos de antes (sin jugar) hasta llegar a `nivel`."""
    for j in JUG:
        for n in range(main.load_player_progress()[j], nivel):
            _avanzar(cli[j], j, n, {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 0}})


def _estrellas(j):
    from backend.app.runtime import desbloqueos_glue

    return desbloqueos_glue.estrellas_de(j)["ganadas"]


# --- Código partido ---


def _filas_codigo(miembros, aus=(), estropear=None):
    """Lo que manda cada móvil tras jugar las tres rondas honradamente (`estropear(r, fila)` mete una trampa)."""
    largo = grupo.largo_codigo(len(miembros))
    filas = {j: [] for j in miembros if j not in aus}
    for r in range(grupo.RONDAS):
        orden = grupo.presentes(grupo.orden_de_ronda(miembros, r), aus)
        trozos = [grupo.fragmento(_clave(m, CODIGO), r, largo) for m in orden[:-1]]
        tecleado = ".".join("".join(map(str, t)) for t in trozos)
        fila = [r, "t", tecleado, 1, 4000 + 600 * largo * len(trozos), 1]
        if estropear:
            fila = estropear(r, fila)
        filas[orden[-1]].append(fila)
        for m in orden[:-1]:
            filas[m].append([r, "f", "", 0, 3000, 0])
    return {j: {"v": 1, "via": "juego", "grupo": {"aus": list(aus), "ms": 90_000, "c": f}} for j, f in filas.items()}


def test_codigo_partido_movil_recibe_solo_lo_suyo_con_2_y_con_5(mision):
    _, cli = mision
    secreto = main.get_session_signing_secret()
    for j, miembros in (("Ana", DOS), ("Cris", CINCO)):
        st, c = _config_de(cli[j], j, CODIGO)
        assert st.get("juego_de_grupo") == "grupo" and not c["solo"]
        assert [m["id"] for m in c["grupo"]] == miembros and c["largo"] == grupo.largo_codigo(len(miembros))
        assert c["clave"] == _clave(j, CODIGO) and c["tiempo_fijo_s"] == 180
        texto = json.dumps(c)
        for otro in miembros:
            if otro != j:
                assert grupo.clave_de(secreto, CODIGO, EQUIPOS[j], otro) not in texto
                trozo = "".join(map(str, grupo.fragmento(_clave(otro, CODIGO), 0, c["largo"])))
                assert c["huellas"]["0"][otro]["h"] == grupo.huella(c["huellas"]["0"][otro]["sal"], [int(x) for x in trozo])
        assert j not in c["huellas"]["0"]  # su propio trozo lo calcula él


def test_codigo_partido_con_y_sin_red_premio_y_tiempo_fijo(mision):
    admin, cli = mision
    for miembros in (DOS, CINCO):
        ev = _filas_codigo(miembros)
        for i, j in enumerate(miembros):
            if i == 0:
                _por_la_cola(cli[j], j, 1, CODIGO, ev[j])  # sin red: entra por la cola
            else:
                _avanzar(cli[j], j, 1, ev[j])
        inf = _informe(admin, CODIGO, EQUIPOS[miembros[0]])
        assert {j: a["estado"] for j, a in inf["jugadores"].items()} == {j: "confirmado" for j in miembros}
        assert all(a["rondas_ok"] == 3 for a in inf["jugadores"].values())
    for j in JUG:
        assert main.load_player_progress()[j] == 2
        assert _estrellas(j) == 2 + 2  # dos nodos superados + el premio entero
        reg = main.load_player_timers()[j]["nodos"]["1"]
        assert reg["applied_ms"] == 180_000 and reg["fuente"] == "grupo"  # sólo estrellas: el tiempo es el fijo


def test_codigo_partido_trampas_y_jugador_ausente(mision):
    admin, cli = mision
    # Equipo de 2: quien teclea dice haber acertado con otro código → resultado falso, sin premio.
    malo = _filas_codigo(DOS, estropear=lambda r, f: [r, "t", "0" * len(f[2]), 1, f[4], 1] if r == 0 else f)
    for j in DOS:
        _avanzar(cli[j], j, 1, malo[j])
    inf = _informe(admin, CODIGO, "faro")
    teclea0 = grupo.orden_de_ronda(DOS, 0)[-1]
    assert inf["jugadores"][teclea0]["estado"] == "dudoso" and "resultado_falso" in inf["jugadores"][teclea0]["motivos"]
    assert _estrellas(teclea0) == 2 and main.load_player_progress()[teclea0] == 2  # el nodo sigue superado
    # Equipo de 5 con Gus sin móvil: se marca y su trozo desaparece; los cuatro presentes juegan y cobran.
    ev = _filas_codigo(CINCO, aus=("Gus",))
    for j in CINCO[:-1]:
        _avanzar(cli[j], j, 1, ev[j])
    inf = _informe(admin, CODIGO, "ria")
    assert inf["jugadores"]["Gus"]["estado"] == "sin_datos"
    assert all(inf["jugadores"][j]["estado"] == "confirmado" and inf["jugadores"][j]["rondas_ok"] == 3 for j in CINCO[:-1])
    # Gus vuelve más tarde y sigue (sin jugar): nunca se queda bloqueado.
    _avanzar(cli["Gus"], "Gus", 1, {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 0}})
    assert main.load_player_progress()["Gus"] == 2


def test_codigo_partido_mirar_de_mas_y_teclear_imposiblemente_rapido(mision):
    admin, cli = mision
    ev = _filas_codigo(CINCO, estropear=lambda r, f: [r, "t", f[2], 1, 500, 1] if r == 1 else f)
    mira = grupo.orden_de_ronda(CINCO, 2)[0]
    fila = next(f for f in ev[mira]["grupo"]["c"] if f[0] == 2)
    fila[4] = grupo.VISTA_MS + 5000
    for j in CINCO:
        _avanzar(cli[j], j, 1, ev[j])
    inf = _informe(admin, CODIGO, "ria")
    rapido = grupo.orden_de_ronda(CINCO, 1)[-1]
    assert "demasiado_rapido" in inf["jugadores"][rapido]["motivos"]
    assert "mira_de_mas" in inf["jugadores"][mira]["motivos"]


# --- Rumbo compartido ---


def _ev_rumbo(llego, gps=None, aus=()):
    ev = {"v": 1, "via": "juego", "grupo": {"aus": list(aus), "ms": 200_000, "llego": 1 if llego else 0}}
    if gps:
        ev["gps"] = [{"lat": gps[0], "lon": gps[1], "acc": 8, "src": "real", "t": 1}]
    return ev


def test_rumbo_compartido_un_tramo_por_movil_con_2_y_con_5(mision):
    _, cli = mision
    for j, miembros in (("Bea", DOS), ("Eva", CINCO)):
        _, c = _config_de(cli[j], j, RUMBO)
        assert not c["sin_destino"] and len(c["tramos"]) == len(miembros) and c["radio_m"] == 20
        assert [m["id"] for m in c["grupo"]] == miembros


def test_rumbo_compartido_llegada_trampa_ausente_y_sin_red(mision):
    admin, cli = mision
    _hasta(cli, 2)
    cerca = (DESTINO[0] + 0.00005, DESTINO[1])
    # Equipo de 2: Ana llega con red; Bea, por la cola.
    _avanzar(cli["Ana"], "Ana", 2, _ev_rumbo(True, cerca))
    _por_la_cola(cli["Bea"], "Bea", 2, RUMBO, _ev_rumbo(True, cerca))
    inf = _informe(admin, RUMBO, "faro")
    assert all(a["estado"] == "confirmado" and a["estrellas"] == 2 for a in inf["jugadores"].values())
    # Equipo de 5: Cris dice que llegó y su GPS está en el nodo → llegada falsa. Gus falta. Dani se rinde.
    _avanzar(cli["Cris"], "Cris", 2, _ev_rumbo(True, (LAT, LON)))
    _avanzar(cli["Dani"], "Dani", 2, _ev_rumbo(False, (LAT, LON)))
    for j in ("Eva", "Fran"):
        _avanzar(cli[j], j, 2, _ev_rumbo(True, cerca, aus=("Gus",)))
    inf = _informe(admin, RUMBO, "ria")["jugadores"]
    assert inf["Cris"]["estado"] == "dudoso" and inf["Cris"]["motivos"] == ["llegada_falsa"]
    assert inf["Dani"]["estado"] == "confirmado" and inf["Dani"]["estrellas"] == 0
    assert inf["Eva"]["estrellas"] == inf["Fran"]["estrellas"] == 2 and inf["Gus"]["estado"] == "sin_datos"
    assert _estrellas("Eva") == 3 + 2 and _estrellas("Cris") == 3 and _estrellas("Dani") == 3
    for j in ("Ana", "Bea", "Cris", "Dani", "Eva", "Fran"):
        assert main.load_player_progress()[j] == 3 and main.load_player_timers()[j]["nodos"]["2"]["applied_ms"] == 180_000


# --- Cadena de códigos ---


def _ev_relevo(miembros, j, aus=(), fin=True, estropear=None):
    """El registro de un móvil tras una cadena honrada: corre sus tramos y teclea el código del anterior."""
    n = grupo.tramos_relevo(len(miembros))
    pres = [m for m in miembros if m not in aus]
    corridos, tecleados = [], []
    for t in range(n):
        if pres[t % len(pres)] == j:
            if t > 0 and pres[(t - 1) % len(pres)] != j:
                anterior = pres[(t - 1) % len(pres)]
                tecleados.append([t - 1, "".join(map(str, grupo.codigo_tramo(_clave(anterior, RELEVO), t - 1)))])
            corridos.append([t, 20_000])
    if fin and pres[(n - 1) % len(pres)] != j:
        tecleados.append([n - 1, "".join(map(str, grupo.codigo_tramo(_clave(pres[(n - 1) % len(pres)], RELEVO), n - 1)))])
    g = {"aus": list(aus), "ms": 150_000, "t": corridos, "k": tecleados, "fin": 1 if fin else 0}
    if estropear:
        estropear(g)
    return {"v": 1, "via": "juego", "grupo": g}


def test_relevo_encadenado_con_2_y_con_5_ausente_y_trampas(mision):
    admin, cli = mision
    _, c2 = _config_de(cli["Ana"], "Ana", RELEVO)
    _, c5 = _config_de(cli["Cris"], "Cris", RELEVO)
    assert c2["tramos"] == 4 and c5["tramos"] == 5 and c2["reto_config"]["game_id"] == "spark_radar"
    assert c2["tiempo_fijo_s"] == 240 and len(c5["huellas"]["0"]) == 5
    _hasta(cli, 3)
    # Equipo de 2: cada uno corre dos tramos; Bea, sin red.
    _avanzar(cli["Ana"], "Ana", 3, _ev_relevo(DOS, "Ana"))
    _por_la_cola(cli["Bea"], "Bea", 3, RELEVO, _ev_relevo(DOS, "Bea"))
    inf = _informe(admin, RELEVO, "faro")["jugadores"]
    assert all(a["estado"] == "confirmado" and a["estrellas"] == 2 for a in inf.values())
    # Equipo de 5 con Gus caído: sus tramos pasan al siguiente. Fran se inventa el código final → final falso.
    aus = ("Gus",)

    def inventa(g):
        g["k"] = [k for k in g["k"] if k[0] != 4]
        g["t"] = [t for t in g["t"] if t[0] != 4]

    for j in ("Cris", "Dani", "Eva"):
        _avanzar(cli[j], j, 3, _ev_relevo(CINCO, j, aus))
    _avanzar(cli["Fran"], "Fran", 3, _ev_relevo(CINCO, "Fran", aus, estropear=inventa))
    inf = _informe(admin, RELEVO, "ria")["jugadores"]
    assert all(inf[j]["estado"] == "confirmado" and inf[j]["estrellas"] == 2 for j in ("Cris", "Dani", "Eva"))
    assert inf["Fran"]["estado"] == "dudoso" and "final_falso" in inf["Fran"]["motivos"]
    assert inf["Gus"]["estado"] == "sin_datos"
    assert main.load_player_timers()["Cris"]["nodos"]["3"]["applied_ms"] == 240_000


def test_relevo_codigo_falso_y_tramo_imposible(mision):
    admin, cli = mision
    _hasta(cli, 3)

    def falso(g):
        g["k"] = [[k[0], "0000" if k[1] != "0000" else "1111"] for k in g["k"]]
        g["t"] = [[t, 1000] for t, _ in g["t"]]

    for j in DOS:
        _avanzar(cli[j], j, 3, _ev_relevo(DOS, j, estropear=falso if j == "Bea" else None))
    inf = _informe(admin, RELEVO, "faro")["jugadores"]
    assert {"codigo_falso", "demasiado_rapido"} <= set(inf["Bea"]["motivos"]) and inf["Bea"]["estrellas"] == 0


# --- Solo, sin grupo, y Contrabando con quien deja la mesa ---


def test_quien_se_queda_solo_sigue_la_ruta_gratis(mision):
    admin, cli = mision
    # Ana marca a Bea como ausente (su única compañera): sigue sin jugar, sin estrellas y sin «dudoso».
    for nodo in (CODIGO, RUMBO, RELEVO, DUDO):
        _avanzar(cli["Ana"], "Ana", main.load_player_progress()["Ana"],
                 {"v": 1, "via": "juego", "grupo": {"aus": ["Bea"], "ms": 0}})
        ana = _informe(admin, nodo, "faro")["jugadores"]["Ana"]
        assert ana["estado"] != "dudoso", (nodo, ana)
    assert main.load_player_progress()["Ana"] == 5 and _estrellas("Ana") == 5


def test_contrabando_con_confirmaciones_y_quien_deja_la_mesa_en_el_servidor(mision):
    admin, cli = mision
    _hasta(cli, 4)  # al nodo de Contrabando
    mesa = DOS
    claves = {j: _clave(j, DUDO) for j in mesa}
    ini = grupo.dados_iniciales(2)
    log, vivos = [], [ini, ini]
    r = 0
    while all(v > 0 for v in vivos) and r < 6:
        apuesta = [1, 2, r % 2, 1 - r % 2]
        perdedor = _pierde(claves, mesa, vivos, r, *apuesta)
        log.append(apuesta + [perdedor, 0])
        vivos[perdedor] -= 1
        r += 1
    ganador = next(i for i, v in enumerate(vivos) if v > 0)
    entera = {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 120_000, "l": log, "g": ganador}}
    corta = {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 120_000,
                                                "l": [[-1, -1, -1, -1, e[4], 0] for e in log], "g": ganador}}
    _avanzar(cli["Ana"], "Ana", 4, entera)
    _por_la_cola(cli["Bea"], "Bea", 4, DUDO, corta)
    inf = _informe(admin, DUDO, "faro")["jugadores"]
    assert inf["Ana"]["estado"] == inf["Bea"]["estado"] == "confirmado", inf
    # Mesa de 5: Gus deja la mesa en la ronda 0 (máscara) y la partida sigue entre cuatro.
    mesa5 = CINCO
    claves5 = {j: _clave(j, DUDO) for j in mesa5}
    ini5 = grupo.dados_iniciales(5)
    vivos5 = [ini5] * 5
    vivos5 = [v if i != 4 else 0 for i, v in enumerate(vivos5)]
    apuesta = [1, 2, 0, 1]
    perdio = _pierde(claves5, mesa5, vivos5, 0, *apuesta)
    log5 = [apuesta + [perdio, 0b10000]]
    for j in mesa5[:-1]:
        _avanzar(cli[j], j, 4, {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 60_000, "l": log5, "g": -1}})
    inf5 = _informe(admin, DUDO, "ria")["jugadores"]
    assert all(inf5[j]["estado"] != "dudoso" for j in mesa5[:-1]), inf5


# ---------------------------------------------------------------------------
# Limpieza (6/12): alias de los juegos retirados, niveles del panel y la salida al cerrar la app
# ---------------------------------------------------------------------------


def test_limpieza_en_el_movil_alias_niveles_y_cerrar_la_app():
    import shutil
    import subprocess
    from pathlib import Path

    raiz = Path(__file__).resolve().parents[1]
    node = shutil.which("node")
    if not node or not (raiz / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    r = subprocess.run([node, str(raiz / "tests" / "js" / "juegos_6_12.cjs")], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    js = json.loads(r.stdout)
    a = js["alias"]
    assert (a["relevo"]["type"], a["relevo"]["config"]["game_id"]) == ("signal_hunt", "simple_checkpoint")
    assert (a["audio"]["type"], a["audio"]["config"]["game_id"]) == ("circuit_matrix", "sequence_code")
    assert a["rumbo"]["config"]["game_id"] == "rumbo_doble" and a["rumbo"]["config"]["targets"][0]["bearing_deg"] == 270
    assert a["faros"]["config"] == {"game_id": "rumbo_doble", "targets": [{"bearing_deg": 10}]}  # Faros no se toca
    assert js["resuelto"] == "sequence_code"
    # El mismo alias que el servidor.
    from backend.app.runtime.minigames import alias_de_juego

    assert alias_de_juego("audio_challenge", {})[1]["game_id"] == "sequence_code"
    assert alias_de_juego("signal_hunt", {"game_id": "team_relay"})[1]["game_id"] == "simple_checkpoint"
    # Mosaico desde el 3; Mastermind como mucho el 3.
    assert js["niveles"] == {"mosaico": [3, 4, 5], "mastermind": [1, 2, 3], "balanza": [1, 2, 3, 4, 5]}
    # Cerrar la app del todo: la salida guardada se cobra al volver si duró 6 s o más.
    assert js["salida"]["corta"] is None and js["salida"]["nada"] is None
    assert js["salida"]["larga"]["motivo"] == "salio_app"
