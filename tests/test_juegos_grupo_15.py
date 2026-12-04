# -*- coding: utf-8 -*-
"""Quince jugadores en tres equipos de cinco por una ruta con Semáforo de brazos y Contrabando ¡dudo!, con cobertura mixta (4/12).

Por TestClient y en hilos, sin navegador. Cada móvil sólo usa lo que se bajó de /api/game (su clave y sus huellas):

* Semáforo: cada equipo de cinco hace dos filas (3 + 2). Quien señala saca el mensaje de SU clave; los del medio y el
  último lo «ven» (con algún error de lectura) y el último comprueba contra su huella, con tres intentos.
* Contrabando: mesa de cinco con 2 dados cada uno; las apuestas son al azar y todos cuentan los dados que ven (los de
  los móviles de la mesa), como harían a mano.
* Durante el juego NO hay ninguna petición al servidor (se cuentan): todo sube después, por la cola o con el avance.
* Coberturas: red, sin_red (cola), a_saltos y tarde (con red, pero su cola sube la última). Uno de Castro tiene el
  móvil caído en el Semáforo (sus compañeros lo marcan ausente); uno de Ría nunca sube su informe de Contrabando.
* Trampas: en Ría, el último de una fila acierta lo que su compañero no señaló («atajo»); en Castro, uno da un
  resultado falso en una duda; en Faro, uno declara un ganador que no es.

Al final: nadie se queda bloqueado (todos superan la ruta), la clasificación de equipos sigue siendo la media exacta de
los tiempos (los juegos de grupo no la tocan) y los informes pesan decenas de bytes.
"""
import json
import os
import random
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-grupo-15-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import desbloqueos_glue, grupo, player_timers  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

SESION = "sesion-admin-grupo-15"
JUG = [f"J{i:02d}" for i in range(1, 16)]
EQUIPOS = {"faro": JUG[0:5], "castro": JUG[5:10], "ria": JUG[10:15]}
MODOS = ["red", "sin_red", "a_saltos", "tarde", "red"]
SEMAFORO, DUDO = 502, 503
NODOS = 4
CAIDO = "J07"       # Castro: sin móvil en el Semáforo
NO_SUBE = "J15"     # Ría: nunca sube su informe de Contrabando
ATAJO = "J13"       # Ría: acierta lo que su compañero no señaló
FALSO_DUDO = "J08"  # Castro: resultado falso en una duda
FALSO_GANA = "J04"  # Faro: ganador que no es


def _ruta():
    base = {"lat": 40.5, "lon": -3.5, "radius": 25}
    return [
        {"id": 501, "title": "Salida", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
        {"id": SEMAFORO, "title": "Semáforo", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "semaforo_brazos"}}, "config": {}},
        {"id": DUDO, "title": "Contrabando", **base,
         "minigame": {"type": "circuit_matrix", "config": {"game_id": "dudo_contrabando"}}, "config": {}},
        {"id": 504, "title": "Fin", **base, "minigame": {"type": "checkpoint", "config": {}}, "config": {}},
    ]


def _iso(min_atras):
    return (datetime.now(timezone.utc) - timedelta(minutes=min_atras)).isoformat().replace("+00:00", "Z")


