# -*- coding: utf-8 -*-
"""Quince jugadores en tres equipos por la ruta con un cofre, con cobertura mixta (30/11).

Por TestClient y en hilos, sin navegador. Cada equipo tiene sus móviles:

  red        con cobertura todo el rato (/api/advance)
  sin_red    todo a la cola; sube al final (la llave, el cofre y los avances juntos, desordenados)
  a_saltos   nodo sí, nodo no
  tarde      con red, pero su cola (la llave) sube la última, después de que los demás ya abrieran

A mitad de ruta la clasificación de equipos es provisional y estima con la mediana; al final, con todo subido, es
definitiva y el tiempo de cada equipo es la media exacta de los totales individuales. Todos los cofres se abren (con y
sin red) y quedan confirmados, salvo la trampa: alguien que teclea la llave de un compañero antes de que él la gane.
Y cambiar a alguien de equipo con la misión en marcha se rechaza sin confirmar.
"""
import os
import random
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-equipos-15-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import cerradura, player_timers  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

SESION = "sesion-admin-15"
JUG = [f"J{i:02d}" for i in range(1, 16)]
EQUIPOS = {"faro": JUG[0:5], "castro": JUG[5:10], "ria": JUG[10:15]}
MODOS = ["red", "sin_red", "a_saltos", "tarde", "red"]
NODOS = 4
COFRE = 302


def _ruta():
    base = {"lat": 40.5, "lon": -3.5, "radius": 25}
    return [
        {"id": 301, "title": "Salida", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
        {"id": COFRE, "title": "Cofre", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "cerradura_tres_llaves"}}, "config": {}},
        {"id": 303, "title": "Puente", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
        {"id": 304, "title": "Fin", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
    ]


def _iso(min_atras):
    return (datetime.now(timezone.utc) - timedelta(minutes=min_atras)).isoformat().replace("+00:00", "Z")


@pytest.fixture
def ruta(monkeypatch, tmp_path):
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
    monkeypatch.setattr(main, "HEARTBEAT_MIN_INTERVAL_SECONDS", 0)
    main.clear_player_rate_limits()
    admin = TestClient(main.app)
    admin.cookies.set(main.ADMIN_SESSION_COOKIE, SESION)
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        "lista": [{"nombre": "Faro"}, {"nombre": "Castro"}, {"nombre": "Ría"}], "modo": "media",
        "asignacion": {j: e for e, js in EQUIPOS.items() for j in js}}})
    assert r.status_code == 200, r.text
    return admin


class Movil:
    def __init__(self, user, modo, rnd):
        self.user, self.modo, self.rnd = user, modo, rnd
        self.http = TestClient(main.app)
        datos = self.http.get(f"/api/game/{user}?offline_pack=true").json()
        nodo = next(s for s in datos["stages"] if str(s["id"]) == str(COFRE))
        self.cofre = (nodo.get("minigame") or {}).get("config") or nodo.get("config")
        self.nivel = 0
        self.cola = []

    def llaves(self):
        return [cerradura.llave(c["semilla"]) for c in self.cofre["cerraduras"]]

    def sin_red(self, nodo):
        return self.modo == "sin_red" or (self.modo == "a_saltos" and nodo % 2 == 1)

    def evento(self, tipo, payload, node_id):
        return {"client_event_id": f"{self.user}:{tipo}:{uuid.uuid4().hex[:8]}", "type": tipo, "node_id": str(node_id),
                "payload": payload}

    def subir(self, desordenar=False):
        if not self.cola:
            return
        tanda = list(self.cola)
        if desordenar:
            self.rnd.shuffle(tanda)
        r = self.http.post("/api/events/sync", json={"user": self.user, "events": tanda})
        assert r.status_code == 200, r.text
        quedan = [e for e, res in zip(tanda, r.json()["events"]) if res["status"] == "failed"]
        self.cola = quedan
        if quedan:  # «behind»: falta un avance anterior que llega en la misma tanda; se reintenta en orden
            r = self.http.post("/api/events/sync", json={"user": self.user, "events": sorted(
                quedan, key=lambda e: e["payload"].get("level_before", -1))})
            self.cola = [e for e, res in zip(quedan, r.json()["events"]) if res["status"] == "failed"]

    def completar(self, nodo, minutos_atras, evidencia=None):
        tiempo = self.rnd.randint(20_000, 90_000)
        evidencia = evidencia or {"v": 1, "via": "juego"}
        penal = cerradura.penalizacion_minima(evidencia)
        if self.sin_red(nodo) or self.cola:
            self.cola.append(self.evento("node_completed", {
                "code": "OK", "level_before": nodo, "time_spent_ms": tiempo, "penalty_ms": penal,
                "local_created_at": _iso(minutos_atras), "evidence": evidencia}, 301 + nodo))
        else:
            r = self.http.post("/api/advance", json={"user": self.user, "code": "OK", "level_before": nodo,
                                                     "time_spent_ms": tiempo, "penalty_ms": penal, "evidence": evidencia})
            assert r.status_code == 200 and r.json()["status"] == "ok", r.text
        self.nivel = nodo + 1

    def ganar_llave(self, minutos_atras):
        ev = self.evento("llave_ganada", {"simbolo": self.cofre["mio"], "local_created_at": _iso(minutos_atras),
                                          "evidence": {"gps": [{"t": 1, "lat": 40.5, "lon": -3.5, "acc": 6, "src": "real"}]}},
                         COFRE)
        if self.modo in ("sin_red", "tarde") or self.sin_red(1):
            self.cola.insert(0, ev)
        else:
            r = self.http.post("/api/events/sync", json={"user": self.user, "events": [ev]})
            assert r.status_code == 200

    def abrir(self, minutos_atras, combinacion=None):
        ev = {"v": 1, "via": "juego", "cofre": {"simbolo": self.cofre["mio"], "combinacion": combinacion or self.llaves(),
                                                "prestadas": [], "fallos": 0, "llaves_ms": {}}}
        self.completar(1, minutos_atras, ev)


