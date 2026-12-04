# -*- coding: utf-8 -*-
"""Los juegos de grupo (y la Cerradura) con equipos de 2 a 5 personas (4/12).

El organizador aún no tiene ruta ni historia: los juegos valen para cualquier ruta, con 8, 10, 12 o 15 jugadores en 2 o 3
equipos (2×4, 2×5, 3×4, 3×5), con equipos desiguales y con alguien que no viene. Aquí se mide:

* la duración estimada por tamaño de equipo (objetivo 2-5 min), con las partidas de Contrabando simuladas de verdad;
* la dificultad del Semáforo según el largo de la fila (probabilidad de que el mensaje llegue entero);
* la Cerradura: cada cerradura con dueño o libre y nadie con más de 2 retos;
* escenarios completos por TestClient: todo confirmado, nada bloqueado y el premio igual para igual esfuerzo.
"""
import os
import random
import statistics
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-escala-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import cerradura, desbloqueos_glue, grupo  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

SESION = "sesion-admin-escala"
SEMAFORO, DUDO = 602, 603
EQUIPOS_ID = ("faro", "castro", "ria")
NOMBRES = ("Faro", "Castro", "Ría")

# (jugadores, tamaños de los equipos)
ESCENARIOS = [
    (8, (4, 4)),
    (10, (5, 5)),
    (12, (4, 4, 4)),
    (15, (5, 5, 5)),
    (9, (4, 5)),          # desigual
    (11, (3, 4, 4)),      # desigual
    (14, (5, 5, 4)),      # alguien que no viene
    (5, (2, 3)),          # el más pequeño
]


# ---------------------------------------------------------------------------
# Medidas (puras)
# ---------------------------------------------------------------------------


def _rondas_medias(n, azar_base=0, veces=200):
    """Dudas que dura una partida honrada de una mesa de `n`, con el tope de la mesa."""
    ini, tope = grupo.dados_iniciales(n), grupo.tope_de_rondas(n)
    salidas = []
    for s in range(veces):
        azar = random.Random(azar_base * 1000 + s)
        ids = [f"j{i}" for i in range(n)]
        claves = {p: grupo.clave_de("x", 1, "e", p) for p in ids}
        vivos, r = [ini] * n, 0
        while sum(1 for v in vivos if v > 0) > 1 and r < tope:
            act = [i for i, v in enumerate(vivos) if v > 0]
            a, b = azar.sample(act, 2)
            manos = [grupo.dados(claves[ids[i]], r, vivos[i]) if vivos[i] > 0 else [] for i in range(n)]
            cara = azar.randint(1, 6)
            cant = max(1, round(sum(vivos) / 3) + azar.randint(-1, 2))  # apuestas razonables, no al azar puro
            vivos[b if grupo.cuenta(manos, cara) >= cant else a] -= 1
            r += 1
        salidas.append(r)
    return statistics.mean(salidas)


def _prob_mensaje(largo_fila, por_gesto=0.04, intentos=3, azar=None, veces=1500):
    """Probabilidad de que un mensaje llegue entero con una fila de `largo_fila`: cada salto de brazos se equivoca con
    `por_gesto` por gesto; el último puede volver a mirar hasta `intentos` veces (los brazos se repiten)."""
    azar = azar or random.Random(5)
    ok = 0
    for _ in range(veces):
        n = 4  # largo medio de los tres mensajes (3, 4 y 5)
        limpio = True
        for salto in range(largo_fila - 1):
            ultimo = salto == largo_fila - 2
            lecturas = intentos if ultimo else 1
            if not any(all(azar.random() > por_gesto for _ in range(n)) for _ in range(lecturas)):
                limpio = False
                break
        ok += limpio
    return ok / veces


def test_duracion_estimada_por_tamano_de_equipo():
    tabla = {}
    for n in (2, 3, 4, 5):
        tabla[n] = {"semaforo": grupo.minutos_semaforo(n), "dudo": grupo.minutos_dudo(n, _rondas_medias(n))}
    for n, t in tabla.items():
        assert 2.0 <= t["semaforo"] <= 5.0, (n, t)
        assert 2.0 <= t["dudo"] <= 5.0, (n, t)
    # Un equipo de 5 no tarda el doble que uno de 4, ni se aburre uno de 2.
    assert tabla[5]["semaforo"] <= tabla[4]["semaforo"] and tabla[5]["dudo"] <= 1.5 * tabla[4]["dudo"]
    assert tabla[2]["semaforo"] >= 2.0 and tabla[2]["dudo"] >= 2.0
    # Un equipo de 1 no juega (usa el respaldo).
    assert grupo.minutos_semaforo(1) == 0.0


def test_dificultad_del_semaforo_segun_la_fila():
    p = {largo: _prob_mensaje(largo) for largo in (2, 3, 4)}
    assert p[2] > p[3] > p[4]
    assert p[4] >= 0.55, p  # con una fila de 4 sigue siendo ganable