class Cliente(TestClient):
    peticiones = 0

    def request(self, *a, **k):
        Cliente.peticiones += 1
        return super().request(*a, **k)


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
        self.http = Cliente(main.app)
        datos = self.http.get(f"/api/game/{user}?offline_pack=true").json()
        self.cfg = {}
        for nodo in (SEMAFORO, DUDO):
            st = next(s for s in datos["stages"] if str(s["id"]) == str(nodo))
            self.cfg[nodo] = (st.get("minigame") or {}).get("config") or st.get("config")
        self.nivel = 0
        self.cola = []
        self.informe_bytes = {}

    def sin_red(self, nodo):
        return self.modo == "sin_red" or (self.modo == "a_saltos" and nodo % 2 == 1)

    def completar(self, nodo, min_atras, evidencia=None):
        evidencia = evidencia or {"v": 1, "via": "juego"}
        tiempo = self.rnd.randint(20_000, 90_000)
        if self.sin_red(nodo) or self.cola:
            self.cola.append({"client_event_id": f"{self.user}:{nodo}:{uuid.uuid4().hex[:8]}", "type": "node_completed",
                              "node_id": str(501 + nodo), "payload": {
                                  "code": "OK", "level_before": nodo, "time_spent_ms": tiempo, "penalty_ms": 0,
                                  "local_created_at": _iso(min_atras), "evidence": evidencia}})
        else:
            r = self.http.post("/api/advance", json={"user": self.user, "code": "OK", "level_before": nodo,
                                                     "time_spent_ms": tiempo, "penalty_ms": 0, "evidence": evidencia})
            assert r.status_code == 200 and r.json()["status"] == "ok", r.text
        self.nivel = nodo + 1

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
        if quedan:
            r = self.http.post("/api/events/sync", json={"user": self.user, "events": sorted(
                quedan, key=lambda e: e["payload"].get("level_before", -1))})
            self.cola = [e for e, res in zip(quedan, r.json()["events"]) if res["status"] == "failed"]


# ---------------------------------------------------------------------------
# Lo que hacen los móviles y las personas (sin red)
# ---------------------------------------------------------------------------


def _ver(secuencia, azar, error):
    """Lo que alguien ve de unos brazos: a veces se equivoca en un gesto."""
    visto = list(secuencia)
    if azar.random() < error:
        i = azar.randrange(len(visto))
        visto[i] = (visto[i] + 1 + azar.randrange(7)) % 8
    return visto


def jugar_semaforo(moviles, equipo, azar):
    """Las filas de un equipo: {jugador: informe del móvil}."""
    miembros = EQUIPOS[equipo]
    informes = {}
    for cadena in grupo.partir(miembros, grupo.TOPE_CADENA):
        ausentes = [p for p in cadena if p == CAIDO]
        filas = {p: {"aus": ausentes, "r": []} for p in cadena if p not in ausentes}
        for r in range(3):
            orden = grupo.presentes(grupo.orden_de_ronda(cadena, r), ausentes)
            if len(orden) < 2:
                continue
            msg = grupo.mensaje(moviles[orden[0]].cfg[SEMAFORO]["clave"], r)  # el móvil del primero lo saca de SU clave
            actuado = msg
            for k, p in enumerate(orden):
                cfg = moviles[p].cfg[SEMAFORO]
                if k == 0:
                    filas[p]["r"].append([r, "s", "", 0, 9000, 1])
                    continue
                if p == ATAJO and k == len(orden) - 1 and r == 0 and len(orden) >= 3:
                    # Hace trampa: sin ver los brazos de nadie, acierta el mensaje entero (mira el móvil del primero).
                    typed, intentos, ok = msg, 1, 1
                    ms = 4_000
                else:
                    typed, intentos, ok = None, 0, 0
                    for _ in range(3):
                        intentos += 1
                        # (J12 lee mal en la ronda 0 de su fila: así el atajo de J13 se nota.)
                        fallo = 1.0 if (p == "J12" and r == 0) else (0.15 if k < len(orden) - 1 else 0.1)
                        typed = _ver(actuado, azar, fallo)
                        if k == len(orden) - 1:
                            hu = cfg["huellas"].get(str(r))
                            if hu and grupo.huella(hu["sal"], typed) == hu["h"]:
                                ok = 1
                                break
                        else:
                            break
                    ms = (len(orden) - 1) * len(msg) * 3000 + azar.randint(0, 4000)
                    if k < len(orden) - 1:
                        ok = 1  # los del medio no saben el resultado; lo dice quien comprueba, y ellos lo apuntan
                filas[p]["r"].append([r, "v" if k == len(orden) - 1 else "r", "".join(map(str, typed if isinstance(typed, list) else msg)), intentos, ms, ok])
                actuado = typed if isinstance(typed, list) else msg
        informes.update(filas)
    return informes