def _equipo(admin):
    return admin.post("/api/admin/equipos", json={"accion": "ver"}).json()


def test_quince_jugadores_tres_equipos_cobertura_mixta(ruta):
    admin = ruta
    rnd = random.Random(30112026)
    moviles = {j: Movil(j, MODOS[i % len(MODOS)], random.Random(rnd.random())) for i, j in enumerate(JUG)}
    assert {m.cofre["equipo"] for m in moviles.values()} == set(EQUIPOS)

    # Nodo 0 a la vez, en hilos.
    with ThreadPoolExecutor(max_workers=15) as hilos:
        list(hilos.map(lambda m: m.completar(0, 30), moviles.values()))

    # El cofre: cada equipo junto. Llaves hace 20 min, aperturas hace 19. En Ría, J12 (sin red) teclea a los 25 min la llave de
    # J11 y J13, que no la ganan hasta los 20: la trampa (no pudo oírlas).
    def cofre(m):
        m.ganar_llave(20)
        m.abrir(25 if m.user == "J12" else 19)
    with ThreadPoolExecutor(max_workers=15) as hilos:
        list(hilos.map(cofre, moviles.values()))

    # Ría se adelanta y Faro y Castro van por el nodo 2: provisional, estimado con la mediana.
    for j in EQUIPOS["ria"]:
        moviles[j].completar(2, 10)
    for m in moviles.values():
        if m.modo not in ("sin_red", "tarde"):
            m.subir()
    a_mitad = _equipo(admin)["clasificacion"]
    assert a_mitad["activos"] and not a_mitad["definitiva"]
    assert any(f["faltan"] for f in a_mitad["equipos"]), "los móviles sin red tienen que salir como «falta dato»"
    assert all(f["tiempo_ms"] for f in a_mitad["equipos"])

    # Cambiar a alguien de equipo a mitad de ruta: congelado.
    r = admin.post("/api/admin/equipos", json={"accion": "guardar", "equipos": {
        "lista": [{"nombre": "Faro"}, {"nombre": "Castro"}, {"nombre": "Ría"}], "modo": "media",
        "asignacion": {**{j: e for e, js in EQUIPOS.items() for j in js}, "J01": "ria"}}})
    assert r.status_code == 409

    # Resto de la ruta y, al final, todos suben su cola (desordenada).
    for m in moviles.values():
        for nodo in range(m.nivel, NODOS):
            m.completar(nodo, 9 - nodo)
    with ThreadPoolExecutor(max_workers=15) as hilos:
        list(hilos.map(lambda m: m.subir(desordenar=True), moviles.values()))
    for m in moviles.values():
        m.subir()
        assert not m.cola, (m.user, m.modo, m.cola)
        assert main.get_player_progress_level(m.user, 0) == NODOS, m.user
        # Presencia «en vivo» (latido): los datos de todos están al día.
        assert m.http.post("/api/heartbeat", json={"user": m.user, "lat": 40.5, "lon": -3.5, "gps_status": "ok"}).status_code == 200

    final = _equipo(admin)
    clasif = final["clasificacion"]
    assert clasif["definitiva"], clasif
    timers = main.load_player_timers()
    esperado = {e: round(sum(player_timers.total_de_la_entrada(timers[j]) for j in js) / len(js)) for e, js in EQUIPOS.items()}
    assert {f["id"]: f["tiempo_ms"] for f in clasif["equipos"]} == esperado
    assert [f["id"] for f in clasif["equipos"]] == sorted(esperado, key=esperado.get)

    # Los cofres: todos abiertos (con y sin red); confirmados menos la trampa, y completos Faro y Castro.
    cofres = {c["equipo"]: c for c in final["cofres"]}
    estados = {j: a["estado"] for c in cofres.values() for j, a in c["aperturas"].items()}
    assert set(estados) == set(JUG)
    assert estados.pop("J12") == "dudoso"
    assert set(estados.values()) == {"confirmado"}, estados
    assert cofres["faro"]["completo"] and cofres["castro"]["completo"] and not cofres["ria"]["completo"]
    assert cerradura.estrellas_de_cofres(main, "J01") == 3 and cerradura.estrellas_de_cofres(main, "J12") == 0