def test_cerradura_con_equipos_de_2_a_5():
    for n in (2, 3, 4, 5):
        miembros = [f"j{i}" for i in range(n)]
        duenos = cerradura.cerraduras(miembros)
        con_dueno = [d for d in duenos if d]
        assert len(duenos) == 3 and sum(len(d) for d in duenos) == n
        # Con 2, la tercera cerradura queda libre (se juega gratis); con 3-5 todas tienen dueño y nadie juega más de una.
        assert (len(con_dueno) == 3) == (n >= 3)
        assert max(len(d) for d in duenos) <= 2


def test_estimacion_del_panel_por_tamano():
    assert grupo.partir(["x"] * 5, grupo.TOPE_CADENA) and [len(c) for c in grupo.partir(["x"] * 5, 4)] == [3, 2]
    assert [grupo.dados_iniciales(n) * n for n in (2, 3, 4, 5)] == [6, 6, 8, 10]


# ---------------------------------------------------------------------------
# Escenarios completos
# ---------------------------------------------------------------------------


def _ruta():
    base = {"lat": 40.5, "lon": -3.5, "radius": 25}
    return [
        {"id": 601, "title": "Salida", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
        {"id": SEMAFORO, "title": "Semáforo", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "semaforo_brazos"}}, "config": {}},
        {"id": DUDO, "title": "Contrabando", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "dudo_contrabando"}}, "config": {}},
        {"id": 604, "title": "Cofre", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "cerradura_tres_llaves"}}, "config": {}},
    ]


def _montar(monkeypatch, tmp_path, tamanos):
    jugadores = [f"P{i:02d}" for i in range(1, sum(tamanos) + 1)]
    preparar_mision(monkeypatch, tmp_path)
    main.save_stages(main.STAGES_DB, _ruta())
    con_fecha = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {
        **con_fecha(), "players": list(jugadores),
        "player_profiles": [{"id": j, "display_name": j, "mode": "solo", "members": [j]} for j in jugadores],
    })
    for j in jugadores:
        main.set_player_progress_level(j, 0)
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    monkeypatch.setattr(main, "admin_request_authorized",
                        lambda request, data=None: request.cookies.get(main.ADMIN_SESSION_COOKIE) == SESION)
    monkeypatch.setattr(main, "REGISTRO_ANALISIS_DB", str(tmp_path / "registro_analisis.sqlite3"))
    monkeypatch.setattr(main, "ADVANCE_RATE_LIMIT_MAX", 100_000)
    monkeypatch.setattr(main, "EVENT_SYNC_RATE_LIMIT_MAX", 100_000)
    main.clear_player_rate_limits()
    admin = TestClient(main.app)
    admin.cookies.set(main.ADMIN_SESSION_COOKIE, SESION)
    equipos = {}
    it = iter(jugadores)
    for i, t in enumerate(tamanos):
        for _ in range(t):
            equipos[next(it)] = EQUIPOS_ID[i]
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        "lista": [{"nombre": NOMBRES[i]} for i in range(len(tamanos))], "modo": "media", "asignacion": equipos}})
    assert r.status_code == 200, r.text
    return admin, jugadores, equipos


def _config(cli, j, nodo):
    datos = cli.get(f"/api/game/{j}?offline_pack=true").json()
    st = next(s for s in datos["stages"] if str(s["id"]) == str(nodo))
    return (st.get("minigame") or {}).get("config") or st.get("config")


def _avanzar(cli, j, nivel, evidencia=None):
    r = cli.post("/api/advance", json={"user": j, "code": "OK", "level_before": nivel, "time_spent_ms": 60_000,
                                       "penalty_ms": 0, "evidence": evidencia or {"v": 1, "via": "juego"}})
    assert r.status_code == 200 and r.json()["status"] == "ok", r.text


def _semaforo_perfecto(cfgs):
    """Cada fila juega bien (se lee todo sin errores) sólo con lo que los móviles se bajaron."""
    informes = {}
    visto = set()
    for p, cfg in cfgs.items():
        cadena = [m["id"] for m in cfg["cadena"]]
        if tuple(cadena) in visto or len(cadena) < 2:
            continue
        visto.add(tuple(cadena))
        filas = {q: {"aus": [], "r": []} for q in cadena}
        for r in range(grupo.RONDAS):
            orden = grupo.orden_de_ronda(cadena, r)
            msg = grupo.mensaje(cfgs[orden[0]]["clave"], r)
            for k, q in enumerate(orden):
                if k == 0:
                    filas[q]["r"].append([r, "s", "", 0, 9000, 1])
                    continue
                ultimo = k == len(orden) - 1
                if ultimo:
                    hu = cfgs[q]["huellas"][str(r)]
                    assert grupo.huella(hu["sal"], msg) == hu["h"]  # el móvil del último lo comprueba solo
                filas[q]["r"].append([r, "v" if ultimo else "r", "".join(map(str, msg)), 1,
                                      (len(orden) - 1) * len(msg) * 3000, 1])
        informes.update(filas)
    return informes