def jugar_contrabando(moviles, equipo, azar):
    """Una mesa de cinco: lo que apunta cada móvil (el mismo registro, salvo las trampas)."""
    mesa = grupo.partir(EQUIPOS[equipo], grupo.TOPE_MESA)[0]
    ini = moviles[mesa[0]].cfg[DUDO]["dados"]
    vivos = [ini] * len(mesa)
    log = []
    while sum(1 for v in vivos if v > 0) > 1 and len(log) < moviles[mesa[0]].cfg[DUDO]["rondas_max"]:
        r = len(log)
        activos = [i for i, v in enumerate(vivos) if v > 0]
        apostador, retador = azar.sample(activos, 2)
        # Todos enseñan los dados de SU móvil (su propia clave) y se cuentan.
        manos = [grupo.dados(moviles[mesa[i]].cfg[DUDO]["clave"], r, vivos[i]) if vivos[i] > 0 else [] for i in range(len(mesa))]
        cara, cant = azar.randint(1, 6), azar.randint(1, max(1, sum(vivos)))
        pierde = retador if grupo.cuenta(manos, cara) >= cant else apostador
        vivos[pierde] -= 1
        log.append([cant, cara, apostador, retador, pierde])
    mejor = max(vivos)
    ganadores = [i for i, v in enumerate(vivos) if v == mejor]
    return mesa, log, (ganadores[0] if len(ganadores) == 1 else -1)


def _informe(admin, nodo):
    datos = admin.post("/api/admin/equipos", json={"accion": "ver"}).json()
    return {c["equipo"]: c for c in datos["juegos_grupo"] if str(c["nodo"]) == str(nodo)}, datos


def test_quince_jugadores_tres_equipos_semaforo_y_contrabando_con_cobertura_mixta(ruta):
    admin = ruta
    rnd = random.Random(4122026)
    moviles = {j: Movil(j, MODOS[i % len(MODOS)], random.Random(rnd.random())) for i, j in enumerate(JUG)}
    assert {m.cfg[SEMAFORO]["equipo"] for m in moviles.values()} == set(EQUIPOS)
    # Cada móvil se bajó SU clave y ninguna ajena.
    claves = [m.cfg[SEMAFORO]["clave"] for m in moviles.values()]
    assert len(set(claves)) == 15
    assert all(c not in json.dumps(m.cfg) for m in moviles.values() for c in claves if c != m.cfg[SEMAFORO]["clave"] and c != m.cfg[DUDO]["clave"])

    with ThreadPoolExecutor(max_workers=15) as hilos:
        list(hilos.map(lambda m: m.completar(0, 30), moviles.values()))

    # ---- Semáforo: se juega SIN ninguna petición al servidor ----
    antes = Cliente.peticiones
    informes_sem = {}
    for e in EQUIPOS:
        informes_sem.update(jugar_semaforo(moviles, e, random.Random(f"sem{e}")))
    mesas = {e: jugar_contrabando(moviles, e, random.Random(f"dudo{e}")) for e in EQUIPOS}
    assert Cliente.peticiones == antes, "durante el juego no puede haber tráfico"

    def semaforo(m):
        if m.user == CAIDO:
            m.completar(1, 20)  # sin móvil: pasa el nodo con el código de respaldo, sin informe
            return
        ev = {"v": 1, "via": "juego", "grupo": {"aus": informes_sem[m.user]["aus"], "ms": 100_000, "r": informes_sem[m.user]["r"]}}
        m.informe_bytes["semaforo"] = len(json.dumps(ev["grupo"], separators=(",", ":")).encode())
        m.completar(1, 20, ev)
    with ThreadPoolExecutor(max_workers=15) as hilos:
        list(hilos.map(semaforo, moviles.values()))

    def contrabando(m):
        equipo = m.cfg[SEMAFORO]["equipo"]
        mesa, log, ganador = mesas[equipo]
        if m.user == NO_SUBE:
            m.completar(2, 12)
            return
        if m.user == FALSO_DUDO:
            log = [list(e) for e in log]
            log[0][4] = log[0][2] if log[0][4] == log[0][3] else log[0][3]
        if m.user == FALSO_GANA:
            ganador = (ganador + 1) % len(mesa) if ganador >= 0 else 0
        ev = {"v": 1, "via": "juego", "grupo": {"aus": [], "ms": 150_000, "l": log, "g": ganador}}
        m.informe_bytes["dudo"] = len(json.dumps(ev["grupo"], separators=(",", ":")).encode())
        m.completar(2, 12, ev)
    with ThreadPoolExecutor(max_workers=15) as hilos:
        list(hilos.map(contrabando, moviles.values()))

    # A mitad: suben los que tienen red; los de la cola siguen «sin datos».
    for m in moviles.values():
        if m.modo not in ("sin_red", "tarde"):
            m.subir()
    sem_a_mitad, _ = _informe(admin, SEMAFORO)
    assert any(a["estado"] == "sin_datos" for c in sem_a_mitad.values() for a in c["jugadores"].values())

    # El último nodo y, al final, todos suben su cola (desordenada).
    for m in moviles.values():
        m.completar(3, 5)
    with ThreadPoolExecutor(max_workers=15) as hilos:
        list(hilos.map(lambda m: m.subir(desordenar=True), moviles.values()))
    for m in moviles.values():
        m.subir()
        assert not m.cola, (m.user, m.modo, m.cola)
        assert main.get_player_progress_level(m.user, 0) == NODOS, m.user  # nadie se queda bloqueado
        # Presencia «en vivo» (latido): los datos de todos están al día.
        assert m.http.post("/api/heartbeat", json={"user": m.user, "lat": 40.5, "lon": -3.5, "gps_status": "ok"}).status_code == 200

    # ---- Lo que ve el organizador ----
    sem, datos = _informe(admin, SEMAFORO)
    estados = {j: a["estado"] for c in sem.values() for j, a in c["jugadores"].items()}
    assert set(estados) == set(JUG)
    assert estados[CAIDO] == "sin_datos"
    assert estados[ATAJO] == "dudoso" and "atajo" in sem["ria"]["jugadores"][ATAJO]["motivos"]
    honrados = [j for j in JUG if j not in (CAIDO, ATAJO)]
    assert {estados[j] for j in honrados} <= {"confirmado", "pendiente"}, {j: estados[j] for j in honrados}
    # Con todo subido, nadie queda pendiente en las filas que tienen a su último con datos.
    assert sum(1 for j in honrados if estados[j] == "confirmado") >= 8

    dudo, datos = _informe(admin, DUDO)
    est_d = {j: a["estado"] for c in dudo.values() for j, a in c["jugadores"].items()}
    assert est_d[NO_SUBE] == "sin_datos"
    assert est_d[FALSO_DUDO] == "dudoso" and "resultado_falso" in dudo["castro"]["jugadores"][FALSO_DUDO]["motivos"]
    assert est_d[FALSO_GANA] == "dudoso" and "ganador_falso" in dudo["faro"]["jugadores"][FALSO_GANA]["motivos"]
    assert {est_d[j] for j in JUG if j not in (NO_SUBE, FALSO_DUDO, FALSO_GANA)} == {"confirmado"}

    # Estrellas: lo dudoso o sin datos no gana premio del juego; los nodos superados sí cuentan para todos.
    ganadas = {j: desbloqueos_glue.estrellas_de(j)["ganadas"] for j in JUG}
    assert ganadas[ATAJO] < ganadas["J12"] and ganadas[FALSO_DUDO] < ganadas["J06"] and ganadas[NO_SUBE] < ganadas["J14"]
    assert min(ganadas.values()) >= NODOS

    # Los informes pesan decenas de bytes por juego y móvil (el servidor rehace el resto desde las semillas).
    assert max(m.informe_bytes.get("semaforo", 0) for m in moviles.values()) < 260
    assert max(m.informe_bytes.get("dudo", 0) for m in moviles.values()) < 260
    assert sum(m.informe_bytes.get("semaforo", 0) + m.informe_bytes.get("dudo", 0) for m in moviles.values()) < 15 * 420

    # El tiempo no lo toca el juego: la clasificación de equipos sigue siendo la media exacta de los totales.
    clasif = datos["clasificacion"]
    assert clasif["definitiva"], clasif
    timers = main.load_player_timers()
    esperado = {e: round(sum(player_timers.total_de_la_entrada(timers[j]) for j in js) / len(js)) for e, js in EQUIPOS.items()}
    assert {f["id"]: f["tiempo_ms"] for f in clasif["equipos"]} == esperado