def _contrabando(cfgs, miembros_mesa, azar):
    ini = cfgs[miembros_mesa[0]]["dados"]
    tope = cfgs[miembros_mesa[0]]["rondas_max"]
    vivos, log = [ini] * len(miembros_mesa), []
    while sum(1 for v in vivos if v > 0) > 1 and len(log) < tope:
        r = len(log)
        act = [i for i, v in enumerate(vivos) if v > 0]
        a, b = azar.sample(act, 2)
        manos = [grupo.dados(cfgs[miembros_mesa[i]]["clave"], r, vivos[i]) if vivos[i] > 0 else [] for i in range(len(vivos))]
        cara, cant = azar.randint(1, 6), azar.randint(1, max(1, sum(vivos)))
        pierde = b if grupo.cuenta(manos, cara) >= cant else a
        vivos[pierde] -= 1
        log.append([cant, cara, a, b, pierde])
    mejor = max(vivos)
    gan = [i for i, v in enumerate(vivos) if v == mejor]
    return log, (gan[0] if len(gan) == 1 else -1)


@pytest.mark.parametrize("jugadores,tamanos", ESCENARIOS, ids=[f"{j}j-{'x'.join(map(str, t))}" for j, t in ESCENARIOS])
def test_escenarios_de_8_a_15_jugadores_y_equipos_desiguales(monkeypatch, tmp_path, jugadores, tamanos):
    admin, jug, equipos = _montar(monkeypatch, tmp_path, tamanos)
    assert len(jug) == jugadores
    cli = {}
    for j in jug:
        cli[j] = TestClient(main.app)
        assert cli[j].get(f"/api/game/{j}").status_code == 200
    sem = {j: _config(cli[j], j, SEMAFORO) for j in jug}
    dud = {j: _config(cli[j], j, DUDO) for j in jug}
    cof = {j: _config(cli[j], j, 604) for j in jug}
    for j in jug:
        _avanzar(cli[j], j, 0)

    # Lo que se baja cada móvil escala con SU equipo: filas de ≤ 4, mesas de ≤ 5, dados y tope por mesa.
    for e, t in zip(EQUIPOS_ID, tamanos):
        mios = [j for j in jug if equipos[j] == e]
        assert len(mios) == t
        assert all(len(sem[j]["cadena"]) <= grupo.TOPE_CADENA for j in mios)
        assert all(len(dud[j]["mesa"]) <= grupo.TOPE_MESA for j in mios)
        assert {dud[j]["dados"] for j in mios} == {grupo.dados_iniciales(len(dud[mios[0]]["mesa"]))} or t > 5
        assert len({cof[j]["equipo"] for j in mios}) == 1

    # El Semáforo: cada fila juega bien y sube su informe; el último comprueba SOLO con lo que se bajó.
    informes = _semaforo_perfecto(sem)
    for j in jug:
        _avanzar(cli[j], j, 1, {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 120_000, "r": informes[j]["r"]}})
    # Contrabando: una mesa por equipo (con ≤ 5) y lo que cada móvil dice que pasó.
    mesas_vistas = {}
    for j in jug:
        mesa = tuple(m["id"] for m in dud[j]["mesa"])
        if mesa not in mesas_vistas:
            mesas_vistas[mesa] = _contrabando(dud, list(mesa), random.Random(f"{jugadores}-{mesa[0]}"))
        log, gan = mesas_vistas[mesa]
        _avanzar(cli[j], j, 2, {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 150_000, "l": log, "g": gan}})

    inf = admin.post("/api/admin/equipos", json={"accion": "ver"}).json()["juegos_grupo"]
    estados = {(c["juego"], j): a["estado"] for c in inf for j, a in c["jugadores"].items()}
    assert {v for (juego, _), v in estados.items() if juego == "semaforo_brazos"} == {"confirmado"}
    assert {v for (juego, _), v in estados.items() if juego == "dudo_contrabando"} == {"confirmado"}
    assert len(estados) == 2 * jugadores

    # Justo: el premio del Semáforo es igual para todos (nadie falló) y el de Contrabando, igual por jugar + 1 al ganador.
    ganadas = {j: desbloqueos_glue.estrellas_de(j)["ganadas"] for j in jug}
    por_nodo = 3  # salida, Semáforo y Contrabando superados
    base = {j: ganadas[j] - por_nodo for j in jug}
    assert max(base.values()) - min(base.values()) <= 1, base  # sólo el ganador de la mesa saca +1
    assert min(base.values()) == 2 + 2  # Semáforo (2) + jugar Contrabando (2)

    # Duración estimada: dentro de 2-5 min para cada equipo.
    for t in tamanos:
        assert 2.0 <= grupo.minutos_semaforo(t) <= 5.0
        assert 2.0 <= grupo.minutos_dudo(min(t, grupo.TOPE_MESA), _rondas_medias(min(t, grupo.TOPE_MESA), veces=60)) <= 5.0

    # La Cerradura con estos equipos: todas las cerraduras con dueño salvo con 2 (libre) y nadie juega más de 2 retos.
    for e, t in zip(EQUIPOS_ID, tamanos):
        duenos = cerradura.cerraduras([j for j in jug if equipos[j] == e])
        assert sum(len(d) for d in duenos) == t and max(len(d) for d in duenos) <= 2
